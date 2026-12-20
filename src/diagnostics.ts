import type { CheckResult, FileAnalysis, Finding, Violation } from './analysis/types.js'
import type { GuardConfig } from './config.js'

export const RULES = {
  complexity: ['QG101', 'error', '拆分判断或使用提前返回。'],
  tokens: ['QG102', 'error', '提取职责独立的函数。'],
  params: ['QG103', 'error', '合并相关参数或拆分职责，保持调用方行为。'],
  callDepth: ['QG104', 'error', '减少无意义的调用中转。'],
  fileTokens: ['QG105', 'error', '按职责拆分文件。'],
  moduleTokens: ['QG106', 'error', '移除重复实现或重新划分模块职责。'],
  nesting: ['QG107', 'error', '用守卫条件减少嵌套。'],
  invalidAssertion: ['QG201', 'error', '验证实际返回值或可观察的副作用。'],
  weakAssertion: ['QG202', 'warn', '确认测试仍能识别错误结果。'],
  skipTest: ['QG203', 'warn', '确认没有意外缩小测试范围。'],
  swallowedError: ['QG301', 'error', '处理或传播错误；有意忽略时注明原因。'],
  fallback: ['QG302', 'warn', '确认降级符合约定并保留失败信号。'],
  weakenedError: ['QG303', 'warn', '确认调用方能区分失败与成功。'],
  parse: ['QG901', 'error', '检查语法和解析器支持范围。'],
  timeout: ['QG902', 'error', '缩小扫描范围或提高 timeoutMs。'],
  skipped: ['QG903', 'error', '检查读取权限、文件大小和排除配置。'],
  internal: ['QG904', 'error', '检查插件和解析器安装。'],
} as const

export function diagnose(findings: Finding[], config: GuardConfig, files: FileAnalysis[] = []): CheckResult {
  const exceptions = new Map(files.map(f => [f.file, f.exceptions]))
  const violations: Violation[] = []
  let incomplete = false
  for (const finding of findings) {
    const [id, defaultLevel, suggestion] = RULES[finding.kind]
    // Coverage failures must remain visible even in a warning-only ruleset.
    const operational = id.startsWith('QG9')
    if (operational) incomplete = true
    const severity = operational ? defaultLevel : config.rules[id] ?? defaultLevel
    if (severity === 'off') continue
    if (!operational && exceptions.get(finding.file)?.get(finding.line) === id) continue
    violations.push({ ...finding, id, severity, suggestion })
  }
  const blocked = violations.some(v => v.severity === 'error' && !v.id.startsWith('QG9'))
  const status = incomplete ? 'incomplete' : blocked ? 'blocked' : violations.length ? 'warning' : 'passed'
  return { status, violations }
}

export function formatViolations(violations: Violation[]): string {
  if (!violations.length) return '质量护栏：复检通过。'
  const incomplete = violations.some(v => v.id.startsWith('QG9'))
  const blocked = violations.some(v => v.severity === 'error')
  const title = incomplete ? '检查未完成' : blocked ? '拦截，请先修复 error 再结束' : '仅告警，不阻止结束'
  const lines = [`质量护栏：${title}`]
  for (const v of violations.slice(0, 20)) {
    const location = `${v.file}:${v.line}`
    const text = v.message.startsWith(location) ? v.message : `${location} ${v.message}`
    lines.push(`[${v.id} ${v.severity}] ${text}。${v.suggestion}`)
  }
  if (violations.length > 20) lines.push(`另有 ${violations.length - 20} 项。`)
  return lines.join('\n')
}
