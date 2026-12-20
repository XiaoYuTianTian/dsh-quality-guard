import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)

// Windows npm shims require a shell. Run the global package's bin directly instead.
export function runDsh(args, cwd, env, signal) {
  const options = { cwd, env, signal, timeout: 45_000, killSignal: 'SIGKILL', windowsHide: true }
  if (process.platform !== 'win32') return execute('dsh', args, options)

  const bin = (env.PATH ?? env.Path ?? '').split(path.delimiter)
    .map(dir => path.join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))
    .find(existsSync)
  if (!bin) throw new Error('Global @deepseek-ai/dsh not found on PATH')
  return execute(process.execPath, [bin, ...args], options)
}
