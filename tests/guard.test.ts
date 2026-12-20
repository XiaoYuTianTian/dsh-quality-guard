import { describe, expect, it } from 'vitest'
import { evaluateTurn } from '../src/guard.ts'
import { DEFAULT_CONFIG } from '../src/config.ts'

describe('changed-function gate', () => {
  it('ignores historical violations in unchanged functions', async () => {
    const before = new Map([['a.py', 'def old(a, b, c, d, e, f):\n    return a\n\ndef keep():\n    return 1\n']])
    const after = new Map([['a.py', 'def old(a, b, c, d, e, f):\n    return a\n\ndef keep():\n    return 2\n']])
    const result = await evaluateTurn('/proj', before, after, DEFAULT_CONFIG)
    expect(result.violations).toEqual([])
  })

  it('reports a newly modified function that exceeds the parameter limit', async () => {
    const before = new Map([['a.py', 'def run(a):\n    return a\n']])
    const after = new Map([['a.py', 'def run(a, b, c, d, e, f):\n    return a\n']])
    const result = await evaluateTurn('/proj', before, after, DEFAULT_CONFIG)
    expect(result.violations.some(item => item.kind === 'params' && item.name === 'run')).toBe(true)
  })

  it('reports a call chain that newly exceeds depth 5', async () => {
    const before = new Map([['a.py', 'def a():\n    return 1\n']])
    const after = new Map([['a.py', 'def a():\n    return b()\ndef b():\n    return c()\ndef c():\n    return d()\ndef d():\n    return e()\ndef e():\n    return f()\ndef f():\n    return g()\ndef g():\n    return 1\n']])
    const result = await evaluateTurn('/proj', before, after, DEFAULT_CONFIG)
    expect(result.violations.some(item => item.kind === 'callDepth')).toBe(true)
  })
})
