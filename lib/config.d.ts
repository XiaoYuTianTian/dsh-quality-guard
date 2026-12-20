export interface GuardConfig {
    maxComplexity: number;
    maxTokens: number;
    maxParams: number;
    maxCallDepth: number;
    maxFileTokens: number;
    maxModuleTokens: number;
    maxNesting: number;
    moduleRoots: string[];
    rules: Record<string, 'error' | 'warn' | 'off'>;
    maxRepairAttempts: number;
    timeoutMs: number;
    exclude: string[];
}
export declare const DEFAULT_CONFIG: GuardConfig;
export declare function resolveConfig(input: Partial<GuardConfig> | undefined): GuardConfig;
