import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript/ast';
import type { TypeDefinition } from '../../types';
import { repoRelativePackagePath } from '../../utils/repo-path';
import { declarationsOf } from './compiler';
import { TypeScriptBaseExtractor } from './TypeScriptBaseExtractor';

interface LocalTypesExtractionInput {
  filePath: string;
  componentName: string;
  packageName: string;
  /** The props types of the entry, the component's own and those of its parts. */
  propsTypes?: ReadonlyArray<ts.InterfaceDeclaration | ts.TypeAliasDeclaration>;
  /** The types of their props as listed: each package type named there is collected. */
  cells?: readonly string[];
}

type SupportedTypeDeclaration =
  ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.EnumDeclaration | ts.ClassDeclaration;

/** Hard ceilings for the imported-types pass so a hub file like #lib/utils
 *  can never flood a component's type reference. */
const MAX_IMPORTED_TYPE_DEPTH = 2;
const MAX_TYPES_PER_COMPONENT = 40;

/**
 * Extracts exported local type/interface definitions from a component's index.ts file.
 * Focus: concrete business-relevant types (e.g., MenuItemType, MenuObjectOption, ...)
 *
 * When the extractor is program-backed (configPath set), a second pass
 * resolves the file's *type-only imports* (`import type { GuideTour } from
 * '#lib/utils/index.js'`) through the shared program to their declarations inside
 * the package sources and includes those too (scope: 'imported'), following
 * type references transitively up to a bounded depth — so e.g. GuideTour
 * pulls in GuideStep and its analytics event payloads. Classes are rendered
 * as a public-signature summary. Without a program this pass is a no-op and
 * behavior matches the historical single-file extraction.
 *
 * Every emitted definition also carries `exported` — whether the name is
 * reachable from one of the package's public entry points, i.e. whether a
 * consumer can import it. Resolved against the shared program's export set
 * (`ProgramBundle.publicExportNames`), so it costs one Set lookup per type,
 * not a second `createProgram`. Omitted in single-file mode.
 */
export class LocalTypesExtractor extends TypeScriptBaseExtractor<
  LocalTypesExtractionInput,
  TypeDefinition[]
