import { describe, expect, it } from 'vitest'
import { analyzeAssertions, compareAssertions } from '../src/analysis/assertions.ts'
import { parseSource } from '../src/analysis/parser.ts'
import { languageFromPath } from '../src/analysis/languages.ts'

async function summary(file: string, source: string) {
  const language = languageFromPath(file)!
  const tree = await parseSource(language, source)
  try {
    expect(tree.rootNode.hasError, tree.rootNode.toString()).toBe(false)
    return structuredClone(analyzeAssertions(tree.rootNode, language, file))
  } finally {
    tree.delete()
  }
}

async function changes(file: string, source: string, original?: string) {
  const after = await summary(file, source)
  const before = original === undefined ? undefined : await summary(file, original)
  return compareAssertions(before, after)
}

describe('QG201: provably passing assertions', () => {
  it.each([
    ['a.py', 'assert True, "reason"'],
    ['a.py', `assert ('not a check')`],
    ['a.py', `assert """nonempty"""`],
    ['a.py', `assert '\\n'`],
    ['a.py', 'assert 1 == 1'],
    ['a.py', 'import unittest\nclass T(unittest.TestCase):\n def test_x(self): self.assertEqual("a", "a")'],
    ['a.test.ts', 'expect(true).toBeTruthy()'],
    ['a.test.ts', 'expect(0).toBeDefined()'],
    ['a.test.ts', `import {assert} from 'vitest'; assert.isTrue(true)`],
    ['a.spec.tsx', `expect('foo').toEqual('foo')`],
    ['a.ts', `import {expect as check} from 'vitest'; check(1).toBe(1)`],
    ['a.ts', `import assert from 'node:assert/strict'; assert.strictEqual(false, false)`],
    ['A.java', 'import static org.junit.jupiter.api.Assertions.*; class A {void f(){assertEquals(2, 2);}}'],
    ['A.java', 'import org.junit.Assert; class A {void f(){Assert.assertTrue(true);}}'],
    ['A.java', 'class A {void f(){assert true;}}'],
    ['a_test.go', 'package a\nimport "github.com/stretchr/testify/require"\nfunc TestA(t *testing.T){require.Equal(t, 2, 2)}'],
    ['a.c', '#include <assert.h>\nvoid f(){assert(1);}'],
    ['a.cpp', '#include <cassert>\nvoid f(){assert(1 == 1);}'],
    ['a.cpp', '#include <gtest/gtest.h>\nTEST(A,B) { EXPECT_EQ(2, 2); }'],
    ['a.rs', '#[test] fn test_it(){ assert!(true); }'],
    ['a.rs', 'fn f(){assert!(1 == 1);}'],
    ['a.rs', 'fn f(){ assert_eq!(1, 1, "msg"); }'],
  ])('reports %s: %s', async (file, source) => {
    const found = await changes(file, source)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ file, kind: 'invalidAssertion', line: source.split('\n').length })
    expect(found[0].message).toMatch(/[\u4e00-\u9fff]/)
  })

  it.each([
    ['a.py', `assert False\nassert ''\nassert x, 'msg'\nassert f'{x}'\nassert f() == f()\nassert x == x\nassert 1 == 1 == 0`],
    ['a.py', `# assert True\ns = 'assert True'\nself.assertTrue(True)\nother.skip()`],
    ['a.py', `import pytest\n@pytest.mark.skipif(False, reason="x")\ndef test_x(): assert f"{run()}"`],
    ['a.py', `import unittest\nclass T(unittest.TestCase):\n def assertTrue(self, x): pass\n def test_x(self): self.assertTrue(True)`],
    ['a.test.ts', `expect(false).toBeTruthy(); expect(1).not.toBe(1); expect(run()).toEqual(run()); expect({}).toBe({}); expect(NaN).toBeTruthy()`],
    ['a.test.ts', `import { expect, test } from './custom'; expect(1).toBe(1); test.skip('x', fn)`],
    ['a.test.ts', `function f(expect, it) { expect(1).toBe(1); it.only('x', () => {}) }`],
    ['a.test.ts', `import {assert} from 'vitest'; assert.isTrue(1); assert.isFalse(0)`],
    ['a.test.ts', `import assert from 'node:assert'; assert.ok(true, effect()); expect(1, effect()).toBe(1)`],
    ['a.ts', `client.expect(1).toBe(1); db.skip(); assert.equal(1,1); expect(1).toBe(1)`],
    ['A.java', `class A {void f(){assert false; assertTrue(true); custom.assertEquals(1,1);}}`],
    ['A.java', `import static org.junit.Assert.*; class A {void f(){assertEquals("msg","msg","different"); assertTrue(false);}}`],
    ['a_test.go', 'package a\nfunc TestA(t *testing.T){assert.Equal(t,1,1); stuff.Skip()}'],
    ['a.c', '#include <assert.h>\nvoid f(){assert(0);assert(i++ == i++);assert(read() == read());}'],
    ['a.cpp', 'void f(){custom.assertTrue(true); EXPECT_EQ(1,1);}'],
    ['a.cpp', '#include <gtest/gtest.h>\nvoid f(){EXPECT_CUSTOM_TRUE(true);}'],
    ['a.rs', 'fn f(){assert!(false);assert!(true && check());assert_eq!(f(),f());assert_ne!(1,1);custom::assert!(true);}'],
    ['a.rs', 'macro_rules! assert { ($v:expr) => {} } fn f(){assert!(true);}'],
  ])('ignores failure paths, uncertain values and unrelated APIs in %s: %s', async (file, source) => {
    expect(await changes(file, source)).toEqual([])
  })
})

