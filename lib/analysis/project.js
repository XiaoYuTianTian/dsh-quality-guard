import { analyzeSource } from './analyze.js';
import { computeCallDepths } from './call-graph.js';
export async function analyzeProject(_root, files, config, cache = new Map(), signal) {
    const analyses = [];
    for (const [file, source] of files) {
        signal?.throwIfAborted();
        const entry = cache.get(file);
        if (entry?.source === source) {
            analyses.push(entry.analysis);
            continue;
        }
        const analysis = await analyzeSource(file, source, config);
        cache.set(file, { source, analysis });
        analyses.push(analysis);
        // Yield to cancellation and timeout handlers between synchronous WASM parses.
        await new Promise(resolve => setImmediate(resolve));
    }
    signal?.throwIfAborted();
    const functions = analyses.flatMap(item => item.functions);
    return {
        files: analyses,
        functions,
        depths: computeCallDepths(functions),
    };
}
