import type { CallDepthMetric, FunctionMetric } from './types.js'

function keyOf(fn: FunctionMetric): string {
  return `${fn.identity}#${fn.startLine}`
}

export function computeCallDepths(functions: FunctionMetric[]): CallDepthMetric[] {
  const byName = new Map<string, FunctionMetric[]>()
  for (const fn of functions) {
    const list = byName.get(fn.name) ?? []
    list.push(fn)
    byName.set(fn.name, list)
  }

  const edges = new Map<string, string[]>()
  const nodes = new Map<string, FunctionMetric>()
  for (const fn of functions) {
    const from = keyOf(fn)
    nodes.set(from, fn)
    const targets: string[] = []
    for (const callee of fn.callees) {
      const matches = byName.get(callee) ?? []
      if (matches.length !== 1) continue
      targets.push(keyOf(matches[0]!))
    }
    edges.set(from, targets)
  }

  const memo = new Map<string, { depth: number; chain: string[] }>()

  function longest(from: string, stack: Set<string>): { depth: number; chain: string[] } {
    const cached = memo.get(from)
    if (cached) return cached
    if (stack.has(from)) return { depth: 0, chain: [nodes.get(from)?.name ?? from] }
    stack.add(from)
    let best = { depth: 0, chain: [nodes.get(from)?.name ?? from] }
    for (const to of edges.get(from) ?? []) {
      if (stack.has(to)) continue
      const next = longest(to, stack)
      if (next.depth + 1 > best.depth) {
        best = { depth: next.depth + 1, chain: [nodes.get(from)?.name ?? from, ...next.chain] }
      }
    }
    stack.delete(from)
    memo.set(from, best)
    return best
  }

  return functions.map((fn) => {
    const result = longest(keyOf(fn), new Set())
    return {
      identity: fn.identity,
      file: fn.file,
      name: fn.name,
      startLine: fn.startLine,
      depth: result.depth,
      chain: result.chain,
    }
  })
}
