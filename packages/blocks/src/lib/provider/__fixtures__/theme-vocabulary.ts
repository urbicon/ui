import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript/ast';
import { createFileSystemLayer } from 'typescript/fs';
import {
  API,
  type CompilerOptions,
  ModuleKind,
  ModuleResolutionKind,
  type Type
} from 'typescript/sync';

/**
 * Which theme props each component admits, and every value each one admits —
 * asked of the TypeScript checker about the type the provider itself uses.
 *
 * Not a re-implementation of the rule: for each props type this writes
 * `StylePropsOf<XProps>` into a file the checker reads alongside the package,
 * and reads the answer back. So the sweep's population is the provider's type,
 * whatever that type is changed to, and a prop the type admits cannot be one
 * the sweep never mounts.
 *
 * What it reads is the props type the `$props()` call is annotated with — the
 * type svelte2tsx gives the component, and the one `ThemePropsOf` reaches
 * through the package barrel.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const THEME_PROPS = resolve(HERE, '../theme-props.ts');
const VIRTUAL = join(HERE, '__theme_vocabulary__.ts');

export interface PropsTypeRef {
  /** The key the answer is filed under. */
  key: string;
  name: string;
  file: string;
}

/** Each admitted prop with its values: string literals, or both booleans. */
export type Vocabulary = Record<string, (string | boolean)[]>;

/** The type parameter count of `name` in `file`, so a generic props type can be closed with `any`. */
function typeParameterCount(compiler: API, file: string, name: string): number {
  const { sourceFile } = compiler.createSourceFileFromFile(file);
  for (const node of sourceFile.statements) {
    if (
      (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) &&
      node.name.text === name
    ) {
      return node.typeParameters?.length ?? 0;
    }
  }
  return 0;
}

function valuesOf(type: Type): (string | boolean)[] {
  const members = type.isUnionType() ? type.getTypes() : [type];
  const values: (string | boolean)[] = [];
  for (const member of members) {
    if (member.isStringLiteralType() || member.isBooleanLiteralType()) values.push(member.value);
  }
  return values;
}

export function themeVocabularies(refs: PropsTypeRef[]): Map<string, Vocabulary> {
  const compiler = new API();
  try {
    return readVocabularies(compiler, refs);
  } finally {
    compiler.close();
  }
}

function readVocabularies(compiler: API, refs: PropsTypeRef[]): Map<string, Vocabulary> {
  const lines = [
    `import type { StylePropsOf } from './${relative(HERE, THEME_PROPS).replace(/\.ts$/, '')}';`
  ];
  refs.forEach((ref, i) => {
    if (!ref.file.endsWith('.ts')) {
      throw new Error(
        `${ref.key}: its props type is declared in ${ref.file}, which the checker cannot read`
      );
    }
    const specifier = `./${relative(HERE, ref.file).replace(/\.ts$/, '')}`;
    const args = typeParameterCount(compiler, ref.file, ref.name);
    const applied = args > 0 ? `${ref.name}<${Array(args).fill('any').join(', ')}>` : ref.name;
    lines.push(`import type { ${ref.name} as P${i} } from '${specifier}';`);
    lines.push(`export type V${i} = StylePropsOf<${applied.replace(ref.name, `P${i}`)}>;`);
  });
  const text = lines.join('\n');

  const compilerOptions: CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    types: []
  };
  const snapshot = compiler.createSnapshot({
    createPrograms: [{ rootFiles: [VIRTUAL], compilerOptions }],
    fileSystem: createFileSystemLayer([[VIRTUAL, text]])
  });
  const [program] = snapshot.operation.createdPrograms;
  const { checker } = program.getProject();
  const source = program.getSourceFile(VIRTUAL);
  const moduleSymbol = source && checker.getSymbolAtLocation(source);
  if (!moduleSymbol) throw new Error('the checker did not read the vocabulary file');
  const exports = new Map(checker.getExportsOfModule(moduleSymbol).map((s) => [s.name, s]));

  const result = new Map<string, Vocabulary>();
  refs.forEach((ref, i) => {
    const symbol = exports.get(`V${i}`);
    if (!symbol) throw new Error(`${ref.key}: no answer for ${ref.name}`);
    const type = checker.getDeclaredTypeOfSymbol(symbol);
    const arms = type.isUnionType() ? type.getTypes() : [type];
    const vocabulary: Vocabulary = {};
    for (const arm of arms) {
      for (const prop of checker.getPropertiesOfType(arm)) {
        const values = valuesOf(checker.getTypeOfSymbol(prop));
        const known = new Set(vocabulary[prop.name] ?? []);
        for (const value of values) known.add(value);
        vocabulary[prop.name] = [...known];
      }
    }
    result.set(ref.key, vocabulary);
  });
  return result;
}
