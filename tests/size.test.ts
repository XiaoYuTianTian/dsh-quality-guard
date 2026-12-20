import { describe, expect, it } from 'vitest'
import { FUNCTION_TYPES } from '../src/analysis/languages.ts'
import { parseSource } from '../src/analysis/parser.ts'
import { fileTokens, nestingDepth, sizeFindings } from '../src/analysis/size.ts'
import type { FileAnalysis, LanguageId } from '../src/analysis/types.ts'
import { DEFAULT_CONFIG } from '../src/config.ts'

describe('QG105 fileTokens', () => {
  const cases: Array<[LanguageId, string, number]> = [
    ['typescript', 'const x = 1; /* noise */ function f() { function g() {} }', 17],
    ['typescript', ' \n // function f() { return 3; }\n\t', 0],
    ['python', '  # comment\nx = 1\n', 3],
    ['rust', '/// Documentation\n/* outer /* nested */ */ fn f() {}', 6],
    ['tsx', 'const a = <b>  </b>;', 10],
  ]
  it.each(cases)('counts nonblank leaves once: %s %s', async (language, source, expected) => {
    const tree = await parseSource(language, source)
    try {
      expect(tree.rootNode.hasError).toBe(false)
      expect(fileTokens(tree.rootNode)).toBe(expected)
    } finally {
      tree.delete()
    }
  })
})

describe('QG107 nesting', () => {
  const cases: Array<[LanguageId, string, number]> = [
    ['typescript', 'function f(x = a ? b : c) { { const r = a && b || c } }', 0],
    ['typescript', 'function f() { if (a) {} else if (b) {} else if (c) {} else {} }', 1],
    ['typescript', 'function f() { if (a) {} else { if (b) {} } }', 2],
    ['typescript', 'function f() { if (a) { const g = () => { if (b) { while (c) {} } } } }', 1],
    ['typescript', 'function f() { try { if (a) {} } catch (e) { for (const x of xs) {} } }', 2],
    ['typescript', 'function f() { if (a) { if (b) { if (c) { if (d) {} } } } }', 4],
    ['typescript', 'function f() { if (a) { if (b) { if (c) { if (d) { if (e) {} } } } } }', 5],
    ['tsx', 'const view = () => ok ? <b>{a ? x : y}</b> : null', 2],
    ['java', 'class A { void f() { for (int x : xs) { switch (x) { case 1: if (x > 0) break; } } } }', 3],
    ['java', 'class A { void f() { if (a) {} else if (b) { xs.forEach(x -> { if (x) g(); }); } } }', 1],
    ['go', 'package a\nfunc f() { if a {} else if b { select { case <-ch: return } } }\n', 2],
    ['go', 'package a\nfunc f() { g := func() { if a { for {} } } }\n', 0],
    ['python', 'def f(x):\n    if x: pass\n    elif y:\n        for i in z: pass\n    else: pass\n', 2],
    ['python', 'def f():\n    def g():\n        if a: pass\n    return g\n', 0],
    ['c', 'void f() { if (a) {} else if (b) { do {} while (c); } }', 2],
    ['c', 'void f() { if (a) if (b) return; }', 2],
    ['cpp', 'void f() { for (auto x : xs) { if (x) {} } }', 2],
    ['rust', 'fn f() { if a {} else if b { match x { _ => loop { break; } } } }', 3],
  ]
  it.each(cases)('measures %s %s', async (language, source, expected) => {
    const tree = await parseSource(language, source)
    try {
      expect(tree.rootNode.hasError).toBe(false)
      const [fn] = tree.rootNode.descendantsOfType([...FUNCTION_TYPES[language]])
      expect(nestingDepth(fn, language)).toBe(expected)
    } finally {
      tree.delete()
    }
  })
})

function file(file: string, tokens: number): FileAnalysis {
  return { file, tokens, language: 'typescript', functions: [] }
}

const config = { ...DEFAULT_CONFIG, maxFileTokens: 100, maxModuleTokens: 150, moduleRoots: [] as string[] }

