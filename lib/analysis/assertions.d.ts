import type { Node } from 'web-tree-sitter';
import type { Finding, LanguageId } from './types.js';
interface Check {
    line: number;
    label: string;
    exact?: string;
    weak?: string;
}
interface Test {
    key: string;
    name: string;
    line: number;
    checks: Check[];
}
export interface AssertionSummary {
    file: string;
    issues: {
        key: string;
        finding: Finding;
    }[];
    tests: Test[];
}
export declare function analyzeAssertions(root: Node, language: LanguageId, file: string): AssertionSummary;
export declare function compareAssertions(before: AssertionSummary | undefined, after: AssertionSummary): Finding[];
export {};
