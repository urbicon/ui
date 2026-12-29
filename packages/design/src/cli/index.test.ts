import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_FLAGS } from './command-flags.js';

// What only the dispatcher decides, asked of the running CLI: which commands compare
// versions, what goes to which stream, and what a call without a command answers.

const here = dirname(fileURLToPath(import.meta.url));
const env = {
  ...process.env,
  URBICON_CONTENT_DIR: resolve(here, 'commands', '__fixtures__', 'content')
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'urbicon-cli-'));
  writeFileSync(join(dir, 'package.json'), '{"name":"app"}');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function urbicon(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [join(here, 'index.ts'), ...args],
    {
      cwd: dir,
      env,
      encoding: 'utf-8',
      input: ''
    }
  );
  return { status, stdout, stderr };
}

function install(pkg: string, version: string): void {
  const at = join(dir, 'node_modules', pkg);
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'package.json'), JSON.stringify({ name: pkg, version }));
}

const SKEW = 'This CLI describes version';

describe('another library version installed', () => {
  it('is said by every command that hands out library knowledge, and by no other', () => {
    install('@urbicon-ui/blocks', '1.2.3');
    const args: Record<string, string[]> = { 'get-component': ['button'] };
    const said = Object.keys(COMMAND_FLAGS).filter((command) =>
      urbicon(command, ...(args[command] ?? [])).stderr.includes(SKEW)
    );
    expect(said.sort()).toEqual([
      'css-reference',
      'find',
      'get-component',
      'guide',
      'icons',
      'init',
      'pattern',
      'primer',
      'principles',
      'recipe',
      'theme'
    ]);
  }, 30_000);

  it('leaves stdout and the exit code as they are', () => {
    const before = urbicon('find', 'button', '--json');
    install('@urbicon-ui/blocks', '1.2.3');
    const after = urbicon('find', 'button', '--json');
    expect(after.stderr.trim().split('\n')).toHaveLength(1);
    expect(after.stderr).toContain('@urbicon-ui/blocks 1.2.3');
    expect(before.stderr).toBe('');
    expect(after.stdout).toBe(before.stdout);
    expect(JSON.parse(after.stdout)[0].name).toBe('Button');
    expect(after.status).toBe(0);
  });
});

describe('a call without a command', () => {
  it('prints the help page', () => {
    expect(urbicon()).toMatchObject({ status: 0, stderr: '' });
    expect(urbicon('--help').status).toBe(0);
    expect(urbicon('help', 'find').status).toBe(0);
  });

  it('is a usage error when it carries a flag', () => {
    const { status, stdout, stderr } = urbicon('--query', 'moon');
    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('--query without a command');
  });

  it('rejects what `help` and `version` do not read', () => {
    expect(urbicon('version').status).toBe(0);
    expect(urbicon('version', '@urbicon-ui/blocks').status).toBe(2);
    expect(urbicon('--version', '--bogus').status).toBe(2);
    expect(urbicon('help', 'find', 'icons').status).toBe(2);
  });
});
