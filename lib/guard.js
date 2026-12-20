import { analyzeProject } from './analysis/project.js';
import { compareAssertions } from './analysis/assertions.js';
import { compareErrors } from './analysis/error-handling.js';
import { sizeFindings } from './analysis/size.js';
import { diagnose } from './diagnostics.js';
import { Snapshot } from './workspace.js';
export { formatViolations } from './diagnostics.js';
export class TurnCache {
    baseline = new Map();
    latest = new Map();
}
function functionFindings(fn, config) {
    const measures = [
        ['complexity', '圈复杂度', config.maxComplexity],
        ['tokens', 'token 数', config.maxTokens],
        ['params', '参数个数', config.maxParams],
        ['nesting', '嵌套深度', config.maxNesting],
    ];
    return measures.flatMap(([kind, label, limit]) => {
        const actual = fn[kind];
        if (actual <= limit)
            return [];
        return [{ kind, file: fn.file, line: fn.startLine, name: fn.name, actual, limit,
                message: `函数 ${fn.name} ${label} ${actual} 超过 ${limit}` }];
    });
}
export async function evaluateTurn(root, before, after, config, cache = new TurnCache(), signal) {
    const previous = await analyzeProject(root, before, config, cache.baseline, signal);
    for (const [path, entry] of cache.baseline) {
        if (after.get(path) === entry.source)
            cache.latest.set(path, entry);
    }
    const current = await analyzeProject(root, after, config, cache.latest, signal);
    const old = new Map(previous.files.map(file => [file.file, file]));
    const findings = after instanceof Snapshot ? [...after.issues] : [];
    if (before instanceof Snapshot) {
        for (const issue of before.issues) {
            if (!findings.some(f => f.file === issue.file))
                findings.push({ ...issue, message: `基线：${issue.message}` });
        }
    }
    for (const file of current.files) {
        const prior = old.get(file.file);
        if (file.parseError) {
            findings.push({ kind: 'parse', file: file.file, line: 1, message: file.parseError });
            continue;
        }
        if (file === prior)
            continue;
        const hashes = new Map();
        for (const fn of prior?.functions ?? []) {
            const key = fn.identity + fn.bodyHash;
            hashes.set(key, (hashes.get(key) ?? 0) + 1);
        }
        for (const fn of file.functions) {
            const key = fn.identity + fn.bodyHash;
            const count = hashes.get(key) ?? 0;
            if (count)
                hashes.set(key, count - 1);
            else
                findings.push(...functionFindings(fn, config));
        }
        if (file.assertions)
            findings.push(...compareAssertions(prior?.assertions, file.assertions));
        if (file.errors)
            findings.push(...compareErrors(prior?.errors, file.errors));
    }
    findings.push(...sizeFindings(previous.files, current.files, before instanceof Snapshot ? before.manifests : [], after instanceof Snapshot ? after.manifests : [], config));
    const previousDepth = new Map(previous.depths.map(item => [item.identity, item.depth]));
    for (const item of current.depths) {
        if (item.depth <= Math.max(config.maxCallDepth, previousDepth.get(item.identity) ?? 0))
            continue;
        findings.push({
            kind: 'callDepth', file: item.file, name: item.name, line: item.startLine,
            actual: item.depth, limit: config.maxCallDepth,
            message: `函数 ${item.name} 调用链深度 ${item.depth} 超过 ${config.maxCallDepth}（${item.chain.join(' → ')}）`,
        });
    }
    return diagnose(findings, config, current.files);
}
