import { posix as path } from 'node:path'
import type { Node } from 'web-tree-sitter'
import type { GuardConfig } from '../config.js'
import { COMMENT_TYPES, FUNCTION_TYPES } from './languages.js'
import type { FileAnalysis, Finding, LanguageId } from './types.js'

export function fileTokens(root: Node): number {
  let tokens = 0
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()!
    if (COMMENT_TYPES.has(node.type)) continue
    if (node.childCount === 0) {
      if (node.text.trim()) tokens++
    } else {
      for (const child of node.children) stack.push(child)
    }
  }
  return tokens
}

// Count a control structure once, not once more for its case/catch/elif arms.
const controls = new Set([
  'if_statement', 'if_expression', 'if_let_expression', 'conditional_expression', 'ternary_expression',
  'for_statement', 'for_in_statement', 'enhanced_for_statement', 'for_range_loop', 'for_expression',
  'while_statement', 'while_expression', 'while_let_expression', 'do_statement', 'loop_expression',
  'switch_statement', 'switch_expression', 'expression_switch_statement', 'type_switch_statement',
  'select_statement', 'match_statement', 'match_expression', 'try_statement', 'try_with_resources_statement',
])

const closures = new Set([
  'lambda', 'lambda_expression', 'func_literal', 'closure_expression',
  'generator_function', 'generator_function_declaration',
])

function isElseIf(node: Node): boolean {
  if (node.type !== 'if_statement' && node.type !== 'if_expression') return false
  const parent = node.parent
  // Go and Java use a direct alternative; other grammars wrap it in else_clause.
  return parent?.type === 'else_clause'
    || (parent?.type === node.type && parent.childForFieldName('alternative')?.id === node.id)
}

export function nestingDepth(fn: Node, language: LanguageId): number {
  const body = fn.childForFieldName('body')
  if (!body) return 0
  let max = 0
  const stack = [{ node: body, depth: 0 }]
  while (stack.length) {
    const { node, depth } = stack.pop()!
    if (FUNCTION_TYPES[language].includes(node.type) || closures.has(node.type)) continue
    const level = controls.has(node.type) && !isElseIf(node) ? depth + 1 : depth
    max = Math.max(max, level)
    for (const child of node.namedChildren) stack.push({ node: child, depth: level })
  }
  return max
}

function relative(value: string): string {
  return path.normalize(value.replaceAll('\\', '/')).replace(/\/$/, '')
}

const sourceRoots = ['src/main/java', 'src/test/java', 'src', 'source', 'app', 'lib']

function fallbackModule(file: string): string {
  const root = sourceRoots.find(dir => file.startsWith(`${dir}/`)) ?? ''
  const rest = root ? file.slice(root.length + 1) : file
  const slash = rest.indexOf('/')
  return slash < 0 ? root || '.' : path.join(root, rest.slice(0, slash))
}

function moduleFor(file: string, explicit: Set<string>, manifests: Set<string>): string {
  let nearest: string | undefined
  let dir = path.dirname(file)
  while (true) {
    if (explicit.has(dir)) return dir
    if (manifests.has(dir)) nearest ??= dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return nearest ?? fallbackModule(file)
}

interface ModuleSize {
  total: number
  members: Map<string, number>
}

function groupFiles(files: Map<string, number>, manifests: string[], explicit: Set<string>) {
  const roots = new Set(manifests.map(file => path.dirname(relative(file))))
  const modules = new Map<string, ModuleSize>()
  for (const [file, tokens] of files) {
    const name = moduleFor(file, explicit, roots)
    const group = modules.get(name) ?? { total: 0, members: new Map<string, number>() }
    group.total += tokens
    group.members.set(file, tokens)
    modules.set(name, group)
  }
  return modules
}

function largestIncrease(current: ModuleSize, previous?: ModuleSize) {
  let file = ''
  let delta = 0
  for (const [path, tokens] of current.members) {
    // A file migrating from a different module contributes its full size here.
    const increase = tokens - (previous?.members.get(path) ?? 0)
    if (increase > delta || (increase === delta && path < file)) {
      file = path
      delta = increase
    }
  }
  return { file, delta }
}

export function sizeFindings(
  before: FileAnalysis[],
  after: FileAnalysis[],
  beforeManifests: string[],
  afterManifests: string[],
  config: GuardConfig,
): Finding[] {
  const findings: Finding[] = []
  const oldFiles = new Map(before.map(item => [relative(item.file), item.tokens]))
  const newFiles = new Map(after.map(item => [relative(item.file), item.tokens]))
  const { maxFileTokens, maxModuleTokens } = config
  for (const [file, actual] of newFiles) {
    if (actual <= maxFileTokens || actual <= (oldFiles.get(file) ?? 0)) continue
    findings.push({
      kind: 'fileTokens', file, line: 1, actual, limit: maxFileTokens,
      message: `${file}:1 文件 token 数 ${actual} 超过限制 ${maxFileTokens}`,
    })
  }

  const explicit = new Set(config.moduleRoots.map(relative))
  const previous = groupFiles(oldFiles, beforeManifests, explicit)
  const current = groupFiles(newFiles, afterManifests, explicit)
  for (const [name, group] of current) {
    const old = previous.get(name)
    const actual = group.total
    if (actual <= maxModuleTokens || actual <= (old?.total ?? 0)) continue
    const { file, delta } = largestIncrease(group, old)
    findings.push({
      kind: 'moduleTokens', name, file, line: 1, actual, limit: maxModuleTokens,
      message: `模块 ${name} 的 token 数 ${actual} 超过限制 ${maxModuleTokens}，增量最大文件：${file} (+${delta})`,
    })
  }
  return findings
}
