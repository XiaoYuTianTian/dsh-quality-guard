import type { LanguageId } from './types.js';
export declare function languageFromPath(file: string): LanguageId | undefined;
export declare const FUNCTION_TYPES: Record<LanguageId, readonly string[]>;
export declare const PARAM_LIST_TYPES: Record<LanguageId, readonly string[]>;
export declare const PARAM_TYPES: Record<LanguageId, readonly string[]>;
export declare const DECISION_TYPES: Record<LanguageId, readonly string[]>;
export declare const CALL_TYPES: Record<LanguageId, readonly string[]>;
export declare const COMMENT_TYPES: Set<string>;
export declare const WASM_GRAMMAR: Record<LanguageId, string>;
