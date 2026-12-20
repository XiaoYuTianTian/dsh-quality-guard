import { describe, expect, it } from 'vitest'
import { languageFromPath } from '../src/analysis/languages.ts'
import { parseSource } from '../src/analysis/parser.ts'

async function summary(file: string, source: string) {
  const language = languageFromPath(file)!
  const tree = await parseSource(language, source)
  try {
    expect(tree.rootNode.hasError, tree.rootNode.toString()).toBe(false)
    const { analyzeErrors } = await import('../src/analysis/error-handling.ts')
    return structuredClone(analyzeErrors(tree.rootNode, language, file))
  } finally {
    tree.delete()
  }
}

async function changes(file: string, source: string, original?: string) {
  const after = await summary(file, source)
  const before = original === undefined ? undefined : await summary(file, original)
  const { compareErrors } = await import('../src/analysis/error-handling.ts')
  return compareErrors(before, after)
}

describe('QG301: empty handlers', () => {
  it.each([
    ['f.ts', 'try { run() }\ncatch {}'],
    ['f.tsx', 'try { render(<A/>) }\ncatch (e) { /* TODO */ ; }'],
    ['f.py', 'try: run()\nexcept: pass'],
    ['f.py', 'try: run()\nexcept OSError as e:\n  pass'],
    ['F.java', 'class F {void f(){try {run();}\ncatch(Exception e) { // ignored\n}}}'],
    ['f.cpp', 'void f(){try { run(); }\ncatch (...) {}}'],
  ])('flags the handler in %s: %s', async (file, source) => {
    expect(await changes(file, source)).toMatchObject([{ file, line: 2, kind: 'swallowedError' }])
  })
})

describe('QG302: silent fallback', () => {
  it.each([
    ['f.ts', 'try { f() } catch (e) { return (false) }'],
    ['f.ts', 'try { f() } catch { return {} }'],
    ['f.ts', 'try { f() } catch (e) { console.warn(e); return [] }'],
    ['f.tsx', 'try { render(<A/>) } catch (e) { console.error(e) }'],
    ['f.py', 'try: f()\nexcept Exception: return None'],
    ['f.py', 'try: f()\nexcept Exception: logging.exception("oops")'],
    ['F.java', 'class F { int f(){try {return g();}catch(Exception e){return 0;}} }'],
    ['F.java', 'class F {void f(){try {g();}catch(Exception e){e.printStackTrace();}}}'],
    ['f.cpp', 'bool f(){try {return g();}catch (...) {return false;}}'],
    ['f.c', '#include <stdio.h>\nvoid f(FILE *fp){if(fclose(fp) != 0) {}}'],
    ['f.go', 'package p\nfunc f(e error){ _ = e }'],
    ['f.go', 'package p\nfunc f(e error) error {if e != nil {return nil}; return e}'],
    ['f.go', 'package p\nfunc f(){ x, _ := read(); use(x) }\nfunc read() (int,error){return 1,nil}'],
    ['f.go', 'package p\nfunc closeFile() error { return nil }\nfunc f(){ _ = closeFile() }'],
    ['f.go', 'package p\nfunc save() error {return nil}\nfunc f(){save()}'],
    ['f.go', 'package p\nimport fs "os"\nfunc f(){ data, _ := fs.ReadFile("file"); use(data) }'],
    ['f.go', 'package p\nimport "os"\nfunc f(){if err := os.Remove("file"); err != nil {}}'],
    ['f.rs', 'fn f(r: Result<u32, E>) {let _ = r;}'],
    ['f.rs', 'fn f(){let _ = std::fs::read("file");}'],
    ['f.rs', 'fn f(r: Result<u32, E>) {let _ = r.ok();}'],
    ['f.rs', 'fn f(r: Result<u32, E>) -> u32 { r.unwrap_or(0) }'],
    ['f.rs', 'fn f(r: Result<u32, E>) { let r = r.unwrap_or_default(); use_it(r); }'],
    ['f.rs', 'fn f(){ if let Err(e) = run() { return Ok(()); } }'],
    ['f.rs', 'fn f(){let _ = read();} fn read() -> std::io::Result<u32> {todo!()}'],
    ['f.rs', 'fn f(r: Result<u32,E>) {r.ok();}'],
    ['f.rs', 'fn f(r: Result<u32,E>) -> u32 {r.unwrap_or_default()}'],
    ['f.rs', 'fn f(){if let Err(_) = read() {}}'],
    ['f.rs', 'fn f(){match read(){Ok(v) => use_it(v), Err(_) => ()}}'],
  ])('reports one piece of evidence in %s: %s', async (file, source) => {
    const found = await changes(file, source)
    expect(found).toMatchObject([{ file, kind: 'fallback' }])
    expect(found[0].message).toMatch(/[\u4e00-\u9fff]/)
    expect(found[0].message).not.toContain(file)
    expect(found[0].message).not.toMatch(/建议|请/)
  })

  it.each([
    ['f.ts', 'try { f() } catch (e) { console.error(e); throw e }'],
    ['f.ts', 'try { f() } catch (e) { return recover(e) }'],
    ['f.ts', 'try { f() } catch (e) { return nullptr }'],
    ['f.ts', 'try { f() } catch (e) { client.error(e) }'],
    ['f.ts', 'const s = "catch {}"; // try {} catch { return null }'],
    ['f.py', 'try: f()\nexcept Exception:\n cleanup()\n return False'],
    ['f.py', 'try: f()\nexcept OSError: raise'],
    ['F.java', 'class F {void f(){try {g();}catch(Exception e){throw new Error(e);}}}'],
    ['f.cpp', 'int f(){try {return g();}catch (...) {throw;}}'],
    ['f.c', 'int f(int status){if(status != 0) return 0; return 1;}'],
    ['f.go', 'package p\nfunc f(){ x, _ := read(); use(x); _ = other() }'],
    ['f.go', 'package p\nfunc read() (int,bool){return 0,false}\nfunc f(){ _, _ = read() }'],
    ['f.go', 'package p\nfunc f(err *Data) {if err != nil {}; _ = err}'],
    ['f.go', 'package p\nvar _ error = (*CustomError)(nil)'],
    ['f.go', 'package p\nimport "os"\nfunc f(os Custom){ _, _ = os.ReadFile("file") }'],
    ['f.go', 'package p\nfunc f(e error){ {e := 1; _ = e} }'],
    ['f.go', 'package p\nfunc save() error {return nil}\nfunc f(save func() int){save()}'],
    ['f.go', 'package p\nfunc f(err error) error {if err != nil {return err}; return nil}'],
    ['f.rs', 'fn f(){let _ = compute(); let _ = 42; let _ = Some(1); custom.ok();}'],
    ['f.rs', 'fn f(x: Option<u8>) -> u8 { x.unwrap_or_default() }'],
    ['f.rs', 'fn f(r: Result<u32,E>) -> Option<u32> { r.ok() }'],
    ['f.rs', 'fn f(r: Result<u32,E>) { let r = 42; let _ = r; }'],
    ['f.rs', 'fn f(r: Result<i32,E>) -> Result<i32,E> { let n = r?; Ok(n) }'],
    ['f.rs', 'fn f(){match read(){Err(e) => report(e), Ok(_) => ()}}'],
  ])('ignores propagation, recovery and unknown semantics in %s: %s', async (file, source) => {
    expect(await changes(file, source)).toEqual([])
  })
})

