import type { GuardConfig } from '../config.js'
import { analyzeSource } from './analyze.js'
import { computeCallDepths } from './call-graph.js'
import type { CallDepthMetric, FileAnalysis, FunctionMetric } from './types.js'

// Per turn, retain just the baseline and the latest analysis of each file.
export type AnalysisCache = Map<string, { source: string; analysis: FileAnalysis }>

export async function analyzeProject(
  _root: string,
  files: Map<string, string>,
  config: GuardConfig,
  cache: AnalysisCache = new Map(),
  signal?: AbortSignal,
): Promise<{ files: FileAnalysis[]; depths: CallDepthMetric[]; functions: FunctionMetric[] }> {
  const analyses: FileAnalysis[] = []
  for (const [file, source] of files) {
    signal?.throwIfAborted()
    const entry = cache.get(file)
    if (entry?.source === source) {
      analyses.push(entry.analysis)
      continue
    }
    const analysis = await analyzeSource(file, source, config)
    cache.set(file, { source, analysis })
    analyses.push(analysis)
    // Yield to cancellation and timeout handlers between synchronous WASM parses.
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  signal?.throwIfAborted()
  const functions = analyses.flatMap(item => item.functions)
  return {
    files: analyses,
    functions,
    depths: computeCallDepths(functions),
  }
}
