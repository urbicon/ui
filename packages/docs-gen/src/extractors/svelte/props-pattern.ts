import * as ts from 'typescript';
import { maskToScriptBodies } from '../../parsers/static-docs-config';

/** What a component's `$props()` pattern says about one prop. */
export interface PatternProp {
  /** The default as written, where it is a literal: `'md'`, `7`, `[]`. */
  defaultValue?: string;
  /** Declared with `$bindable`. */
  bindable: boolean;
}

export interface PropsPattern {
  /** The type the pattern is annotated with, when that is a plain name: `TabItemProps`. */
  typeName?: string;
  /** That type is declared in the component's own script, so nothing else can name it. */
  isPrivateType?: boolean;
  props: ReadonlyMap<string, PatternProp>;
}

/**
 * Read the `let { … }: XProps = $props()` pattern of a component.
 *
 * The default a caller gets is written here and nowhere else; a `@default` tag is a
 * copy of it. Returns null for a component that takes no props, or takes them whole
 * (`const props = $props()`), where there is nothing to read them from.
 */
export function readPropsPattern(source: string, fileName: string): PropsPattern | null {
  const script = ts.createSourceFile(
    fileName,
    maskToScriptBodies(source),
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    ts.ScriptKind.TS
  );
  for (const statement of script.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const call = declaration.initializer;
      if (!call || !ts.isCallExpression(call) || call.expression.getText() !== '$props') continue;
      const typeName =
        declaration.type && ts.isTypeReferenceNode(declaration.type)
          ? declaration.type.typeName.getText()
          : undefined;
      const isPrivateType = script.statements.some(
        (s) =>
          (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name.text === typeName
      );
      const type = typeName ? { typeName, isPrivateType } : {};
      if (!ts.isObjectBindingPattern(declaration.name)) {
        return typeName ? { ...type, props: new Map() } : null;
      }
      return { ...type, props: readElements(declaration.name) };
    }
  }
  return null;
}

function readElements(pattern: ts.ObjectBindingPattern): Map<string, PatternProp> {
  const props = new Map<string, PatternProp>();
  for (const element of pattern.elements) {
    if (element.dotDotDotToken) continue;
    const key = element.propertyName ?? element.name;
    if (!ts.isIdentifier(key) && !ts.isStringLiteral(key)) continue;

    let fallback = element.initializer;
    const bindable =
      fallback !== undefined &&
      ts.isCallExpression(fallback) &&
      fallback.expression.getText() === '$bindable';
    if (bindable) fallback = (fallback as ts.CallExpression).arguments[0];

    const defaultValue = fallback ? literalText(fallback) : undefined;
    props.set(key.text, { bindable, ...(defaultValue !== undefined ? { defaultValue } : {}) });
  }
  return props;
}

/** Past this an object default is code, not a value a table cell can hold. */
const MAX_DEFAULT_LENGTH = 40;

/**
 * The default's text where it is a literal a caller could have written.
 *
 * `theme.size ?? 'md'` is `'md'`: what applies unless a provider set the prop. An
 * expression that computes its value has no text to show, and neither have `''`, `{}` and
 * `undefined`, which stand for "not set".
 */
function literalText(node: ts.Expression): string | undefined {
  if (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node)
  ) {
    return literalText(node.expression);
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
  ) {
    return literalText(node.right);
  }
  if (!isLiteral(node)) return undefined;
  const text = ts.isStringLiteral(node) ? `'${node.text}'` : node.getText().replace(/\s+/g, ' ');
  return text === "''" || text === '{}' || text.length > MAX_DEFAULT_LENGTH ? undefined : text;
}

function isLiteral(node: ts.Expression): boolean {
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return true;
  if (ts.isNoSubstitutionTemplateLiteral(node)) return true;
  if (
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true;
  }
  if (ts.isPrefixUnaryExpression(node)) return isLiteral(node.operand);
  if (ts.isArrayLiteralExpression(node)) return node.elements.every(isLiteral);
  return (
    ts.isObjectLiteralExpression(node) &&
    node.properties.every((p) => ts.isPropertyAssignment(p) && isLiteral(p.initializer))
  );
}
