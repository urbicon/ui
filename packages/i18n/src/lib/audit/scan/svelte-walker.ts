/**
 * Usage walker over the `svelte/compiler` AST (lazily imported). A `.svelte`
 * source parses as itself: its Root holds the module/instance scripts (estree)
 * *and* the template, so a single iterative walk reaches every translate call —
 * script-level and inside markup expressions. A `.ts`/`.js` source parses as the
 * body of a `<script lang="ts">`, and only that Program is walked. The scan needs
 * syntax, never types, so no TypeScript install is involved. Offsets are the
 * original source's lines either way.
 *
 * On top of the estree handling it understands the `<T key="…">` component, the
 * markup form of a translation render-call.
 */

import {
  type Bindings,
  createBindings,
  createScan,
  isFactoryName,
  isKeyMethod,
  isProbeMethod,
  isRenderMethod,
  makeContextAt,
  makeLineAt,
  recordKeyCall
} from './recognize';
import {
  type AstNode,
  asNode,
  asNodes,
  asString,
  cookedOf,
  loadParse,
  walkAst
} from './svelte-ast';
import type { ExtractedKey, KeyUsageSite, ScanOptions, UsageScan } from './types';

/** Peel `as`/`!`/`satisfies` (TS nodes present when `lang="ts"`) off an expression. */
function unwrap(node: AstNode | undefined): AstNode | undefined {
  let current = node;
  while (
    current &&
    /^TS\w+(Expression|Assertion)$/.test(current.type) &&
    asNode(current.expression)
  ) {
    current = asNode(current.expression);
  }
  return current;
}

/** The value of a string literal or of a template literal without substitutions. */
function staticString(node: AstNode | undefined): string | undefined {
  if (node?.type === 'Literal') return asString(node.value);
  if (node?.type === 'TemplateLiteral' && asNodes(node.expressions).length === 0) {
    return cookedOf(asNodes(node.quasis)[0]);
  }
  return undefined;
}

function extractFromArg(raw: AstNode | undefined): ExtractedKey[] {
  const node = unwrap(raw);
  if (!node) return [{ kind: 'opaque' }];
  const value = staticString(node);
  if (value !== undefined) return [{ kind: 'static', value }];
  if (node.type === 'TemplateLiteral') {
    const head = cookedOf(asNodes(node.quasis)[0]);
    return head ? [{ kind: 'prefix', prefix: head }] : [{ kind: 'opaque' }];
  }
  if (node.type === 'ConditionalExpression') {
    return [...extractFromArg(asNode(node.consequent)), ...extractFromArg(asNode(node.alternate))];
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const left = staticString(unwrap(asNode(node.left)));
    // An empty static part (`'' + x`) is no prefix — `''` would shield every key.
    return left ? [{ kind: 'prefix', prefix: left }] : [{ kind: 'opaque' }];
  }
  return [{ kind: 'opaque' }];
}

/**
 * The property name of `x.name`. A computed `x[name]` has none, and neither has a
 * private `x.#name`: estree drops the `#`, so `this.#t` would otherwise read as `t`.
 */
function memberName(member: AstNode): string | undefined {
  if (member.type !== 'MemberExpression' || member.computed === true) return undefined;
  const property = asNode(member.property);
  return property?.type === 'Identifier' ? asString(property.name) : undefined;
}

/** The rightmost callee name of a call (`x.useTranslate()` → `useTranslate`). */
function calleeName(call: AstNode): string | undefined {
  const callee = asNode(call.callee);
  if (!callee) return undefined;
  if (callee.type === 'Identifier') return asString(callee.name);
  return memberName(callee);
}

function factoryCallName(node: AstNode | undefined): string | undefined {
  if (node?.type !== 'CallExpression') return undefined;
  const name = calleeName(node);
  return name && isFactoryName(name) ? name : undefined;
}

function bindDeclarator(node: AstNode, bindings: Bindings): void {
  const raw = asNode(node.init);
  // `useI18n()?.t` parses as a ChainExpression around the member access.
  const init = raw?.type === 'ChainExpression' ? asNode(raw.expression) : raw;
  if (!init) return;
  const id = asNode(node.id);
  if (factoryCallName(init)) {
    if (id?.type === 'Identifier') {
      const name = asString(id.name);
      if (name) bindings.render.add(name);
    } else if (id?.type === 'ObjectPattern') {
      for (const prop of asNodes(id.properties)) {
        if (prop.type !== 'Property') continue;
        const method = asString(asNode(prop.key)?.name);
        // `{ t: tr = fallback }` puts the local name on the AssignmentPattern's left.
        const value = asNode(prop.value);
        const target = value?.type === 'AssignmentPattern' ? asNode(value.left) : value;
        const local = asString(target?.name);
        if (!method || !local) continue;
        if (isProbeMethod(method)) bindings.probe.add(local);
        else if (isRenderMethod(method)) bindings.render.add(local);
      }
    }
    return;
  }
  // `const t = useI18n().t`
  if (init.type === 'MemberExpression' && id?.type === 'Identifier') {
    const method = memberName(init);
    const local = asString(id.name);
    if (method && local && isKeyMethod(method) && factoryCallName(asNode(init.object))) {
      if (isProbeMethod(method)) bindings.probe.add(local);
      else bindings.render.add(local);
    }
  }
}

