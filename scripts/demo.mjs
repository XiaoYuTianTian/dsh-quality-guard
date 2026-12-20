import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startScriptedMock } from './mock-llm.mjs'
import { runDsh } from './run-dsh.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BAD = 'def run(a, b, c, d, e, f):\n    return a\n'
const GOOD = 'def run(a, b, c, d, e):\n    return a\n'
const capture = process.env.QG_CAPTURE_DIR

function write(content) {
  return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content } }
}

function launch(args, cwd, env) {
  const pathValue = env.PATH ?? env.Path ?? ''
  const bin = pathValue.split(path.delimiter)
    .map(dir => path.join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
    .find(existsSync)
  if (process.platform === 'win32' && !bin) throw new Error('Global @deepseek-ai/dsh not found on PATH')
  const child = spawn(process.platform === 'win32' ? process.execPath : 'dsh', process.platform === 'win32' ? [bin, ...args] : args, {
    cwd,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return child
}

async function pause(step) {
  if (!capture) return
  await writeFile(path.join(capture, `${step}.ready`), '')
  const done = path.join(capture, `${step}.done`)
  const started = Date.now()
  while (!existsSync(done)) {
    if (Date.now() - started > 120_000) throw new Error(`capture step ${step} timed out`)
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

const labels = {
  blocked: '已拦截',
  warning: '仅告警',
  passed: '复检通过',
  repair: '要求继续修复',
  failed: '达到修复上限，未通过',
  incomplete: '检查未完成',
}

function show(title, lines) {
  console.log('')
  console.log(title)
  for (const line of lines) console.log(line)
}

function present(line) {
  const marker = '[quality-guard] '
  const at = line.indexOf(marker)
  if (at < 0) {
    if (line.trim()) process.stderr.write(`${line}\n`)
    return
  }
  try {
    const data = JSON.parse(line.slice(at + marker.length))
    const first = data.violations?.[0]
    const head = first ? `${labels[data.status] ?? data.status} · ${first.id}` : (labels[data.status] ?? data.status)
    console.log(`[quality-guard] ${head}`)
    if (first?.message) console.log(first.message)
  } catch {
    process.stderr.write(`${line}\n`)
  }
}

const workspaceRoot = await mkdtemp(path.join(tmpdir(), 'qg-demo-'))
const workspace = path.join(workspaceRoot, 'workspace')
const home = path.join(workspaceRoot, 'home')
await mkdir(workspace)
await mkdir(home)

let wrote = false
let repaired = false
let releaseHold
const hold = new Promise(resolve => { releaseHold = resolve })
const mock = await startScriptedMock({
  async next(body) {
    const text = JSON.stringify(body)
    if (text.includes('Generate the session title')) return { type: 'text', text: 'demo' }
    if (!wrote) {
      wrote = true
      return write(BAD)
    }
    if (capture) await hold
    if (!repaired && text.includes('要求继续修复')) {
      repaired = true
      return write(GOOD)
    }
    return { type: 'text', text: 'done' }
  },
})

const env = {
  ...process.env,
  DSH_HOME: home,
  DSH_TELEMETRY_DISABLED: '1',
  DEEPSEEK_API_KEY: 'mock-key',
  DEEPSEEK_BASE_URL: mock.baseURL,
}

try {
  await runDsh(['plugin', '--profile', 'headless', 'add', `link:${root}`], workspace, env)
  console.log('任务：创建 demo.py')

  const child = launch(['--profile', 'headless', '--json', '--approval-policy', 'never', 'create demo.py'], workspace, env)
  let stderr = ''
  let pending = ''
  let paused = false
  const finished = new Promise((resolve, reject) => {
    child.on('error', reject)
    child.on('close', code => resolve(code))
  })
  child.stderr.on('data', async chunk => {
    stderr += chunk
    pending += chunk
    const lines = pending.split(/\r?\n/)
    pending = lines.pop() ?? ''
    for (const line of lines) present(line)
    if (!paused && stderr.includes('"status":"blocked"') && stderr.includes('QG103')) {
      paused = true
      const current = existsSync(path.join(workspace, 'demo.py'))
        ? await readFile(path.join(workspace, 'demo.py'), 'utf8')
        : ''
      show('质量护栏已拦截', [
        'demo.py 当前内容：',
        current.trimEnd(),
        '参数个数 6，超过阈值 5。回合还不能结束。',
      ])
      await pause(1)
      releaseHold()
    }
  })
  if (!capture) releaseHold()
  const code = await finished
  if (pending) present(pending)
  const written = await readFile(path.join(workspace, 'demo.py'), 'utf8')
  const passed = stderr.includes('"status":"passed"')
  show(passed ? '复检通过' : '复检未通过', [
    'demo.py 当前内容：',
    written.trimEnd(),
    passed ? '参数个数回到 5，质量护栏放行。' : '文件仍未通过质量护栏。',
  ])
  await pause(2)
  if (code !== 0 || written !== GOOD || !passed) process.exit(1)
} finally {
  await mock.close()
  await rm(workspaceRoot, { recursive: true, force: true, maxRetries: 5 })
}
