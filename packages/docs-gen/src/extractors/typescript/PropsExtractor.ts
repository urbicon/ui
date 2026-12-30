import * as ts from 'typescript/ast';
import { type Type, TypeFlags } from 'typescript/sync';
import type { ExtractionResult, PropInfo, TypeScriptExtractionConfig } from '../../types';
import { type ArmCondition, describeArms, joinTypes, type UnionArm } from '../../utils/props-union';
import type { PatternProp } from '../svelte/props-pattern';
import { declarationsOf } from './compiler';
import { type ResolvedMember, TypeScriptBaseExtractor } from './TypeScriptBaseExtractor';

interface PropsExtractionInput {
  filePath: string;
  componentName: string;
  /**
   * The axes of the component's own tv() config: those need no JSDoc and no `@default`.
   * `'all'` for a part, which styles itself from a config of its family.
   */
  variantKeys?: readonly string[] | 'all';
  /**
   * What the component's `$props()` pattern says about each prop it names — the
   * default it falls back to and whether it is `$bindable`. Absent when there is no
   * component file to read, which leaves the `@default` tags.
   */
  pattern?: ReadonlyMap<string, PatternProp>;
}

interface PropsDeclaration {
  node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration;
  name: string;
}

/** One member of a props union: `SelectMultipleProps<T>` in `SelectProps<T>`. */
interface PropsArm {
  type: Type;
  rows: Map<string, ArmRow>;
}

interface ArmRow {
  member: ResolvedMember;
  prop: PropInfo;
}

/** Which tv() axes the component answers for itself. */
type OwnAxes = Pick<ReadonlySet<string>, 'has'>;

/** A DOM-attribute type the props take over: `Omit<HTMLAttributes<HTMLDivElement>, 'title'>`. */
interface AttributeBag {
  name: string;
  /** Those of its members that every way to the bag omits. */
  omitted: string[];
  /** The keys a `Pick` names; `null` when the clause does not pick. */
  picked: ReadonlySet<string> | null;
}

/**
 * Extracts a component's props from its resolved `*Props` type.
 *
 * Which props there are, whether each is required and what type it has is the
 * checker's answer for the whole type. The syntax contributes what a type does not
 * carry: the JSDoc of the declaration behind each member, and the spelling a type
 * was written in where that is still the type the member has.
 */
export class PropsExtractor extends TypeScriptBaseExtractor<PropsExtractionInput, PropInfo[]> {
  public config: TypeScriptExtractionConfig;

  constructor(tsConfig?: Record<string, unknown>) {
    super(tsConfig);

    const ext = (tsConfig as { extraction?: { typescript?: TypeScriptExtractionConfig } })
      ?.extraction?.typescript;
    this.config = {
      extractJSDoc: true,
      extractTypeReferences: true,
      extractDefaultValues: true,
      resolveTypeAliases: true,
      includePrivateProps: false,
      ...(ext ?? tsConfig)
    };
  }

  /**
   * Extract props from TypeScript interface
   */
  async extract(input: PropsExtractionInput): Promise<ExtractionResult<PropInfo[]>> {
    const startTime = Date.now();

    if (!this.validateInput(input)) {
      return this.handleError(new Error('Invalid input for props extraction'), input);
    }

    try {
      const sourceFile = this.bindSourceFile(input.filePath);
      const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
      if (!declaration) {
        throw new Error(
          `${input.filePath} declares no ${input.componentName}Props. Declare it there; for a ` +
            `component without props, \`export type ${input.componentName}Props = Record<string, never>\`.`
        );
      }
      const props = this.extractDeclaration(declaration.node, input);
      console.log(`📝 Extracted ${props.length} props from ${declaration.name}`);
      return this.createSuccessResult(props, [], input.filePath, Date.now() - startTime);
    } catch (error) {
      return this.handleError(error, input);
    }
  }

  /**
   * Extract the component description from the JSDoc on the *Props declaration.
   * Checks @description tag first, then falls back to leading prose text.
   */
  async extractDescription(input: {
    filePath: string;
    componentName: string;
  }): Promise<string | null> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return null;

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return null;

    const tagged = this.extractJSDocTag(declaration.node, 'description');
    if (tagged) return tagged;

