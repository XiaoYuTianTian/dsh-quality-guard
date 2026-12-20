import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { startScriptedMock } from './mock-llm.mjs'

const BAD = 'def run(a, b, c, d, e, f):\n    return a\n'
const GOOD = 'def run(a, b, c, d, e):\n    return a\n'

function run(args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('dsh', args, { cwd, env, shell: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('error', reject)
    child.on('close', code => resolve({ code, stdout, stderr }))
  })
}

const workspace = await mkdtemp(path.join(tmpdir(), 'qg-demo-'))
const dshHome = await mkdtemp(path.join(tmpdir(), 'qg-demo-home-'))
const env = { ...process.env, DSH_HOME: dshHome, DEEPSEEK_API_KEY: 'mock-key' }
await run(['plugin', '--profile', 'headless', 'add', process.cwd()], workspace, env)

let wroteBad = false
let repaired = false
const mock = await startScriptedMock({
  next(body) {
    const text = JSON.stringify(body)
    if (!wroteBad) {
      wroteBad = true
      return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: BAD } }
    }
    if (!repaired && text.includes('参数个数')) {
      repaired = true
      return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: GOOD } }
    }
    return { type: 'text', text: '质量护栏验收完成：违规函数已修复。' }
  },
})
env.DEEPSEEK_BASE_URL = mock.baseURL
const result = await run(['--profile', 'headless', '--json', '--approval-policy', 'never', '创建 demo.py'], workspace, env)
const written = await (await import('node:fs/promises')).readFile(path.join(workspace, 'demo.py'), 'utf8')
await mock.close()

const assets = path.join(process.cwd(), 'docs', 'assets')
await mkdir(assets, { recursive: true })
await writeFile(path.join(assets, 'demo-session.jsonl'), result.stdout)
await writeFile(path.join(assets, 'demo-summary.json'), JSON.stringify({
  note: '本地模拟模型驱动真实 dsh，不消耗 API 额度',
  repaired,
  written,
  exitCode: result.code,
  workspace,
}, null, 2))
console.log(result.stdout)
if (result.code !== 0 || !repaired || written !== GOOD) {
  console.error(result.stderr)
  process.exit(1)
}