describe('QG303 and matching against the baseline', () => {
  it.each([
    ['f.ts', 'function f(){try {g()} catch(e) {throw e}}', 'throw e', 'return true'],
    ['f.py', 'def f():\n try: g()\n except Exception: raise', 'raise', 'return True'],
    ['F.java', 'class F {boolean f(){try{return g();}catch(Exception e){throw e;}}}', 'throw e', 'return true'],
    ['f.cpp', 'bool f(){try{return g();}catch(...){throw;}}', 'throw', 'return true'],
    ['f.ts', 'function f(x){if (!x) throw Error(); return check(x)}', 'throw Error()', 'return true'],
    ['f.py', 'def f():\n raise RuntimeError()', 'raise RuntimeError()', 'return True'],
  ])('distinguishes a changed throw from a new fallback in %s', async (file, original, from, to) => {
    const after = `\n${original.replace(from, to)}`
    expect(await changes(file, after, original)).toMatchObject([{ kind: 'weakenedError', name: 'f' }])
    expect(await changes(file, original, after)).toEqual([])
  })

  it('ignores moves, whitespace, comments and edits outside a historical handler', async () => {
    const original = 'function f(){try{run()}catch(e){return null}}'
    const after = '\nfunction f(){prepare(); try { run() } catch (err) { /* note */ return null }}'
    expect(await changes('f.ts', after, original)).toEqual([])
  })

  it('does not revive a historical catch when the protected operation changes', async () => {
    const original = 'function f(){try{run(1)}catch{}}'
    expect(await changes('f.ts', original.replace('1', '2'), original)).toEqual([])
  })

  it('does not infer success across unrelated conditions or from a new return alone', async () => {
    const original = 'function f(x){if (!x) throw Error(); return true}'
    const after = 'function f(x){if (x) return true; return true}'
    expect(await changes('f.ts', after, original)).toEqual([])
    expect(await changes('f.ts', after)).toEqual([])
  })

  it('preserves multiplicity without pairing an inserted handler with an unchanged throw', async () => {
    const original = 'try{a()}catch(e){throw e}\ntry{b()}catch{}'
    const after = `try{a()}catch{return true}\n${original}\ntry{b()}catch{}`
    expect(await changes('f.ts', after, original)).toMatchObject([
      { kind: 'fallback', line: 1 }, { kind: 'swallowedError', line: 4 },
    ])
  })

  it('reports a newly swallowed error even if another was fixed in the same function', async () => {
    const original = 'function f(){try{a()}catch{} try{b()}catch(e){throw e}}'
    const after = 'function f(){try{a()}catch(e){throw e} try{b()}catch{}}'
    expect(await changes('f.ts', after, original)).toMatchObject([{ kind: 'swallowedError', name: 'f' }])
  })
})
