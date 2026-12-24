import type { UnitValue } from '../extractors/typescript/TypeScriptBaseExtractor';

/** What a caller writes to be in an arm: `multiple` is `true`. Without values: the prop is set. */
export interface ArmCondition {
  propName: string;
  /** The type of the values: `purpose="dot"` against `multiple={true}`. */
  type: UnitValue['type'];
  values: string[];
}

/** What an arm makes of a prop. */
export interface ArmFacts {
  type: string;
  required: boolean;
  defaultValue?: string;
}

/** One arm of a props union, as seen from one of its props. */
export interface UnionArm {
  /** All of them hold in this arm. Empty for the arm a caller is in without asking for one. */
  when: ArmCondition[];
  /** Null where the arm rules the prop out. */
  facts: ArmFacts | null;
  /** Whether a caller who meets the condition can still be in this arm. */
  allows: (condition: ArmCondition) => boolean;
  /** Whether a caller in this arm meets the condition in any case. */
  implies: (condition: ArmCondition) => boolean;
}

/** The members of a union type, each once and in order; a function type in its parentheses. */
function membersOf(types: readonly string[], split: (type: string) => string[]): Set<string> {
  return new Set(
    types.flatMap((type) => {
      if (/^\(.*\)\s*=>/s.test(type)) return [`(${type})`];
      return split(type).flatMap((m) => (m === 'boolean' ? ['true', 'false'] : [m]));
    })
  );
}

/** Several types as one union. */
export function joinTypes(types: readonly string[], split: (type: string) => string[]): string {
  const distinct = [...new Set(types)];
  if (distinct.length === 1) return distinct[0] ?? '';
  const members = membersOf(distinct, split);
  if (!members.has('true') || !members.has('false')) return [...members].join(' | ');
  return ['boolean', ...[...members].filter((m) => m !== 'true' && m !== 'false')].join(' | ');
}

/** A condition as a caller writes it: `multiple`, `multiple={false}`, `purpose="dot"`. */
function writeCondition({ propName, type, values }: ArmCondition): string {
  if (values.length === 0) return `\`${propName}\``;
  if (type === 'string') return `\`${propName}=${values.map((v) => `"${v}"`).join(' | ')}\``;
  if (type === 'boolean' && values.length === 1 && values[0] === 'true') return `\`${propName}\``;
  return `\`${propName}={${values.join(' | ')}}\``;
}

/** The conditions of one arm hold together, those of several arms are alternatives. */
function writeArms(arms: ReadonlyArray<readonly ArmCondition[]>): string {
  const texts = arms.map((when) => when.map(writeCondition).join(' and '));
  return texts.join(arms.some((when) => when.length > 1) ? ', or ' : ' or ');
}

/**
 * What a row leaves out about a prop the arms of a union treat differently, as
 * Markdown: "Only with `multiple`. Required there." Empty when the row says it all.
 *
 * `cell` is the row: the arms' types joined, required where every arm requires it, and
 * the default of the arm a caller is in without asking for one. Each sentence speaks
 * for every arm that its condition leaves open, so it holds for all of them.
 *
 * Throws where no sentence would: two arms that nothing tells apart disagree, or a
 * requirement would go unmentioned.
 */
