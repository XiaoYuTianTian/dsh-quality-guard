import { COMMENT_TYPES, FUNCTION_TYPES } from './languages.js';
const field = (node, name) => node.childForFieldName(name)?.text ?? '';
const code = (node) => !COMMENT_TYPES.has(node.type);
const args = (node) => node.childForFieldName('arguments')?.namedChildren.filter(code) ?? [];
const line = (node) => node.startPosition.row + 1;
const isTS = (lang) => lang === 'typescript' || lang === 'tsx';
// Only opt in to names supplied by a known framework. An explicit unknown
// binding wins over the implicit Jest/Vitest globals in test files.
function bindings(root, language, file) {
    const names = new Map();
    if (isTS(language)) {
        if (/(?:^|[\\/])(?:__tests__|tests?)[\\/]|[.](?:spec|test)[.]tsx?$/i.test(file)) {
            for (const name of ['expect', 'it', 'test', 'describe', 'xit', 'xtest', 'xdescribe', 'fit', 'fdescribe']) {
                names.set(name, name);
            }
        }
        for (const imp of root.descendantsOfType('import_statement')) {
            const pkg = field(imp, 'source').slice(1, -1);
            const runner = /^(vitest|@jest\/globals|node:test|mocha|@playwright\/test)$/.test(pkg);
            const assertion = /^(?:node:)?assert(?:\/strict)?$/.test(pkg);
            for (const spec of imp.descendantsOfType('import_specifier')) {
                const name = field(spec, 'name');
                const alias = field(spec, 'alias') || name;
                const chai = name === 'assert' && (pkg === 'vitest' || pkg === 'chai');
                names.set(alias, chai ? 'chai' : runner ? name : assertion ? `assert.${name}` : '');
            }
            const clause = imp.namedChildren.find(n => n.type === 'import_clause');
            for (const item of clause?.namedChildren ?? []) {
                if (item.type === 'named_imports')
                    continue;
                const name = item.type === 'identifier' ? item.text : item.firstNamedChild?.text;
                if (name)
                    names.set(name, assertion ? 'assert' : pkg === 'node:test' ? 'test' : '');
            }
        }
        for (const decl of root.descendantsOfType(['variable_declarator', 'function_declaration', 'required_parameter', 'optional_parameter', 'arrow_function'])) {
            names.delete(field(decl, 'name') || field(decl, 'pattern') || field(decl, 'parameter'));
        }
    }
    else if (language === 'python') {
        for (const imp of root.descendantsOfType(['import_statement', 'import_from_statement'])) {
            const pkg = field(imp, 'module_name');
            for (const spec of imp.childrenForFieldName('name')) {
                const name = field(spec, 'name') || spec.text;
                const target = pkg ? `${pkg}.${name}` : name;
                if (/^(pytest|unittest)(\.|$)/.test(target))
                    names.set(field(spec, 'alias') || name, target);
            }
        }
        for (const fn of root.descendantsOfType('function_definition')) {
            const name = field(fn, 'name');
            if (name.startsWith('assert') || name === 'skipTest')
                names.set(`self.${name}`, 'local');
        }
    }
    else if (language === 'go') {
        for (const imp of root.descendantsOfType('import_spec')) {
            const path = field(imp, 'path').slice(1, -1);
            const match = /^github\.com\/stretchr\/testify\/(assert|require)$/.exec(path);
            if (match)
                names.set(field(imp, 'name') || match[1], 'testify');
        }
    }
    else if (language === 'java') {
        for (const imp of root.descendantsOfType('import_declaration')) {
            const path = imp.text.replace(/^import\s+(?:static\s+)?|;$/g, '');
            const match = /^org\.junit\.(?:jupiter\.api\.)?(?:(Assert|Assertions)\.)?(\w+|\*)$/.exec(path);
            if (match)
                names.set(match[1] ? `static:${match[2]}` : match[2], 'junit');
        }
        for (const method of root.descendantsOfType('method_declaration'))
            names.set(`static:${field(method, 'name')}`, 'local');
    }
    else if (language === 'rust') {
        for (const macro of root.descendantsOfType('macro_definition'))
            names.set(field(macro, 'name'), 'local');
    }
    else {
        for (const inc of root.descendantsOfType('preproc_include')) {
            const header = field(inc, 'path').slice(1, -1);
            if (header === 'assert.h' || header === 'cassert')
                names.set('assert', 'assert');
            if (header === 'gtest/gtest.h')
                names.set('gtest', 'gtest');
        }
    }
    return names;
}
function unwrap(node) {
    while (node.type === 'parenthesized_expression')
        node = node.namedChildren.filter(code)[0];
    return node;
}
// Compare literal tokens, never source text of arbitrary expressions: two
// identical calls can have different results. C string literals are pointers.
function literal(node, lang) {
    const n = unwrap(node);
    if (/^(true|false|boolean_literal|none|null|null_literal)$/.test(n.type))
        return n.text;
    if (/^(number|integer|int_literal|number_literal|decimal_integer_literal|integer_literal)$/.test(n.type)
        && /^\d+$/.test(n.text))
        return n.text;
    if (lang === 'python' && n.type === 'string' && !/f/i.test(n.firstNamedChild?.text ?? '') && !/\\\r?\n/.test(n.text))
        return n.text;
    if (lang === 'c' || lang === 'cpp')
        return;
    if (/^(string|string_literal|interpreted_string_literal)$/.test(n.type)
        && /^(?:"[^"\\]*"|'[^'\\]*')$/.test(n.text))
        return n.text;
}
function equal(a, b, lang) {
    const value = literal(a, lang);
    return value !== undefined && value === literal(b, lang);
}
function truth(n, lang) {
    const value = literal(n, lang);
    if (value === undefined)
        return;
    if (value === 'true' || value === 'True')
        return true;
    if (/^(false|False|None|null)$/.test(value))
        return false;
    if (lang === 'python' && unwrap(n).type === 'string') {
        return unwrap(n).namedChildren.some(child => child.type === 'string_content' && !!child.text);
    }
    if (lang === 'python' || isTS(lang) || lang === 'c' || lang === 'cpp') {
        return !/^(0+|''|"")$/.test(value);
    }
}
function parts(n) {
    if (n.type !== 'comparison_operator' && n.type !== 'binary_expression')
        return [];
    const children = n.children.filter(code);
    return children.length === 3 ? children : [];
}
export function analyzeAssertions(root, language, file) {
    const result = { file, issues: [], tests: [] };
    const names = bindings(root, language, file);
    function resolve(path) {
        const [base, ...rest] = path.split('.');
        const name = names.get(base);
        return name ? [name, ...rest].join('.') : '';
    }
    function nested(parent, node, name, test) {
        const path = [...parent.path, name];
        const scope = { path, unittest: parent.unittest };
        if (test) {
            scope.test = { key: JSON.stringify(path), name, line: line(node), checks: [] };
            result.tests.push(scope.test);
        }
        return scope;
    }
    function issue(scope, node, kind, label) {
        const message = kind === 'skipTest' ? `${label} 跳过测试或限定运行范围` : `${label} 的常量检查恒通过`;
        const key = JSON.stringify([scope.path, kind, label]);
        result.issues.push({ key, finding: { file, line: line(node), kind, message, name: scope.path.at(-1) } });
    }
    function check(scope, node, label, operands, mode) {
        const [first, second] = operands;
        const record = { line: line(node), label };
        // Additional call arguments can be evaluated eagerly. Only accept
        // literal diagnostics as evidence of an unconditional pass.
        const extra = operands.slice(mode === 'equal' ? 2 : 1);
        if (node.type !== 'assert_statement' && extra.some(n => literal(n, language) === undefined))
            mode = 'other';
        if (mode === 'equal' && first && second) {
            if (equal(first, second, language))
                return issue(scope, node, 'invalidAssertion', `${label}(${first.text}, ${second.text})`);
            record.exact = literal(first, language) !== undefined ? second.text : first.text;
        }
        if ((mode === 'true' || mode === 'false') && first) {
            const n = unwrap(first);
            const [left, op, right] = parts(n);
            const equality = op && ['==', '==='].includes(op.text);
            const known = equality && equal(left, right, language) ? true : truth(n, language);
            if (known === (mode === 'true')) {
                const evidence = equality ? `${left.text} ${op.text} ${right.text}` : n.text;
                return issue(scope, node, 'invalidAssertion', `${label}(${evidence})`);
            }
            if (equality)
                record.exact = literal(left, language) !== undefined ? right.text : left.text;
            else if (op && ['is not', '!=', '!=='].includes(op.text) && /^(None|null|undefined)$/.test(right.text))
                record.weak = left.text;
            else if (mode === 'true')
                record.weak = n.text;
        }
        if (mode === 'weak')
            record.weak = first?.text;
        scope.test?.checks.push(record);
    }
    function tsCall(scope, node) {
        const fn = node.childForFieldName('function');
        if (!fn)
            return scope;
        const values = args(node);
        let object = fn.childForFieldName('object');
        const modifier = object && field(object, 'property');
        if (modifier && /^(not|resolves|rejects)$/.test(modifier))
            object = object?.childForFieldName('object') ?? null;
        if (object?.type === 'call_expression' && resolve(field(object, 'function')) === 'expect') {
            const matcher = field(fn, 'property');
            const [actual, ...messages] = args(object);
            const label = `expect.${matcher}`;
            if (modifier || messages.some(n => literal(n, language) === undefined)) {
                const presence = modifier === 'not' && /^(toBeNull|toBeUndefined)$/.test(matcher);
                check(scope, node, label, [actual], presence ? 'weak' : 'other');
            }
            else if (actual && /^(toBe|toEqual|toStrictEqual)$/.test(matcher) && values.length === 1) {
                check(scope, node, label, [actual, ...values], 'equal');
            }
            else if (actual && matcher === 'toBeDefined' && !values.length && literal(actual, language) !== undefined) {
                issue(scope, node, 'invalidAssertion', `${label}(${actual.text})`);
            }
            else if (actual && /^(toBeTruthy|toBeFalsy|toBeDefined)$/.test(matcher) && !values.length) {
                check(scope, node, label, [actual], matcher === 'toBeDefined' ? 'weak' : matcher === 'toBeTruthy' ? 'true' : 'false');
            }
            else if (/^to[A-Z]/.test(matcher))
                check(scope, node, label, [], 'other');
            return scope;
        }
        const path = resolve(fn.text);
        const runner = /^(it|test|describe|xit|xtest|xdescribe|fit|fdescribe)(?:\.(skip|only|todo))?$/.exec(path);
        if (runner && values.length) {
            const title = values[0].text;
            const child = nested(scope, node, title, !runner[1].endsWith('describe'));
            if (runner[2] || /^[xf]/.test(runner[1]))
                issue(child, node, 'skipTest', path);
            return child;
        }
        if (/^(assert|chai)(?:\.(?:ok|isOk))?$/.test(path))
            check(scope, node, path, values, 'true');
        if (/^(assert|chai)\.(?:equal|strictEqual|deepEqual|deepStrictEqual)$/.test(path))
            check(scope, node, path, values, 'equal');
        if (/^assert\.(?:throws|rejects|doesNotThrow|doesNotReject|notEqual|notStrictEqual|fail)$/.test(path))
            check(scope, node, path, [], 'other');
        if (/^chai\.is(True|False)$/.test(path)) {
            const bool = values[0] && /^(true|false)$/.test(unwrap(values[0]).type);
            check(scope, node, fn.text, values, !bool ? 'other' : path === 'chai.isTrue' ? 'true' : 'false');
        }
        return scope;
    }
    function pythonCall(scope, node) {
        const fn = field(node, 'function');
        const path = resolve(fn);
        const values = args(node);
        if (names.get(fn) === 'local')
            return;
        if (path === 'pytest.skip' || (scope.unittest && fn === 'self.skipTest'))
            issue(scope, node, 'skipTest', fn);
        if (path === 'pytest.raises')
            check(scope, node, fn, values, 'other');
        if (!scope.unittest || !/^self\.assert[A-Z]/.test(fn))
            return;
        const mode = fn === 'self.assertEqual' ? 'equal' : fn === 'self.assertTrue' ? 'true'
            : fn === 'self.assertFalse' ? 'false' : fn === 'self.assertIsNotNone' ? 'weak' : 'other';
        check(scope, node, fn, values, mode);
    }
    function javaCall(scope, node) {
        const name = field(node, 'name');
        const owner = field(node, 'object');
        if (!/^assert[A-Z]/.test(name))
            return;
        if (owner ? !/^(Assert|Assertions)$/.test(owner) || (names.get(owner) ?? names.get('*')) !== 'junit'
            : (names.get(`static:${name}`) ?? names.get('static:*')) !== 'junit')
            return;
        const values = args(node);
        // Message-first (JUnit 4), message-last (5) and floating-point overloads
        // are ambiguous without type resolution. Prove only exact arities.
        const mode = name === 'assertEquals' && values.length === 2 ? 'equal'
            : name === 'assertTrue' && values.length === 1 ? 'true'
                : name === 'assertFalse' && values.length === 1 ? 'false'
                    : name === 'assertNotNull' && values.length === 1 ? 'weak' : 'other';
        check(scope, node, name, values, mode);
    }
    function goCall(scope, node) {
        const fn = field(node, 'function');
        const [owner, method] = fn.split('.');
        if (owner === scope.goT) {
            if (/^Skip(f|Now)?$/.test(method))
                issue(scope, node, 'skipTest', fn);
            if (/^(Errorf?|Fatalf?|Fail|FailNow)$/.test(method))
                check(scope, node, fn, [], 'other');
        }
        if (names.get(owner) !== 'testify' || !method)
            return;
        const values = args(node).slice(1);
        if (/^Equalf?$/.test(method))
            check(scope, node, fn, values, 'equal');
        if (/^Truef?$/.test(method))
            check(scope, node, fn, values, 'true');
        if (/^Falsef?$/.test(method))
            check(scope, node, fn, values, 'false');
        if (/^NotNilf?$/.test(method))
            check(scope, node, fn, values, 'weak');
        if (/^(NoError|Error|Nil|NotEqual|Contains)f?$/.test(method))
            check(scope, node, fn, values, 'other');
    }
    function cCall(scope, node) {
        const fn = field(node, 'function');
        if (fn === 'assert' && names.has('assert'))
            check(scope, node, fn, args(node), 'true');
        if (!names.has('gtest'))
            return;
        if (fn === 'GTEST_SKIP')
            issue(scope, node, 'skipTest', fn);
        if (!/^(EXPECT|ASSERT)_/.test(fn))
            return;
        const suffix = fn.slice(7);
        const mode = suffix === 'EQ' ? 'equal' : suffix === 'TRUE' ? 'true' : suffix === 'FALSE' ? 'false' : 'other';
        check(scope, node, fn, args(node), mode);
    }
    function rustMacro(scope, node) {
        const macro = field(node, 'macro');
        if (!/^(debug_)?assert(_eq|_ne)?$/.test(macro) || names.has(macro))
            return;
        // A Rust token_tree is not an expression list: f() is TWO tokens.
        const tokens = node.lastNamedChild.children.slice(1, -1).filter(code);
        const groups = [[]];
        for (const token of tokens) {
            if (token.type === ',')
                groups.push([]);
            else
                groups.at(-1).push(token);
        }
        const [a, b] = groups;
        if (macro.endsWith('_eq') && a.length === 1 && b?.length === 1)
            check(scope, node, macro, [a[0], b[0]], 'equal');
        else if (macro.endsWith('assert') && a.length === 1)
            check(scope, node, macro, a, 'true');
        else if (macro.endsWith('assert') && a.length === 3 && a[1].type === '==')
            check(scope, node, macro, [a[0], a[2]], 'equal');
        else
            check(scope, node, macro, [], 'other');
    }
    function definition(scope, node) {
        const name = field(node, 'name');
        if (language === 'python') {
            const isClass = node.type === 'class_definition';
            const child = nested(scope, node, name, !isClass && name.startsWith('test'));
            if (isClass)
                child.unittest = node.childForFieldName('superclasses')?.namedChildren.some(n => resolve(n.text) === 'unittest.TestCase');
            if (node.parent?.type === 'decorated_definition') {
                for (const dec of node.parent.namedChildren.filter(n => n.type === 'decorator')) {
                    const target = dec.firstNamedChild;
                    const path = resolve(field(target, 'function') || target.text);
                    const condition = args(target)[0]?.type;
                    const skipIf = (path === 'pytest.mark.skipif' || path === 'unittest.skipIf') && condition === 'true';
                    const skipUnless = path === 'unittest.skipUnless' && condition === 'false';
                    if (path === 'pytest.mark.skip' || path === 'unittest.skip' || skipIf || skipUnless)
                        issue(child, dec, 'skipTest', path);
                }
            }
            return child;
        }
        if (language === 'java') {
            const modifiers = node.namedChildren.find(n => n.type === 'modifiers');
            const annotations = modifiers?.namedChildren.filter(n => (names.get(field(n, 'name')) ?? names.get('*')) === 'junit') ?? [];
            const child = nested(scope, node, name, annotations.some(n => field(n, 'name') === 'Test'));
            for (const ann of annotations) {
                const label = field(ann, 'name');
                if (label === 'Disabled' || label === 'Ignore')
                    issue(child, ann, 'skipTest', `@${label}`);
            }
            return child;
        }
        if (language === 'rust') {
            const attrs = new Map();
            for (let prev = node.previousNamedSibling; prev; prev = prev.previousNamedSibling) {
                if (!code(prev))
                    continue;
                if (prev.type !== 'attribute_item')
                    break;
                attrs.set(prev.firstNamedChild?.firstNamedChild?.text ?? '', prev);
            }
            const child = nested(scope, node, name, attrs.has('test'));
            const ignore = attrs.get('ignore');
            if (child.test && ignore)
                issue(child, ignore, 'skipTest', '#[ignore]');
            return child;
        }
        if (language === 'go') {
            const param = node.childForFieldName('parameters')?.firstNamedChild;
            const t = param && field(param, 'type') === '*testing.T' ? field(param, 'name') : '';
            const child = nested(scope, node, name, !!t && /^Test(?:[^a-z]|$)/.test(name));
            child.goT = t;
            return child;
        }
        if (isTS(language))
            return name ? nested(scope, node, name, false) : scope;
        const decl = node.childForFieldName('declarator');
        const fn = decl && field(decl, 'declarator');
        if (decl && fn && names.has('gtest') && /^TEST(_F|_P)?$/.test(fn)) {
            const params = decl.childForFieldName('parameters')?.namedChildren.map(n => n.text) ?? [];
            const child = nested(scope, node, params.join('.'), true);
            if (params.some(p => p.startsWith('DISABLED_')))
                issue(child, node, 'skipTest', params.join('.'));
            return child;
        }
        return nested(scope, node, fn || '', !!fn && /^test(?:_|[A-Z])/.test(fn));
    }
    const definitions = new Set([...FUNCTION_TYPES[language], 'class_definition', 'class_declaration']);
    function visit(node, scope) {
        if (definitions.has(node.type))
            scope = definition(scope, node);
        if (node.type === 'assert_statement')
            check(scope, node, 'assert', node.namedChildren.filter(code), 'true');
        if (node.type === 'macro_invocation')
            rustMacro(scope, node);
        if (node.type === 'method_invocation')
            javaCall(scope, node);
        if (node.type === 'call')
            pythonCall(scope, node);
        if (node.type === 'call_expression') {
            if (isTS(language))
                scope = tsCall(scope, node);
            else if (language === 'go')
                goCall(scope, node);
            else if (language === 'c' || language === 'cpp')
                cCall(scope, node);
        }
        for (const child of node.namedChildren)
            visit(child, scope);
    }
    visit(root, { path: [] });
    return result;
}
export function compareAssertions(before, after) {
    // Multiset subtraction preserves repeated violations without using line
    // numbers as identities (e.g. after inserting a header).
    const old = new Map();
    for (const { key } of before?.issues ?? [])
        old.set(key, (old.get(key) ?? 0) + 1);
    const findings = [];
    for (const { key, finding } of after.issues) {
        const count = old.get(key) ?? 0;
        if (count)
            old.set(key, count - 1);
        else
            findings.push(finding);
    }
    // Avoid guessing which test changed when the same title is reused.
    const previous = new Map();
    for (const test of before?.tests ?? [])
        previous.set(test.key, previous.has(test.key) ? undefined : test);
    const seen = new Set();
    for (const test of after.tests) {
        if (seen.has(test.key))
            previous.delete(test.key);
        seen.add(test.key);
    }
    for (const test of after.tests) {
        const prior = previous.get(test.key);
        if (!prior?.checks.length)
            continue;
        const location = { file: after.file, name: test.name, line: test.line };
        if (!test.checks.length) {
            findings.push({ ...location, kind: 'weakAssertion', message: `测试 ${test.name} 失去了最后一个有效断言（原有 ${prior.checks.length} 个）` });
            continue;
        }
        for (const check of test.checks) {
            if (!check.weak)
                continue;
            const exact = prior.checks.find(c => c.exact === check.weak);
            if (!exact || prior.checks.some(c => c.weak === check.weak) || test.checks.some(c => c.exact === check.weak))
                continue;
            findings.push({ ...location, kind: 'weakAssertion', line: check.line, message: `${check.weak} 从 ${exact.label} 的相等检查改为 ${check.label} 的真值或存在性检查` });
        }
    }
    return findings;
}
