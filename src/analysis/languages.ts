import type { LanguageId } from './types.js'

const EXT: Record<string, LanguageId> = {
  '.java': 'java',
  '.go': 'go',
  '.py': 'python',
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.c': 'c',
  '.h': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cxx': 'cpp',
  '.hpp': 'cpp',
  '.hh': 'cpp',
  '.hxx': 'cpp',
  '.rs': 'rust',
}

export function languageFromPath(file: string): LanguageId | undefined {
  const lower = file.toLowerCase()
  const dot = lower.lastIndexOf('.')
  if (dot < 0) return undefined
  return EXT[lower.slice(dot)]
}

export const FUNCTION_TYPES: Record<LanguageId, readonly string[]> = {
  java: ['method_declaration', 'constructor_declaration'],
  go: ['function_declaration', 'method_declaration'],
  python: ['function_definition'],
  typescript: ['function_declaration', 'method_definition', 'function_expression', 'arrow_function'],
  tsx: ['function_declaration', 'method_definition', 'function_expression', 'arrow_function'],
  c: ['function_definition'],
  cpp: ['function_definition'],
  rust: ['function_item'],
}

export const PARAM_LIST_TYPES: Record<LanguageId, readonly string[]> = {
  java: ['formal_parameters'],
  go: ['parameter_list'],
  python: ['parameters'],
  typescript: ['formal_parameters'],
  tsx: ['formal_parameters'],
  c: ['parameter_list'],
  cpp: ['parameter_list'],
  rust: ['parameters'],
}

export const PARAM_TYPES: Record<LanguageId, readonly string[]> = {
  java: ['formal_parameter', 'spread_parameter', 'receiver_parameter'],
  go: ['parameter_declaration', 'variadic_parameter_declaration'],
  python: ['identifier', 'typed_parameter', 'default_parameter', 'typed_default_parameter', 'list_splat_pattern', 'dictionary_splat_pattern'],
  typescript: ['required_parameter', 'optional_parameter', 'rest_parameter'],
  tsx: ['required_parameter', 'optional_parameter', 'rest_parameter'],
  c: ['parameter_declaration'],
  cpp: ['parameter_declaration', 'optional_parameter_declaration', 'variadic_parameter_declaration'],
  rust: ['parameter', 'self_parameter'],
}

export const DECISION_TYPES: Record<LanguageId, readonly string[]> = {
  java: ['if_statement', 'for_statement', 'enhanced_for_statement', 'while_statement', 'do_statement', 'catch_clause', 'switch_label', 'ternary_expression'],
  go: ['if_statement', 'for_statement', 'expression_case', 'communication_case', 'type_case'],
  python: ['if_statement', 'elif_clause', 'for_statement', 'while_statement', 'except_clause', 'conditional_expression', 'for_in_clause', 'if_clause'],
  typescript: ['if_statement', 'for_statement', 'for_in_statement', 'while_statement', 'do_statement', 'catch_clause', 'switch_case', 'ternary_expression'],
  tsx: ['if_statement', 'for_statement', 'for_in_statement', 'while_statement', 'do_statement', 'catch_clause', 'switch_case', 'ternary_expression'],
  c: ['if_statement', 'for_statement', 'while_statement', 'do_statement', 'case_statement', 'conditional_expression'],
  cpp: ['if_statement', 'for_statement', 'while_statement', 'do_statement', 'case_statement', 'catch_clause', 'conditional_expression', 'for_range_loop'],
  rust: ['if_expression', 'while_expression', 'for_expression', 'loop_expression', 'match_arm', 'if_let_expression', 'while_let_expression'],
}

export const CALL_TYPES: Record<LanguageId, readonly string[]> = {
  java: ['method_invocation'],
  go: ['call_expression'],
  python: ['call'],
  typescript: ['call_expression'],
  tsx: ['call_expression'],
  c: ['call_expression'],
  cpp: ['call_expression'],
  rust: ['call_expression'],
}

export const COMMENT_TYPES = new Set([
  'comment',
  'line_comment',
  'block_comment',
  'doc_comment',
])

export const WASM_GRAMMAR: Record<LanguageId, string> = {
  java: 'tree-sitter-java.wasm',
  go: 'tree-sitter-go.wasm',
  python: 'tree-sitter-python.wasm',
  typescript: 'tree-sitter-typescript.wasm',
  tsx: 'tree-sitter-tsx.wasm',
  c: 'tree-sitter-c.wasm',
  cpp: 'tree-sitter-cpp.wasm',
  rust: 'tree-sitter-rust.wasm',
}
