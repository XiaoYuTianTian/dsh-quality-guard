import { expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { evaluateTurn, formatViolations } from '../src/guard.js'
import { DEFAULT_CONFIG, resolveConfig } from '../src/config.js'
import { snapshotWorkspace } from '../src/workspace.js'

function check(source: string, rules = {}, prior = '') {
  return evaluateTurn('.', new Map([['test_a.py', prior]]), new Map([['test_a.py', source]]), resolveConfig({ rules }))
}

it('routes metrics and new findings by ID; warnings never demand a repair', async () => {
  const source = 'def test_a(a,b,c,d,e,f):\n    assert True\n'
  const first = await check(source)
  expect(first.status).toBe('blocked')
  expect(first.violations.map(v => v.id).sort()).toEqual(['QG103', 'QG201'])
  const warned = await check(source, { QG103: 'off', QG201: 'warn' })
  expect(warned.status).toBe('warning')
  expect(warned.violations).toMatchObject([{ id: 'QG201', severity: 'warn', line: 2 }])
  expect(formatViolations(warned.violations)).not.toContain('请先修复')
  expect((await check('assert True\n', { QG201: 'off' })).status).toBe('passed')
})

it('accepts only a reasoned, single-rule directive immediately above the issue', async () => {
  const code = 'try:\n    work()\nexcept ValueError:\n    pass\n'
  const except = (reason: string) => code.replace('except', `# quality-guard-ignore QG301: ${reason}\nexcept`)
  expect((await check(except('optional plugin'))).status).toBe('passed')
  expect((await check(except(''))).violations[0]?.id).toBe('QG301')
  expect((await check(code.replace('pass', 'raise'))).status).toBe('passed')
  expect((await check(code.replace('pass', 'return None'))).status).toBe('warning')
})

it('tracks overloading, owner changes and shifts independently', async () => {
  const code = 'class A { void f(int a,int b,int c,int d,int e,int f){} void f(){} } class B { void f(){} }'
  const run = (source: string) => evaluateTurn('.', new Map([['A.java', code]]), new Map([['A.java', source]]), DEFAULT_CONFIG)
  expect((await run(`\n${code}`)).violations).toEqual([])
  expect((await run(code.replace('f){}', 'f){a++;}'))).violations[0]?.id).toBe('QG103')
  expect((await run(code.replace('class A', 'class C'))).violations[0]?.id).toBe('QG103')
})

it('compares file, module, nesting and semantic rules on the same snapshot', async () => {
  const old = 'def test_f():\n    assert x == 3\n    raise ValueError()\n'
  const code = 'def test_f():\n    if x:\n        if y:\n            print(1)\n    return True\n'
  const result = await evaluateTurn('.', new Map([['test_f.py', old]]), new Map([['test_f.py', code]]),
    resolveConfig({ maxFileTokens: 10, maxModuleTokens: 10, maxNesting: 1 }))
  expect(result.violations.map(v => v.id).sort()).toEqual(['QG105','QG106','QG107','QG202','QG303'])
})

it('does not silently pass invalid or oversized source; records manifests without parsing them', async () => {
  expect((await check('def f(:\n')).status).toBe('incomplete')
  const dir = await mkdtemp(join(tmpdir(), 'qg-snapshot-'))
  try {
    await writeFile(join(dir, 'go.mod'), 'module example')
    await writeFile(join(dir, 'huge.go'), ' '.repeat(1_000_001))
    const snapshot = await snapshotWorkspace(dir, [])
    expect(snapshot.manifests).toEqual(['go.mod'])
    const result = await evaluateTurn(dir, new Map(), snapshot, DEFAULT_CONFIG)
    expect(result.status).toBe('incomplete')
    expect(result.violations[0]).toMatchObject({ file: 'huge.go', id: 'QG903' })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
