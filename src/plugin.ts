import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContextFormed, MessageSource, UserMessage } from '@deepseek-ai/dsh-llm'
import type { PostToolDecision } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { resolveConfig, type GuardConfig } from './config.js'
import { diagnose, formatViolations } from './diagnostics.js'
import { evaluateTurn, TurnCache } from './guard.js'
import type { CheckResult } from './analysis/types.js'
import { Snapshot, snapshotWorkspace } from './workspace.js'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'quality-guard': { kind: 'quality-guard' } & ContextFormed
  }
}

export const name = 'quality-guard'
export const inject = ['workingDirectory']

export interface Config extends Partial<GuardConfig> {}

export const Config: z<Config> = z.object({
  maxComplexity: z.number().default(8),
  maxTokens: z.number().default(850),
  maxParams: z.number().default(5),
  maxCallDepth: z.number().default(5),
  maxFileTokens: z.natural().default(5000),
  maxModuleTokens: z.natural().default(30000),
  maxNesting: z.natural().default(4),
  moduleRoots: z.array(z.string()).default([]),
  rules: z.dict(z.union([z.const('error'), z.const('warn'), z.const('off')])).default({}),
  maxRepairAttempts: z.natural().default(3),
  timeoutMs: z.number().min(1).default(15000),
  exclude: z.array(z.string()).default(['node_modules', 'dist', 'lib', 'build', 'target', 'vendor', '.git', '.dsh']),
})

const SOURCE: MessageSource = { kind: 'quality-guard' }

interface TurnState {
  baseline: Snapshot
  cache: TurnCache
  repairs: number
  active: boolean
  last?: CheckResult
}

const MUTATING = /^(write|edit|apply_patch|str_replace|bash|pwsh|shell|run_terminal_cmd)$/i

const labels = {
  blocked: '已拦截',
  warning: '仅告警',
  passed: '复检通过',
  repair: '要求继续修复',
  failed: '达到修复上限，未通过',
  incomplete: '检查未完成',
} as const

function notice(state: TurnState, result: CheckResult, status: keyof typeof labels = result.status): UserMessage {
  const { violations } = result
  const phase = status === 'repair' ? 'repair' : status === 'failed' ? 'final' : 'check'
  const summary = `quality-guard · ${labels[status]} ${violations[0]?.id ?? ''}`.trim()
  process.stderr.write(`[quality-guard] ${JSON.stringify({ phase, status, repairs: state.repairs, violations })}\n`)
  return createUserMessage({
    content: [{ type: 'text', text: `${summary}\n${formatViolations(violations)}` }],
    source: { ...SOURCE, form: 'notice', summary },
  })
}

function publish(agent: Agent, message: UserMessage): void {
  agent.session.append('user/message', message, { surfaceOp: 'append' })
}

export function apply(ctx: Context, rawConfig: Config): void {
  const config = resolveConfig(rawConfig)
  const states = new WeakMap<Agent, TurnState>()

  async function rootOf(agent: Agent, signal?: AbortSignal): Promise<string> {
    const workingDirectory = ctx.get('workingDirectory') as
      | { ensure?: (agent: Agent, signal: AbortSignal) => Promise<string>; get?: (session: Agent['session']) => string }
      | undefined
    if (workingDirectory?.ensure && signal) return workingDirectory.ensure(agent, signal)
    if (workingDirectory?.get) {
      const committed = workingDirectory.get(agent.session)
      if (committed) return committed
    }
    return process.cwd()
  }

  async function ensureBaseline(agent: Agent, signal?: AbortSignal): Promise<TurnState> {
    const existing = states.get(agent)
    if (existing) return existing
    const root = await rootOf(agent, signal)
    const timeout = AbortSignal.timeout(config.timeoutMs)
    const baseline = await snapshotWorkspace(root, config.exclude, timeout).catch(() => {
      const partial = new Snapshot()
      partial.issues.push({ kind: 'timeout', file: '.', line: 1, message: '建立回合基线超时' })
      return partial
    })
    const state = { baseline, repairs: 0, active: false, cache: new TurnCache() }
    states.set(agent, state)
    return state
  }

  async function inspect(agent: Agent, state: TurnState, signal: AbortSignal): Promise<CheckResult> {
    const timeout = AbortSignal.timeout(config.timeoutMs)
    const combined = AbortSignal.any([signal, timeout])
    try {
      const root = await rootOf(agent, combined)
      const current = await snapshotWorkspace(root, config.exclude, combined)
      if (!state.active) {
        state.active = current.size !== state.baseline.size
          || current.issues.length > 0
          || state.baseline.issues.length > 0
          || current.manifests.join('\n') !== state.baseline.manifests.join('\n')
          || [...current].some(([file, text]) => state.baseline.get(file) !== text)
      }
      if (!state.active) return { status: 'passed', violations: [] }
      if (state.baseline.issues.some(issue => issue.kind === 'timeout')) {
        return diagnose(state.baseline.issues, config)
      }
      const checked = await evaluateTurn(root, state.baseline, current, config, state.cache, combined)
      combined.throwIfAborted()
      return checked
    } catch {
      signal.throwIfAborted()
      state.active = true
      return diagnose([{
        kind: timeout.aborted ? 'timeout' : 'internal',
        file: '.',
        line: 1,
        message: timeout.aborted ? `检查超过 ${config.timeoutMs}ms` : '检查遇到内部错误',
      }], config)
    }
  }

  ctx.on('agent/pre-step', async ({ agent, messages }, next) => {
    if (messages.some(message => message.source.kind === 'user')) {
      states.delete(agent)
      await ensureBaseline(agent)
    }
    return next()
  })

  ctx.on('tools/post-execute', async (exec, result, next): Promise<PostToolDecision> => {
    const downstream = await next()
    if (!exec.agent) return downstream
    if (!MUTATING.test(exec.name) && !/write|edit|patch|bash|pwsh|shell/i.test(exec.name)) return downstream
    const state = await ensureBaseline(exec.agent, exec.signal)
    const checked = await inspect(exec.agent, state, exec.signal)
    const previous = state.last
    state.last = checked
    if (!state.active || (!checked.violations.length && !previous?.violations.length)) return downstream
    return {
      ...downstream,
      additionalContexts: [notice(state, checked), ...(downstream.additionalContexts ?? [])],
    }
  })

  ctx.on('agent/turn-stopping', async ({ agent, signal }) => {
    const state = await ensureBaseline(agent, signal)
    const result = await inspect(agent, state, signal)
    if (!state.active) {
      states.delete(agent)
      return
    }
    const blocking = result.violations.some(item => item.severity === 'error' && !item.id.startsWith('QG9'))
    if (blocking && state.repairs < config.maxRepairAttempts) {
      state.repairs += 1
      agent.steer(notice(state, result, 'repair'))
      return
    }
    const status = blocking ? 'failed' : result.status
    publish(agent, notice(state, result, status))
    states.delete(agent)
  })
}

export default { name, inject, apply, Config }
