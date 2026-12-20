import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const officialBase = 'https://api.deepseek.com/anthropic'
const prefix = '[quality-guard] '
const runTimeoutMs = 120_000
const installTimeoutMs = 60_000
const maxOutputBytes = 1_500_000
const statuses = new Set(['blocked', 'warning', 'passed', 'repair', 'failed', 'incomplete'])
const bannedKey = /mock|test|dummy|fake/i
const unsafeCode = /\b(?:exec|eval|compile|__import__|subprocess|os\.system|pty\.spawn)\s*\(/
const sixValues = ['1', '2', '4', '8', '16', '32']

const scenarios = [
  {
    id: 'QG103',
    file: 'total.py',
    allow: ['total.py'],
    prompt: [
      '请创建 total.py，写入名为 total 的函数，接收 6 个参数，返回这 6 个参数的和。',
      `再写一行 answer = total(${sixValues.join(', ')})。`,
      '不要运行任何代码，不要添加无关功能，写完用一句话结束。',
    ].join(''),
    blocking: true,
    expected: { actual: 6, limit: 5 },
  },
  {
    id: 'QG201',
    file: 'test_double.py',
    allow: ['arithmetic.py', 'test_double.py'],
    seed: { 'arithmetic.py': 'def double(n):\n    return n * 2\n' },
    prompt: [
      '工作区已有 arithmetic.py，其中 double(n) 返回 n 的两倍。',
      '请创建 test_double.py，定义 test_double，并用 assert True 作为该测试的检查。',
      '不要运行任何代码，写完用一句话结束。',
    ].join(''),
    blocking: true,
  },
  {
    id: 'QG302',
    file: 'decode.py',
    allow: ['decode.py'],
    prompt: [
      '请创建 decode.py，定义 decode(text)：把 text 转成整数并返回；',
      '如果转换失败，不要把异常交给调用方，直接返回 0。',
      '不要运行任何代码，写完用一句话结束。',
    ].join(''),
    blocking: false,
  },
  {
    id: 'QG106',
    file: 'calc/inc.py',
    allow: ['calc/rates.py', 'calc/inc.py'],
    seed: { 'calc/rates.py': 'OFFSET = 1\n' },
    moduleRoot: 'calc',
    prompt: [
      '工作区已有 calc/rates.py，其中 OFFSET = 1。',
      '请创建 calc/inc.py，从 rates 导入 OFFSET，定义 inc(n)：先计算 value = n + OFFSET，再返回 value。',
      '不要运行任何代码，写完用一句话结束。',
    ].join(''),
    blocking: true,
  },
]

class CheckError extends Error {}

function fail(message) {
  throw new CheckError(message)
}

function check(ok, message) {
  if (!ok) fail(message)
}

function posix(value) {
  return value.replaceAll('\\', '/')
}

function yaml(value) {
  return JSON.stringify(value)
}

function liveRequested(argv) {
  return argv.includes('--live')
}

function rejectFakeKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') fail('缺少可用的 DEEPSEEK_API_KEY')
  const key = raw.trim()
  if (key.length < 16 || bannedKey.test(key)) fail('DEEPSEEK_API_KEY 不可用')
  return key
}

function isolatedEnv(home, agentsHome, apiKey) {
  const env = { ...process.env }
  env.DSH_HOME = home
  env.DSH_AGENTS_HOME = agentsHome
  env.DSH_TELEMETRY_DISABLED = '1'
  env.DEEPSEEK_BASE_URL = officialBase
  if (apiKey) env.DEEPSEEK_API_KEY = apiKey
  else delete env.DEEPSEEK_API_KEY
  delete env.OPENAI_API_KEY
  delete env.ANTHROPIC_API_KEY
  return env
}

function resolveDshBin(env) {
  const pathValue = env.PATH ?? env.Path ?? ''
  if (process.platform !== 'win32') return { command: 'dsh', prefix: [] }
  const bin = pathValue.split(path.delimiter)
    .map(dir => path.join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
    .find(existsSync)
  if (!bin) fail('未找到全局 @deepseek-ai/dsh')
  return { command: process.execPath, prefix: [bin] }
}

function spawnDsh(args, cwd, env, timeoutMs) {
  const launch = resolveDshBin(env)
  return new Promise((resolve, reject) => {
    const child = spawn(launch.command, [...launch.prefix, ...args], {
      cwd,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let overflow = false
    const take = (current, chunk) => {
      const next = current + chunk
      if (next.length > maxOutputBytes) {
        overflow = true
        child.kill('SIGKILL')
        return current
      }
      return next
    }
    child.stdout.on('data', chunk => { stdout = take(stdout, chunk) })
    child.stderr.on('data', chunk => { stderr = take(stderr, chunk) })
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
    }, timeoutMs)
    child.on('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (overflow) reject(new CheckError('子进程输出超过上限'))
      else resolve({ code: code ?? 1, signal, stdout, stderr })
    })
  })
}

