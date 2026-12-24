import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PropsExtractor } from '../src/extractors/typescript/PropsExtractor';

/**
 * `Omit<B, K>` / `Pick<B, K>` where `K` does not spell its members at the use
 * site — `keyof U`, a union alias, an `Exclude<…>`. An entry that lists an axis
 * such a clause takes away describes markup that does not compile.
 */

const PKG = path.join(import.meta.dirname, 'fixtures', 'cross-file-pkg');
const CONFIG = path.join(PKG, 'tsconfig.json');
const OMITTY = path.join(PKG, 'src', 'Omitty', 'index.ts');

/** Every axis of the fixture's tv() config, as VariantsExtractor reports them. */
const GRID_AXES = ['view', 'variant', 'size', 'dayState', 'selected', 'weekend', 'outside'];

async function props(componentName: string, variantKeys: string[] = GRID_AXES) {
  const extractor = new PropsExtractor({ configPath: CONFIG });
  const result = await extractor.extract({ filePath: OMITTY, componentName, variantKeys });
  expect(result.success).toBe(true);
  return result.data ?? [];
}

/** The axes of the tv() config that are props of the component. */
async function axes(componentName: string): Promise<string[]> {
  return (await props(componentName)).map((p) => p.name).filter((n) => GRID_AXES.includes(n));
}

describe('PropsExtractor — Omit<XVariants, K> where K names no key literally', () => {
  it('leaves out the axes behind a `keyof`, beside a literal key (the Planner shape)', async () => {
    // OmitKeyofProps extends Omit<GridVariants, 'view' | keyof GridCellState>.
    expect((await axes('OmitKeyof')).sort()).toEqual(['size', 'variant']);
  });

  it('leaves out the axes behind a bare `keyof`, with no literal beside it', async () => {
    expect((await axes('OmitKeyofOnly')).sort()).toEqual(['size', 'variant', 'view']);
  });

  it('leaves out the axes behind a union alias — no `keyof` token either', async () => {
    expect((await axes('OmitAlias')).sort()).toEqual(['size', 'variant', 'view']);
  });

  it('leaves out the axes behind an `Exclude`, where the set is computed', async () => {
    // Omit<GridVariants, Exclude<keyof GridVariants, 'variant' | 'size'>>
    expect((await axes('OmitExclude')).sort()).toEqual(['size', 'variant']);
  });

  it('attributes what is left to the variants', async () => {
    const size = (await props('OmitKeyof')).find((p) => p.name === 'size');
    expect(size?.source.type).toBe('variant');
  });
});

describe('PropsExtractor — Pick<XVariants, keyof U>', () => {
  it('keeps what the `keyof` selects, and nothing else', async () => {
    // PickKeyofProps extends Pick<GridVariants, keyof GridPublicAxes>, where
    // GridPublicAxes is `Pick<GridVariants, 'variant' | 'size'>`.
    expect((await axes('PickKeyof')).sort()).toEqual(['size', 'variant']);
  });
});

describe('PropsExtractor — Omit<Interface, keyof U>', () => {
  it('drops the members named by the `keyof` and keeps the rest', async () => {
    // Presence and absence together: an absence-only assertion would also hold
    // for a clause that resolved to nothing at all.
    const names = (await props('OmitInterfaceKeyof', [])).map((p) => p.name).sort();
    expect(names).toEqual(['label', 'own', 'size']); // not `hidden`, not `secret`
  });
});
