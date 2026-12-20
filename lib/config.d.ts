export interface GuardConfig {
    maxComplexity: number;
    maxTokens: number;
    maxParams: number;
    maxCallDepth: number;
    maxRepairAttempts: number;
    timeoutMs: number;
    exclude: string[];
}
export declare const DEFAULT_CONFIG: GuardConfig;
export declare function resolveConfig(input: Partial<GuardConfig> | undefined): GuardConfig;
