import { describe, expect, it } from 'vitest';
import { findUnusedKeys } from '../unused';
import { scanSource, scanSources } from './scanner';

// These suites load the real compiler through the scanner's lazy import, which is
// why the package sets a 30s testTimeout — see vitest.config.ts.

describe('scanSource — TypeScript', () => {
  it('captures static keys across aliases, members, and destructuring', async () => {
    const code = `
      import { useTableI18n } from '@urbicon-ui/table';
      const tt = useTableI18n();          // arbitrary local alias
      const a = tt('status.active');
      const i18n = useI18n();
      i18n.t('global.key');               // member call, by method name
      const { t, exists } = useI18n();
      t('destructured.key');
      if (exists('maybe.key')) {}         // probe, not a render
    `;
    const scan = await scanSource(code, 'sample.ts');
    expect([...scan.staticKeys.keys()].sort()).toEqual([
      'destructured.key',
      'global.key',
      'status.active'
    ]);
    expect(scan.probeKeys.has('maybe.key')).toBe(true);
    expect(scan.staticKeys.has('maybe.key')).toBe(false);
  });

  it('handles ternary branches, template prefixes, and opaque calls', async () => {
    const code = `
      const tt = useTableI18n();
      const label = cond ? tt('copy.copied') : tt('copy.failed');
      const dyn = tt(\`filter.operators.\${op}\`);
      const opaque = tt(keyVariable);
    `;
    const scan = await scanSource(code, 'sample.ts');
    expect(scan.staticKeys.has('copy.copied')).toBe(true);
    expect(scan.staticKeys.has('copy.failed')).toBe(true);
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toContain('filter.operators.');
    expect(scan.opaqueSites.length).toBeGreaterThanOrEqual(1);
  });

  it('harvests every string literal for the loose-usage layer', async () => {
    const code = `const nav = [{ name: 'Overview', nameKey: 'nav.overview' }];`;
    const scan = await scanSource(code, 'nav.ts');
    // No t() call, but the literal is still pooled (data-driven keys).
    expect(scan.literalPool.has('nav.overview')).toBe(true);
    expect(scan.staticKeys.size).toBe(0);
  });

  it('takes no prefix from a template literal type — it builds no key at runtime', async () => {
    const code = `
      export type ForwardKey = \`sidebar\${Capitalize<Slot>}\`;
      const narrowed = value as \`cast.\${string}\`;
      const cols = ids.map((id) => \`col.\${id}.label\`);
    `;
    const scan = await scanSource(code, 'types.ts');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toEqual(['col.']);
  });

  it('pools the string literals of type positions like any other literal', async () => {
    const scan = await scanSource(`interface P { labelKey?: 'nav.home' | 'nav.back' }`, 'p.ts');
    expect(scan.literalPool.has('nav.home')).toBe(true);
    expect(scan.literalPool.has('nav.back')).toBe(true);
  });

  it('reports the line in the source, past a #! line and an escaped </script>', async () => {
    const code = [
      '#!/usr/bin/env bun',
      "const html = '</script>';",
      'const tpl = `</script>`;',
      "t('on.line.four');"
    ].join('\n');
    const scan = await scanSource(code, 'cli.ts');
    expect(scan.staticKeys.get('on.line.four')?.[0]?.line).toBe(4);
    expect(scan.literalPool.has('</script>')).toBe(true);
    // Only the source is walked, not the markup that wraps it for the parser.
    expect(scan.literalPool.has('ts')).toBe(false);
  });

  it('rejects JSX instead of misreading it', async () => {
    await expect(scanSource('const a = <div />;', 'App.tsx')).rejects.toThrow('not JSX');
    await expect(scanSource('const a = <div />;', 'App.jsx')).rejects.toThrow('not JSX');
  });

  it('rejects a declaration file, which holds no runtime code', async () => {
    const declaration = 'export const X: string;\nexport function f(): void;';
    await expect(scanSource(declaration, 'types.d.ts')).rejects.toThrow('declaration file');
    await expect(scanSource(declaration, 'types.d.mts')).rejects.toThrow('declaration file');
  });
});

