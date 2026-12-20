import { describe, expect, it } from 'vitest'
import { analyzeSource } from '../src/analysis/analyze.ts'
import { DEFAULT_CONFIG } from '../src/config.ts'

function javaIfs(count: number): string {
  const body = Array.from({ length: count }, (_, i) => `    if (x > ${i}) { x++; }`).join('\n')
  return `class Demo {\n  int run(int x) {\n${body}\n    return x;\n  }\n}\n`
}

describe('threshold boundaries', () => {
  it('allows cyclomatic complexity of 8 and rejects 9', async () => {
    const ok = await analyzeSource('Demo.java', javaIfs(7), DEFAULT_CONFIG)
    const bad = await analyzeSource('Demo.java', javaIfs(8), DEFAULT_CONFIG)
    expect(ok.functions[0]?.complexity).toBe(8)
    expect(bad.functions[0]?.complexity).toBe(9)
  })

  it('allows 5 parameters and rejects 6', async () => {
    const ok = await analyzeSource('demo.py', 'def run(a, b, c, d, e):\n    return a\n', DEFAULT_CONFIG)
    const bad = await analyzeSource('demo.py', 'def run(a, b, c, d, e, f):\n    return a\n', DEFAULT_CONFIG)
    expect(ok.functions[0]?.params).toBe(5)
    expect(bad.functions[0]?.params).toBe(6)
  })

  it('counts lexical tokens without comments or whitespace', async () => {
    const source = 'def run():\n    # comment stays out\n    return 1\n'
    const result = await analyzeSource('demo.py', source, DEFAULT_CONFIG)
    expect(result.functions[0]?.tokens).toBeGreaterThan(0)
    expect(result.functions[0]?.tokens).toBeLessThan(20)
  })
})

describe('language parsers', () => {
  const samples: Array<[string, string]> = [
    ['A.java', 'class A { int f(int a) { return a; } }\n'],
    ['a.go', 'package a\nfunc F(a int) int { return a }\n'],
    ['a.py', 'def f(a):\n    return a\n'],
    ['a.ts', 'export function f(a: number): number { return a }\n'],
    ['a.tsx', 'export function f(a: number): number { return a }\n'],
    ['a.c', 'int f(int a) { return a; }\n'],
    ['a.cpp', 'int f(int a) { return a; }\n'],
    ['a.rs', 'fn f(a: i32) -> i32 { a }\n'],
  ]

  it.each(samples)('parses %s', async (file, source) => {
    const result = await analyzeSource(file, source, DEFAULT_CONFIG)
    expect(result.parseError).toBeUndefined()
    expect(result.functions.length).toBeGreaterThan(0)
    expect(result.functions[0]?.params).toBe(1)
  })
})