describe('QG105/QG106 budget changes', () => {
  it('allows equality, unchanged debt, reductions and deletions', () => {
    const before = [file('a/x.ts', 125), file('a/y.ts', 120), file('gone.ts', 160)]
    const after = [file('a/x.ts', 125), file('a/y.ts', 110), file('b/x.ts', 100), file('b/y.ts', 50)]
    expect(sizeFindings(before, after, [], [], config)).toEqual([])
    expect(sizeFindings(before, before, [], [], config)).toEqual([])
  })

  it.each([0, 100, 101])('flags a new or growing file from %i tokens', previous => {
    const before = previous ? [file('x.ts', previous)] : []
    const findings = sizeFindings(before, [file('x.ts', 102)], [], [], config)
    expect(findings).toMatchObject([{ kind: 'fileTokens', file: 'x.ts', line: 1, actual: 102, limit: 100 }])
    expect(findings[0].message).toMatch(/文件.*102.*100/)
  })

  it.each([50, 55])('reports the largest contributor by delta, not final size (%i)', previous => {
    const before = [file('src/a/x.ts', 98), file('src/a/sub/y.ts', previous), file('src/a/z.ts', 2)]
    const after = [file('src/a/x.ts', 99), file('src/a/sub/y.ts', 60), file('src/b/z.ts', 90)]
    const findings = sizeFindings(before, after, [], [], config)
    expect(findings).toMatchObject([{ kind: 'moduleTokens', file: 'src/a/sub/y.ts', line: 1, actual: 159, limit: 150 }])
    expect(findings[0].message).toMatch(/模块.*src\/a.*159.*150/)
    expect(findings[0].message).toContain(`src/a/sub/y.ts (+${60 - previous})`)
  })

  it('does not block redistributed tokens when an over-budget module stays flat', () => {
    const before = [file('x.ts', 90), file('y.ts', 70)]
    const after = [file('x.ts', 80), file('y.ts', 80)]
    expect(sizeFindings(before, after, [], [], config)).toEqual([])
  })

  it('groups loose root files separately from each source subdirectory', () => {
    const after = ['b.ts', 'a.ts', 'src/a/x.ts', 'src/b/x.ts', 'src/c.ts'].map(path => file(path, 80))
    expect(sizeFindings([], after, [], [], config)).toMatchObject([
      { kind: 'moduleTokens', actual: 160, file: 'a.ts' },
    ])
  })

  it('uses only the most specific explicit directory, ahead of closer manifests', () => {
    const after = ['pkg/sub/x.ts', 'pkg/sub/core/y.ts', 'pkg/subset/z.ts', 'pkg/a.ts'].map(path => file(path, 80))
    const options = { ...config, moduleRoots: ['./pkg\\sub/', 'pkg'] }
    const findings = sizeFindings([], after, [], ['pkg/sub/core/package.json'], options)
    expect(findings.map(x => x.actual)).toEqual([160, 160])
    expect(findings.map(x => x.name).sort()).toEqual(['pkg', 'pkg/sub'])
  })

  it('charges a moved file only to its destination module in the new snapshot', () => {
    const before = [file('src/a/x.ts', 85), file('src/a/y.ts', 80), file('src/b/z.ts', 90)]
    const after = [file('src/b/x.ts', 85), file('src/a/y.ts', 80), file('src/b/z.ts', 90)]
    expect(sizeFindings(before, after, [], [], config)).toMatchObject([
      { kind: 'moduleTokens', name: 'src/b', file: 'src/b/x.ts', actual: 175 },
    ])
  })

  it('compares each snapshot using its own closest manifest and attributes incoming files in full', () => {
    const files = [file('a.ts', 80), file('pkg/sub/x.ts', 90), file('pkg/sub/y.ts', 70)]
    const root = ['package.json']
    const nested = ['package.json', 'pkg/package.json', 'pkg/sub/package.json']
    const split = sizeFindings(files, files, root, nested, config)
    expect(split).toMatchObject([{ name: 'pkg/sub', file: 'pkg/sub/x.ts', actual: 160 }])
    expect(split[0].message).toContain('pkg/sub/x.ts (+90)')
    const merged = sizeFindings(files, files, nested, root, config)
    expect(merged).toMatchObject([{ name: '.', file: 'pkg/sub/x.ts', actual: 240 }])
    expect(merged[0].message).toContain('pkg/sub/x.ts (+90)')
  })
})