describe('scanSource — Svelte', () => {
  it('captures script aliases used in markup, <T key>, and template prefixes', async () => {
    const code = `<script lang="ts">
      import { useBlocksI18n } from '@urbicon-ui/blocks';
      const bt = useBlocksI18n();
      let op = 'eq';
    </script>
    <button aria-label={bt('a11y.close')}>{bt('button.save')}</button>
    <span>{bt(\`status.\${op}\`)}</span>
    <T key="dialog.close" />
    {#if cond}{bt('cond.shown')}{/if}`;
    const scan = await scanSource(code, 'Widget.svelte');
    expect([...scan.staticKeys.keys()].sort()).toEqual([
      'a11y.close',
      'button.save',
      'cond.shown',
      'dialog.close'
    ]);
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toContain('status.');
  });

  it('records accurate 1-based line numbers from the original source', async () => {
    const code = `<script>\n  const bt = useBlocksI18n();\n</script>\n<p>{bt('on.line.four')}</p>`;
    const scan = await scanSource(code, 'Lines.svelte');
    expect(scan.staticKeys.get('on.line.four')?.[0]?.line).toBe(4);
  });

  it('takes no prefix from a template literal type in a script', async () => {
    const code = `<script lang="ts">
      type ForwardKey = \`sidebar\${Capitalize<Slot>}\`;
    </script>
    <span>{bt(\`status.\${op}\`)}</span>`;
    const scan = await scanSource(code, 'Forward.svelte');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toEqual(['status.']);
  });
});

describe('scanSources', () => {
  it('merges many files and surfaces (does not swallow) parse failures', async () => {
    const { scan, errors } = await scanSources([
      { file: 'a.ts', code: `t('a.key')` },
      { file: 'b.ts', code: `t('b.key')` },
      { file: 'broken.svelte', code: `{#each}` } // svelte parse error
    ]);
    expect(scan.staticKeys.has('a.key')).toBe(true);
    expect(scan.staticKeys.has('b.key')).toBe(true);
    expect(errors.map((e) => e.file)).toContain('broken.svelte');
  });

  it('reports a .ts file that does not parse, with the line the parser names', async () => {
    const { errors } = await scanSources([{ file: 'broken.ts', code: 'const a = 1;\nconst = ;' }]);
    expect(errors).toEqual([
      { file: 'broken.ts', line: 2, message: expect.stringContaining('Unexpected token') }
    ]);
  });
});

describe('scanSource — false-positive hardening (review regressions)', () => {
  it('treats an empty concat part as opaque, never a catch-all prefix', async () => {
    const scan = await scanSource(`const { t } = useI18n(); t('' + suffix);`, 'x.ts');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).not.toContain('');
    expect(scan.opaqueSites.length).toBeGreaterThanOrEqual(1);
  });

  it('extracts a prefix from a literal-left concatenation', async () => {
    const scan = await scanSource(`const { t } = useI18n(); t('menu.' + item);`, 'x.ts');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toContain('menu.');
  });

  it('harvests quoted markup text / attribute values so they are not flagged unused', async () => {
    const scan = await scanSource(
      `<Foo labelKey="user.name" /><code>build.target</code>`,
      'P.svelte'
    );
    expect(scan.literalPool.has('user.name')).toBe(true);
    expect(scan.literalPool.has('build.target')).toBe(true);
    expect(findUnusedKeys(['user.name', 'build.target'], scan).unused).toEqual([]);
  });

  it('does not take a private method call (`this.#t`) for a `t` call', async () => {
    const code = `class Store {
      #t(key) { return key; }
      #exists(key) { return false; }
      label() { return this.#exists('store.probe') ? '' : this.#t('store.label'); }
    }`;
    const scan = await scanSource(code, 'store.ts');
    expect(scan.staticKeys.has('store.label')).toBe(false);
    expect(scan.probeKeys.has('store.probe')).toBe(false);
    expect(scan.opaqueSites).toEqual([]);
  });

  it('binds a destructured translate function that has a default', async () => {
    const scan = await scanSource(
      `const { t: tr = fallback } = useI18n(); tr('with.default');`,
      'x.ts'
    );
    expect(scan.staticKeys.has('with.default')).toBe(true);
  });

  it('binds a translate function read through optional chaining', async () => {
    const scan = await scanSource(`const tr = useI18n()?.t; tr('chained.key');`, 'x.ts');
    expect(scan.staticKeys.has('chained.key')).toBe(true);
  });

  it('takes a prefix from a template literal without substitutions on the left of +', async () => {
    const scan = await scanSource('const { t } = useI18n(); t(`menu.` + item);', 'x.ts');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toContain('menu.');
    expect(scan.opaqueSites).toEqual([]);
  });

  it('shields config-built template keys via the static template head', async () => {
    const scan = await scanSource('const cols = ids.map((id) => `col.${id}.label`);', 'cfg.ts');
    expect(scan.dynamicPrefixes.map((p) => p.prefix)).toContain('col.');
    expect(findUnusedKeys(['col.name.label'], scan).unused).toEqual([]);
  });
});
