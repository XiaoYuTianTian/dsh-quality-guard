import type { GuardConfig } from '../config.js'
import { analyzeSource } from './analyze.js'
import { computeCallDepths } from './call-graph.js'
import type { CallDepthMetric, FileAnalysis, FunctionMetric } from './types.js'

export async function analyzeProject(
  _root: string,
  files: Map<string, string>,
  config: GuardConfig,
): Promise<{ files: FileAnalysis[]; depths: CallDepthMetric[]; functions: FunctionMetric[] }> {
  const analyses: FileAnalysis[] = []
  for (const [file, source] of files) {
    analyses.push(await analyzeSource(file, source, config))
  }
  const functions = analyses.flatMap(item => item.functions)
  return {
    files: analyses,
    functions,
    depths: computeCallDepths(functions),
  }
}
