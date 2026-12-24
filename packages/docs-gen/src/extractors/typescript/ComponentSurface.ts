import * as path from 'node:path';
import * as ts from 'typescript';
import type { SubcomponentInfo } from '../../types';
import { firstSentence } from '../../utils/first-sentence';
import { type PropsPattern, readPropsPattern } from '../svelte/props-pattern';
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
 * be reachable.
 */
export class ComponentSurface {
  private readonly exports = new Map<string, ComponentExport>();
  private readonly patterns = new Map<string, PropsPattern | null>();
  private readonly parts = new Map<string, ComponentExport[]>();
  private readonly symbols: ReadonlyMap<string, ts.Symbol>;
  private readonly checker: ts.TypeChecker;

  constructor(
    configPath: string,
    private readonly documented: readonly DocumentedComponent[]
  ) {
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
    const source = ts.sys.readFile(file);
    if (source === undefined) throw new Error(`Could not read ${file}`);
    const pattern = readPropsPattern(source, file);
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
      if (claimed.has(entry.name) || !this.propsDeclaration(entry.name)) continue;
      const parent = this.parentOf(entry);
      if (!parent) continue;
      const siblings = this.parts.get(parent.name);
      if (siblings) siblings.push(entry);
      else this.parts.set(parent.name, [entry]);
    }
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

  private propsDeclaration(name: string): ts.InterfaceDeclaration | ts.TypeAliasDeclaration | null {
    const symbol = this.symbols.get(`${name}Props`);
    if (!symbol) return null;
    const target =
      symbol.flags & ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
    return (
      target.declarations?.find(
        (d): d is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
          ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d)
      ) ?? null
    );
  }

  /** The `export { default as X } from './X.svelte'` behind a public name, if it is one. */
  private componentExport(symbol: ts.Symbol): ComponentExport | null {
    let current: ts.Symbol | undefined = symbol;
    while (current) {
      for (const declaration of current.declarations ?? []) {
        if (!ts.isExportSpecifier(declaration)) continue;
        const module = declaration.parent.parent.moduleSpecifier;
        if (!module || !ts.isStringLiteral(module) || !module.text.endsWith('.svelte')) continue;
        if ((declaration.propertyName ?? declaration.name).text !== 'default') continue;
        const file = path.resolve(path.dirname(declaration.getSourceFile().fileName), module.text);
        return ts.sys.fileExists(file) ? { name: symbol.name, file } : null;
      }
      current =
        current.flags & ts.SymbolFlags.Alias
          ? this.checker.getImmediateAliasedSymbol(current)
          : undefined;
    }
    return null;
  }
}