export function describeArms(
  name: string,
  cell: ArmFacts,
  arms: readonly UnionArm[],
  split: (type: string) => string[]
): string {
  const unclear = (why: string): Error =>
    new Error(
      `the arms of the union disagree about \`${name}\`, and ${why}. Let one arm require a ` +
        'literal the others do not take, or a prop they rule out with `?: never`.'
    );

  // An arm that the prop itself selects needs no condition: writing the value is it, and
  // so is setting the prop at all where the arm without it asks for nothing.
  const free = arms.some((arm) => !arm.facts && arm.when.length === 0);
  const seen = arms.map((arm) => ({
    ...arm,
    when: arm.when.filter((condition) => condition.propName !== name),
    selected: arm.when.some(
      ({ propName, values }) => propName === name && (values.length > 0 || free)
    )
  }));
  const groups = new Map<string, { when: ArmCondition[]; arms: typeof seen }>();
  for (const arm of seen) {
    if (arm.selected && arm.when.length === 0) continue;
    const key = arm.when.map(writeCondition).join(' and ');
    const group = groups.get(key);
    if (group) group.arms.push(arm);
    else groups.set(key, { when: arm.when, arms: [arm] });
  }

  const same = (a: string, b: string): boolean => {
    const [left, right] = [membersOf([a], split), membersOf([b], split)];
    return left.size === right.size && [...left].every((member) => right.has(member));
  };
  const agree = (a: ArmFacts | null, b: ArmFacts | null): boolean =>
    a && b ? a.required === b.required && same(a.type, b.type) : a === b;
  // Under one condition, the arms that the prop selects are its values. The others have to
  // agree, and speak for the group.
  const asked = (group: { arms: typeof seen }) => group.arms.filter((arm) => !arm.selected);
  for (const group of groups.values()) {
    const [first, ...others] = asked(group);
    if (first && others.some((arm) => !agree(arm.facts, first.facts))) {
      throw unclear('nothing tells them apart');
    }
  }

  const factsUnder = (open: readonly UnionArm[]): ArmFacts => {
    const having = open.flatMap((arm) => arm.facts ?? []);
    return {
      type: joinTypes(
        having.map((facts) => facts.type),
        split
      ),
      required: having.length === open.length && having.every((facts) => facts.required)
    };
  };
  const openUnder = (when: ArmCondition[]): UnionArm[] =>
    arms.filter((arm) => when.every((condition) => arm.allows(condition)));

  const takes = (group: { arms: UnionArm[] }) => group.arms.some((arm) => arm.facts);
  const having = [...groups.values()].filter(takes);
  const lacking = [...groups.values()].filter((group) => !takes(group));
  const named = [...groups.values()].filter((group) => group.when.length > 0);
  const selects = seen.some((arm) => arm.selected && arm.when.length === 0);

  const sentences: string[] = [];
  let only = false;
  if (lacking.length > 0) {
    const isNamed = (group: { when: ArmCondition[] }): boolean => group.when.length > 0;
    if (!selects && having.every(isNamed)) {
      only = true;
      sentences.push(`Only with ${writeArms(having.map((group) => group.when))}.`);
    } else {
      const told = lacking.filter(
        (group) => isNamed(group) && openUnder(group.when).every((arm) => !arm.facts)
      );
      if (told.length < lacking.length && having.length > 0) {
        throw unclear('no condition says when it is there');
      }
      if (told.length > 0)
        sentences.push(`Not with ${writeArms(told.map((group) => group.when))}.`);
    }
  }

  const statements = new Map<string, ArmCondition[][]>();
  let remaining: string | undefined;
  for (const group of having) {
    const isRest = group.when.length === 0;
    const facts = factsUnder(
      isRest
        ? arms.filter((arm) => !named.some(({ when }) => when.every((c) => arm.implies(c))))
        : openUnder(group.when)
    );
    if (asked(group)[0]?.facts?.required && !facts.required) {
      throw unclear('no condition says when it is required');
    }
    const defaultValue = group.arms.find((arm) => arm.facts?.defaultValue)?.facts?.defaultValue;
    const parts = [
      ...(same(facts.type, cell.type) ? [] : [`\`${facts.type}\``]),
      ...(facts.required && !cell.required ? ['required'] : []),
      ...(!isRest && defaultValue && defaultValue !== cell.defaultValue
        ? [`default \`${defaultValue}\``]
        : [])
    ].join(', ');
    if (isRest) remaining = parts;
    else statements.set(parts, [...(statements.get(parts) ?? []), group.when]);
  }

  if (only && statements.size === 1 && statements.has('required')) {
    return [...sentences, 'Required there.'].join(' ');
  }
  for (const [parts, whens] of statements) {
    if (parts === 'required') sentences.push(`Required with ${writeArms(whens)}.`);
    else if (parts) sentences.push(`With ${writeArms(whens)}: ${parts}.`);
  }
  // "Otherwise" is every arm the sentences leave out, so none of them may be unnamed.
  if (remaining === 'required' && sentences.length > 0 && !statements.has('')) {
    sentences.push('Required otherwise.');
  } else if (remaining) {
    const without = writeArms(named.map((group) => group.when));
    sentences.push(
      remaining === 'required'
        ? `Required without ${without}.`
        : `Without ${without}: ${remaining}.`
    );
  }
  return sentences.join(' ');
}