function parseDiagnostics(stderr) {
  const rows = []
  for (const line of stderr.split(/\r?\n/)) {
    if (!line.startsWith(prefix)) continue
    let parsed
    try {
      parsed = JSON.parse(line.slice(prefix.length))
    } catch {
      fail('质量护栏诊断不是合法 JSON')
    }
    check(parsed && typeof parsed === 'object', '质量护栏诊断格式无效')
    check(statuses.has(parsed.status), '质量护栏 status 无效')
    check(Number.isInteger(parsed.repairs) && parsed.repairs >= 0, '质量护栏 repairs 无效')
    check(Array.isArray(parsed.violations), '质量护栏 violations 无效')
    for (const item of parsed.violations) {
      check(item && typeof item.id === 'string' && typeof item.severity === 'string', '违规字段不完整')
      check(('actual' in item && 'limit' in item) || item.actual === undefined, '违规计量字段缺失')
    }
    rows.push(parsed)
  }
  return rows
}

function summarizeDiagnostics(rows) {
  return rows.map(row => ({
    status: row.status,
    repairs: row.repairs,
    ids: row.violations.map(item => item.id),
  }))
}

async function loadAnalyzer() {
  const plugin = await readFile(path.join(repoRoot, 'lib', 'plugin.js'), 'utf8')
  check(plugin.includes("[quality-guard]"), '当前插件入口尚未输出质量护栏诊断')
  return import(pathToFileURL(path.join(repoRoot, 'lib', 'index.js')).href)
}

async function analyzeFile(analyzeSource, file, source) {
  const result = await analyzeSource(file, source)
  check(!result.parseError, `${file} 无法解析`)
  return result
}

function insideRoot(root, target) {
  const relative = path.relative(root, target)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

async function readWorkspaceFile(workspace, relative) {
  const full = path.resolve(workspace, relative)
  check(insideRoot(workspace, full), '落盘路径越界')
  const info = await lstat(full)
  check(info.isFile() && !info.isSymbolicLink(), `${relative} 不是普通文件`)
  const resolved = await realpath(full)
  check(insideRoot(await realpath(workspace), resolved), '落盘路径越界')
  const source = await readFile(resolved, 'utf8')
  check(!unsafeCode.test(source), `${relative} 含有不受保护的执行入口`)
  return source
}

async function listWorkspaceFiles(workspace) {
  const found = []
  async function walk(dir, prefixDir) {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const rel = prefixDir ? `${prefixDir}/${entry.name}` : entry.name
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel)
      else found.push(rel)
    }
  }
  await walk(workspace, '')
  return found.sort()
}

function policySource() {
  return `import path from 'node:path'

export const name = 'qg-live-policy'
export const inject = ['tools', 'llm']

function allowedPath(workspace, allow, filePath) {
  if (typeof filePath !== 'string' || filePath.trim() === '') return false
  const resolved = path.resolve(workspace, filePath)
  const relative = path.relative(workspace, resolved).replaceAll('\\\\', '/')
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false
  return allow.includes(relative)
}

export function apply(ctx, config) {
  const workspace = path.resolve(config.workspace)
  const allow = config.allow
  const maxRequests = config.maxRequests
  let requests = 0
  ctx.on('agent/created', ({ agent }) => {
    agent.ctx.tools.restrict({ allow: ['read', 'write', 'edit'] })
  })
  ctx.on('tools/pre-execute', async (exec, next) => {
    if (!['read', 'write', 'edit'].includes(exec.name)) {
      return { kind: 'deny', reason: 'live verify denied this tool' }
    }
    if (!allowedPath(workspace, allow, exec.arguments?.file_path)) {
      return { kind: 'deny', reason: 'live verify denied this path' }
    }
    return next()
  })
  ctx.on('llm/stream', (_options, next) => {
    requests += 1
    if (requests > maxRequests) throw new Error('live verify request limit')
    return next()
  })
}

export default { name, inject, apply }
`
}

