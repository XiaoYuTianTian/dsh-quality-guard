import type { AssertionSummary } from './assertions.js';
import type { ErrorSummary } from './error-handling.js';
import type { RULES } from '../diagnostics.js';
export type LanguageId = 'java' | 'go' | 'python' | 'typescript' | 'tsx' | 'c' | 'cpp' | 'rust';
export interface FunctionMetric {
    file: string;
    language: LanguageId;
    name: string;
    startLine: number;
    endLine: number;
    complexity: number;
    tokens: number;
    params: number;
    nesting: number;
    identity: string;
    bodyHash: string;
    callees: string[];
}
export interface CallDepthMetric {
    identity: string;
    file: string;
    name: string;
    startLine: number;
    depth: number;
    chain: string[];
}
export interface FileAnalysis {
    file: string;
    language: LanguageId;
    tokens: number;
    assertions?: AssertionSummary;
    errors?: ErrorSummary;
    exceptions?: Map<number, string>;
    functions: FunctionMetric[];
    parseError?: string;
}
export interface Finding {
    kind: keyof typeof RULES;
    file: string;
    name?: string;
    line: number;
    actual?: number;
    limit?: number;
    message: string;
}
export interface Violation extends Finding {
    id: string;
    severity: 'error' | 'warn';
    suggestion: string;
}
export interface CheckResult {
    status: 'blocked' | 'passed' | 'warning' | 'incomplete';
    violations: Violation[];
}
