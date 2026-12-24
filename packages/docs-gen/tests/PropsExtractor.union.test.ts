import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PropsExtractor } from '../src/extractors/typescript/PropsExtractor';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');

let extractor: PropsExtractor;

beforeAll(() => {
  extractor = new PropsExtractor();
});

async function extract(fixture: string, componentName: string) {
  const result = await extractor.extract({
    filePath: path.join(FIXTURES, fixture),
    componentName
  });
  expect(result.success).toBe(true);
  return result.data ?? [];
}

describe('PropsExtractor — discriminated union', () => {
  it('extracts props from a basic 2-arm union and merges them onto the outer alias', async () => {
    const props = await extract('basic-union.ts', 'Basic');
    const byName = Object.fromEntries(props.map((p) => [p.name, p]));

    // All five domain props plus inherited shared fields should be present.
    for (const name of ['variant', 'counter', 'removable', 'intent', 'border']) {
      expect(byName[name], `missing prop ${name}`).toBeDefined();
    }

    // Source re-attribution: every direct prop should point at the outer alias,
    // not at the sub-interfaces (BadgeDotProps / BadgeStandardProps).
    for (const name of ['variant', 'counter', 'removable']) {
      expect(byName[name].source).toEqual({ type: 'direct', name: 'BasicProps' });
    }
  });

  it('detects the discriminator and rebuilds its type as the union of all literals', async () => {
    const props = await extract('basic-union.ts', 'Basic');
    const variant = props.find((p) => p.name === 'variant');
    expect(variant).toBeDefined();
    expect(variant!.values).toEqual(expect.arrayContaining(['dot', 'filled', 'outlined', 'soft']));
    expect(variant!.type).toBe("'dot' | 'filled' | 'outlined' | 'soft'");
    // Every arm has the discriminator, and its own value is what selects one.
    expect(variant!.condition).toBeUndefined();
  });

  it('marks discriminator as optional when any arm declares it optional', async () => {
    // BasicStandardProps.variant is optional → public-API view is optional.
    const props = await extract('basic-union.ts', 'Basic');
    const variant = props.find((p) => p.name === 'variant');
    expect(variant!.required).toBe(false);
  });

  it('prefers the discriminator occurrence that carries a @default JSDoc value', async () => {
    // BasicDotProps.variant: 'dot' (required, no default)
    // BasicStandardProps.variant?: ... (@default 'filled')
    // The merged entry should pick the standard arm's defaultValue.
    const props = await extract('basic-union.ts', 'Basic');
    const variant = props.find((p) => p.name === 'variant');
    expect(variant!.defaultValue).toBe("'filled'");
  });

  it('says of a prop that exists only in some arms when it does', async () => {
    const props = await extract('basic-union.ts', 'Basic');
    const counter = props.find((p) => p.name === 'counter');
    expect(counter).toBeDefined();
    // The arm without it is the one with a value of its own: 'dot' is what to avoid.
    expect(counter!.condition).toBe('Not with `variant="dot"`.');
  });

  it('treats ?: never as absent in that arm (real-typed wins for type/description)', async () => {
    // BasicDotProps.counter?: never; BasicStandardProps.counter?: boolean.
    // Expected: counter is reported as type 'boolean', not 'never'.
    const props = await extract('basic-union.ts', 'Basic');
    const counter = props.find((p) => p.name === 'counter');
    expect(counter!.type).toBe('boolean');
    expect(counter!.description).toBe('Numeric counter shape.');
  });

  it('accepts multi-literal discriminators with non-overlapping value-sets', async () => {
    const props = await extract('multi-literal-discriminator.ts', 'MultiLiteral');
    const variant = props.find((p) => p.name === 'variant');
    expect(variant).toBeDefined();
    expect(variant!.values).toEqual(expect.arrayContaining(['dot', 'filled', 'outlined', 'soft']));
  });

  it('stops where nothing tells the arms apart and they disagree about a prop', async () => {
    // Both arms declare `mode?: 'edit' | 'view'`, and each has a prop the other lacks.
    const either = await extractor.extract({
      filePath: path.join(FIXTURES, 'no-discriminator.ts'),
      componentName: 'NoDiscriminator'
    });
    expect(either.success).toBe(false);
    expect(either.errors[0]?.message).toMatch(/NoDiscriminatorProps: .*`alpha`/);
  });

  it('rules fullWidth out in the Tab-style horizontal/vertical pattern', async () => {
    const props = await extract('horizontal-vertical.ts', 'HV');
    const fullWidth = props.find((p) => p.name === 'fullWidth');
    expect(fullWidth).toBeDefined();
    expect(fullWidth!.condition).toBe('Not with `orientation="vertical"`.');
    expect(fullWidth!.type).toBe('boolean');
  });
});

describe('PropsExtractor — a component without a props type', () => {
  it('fails and names the type and the file', async () => {
    const result = await extractor.extract({
      filePath: path.join(FIXTURES, 'basic-union.ts'),
      componentName: 'Missing'
    });
    expect(result.success).toBe(false);
    expect(result.errors[0]?.message).toMatch(/basic-union\.ts declares no MissingProps/);
  });
});