function classifyCall(call: AstNode, bindings: Bindings): { isProbe: boolean } | null {
  const callee = asNode(call.callee);
  if (!callee) return null;
  if (callee.type === 'Identifier') {
    const name = asString(callee.name);
    if (!name) return null;
    if (bindings.render.has(name)) return { isProbe: false };
    if (bindings.probe.has(name)) return { isProbe: true };
    return null;
  }
  if (callee.type === 'MemberExpression') {
    const name = memberName(callee);
    if (name && isRenderMethod(name)) return { isProbe: false };
    if (name && isProbeMethod(name)) return { isProbe: true };
  }
  return null;
}

/** Resolve the key of a `<T key="…">` / `<T key={'…'}>` component usage. */
function extractTComponentKey(component: AstNode): ExtractedKey[] {
  const keyAttr = asNodes(component.attributes).find(
    (attr) => attr.type === 'Attribute' && asString(attr.name) === 'key'
  );
  if (!keyAttr) return [];
  const values = Array.isArray(keyAttr.value)
    ? asNodes(keyAttr.value)
    : asNode(keyAttr.value)
      ? [asNode(keyAttr.value) as AstNode]
      : [];
  const out: ExtractedKey[] = [];
  for (const value of values) {
    if (value.type === 'Text') {
      const text = asString(value.data);
      if (text !== undefined) out.push({ kind: 'static', value: text });
    } else if (value.type === 'ExpressionTag') {
      out.push(...extractFromArg(asNode(value.expression)));
    }
  }
  return out;
}

function walkUsage(
  root: unknown,
  file: string,
  lineAt: (offset: number) => number,
  contextAt: (line: number) => string,
  options: ScanOptions
): UsageScan {
  const bindings = createBindings(options.functionNames);
  const siteAt = (offset: number | undefined): KeyUsageSite => {
    const line = lineAt(offset ?? 0);
    return { file, line, context: contextAt(line) };
  };

  // Pass 1 — bindings.
  walkAst(root, (node) => {
    if (node.type === 'VariableDeclarator') bindDeclarator(node, bindings);
  });

  // Pass 2 — usage + literal harvest.
  const scan = createScan();
  // Template literal *types* (`sidebar${Capitalize<Slot>}`): they name strings at
  // compile time and build no key at runtime, so they yield no dynamic prefix.
  // `walkAst` visits a node before its children, so the mark precedes the visit.
  const typeTemplates = new WeakSet<AstNode>();
  walkAst(root, (node) => {
    if (node.type === 'Literal') {
      const value = asString(node.value);
      if (value !== undefined) scan.literalPool.add(value);
    } else if (node.type === 'Text') {
      // Plain markup text and quoted attribute values (`<Foo labelKey="user.name"/>`,
      // `<code>a.b.c</code>`) are Text, not Literal nodes — harvest for the loose layer.
      const text = asString(node.data)?.trim();
      if (text) scan.literalPool.add(text);
    } else if (node.type === 'TSLiteralType') {
      const literal = asNode(node.literal);
      if (literal?.type === 'TemplateLiteral') typeTemplates.add(literal);
    } else if (node.type === 'TemplateLiteral') {
      const quasis = asNodes(node.quasis);
      if (asNodes(node.expressions).length === 0) {
        const cooked = cookedOf(quasis[0]);
        if (cooked !== undefined) scan.literalPool.add(cooked);
      } else if (!typeTemplates.has(node)) {
        // Static head of any template literal → a dynamic prefix, so config-built
        // keys (`col.${id}.label`) rendered elsewhere are shielded from "unused".
        const head = cookedOf(quasis[0]);
        if (head) scan.dynamicPrefixes.push({ prefix: head, site: siteAt(node.start) });
      }
    } else if (node.type === 'CallExpression') {
      const classification = classifyCall(node, bindings);
      if (classification) {
        const args = asNodes(node.arguments);
        const extractions = args.length > 0 ? extractFromArg(args[0]) : [];
        recordKeyCall(scan, extractions, siteAt(node.start), classification.isProbe);
      }
    } else if (node.type === 'Component' && asString(node.name) === 'T') {
      recordKeyCall(scan, extractTComponentKey(node), siteAt(node.start), false);
    }
  });
  return scan;
}

export async function scanSvelte(
  code: string,
  file: string,
  options: ScanOptions = {}
): Promise<UsageScan> {
  const parse = await loadParse();
  const ast = parse(code, { modern: true });
  return walkUsage(ast, file, makeLineAt(code), makeContextAt(code), options);
}

/**
 * A `.ts`/`.js` source as a component whose only content is its script. Each
 * change keeps every line where it was, so a line in the wrapper is the same line
 * in the source: the source starts on the opening tag's line, a `#!` line —
 * legal only at offset 0, where the source no longer starts — is blanked to
 * spaces, and `</script`, which would end the script early, becomes `<\/script`:
 * the same value in a string, template or string-literal type, inert in a comment.
 */
function wrapScript(code: string): string {
  const body = code
    .replace(/^#![^\n]*/, (line) => ' '.repeat(line.length))
    .replace(/<\/(script)/gi, '<\\/$1');
  return `<script lang="ts">${body}\n</script>`;
}

export async function scanScript(
  code: string,
  file: string,
  options: ScanOptions = {}
): Promise<UsageScan> {
  const parse = await loadParse();
  const wrapped = wrapScript(code);
  // Only the Program: the wrapper's own markup (`lang="ts"`) is not the source's.
  const program = parse(wrapped, { modern: true }).instance?.content;
  return walkUsage(program, file, makeLineAt(wrapped), makeContextAt(code), options);
}
