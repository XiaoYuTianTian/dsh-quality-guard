import type { Node } from 'web-tree-sitter';
import type { GuardConfig } from '../config.js';
import type { FileAnalysis, Finding, LanguageId } from './types.js';
export declare function fileTokens(root: Node): number;
export declare function nestingDepth(fn: Node, language: LanguageId): number;
export declare function sizeFindings(before: FileAnalysis[], after: FileAnalysis[], beforeManifests: string[], afterManifests: string[], config: GuardConfig): Finding[];
