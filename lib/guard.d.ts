import type { GuardConfig } from './config.js';
import { type AnalysisCache } from './analysis/project.js';
import type { CheckResult } from './analysis/types.js';
export { formatViolations } from './diagnostics.js';
export declare class TurnCache {
    baseline: AnalysisCache;
    latest: AnalysisCache;
}
export declare function evaluateTurn(root: string, before: Map<string, string>, after: Map<string, string>, config: GuardConfig, cache?: TurnCache, signal?: AbortSignal): Promise<CheckResult>;
