import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runGetComponent } from './get-component.js';

process.env.URBICON_CONTENT_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'content'
);

let out: string[];
let err: string[];

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, 'log').mockImplementation((m?: unknown) => {
    out.push(String(m));
  });
  vi.spyOn(console, 'error').mockImplementation((m?: unknown) => {
    err.push(String(m));
  });
});
afterEach(() => vi.restoreAllMocks());

const stdout = (): string => out.join('\n');
const stderr = (): string => err.join('\n');

describe('runGetComponent', () => {
  it('prints the full llm.txt by default', async () => {
    const code = await runGetComponent(['button'], {});
    expect(code).toBe(0);
    expect(stdout()).toContain('# Button');
    expect(stdout()).toContain('### API');
  });

  it('slices a named section with --section', async () => {
    const code = await runGetComponent(['button'], { section: 'api' });
    expect(code).toBe(0);
    expect(stdout()).toContain('### API');
    expect(stdout()).toContain('| intent | string | primary |');
    expect(stdout()).not.toContain('### Examples');
  });

  it('requires a slug', async () => {
    const code = await runGetComponent([], {});
    expect(code).toBe(2);
    expect(stderr()).toContain('slug');
  });

  it('prints several components in one call, each under its own heading', async () => {
    const code = await runGetComponent(['button', 'card'], { section: 'api' });
    expect(code).toBe(0);
    // Without the heading a sliced batch is four identical "### API" blocks.
    expect(stdout()).toContain('## button');
    expect(stdout()).toContain('## card');
    expect(stdout()).toContain('Surface treatment.');
  });

  it('keeps a single call free of the batch heading', async () => {
    await runGetComponent(['button'], { section: 'api' });
    expect(stdout()).not.toContain('## button');
  });

  it('drops repeats instead of printing a component twice', async () => {
    await runGetComponent(['button', 'Button', 'button'], { section: 'api' });
    expect(stdout().match(/### API/g)).toHaveLength(1);
  });

  it('prints the components it can find even when one slug is wrong', async () => {
    // A failed round-trip costs more than the error is worth, so the good ones
    // still print — but the exit code stays non-zero.
    const code = await runGetComponent(['button', 'nosuchthing'], { section: 'api' });
    expect(code).toBe(1);
    expect(stdout()).toContain('## button');
    expect(stderr()).toContain('not found');
  });

  it('rejects an unknown section as a usage error', async () => {
    const code = await runGetComponent(['button'], { section: 'bogus' });
    expect(code).toBe(2);
    expect(stderr()).toContain('--section must be one of');
  });

  it('fails clearly for an unknown component', async () => {
    const code = await runGetComponent(['nonexistent'], {});
    expect(code).toBe(1);
    expect(stderr()).toContain('not found');
  });

  it('resolves the component name a caller has in their code (`Button` → `button`)', async () => {
    // The name in the source — and in `urbicon find`'s own output — is PascalCase;
    // passing it used to fail with "Invalid component slug".
    const code = await runGetComponent(['Button'], {});
    expect(code).toBe(0);
    expect(stdout()).toContain('# Button');
    // …and says which component it landed on, so the caller learns the slug.
    expect(stderr()).toContain('is the `button` component');
  });

  it('resolves a part to the entry that documents it, under both spellings', async () => {
    for (const name of ['ButtonLabel', 'button-label']) {
      expect(await runGetComponent([name], {})).toBe(0);
      expect(stdout()).toContain('# Button');
      expect(stderr()).toContain(`"${name}" is documented in the \`button\` entry`);
    }
  });

  it('prints one entry once, whichever of its names asked for it', async () => {
    await runGetComponent(['button', 'ButtonLabel', 'Button'], { section: 'api' });
    expect(stdout().match(/### API/g)).toHaveLength(1);
  });

  it('prefers the component of that name over a part of another', async () => {
    // The fixture's Button also exports a `Badge`; the catalog has a Badge of its own.
    await runGetComponent(['Badge'], {});
    expect(stdout()).not.toContain('# Button');
  });

  it('still fails for a name that is in no catalog entry', async () => {
    expect(await runGetComponent(['NotAComponent'], {})).toBe(1);
    expect(stderr()).toContain('not found');
  });

  it('offers only the sections the entry has', async () => {
    expect(await runGetComponent(['card'], { section: 'api' })).toBe(0);
    expect(await runGetComponent(['card'], { section: 'slots' })).toBe(1);
    expect(stderr()).toContain('It has: overview, examples, api —');
  });

  it('names the sections a large entry has when it prints all of it', async () => {
    const bundle = process.env.URBICON_CONTENT_DIR ?? '';
    const large = mkdtempSync(join(tmpdir(), 'urbicon-large-'));
    cpSync(bundle, large, { recursive: true });
    const text = `# Large\n\n${'Prose. '.repeat(700)}\n\n### Variants\n- a\n\n### Api\n| a |\n`;
    mkdirSync(join(large, 'blocks', 'primitives', 'large'));
    writeFileSync(join(large, 'blocks', 'primitives', 'large', 'llm.txt'), text);
    process.env.URBICON_CONTENT_DIR = large;
    try {
      expect(await runGetComponent(['large'], {})).toBe(0);
      expect(stderr()).toContain('`urbicon get-component large --section overview|variants|api`');
    } finally {
      process.env.URBICON_CONTENT_DIR = bundle;
      rmSync(large, { recursive: true, force: true });
    }
    // Positive control: a small entry says nothing.
    err.length = 0;
    await runGetComponent(['card'], {});
    expect(stderr()).toBe('');
  });

  it('reports every argument without a letter as not found', async () => {
    expect(await runGetComponent(['...', '?'], {})).toBe(1);
    expect(stderr()).toContain('"..." not found');
    expect(stderr()).toContain('"?" not found');
  });
});
