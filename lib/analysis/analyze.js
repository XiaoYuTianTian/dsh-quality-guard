import { createHash } from 'node:crypto';
import { CALL_TYPES, COMMENT_TYPES, DECISION_TYPES, FUNCTION_TYPES, PARAM_LIST_TYPES, PARAM_TYPES, languageFromPath, } from './languages.js';
import { parseSource } from './parser.js';
import { analyzeAssertions } from './assertions.js';
import { analyzeErrors } from './error-handling.js';
import { fileTokens, nestingDepth } from './size.js';
function hashText(text) {
    return createHash('sha1').update(text).digest('hex');
}
function isComment(node) {
    return COMMENT_TYPES.has(node.type);
}
function walk(node, visit) {
    visit(node);
    for (const child of node.children)
        walk(child, visit);
}
function walkSkippingNestedFunctions(node, language, visit, isRoot = true) {
    if (!isRoot && FUNCTION_TYPES[language].includes(node.type))
        return;
    visit(node);
    for (const child of node.children)
        walkSkippingNestedFunctions(child, language, visit, false);
}
function functionName(node) {
    const named = node.childForFieldName('name');
    if (named?.text)
        return named.text;
    const declarator = node.childForFieldName('declarator');
    if (declarator) {
        const inner = declarator.childForFieldName('declarator') ?? declarator;
        const id = inner.descendantsOfType('identifier')[0] ?? inner.descendantsOfType('field_identifier')[0];
        if (id?.text)
            return id.text;
    }
    const parent = node.parent;
    if (parent?.type === 'variable_declarator' || parent?.type === 'lexical_declaration' || parent?.type === 'assignment') {
        const id = parent.childForFieldName('name') ?? parent.descendantsOfType('identifier')[0];
        if (id?.text)
            return id.text;
    }
    return '<anonymous>';
}
function parameterList(node, language) {
    const direct = node.childForFieldName('parameters');
    if (direct)
        return direct;
    const declarator = node.childForFieldName('declarator');
    if (declarator) {
        const nested = declarator.descendantsOfType(PARAM_LIST_TYPES[language][0] ?? 'parameter_list')[0];
        if (nested)
            return nested;
    }
    return node.descendantsOfType(PARAM_LIST_TYPES[language][0] ?? 'parameters')[0];
}
function countParams(node, language) {
    const list = parameterList(node, language);
    if (!list)
        return 0;
    if (language === 'go') {
        let count = 0;
        for (const child of list.namedChildren) {
            if (child.type === 'parameter_declaration' || child.type === 'variadic_parameter_declaration') {
                const names = child.childrenForFieldName('name');
                count += Math.max(names.length, 1);
            }
        }
        return count;
    }
    if (language === 'python') {
        return list.namedChildren.filter(child => PARAM_TYPES.python.includes(child.type)).length;
    }
    return list.namedChildren.filter(child => PARAM_TYPES[language].includes(child.type)).length;
}
function countTokens(node, language) {
    let count = 0;
    walkSkippingNestedFunctions(node, language, (current) => {
        if (current.childCount === 0 && !isComment(current) && current.text.trim() !== '')
            count += 1;
    });
    return count;
}
function complexity(node, language) {
    let score = 1;
    const decisions = new Set(DECISION_TYPES[language]);
    walkSkippingNestedFunctions(node, language, (current) => {
        if (decisions.has(current.type))
            score += 1;
        if (current.type === 'binary_expression' || current.type === 'boolean_operator') {
            const op = current.childForFieldName('operator')?.text
                ?? current.children.find(child => child.childCount === 0)?.text;
            if (op === '&&' || op === '||' || op === 'and' || op === 'or')
                score += 1;
        }
    });
    return score;
}
function calleeName(node, language) {
    if (language === 'java' && node.type === 'method_invocation') {
        return node.childForFieldName('name')?.text;
    }
    if (language === 'python' && node.type === 'call') {
        const fn = node.childForFieldName('function');
        if (!fn)
            return undefined;
        if (fn.type === 'identifier')
            return fn.text;
        if (fn.type === 'attribute')
            return fn.childForFieldName('attribute')?.text;
        return undefined;
    }
    const fn = node.childForFieldName('function') ?? node.childForFieldName('name');
    if (!fn)
        return undefined;
    if (fn.type === 'identifier' || fn.type === 'field_identifier')
        return fn.text;
    const field = fn.childForFieldName('field') ?? fn.childForFieldName('property') ?? fn.childForFieldName('name');
    if (field?.text)
        return field.text;
    const ids = fn.descendantsOfType('identifier');
    return ids.at(-1)?.text;
}
function collectCallees(node, language) {
    const names = [];
    const calls = new Set(CALL_TYPES[language]);
    walkSkippingNestedFunctions(node, language, (current) => {
        if (!calls.has(current.type))
            return;
        const name = calleeName(current, language);
        if (name)
            names.push(name);
    });
    return names;
}
function identity(node, language, file) {
    const owners = [];
    for (let p = node.parent; p; p = p.parent) {
        const name = p.childForFieldName('name') ?? (p.type === 'impl_item' ? p.childForFieldName('type') : null);
        if (name)
            owners.push(name.text);
    }
    return JSON.stringify([file, owners, node.childForFieldName('receiver')?.text,
        functionName(node), parameterList(node, language)?.text]);
}
function collectExceptions(root) {
    const exceptions = new Map();
    walk(root, node => {
        if (!isComment(node))
            return;
        const match = /^(?:#|\/\/)\s*quality-guard-ignore\s+(QG\d{3}):\s*\S/.exec(node.text);
        if (match)
            exceptions.set(node.endPosition.row + 2, match[1]);
    });
    return exceptions;
}
function collectFunctions(root, language, file) {
    const functions = [];
    const types = new Set(FUNCTION_TYPES[language]);
    walk(root, (node) => {
        if (!types.has(node.type))
            return;
        if ((language === 'typescript' || language === 'tsx') && (node.type === 'arrow_function' || node.type === 'function_expression')) {
            const parent = node.parent;
            const assigned = parent?.type === 'variable_declarator' || parent?.type === 'public_field_definition' || parent?.type === 'assignment_expression';
            if (!assigned && !node.childForFieldName('name'))
                return;
        }
        functions.push({
            file,
            language,
            name: functionName(node),
            startLine: node.startPosition.row + 1,
            endLine: node.endPosition.row + 1,
            complexity: complexity(node, language),
            tokens: countTokens(node, language),
            params: countParams(node, language),
            nesting: nestingDepth(node, language),
            identity: identity(node, language, file),
            bodyHash: hashText(node.text),
            callees: collectCallees(node, language),
        });
    });
    return functions;
}
export async function analyzeSource(file, source, _config) {
    const language = languageFromPath(file);
    if (!language) {
        throw new Error(`unsupported file: ${file}`);
    }
    try {
        const tree = await parseSource(language, source);
        try {
            const root = tree.rootNode;
            if (root.hasError) {
                return { file, language, tokens: 0, functions: [], parseError: '源文件存在语法错误' };
            }
            return {
                file, language,
                tokens: fileTokens(root),
                functions: collectFunctions(root, language, file),
                assertions: analyzeAssertions(root, language, file),
                errors: analyzeErrors(root, language, file),
                exceptions: source.includes('quality-guard-ignore') ? collectExceptions(root) : undefined,
            };
        }
        finally {
            tree.delete();
        }
    }
    catch (error) {
        return {
            file,
            language,
            tokens: 0,
            functions: [],
            parseError: error instanceof Error ? error.message : String(error),
        };
    }
}