    return this.extractJSDocComment(declaration.node);
  }

  /**
   * Extract the one-line `@summary` from the *Props declaration JSDoc.
   *
   * Distinct from `@description`, and deliberately so: the two serve different
   * readers. `@description` is the contract an agent reads out of `llm.txt` or
   * the component catalog — it may name edge cases, version subsets and failure
   * modes, and it usually should. `@summary` is the single sentence a human
   * sees under a component's name on the landing page and in the index, where
   * roughly 120 characters fit before it wraps past its stage.
   *
   * They were one field until 2026-07-27, which served neither: the median
   * description ran 259 characters over more than one sentence, so the landing
   * page truncated it mid-clause.
   */
  async extractSummary(input: { filePath: string; componentName: string }): Promise<string | null> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return null;

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return null;

    return this.extractJSDocTag(declaration.node, 'summary') ?? null;
  }

  /**
   * Extract all @tag values from the *Props declaration JSDoc.
   */
  async extractTags(input: { filePath: string; componentName: string }): Promise<string[]> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return [];

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return [];

    return this.extractJSDocTagAll(declaration.node, 'tag');
  }

  /**
   * Extract all `@synonym` values from the *Props declaration JSDoc: what other
   * libraries call this component. Search text for the catalog, not copy.
   *
   * Throws on a tag that names nothing or carries a list: no query matches either, and
   * the catalog would ship it without a word.
   */
  async extractSynonyms(input: { filePath: string; componentName: string }): Promise<string[]> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return [];

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return [];

    const synonyms = this.extractJSDocTagAll(declaration.node, 'synonym');
    const written = ts.getJSDocTags(declaration.node).filter((t) => t.tagName.text === 'synonym');
    if (synonyms.length < written.length) throw new Error('@synonym without a name');
    const list = synonyms.find((synonym) => synonym.includes(','));
    if (list !== undefined) throw new Error(`@synonym "${list}" is a list — one tag per name`);
    return synonyms;
  }

  /**
   * Extract all @related values from the *Props declaration JSDoc.
   */
  async extractRelated(input: { filePath: string; componentName: string }): Promise<string[]> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return [];

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return [];

    return this.extractJSDocTagAll(declaration.node, 'related');
  }

  /**
   * Extract the `@stability` tag from the *Props declaration JSDoc.
   * Accepts `experimental | beta | stable | deprecated`; unknown
   * values are dropped so a typo doesn't silently propagate into the
   * Editorial badge.
   */
  async extractStability(input: {
    filePath: string;
    componentName: string;
  }): Promise<'experimental' | 'beta' | 'stable' | 'deprecated' | null> {
    const sourceFile = await this.getSourceFile(input.filePath);
    if (!sourceFile) return null;

    const declaration = this.findPropsDeclaration(sourceFile, input.componentName);
    if (!declaration) return null;

    const raw = this.extractJSDocTag(declaration.node, 'stability');
    if (!raw) return null;

    const normalised = raw.trim().toLowerCase();
    if (
      normalised === 'experimental' ||
      normalised === 'beta' ||
      normalised === 'stable' ||
      normalised === 'deprecated'
    ) {
      return normalised;
    }
    return null;
  }

  /** What a props declaration says about its component, one sentence preferred. */
  describe(node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration): string {
    return (
      this.extractJSDocTag(node, 'summary') ??
      this.extractJSDocTag(node, 'description') ??
      this.extractJSDocComment(node) ??
      ''
    );
  }

  // ==========================================
  // DECLARATION DISCOVERY
  // ==========================================

  /** The component's `interface FooProps` or `type FooProps = …`, whatever its right side is. */
  private findPropsDeclaration(
    sourceFile: ts.SourceFile,
    componentName: string
  ): PropsDeclaration | null {
    const name = `${componentName}Props`;
    const node = this.findInterface(sourceFile, name) ?? this.findTypeAlias(sourceFile, name);
    return node ? { node, name } : null;
  }

  // ==========================================
  // PROPS EXTRACTION
  // ==========================================

  /** The rows of any props declaration of the program — a component's own or a part's. */
  extractDeclaration(
    node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration,
    input: Pick<PropsExtractionInput, 'variantKeys' | 'pattern'> = {}
  ): PropInfo[] {
    const name = node.name.text;
    const bags = this.collectAttributeBags(node);
    const picked = new Set(bags.flatMap((bag) => [...(bag.picked ?? [])]));
    const own: OwnAxes =
      input.variantKeys === 'all' ? { has: () => true } : new Set(input.variantKeys ?? []);
    let hidden = 0;

    const arms: PropsArm[] = this.armTypes(node).map((type) => {
      const rows = new Map<string, ArmRow>();
      for (const member of this.resolveMembers(type, node)) {
        if (!this.config.includePrivateProps && member.name.startsWith('_')) continue;
        if (
          member.outsidePackage &&
          !picked.has(member.name) &&
          !input.pattern?.get(member.name)?.bindable
        ) {
          hidden++;
          continue;
        }
        rows.set(member.name, { member, prop: this.propFromMember(member, name, own) });
      }
      return { type, rows };
    });

    this.assertDocumented(arms, name, own);
    const props =
      arms.length === 1 ? this.rowsOf(arms[0], input) : this.mergeArms(arms, name, input);

    const spread = bags.filter((bag) => !bag.picked);
    if (hidden > 0 && spread.length === 0) {
      throw new Error(
        `${name}: ${hidden} of its members are declared outside the package, and no heritage ` +
          'clause names the type they come from. Extend that type by its name, so that it is ' +
          'listed as one row.'
      );
    }
    if (hidden > 0) props.push(...this.attributeRows(spread));
    return this.sortProps(props);
  }

  /** The members of a props union in the order the source lists them, else the type itself. */
  private armTypes(node: ts.InterfaceDeclaration | ts.TypeAliasDeclaration): readonly Type[] {
    const written = (typeNode: ts.TypeNode): readonly Type[] => {
      if (ts.isParenthesizedTypeNode(typeNode)) return written(typeNode.type);
      if (ts.isUnionTypeNode(typeNode)) return typeNode.types.flatMap(written);
      const type = this.checker.getTypeFromTypeNode(typeNode);
      return type.isUnionType() ? type.getTypes() : [type];
    };
    if (ts.isTypeAliasDeclaration(node)) return [...new Set(written(node.type))];
    return [this.checker.getTypeAtLocation(node.name)];
  }

  private rowsOf(
    arm: PropsArm | undefined,
    { pattern }: Pick<PropsExtractionInput, 'pattern'>
  ): PropInfo[] {
    return [...(arm?.rows.values() ?? [])]
      .filter((row) => !row.member.forbidden)
      .map(({ prop }) => {
        const written = pattern?.get(prop.name);
        return {
          ...prop,
          ...(written?.bindable ? { bindable: true } : {}),
          // What a caller gets, whatever a `@default` tag beside the type says.
          ...(written?.defaultValue === undefined ? {} : { defaultValue: written.defaultValue })
        };
      });
  }

  // ==========================================
  // UNIONS
  // ==========================================

  /**
   * One row per prop over all arms of a props union.
   *
   * The type is the union of what the arms give the prop, and it is required only
   * when every arm requires it. The documentation and the default are those of the
   * arm a caller lands in without naming a discriminator; what the other arms make of
   * the prop is the row's `condition`. `foo?: never` is how an arm rules a prop out,
   * so it counts as not having it.
   */
  private mergeArms(
    arms: PropsArm[],
    propsName: string,
    { pattern }: Pick<PropsExtractionInput, 'pattern'>
  ): PropInfo[] {
    const conditions = this.armConditions(arms);
    const split = TypeScriptBaseExtractor.splitUnion;
    const merged: PropInfo[] = [];
    for (const name of new Set(arms.flatMap((arm) => [...arm.rows.keys()]))) {
      const seen = arms.map((arm, index) => {
        const row = arm.rows.get(name);
        return {
          arm,
          when: conditions[index] ?? [],
          prop: row?.member.forbidden ? null : row?.prop
        };
      });
      const present = seen.flatMap(({ when, prop }) => (prop ? [{ when, prop }] : []));
      // The arm without a condition is the one whose words describe the prop.
      const head = (present.find(({ when }) => when.length === 0) ?? present[0])?.prop;
      if (!head) continue; // ruled out by every arm

      const written = pattern?.get(name);
      // The code has one literal for all arms: the state the component starts from. Where
      // the arms' tags differ, they say what that amounts to in each. An arm without a tag
      // says nothing against the literal, and everything where there is none.
      const tags = new Set(present.map(({ prop }) => prop.defaultValue));
      const tagsDiffer =
        tags.size > (tags.has(undefined) && written?.defaultValue !== undefined ? 2 : 1);
      const defaultValue =
        (tagsDiffer ? head.defaultValue : undefined) ?? written?.defaultValue ?? head.defaultValue;

      const type = joinTypes(
        present.map(({ prop }) => prop.type),
        split
      );
      const isFlag = type.split(' | ').includes('boolean');
      const values = [...new Set(present.flatMap(({ prop }) => prop.values ?? []))].filter(
        (value) => !(isFlag && /^(true|false)$/.test(value))
      );
      const { values: _own, defaultValue: _tag, ...documentation } = head;
      const row: PropInfo = {
        ...documentation,
        description:
          head.description || present.find(({ prop }) => prop.description)?.prop.description || '',
        type,
        required: present.length === arms.length && present.every(({ prop }) => prop.required),
        ...(values.length > 0 ? { values } : {}),
        ...(defaultValue === undefined ? {} : { defaultValue }),
        ...(written?.bindable ? { bindable: true } : {})
      };

      const union = seen.map(
        ({ arm, when, prop }): UnionArm => ({
          when,
          facts: prop
            ? {
                type: prop.type,
                required: prop.required,
                ...(tagsDiffer && prop.defaultValue ? { defaultValue: prop.defaultValue } : {})
              }
            : null,
          allows: (condition) => PropsExtractor.allows(arm, condition),
          implies: (condition) => PropsExtractor.implies(arm, condition)
        })
      );
      try {
        const condition = describeArms(name, row, union, split);
        if (condition) row.condition = condition;
      } catch (error) {
        throw new Error(`${propsName}: ${error instanceof Error ? error.message : error}`);
      }
      merged.push(row);
    }
    return merged;
  }

  /**
   * What a caller has to write to land in each arm: the props it requires with a literal
   * that another arm does not take — `purpose="dot"`, `multiple={true}`. Empty for the
   * arm that asks for nothing. Where that leaves several arms without a condition, one
   * of them is told by a prop it requires and another rules out (`href` or `onclick`).
   */
  private armConditions(arms: PropsArm[]): ArmCondition[][] {
    const separates = (condition: ArmCondition): boolean =>
      arms.some((other) => !PropsExtractor.allows(other, condition));
    const required = (arm: PropsArm) =>
      [...arm.rows.values()].filter(({ member }) => !member.optional && !member.forbidden);

    const byLiteral = arms.map((arm) =>
      required(arm)
        .flatMap(({ member: { name, units } }): ArmCondition[] =>
          units[0]
            ? [{ propName: name, type: units[0].type, values: units.map((unit) => unit.value) }]
            : []
        )
        .filter(separates)
    );
    if (byLiteral.filter((when) => when.length === 0).length < 2) return byLiteral;
    return byLiteral.map((when, index) => {
      const arm = arms[index];
      if (when.length > 0 || !arm) return when;
      return required(arm)
        .map(({ member }): ArmCondition => ({ propName: member.name, type: 'string', values: [] }))
        .filter(separates);
    });
  }

  private static allows(arm: PropsArm, { propName, values }: ArmCondition): boolean {
    const member = arm.rows.get(propName)?.member;
    if (values.length === 0) return !member?.forbidden;
    if (!member || member.forbidden) return false;
    return member.units.length === 0 || member.units.some((unit) => values.includes(unit.value));
  }

  private static implies(arm: PropsArm, { propName, values }: ArmCondition): boolean {
    const member = arm.rows.get(propName)?.member;
    if (!member || member.optional || member.forbidden) return false;
    if (values.length === 0) return true;
    return member.units.length > 0 && member.units.every((unit) => values.includes(unit.value));
  }

  // ==========================================
  // ROWS
  // ==========================================

  /**
   * One member as a prop: documentation from its declaration, shape from the
   * checker.
   *
   * The written spelling stands where the member still has the written type —
   * `ComponentIntent` says more than its six literals. Where a generic was
   * instantiated or a mapped type changed it, the checker's spelling is the only true
   * one, and the written literals go with the written type.
   */
  private propFromMember(member: ResolvedMember, propsName: string, ownAxes: OwnAxes): PropInfo {
    const required = !member.optional;
    if (member.tvAxis && ownAxes.has(member.name)) {
      return {
        name: member.name,
        type: member.type,
        required,
        description: '',
        ...(member.values.length > 0 ? { values: member.values } : {}),
        source: { type: 'variant', name: propsName.replace(/Props$/, 'Variants') }
      };
    }
    // A DOM attribute is documented by the platform, not by svelte's typings.
    const documented =
      member.declaration && !member.outsidePackage
        ? this.extractPropFromMember(member.declaration, member.name)
        : null;
    const source = this.sourceOf(member, propsName);
    if (documented && member.writtenTypeHolds) return { ...documented, required, source };
    const { values: _written, ...documentation } = documented ?? { description: '' };
    return {
      ...documentation,
      name: member.name,
      type: member.type,
      required,
      ...(member.values.length > 0 ? { values: member.values } : {}),
      source
    };
  }

  /**
   * Where a member is declared. A base the package does not export is a detail of
   * the props type, so its members are the type's own; one a consumer can import by
   * name is named.
   */
  private sourceOf(member: ResolvedMember, propsName: string): PropInfo['source'] {
    if (member.outsidePackage) {
      return { type: 'inherited', name: 'HTML attribute', package: 'svelte/elements' };
    }
    const owner = member.declaration?.parent;
    const name = owner && ts.isInterfaceDeclaration(owner) ? owner.name.text : propsName;
    const isDetail =
      name === propsName ||
      (owner !== undefined &&
        // An unexported base beside the props type is a detail of it, and so is an arm
        // of the union, exported or not. `isArmOf` reads the alias of the owner's file.
        ((this.publicExportNames?.has(name) === false && this.declaresProps(owner, propsName)) ||
          this.isArmOf(owner, propsName)));
    return isDetail ? { type: 'direct', name: propsName } : { type: 'inherited', name };
  }

  private declaresProps(owner: ts.Node, propsName: string): boolean {
    const file = owner.getSourceFile();
    return Boolean(this.findInterface(file, propsName) ?? this.findTypeAlias(file, propsName));
  }

  private isArmOf(owner: ts.Node, propsName: string): boolean {
    const alias = this.findTypeAlias(owner.getSourceFile(), propsName);
    if (!alias || !ts.isInterfaceDeclaration(owner)) return false;
    let found = false;
    const visit = (node: ts.Node): void => {
      if (ts.isTypeReferenceNode(node) && node.typeName.getText() === owner.name.text) found = true;
      else if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node))
        node.types.forEach(visit);
      else if (ts.isParenthesizedTypeNode(node)) visit(node.type);
    };
    visit(alias.type);
    return found;
  }

  /**
   * Refuse a tv() axis nothing documents. An axis of another component's config
   * reaches a wrapper's props through `Omit` / `Pick` with no JSDoc and no `@default`,
   * and the base's `defaultVariants` is the wrapper's default only where the wrapper
   * forwards `undefined`: CopyButton picks Button's `variant` and defaults it to
   * `ghost`, Button to `filled`. The interface's own declaration is the one place that
   * knows, so it is required. An axis of the component's own config is described there.
   */
  private assertDocumented(arms: PropsArm[], interfaceName: string, ownAxes: OwnAxes): void {
    const bare = new Set<string>();
    for (const arm of arms) {
      for (const { member } of arm.rows.values()) {
        if (member.tvAxis && !member.outsidePackage && !ownAxes.has(member.name)) {
          bare.add(member.name);
        }
      }
    }
    if (bare.size === 0) return;
    throw new Error(
      `${interfaceName}: no declaration documents ${[...bare].map((n) => `'${n}'`).join(', ')}, ` +
        `an axis of another component's tv() config. ` +
        `Redeclare each on ${interfaceName} with its JSDoc and @default.`
    );
  }

  // ==========================================
  // DOM ATTRIBUTES
  // ==========================================

  /**
   * The DOM-attribute types a props declaration takes over, through its bases, its
   * arms and any `Omit` / `Pick` around them. The checker knows the members and not
   * the name they came under, and the name is what stands for hundreds of them.
   */
  private collectAttributeBags(root: ts.Node): AttributeBag[] {
    const bags = new Map<string, AttributeBag>();
    const seen = new Set<ts.Node>();
    const visit = (node: ts.Node, omitted: string[], picked: ReadonlySet<string> | null): void => {
      if (ts.isInterfaceDeclaration(node)) {
        if (seen.has(node)) return;
        seen.add(node);
        for (const clause of node.heritageClauses ?? []) {
          for (const type of clause.types) visit(type, omitted, picked);
        }
        return;
      }
      if (ts.isTypeAliasDeclaration(node)) {
        visit(node.type, omitted, picked);
        return;
      }
      if (ts.isParenthesizedTypeNode(node)) {
        visit(node.type, omitted, picked);
        return;
      }
      if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) {
        for (const type of node.types) visit(type, omitted, picked);
        return;
      }
      if (!ts.isTypeReferenceNode(node) && !ts.isExpressionWithTypeArguments(node)) return;

      const target = ts.isTypeReferenceNode(node) ? node.typeName : node.expression;
      const name = target.getText();
      if (this.checker.getTypeAtLocation(node).flags & TypeFlags.Any) {
        throw new Error(
          `${name} in ${node.getSourceFile().fileName} does not resolve to a type, so the props ` +
            'it brings would be missing from the entry. Check its import, and that the package ' +
            'it comes from is built.'
        );
      }
      const [base, keys] = node.typeArguments ?? [];
      if (base && TypeScriptBaseExtractor.isUtilityTypeName(name)) {
        if (name === 'Omit' && keys) {
          visit(base, [...omitted, ...this.resolveTypeNodeLiterals(keys)], picked);
          return;
        }
        if (name === 'Pick' && keys) {
          visit(base, omitted, new Set(this.resolveTypeNodeLiterals(keys)));
          return;
        }
        visit(base, omitted, picked);
        return;
      }
      const declaration = this.resolveCrossFileDeclaration(target);
      if (!declaration) return;
      if (this.isInPackageSources(declaration.getSourceFile())) {
        visit(declaration, omitted, picked);
        return;
      }
      // Its members have to be the platform's: `VariantProps<typeof xVariants>` is a
      // foreign name over axes this package declares.
      const members = this.checker.getTypeAtLocation(node).getProperties();
      const isForeign = members.some((m) => {
        const declarations = declarationsOf(m);
        return (
          declarations.length > 0 &&
          declarations.every((d) => !this.isInPackageSources(d.getSourceFile()))
        );
      });
      if (!isForeign) return;
      const key = node.getText().replace(/\s+/g, ' ');
      const known = bags.get(key);
      if (known && picked !== null) return;
      const names = new Set(members.map((member) => member.name));
      const dropped = [...new Set(omitted)].filter(
        (drop) =>
          names.has(drop) && (!known || known.picked !== null || known.omitted.includes(drop))
      );
      bags.set(key, { name: key, omitted: dropped, picked });
    };
    visit(root, [], null);
    return [...bags.values()];
  }

  private attributeRows(bags: AttributeBag[]): PropInfo[] {
    return bags.map((bag) => ({
      name: `...${bag.name}`,
      type: 'HTMLAttributes',
      required: false,
      description:
        bag.omitted.length > 0
          ? `All of them except ${bag.omitted.map((name) => `\`${name}\``).join(', ')}.`
          : '',
      source: { type: 'inherited', name: bag.name, package: 'svelte/elements' }
    }));
  }

  private extractPropFromMember(
    member: ts.PropertySignatureDeclaration | ts.MethodSignatureDeclaration,
    propName: string
  ): PropInfo {
    // A method's `type` node is what it returns, not the member's type; that row
    // takes its type and values from the checker (`propFromMember`).
    const typeNode = ts.isPropertySignatureDeclaration(member) ? member.type : undefined;
    const propType = this.getTypeString(typeNode);
    const isRequired = this.isPropertyRequired(member);

    // Extract JSDoc information
    let description = '';
    let summary: string | undefined;
    let defaultValue: string | undefined;
    let examples: PropInfo['examples'] = [];
    let deprecated: PropInfo['deprecated'];
    let seeAlso: PropInfo['seeAlso'];
    let seeAlsoRefs: PropInfo['seeAlsoRefs'];
    let experimental = false;
    let since: string | undefined;

    if (this.config.extractJSDoc) {
      const jsDocComment = this.extractJSDocComment(member);
      if (jsDocComment) {
        description = jsDocComment;
      }

      // Extract JSDoc tags
      defaultValue = this.extractJSDocTag(member, 'default');
      since = this.extractJSDocTag(member, 'since');

      // The prop-level twin of the component's `@summary`, for the same reason
      // and with the same split of readers: `description` is the contract an
      // agent reads (`llm.txt`, the component catalog) and may run to a paragraph;
      // `@summary` is the line a person reads beside a knob in a playground.
      // Measured on `CurrencyInput.locale`, whose description explains SSR
      // hydration, `Intl.NumberFormat` internals and why `currency` is not
      // auto-detected — nine lines of contract next to a three-way switch.
      // Optional by design: most props say all they need in one sentence, and
      // a mandatory second field would mean 700 copies of the first.
      summary = this.extractJSDocTag(member, 'summary');

      // Split `@see` into the two jobs it actually serves: a navigable link
      // target (`seeAlso`, rendered as a link) and a prose reference
      // (`seeAlsoRefs`, rendered as literal text). Before this split every
      // `@see` landed in `seeAlso`, where a bare type name silently fell
      // through ApiReference's link branches and was never shown. The rule
      // itself lives on the base extractor — type declarations need it too.
      ({ seeAlso, seeAlsoRefs } = this.extractSeeTags(member));

      const deprecatedInfo = this.extractJSDocTag(member, 'deprecated');
      if (deprecatedInfo) {
        deprecated = {
          message: deprecatedInfo,
          since: since || ''
        };
      }

      const experimentalInfo = this.extractJSDocTag(member, 'experimental');
      if (experimentalInfo) {
        experimental = true;
      }

      // Extract examples from JSDoc
      examples = this.extractJSDocExamples(member);
    }

    // The checker first: it sees every literal a type stands for, including the
    // ones a written union names through an alias (`'auto' | ComponentSize`),
    // which reading the node would miss. It answers all-or-nothing, so a union
    // with a non-literal member (`number | 'auto'`) falls back to the literals
    // written at the declaration — as does single-file mode, with no checker.
    const resolved = this.resolveTypeNodeLiterals(typeNode);
    const values =
      resolved.length > 0 ? resolved : typeNode ? this.extractUnionValues(typeNode) : [];

    const prop: PropInfo = {
      name: propName,
      type: propType,
      required: isRequired,
      description,
      source: { type: 'direct' } // Will be updated by caller
    };

    // Add optional fields
    if (summary) prop.summary = summary;
    if (defaultValue) prop.defaultValue = defaultValue;
    if (values && values.length > 0) prop.values = values;
    if (examples && examples.length > 0) prop.examples = examples;
    if (deprecated) prop.deprecated = deprecated;
    if (experimental) prop.experimental = experimental;
    if (since) prop.since = since;
    if (seeAlso) prop.seeAlso = seeAlso;
    if (seeAlsoRefs) prop.seeAlsoRefs = seeAlsoRefs;

    return prop;
  }

  // ==========================================
  // UTILITY METHODS
  // ==========================================

  private extractJSDocExamples(
    member: ts.PropertySignatureDeclaration | ts.MethodSignatureDeclaration
  ): PropInfo['examples'] {
    const examples: NonNullable<PropInfo['examples']> = [];

    // Extract @example tags
    const jsDocTags = ts.getJSDocTags(member);
    let exampleCount = 1;

    for (const tag of jsDocTags) {
      if (tag.tagName.text === 'example' && tag.comment) {
        const exampleText = this.getCommentText(tag.comment);
        examples.push({
          title: `Example ${exampleCount}`,
          code: exampleText,
          description: `Usage example for ${this.getPropertyName(member)}`
        });
        exampleCount++;
      }
    }

    return examples;
  }

  private sortProps(props: PropInfo[]): PropInfo[] {
    return props.sort((a, b) => {
      // Within same category, sort required props first
      if (a.required && !b.required) return -1;
      if (!a.required && b.required) return 1;

      // Finally, sort alphabetically
      return a.name.localeCompare(b.name);
    });
  }

  // ✅ Removed duplicate getCommentText method - now inherited from TypeScriptBaseExtractor

  /**
   * Clear any caches
   */
  clearCache(): void {
    // No persistent cache in this implementation
  }
}