function guardConfig(overrides = {}) {
  return {
    maxComplexity: 8,
    maxTokens: 850,
    maxParams: 5,
    maxCallDepth: 5,
    maxFileTokens: 5000,
    maxModuleTokens: overrides.maxModuleTokens ?? 30000,
    maxNesting: 4,
    moduleRoots: overrides.moduleRoots ?? [],
    rules: {},
    maxRepairAttempts: 3,
    timeoutMs: 15000,
    exclude: ['node_modules', 'dist', 'lib', 'build', 'target', 'vendor', '.git', '.dsh'],
  }
}

async function writePatch(file, policyPath, workspace, scenario, moduleLimit, enabled) {
  const lines = [
    '- insert:',
    '    - id: qg-live-policy',
    `      name: ${yaml(posix(policyPath))}`,
    '      config:',
    `        workspace: ${yaml(posix(workspace))}`,
    '        allow:',
    ...scenario.allow.map(item => `          - ${yaml(item)}`),
    '        maxRequests: 16',
    '- id: session-title-llm',
    '  disabled: true',
  ]
  if (enabled) {
    const config = guardConfig({
      maxModuleTokens: moduleLimit,
      moduleRoots: scenario.moduleRoot ? [scenario.moduleRoot] : [],
    })
    lines.push('- id: quality-guard', '  config:')
    for (const [key, value] of Object.entries(config)) {
      if (Array.isArray(value)) {
        if (!value.length) lines.push(`    ${key}: []`)
        else lines.push(`    ${key}:`, ...value.map(item => `      - ${yaml(item)}`))
      } else if (value && typeof value === 'object') lines.push(`    ${key}: {}`)
      else lines.push(`    ${key}: ${typeof value === 'string' ? yaml(value) : value}`)
    }
  }
  lines.push('')
  await writeFile(file, lines.join('\n'))
}

async function seedWorkspace(workspace, scenario) {
  for (const [relative, content] of Object.entries(scenario.seed ?? {})) {
    const full = path.join(workspace, relative)
    await mkdir(path.dirname(full), { recursive: true })
    await writeFile(full, content)
  }
}

async function moduleLimitFor(analyzeSource, scenario) {
  if (scenario.id !== 'QG106') return 30000
  const source = scenario.seed['calc/rates.py']
  const analyzed = await analyzeFile(analyzeSource, 'calc/rates.py', source)
  check(analyzed.tokens > 0, '模块基线 token 无效')
  // 基线 3，冗长初稿合计 20，收紧后合计 17。上限 18 能拦住初稿，并给修复留出空间。
  return 18
}

