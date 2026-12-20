import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { startScriptedMock } from '../scripts/mock-llm.mjs'
import { runDsh } from '../scripts/run-dsh.mjs'

const BAD = 'def run(a, b, c, d, e, f):\n    return a\n'
const GOOD = 'def run(a, b, c, d, e):\n    return a\n'
const WARNING = 'def run(value):\n    try:\n        return int(value)\n    except Exception:\n        return None\n'
const INVALID = 'def run(:\n'
const PREFIX = '[quality-guard] '
const PARAMS = { id: 'QG103', severity: 'error', file: 'demo.py', actual: 6, limit: 5 }

interface RequestBody {
  messages: { role: string; content: unknown }[]
}

function write(content: string) {
  return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content } }
}

// Only the newest message proves a steer was added; prior notices stay in the history.
function latest(body: RequestBody) {
  return JSON.stringify(body.messages.at(-1)?.content)
}

function codingRequests(requests: RequestBody[]) {
  return requests.filter(request => !latest(request).includes('Generate the session title'))
}

async function scenario(content: string, repair = false) {
  const root = await mkdtemp(path.join(tmpdir(), 'qg-e2e-'))
  const workspace = path.join(root, 'workspace')
  const controller = new AbortController()
  try {
    await mkdir(workspace)
    let wrote = false
    let repaired = false
    let calls = 0
    const mock = await startScriptedMock({
      next(body: RequestBody) {
        const text = JSON.stringify(body)
        if (text.includes('Generate the session title')) return { type: 'text', text: 'demo' }
        calls += 1
        if (calls > 8) controller.abort(new Error('Unexpected extra model turn'))
        if (!wrote) {
          wrote = true
          return write(content)
        }
        // Finish once, then accept the first forced repair.
        if (repair && !repaired && text.includes('要求继续修复')) {
          repaired = true
          return write(GOOD)
        }
        return { type: 'text', text: 'done' }
      },
    })
    try {
      const env = {
        ...process.env,
        DSH_HOME: path.join(root, 'home'),
        DSH_TELEMETRY_DISABLED: '1',
        DEEPSEEK_API_KEY: 'mock-key',
        DEEPSEEK_BASE_URL: mock.baseURL,
        npm_config_offline: 'true',
        pnpm_config_offline: 'true',
      }
      await runDsh(['plugin', '--profile', 'headless', 'add', `link:${process.cwd()}`], workspace, env)
      const { stderr } = await runDsh(
        ['--profile', 'headless', '--json', '--approval-policy', 'never', 'create demo.py'],
        workspace, env, controller.signal,
      )
      const diagnostics = stderr.split(/\r?\n/)
        .filter((line: string) => line.startsWith(PREFIX))
        .map((line: string) => JSON.parse(line.slice(PREFIX.length)))
      const requests = codingRequests(mock.requests)
      const written = await readFile(path.join(workspace, 'demo.py'), 'utf8')
      return { written, requests, diagnostics }
    } finally {
      await mock.close()
    }
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
}

describe('dsh quality-guard e2e', { timeout: 120_000 }, () => {
  it('injects QG103 after writing six parameters and passes after a forced repair to five', async () => {
    const { written, requests, diagnostics } = await scenario(BAD, true)
    expect(requests.some(request => latest(request).includes('QG103'))).toBe(true)
    expect(latest(requests.find(request => latest(request).includes('要求继续修复'))!)).toContain('QG103')
    expect(written).toBe(GOOD)
    expect(diagnostics).toMatchObject([
      { status: 'blocked', repairs: 0, violations: [PARAMS] },
      { status: 'repair', repairs: 1, violations: [PARAMS] },
      { status: 'passed', repairs: 1, violations: [] },
      { status: 'passed', repairs: 1, violations: [] },
    ])
  })

  it('appends exactly three steers on refusal and leaves the offending file intact', async () => {
    const { written, requests, diagnostics } = await scenario(BAD)
    expect(written).toBe(BAD)
    const steers = requests.filter(request => latest(request).includes('要求继续修复'))
    expect(steers).toHaveLength(3)
    for (const request of steers) {
      expect(request.messages.at(-1)?.role).toBe('user')
      expect(latest(request)).toContain('QG103')
    }
    expect(diagnostics).toMatchObject([
      { status: 'blocked', repairs: 0, violations: [PARAMS] },
      ...[1, 2, 3].map(repairs => ({ status: 'repair', repairs, violations: [PARAMS] })),
      { status: 'failed', repairs: 3, violations: [PARAMS] },
    ])
  })

  it('reports QG302 as a warning without extending the turn', async () => {
    const { written, requests, diagnostics } = await scenario(WARNING)
    expect(written).toBe(WARNING)
    expect(requests.some(request => latest(request).includes('QG302'))).toBe(true)
    expect(requests.some(request => latest(request).includes('要求继续修复'))).toBe(false)
    const warning = { status: 'warning', repairs: 0, violations: [{ id: 'QG302', severity: 'warn' }] }
    expect(diagnostics).toMatchObject([warning, warning])
  })

  it('reports QG901 as incomplete and terminates on invalid Python', async () => {
    const { written, requests, diagnostics } = await scenario(INVALID)
    expect(written).toBe(INVALID)
    expect(requests.some(request => latest(request).includes('QG901'))).toBe(true)
    expect(requests.some(request => latest(request).includes('要求继续修复'))).toBe(false)
    const incomplete = { status: 'incomplete', repairs: 0, violations: [{ id: 'QG901', severity: 'error' }] }
    expect(diagnostics).toMatchObject([incomplete, incomplete])
  })
})
