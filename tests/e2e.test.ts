import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { startScriptedMock } from '../scripts/mock-llm.mjs'

const BAD = 'def run(a, b, c, d, e, f):\n    return a\n'
const GOOD = 'def run(a, b, c, d, e):\n    return a\n'

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, shell: true })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('error', reject)
    child.on('close', code => resolve({ code, stdout, stderr }))
  })
}

async function prepareHome(workspace: string) {
  const dshHome = await mkdtemp(path.join(tmpdir(), 'qg-home-'))
  const env = {
    ...process.env,
    DSH_HOME: dshHome,
    DEEPSEEK_API_KEY: 'mock-key',
  }
  const install = await run('dsh', ['plugin', '--profile', 'headless', 'add', process.cwd()], workspace, env)
  expect(install.code, install.stderr + install.stdout).toBe(0)
  return { dshHome, env }
}

describe('dsh quality-guard e2e', () => {
  it('intercepts an early finish, repairs the function, then allows completion', async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), 'qg-e2e-'))
    const { env } = await prepareHome(workspace)
    let wroteBad = false
    let repaired = false
    const mock = await startScriptedMock({
      next(body) {
        const text = JSON.stringify(body)
        if (!wroteBad) {
          wroteBad = true
          return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: BAD } }
        }
        if (!repaired && text.includes('质量护栏')) {
          repaired = true
          return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: GOOD } }
        }
        return { type: 'text', text: 'done' }
      },
    })
    env.DEEPSEEK_BASE_URL = mock.baseURL

    const result = await run('dsh', ['--profile', 'headless', '--json', '--approval-policy', 'never', 'create demo.py'], workspace, env)
    const written = await readFile(path.join(workspace, 'demo.py'), 'utf8')
    const diagnostics = mock.requests.some(request => JSON.stringify(request).includes('质量护栏'))
    await mock.close()

    expect(result.code, result.stderr + result.stdout).toBe(0)
    expect(diagnostics).toBe(true)
    expect(repaired).toBe(true)
    expect(written).toBe(GOOD)
    expect(result.stdout).toContain('"kind":"completed"')
  }, 120000)

  it('stops after the configured repair limit when the violation remains', async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), 'qg-limit-'))
    const { env } = await prepareHome(workspace)
    let wrote = false
    const mock = await startScriptedMock({
      next() {
        if (!wrote) {
          wrote = true
          return { type: 'tool', name: 'write', arguments: { file_path: 'demo.py', content: BAD } }
        }
        return { type: 'text', text: 'done' }
      },
    })
    env.DEEPSEEK_BASE_URL = mock.baseURL

    const result = await run('dsh', ['--profile', 'headless', '--json', '--approval-policy', 'never', 'create demo.py'], workspace, env)
    await mock.close()

    expect(result.code, result.stderr + result.stdout).toBe(0)
    expect(mock.requests.length).toBeGreaterThan(2)
    expect(mock.requests.length).toBeLessThan(10)
    expect(mock.requests.some(request => JSON.stringify(request).includes('质量护栏'))).toBe(true)
    expect(await readFile(path.join(workspace, 'demo.py'), 'utf8')).toBe(BAD)
  }, 120000)
})
