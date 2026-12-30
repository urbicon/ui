import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ComponentSurface } from '../src/extractors/typescript/ComponentSurface';
import { PropsExtractor } from '../src/extractors/typescript/PropsExtractor';

/** Which entry documents what a package exports, and what stops the run instead. */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const takes = (props: string, script = '') =>
  `<script lang="ts">\n${script}\nlet { a }: ${props} = $props();\n</script>\n`;

/** A package on disk; `documented` maps a component to its index file. */
function surfaceOf(files: Record<string, string>, documented: Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'surface-'));
  roots.push(root);
  const all = {
    'package.json': JSON.stringify({
      name: '@fixture/surface',
      type: 'module',
      exports: { '.': { types: './dist/types/index.d.ts', svelte: './dist/src/index.js' } }
    }),
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        module: 'esnext',
        moduleResolution: 'bundler',
        strict: true,
        noEmit: true
      },
      include: ['src/**/*.ts']
    }),
    ...files
  };
  for (const [name, text] of Object.entries(all)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  const configPath = path.join(root, 'tsconfig.json');
  const components = Object.entries(documented).map(([name, file]) => ({
    name,
    filePath: path.join(root, file)
  }));
  const surface = new ComponentSurface(configPath, components);
  const extractor = new PropsExtractor({ configPath });
  return {
    surface,
    parts: Object.fromEntries(
      components.map((c) => [c.name, surface.partsOf(c, extractor).map((part) => part.name)])
    )
  };
}

const GRID = {
  'src/lib/core/grid/index.ts':
    "export interface GridProps { a?: string }\nexport { default as Grid } from './Grid.svelte';\n",
  'src/lib/core/grid/Grid.svelte': takes('GridProps')
};

describe('ComponentSurface', () => {
  it('gives the one component of a package every part, wherever it lives', () => {
    const { parts } = surfaceOf(
      {
        ...GRID,
        'src/lib/index.ts': "export * from './core/grid/index';\nexport * from './cells/index';\n",
        'src/lib/cells/index.ts':
          "export { default as DateCell } from './DateCell.svelte';\nexport type { DateCellProps } from './types';\n",
        'src/lib/cells/types.ts': 'export type DateCellProps = { a?: string };\n',
        'src/lib/cells/DateCell.svelte': takes('DateCellProps')
      },
      { Grid: 'src/lib/core/grid/index.ts' }
    );
    expect(parts).toEqual({ Grid: ['DateCell'] });
  });

  it('gives a part to the component whose name it carries on, else to the one of its directory', () => {
    const component = (name: string) =>
      `export interface ${name}Props { a?: string }\nexport { default as ${name} } from './${name}.svelte';\n`;
    const names = ['Tour', 'TourPanel', 'TourPanelRow', 'Beacon'];
    const { parts } = surfaceOf(
      {
        'src/lib/index.ts': "export * from './Tour/index';\n",
        'src/lib/Tour/index.ts': names.map(component).join(''),
        ...Object.fromEntries(names.map((n) => [`src/lib/Tour/${n}.svelte`, takes(`${n}Props`)]))
      },
      { TourPanel: 'src/lib/Tour/index.ts', Tour: 'src/lib/Tour/index.ts' }
    );
    expect(parts).toEqual({ TourPanel: ['TourPanelRow'], Tour: ['Beacon'] });
  });

  it('stops at a documented component the package does not export', () => {
    expect(() =>
      surfaceOf(
        {
          ...GRID,
          'src/lib/index.ts':
            "export * from './core/grid/index';\nexport type { ListProps } from './list/index';\n",
          'src/lib/list/index.ts': 'export interface ListProps { a?: string }\n'
        },
        { Grid: 'src/lib/core/grid/index.ts', List: 'src/lib/list/index.ts' }
      )
    ).toThrow(/List: the package exports no component of that name.*list\/index\.ts/);
  });

  const withRow = (row: string, types: string) => ({
    'src/lib/index.ts': "export * from './core/grid/index';\n",
    'src/lib/core/grid/index.ts':
      `${GRID['src/lib/core/grid/index.ts']}${types}` +
      "export { default as GridRow } from './GridRow.svelte';\n",
    'src/lib/core/grid/Grid.svelte': takes('GridProps'),
    'src/lib/core/grid/GridRow.svelte': row
  });
  const documented = { Grid: 'src/lib/core/grid/index.ts' };

  it('stops at a part whose props type is shared, and not exported under its name', () => {
    // Renamed in both places, and renamed in one of them.
    for (const type of ['GridLineProps', 'GridRowProps']) {
      const row = takes(type, `import type { ${type} } from './index';`);
      const types = 'export interface GridLineProps { a?: string }\n';
      expect(() => surfaceOf(withRow(row, types), documented)).toThrow(
        new RegExp(`GridRow takes ${type}, .*GridRowProps`)
      );
    }
  });

  it('reads the slot names off the type of `slotClasses`', () => {
    const slots = (type: string) =>
      surfaceOf(
        {
          ...GRID,
          'src/lib/index.ts': "export * from './core/grid/index';\n",
          'src/lib/core/grid/index.ts': GRID['src/lib/core/grid/index.ts'].replace(
            'a?: string',
            `a?: string; ${type}`
          )
        },
        documented
      ).surface.slotNamesOf('Grid', ['root', 'cell', 'ghost']);
    // In the order of the config, then what the type adds; `ghost` is not accepted.
    expect(slots("slotClasses?: Partial<Record<'header' | 'cell' | 'root', string>>")).toEqual([
      'root',
      'cell',
      'header'
    ]);
    expect(slots('')).toEqual([]);
    // Any key passes, so the config is what says which of them do something.
    expect(slots('slotClasses?: Record<string, string>')).toEqual(['root', 'cell', 'ghost']);
  });

  it('names the parts that keep their props to themselves', () => {
    const row = takes('GridRowProps', 'interface GridRowProps { a?: string }');
    const { surface, parts } = surfaceOf(withRow(row, ''), documented);
    expect(parts).toEqual({ Grid: [] });
    expect(surface.undocumented).toEqual(['GridRow']);
  });
});
