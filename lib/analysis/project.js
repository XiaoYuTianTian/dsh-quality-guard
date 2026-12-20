import { analyzeSource } from './analyze.js';
import { computeCallDepths } from './call-graph.js';
export async function analyzeProject(_root, files, config) {
    const analyses = [];
    for (const [file, source] of files) {
        analyses.push(await analyzeSource(file, source, config));
    }
    const functions = analyses.flatMap(item => item.functions);
    return {
        files: analyses,
        functions,
        depths: computeCallDepths(functions),
    };
}
