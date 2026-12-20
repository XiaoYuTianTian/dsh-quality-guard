export interface GuardConfig {
  maxComplexity: number
  maxTokens: number
  maxParams: number
  maxCallDepth: number
  maxFileTokens: number
  maxModuleTokens: number
  maxNesting: number
  moduleRoots: string[]
  rules: Record<string, 'error' | 'warn' | 'off'>
  maxRepairAttempts: number
  timeoutMs: number
  exclude: string[]
}

export const DEFAULT_CONFIG: GuardConfig = {
  maxComplexity: 8,
  maxTokens: 850,
  maxParams: 5,
  maxCallDepth: 5,
  maxFileTokens: 5000,
  maxModuleTokens: 30000,
  maxNesting: 4,
  moduleRoots: [],
  rules: {},
  maxRepairAttempts: 3,
  timeoutMs: 15000,
  exclude: ['node_modules', 'dist', 'lib', 'build', 'target', 'vendor', '.git', '.dsh'],
}

export function resolveConfig(input: Partial<GuardConfig> | undefined): GuardConfig {
  return {
    maxComplexity: input?.maxComplexity ?? DEFAULT_CONFIG.maxComplexity,
    maxTokens: input?.maxTokens ?? DEFAULT_CONFIG.maxTokens,
    maxParams: input?.maxParams ?? DEFAULT_CONFIG.maxParams,
    maxCallDepth: input?.maxCallDepth ?? DEFAULT_CONFIG.maxCallDepth,
    maxFileTokens: input?.maxFileTokens ?? DEFAULT_CONFIG.maxFileTokens,
    maxModuleTokens: input?.maxModuleTokens ?? DEFAULT_CONFIG.maxModuleTokens,
    maxNesting: input?.maxNesting ?? DEFAULT_CONFIG.maxNesting,
    moduleRoots: input?.moduleRoots ?? [],
    rules: input?.rules ?? {},
    maxRepairAttempts: input?.maxRepairAttempts ?? DEFAULT_CONFIG.maxRepairAttempts,
    timeoutMs: input?.timeoutMs ?? DEFAULT_CONFIG.timeoutMs,
    exclude: input?.exclude ?? DEFAULT_CONFIG.exclude,
  }
}