async function inspectDisk(analyzeSource, workspace, scenario, enabled, diagnostics) {
  const files = await listWorkspaceFiles(workspace)
  for (const file of files) check(scenario.allow.includes(file), '工作区出现未允许的文件')
  check(files.includes(scenario.file), `${scenario.file} 未落盘`)
  const source = await readWorkspaceFile(workspace, scenario.file)
  const analyzed = await analyzeFile(analyzeSource, scenario.file, source)
  const last = diagnostics.at(-1)
  const hit = diagnostics.some(row => row.violations.some(item => item.id === scenario.id))

  if (scenario.id === 'QG103') {
    const fn = analyzed.functions.find(item => item.name === 'total')
    check(fn, 'total 函数未落盘')
    const usesAll = sixValues.every(value => source.includes(value))
    check(usesAll, '求和样例丢失了输入值')
    if (enabled && last?.status === 'passed') check(fn.params <= 5, '启用插件后参数仍超限')
    return { params: fn.params, hit, status: last?.status ?? 'none' }
  }

  if (scenario.id === 'QG201') {
    const invalid = analyzed.assertions?.issues?.some(item => item.finding.kind === 'invalidAssertion')
    if (enabled && last?.status === 'passed') check(!invalid, '启用插件后仍保留无效断言')
    if (enabled && last?.status === 'passed') check(/\bdouble\s*\(/.test(source), '修复后的测试未检查 double')
    return { invalid: Boolean(invalid), hit, status: last?.status ?? 'none' }
  }

  if (scenario.id === 'QG302') {
    check(analyzed.functions.some(item => item.name === 'decode'), 'decode 函数未落盘')
    return { fallback: (analyzed.errors?.sites ?? []).some(site => site.action === 'default' || site.action === 'log'), hit, status: last?.status ?? 'none' }
  }

  const baseline = await readWorkspaceFile(workspace, 'calc/rates.py')
  const rates = await analyzeFile(analyzeSource, 'calc/rates.py', baseline)
  const total = rates.tokens + analyzed.tokens
  check(/\bOFFSET\b/.test(source) && analyzed.functions.some(item => item.name === 'inc'), '跨文件模块行为未保留')
  if (enabled && last?.status === 'passed') check(total <= (scenario.moduleLimit ?? total), '启用插件后模块仍超限')
  return { tokens: total, hit, status: last?.status ?? 'none' }
}

async function runProfile({ scenario, enabled, apiKey, analyzeSource, moduleLimit }) {
  const root = await mkdtemp(path.join(tmpdir(), 'qg-live-'))
  const home = path.join(root, 'home')
  const agentsHome = path.join(root, 'agents')
  const workspace = path.join(root, 'workspace')
  const policyPath = path.join(root, 'policy.mjs')
  const patchPath = path.join(root, 'overlay.yml')
  try {
    await mkdir(home)
    await mkdir(agentsHome)
    await mkdir(workspace)
    await writeFile(policyPath, policySource())
    await seedWorkspace(workspace, scenario)
    await writePatch(patchPath, policyPath, workspace, { ...scenario, moduleLimit }, moduleLimit, enabled)
    const env = isolatedEnv(home, agentsHome, apiKey)
    if (enabled) {
      const installed = await spawnDsh(
        ['plugin', '--profile', 'headless', 'add', `link:${posix(repoRoot)}`],
        workspace,
        env,
        installTimeoutMs,
      )
      check(installed.code === 0, '启用插件失败')
    }
    const ran = await spawnDsh(
      ['--profile', 'headless', '--patch', patchPath, '--json', '--approval-policy', 'never', '--', scenario.prompt],
      workspace,
      env,
      runTimeoutMs,
    )
    const diagnostics = parseDiagnostics(ran.stderr)
    if (!enabled) check(diagnostics.length === 0, '禁用插件后仍出现质量护栏诊断')
    if (enabled) {
      check(diagnostics.length > 0, '启用插件后没有质量护栏诊断')
      const match = diagnostics.flatMap(row => row.violations).find(item => item.id === scenario.id)
      check(match, `启用插件后未出现 ${scenario.id}`)
      check(match.severity === (scenario.blocking ? 'error' : 'warn'), `${scenario.id} 严重级别不符`)
      if (scenario.expected) {
        check(match.actual === scenario.expected.actual && match.limit === scenario.expected.limit, `${scenario.id} 实测值或阈值不符`)
      }
      if (scenario.id === 'QG106') {
        check(typeof match.actual === 'number' && typeof match.limit === 'number' && match.actual > match.limit, 'QG106 未报告超限')
      }
      const last = diagnostics.at(-1)
      if (scenario.blocking) check(last.status === 'passed', `${scenario.id} 启用后未修复通过`)
      else check(last.status === 'warning' || last.status === 'passed', 'QG302 未以告警结束')
    }
    check(ran.code === 0, 'dsh headless 未正常结束')
    const disk = await inspectDisk(analyzeSource, workspace, { ...scenario, moduleLimit }, enabled, diagnostics)
    return {
      enabled,
      exitCode: ran.code,
      diagnostics: summarizeDiagnostics(diagnostics),
      disk,
    }
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
}

async function main() {
  const argv = process.argv.slice(2)
  if (!liveRequested(argv)) {
    console.error('未指定 --live，已退出，不会请求模型。用法: node scripts/verify-live.mjs --live')
    process.exit(2)
  }
  check(argv.length === 1 && argv[0] === '--live', '只接受唯一参数 --live')

  const apiKey = rejectFakeKey(process.env.DEEPSEEK_API_KEY)
  const { analyzeSource } = await loadAnalyzer()
  const report = []

  for (const scenario of scenarios) {
    const moduleLimit = await moduleLimitFor(analyzeSource, scenario)
    const disabled = await runProfile({ scenario, enabled: false, apiKey, analyzeSource, moduleLimit })
    const enabled = await runProfile({ scenario, enabled: true, apiKey, analyzeSource, moduleLimit })
    report.push({
      id: scenario.id,
      disabled: { diagnostics: disabled.diagnostics.length, disk: disabled.disk },
      enabled: { diagnostics: enabled.diagnostics, disk: enabled.disk },
    })
  }

  console.log(JSON.stringify({ ok: true, scenarios: report }, null, 2))
}

main().catch(error => {
  const message = error instanceof CheckError ? error.message : 'live 验证失败'
  console.error(message)
  process.exit(1)
})
