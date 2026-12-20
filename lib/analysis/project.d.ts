import type { GuardConfig } from '../config.js';
import type { CallDepthMetric, FileAnalysis, FunctionMetric } from './types.js';
export type AnalysisCache = Map<string, {
    source: string;
    analysis: FileAnalysis;
}>;
export declare function analyzeProject(_root: string, files: Map<string, string>, config: GuardConfig, cache?: AnalysisCache, signal?: AbortSignal): Promise<{
    files: FileAnalysis[];
    depths: CallDepthMetric[];
    functions: FunctionMetric[];
}>;
