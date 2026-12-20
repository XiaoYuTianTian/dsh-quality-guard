import type { GuardConfig } from '../config.js';
import type { CallDepthMetric, FileAnalysis, FunctionMetric } from './types.js';
export declare function analyzeProject(_root: string, files: Map<string, string>, config: GuardConfig): Promise<{
    files: FileAnalysis[];
    depths: CallDepthMetric[];
    functions: FunctionMetric[];
}>;