describe('PropsExtractor — the sentence about the arms', () => {
  const conditions = async (name: string) =>
    Object.fromEntries((await extract('union-shapes.ts', name)).map((p) => [p.name, p.condition]));

  it('joins what one arm asks for with "and"', async () => {
    expect((await conditions('Span')).end).toBe(
      'Only with `mode="range"` and `unit="day"`. Required there.'
    );
  });

  it('keeps a requirement that only the remaining arms have', async () => {
    const { date, label } = await conditions('Span');
    expect(date).toBe('Not with `mode="range"` and `unit="day"`. Required otherwise.');
    expect(label).toBe('Required without `mode="range"` and `unit="day"`.');
  });

  it('tells two discriminators which value of the other they need', async () => {
    const { mode, unit } = await conditions('Span');
    expect(mode).toBe(
      'With `unit="day"`: `\'range\'`, required. Without `unit="day"`: `\'single\'`.'
    );
    expect(unit).toBe(
      'With `mode="range"`: `\'day\'`, required. Without `mode="range"`: `\'hour\'`.'
    );
  });

  it('names the prop that is set where no literal selects an arm', async () => {
    expect(await conditions('Action')).toEqual({
      href: 'Not with `onpress`. Required otherwise.',
      onpress: 'Not with `href`. Required otherwise.',
      target: 'Only with `href`.'
    });
  });

  it('gives the narrower type and the other default of an arm', async () => {
    expect((await conditions('Mark')).mark).toBe(
      "With `several`: default `'box'`. Without `several`: `'check' | 'none'`."
    );
    const mark = (await extract('union-shapes.ts', 'Mark')).find((p) => p.name === 'mark');
    expect(mark?.defaultValue).toBe("'check'");
    expect((await conditions('Mark')).several).toBeUndefined();
  });

  it('takes the default from the code, and from the tags where those of the arms differ', async () => {
    const written = new Map([
      ['mark', { bindable: true, defaultValue: 'null' }],
      ['size', { bindable: false, defaultValue: '3' }],
      ['shade', { bindable: false, defaultValue: "'dark'" }]
    ]);
    const read = async (componentName: string) => {
      const filePath = path.join(FIXTURES, 'union-shapes.ts');
      const result = await extractor.extract({ filePath, componentName, pattern: written });
      return Object.fromEntries((result.data ?? []).map((p) => [p.name, p]));
    };
    const { mark } = await read('Mark');
    expect(mark?.defaultValue).toBe("'check'");
    expect(mark?.condition).toContain("With `several`: default `'box'`.");
    expect(mark?.bindable).toBe(true);
    // No arm says otherwise: what the component falls back to holds in all of them.
    expect((await read('Kind')).size?.defaultValue).toBe('3');
    // One tag on a shared member is a copy of the code's default, and an old one at that.
    const shade = (await read('Shade')).shade;
    expect(shade?.defaultValue).toBe("'dark'");
    expect(shade?.condition).toBeUndefined();
  });

  it('takes the default from the code where only one arm has a tag', async () => {
    const result = await extractor.extract({
      filePath: path.join(FIXTURES, 'union-shapes.ts'),
      componentName: 'Lone',
      pattern: new Map([['tone', { bindable: false, defaultValue: "'filled'" }]])
    });
    const tone = result.data?.find((prop) => prop.name === 'tone');
    expect(tone?.defaultValue).toBe("'filled'");
    expect(tone?.condition).toBeUndefined();
    // Without a literal in the code, the tag is all there is.
    expect((await conditions('Lone')).tone).toBe("With `flat`: default `'soft'`.");
  });

  it('says "otherwise" only of arms that all require the prop', async () => {
    expect((await conditions('Partly')).label).toBe(
      'Not with `variant="icon"`. Required without `variant="icon"` or `variant="avatar"`.'
    );
    expect((await conditions('Often')).size).toBe(
      'With `several={false}`: `number`. Without `several` or `several={false}`: `string`, required.'
    );
  });

  it('needs no condition for a prop that selects its arm by being set', async () => {
    expect(await conditions('Link')).toEqual({
      href: undefined,
      target: 'Only with `href`.',
      onclick: 'Not with `href`.'
    });
    expect(await conditions('LinkOrFile')).toEqual({
      href: 'Not with `file`.',
      file: 'Not with `href`.',
      onclick: 'Not with `href` or `file`.'
    });
  });

  it('needs all conditions of an arm to be in it', async () => {
    const { size, unit } = await conditions('Grid');
    expect(unit).toBe('Only with `mode="x"`. Required there.');
    expect(size).toBe(
      'Only with `mode="x"` and `unit="p"`, or `mode="x"` and `unit="q"`. ' +
        'Required with `mode="x"` and `unit="p"`.'
    );
  });

  it('tells the arms apart that treat the prop differently', async () => {
    expect((await conditions('Kind')).size).toBe(
      'Only with `kind="a"` or `kind="b"`. Required with `kind="a"`.'
    );
  });

  it('stops where no condition says which arm it is', async () => {
    const failure = async (componentName: string) => {
      const filePath = path.join(FIXTURES, 'union-shapes.ts');
      const result = await extractor.extract({ filePath, componentName });
      return result.success ? 'no failure' : result.errors[0]?.message;
    };
    expect(await failure('Either')).toMatch(/^EitherProps: .*nothing tells them apart/);
    expect(await failure('Loose')).toMatch(/^LooseProps: .*`label`.* when it is required/);
    expect(await failure('Bare')).toMatch(/^BareProps: .*`label`.* when it is required/);
    expect(await failure('Half')).toMatch(/^HalfProps: .*`label`.* when it is there/);
  });
});

describe('PropsExtractor — Omit<XVariants, ...> pattern', () => {
  it('lists the axes the type keeps, and not the omitted one', async () => {
    const result = await extractor.extract({
      filePath: path.join(FIXTURES, 'omit-variants.ts'),
      componentName: 'OmitFixture'
    });
    const names = (result.data ?? []).map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['variant', 'size', 'onclick']));
    expect(names).not.toContain('secretInternal');
    expect(names.filter((n) => n.startsWith('...') || n.startsWith('__'))).toEqual([]);
  });
});