describe('QG203: skipped or focused tests', () => {
  it.each([
    ['a.test.ts', `describe.only('suite', () => {})`],
    ['a.ts', `import {it} from 'vitest'; it.skip('x', () => {})`],
    ['a.py', `import pytest\n@pytest.mark.skip(reason="todo")\ndef test_x(): pass`],
    ['a.py', `import pytest as pt\n@pt.mark.skipif(True, reason="todo")\ndef test_x(): pass`],
    ['a.py', `from unittest import skipIf\n@skipIf(True, "todo")\ndef test_x(): pass`],
    ['a.py', `import unittest\n@unittest.skip("todo")\nclass T(unittest.TestCase): pass`],
    ['a_test.go', 'package a\nfunc TestA(t *testing.T){t.Skip("todo")}'],
    ['A.java', 'import org.junit.jupiter.api.Disabled; class A {@Disabled("todo") void x(){}}'],
    ['A.java', 'import org.junit.jupiter.api.*; import static org.junit.jupiter.api.Assertions.*; class A {@Test @Disabled void x(){}}'],
    ['a.cpp', '#include <gtest/gtest.h>\nTEST(Suite, DISABLED_Foo) {}'],
    ['a.cpp', '#include <gtest/gtest.h>\nTEST(Suite, Foo) {GTEST_SKIP();}'],
    ['a.rs', '#[test]\n#[ignore = "todo"]\nfn foo() {}'],
  ])('reports %s: %s', async (file, source) => {
    expect(await changes(file, source)).toMatchObject([{ file, kind: 'skipTest' }])
  })

  it('does not confuse an old skip with a newly skipped test', async () => {
    const original = `it.skip('a', fn)`
    const found = await changes('a.test.ts', `\n${original}\nit.skip('b', fn)`, original)
    expect(found).toMatchObject([{ kind: 'skipTest', line: 3 }])
  })
})

describe('QG202 and comparison with the previous edit', () => {
  it('ignores moved or reformatted history but counts duplicates', async () => {
    const before = `def test_a():\n    assert 1 == 1`
    const moved = `\n\ndef test_a():\n    assert 1==1`
    expect(await changes('a.py', moved, before)).toEqual([])
    expect(await changes('a.py', moved + '\n    assert 1==1', before))
      .toMatchObject([{ kind: 'invalidAssertion', line: 5 }])
  })

  it('keeps tests with identical names in different suites separate', async () => {
    const base = `describe('A',()=>it('works',()=>{expect(x).toBe(1)}));\ndescribe('B',()=>it('works',()=>{expect(y).toBe(2)}));`
    expect(await changes('a.test.ts', base.replace('expect(y).toBe(2)', 'run()'), base))
      .toMatchObject([{ kind: 'weakAssertion', line: 2 }])
  })

  it('does not pair a test with another identically titled test on a line move', async () => {
    const before = `it("same", ()=>{}); it("same", ()=>expect(x).toBe(1))`
    expect(await changes('a.test.ts', '\n' + before, before)).toEqual([])
  })

  it('recognizes negative and exception checks as effective', async () => {
    const before = `it("test",()=>expect(x).toBe(1))`
    expect(await changes('a.test.ts', `it("test",()=>expect(x).not.toEqual(2))`, before)).toEqual([])
    expect(await changes('a.test.ts', `it("test",()=>expect(run()).rejects.toThrow())`, before)).toEqual([])
    const py = 'import pytest\ndef test_x():\n    '
    expect(await changes('a.py', py + 'with pytest.raises(Error): run()', py + 'assert ok')).toEqual([])
  })

  it.each([
    ['a.py', 'def test_x():\n    assert value == 3', 'def test_x():\n    assert value is not None'],
    ['a.test.ts', `test("x",()=>{ expect(value).toEqual(3) })`, `test("x",()=>{ expect(value).toBeTruthy() })`],
    ['a.py', 'def test_x():\n    assert result', 'def test_x():\n    run()'],
    ['a.rs', '#[test] fn foo(){assert_eq!(x,3);}', '#[test] fn foo(){run();}'],
    ['a_test.go', 'package a\nfunc TestA(t *testing.T){if got!=want {t.Fatal("bad")}}', 'package a\nfunc TestA(t *testing.T){run()}'],
    ['A.java', 'import org.junit.Test; class A {@Test void f(){assert ok;}}', 'import org.junit.Test; class A {@Test void f(){run();}}'],
    ['a.c', '#include <assert.h>\nvoid test_x(){assert(ok);}', '#include <assert.h>\nvoid test_x(){run();}'],
    ['a.cpp', '#include <gtest/gtest.h>\nTEST(A,B){ASSERT_TRUE(ok);}', '#include <gtest/gtest.h>\nTEST(A,B){run();}'],
  ])('detects lost checks in %s: %s', async (file, before, after) => {
    expect(await changes(file, after, before)).toMatchObject([{ file, kind: 'weakAssertion' }])
    expect(await changes(file, before, after)).toEqual([])
  })

  it('does not flag a new empty test, removing one of two checks or a production function', async () => {
    const base = 'def test_x():\n    assert ok\n    assert valid'
    expect(await changes('a.py', 'def test_x(): pass')).toEqual([])
    expect(await changes('a.py', base.replace('    assert ok\n', ''), base)).toEqual([])
    expect(await changes('a.py', 'def run(): pass', 'def run(): assert x')).toEqual([])
  })
})
