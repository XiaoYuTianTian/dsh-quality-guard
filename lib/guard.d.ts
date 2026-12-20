import type { GuardConfig } from './config.js';
import type { Violation } from './analysis/types.js';
export declare function formatViolations(violations: Violation[]): string;
export declare function evaluateTurn(root: string, before: Map<string, string>, after: Map<string, string>, config: GuardConfig): Promise<{
    violations: Violation[];
}>;
