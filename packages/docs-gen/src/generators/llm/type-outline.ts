import * as ts from 'typescript';
import { firstSentence } from '../../utils/first-sentence';

const printer = ts.createPrinter({ removeComments: true });

/** A declaration's first line up to its brace, and one line for each member. */
export interface TypeOutline {
  head: string;
  members: Array<{ name: string; line: string }>;
}

/**
 * A declaration reduced to its members: name, type and the first sentence of what
 * each says, one line apiece. What an entry carries where the full text of a type is
 * too long for it — enough to write a value of the type without inventing a key.
 *
 * Returns null for a declaration with no members to list (a mapped or conditional
 * type, a union of names), and for one whose members are mostly objects too long to
 * print: counting them names no key.
 */
export function outlineDeclaration(code: string): TypeOutline | null {
  const source = ts.createSourceFile('type.d.ts', code, ts.ScriptTarget.Latest, true);
  const declaration = source.statements[0];
  if (!declaration) return null;

  let head: string;
  let members: ts.NodeArray<ts.TypeElement | ts.ClassElement>;
  if (ts.isInterfaceDeclaration(declaration) || ts.isClassDeclaration(declaration)) {
    members = declaration.members;
    head = `${ts.isInterfaceDeclaration(declaration) ? 'interface' : 'class'} ${declaration.name?.text}`;
  } else if (ts.isTypeAliasDeclaration(declaration) && ts.isTypeLiteralNode(declaration.type)) {
    members = declaration.type.members;
    head = `type ${declaration.name.text} =`;
  } else return null;

  const outlined = members.map((member) => {
    const signature = signatureOf(member, source);
    const doc = ts.getJSDocCommentsAndTags(member).find(ts.isJSDoc)?.comment;
    const sentence = doc ? firstSentence(ts.getTextOfJSDocComment(doc) ?? '') : '';
    return {
      name: member.name?.getText(source) ?? signature,
      line: `  ${signature}${sentence ? ` // ${sentence}` : ''}`
    };
  });
  const counted = outlined.filter(({ line }) => COUNTED_RE.test(line)).length;
  return counted * 2 > outlined.length ? null : { head, members: outlined };
}

/** From this many shared members on, a type points at its sibling instead of repeating it. */
const MIN_SHARED = 5;

/**
 * Print an outline once `earlier` ones of the same entry are on the page: the shapes of
 * a union (`DataColumnString`, `DataColumnFunction`) differ in two members of twenty.
 */
export function renderOutline(
  outline: TypeOutline,
  earlier: ReadonlyMap<string, TypeOutline>
): string {
  let shared: { name: string; lines: Set<string> } | undefined;
  for (const [name, other] of earlier) {
    const theirs = new Set(other.members.map((m) => m.line));
    const lines = new Set(outline.members.map((m) => m.line).filter((line) => theirs.has(line)));
    if (lines.size >= MIN_SHARED && lines.size > (shared?.lines.size ?? 0))
      shared = { name, lines };
  }
  const own = outline.members.filter((m) => !shared?.lines.has(m.line)).map((m) => m.line);
  if (shared) {
    const names = outline.members.filter((m) => shared.lines.has(m.line)).map((m) => m.name);
    own.push(`  // As in ${shared.name}: ${names.join(', ')}`);
  }
  return `${outline.head} {\n${own.join('\n')}\n}`;
}

/** Past this a nested object is counted instead of printed. */
const MAX_NESTED_LENGTH = 120;
const COUNTED_RE = /\{ \/\* \d+ members \*\/ \};/;

function signatureOf(member: ts.TypeElement | ts.ClassElement, source: ts.SourceFile): string {
  const text = printer
    .printNode(ts.EmitHint.Unspecified, member, source)
    .replace(/\s+/g, ' ')
    .replace(/;?$/, ';');
  const nested = ts.isPropertySignature(member) && member.type;
  if (!nested || !ts.isTypeLiteralNode(nested) || text.length <= MAX_NESTED_LENGTH) return text;
  const optional = member.questionToken ? '?' : '';
  return `${member.name.getText(source)}${optional}: { /* ${nested.members.length} members */ };`;
}

/**
 * Where a consumer finds the full text: the declaration file the package ships.
 * `packages/table/src/lib/types/tableTypes.ts` exists in this repository only.
 */
export function shippedDeclarationPath(
  packageName: string,
  sourcePath: string | undefined
): string | null {
  const shipped = sourcePath?.match(/(?:^|\/)(dist\/.+\.d\.ts)$/)?.[1];
  const inLib = sourcePath?.match(/(?:^|\/)src\/lib\/(.+)\.ts$/)?.[1];
  const file = shipped ?? (inLib && `dist/types/${inLib}.d.ts`);
  return file ? `node_modules/${packageName}/${file}` : null;
}
