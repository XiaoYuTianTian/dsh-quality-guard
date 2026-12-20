import { createUserMessage } from '@deepseek-ai/dsh-llm';
import z from '@deepseek-ai/schemastery';
import { resolveConfig } from './config.js';
import { evaluateTurn, formatViolations } from './guard.js';
import { snapshotWorkspace } from './workspace.js';
export const name = 'quality-guard';
export const inject = ['workingDirectory'];
export const Config = z.object({
    maxComplexity: z.number().default(8),
    maxTokens: z.number().default(850),
    maxParams: z.number().default(5),
    maxCallDepth: z.number().default(5),
    maxRepairAttempts: z.number().default(3),
    timeoutMs: z.number().default(15000),
    exclude: z.array(z.string()).default(['node_modules', 'dist', 'lib', 'build', 'target', 'vendor', '.git', '.dsh']),
});
const SOURCE = { kind: 'quality-guard' };
const MUTATING = /^(write|edit|apply_patch|str_replace|bash|pwsh|shell|run_terminal_cmd)$/i;
function withTimeout(promise, timeoutMs) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`quality-guard timed out after ${timeoutMs}ms`)), timeoutMs);
        promise.then((value) => {
            clearTimeout(timer);
            resolve(value);
        }, (error) => {
            clearTimeout(timer);
            reject(error);
        });
    });
}
export function apply(ctx, rawConfig) {
    const config = resolveConfig(rawConfig);
    const states = new WeakMap();
    async function rootOf(agent, signal) {
        const workingDirectory = ctx.get('workingDirectory');
        if (workingDirectory?.ensure && signal)
            return workingDirectory.ensure(agent, signal);
        if (workingDirectory?.get) {
            const committed = workingDirectory.get(agent.session);
            if (committed)
                return committed;
        }
        return process.cwd();
    }
    async function ensureBaseline(agent, signal) {
        const existing = states.get(agent);
        if (existing)
            return existing;
        const root = await rootOf(agent, signal);
        const baseline = await snapshotWorkspace(root, config.exclude);
        const state = { baseline, repairs: 0, lastMessage: '' };
        states.set(agent, state);
        return state;
    }
    async function inspect(agent, signal) {
        const state = await ensureBaseline(agent, signal);
        const root = await rootOf(agent, signal);
        const current = await snapshotWorkspace(root, config.exclude);
        const result = await withTimeout(evaluateTurn(root, state.baseline, current, config), config.timeoutMs);
        state.lastMessage = formatViolations(result.violations);
        return { state, result };
    }
    ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
        if (messages.some(message => message.source.kind === 'user')) {
            states.delete(agent);
            await ensureBaseline(agent);
        }
        return next();
    });
    ctx.on('tools/post-execute', async (exec, result, next) => {
        const downstream = await next();
        if (!exec.agent || result.isError)
            return downstream;
        if (!MUTATING.test(exec.name) && !/write|edit|patch|bash|pwsh|shell/i.test(exec.name))
            return downstream;
        try {
            const { result: checked } = await inspect(exec.agent, exec.signal);
            if (checked.violations.length === 0)
                return downstream;
            const message = createUserMessage({
                content: [{ type: 'text', text: formatViolations(checked.violations) }],
                source: { ...SOURCE, form: 'notice', summary: `quality-guard ${checked.violations.length}` },
            });
            return {
                ...downstream,
                additionalContexts: [message, ...(downstream.additionalContexts ?? [])],
            };
        }
        catch (error) {
            const text = error instanceof Error ? error.message : String(error);
            const message = createUserMessage({
                content: [{ type: 'text', text: `质量护栏检查未完成：${text}` }],
                source: { ...SOURCE, form: 'notice', summary: 'quality-guard incomplete' },
            });
            return {
                ...downstream,
                additionalContexts: [message, ...(downstream.additionalContexts ?? [])],
            };
        }
    });
    ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
        try {
            const { state, result } = await inspect(agent, signal);
            if (result.violations.length === 0) {
                states.delete(agent);
                return;
            }
            if (state.repairs >= config.maxRepairAttempts) {
                states.delete(agent);
                return;
            }
            state.repairs += 1;
            agent.steer(createUserMessage({
                content: [{ type: 'text', text: `${formatViolations(result.violations)}\n请立即修改上述函数，修复后才能结束。` }],
                source: { ...SOURCE, form: 'notice', summary: 'quality-guard repair' },
            }));
        }
        catch (error) {
            const text = error instanceof Error ? error.message : String(error);
            agent.steer(createUserMessage({
                content: [{ type: 'text', text: `质量护栏检查未完成：${text}` }],
                source: { ...SOURCE, form: 'notice', summary: 'quality-guard incomplete' },
            }));
        }
    });
}
export default { name, inject, apply, Config };
