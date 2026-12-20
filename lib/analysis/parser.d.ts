import type { LanguageId } from './types.js';
export declare function ensureParser(): Promise<void>;
export declare function parseSource(language: LanguageId, source: string): Promise<import("web-tree-sitter").Tree>;
