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
    bodyHash: string;
    callees: string[];
}
export interface CallDepthMetric {
    file: string;
    name: string;
    startLine: number;
    depth: number;
    chain: string[];
}
export interface FileAnalysis {
    file: string;
    language: LanguageId;
    functions: FunctionMetric[];
    parseError?: string;
}
export interface Violation {
    kind: 'complexity' | 'tokens' | 'params' | 'callDepth' | 'parse' | 'timeout';
    file: string;
    name?: string;
    line?: number;
    actual?: number;
    limit?: number;
    message: string;
}
