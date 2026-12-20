import { analyzeProject } from './analysis/project.js';
function fnKey(fn) {
    return `${fn.file}#${fn.name}`;
}
function changedFunctions(before, after) {
    const previous = new Map(before.map(fn => [fnKey(fn), fn.bodyHash]));
    return after.filter((fn) => previous.get(fnKey(fn)) !== fn.bodyHash);
}
export function formatViolations(violations) {
    if (violations.length === 0)
        return '质量护栏：未发现需要修复的问题。';
    const lines = ['质量护栏发现以下问题，请先修复再结束：'];
    for (const item of violations) {
        lines.push(`- ${item.message}`);
    }
    return lines.join('\n');
}
export async function evaluateTurn(root, before, after, config) {
    const previous = await analyzeProject(root, before, config);
    const current = await analyzeProject(root, after, config);
    const changed = changedFunctions(previous.functions, current.functions);
    const changedKeys = new Set(changed.map(fnKey));
    const violations = [];
    for (const file of current.files) {
        if (file.parseError && after.get(file.file) !== before.get(file.file)) {
            violations.push({
                kind: 'parse',
                file: file.file,
                message: `${file.file} 解析失败：${file.parseError}`,
            });
        }
    }
    for (const fn of changed) {
        if (fn.complexity > config.maxComplexity) {
            violations.push({
                kind: 'complexity',
                file: fn.file,
                name: fn.name,
                line: fn.startLine,
                actual: fn.complexity,
                limit: config.maxComplexity,
                message: `${fn.file}:${fn.startLine} 函数 ${fn.name} 圈复杂度 ${fn.complexity} 超过 ${config.maxComplexity}`,
            });
        }
        if (fn.tokens > config.maxTokens) {
            violations.push({
                kind: 'tokens',
                file: fn.file,
                name: fn.name,
                line: fn.startLine,
                actual: fn.tokens,
                limit: config.maxTokens,
                message: `${fn.file}:${fn.startLine} 函数 ${fn.name} token 数 ${fn.tokens} 超过 ${config.maxTokens}`,
            });
        }
        if (fn.params > config.maxParams) {
            violations.push({
                kind: 'params',
                file: fn.file,
                name: fn.name,
                line: fn.startLine,
                actual: fn.params,
                limit: config.maxParams,
                message: `${fn.file}:${fn.startLine} 函数 ${fn.name} 参数个数 ${fn.params} 超过 ${config.maxParams}`,
            });
        }
    }
    const previousDepth = new Map(previous.depths.map(item => [`${item.file}#${item.name}`, item.depth]));
    for (const item of current.depths) {
        if (item.depth <= config.maxCallDepth)
            continue;
        const key = `${item.file}#${item.name}`;
        const beforeDepth = previousDepth.get(key) ?? 0;
        const involved = item.chain.some(name => [...changedKeys].some(changedKey => changedKey.endsWith(`#${name}`)));
        if (!involved && item.depth <= beforeDepth)
            continue;
        if (involved || item.depth > beforeDepth) {
            violations.push({
                kind: 'callDepth',
                file: item.file,
                name: item.name,
                line: item.startLine,
                actual: item.depth,
                limit: config.maxCallDepth,
                message: `${item.file}:${item.startLine} 函数 ${item.name} 调用链深度 ${item.depth} 超过 ${config.maxCallDepth}（${item.chain.join(' → ')}）`,
            });
        }
    }
    return { violations };
}
