import { createRequire } from 'node:module'
import { Parser, Language } from 'web-tree-sitter'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const wasmDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'node_modules', '@2h2d', 'tree-sitter-wasms', 'wasm')

const samples = {
  java: ['tree-sitter-java.wasm', 'class Demo { int run(int x) { if (x > 0 && x < 3) { return x; } return 0; } }\n'],
  go: ['tree-sitter-go.wasm', 'package a\nfunc F(a int, b int) int { if a > 0 || b > 0 { return a } return b }\n'],
  python: ['tree-sitter-python.wasm', 'def run(a, b=1, *args, **kwargs):\n    if a and b:\n        return a\n    return b\n'],
  typescript: ['tree-sitter-typescript.wasm', 'export function run(a: number, b?: number, ...rest: number[]): number { return a > 0 ? a : 0 }\n'],
  c: ['tree-sitter-c.wasm', 'int run(int a, int b) { if (a && b) return a; return b; }\n'],
  cpp: ['tree-sitter-cpp.wasm', 'int run(int a, int b) { if (a && b) return a; return b; }\n'],
  rust: ['tree-sitter-rust.wasm', 'fn run(a: i32, b: i32) -> i32 { if a > 0 && b > 0 { a } else { b } }\n'],
}

await Parser.init()
for (const [lang, [wasm, source]] of Object.entries(samples)) {
  const language = await Language.load(path.join(wasmDir, wasm))
  const parser = new Parser()
  parser.setLanguage(language)
  const tree = parser.parse(source)
  const types = new Set()
  const walk = (node) => {
    types.add(node.type)
    for (const child of node.children) walk(child)
  }
  walk(tree.rootNode)
  console.log('====', lang, '====')
  console.log([...types].sort().join(', '))
  console.log(tree.rootNode.toString())
}
