import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Language, Parser } from 'web-tree-sitter';
import { WASM_GRAMMAR } from './languages.js';
const require = createRequire(import.meta.url);
let initPromise;
const languages = new Map();
const parsers = new Map();
function wasmPath(language) {
    return fileURLToPath(import.meta.resolve(`@2h2d/tree-sitter-wasms/wasm/${WASM_GRAMMAR[language]}`));
}
function runtimeWasm() {
    return path.join(path.dirname(require.resolve('web-tree-sitter')), 'web-tree-sitter.wasm');
}
export async function ensureParser() {
    if (!initPromise) {
        initPromise = Parser.init({
            locateFile(scriptName) {
                if (scriptName.endsWith('.wasm'))
                    return runtimeWasm();
                return scriptName;
            },
        });
    }
    await initPromise;
}
export async function parseSource(language, source) {
    await ensureParser();
    let parser = parsers.get(language);
    if (!parser) {
        let lang = languages.get(language);
        if (!lang) {
            lang = await Language.load(wasmPath(language));
            languages.set(language, lang);
        }
        parser = new Parser();
        parser.setLanguage(lang);
        parsers.set(language, parser);
    }
    const tree = parser.parse(source);
    if (!tree)
        throw new Error(`failed to parse ${language}`);
    return tree;
}
