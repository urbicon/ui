import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript/ast';
import { type Checker, IndexKind, SymbolFlags, type Symbol as TypeSymbol } from 'typescript/sync';
import type { SubcomponentInfo } from '../../types';
import { firstSentence } from '../../utils/first-sentence';
import { type PropsPattern, readPropsPattern } from '../svelte/props-pattern';
import { declarationsOf } from './compiler';
import { getProgramBundle } from './ProgramCache';
import type { PropsExtractor } from './PropsExtractor';

/** A component a consumer can import by name, and the file behind it. */
interface ComponentExport {
  name: string;
  file: string;
}

/** A component that gets an entry of its own: its name and its `index.ts`. */
export interface DocumentedComponent {
  name: string;
  filePath: string;
}

/**
 * The components a package exports, and which entry documents each of them.
 *
 * Read from the package's entry points through the checker, so an import line names
 * what a consumer can import. A component is a *part* of a documented one when its
 * `<Name>Props` type is exported beside it: that is what makes it something a
 * consumer writes (`TabItem`) and not a piece of the parent's markup that happens to
 * be reachable. A part whose props type is shared but not exported under that name
 * would be missing from its entry, so it ends the run.
 */
export class ComponentSurface {
  private readonly exports = new Map<string, ComponentExport>();
  private readonly patterns = new Map<string, PropsPattern | null>();
  private readonly parts = new Map<string, ComponentExport[]>();
  /** Exported beside a documented component, with props that no type of the package names. */
  readonly undocumented: string[] = [];
  private readonly symbols: ReadonlyMap<string, TypeSymbol>;
  private readonly checker: Checker;
  private readonly documented: readonly DocumentedComponent[];

  constructor(configPath: string, documented: readonly DocumentedComponent[]) {
    this.documented = documented;
    const bundle = getProgramBundle(configPath);
    this.checker = bundle.checker;
    this.symbols = bundle.publicExports ?? new Map();
    for (const symbol of this.symbols.values()) {
      const component = this.componentExport(symbol);
      if (component) this.exports.set(component.name, component);
    }
    if (this.exports.size > 0) this.assignParts();
  }

  /**
   * The export a documented component is imported by. Usually its own name; `Toast` is
   * documented under the noun and rendered by `Toaster`, the component that takes
   * `ToastProps`. Null when the package's surface is unknown (no typed entry points).
   */
  exportOf(component: DocumentedComponent): ComponentExport | null {
    if (this.exports.size === 0) return null;
    const own = this.exports.get(component.name);
    if (own) return own;
    const dir = path.dirname(path.resolve(component.filePath));
    const byProps = [...this.exports.values()].filter(
      (entry) =>
        path.dirname(entry.file) === dir &&
        this.patternOf(entry.file)?.typeName === `${component.name}Props`
    );
    const [only] = byProps;
    if (only && byProps.length === 1) return only;
    throw new Error(
      `${component.name}: the package exports no component of that name, and ` +
        `${byProps.length === 0 ? 'none' : 'more than one'} beside ${component.filePath} takes ` +
        `${component.name}Props. Nothing a consumer could import would match its entry.`
    );
  }

  /** The component's `$props()` pattern, read from the file behind its export. */
  patternOf(file: string): PropsPattern | null {
    const cached = this.patterns.get(file);
    if (cached !== undefined) return cached;
    const pattern = readPropsPattern(readFileSync(file, 'utf-8'), file);
    this.patterns.set(file, pattern);
    return pattern;
  }

  /** The parts documented in a component's entry, each with its props. */
  partsOf(component: DocumentedComponent, extractor: PropsExtractor): SubcomponentInfo[] {
    return (this.parts.get(component.name) ?? []).map((part) => {
      const declaration = this.propsDeclaration(part.name);
      if (!declaration) throw new Error(`${part.name}Props is exported but declares no props type`);
      const props = this.patternOf(part.file)?.props;
      const text = extractor.describe(declaration);
      return {
        name: part.name,
        description: firstSentence(text),
        props: extractor.extractDeclaration(declaration, {
          variantKeys: 'all',
          ...(props ? { pattern: props } : {})
        })
      };
    });
  }

