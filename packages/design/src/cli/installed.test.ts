import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  installCommand,
  installStateFor,
  readConsumerDependencies,
  skewNote
} from './installed.js';

describe('installStateFor', () => {
  const urbiconCtx = new Set(['@urbicon-ui/blocks', '@urbicon-ui/design', 'svelte']);

  it('reports installed when the package is a dependency', () => {
    expect(installStateFor('@urbicon-ui/blocks', urbiconCtx)).toBe('installed');
  });

  it('reports missing when an urbicon package is absent but the project clearly uses urbicon', () => {
    expect(installStateFor('@urbicon-ui/table', urbiconCtx)).toBe('missing');
  });

  it('reports unknown — never missing — when there is no dependency signal at all', () => {
    expect(installStateFor('@urbicon-ui/table', null)).toBe('unknown');
  });

  it('reports unknown when no @urbicon-ui/* package is present (not a real consumer context)', () => {
    // A bunx-from-scratch run, or a project that doesn't use the library: don't
    // stamp a misleading "not installed" on every catalog entry.
    expect(installStateFor('@urbicon-ui/table', new Set(['svelte', 'vite']))).toBe('unknown');
  });
});

describe('installCommand', () => {
  it('names blocks beside a package that needs it, unless the app already does', () => {
    const table = '@urbicon-ui/table';
    expect(installCommand(table, new Set(['@urbicon-ui/i18n']))).toBe(
      'bun add @urbicon-ui/table @urbicon-ui/blocks'
    );
    expect(installCommand(table, new Set(['@urbicon-ui/blocks']))).toBe(
      'bun add @urbicon-ui/table'
    );
  });

  it('names blocks once', () => {
    expect(installCommand('@urbicon-ui/blocks', new Set())).toBe('bun add @urbicon-ui/blocks');
  });
});

describe('readConsumerDependencies', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'urbicon-installed-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('collects names from every dependency field', () => {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        dependencies: { '@urbicon-ui/blocks': '^6' },
        devDependencies: { '@urbicon-ui/design': '^6' },
        peerDependencies: { svelte: '^5' },
        optionalDependencies: { sharp: '^0' }
      })
    );
    const deps = readConsumerDependencies(dir);
    expect(deps).not.toBeNull();
    expect([...(deps ?? [])].sort()).toEqual([
      '@urbicon-ui/blocks',
      '@urbicon-ui/design',
      'sharp',
      'svelte'
    ]);
  });

  it('walks up to the nearest package.json from a nested cwd', () => {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ dependencies: { '@urbicon-ui/blocks': '^6' } })
    );
    const nested = join(dir, 'src', 'routes');
    mkdirSync(nested, { recursive: true });
    expect(readConsumerDependencies(nested)?.has('@urbicon-ui/blocks')).toBe(true);
  });

  it('treats absent dependency fields as an empty set, not a failure', () => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'no-deps' }));
    const deps = readConsumerDependencies(dir);
    expect(deps).not.toBeNull();
    expect(deps?.size).toBe(0);
  });

  it('keeps walking past an unreadable/malformed package.json to a valid parent', () => {
    // A broken package.json in a subdir must not abort the search — the nearest
    // *valid* manifest up the tree still wins.
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ dependencies: { '@urbicon-ui/blocks': '^6' } })
    );
    const nested = join(dir, 'app');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(nested, 'package.json'), '{ this is not json');
    expect(readConsumerDependencies(nested)?.has('@urbicon-ui/blocks')).toBe(true);
  });
});

