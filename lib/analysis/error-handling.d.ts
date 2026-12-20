import type { Node } from 'web-tree-sitter';
import type { Finding, LanguageId } from './types.js';
type Action = 'empty' | 'log' | 'default' | 'success' | 'directSuccess' | 'throw' | 'go' | 'rust' | 'stdio';
interface Site {
    key: string;
    handlerKey?: string;
    action: Action;
    line: number;
    name?: string;
}
export interface ErrorSummary {
    file: string;
    sites: Site[];
}
export declare function analyzeErrors(root: Node, language: LanguageId, file: string): ErrorSummary;
export declare function compareErrors(before: ErrorSummary | undefined, after: ErrorSummary): Finding[];
export {};