  private assignParts(): void {
    const claimed = new Set(this.documented.map((c) => this.exportOf(c)?.name));
    for (const entry of this.exports.values()) {
      if (claimed.has(entry.name)) continue;
      const parent = this.parentOf(entry);
      if (!parent) continue;
      if (!this.propsDeclaration(entry.name)) {
        this.assertPrivate(entry);
        this.undocumented.push(entry.name);
        continue;
      }
      const siblings = this.parts.get(parent.name);
      if (siblings) siblings.push(entry);
      else this.parts.set(parent.name, [entry]);
    }
  }

  /** Refuse a part whose props have a type that others can name, under a name we do not find. */
  private assertPrivate({ name, file }: ComponentExport): void {
    const pattern = this.patternOf(file);
    const type = pattern?.typeName;
    if (!type || pattern.isPrivateType) return;
    if (type !== `${name}Props` && !this.symbols.has(type)) return;
    throw new Error(
      `${name} takes ${type}, and the package exports no ${name}Props. Export it, so that the ` +
        `props of ${name} are listed. (${file})`
    );
  }

  /**
   * The documented component a part belongs to: beside it, the one whose name its own
   * name starts with, else the one its directory is named after. A package that
   * documents a single component (`Table`) owns every part in it, wherever it lives.
   * Null where no documented component is near: `Icon` is a component of its own, and
   * the icon index documents it.
   */
  private parentOf(part: ComponentExport): DocumentedComponent | null {
    const dir = path.dirname(part.file);
    const beside = this.documented.filter((c) => path.dirname(path.resolve(c.filePath)) === dir);
    return (
      beside
        .filter((c) => part.name.startsWith(c.name))
        .sort((a, b) => b.name.length - a.name.length)[0] ??
      beside.find((c) => c.name === path.basename(dir)) ??
      (this.documented.length === 1 ? this.documented[0] : undefined) ??
      null
    );
  }

  /** The exported `<name>Props` type, null where the package has none. */
  propsDeclaration(name: string): ts.InterfaceDeclaration | ts.TypeAliasDeclaration | null {
    const symbol = this.symbols.get(`${name}Props`);
    if (!symbol) return null;
    const target =
      symbol.flags & SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
    return (
      declarationsOf(target).find(
        (d): d is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
          ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d)
      ) ?? null
    );
  }

  /**
   * The keys `slotClasses` takes, as the props type has them. `configured` are the slots
   * of the component's own tv() config: they give the order, and all of them where the
   * type takes any string. A component may pass on slots of another, or keep some of its own.
   */
  slotNamesOf(name: string, configured: readonly string[]): string[] {
    const declaration = this.propsDeclaration(name);
    if (!declaration) return [...configured];
    const props = this.checker.getTypeAtLocation(declaration.name);
    const slotClasses = this.checker.getPropertyOfType(props, 'slotClasses');
    if (!slotClasses) return [];
    const type = this.checker.getNonNullableType(this.checker.getTypeOfSymbol(slotClasses));
    if (this.checker.getIndexInfoOfType(type, IndexKind.String)) return [...configured];
    const names = new Set(this.checker.getPropertiesOfType(type).map((slot) => slot.name));
    const known = configured.filter((slot) => names.has(slot));
    return [...new Set([...known, ...names])];
  }

  /** The `export { default as X } from './X.svelte'` behind a public name, if it is one. */
  private componentExport(symbol: TypeSymbol): ComponentExport | null {
    let current: TypeSymbol | undefined = symbol;
    while (current) {
      for (const declaration of declarationsOf(current)) {
        if (!ts.isExportSpecifier(declaration)) continue;
        const statement = declaration.parent.parent;
        const module = ts.isExportDeclaration(statement) ? statement.moduleSpecifier : undefined;
        if (!module || !ts.isStringLiteral(module) || !module.text.endsWith('.svelte')) continue;
        if ((declaration.propertyName ?? declaration.name).text !== 'default') continue;
        const file = path.resolve(path.dirname(declaration.getSourceFile().fileName), module.text);
        return existsSync(file) ? { name: symbol.name, file } : null;
      }
      current =
        current.flags & SymbolFlags.Alias
          ? this.checker.getImmediateAliasedSymbol(current)
          : undefined;
    }
    return null;
  }
}
