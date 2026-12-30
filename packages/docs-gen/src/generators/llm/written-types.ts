import * as ts from 'typescript/ast';
import { parseSource } from '../../extractors/typescript/compiler';

/** What takes a type argument and hands a value of it back to the caller. */
const HANDS_OUT = new Set(['Snippet', 'Component']);

/**
 * The types among `definitions` that a caller writes values of, starting from the types
 * of the props and followed through each other.
 *
 * A prop's value is the caller's, and so is what a callback returns. What a callback,
 * a snippet or a component is given is not, until it is a function in turn: a method of
 * a context takes its arguments from the caller again. A type that is both is written.
 */
export function writtenTypes(
  cells: readonly string[],
  definitions: ReadonlyMap<string, string>
): Set<string> {
  const written = new Set<string>();
  const seen = new Set<string>();

  const visit = (node: ts.Node, writes: boolean): void => {
    if (ts.isFunctionLike(node) && !ts.isJSDocSignature(node)) {
      for (const parameter of node.parameters) if (parameter.type) visit(parameter.type, !writes);
      if (node.type) visit(node.type, writes);
      return;
    }
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
      const name = node.typeName.text;
      for (const argument of node.typeArguments ?? []) {
        visit(argument, HANDS_OUT.has(name) ? !writes : writes);
      }
      const definition = definitions.get(name);
      const key = `${name} ${writes}`;
      if (definition === undefined || seen.has(key)) return;
      seen.add(key);
      if (writes) written.add(name);
      read(definition, writes);
      return;
    }
    node.forEachChild((child) => visit(child, writes));
  };
  const read = (code: string, writes: boolean): void => {
    const source = parseSource('types.d.ts', code);
    source.forEachChild((statement) => visit(statement, writes));
  };

  for (const cell of cells) read(`type Cell = ${cell}`, true);
  return written;
}