describe('skewNote', () => {
  const LIBRARY = ['@urbicon-ui/blocks', '@urbicon-ui/auth', '@urbicon-ui/table'];
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'urbicon-skew-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (path: string, pkg: object): void => {
    mkdirSync(join(root, path), { recursive: true });
    writeFileSync(join(root, path, 'package.json'), JSON.stringify(pkg));
  };
  const install = (version: string, name = 'blocks', at = '.'): void =>
    write(join(at, 'node_modules', '@urbicon-ui', name), { version });
  const note = (cli = '8.50.0', at = '.') => skewNote(LIBRARY, cli, join(root, at));

  it('is null when the versions match, and when nothing is installed', () => {
    expect(note()).toBeNull();
    install('8.50.0');
    expect(note()).toBeNull();
  });

  it('names both versions and moves the CLI to the library, older or newer', () => {
    install('8.40.0');
    install('8.40.0', 'auth');
    expect(note()).toContain('8.50.0');
    expect(note()).toContain('@urbicon-ui/blocks 8.40.0, @urbicon-ui/auth 8.40.0');
    expect(note()).toContain('`bun add -d @urbicon-ui/design@8.40.0`');
    expect(note('8.9.0')).toContain('`bun add -d @urbicon-ui/design@8.40.0`');
  });

  it('goes by what is installed, not by the declared range', () => {
    write('.', { dependencies: { '@urbicon-ui/blocks': '^8.50.0' } });
    install('8.40.0');
    expect(note()).toContain('@urbicon-ui/blocks 8.40.0');
    write('.', { dependencies: { '@urbicon-ui/blocks': '^8.40.0' } });
    install('8.50.0');
    expect(note()).toBeNull();
  });

  it('names every version and no command when the packages disagree', () => {
    install('8.50.0');
    install('8.50.0-beta.1', 'table');
    for (const cli of ['8.50.0', '8.50.0-beta.1', '8.47.0']) {
      expect(note(cli)).toContain(
        'installed here: @urbicon-ui/blocks 8.50.0, @urbicon-ui/table 8.50.0-beta.1. ' +
          'Bring these to one version first'
      );
      expect(note(cli)).not.toContain('`');
    }
  });

  it('points at the CLI the project has when that one matches', () => {
    install('8.40.0');
    install('8.40.0', 'design');
    expect(note()).toContain('use `bunx urbicon`');
    expect(note()).not.toContain('bun add');
    install('8.45.0', 'design');
    expect(note()).toContain('`bun add -d @urbicon-ui/design@8.40.0`');
  });

  it('tells a prerelease from its release', () => {
    install('8.51.0-next.1');
    expect(note('8.51.0-next.1')).toBeNull();
    expect(note('8.51.0')).toContain('@urbicon-ui/design@8.51.0-next.1');
  });

  it('ignores packages of the scope the bundle does not describe', () => {
    install('8.50.0');
    install('0.4.2', 'biome-config');
    install('8.45.0', 'mcp-app');
    expect(note()).toBeNull();
  });

  it('names the package the project gets the CLI from', () => {
    install('8.40.0');
    write('.', { devDependencies: { urbicon: '8.50.0' } });
    expect(note()).toContain('`bun add -d urbicon@8.40.0`');
    write('node_modules/urbicon', { version: '8.40.0' });
    expect(note()).toContain('use `bunx urbicon`');
    // With both declared, the package that holds the CLI is the one to move.
    write('.', { devDependencies: { urbicon: '8.40.0', '@urbicon-ui/design': '8.50.0' } });
    expect(note()).toContain('`bun add -d @urbicon-ui/design@8.40.0`');
  });

  it('reads the nearest node_modules, like an import from there', () => {
    install('8.50.0');
    install('8.40.0', 'blocks', 'apps/web');
    expect(note()).toBeNull();
    expect(note('8.50.0', 'apps/web/src')).toContain('@urbicon-ui/blocks 8.40.0');
    expect(note('8.50.0', 'apps/other')).toBeNull();
  });

  it('is always one line', () => {
    install('8.40.0');
    expect(note()).not.toContain('\n');
    install('8.40.0', 'design');
    expect(note()).not.toContain('\n');
    install('8.45.0', 'table');
    expect(note()).not.toContain('\n');
  });

  describe('at a workspace root', () => {
    const member = (path: string, version: string): void => {
      write(path, { name: path });
      install(version, 'blocks', path);
    };

    it('asks the members, and one command moves the CLI when they agree', () => {
      write('.', { workspaces: ['apps/*'] });
      member('apps/web', '8.40.0');
      member('apps/admin', '8.40.0');
      expect(note()).toContain('installed here: @urbicon-ui/blocks 8.40.0. Run');
      expect(note()).toContain('`bun add -d @urbicon-ui/design@8.40.0`');
    });

    it('says which member has which version when they do not, and names no command', () => {
      write('.', { workspaces: ['apps/*'] });
      member('apps/web', '8.40.0');
      member('apps/admin', '8.47.0');
      member('apps/shop', '8.47.0');
      for (const cli of ['8.40.0', '8.47.0', '8.50.0']) {
        expect(note(cli)).toContain('@urbicon-ui/blocks 8.40.0 (apps/web)');
        expect(note(cli)).toContain('@urbicon-ui/blocks 8.47.0 (apps/admin, apps/shop)');
        expect(note(cli)).not.toContain('`');
      }
    });

    it('lists members by path, not in the order the file system returns them', () => {
      write('.', { workspaces: ['packages/*', 'apps/*'] });
      member('packages/ui', '8.47.0');
      member('apps/admin', '8.47.0');
      member('apps/web', '8.40.0');
      expect(note()).toContain('8.47.0 (apps/admin, packages/ui)');
    });

    it('answers for itself alone once it has the library', () => {
      write('.', { workspaces: ['apps/*'] });
      member('apps/web', '8.40.0');
      expect(note()).not.toBeNull();
      install('8.50.0');
      expect(note()).toBeNull();
    });

    // `apps/web` is a member under each of these, the other directories are not.
    it.each([
      ['a list', ['apps/*'], []],
      ['an object with a catalog', { packages: ['./apps/web'], catalog: {} }, ['apps/admin']],
      ['part of a name', ['apps/w*'], ['apps/admin', 'packages/ui']],
      ['alternatives', ['{apps,packages}/*'], ['tools/cli']],
      ['any depth', ['apps/**'], ['apps/web/node_modules/dep', 'packages/ui']],
      ['an exclusion', ['apps/*', '!apps/legacy'], ['apps/legacy']],
      ['an exclusion by pattern', ['**', '!**/old/**'], ['apps/old', 'packages/old/ui']]
    ])('reads `workspaces` as %s', (_, workspaces, outside) => {
      write('.', { workspaces });
      for (const path of outside) member(path, '8.1.0');
      expect(note() ?? '').not.toContain('8.40.0');
      member('apps/web', '8.40.0');
      expect(note()).toContain('installed here: @urbicon-ui/blocks 8.40.0. ');
    });

    it('finds members at any depth and behind a symlink', () => {
      write('.', { workspaces: ['packages/**', 'apps/*'] });
      member('packages/ui/forms', '8.40.0');
      member('elsewhere/web', '8.41.0');
      mkdirSync(join(root, 'apps'));
      symlinkSync(join(root, 'elsewhere', 'web'), join(root, 'apps', 'web'));
      expect(note()).toContain('8.40.0 (packages/ui/forms)');
      expect(note()).toContain('8.41.0 (apps/web)');
    });

    it('takes no directory without a package.json for a member', () => {
      write('.', { workspaces: ['apps/*'] });
      install('8.40.0', 'blocks', 'apps/leftover');
      expect(note()).toBeNull();
    });
  });
});
