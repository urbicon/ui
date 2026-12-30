import type { Declaration, ScriptKind, SourceFile } from 'typescript/ast';
import { API, type Symbol as TypeSymbol } from 'typescript/sync';

let api: API | undefined;

/**
 * The TypeScript compiler: a process of its own, shared by the whole run and started by the
 * first question.
 *
 * Asking it works on Node only. `typescript/sync` reads the file descriptor of the pipe off
 * a Node internal that Bun does not have; importing this module is fine on either.
 */
export function compiler(): API {
  api ??= new API();
  return api;
}

/** A text parsed on its own. No checker answers for its nodes. */
export function parseSource(fileName: string, text: string, scriptKind?: ScriptKind): SourceFile {
  const parsed = compiler().createSourceFile(
    fileName,
    text,
    scriptKind === undefined ? undefined : { scriptKind }
  );
  // Frees the compiler's copy; the tree returned here is ours.
  parsed.dispose();
  return parsed.sourceFile;
}

/** The nodes that declare a symbol. */
export function declarationsOf(symbol: TypeSymbol): Declaration[] {
  return symbol.declarations.flatMap((handle) => handle.resolve() ?? []);
}