> {
  async extract(input: LocalTypesExtractionInput) {
    const start = Date.now();
    try {
      const sourceFile = await this.getSourceFile(input.filePath);
      if (!sourceFile) {
        return this.createSuccessResult([], [], input.filePath, Date.now() - start);
      }

      const typeDefs: TypeDefinition[] = [];

      // collect from component index/source file
      this.collectExportedTypesFromSource(sourceFile, typeDefs, input.packageName);

      // optionally collect types from variants file (e.g., menu.variants.ts)
      const variantsFilePath = await this.findVariantsFile(input.filePath, input.componentName);
      if (variantsFilePath) {
        const variantsSource = await this.getSourceFile(variantsFilePath);
        if (variantsSource) {
          this.collectExportedTypesFromSource(variantsSource, typeDefs, input.packageName);
        }
      }

      // cross-file: type-only imports resolved through the shared program
      this.collectImportedTypes(sourceFile, typeDefs, input);

      return this.createSuccessResult(typeDefs, [], input.filePath, Date.now() - start);
    } catch (error) {
      return this.handleError(error, input);
    }
  }

  // ==========================================
  // IMPORTED TYPES (cross-file, program-backed)
  // ==========================================

  private collectImportedTypes(
    sourceFile: ts.SourceFile,
    out: TypeDefinition[],
    { packageName, componentName, propsTypes = [], cells = [] }: LocalTypesExtractionInput
  ): void {
    // Only meaningful with a real program; single-file mode has no imports
    // to follow (and its nodes carry no symbols).
    if (!this.packageRoot) return;

    const componentFile = path.resolve(sourceFile.fileName);
    const existing = new Set(out.map((t) => t.name));
    const visited = new Set<string>();
    const queue: Array<{ decl: SupportedTypeDeclaration; depth: number; name?: string }> = [];
    // What the package calls a type that is declared under another name.
    const publicNames = new Map<string, string>();

    for (const statement of sourceFile.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
      const clause = statement.importClause;
      if (!clause.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
      for (const element of clause.namedBindings.elements) {
        // Value imports (functions, tv configs, …) are deliberately not
        // documented as types — only `import type` / `{ type X }` bindings.
        if (clause.phaseModifier !== ts.SyntaxKind.TypeKeyword && !element.isTypeOnly) continue;
        const decl = this.resolveCrossFileDeclaration(element.name);
        if (!decl) continue;
        const name = element.name.text;
        if (decl.name && decl.name.text !== name) publicNames.set(decl.name.text, name);
        queue.push({ decl, depth: 0, name });
      }
    }
    queue.push(...this.typesInCells(propsTypes, cells));

    while (queue.length > 0) {
      const entry = queue.shift();
      if (!entry) break;
      const { decl, depth } = entry;
      const declSourceFile = decl.getSourceFile();

      // Package sources only — svelte/elements etc. stay opaque references. A cell may
      // name a type of a sibling package, which a consumer has as well.
      const sibling = this.isInPackageSources(declSourceFile)
        ? null
        : depth === 0
          ? this.siblingPackageOf(declSourceFile.fileName)
          : null;
      if (!sibling && !this.isInPackageSources(declSourceFile)) continue;
      // The component's own file is the local pass's business — don't re-emit it as
      // imported. That pass takes what the file exports; a cell may name the rest.
      if (depth > 0 && path.resolve(declSourceFile.fileName) === componentFile) continue;

      const declared = decl.name?.text;
      if (!declared) continue;
      const name = publicNames.get(declared) ?? entry.name ?? declared;
      const key = `${declSourceFile.fileName}#${name}`;
      if (visited.has(key)) continue;
      visited.add(key);
      if (existing.has(name)) continue;

      if (depth > 0 && out.length >= MAX_TYPES_PER_COMPONENT) {
        console.warn(
          `⚠️  ${componentName}: imported-type collection capped at ${MAX_TYPES_PER_COMPONENT} definitions`
        );
        break;
      }

      const typeDef = this.toTypeDefinition(decl, declSourceFile, sibling ?? packageName);
      if (typeDef) {
        out.push({ ...typeDef, name, ...this.exportedFlag(name) });
        existing.add(name);
      }

      if (depth < MAX_IMPORTED_TYPE_DEPTH) {
        for (const referenced of this.collectReferencedDeclarations(decl)) {
          queue.push({ decl: referenced, depth: depth + 1 });
        }
      }
    }

    if (publicNames.size === 0) return;
    const renamed = new RegExp(`\\b(${[...publicNames.keys()].join('|')})\\b`, 'g');
    for (const typeDef of out) {
      typeDef.definition = typeDef.definition.replace(
        renamed,
        (name) => publicNames.get(name) ?? name
      );
    }
  }

  /**
   * The types the props are declared with, where a cell still names them: those of an
   * inherited prop or of a part are imported in another file than the component's.
   */
  private typesInCells(
    propsTypes: NonNullable<LocalTypesExtractionInput['propsTypes']>,
    cells: readonly string[]
  ): Array<{ decl: SupportedTypeDeclaration; depth: number; name: string }> {
    const named = new Set(cells.flatMap((cell) => cell.match(/\b[A-Z]\w*/g) ?? []));
    const found = new Map<string, SupportedTypeDeclaration>();
    const visit = (node: ts.Node): void => {
      const reference = ts.isTypeReferenceNode(node)
        ? node.typeName
        : ts.isImportTypeNode(node)
          ? node.qualifier
          : undefined;
      if (reference && ts.isIdentifier(reference)) {
        const name = reference.text;
        const decl =
          named.has(name) && !found.has(name) ? this.resolveCrossFileDeclaration(reference) : null;
        if (decl) found.set(name, decl);
      }
      // `SelectProps['mint']` is listed as the type `mint` has there.
      if (ts.isIndexedAccessTypeNode(node)) {
        const from = this.checker.getTypeFromTypeNode(node.objectType);
        for (const key of this.resolveTypeNodeLiterals(node.indexType)) {
          const symbol = this.checker.getPropertyOfType(from, key);
          const [member] = symbol ? declarationsOf(symbol) : [];
          if (member && this.isInPackageSources(member.getSourceFile())) visit(member);
        }
      }
      node.forEachChild(visit);
    };
    for (const declaration of propsTypes) {
      const type = this.checker.getTypeAtLocation(declaration.name);
      for (const arm of type.isUnionType() ? type.getTypes() : [type]) {
        for (const member of this.resolveMembers(arm, declaration)) {
          if (member.declaration && !member.outsidePackage) visit(member.declaration);
        }
      }
    }
    return [...found].map(([name, decl]) => ({ decl, depth: 0, name }));
  }

  /** The `@urbicon-ui/…` package beside this one that ships the file, if any. */
  private siblingPackageOf(fileName: string): string | null {
    const root = path.resolve(fileName).match(/^(.*\/packages\/[^/]+)\/(?:dist|src)\//)?.[1];
    const manifest = root && path.join(root, 'package.json');
    if (!manifest || !existsSync(manifest)) return null;
    return (JSON.parse(readFileSync(manifest, 'utf-8')) as { name?: string }).name ?? null;
  }

  private toTypeDefinition(
    decl: SupportedTypeDeclaration,
    declSourceFile: ts.SourceFile,
    packageName: string
  ): TypeDefinition | null {
    const name = decl.name?.text;
    if (!name) return null;

    const documentation = this.extractJSDocComment(decl) || '';
    const base = {
      name,
      package: packageName,
      documentation,
      ...this.extractSeeTags(decl),
      ...this.exportedFlag(name),
      scope: 'imported' as const,
      sourcePath: this.toRepoRelativePath(declSourceFile.fileName)
    };

    if (ts.isTypeAliasDeclaration(decl)) {
      return { ...base, type: 'type', definition: decl.type?.getText() || 'unknown' };
    }
    if (ts.isInterfaceDeclaration(decl)) {
      const inherited = this.renderInheritedMembers(decl);
      return {
        ...base,
        type: 'interface',
        definition: this.composeInterfaceBody(decl.members, declSourceFile.text, inherited),
        members: (decl.members?.length ?? 0) + inherited.count
      };
    }
    if (ts.isEnumDeclaration(decl)) {
      const body = decl.members?.length
        ? declSourceFile.text.slice(decl.members.pos, decl.members.end)
        : '';
      return { ...base, type: 'enum', definition: body.trim(), members: decl.members?.length ?? 0 };
    }
    // Class: public-signature summary (methods/accessors without bodies,
    // properties without initializers) — the full engine body is noise.
    return {
      ...base,
      type: 'class',
      definition: this.renderClassSignature(decl, declSourceFile),
      members: decl.members.filter((m) => this.isPublicClassMember(m)).length
    };
  }

  /**
   * The interface body the renderers print between the braces they add
   * themselves (`interface ${name} {\n${definition}\n}`).
   *
   * The `{}` for a memberless interface is a *whole* body, so it can only stand
   * alone. Concatenated in front of an inherited block — which is what
   * `export interface FooProps extends BarProps {}` produces — it renders
   * `interface FooProps {\n{}\n  // ── inherited from BarProps ──\n  …\n}`:
   * invalid TypeScript, in a published API reference. Both call sites go
   * through here so the empty case cannot be handled correctly in one and not
   * the other.
   */
  private composeInterfaceBody(
    members: ts.NodeArray<ts.TypeElement> | undefined,
    sourceText: string,
    inherited: { text: string; count: number }
  ): string {
    const own = members?.length ? sourceText.slice(members.pos, members.end) : '';
    if (!inherited.text) return (own || ' {}').trim();
    return `${own.trimEnd()}\n${inherited.text}`.trim();
  }

  /**
   * The members an interface inherits through `extends`, rendered under the
   * ones it declares itself.
   *
   * Slicing `decl.members` alone documents an interface by what it happens to
   * add. `Column` is the case that surfaced it: every one of its three shapes
   * extends `BaseColumn` and `DerivableMixin`, so the Types section offered
   * `id` and `accessor` and stopped — `width`, `align`, `dataType`, `priority`
   * and eleven more were unreachable from the docs site, and the pages had to
   * restate the type unions in code comments. Two independent blind readers
   * named the missing property list as their top blocker on two different
   * pages (2026-08-13).
   *
   * Kept textual rather than going through `checker.getProperties()`: the
   * per-member JSDoc *is* the documentation, and the checker hands back types
   * without it. Bases are followed recursively, own-name members win (an
   * interface may narrow what it inherits), and `resolveCrossFileInterface`
   * keeps the walk inside the package being documented.
   */
  private renderInheritedMembers(
    decl: ts.InterfaceDeclaration,
    seen: Set<string> = new Set(),
    ownNames: Set<string> = new Set()
  ): { text: string; count: number } {
    if (!decl.heritageClauses) return { text: '', count: 0 };

    for (const member of decl.members) {
      const name = this.identifierOf(member);
      if (name) ownNames.add(name);
    }

    const blocks: string[] = [];
    let count = 0;

    for (const clause of decl.heritageClauses) {
      if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const heritageType of clause.types) {
        const baseName = this.heritageName(heritageType).getText();
        if (seen.has(baseName)) continue;
        seen.add(baseName);

        const baseDecl = this.resolveCrossFileInterface(this.heritageName(heritageType));
        if (!baseDecl?.members.length) continue;

        const baseFile = baseDecl.getSourceFile();
        const kept = baseDecl.members.filter((member) => {
          const name = this.identifierOf(member);
          return !name || !ownNames.has(name);
        });
        if (kept.length > 0) {
          const text = kept
            .map((member) => baseFile.text.slice(member.pos, member.end).trim())
            .join('\n  ');
          blocks.push(`\n  // ── inherited from ${baseName} ──\n  ${text}`);
          count += kept.length;
        }
        for (const member of baseDecl.members) {
          const name = this.identifierOf(member);
          if (name) ownNames.add(name);
        }

        const deeper = this.renderInheritedMembers(baseDecl, seen, ownNames);
        if (deeper.text) {
          blocks.push(deeper.text);
          count += deeper.count;
        }
      }
    }

    return { text: blocks.join('\n'), count };
  }

  private renderClassSignature(cls: ts.ClassDeclaration, sourceFile: ts.SourceFile): string {
    const lines: string[] = [];
    for (const member of cls.members) {
      if (!this.isPublicClassMember(member)) continue;

      let end: number;
      if (
        (ts.isMethodDeclaration(member) ||
          ts.isConstructorDeclaration(member) ||
          ts.isGetAccessorDeclaration(member) ||
          ts.isSetAccessorDeclaration(member)) &&
        member.body
      ) {
        end = member.body.getFullStart();
      } else if (ts.isPropertyDeclaration(member) && member.initializer) {
        end = member.type ? member.type.getEnd() : member.name.getEnd();
      } else {
        end = member.getEnd();
      }

      const signature = sourceFile.text
        .slice(member.getStart(sourceFile), end)
        .trim()
        .replace(/[;,]?\s*$/, '');
      if (signature) lines.push(`  ${signature};`);
    }
    return lines.join('\n');
  }

  private isPublicClassMember(member: ts.ClassElement): boolean {
    const name = ts.getNameOfDeclaration(member);
    if (name && ts.isPrivateIdentifier(name)) return false;
    return !(
      this.hasModifier(member, ts.SyntaxKind.PrivateKeyword) ||
      this.hasModifier(member, ts.SyntaxKind.ProtectedKeyword)
    );
  }

  /**
   * Type declarations referenced from a collected declaration — the
   * transitive edge of the imported-types pass. For classes, only the
   * public signature surface is walked (member/parameter/return types),
   * never method bodies, so internal state types stay private.
   */
  private collectReferencedDeclarations(
    decl: SupportedTypeDeclaration
  ): SupportedTypeDeclaration[] {
    const roots: ts.Node[] = [];
    if (ts.isClassDeclaration(decl)) {
      for (const member of decl.members) {
        if (!this.isPublicClassMember(member)) continue;
        if (ts.isPropertyDeclaration(member) && member.type) roots.push(member.type);
        if (
          ts.isMethodDeclaration(member) ||
          ts.isConstructorDeclaration(member) ||
          ts.isGetAccessorDeclaration(member) ||
          ts.isSetAccessorDeclaration(member)
        ) {
          for (const param of member.parameters) {
            if (param.type) roots.push(param.type);
          }
          if (member.type) roots.push(member.type);
        }
      }
    } else {
      roots.push(decl);
    }

    const found: SupportedTypeDeclaration[] = [];
    const visit = (node: ts.Node): void => {
      // Not the base an interface extends: `renderInheritedMembers` prints its members.
      const isBase = ts.isHeritageClause(node.parent);
      if (ts.isTypeReferenceNode(node) && !isBase && ts.isIdentifier(node.typeName)) {
        const resolved = this.resolveCrossFileDeclaration(node.typeName);
        if (resolved) found.push(resolved);
      }
      node.forEachChild(visit);
    };
    for (const root of roots) visit(root);
    return found;
  }

  private collectExportedTypesFromSource(
    sourceFile: ts.SourceFile,
    out: TypeDefinition[],
    packageName: string
  ): void {
    const existing = new Set(out.map((t) => t.name));
    const sourcePath = this.toRepoRelativePath(sourceFile.fileName);
    sourceFile.forEachChild((node) => {
      // type alias: export type Name = ...
      if (ts.isTypeAliasDeclaration(node) && this.hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
        const name = node.name?.getText() || '';
        if (!name || existing.has(name)) return;
        const rhs = node.type?.getText() || 'unknown';
        out.push({
          name,
          type: 'type',
          definition: rhs,
          package: packageName,
          documentation: this.extractJSDocComment(node) || '',
          ...this.extractSeeTags(node),
          ...this.exportedFlag(name),
          sourcePath
        });
        existing.add(name);
      }

      // interface: export interface Name { ... }
      if (ts.isInterfaceDeclaration(node) && this.hasModifier(node, ts.SyntaxKind.ExportKeyword)) {
        const name = node.name?.getText() || '';
        if (!name || existing.has(name)) return;
        // Same rule as for imported types — see `renderInheritedMembers`.
        const inherited = this.renderInheritedMembers(node);
        out.push({
          name,
          type: 'interface',
          definition: this.composeInterfaceBody(node.members, sourceFile.text, inherited),
          package: packageName,
          documentation: this.extractJSDocComment(node) || '',
          ...this.extractSeeTags(node),
          ...this.exportedFlag(name),
          members: (node.members?.length ?? 0) + inherited.count,
          sourcePath
        });
        existing.add(name);
      }
    });
  }

  /**
   * Repo-relative path of a declaring file for the oversize summary: from
   * the `packages/` segment when present, else relative to the package root,
   * else the basename (synthetic test fixtures).
   *
   * The `packages/` branch is the shared helper, not a local copy —
   * `APIDataGenerator` has to derive the *identical* string from a
   * component's absolute path for type ownership to resolve at all, and the
   * copy it used to keep diverged on a checkout path ending in `packages`.
   */
  private toRepoRelativePath(fileName: string): string {
    const resolved = path.resolve(fileName);
    const repoRelative = repoRelativePackagePath(resolved);
    if (repoRelative) return repoRelative;
    if (this.packageRoot && resolved.startsWith(`${this.packageRoot}${path.sep}`)) {
      return path.relative(this.packageRoot, resolved);
    }
    return path.basename(resolved);
  }

  private hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
    return ts.canHaveModifiers(node) && Boolean(node.modifiers?.some((m) => m.kind === kind));
  }

  private identifierOf(member: ts.Declaration): string | null {
    const name = ts.getNameOfDeclaration(member);
    return name && ts.isIdentifier(name) ? name.text : null;
  }

  private async findVariantsFile(
    componentFilePath: string,
    componentName: string
  ): Promise<string | null> {
    const dir = path.dirname(componentFilePath);
    const patterns = [
      `${componentName.toLowerCase()}.variants.ts`,
      `${componentName}.variants.ts`,
      'variants.ts',
      `${componentName.toLowerCase()}.variants.js`,
      `${componentName}.variants.js`
    ];
    for (const p of patterns) {
      const candidate = path.join(dir, p);
      try {
        const sf = await this.getSourceFile(candidate);
        if (sf) return candidate;
      } catch {
        // ignore
      }
    }
    return null;
  }
}
