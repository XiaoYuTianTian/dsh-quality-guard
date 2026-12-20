import { describe, expect, it } from 'vitest'
import { analyzeProject } from '../src/analysis/project.ts'
import { DEFAULT_CONFIG } from '../src/config.ts'

describe('call depth', () => {
  it('counts A→B as depth 1 and allows depth 5', async () => {
    const files = new Map<string, string>([
      ['a.py', 'def a():\n    return b()\ndef b():\n    return c()\ndef c():\n    return d()\ndef d():\n    return e()\ndef e():\n    return f()\ndef f():\n    return 1\n'],
    ])
    const result = await analyzeProject('/proj', files, DEFAULT_CONFIG)
    const a = result.depths.find(item => item.name === 'a')
    expect(a?.depth).toBe(5)
  })

  it('rejects depth 6', async () => {
    const files = new Map<string, string>([
      ['a.py', 'def a():\n    return b()\ndef b():\n    return c()\ndef c():\n    return d()\ndef d():\n    return e()\ndef e():\n    return f()\ndef f():\n    return g()\ndef g():\n    return 1\n'],
    ])
    const result = await analyzeProject('/proj', files, DEFAULT_CONFIG)
    const a = result.depths.find(item => item.name === 'a')
    expect(a?.depth).toBe(6)
  })

  it('does not recount recursive cycles', async () => {
    const files = new Map<string, string>([
      ['a.py', 'def a():\n    return b()\ndef b():\n    return a()\n'],
    ])
    const result = await analyzeProject('/proj', files, DEFAULT_CONFIG)
    expect(result.depths.find(item => item.name === 'a')?.depth).toBe(1)
  })

  it('resolves confirmed cross-file calls and ignores ambiguous names', async () => {
    const files = new Map<string, string>([
      ['a.py', 'def a():\n    return helper()\n'],
      ['b.py', 'def helper():\n    return 1\n'],
      ['c.py', 'def dup():\n    return 1\n'],
      ['d.py', 'def dup():\n    return 2\n'],
      ['e.py', 'def e():\n    return dup()\n'],
    ])
    const result = await analyzeProject('/proj', files, DEFAULT_CONFIG)
    expect(result.depths.find(item => item.name === 'a')?.depth).toBe(1)
    expect(result.depths.find(item => item.name === 'e')?.depth).toBe(0)
  })
})
