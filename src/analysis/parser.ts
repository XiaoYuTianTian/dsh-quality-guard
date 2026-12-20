import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Language, Parser } from 'web-tree-sitter'
import { WASM_GRAMMAR } from './languages.js'
import type { LanguageId } from './types.js'

const require = createRequire(import.meta.url)

let initPromise: Promise<void> | undefined
const languages = new Map<LanguageId, Language>()
const parsers = new Map<LanguageId, Parser>()

function wasmPath(language: LanguageId): string {
  return fileURLToPath(import.meta.resolve(`@2h2d/tree-sitter-wasms/wasm/${WASM_GRAMMAR[language]}`))
}

function runtimeWasm(): string {
  return path.join(path.dirname(require.resolve('web-tree-sitter')), 'web-tree-sitter.wasm')
}

export async function ensureParser(): Promise<void> {
  if (!initPromise) {
    initPromise = Parser.init({
      locateFile(scriptName: string) {
        if (scriptName.endsWith('.wasm')) return runtimeWasm()
        return scriptName
      },
    })
  }
  await initPromise
}

export async function parseSource(language: LanguageId, source: string) {
  await ensureParser()
  let parser = parsers.get(language)
  if (!parser) {
    let lang = languages.get(language)
    if (!lang) {
      lang = await Language.load(wasmPath(language))
      languages.set(language, lang)
    }
    parser = new Parser()
    parser.setLanguage(lang)
    parsers.set(language, parser)
  }
  const tree = parser.parse(source)
  if (!tree) throw new Error(`failed to parse ${language}`)
  return tree
}
