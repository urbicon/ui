import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';

/**
 * The Svelte compiler is the oracle: a form is reported exactly when the compiler
 * calls it legacy. Where a library component ignores a form, no compiler can say so;
 * `packages/blocks/src/lib/primitives/svelte4-consumer.svelte.test.ts` mounts the components.
 */

const script = (code: string, attributes = ''): string =>
  `<script${attributes}>\n${code}\n</script>\n`;
const LOCAL = script("import Panel from './Panel.svelte';");
const LIBRARY = script("import { Button, Card } from '@urbicon-ui/blocks';");

function legacy(source: string, filename = 'Page.svelte'): [severity: string, match: string][] {
  return lintDesign(source, { filename, skipHeuristics: true })
    .findings.filter((f) => f.ruleId === 'svelte-4-syntax')
    .map((f) => [f.severity, f.match ?? '']);
}

/** What the compiler has against a source: its deprecations, or the error it stops at. */
function complaints(source: string): string[] {
  try {
    return compile(source, { generate: 'client' }).warnings.map((w) => w.code);
  } catch (error) {
    return [(error as { code: string }).code];
  }
}
const isLegacy = (code: string): boolean => /deprecated|legacy|slot_attribute_invalid/.test(code);

const FORMS: [form: string, source: string][] = [
  ['export let', script('export let size = 1;') + '{size}'],
  ['$:', script('let a = 1;\n$: double = a * 2;') + '{double}'],
  ['on:click', '<button on:click={() => save()}>x</button>'],
  ['on:click|once', '<button on:click|once={() => save()}>x</button>'],
  ['on:keydown', '<svelte:window on:keydown={() => save()} />'],
  ['on:select', LOCAL + '<Panel on:select={() => save()} />'],
  ['<slot>', '<slot />'],
  ['<slot>', '<slot name="title">none</slot>'],
  ['slot="title"', LOCAL + '<Panel><h2 slot="title">x</h2></Panel>'],
  ['<svelte:fragment>', LOCAL + '<Panel><svelte:fragment slot="title">x</svelte:fragment></Panel>'],
  ['<svelte:component>', LOCAL + '<svelte:component this={Panel} />']
];

const CURRENT: [what: string, source: string][] = [
  [
    'a runes component',
    script('let { size, onclick } = $props();') + '<button {onclick}>{size}</button>'
  ],
  [
    'a variable named slot',
    script('let slot = $state("a");\nconst slots = [{ slot }];') +
      '<p title={slot}>{slot}{slots.length}</p>'
  ],
  ['a prop named slot', LOCAL + '<Panel slot="a" />'],
  ['a prop named slot in an element', LOCAL + '<div><Panel slot="a" /></div>'],
  ['a shadow slot', '<div><template shadowrootmode="open"><slot></slot></template></div>'],
  ['the slot of a web component', '<my-panel><p><span slot="title">x</span></p></my-panel>'],
  ['a module export', script('export let count = 1;', ' module') + '<p>x</p>'],
  ['a label in a function', script('function f() { $: for (;;) break $; }\nf();') + '<p>x</p>'],
  [
    'quoted code',
    script("const sample = 'export let a; $: b = a; <slot />';") + '<pre>{sample}</pre>'
  ],
  ['quoted markup', '<pre>{`<button on:click={save}><slot /></button>`}</pre>'],
  ['a comment', '<!-- <slot /> on:click --><p>x</p>']
];

describe('svelte-4-syntax agrees with the compiler', () => {
  it.each(FORMS)('%s: %s', (form, source) => {
    expect(complaints(source).filter(isLegacy)).not.toEqual([]);
    expect(legacy(source)).toEqual([['warning', form]]);
  });

  it.each(CURRENT)('%s is no legacy syntax', (_, source) => {
    expect(complaints(source).filter(isLegacy)).toEqual([]);
    expect(legacy(source)).toEqual([]);
  });

  it('a slot in a custom element is the platform’s', () => {
    const source = '<svelte:options customElement="my-panel" /><slot name="title" />';
    const { warnings } = compile(source, { customElement: true });
    expect(warnings.map((w) => w.code)).toEqual([]);
    expect(legacy(source)).toEqual([]);
    expect(legacy('<template><slot></slot></template>', 'panel.html')).toEqual([]);
  });

  it('createEventDispatcher, which the compiler takes in silence and the types deprecate', () => {
    const types = readFileSync(
      createRequire(import.meta.url)
        .resolve('svelte/package.json')
        .replace('package.json', '') + 'types/index.d.ts',
      'utf8'
    );
    const declaration = types.indexOf('export function createEventDispatcher');
    const doc = types.slice(types.lastIndexOf('/**', declaration), declaration);
    expect(doc).toContain('@deprecated');

    const used =
      "import { createEventDispatcher } from 'svelte';\nconst send = createEventDispatcher();";
    expect(legacy(script(used))).toEqual([['warning', 'createEventDispatcher']]);
    expect(legacy(script("import { createEventDispatcher } from './events';"))).toEqual([]);
  });
});

describe('svelte-4-syntax on a library component', () => {
  it.each([
    ['on:click', '<Button on:click={save}>x</Button>'],
    ['on:click', '<svelte:component this={Button} on:click={save}>x</svelte:component>'],
    ['slot="header"', '<Card><h2 slot="header">x</h2></Card>'],
    ['slot="footer"', '<Card>{#if on}<Button slot="footer">x</Button>{/if}</Card>'],
    ['slot="header"', '<svelte:component this={Card}><h2 slot="header">x</h2></svelte:component>'],
    ['<svelte:fragment>', '<Card><svelte:fragment slot="header">x</svelte:fragment></Card>']
  ])('%s is an error: %s', (form, markup) => {
    expect(legacy(LIBRARY + markup)).toContainEqual(['error', form]);
  });

  it('knows the component by its import, not by its name', () => {
    const button = '<Button on:click={save}>x</Button>';
    const from = (clause: string, tag = button): string[] =>
      legacy(script(clause) + tag).map(([severity]) => severity);
    expect(from("import { Button } from '@urbicon-ui/blocks';")).toEqual(['error']);
    expect(from("import { Button as B } from '@urbicon-ui/blocks';", '<B on:click />')).toEqual([
      'error'
    ]);
    expect(from("import * as UI from '@urbicon-ui/blocks';", '<UI.Button on:click />')).toEqual([
      'error'
    ]);
    expect(from("import Button from './Button.svelte';")).toEqual(['warning']);
    expect(from("import type { Button } from '@urbicon-ui/blocks';")).toEqual(['warning']);
    expect(from("const code = `import { Button } from '@urbicon-ui/blocks'`;")).toEqual([
      'warning'
    ]);
  });

  it('what the component still renders is a warning', () => {
    expect(legacy(LIBRARY + '<Card><p slot="default">x</p></Card>')).toEqual([
      ['warning', 'slot="default"']
    ]);
    expect(legacy(LIBRARY + '<Card><svelte:fragment>x</svelte:fragment></Card>')).toEqual([
      ['warning', '<svelte:fragment>']
    ]);
  });

  it('reports every directive, at its own line', () => {
    const source = '<Button\n  on:click={save}\n  on:focus={open}>x</Button>';
    const found = lintDesign(LIBRARY + source).findings.filter(
      (f) => f.ruleId === 'svelte-4-syntax'
    );
    const start = LIBRARY.split('\n').length;
    expect(found.map((f) => [f.line, f.match])).toEqual([
      [start + 1, 'on:click'],
      [start + 2, 'on:focus']
    ]);
  });
});
