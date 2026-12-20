import { createHash } from 'node:crypto';
import { COMMENT_TYPES, FUNCTION_TYPES } from './languages.js';
function content(node) {
    return node.namedChildren.filter(child => !COMMENT_TYPES.has(child.type) && child.type !== 'empty_statement');
}
function unwrap(node) {
    while (node.type === 'parenthesized_expression' && node.firstNamedChild)
        node = node.firstNamedChild;
    return node;
}
// Fingerprint the protected operation, not line numbers, catch variable names or handler bodies.
function fingerprint(node) {
    const hash = createHash('sha256');
    function visit(current) {
        if (COMMENT_TYPES.has(current.type))
            return;
        if (!current.childCount)
            hash.update(current.text).update('\0');
        else
            for (const child of current.children)
                visit(child);
    }
    visit(node);
    return hash.digest('hex');
}
function functionName(node) {
    const declarator = node.childForFieldName('declarator');
    return node.childForFieldName('name')?.text
        ?? declarator?.childForFieldName('declarator')?.text
        ?? node.parent?.childForFieldName('name')?.text
        ?? '<anonymous>';
}
function site(node, language, action, anchor, variant = '') {
    const scope = [];
    let name;
    for (let parent = node.parent; parent; parent = parent.parent) {
        if (FUNCTION_TYPES[language].includes(parent.type)) {
            const part = functionName(parent);
            name ??= part;
            scope.push(part);
        }
        else if (['class_declaration', 'class_definition', 'class_specifier', 'impl_item'].includes(parent.type)) {
            scope.push(parent.childForFieldName('name')?.text ?? parent.childForFieldName('type')?.text ?? '');
        }
    }
    const group = JSON.stringify([scope, anchor ? node.type : 'exit', variant]);
    const key = anchor ? group + fingerprint(anchor) : group;
    const handlerKey = node.type === 'catch_clause' || node.type === 'except_clause' ? group : undefined;
    return { key, handlerKey, name, action, line: node.startPosition.row + 1 };
}
const LOG_CALLS = {
    typescript: /^console\.(error|warn|log|debug|info|trace)$/,
    python: /^(logging|logger)\.(debug|info|warning|error|exception|critical)$/,
    java: /^(System\.err\.print(ln|f)?|(log|logger)\.(error|warn|info|debug|trace))$/,
    go: /^log\.Print(f|ln)?$/,
};
function onlyLogs(statement, language, caught) {
    if (statement.type !== 'expression_statement')
        return false;
    const call = statement.firstNamedChild;
    if (!call)
        return false;
    if (call.type === 'method_invocation') {
        const object = call.childForFieldName('object')?.text;
        const method = call.childForFieldName('name')?.text;
        if (object && object === caught && method === 'printStackTrace')
            return true;
        return !!LOG_CALLS.java?.test(`${object}.${method}`);
    }
    if (call.type === 'macro_invocation')
        return /^(eprint|eprintln|dbg)$/.test(call.childForFieldName('macro')?.text ?? '');
    if (language === 'cpp' && call.type === 'binary_expression') {
        let left = call;
        while (left?.childForFieldName('operator')?.text === '<<')
            left = left.childForFieldName('left');
        return left?.text === 'std::cerr' || left?.text === 'std::clog';
    }
    const fn = call.childForFieldName('function');
    return !!fn && !!LOG_CALLS[language === 'tsx' ? 'typescript' : language]?.test(fn.text);
}
function isDefault(value) {
    const node = unwrap(value);
    if (['null', 'null_literal', 'undefined', 'none', 'nil', 'false', 'true', 'unit_expression'].includes(node.type))
        return true;
    if (['object', 'array', 'list', 'tuple', 'dictionary', 'initializer_list'].includes(node.type))
        return !content(node).length;
    return ['0', '0.0', "''", '""', '``'].includes(node.text);
}
function handler(body, language, caught) {
    const statements = content(body).filter(node => node.type !== 'pass_statement');
    const last = statements.pop();
    if (!last)
        return 'empty';
    if (!statements.every(statement => onlyLogs(statement, language, caught)))
        return;
    if (onlyLogs(last, language, caught))
        return 'log';
    if (last.type === 'throw_statement' || last.type === 'raise_statement')
        return 'throw';
    if (last.type !== 'return_statement')
        return;
    const values = content(last);
    if (values.length === 0)
        return 'default';
    if (values.length !== 1 || !isDefault(values[0]))
        return;
    return unwrap(values[0]).type === 'true' ? 'success' : 'default';
}
function catches(root, language, sites) {
    for (const node of root.descendantsOfType(['catch_clause', 'except_clause'])) {
        const body = node.childForFieldName('body') ?? node.namedChildren.find(child => child.type === 'block');
        const attempt = node.parent?.childForFieldName('body');
        if (!body || !attempt)
            continue;
        const parameter = node.namedChildren.find(child => child.type === 'catch_formal_parameter');
        const action = handler(body, language, parameter?.childForFieldName('name')?.text);
        if (!action)
            continue;
        const type = node.childForFieldName('value') ?? parameter?.firstNamedChild ?? node.childForFieldName('parameters');
        const filter = type?.type === 'as_pattern' ? type.firstNamedChild : type;
        sites.push(site(node, language, action, attempt, filter ? fingerprint(filter) : ''));
    }
}
// Ordinary success returns are only evidence when they replace a throw on the same path.
function directExits(root, language, sites) {
    for (const node of root.descendantsOfType(['throw_statement', 'raise_statement', 'return_statement'])) {
        const action = node.type === 'return_statement' ? 'directSuccess' : 'throw';
        const value = content(node)[0];
        if (action === 'directSuccess' && (!value || unwrap(value).type !== 'true'))
            continue;
        const path = [];
        let parent = node.parent;
        for (; parent && !FUNCTION_TYPES[language].includes(parent.type); parent = parent.parent) {
            if (['block', 'statement_block', 'compound_statement'].includes(parent.type))
                continue;
            if (parent.type === 'else_clause') {
                path.push('else');
                continue;
            }
            if (parent.type !== 'if_statement')
                break;
            const condition = parent.childForFieldName('condition');
            if (!condition)
                break;
            path.push(fingerprint(condition));
        }
        if (parent && FUNCTION_TYPES[language].includes(parent.type)) {
            sites.push(site(node, language, action, null, path.join(':')));
        }
    }
}
function stdio(root, sites) {
    if (!root.descendantsOfType('preproc_include').some(n => n.childForFieldName('path')?.text === '<stdio.h>'))
        return;
    for (const node of root.descendantsOfType('if_statement')) {
        const test = node.childForFieldName('condition');
        const body = node.childForFieldName('consequence');
        if (!test || body?.type !== 'compound_statement' || content(body).length)
            continue;
        const condition = unwrap(test);
        const fn = condition.childForFieldName('left')?.childForFieldName('function')?.text;
        if (fn !== 'fclose' && fn !== 'fflush')
            continue;
        const op = condition.childForFieldName('operator')?.text;
        const right = condition.childForFieldName('right')?.text;
        if ((op === '!=' && right === '0') || (op === '==' && right === 'EOF')) {
            sites.push(site(node, 'c', 'stdio', condition));
        }
    }
}
function rustResult(type) {
    const name = type?.childForFieldName('type')?.text;
    return type?.type === 'generic_type' && !!name && /^(?:(?:std|core)::(?:result|io)::)?Result$/.test(name);
}
function goResults(type) {
    if (!type)
        return [];
    if (type.type !== 'parameter_list')
        return [type.text === 'error'];
    return content(type).flatMap(param => {
        const count = Math.max(1, param.childrenForFieldName('name').length);
        return Array(count).fill(param.childForFieldName('type')?.text === 'error');
    });
}
function signatures(root, language) {
    const functions = new Map();
    if (language === 'go') {
        for (const spec of root.descendantsOfType('import_spec')) {
            if (spec.childForFieldName('path')?.text !== '"os"')
                continue;
            const pkg = spec.childForFieldName('name')?.text ?? 'os';
            for (const fn of ['ReadFile', 'Open', 'Create', 'Stat', 'ReadDir'])
                functions.set(`${pkg}.${fn}`, [false, true]);
            for (const fn of ['WriteFile', 'Remove', 'RemoveAll', 'Rename', 'Mkdir', 'MkdirAll'])
                functions.set(`${pkg}.${fn}`, [true]);
        }
    }
    else {
        for (const fn of ['read', 'read_to_string', 'write', 'remove_file', 'rename', 'File::open', 'File::create']) {
            functions.set(`std::fs::${fn}`, [true]);
        }
    }
    for (const fn of root.namedChildren) {
        if (fn.type !== 'function_declaration' && fn.type !== 'function_item')
            continue;
        const name = functionName(fn);
        const signature = language === 'go' ? goResults(fn.childForFieldName('result')) : [rustResult(fn.childForFieldName('return_type'))];
        functions.set(name, functions.has(name) ? [] : signature);
    }
    return functions;
}
function results(node, bindings, functions) {
    if (node.type === 'identifier')
        return [bindings.get(node.text) === true];
    if (node.type !== 'call_expression')
        return [];
    const fn = node.childForFieldName('function');
    if (!fn || !['identifier', 'selector_expression', 'scoped_identifier'].includes(fn.type))
        return [];
    if (bindings.has(fn.childForFieldName('operand')?.text ?? fn.text))
        return [];
    return functions.get(fn.text) ?? [];
}
function goAssignment(node, bindings, functions) {
    const lhs = node.childForFieldName('left');
    const rhs = node.childForFieldName('right') ?? node.childForFieldName('value');
    const targets = lhs ? content(lhs) : node.childrenForFieldName('name');
    const values = rhs ? content(rhs) : [];
    const types = values.flatMap(value => {
        const result = results(value, bindings, functions);
        return result.length ? result : [false];
    });
    const explicit = node.childForFieldName('type');
    let discarded = false;
    for (const [index, target] of targets.entries()) {
        const error = types.length === targets.length && types[index];
        if (target.text === '_')
            discarded ||= error;
        else if (node.type !== 'assignment_statement')
            bindings.set(target.text, explicit ? explicit.text === 'error' : error);
    }
    return discarded;
}
function ignoredGoBranch(node, bindings) {
    const condition = node.childForFieldName('condition');
    const body = node.childForFieldName('consequence');
    if (!body || condition?.childForFieldName('operator')?.text !== '!=')
        return false;
    const left = condition.childForFieldName('left');
    const right = condition.childForFieldName('right');
    const variable = left?.type === 'nil' ? right : right?.type === 'nil' ? left : null;
    if (!variable || !bindings.get(variable.text))
        return false;
    const list = content(body)[0];
    if (!list)
        return true;
    const statements = content(list);
    const last = statements.at(-1);
    if (last?.type !== 'return_statement')
        return statements.every(s => onlyLogs(s, 'go'));
    const values = last.firstNamedChild;
    return !!values && content(values).every(isDefault) && statements.slice(0, -1).every(s => onlyLogs(s, 'go'));
}
function rustFallback(node) {
    if (onlyLogs(node, 'rust') || isDefault(node))
        return true;
    if (node.type === 'expression_statement' || node.type === 'return_expression') {
        return node.firstNamedChild ? rustFallback(node.firstNamedChild) : node.type === 'return_expression';
    }
    if (node.type !== 'call_expression' || node.childForFieldName('function')?.text !== 'Ok')
        return false;
    const value = node.childForFieldName('arguments')?.firstNamedChild;
    return !!value && isDefault(value);
}
function ignoredRustBranch(node) {
    const arm = node.type === 'match_arm';
    const condition = node.childForFieldName('condition');
    const pattern = arm ? node.childForFieldName('pattern')?.firstNamedChild : condition?.childForFieldName('pattern');
    if (pattern?.type !== 'tuple_struct_pattern' || pattern.childForFieldName('type')?.text !== 'Err')
        return false;
    const body = node.childForFieldName(arm ? 'value' : 'consequence');
    if (!body)
        return false;
    const statements = body.type === 'block' ? content(body) : [body];
    return statements.every(rustFallback);
}
function rustDiscard(node, bindings, functions) {
    if (node.type === 'let_declaration') {
        const value = node.childForFieldName('value');
        const target = node.childForFieldName('pattern');
        if (!value || !target)
            return false;
        const type = node.childForFieldName('type');
        const result = type ? rustResult(type) : results(value, bindings, functions)[0] === true;
        if (target.type === '_')
            return result;
        if (target.type === 'identifier')
            bindings.set(target.text, result);
    }
    if (node.type === 'match_arm' || node.type === 'if_expression')
        return ignoredRustBranch(node);
    if (node.type !== 'call_expression')
        return false;
    const fn = node.childForFieldName('function');
    if (fn?.type !== 'field_expression')
        return node.parent?.type === 'expression_statement' && !!results(node, bindings, functions)[0];
    const receiver = fn.childForFieldName('value');
    if (!receiver || !results(receiver, bindings, functions)[0])
        return false;
    const method = fn.childForFieldName('field')?.text;
    if (method === 'unwrap_or') {
        const fallback = node.childForFieldName('arguments')?.firstNamedChild;
        return !!fallback && isDefault(fallback);
    }
    const discarded = node.parent?.type === 'expression_statement' || node.parent?.childForFieldName('pattern')?.type === '_';
    return method === 'unwrap_or_default' || (method === 'ok' && discarded);
}
function typedErrors(root, language, sites) {
    const functions = signatures(root, language);
    const scopes = new Set(['block', 'if_statement', 'func_literal', 'closure_expression', ...FUNCTION_TYPES[language]]);
    function visit(node, outer) {
        const bindings = scopes.has(node.type) ? new Map(outer) : outer;
        // The previous binding is visible in the initializer of a shadowing declaration.
        for (const child of node.namedChildren)
            visit(child, bindings);
        if (language === 'rust') {
            if (node.type === 'parameter') {
                const pattern = node.childForFieldName('pattern');
                if (pattern)
                    bindings.set(pattern.text, rustResult(node.childForFieldName('type')));
            }
            if (rustDiscard(node, bindings, functions))
                sites.push(site(node, language, 'rust', node));
        }
        else if (['parameter_declaration', 'var_spec', 'short_var_declaration', 'assignment_statement'].includes(node.type)) {
            if (goAssignment(node, bindings, functions))
                sites.push(site(node, language, 'go', node));
        }
        else if (node.type === 'expression_statement' && node.firstNamedChild?.type === 'call_expression') {
            if (results(node.firstNamedChild, bindings, functions).includes(true))
                sites.push(site(node, language, 'go', node));
        }
        else if (node.type === 'if_statement' && ignoredGoBranch(node, bindings)) {
            sites.push(site(node, language, 'go', node));
        }
    }
    visit(root, new Map());
}
export function analyzeErrors(root, language, file) {
    const sites = [];
    if (language === 'go' || language === 'rust')
        typedErrors(root, language, sites);
    else if (language === 'c')
        stdio(root, sites);
    else {
        catches(root, language, sites);
        directExits(root, language, sites);
    }
    return { file, sites: sites.sort((a, b) => a.line - b.line) };
}
const evidence = {
    empty: '异常处理分支为空或仅包含 pass',
    log: '异常处理分支仅记录日志，未传播错误',
    default: '异常处理分支直接返回空值或默认值',
    success: '异常处理分支直接返回真值',
    go: '已确认的 error 被丢弃或错误分支静默结束',
    rust: 'Result 的错误被丢弃或 Err 分支静默结束',
    stdio: '标准 I/O 调用的失败分支为空',
};
export function compareErrors(before, after) {
    const counts = new Map();
    const previous = before?.sites ?? [];
    const oldKeys = new Set(previous.map(s => s.key));
    const newKeys = new Set(after.sites.map(s => s.key));
    for (const { key, handlerKey, action } of previous) {
        // A changed try body may leave an old handler intact. Never offset a changed handler
        // with one fixed elsewhere when either protected operation can still be located.
        const match = handlerKey && !newKeys.has(key) ? handlerKey : key;
        counts.set(match + action, (counts.get(match + action) ?? 0) + 1);
    }
    function consume(key) {
        const count = counts.get(key) ?? 0;
        if (!count)
            return false;
        counts.set(key, count - 1);
        return true;
    }
    // Reserve unchanged throws before matching new success returns, including duplicate try blocks.
    const added = after.sites.filter(({ key, handlerKey, action }) => {
        const match = handlerKey && !oldKeys.has(key) ? handlerKey : key;
        return !consume(match + action);
    });
    const findings = [];
    for (const { key, action, name, line } of added) {
        if (action === 'throw')
            continue;
        const location = { file: after.file, line, name };
        if ((action === 'success' || action === 'directSuccess') && consume(key + 'throw')) {
            findings.push({ ...location, kind: 'weakenedError', message: '同一分支从抛出异常改为返回真值' });
        }
        else if (action !== 'directSuccess') {
            const kind = action === 'empty' ? 'swallowedError' : 'fallback';
            findings.push({ ...location, kind, message: evidence[action] });
        }
    }
    return findings;
}
