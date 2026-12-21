import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runI18n } from './i18n.js';

interface I18nJson {
  ok: boolean;
  bundleErrors: string[];
  ignoredFiles: string[];
  staleIgnoreFiles: string[];
  parity?: { findings: { code: string; locale: string }[] };
  unused?: {
    unused: { key: string; tier: string }[];
    usedButUndefined: { key: string }[];
    scanErrors: { file: string; line?: number }[];
  };
  hardcoded?: { findings: { text: string }[]; scanErrors: { file: string; line?: number }[] };
}

describe('urbicon i18n', () => {
  let dir: string;
  let log: ReturnType<typeof vi.spyOn>;
  let err: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'urbicon-i18n-'));
    await mkdir(join(dir, 'src', 'lib', 'translations'), { recursive: true });
    await writeFile(
      join(dir, 'src', 'lib', 'translations', 'en.ts'),
      `export default { greeting: 'Hello', items: '{{count}} items', unused: { deep: 'Never used' } } as const;\n`
    );
    await writeFile(
      join(dir, 'src', 'lib', 'translations', 'de.ts'),
      `export default { greeting: 'Hallo', items: '{{count}} Dinge' } as const;\n`
    );
    await writeFile(
      join(dir, 'src', 'App.svelte'),
      `<script lang="ts">\n  import { useI18n } from '@urbicon-ui/i18n';\n  const t = useI18n().t;\n</script>\n<button>{t('greeting')}</button>\n<span aria-label="Close the dialog">{t('items', { count: 3 })}</span>\n`
    );
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
    err = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  const run = (check: string, flags: Record<string, string | boolean> = {}) =>
    runI18n([check, join(dir, 'src')], {
      translations: join(dir, 'src', 'lib', 'translations'),
      ...flags
    });

  function lastJson(): I18nJson {
    const out = log.mock.calls.map((call: unknown[]) => call[0]).join('\n');
    return JSON.parse(out) as I18nJson;
  }

  const textOutput = () => log.mock.calls.flat().join('\n');
  const errorOutput = () => err.mock.calls.flat().join('\n');
  /** A path as the report prints it (and as `ignoreFiles` matches it). */
  const rel = (path: string) => relative(process.cwd(), path).split(sep).join('/');

  /** Write `i18n.audit.json` over the fixture's `src` and bundles, plus `extra`. */
  async function writeConfig(extra: Record<string, unknown>): Promise<string> {
    const path = join(dir, 'i18n.audit.json');
    await writeFile(
      path,
      JSON.stringify({
        sources: [join(dir, 'src')],
        translations: [join(dir, 'src', 'lib', 'translations')],
        ...extra
      })
    );
    return path;
  }

  /** `src/server/`: a parser gap, and one level down a key no bundle defines. */
  async function serverFixture(): Promise<string> {
    const server = join(dir, 'src', 'server');
    await mkdir(join(server, 'deep'), { recursive: true });
    await writeFile(join(server, 'res.ts'), 'using r = getRes();\n');
    await writeFile(join(server, 'deep', 'keys.ts'), `t('deep.only');\n`);
    return server;
  }

  it('gates (exit 1) on a missing-key parity error and reports it', async () => {
    expect(await run('parity', { json: true })).toBe(1);
    const json = lastJson();
    expect(json.ok).toBe(false);
    expect(json.parity?.findings.some((f) => f.code === 'missing-key' && f.locale === 'de')).toBe(
      true
    );
  });

  it('reports an unused key as advisory (exit 0 without --strict)', async () => {
    expect(await run('unused', { json: true })).toBe(0);
    const json = lastJson();
    expect(json.unused?.unused.some((u) => u.key === 'unused.deep')).toBe(true);
  });

  it('takes the defined keys from --base-locale, not from en', async () => {
    // `unused.deep` exists only in en; against a de base it is not a defined key.
    expect(await run('unused', { 'base-locale': 'de', json: true })).toBe(0);
    expect(lastJson().unused?.unused.some((u) => u.key === 'unused.deep')).toBe(false);
  });

  it('fails a group without the --base-locale bundle instead of reading another', async () => {
    // The fixture has en and de only.
    expect(await run('unused', { 'base-locale': 'fr', json: true })).toBe(1);
    const json = lastJson();
    expect(json.bundleErrors).toEqual([
      expect.stringContaining('no "fr" bundle (the base locale) in ')
    ]);
    expect(json.unused).toBeUndefined();

    // Every dir loaded here, so the text names no empty dir, only the bundle error.
    log.mockClear();
    expect(await run('unused', { 'base-locale': 'fr' })).toBe(1);
    expect(textOutput()).toContain('unused: not run — see the bundle error above');
  });

  it('flags hardcoded markup copy', async () => {
    await run('hardcoded', { json: true });
    const json = lastJson();
    expect(json.hardcoded?.findings.some((f) => f.text === 'Close the dialog')).toBe(true);
  });

  it('gates advisory findings under --strict', async () => {
    expect(await run('hardcoded')).toBe(0);
    log.mockClear();
    expect(await run('hardcoded', { strict: true })).toBe(1);
  });

  it('stops on a missing translations path — the path is the error, not every used key', async () => {
    // `audit` runs all three checks: the two that read bundles must not run,
    // `hardcoded` still does, and the exit is FAIL because of the path.
    expect(await run('audit', { translations: join(dir, 'nope'), json: true })).toBe(1);
    const json = lastJson();
    expect(json.ok).toBe(false);
    expect(json.bundleErrors).toEqual([expect.stringContaining('translations path not found: ')]);
    expect(json.unused?.usedButUndefined ?? []).toEqual([]);
    expect(json.parity?.findings ?? []).toEqual([]);
    expect(json.parity).toBeUndefined();
    expect(json.unused).toBeUndefined();
    expect(json.hardcoded?.findings.some((f) => f.text === 'Close the dialog')).toBe(true);

    log.mockClear();
    err.mockClear();
    expect(await run('unused', { translations: join(dir, 'nope') })).toBe(1);
    expect(errorOutput()).toContain('translations path not found: ');
    expect(textOutput()).not.toContain('used but undefined');
    expect(textOutput()).toContain('unused: not run — see the bundle error above');
    expect(textOutput()).toContain('0 error(s), 0 advisory finding(s), 1 bundle error(s)');
    expect(textOutput()).toContain('FAIL.');
  });

  it('rejects an empty "translations" list in the config file as a usage error', async () => {
    const config = join(dir, 'i18n.audit.json');
    await writeFile(config, '{"translations": []}');
    expect(await runI18n(['audit', join(dir, 'src')], { config })).toBe(2);
    expect(errorOutput()).toContain('"translations" in');
    expect(errorOutput()).toContain('is empty');
    expect(textOutput()).not.toContain('used but undefined');
    expect(textOutput()).not.toContain('parity:');
  });

  it('rejects an empty or missing "sources" from the config file before scanning', async () => {
    const config = join(dir, 'i18n.audit.json');
    const translations = join(dir, 'src', 'lib', 'translations');
    await writeFile(config, JSON.stringify({ sources: [], translations: [translations] }));
    expect(await runI18n(['unused'], { config })).toBe(2);
    expect(errorOutput()).toContain('"sources" is empty');

    err.mockClear();
    log.mockClear();
    const nope = join(dir, 'nope');
    await writeFile(config, JSON.stringify({ sources: [nope], translations: [translations] }));
    expect(await runI18n(['hardcoded'], { config })).toBe(2);
    expect(errorOutput()).toContain(`cannot read source directory "${nope}"`);
    expect(textOutput()).not.toContain('hardcoded:');

    // `parity` reads no sources, so the same config still runs it — and finds
    // the key `de` lacks.
    expect(await runI18n(['parity'], { config, json: true })).toBe(1);
    expect(JSON.stringify(lastJson().parity)).toContain('unused.deep');
  });

  it('rejects a source dir that yields no file to scan, named or configured', async () => {
    const docsOnly = join(dir, 'docs-only');
    await mkdir(join(docsOnly, 'node_modules'), { recursive: true });
    await writeFile(join(docsOnly, 'README.md'), '# not a source\n');
    await writeFile(join(docsOnly, 'node_modules', 'dep.ts'), 'export {};\n');
    const translations = join(dir, 'src', 'lib', 'translations');

    expect(await runI18n(['unused', docsOnly], { translations })).toBe(2);
    expect(errorOutput()).toContain(`no source file to scan under "${docsOnly}"`);

    // One empty dir among several is the same hole: its keys would read unused.
    err.mockClear();
    const config = join(dir, 'i18n.audit.json');
    await writeFile(
      config,
      JSON.stringify({ sources: [join(dir, 'src'), docsOnly], translations: [translations] })
    );
    expect(await runI18n(['audit'], { config })).toBe(2);
    expect(errorOutput()).toContain(docsOnly);
  });

  it('rejects a "sources" that is not a list of directories', async () => {
    const config = join(dir, 'i18n.audit.json');
    await writeFile(config, '{"sources": "src"}');
    expect(await runI18n(['unused'], { config })).toBe(2);
    expect(errorOutput()).toContain('"sources" in');
    expect(errorOutput()).toContain('must be a list of directories');
  });

  it('stops on a configured translations dir that holds no locale bundle', async () => {
    const empty = join(dir, 'empty');
    await mkdir(empty);
    expect(await run('audit', { translations: empty, json: true })).toBe(1);
    const json = lastJson();
    expect(json.ok).toBe(false);
    expect(json.bundleErrors).toEqual([
      expect.stringContaining('no locale bundles (en/de/…) in: ')
    ]);
    expect(json.unused?.usedButUndefined ?? []).toEqual([]);
    expect(json.parity?.findings ?? []).toEqual([]);
    expect(json.parity).toBeUndefined();
    expect(json.unused).toBeUndefined();
    expect(json.hardcoded?.findings.some((f) => f.text === 'Close the dialog')).toBe(true);
  });

  it('stops when any one of several translations dirs loads nothing', async () => {
    const dirs = [join(dir, 'src', 'lib', 'translations'), join(dir, 'nope')].join(',');
    expect(await run('unused', { translations: dirs, json: true })).toBe(1);
    const json = lastJson();
    expect(json.bundleErrors).toEqual([expect.stringContaining('translations path not found: ')]);
    expect(json.unused).toBeUndefined();

    // In text mode the good dir's parity is not reported as checked either.
    log.mockClear();
    expect(await run('parity', { translations: dirs })).toBe(1);
    expect(textOutput()).toContain('parity: not run — see the bundle error above');
    expect(textOutput()).not.toContain('✓ no findings');
  });

  it('runs `hardcoded` alone without touching the translations path', async () => {
    expect(await run('hardcoded', { translations: join(dir, 'nope'), json: true })).toBe(0);
    const json = lastJson();
    expect(json.ok).toBe(true);
    expect(json.bundleErrors).toEqual([]);
    expect(json.hardcoded?.findings.some((f) => f.text === 'Close the dialog')).toBe(true);
  });

  it('loads .js bundles — the documented Node escape hatch', async () => {
    const jsDir = join(dir, 'dist-translations');
    await mkdir(jsDir, { recursive: true });
    await writeFile(join(jsDir, 'en.js'), `export default { greeting: 'Hello' };\n`);
    await writeFile(join(jsDir, 'de.js'), `export default { greeting: 'Hallo' };\n`);
    expect(await run('parity', { translations: jsDir, json: true })).toBe(0);
    expect(lastJson().ok).toBe(true);
  });

  it('skips __fixtures__ directories (test-support code, not shippable UI)', async () => {
    const fixturesDir = join(dir, 'src', 'lib', '__fixtures__');
    await mkdir(fixturesDir, { recursive: true });
    await writeFile(
      join(fixturesDir, 'Harness.svelte'),
      `<button>Throwaway fixture copy</button>\n`
    );

    await run('hardcoded', { json: true });
    const json = lastJson();
    // The fixture's literal copy is not scanned…
    expect(json.hardcoded?.findings.some((f) => f.text === 'Throwaway fixture copy')).toBe(false);
    // …while the regular App.svelte copy still is (the scanner ran, it just skipped the dir).
    expect(json.hardcoded?.findings.some((f) => f.text === 'Close the dialog')).toBe(true);
  });

  it('fails the run on a source a check cannot parse, not only reporting it', async () => {
    await writeFile(join(dir, 'src', 'broken.ts'), 'const a = 1;\nconst = ;\n');
    expect(await run('unused', { json: true })).toBe(1);
    expect(lastJson().unused?.scanErrors).toEqual([
      expect.objectContaining({ file: expect.stringContaining('broken.ts'), line: 2 })
    ]);
    log.mockClear();
    expect(await run('unused')).toBe(1);
    // A script source may be valid TypeScript the parser does not read: the line
    // says whose parser failed, keeps svelte's docs link on it, names the way out.
    const [failure, ...others] = textOutput()
      .split('\n')
      .filter((line: string) => line.includes('broken.ts'));
    expect(others).toEqual([]);
    expect(failure).toMatch(
      /✗ the scanner's parser rejected \S*broken\.ts:2: Unexpected token \(https:\/\/svelte\.dev\/e\/js_parse_error\); if the file is valid TypeScript or JavaScript, leave it out with "ignoreFiles" in i18n\.audit\.json$/
    );
    // The way out names the config in use, not the default name.
    log.mockClear();
    const custom = join(dir, 'custom.json');
    await writeFile(
      custom,
      JSON.stringify({ translations: [join(dir, 'src', 'lib', 'translations')] })
    );
    expect(await runI18n(['unused', join(dir, 'src')], { config: custom })).toBe(1);
    const hint = textOutput()
      .split('\n')
      .find((line: string) => line.includes('broken.ts'));
    expect(hint).toContain(`leave it out with "ignoreFiles" in ${rel(custom)}`);
    await rm(join(dir, 'src', 'broken.ts'));

    // `hardcoded` parses .svelte on its own and gates the same way.
    await writeFile(join(dir, 'src', 'Broken.svelte'), '{#each}\n');
    log.mockClear();
    expect(await run('hardcoded', { json: true })).toBe(1);
    expect(lastJson().hardcoded?.scanErrors).toEqual([
      expect.objectContaining({ file: expect.stringContaining('Broken.svelte'), line: 1 })
    ]);
    log.mockClear();
    expect(await run('hardcoded')).toBe(1);
    expect(textOutput()).toMatch(
      /✗ could not parse \S*Broken\.svelte:1: Expected whitespace \(https:\/\/svelte\.dev\/e\/expected_whitespace\)/
    );
  });

  it('leaves out the files "ignoreFiles" names, by exact path or trailing *', async () => {
    const server = join(dir, 'src', 'server');
    await mkdir(server);
    await writeFile(join(server, 'res.ts'), 'using r = getRes();\n'); // valid TS, parser gap
    await writeFile(join(dir, 'src', 'gap.ts'), 'import defer * as ns from "./x";\n');
    await writeFile(join(dir, 'src', 'kept.ts'), `t('kept.only.here');\n`);

    let config = await writeConfig({ ignoreFiles: [] });
    expect(await runI18n(['unused'], { config, json: true })).toBe(1);
    expect(lastJson().unused?.scanErrors.map((e) => e.file)).toHaveLength(2);

    log.mockClear();
    config = await writeConfig({
      ignoreFiles: [rel(join(dir, 'src', 'gap.ts')), `${rel(server)}/*`]
    });
    expect(await runI18n(['unused'], { config, json: true })).toBe(1);
    const json = lastJson();
    expect(json.unused?.scanErrors).toEqual([]);
    // Only the two files are out: the key used in kept.ts is still seen.
    expect(json.unused?.usedButUndefined.map((u) => u.key)).toEqual(['kept.only.here']);

    err.mockClear();
    config = await writeConfig({ ignoreFiles: 'src/gap.ts' });
    expect(await runI18n(['unused'], { config })).toBe(2);
    expect(errorOutput()).toContain('"ignoreFiles" in');
  });

  it('reports the files "ignoreFiles" left out in --json, a trailing * taking subdirectories', async () => {
    const server = await serverFixture();
    const config = await writeConfig({ ignoreFiles: [`${rel(server)}/*`] });
    // The prefix also takes deep/keys.ts and its undefined key, so the run is
    // clean; only the list says what it did not read.
    expect(await runI18n(['unused'], { config, json: true })).toBe(0);
    const json = lastJson();
    expect(json.unused?.usedButUndefined).toEqual([]);
    expect(json.ignoredFiles).toEqual([
      rel(join(server, 'deep', 'keys.ts')),
      rel(join(server, 'res.ts'))
    ]);
    expect(json.staleIgnoreFiles).toEqual([]);
  });

  it('lists the files "ignoreFiles" left out in the text report and counts them', async () => {
    const server = await serverFixture();
    const config = await writeConfig({ ignoreFiles: [`${rel(server)}/*`] });
    expect(await runI18n(['unused'], { config })).toBe(0);
    expect(textOutput()).toContain(
      `\nignoreFiles:\n  ≋ ${rel(join(server, 'deep', 'keys.ts'))}\n  ≋ ${rel(join(server, 'res.ts'))}\n`
    );
    expect(textOutput()).toContain('0 error(s), 1 advisory finding(s), 2 file(s) ignored.');
  });

  it('marks an "ignoreFiles" entry that matched no file as stale, failing nothing', async () => {
    const gone = rel(join(dir, 'src', 'gone.ts'));
    const config = await writeConfig({ ignoreFiles: [gone] });
    expect(await runI18n(['unused'], { config })).toBe(0);
    expect(textOutput()).toContain(`\nignoreFiles:\n  ≋ "${gone}" — matched nothing (stale?)\n`);
    expect(textOutput()).toContain('0 error(s), 1 advisory finding(s), 0 file(s) ignored.');

    log.mockClear();
    expect(await runI18n(['unused'], { config, json: true })).toBe(0);
    expect(lastJson().staleIgnoreFiles).toEqual([gone]);
    expect(lastJson().ignoredFiles).toEqual([]);
  });

  it('names "ignoreFiles" when it leaves a source dir no file to scan', async () => {
    const server = await serverFixture();
    const config = await writeConfig({
      sources: [join(dir, 'src'), server],
      ignoreFiles: [`${rel(server)}/*`]
    });
    expect(await runI18n(['unused'], { config })).toBe(2);
    expect(errorOutput()).toContain(
      `no source file to scan under "${server}": "ignoreFiles" in ${rel(config)} leaves out all 2 file(s) in it.`
    );
  });

  it('leaves .tsx/.jsx unscanned — the scanner reads no JSX', async () => {
    const view = `export const V = () => <b>{t('only.in.jsx')}</b>;\n`;
    await writeFile(join(dir, 'src', 'View.tsx'), view);
    await writeFile(join(dir, 'src', 'View.jsx'), view);
    expect(await run('unused', { json: true })).toBe(0);
    const json = lastJson();
    expect(json.unused?.scanErrors).toEqual([]);
    expect(json.unused?.usedButUndefined).toEqual([]);
  });

  it('rejects a mistyped check instead of auditing a path that does not exist', async () => {
    // Measured: `urbicon i18n prity` took "prity" as a source dir, found no
    // sources, reported every defined key unused — and exited 0.
    expect(await runI18n(['prity'], {})).toBe(2);
  });

  it('rejects a source directory that is not there', async () => {
    expect(await runI18n(['unused', join(dir, 'nope')], {})).toBe(2);
  });

  it('rejects an unreadable --runtime-usage rather than over-reporting unused keys', async () => {
    expect(
      await runI18n(['unused', join(dir, 'src')], {
        translations: join(dir, 'src', 'lib', 'translations'),
        'runtime-usage': join(dir, 'nope.json')
      })
    ).toBe(2);

    await writeFile(join(dir, 'keys.json'), '{"not":"an array"}');
    expect(
      await runI18n(['unused', join(dir, 'src')], {
        translations: join(dir, 'src', 'lib', 'translations'),
        'runtime-usage': join(dir, 'keys.json')
      })
    ).toBe(2);
  });

  it('counts runtime-observed keys as used when the file is readable', async () => {
    await writeFile(join(dir, 'keys.json'), '["unused.deep"]');
    expect(await run('unused', { 'runtime-usage': join(dir, 'keys.json'), json: true })).toBe(0);
    expect(lastJson().unused?.unused.some((u) => u.key === 'unused.deep')).toBe(false);
  });

  it('ignores a non-locale file (index.ts barrel), not flagging an invalid locale', async () => {
    await writeFile(
      join(dir, 'src', 'lib', 'translations', 'index.ts'),
      `export { default as en } from './en';\n`
    );
    await run('parity', { json: true });
    const findings = lastJson().parity?.findings ?? [];
    expect(findings.some((f) => f.locale === 'index')).toBe(false);
    expect(findings.some((f) => f.code === 'invalid-locale')).toBe(false);
  });
});
