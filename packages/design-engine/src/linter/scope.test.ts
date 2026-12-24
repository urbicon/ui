import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';
import type { Finding } from './types.js';

function has(findings: Finding[], ruleId: string): boolean {
  return findings.some((f) => f.ruleId === ruleId);
}

/**
 * The regression pair for the code-view scoping (scope.ts):
 *  (1) sensitivity — a real violation in every class-bearing position is still
 *      found (nothing the whole-file scan caught in a real position is lost);
 *  (2) specificity — the same strings in prose/text content are NOT flagged
 *      (quoting an anti-pattern is not committing it).
 */
describe('code-view scoping — sensitivity (real violations still found)', () => {
  it('class="…" string attribute', () => {
    expect(has(lintDesign('<div class="bg-blue-500">x</div>').findings, 'raw-tailwind-color')).toBe(
      true
    );
  });

  it('class={…} conditional expression', () => {
    expect(
      has(
        lintDesign(`<div class={active ? 'bg-blue-500' : 'bg-surface-base'}>x</div>`).findings,
        'raw-tailwind-color'
      )
    ).toBe(true);
  });

  it('class={[…]} array syntax', () => {
    expect(
      has(
        lintDesign(`<div class={['p-4', cond && 'focus:ring-2']}>x</div>`).findings,
        'focus-not-visible'
      )
    ).toBe(true);
  });

  it('class={`…`} template literal (incl. broken interpolation)', () => {
    const { findings } = lintDesign('<div class={`dark:bg-red-500 py-${pad}`}>x</div>');
    expect(has(findings, 'dark-mode-override')).toBe(true);
    expect(has(findings, 'dynamic-class-interpolation')).toBe(true);
  });

  it('Svelte string-attr interpolation class="gap-{x}"', () => {
    expect(
      has(lintDesign('<div class="gap-{x}">x</div>').findings, 'dynamic-class-interpolation')
    ).toBe(true);
  });

  it('slotClasses={{ base: "…" }} object expression', () => {
    expect(
      has(
        lintDesign(`<Button slotClasses={{ base: 'bg-green-500 z-50' }}>Go</Button>`).findings,
        'raw-tailwind-color'
      )
    ).toBe(true);
    expect(
      has(
        lintDesign(`<Button slotClasses={{ base: 'z-50' }}>Go</Button>`).findings,
        'hardcoded-z-index'
      )
    ).toBe(true);
  });

  it('consumer *Class-named string attributes', () => {
    expect(
      has(lintDesign('<Field inputClass="text-red-500" />').findings, 'raw-tailwind-color')
    ).toBe(true);
  });

  it('class:directive names carry the class', () => {
    expect(
      has(lintDesign('<div class:bg-blue-500={cond}>x</div>').findings, 'raw-tailwind-color')
    ).toBe(true);
  });

  it('tv()-style config literals in a <script> block', () => {
    const code = [
      '<script lang="ts">',
      '  const styles = tv({',
      "    base: 'flex focus:outline-none',",
      "    variants: { intent: { danger: 'bg-red-500 duration-[250ms]' } }",
      '  });',
      '</script>'
    ].join('\n');
    const { findings } = lintDesign(code);
    expect(has(findings, 'raw-tailwind-color')).toBe(true);
    expect(has(findings, 'focus-not-visible')).toBe(true);
    expect(has(findings, 'hardcoded-motion')).toBe(true);
  });

  it('deep-internal-import in a <script> block', () => {
    const code =
      "<script>import Button from '@urbicon-ui/blocks/primitives/Button/Button.svelte';</script>";
    expect(has(lintDesign(code).findings, 'deep-internal-import')).toBe(true);
  });

  it.each([
    ['declaration tag', "{const cls = $derived('bg-blue-500')}"],
    ['{@const}', "{@const cls = 'bg-blue-500'}"]
  ])('%s template expressions in text position', (_, tag) => {
    expect(
      has(lintDesign(`{#if x}${tag}<div class={cls}>x</div>{/if}`).findings, 'raw-tailwind-color')
    ).toBe(true);
  });

  it('@apply declarations in a <style> block', () => {
    const code = '<style>\n  .btn { @apply bg-blue-500 focus:ring-2; }\n</style>';
    const { findings } = lintDesign(code);
    expect(has(findings, 'raw-tailwind-color')).toBe(true);
    expect(has(findings, 'focus-not-visible')).toBe(true);
  });

  it('token-hallucination in class positions', () => {
    expect(
      has(lintDesign('<div class="bg-status-danger">x</div>').findings, 'token-hallucination')
    ).toBe(true);
    expect(
      has(
        lintDesign(`<Card slotClasses={{ body: 'text-muted-foreground' }} />`).findings,
        'token-hallucination'
      )
    ).toBe(true);
  });

  it('teaching-code template literals stay scanned by the deterministic rules', () => {
    // Example code a consumer copies must itself be correct (docs-gen recipe lint).
    expect(
      has(
        lintDesign('<CodeExample code={`<button class="focus:ring-2">x</button>`} />').findings,
        'focus-not-visible'
      )
    ).toBe(true);
  });

  it("mode: 'code' (.ts input): top-level literals and imports are scanned", () => {
    const code = [
      "import Button from '@urbicon-ui/blocks/primitives/Button/Button.svelte';",
      "const cls = 'bg-blue-500 dark:bg-black focus:ring-2';"
    ].join('\n');
    const { findings } = lintDesign(code, { filename: 'styles.ts' });
    expect(has(findings, 'deep-internal-import')).toBe(true);
    expect(has(findings, 'raw-tailwind-color')).toBe(true);
    expect(has(findings, 'dark-mode-override')).toBe(true);
    expect(has(findings, 'focus-not-visible')).toBe(true);
    // Explicit mode without a filename behaves identically.
    expect(has(lintDesign(code, { mode: 'code' }).findings, 'deep-internal-import')).toBe(true);
  });

  it('line numbers survive the view (blank-preserving mask)', () => {
    const code = '<div>ok</div>\n<p>prose</p>\n<div class="bg-blue-500">x</div>';
    const f = lintDesign(code).findings.find((x) => x.ruleId === 'raw-tailwind-color');
    expect(f?.line).toBe(3);
  });
});

describe('code-view scoping — specificity (quoting is not violating)', () => {
  it('a class name in element text content is not flagged', () => {
    const code = '<p class="pl-4">✗ [raw-tailwind-color] `bg-green-500`</p>';
    expect(has(lintDesign(code).findings, 'raw-tailwind-color')).toBe(false);
  });

  it('focus:/dark: quoted in prose are not flagged', () => {
    const code =
      '<p>! [focus-not-visible] `focus:ring-2`</p><p>use light-dark() instead of dark:bg-x</p>';
    const { findings } = lintDesign(code);
    expect(has(findings, 'focus-not-visible')).toBe(false);
    expect(has(findings, 'dark-mode-override')).toBe(false);
  });

  it('a deep import path quoted in prose is not flagged', () => {
    const code = "<p>never import '@urbicon-ui/blocks/primitives/Button/Button.svelte'</p>";
    expect(has(lintDesign(code).findings, 'deep-internal-import')).toBe(false);
  });

  it('CSS custom properties in a style attribute are not token hallucinations', () => {
    // The landing's poster scope: `--room-accent-fg` matched `accent-fg` under the
    // whole-file scan and was flagged as a hallucinated token.
    const code =
      '<div class="poster-card" style="--room-accent: {bg}; --room-accent-fg: {fg}">x</div>';
    expect(has(lintDesign(code).findings, 'token-hallucination')).toBe(false);
  });

  it('non-class string attributes (aria-label, placeholder, href) are prose', () => {
    const code =
      '<button aria-label="never use bg-red-500 or focus:ring-2" data-note="z-50">x</button>';
    const { findings } = lintDesign(code);
    expect(has(findings, 'raw-tailwind-color')).toBe(false);
    expect(has(findings, 'focus-not-visible')).toBe(false);
    expect(has(findings, 'hardcoded-z-index')).toBe(false);
  });

  it('z-index / motion / hallucination vocab in prose is not flagged', () => {
    const code =
      '<p>avoid z-50, duration-[250ms] and made-up tokens like bg-status-danger in your markup</p>';
    const { findings } = lintDesign(code);
    expect(has(findings, 'hardcoded-z-index')).toBe(false);
    expect(has(findings, 'hardcoded-motion')).toBe(false);
    expect(has(findings, 'token-hallucination')).toBe(false);
  });

  it('CSS in <style> outside @apply is not scanned by the class rules', () => {
    const code = '<style>\n  .x { color: var(--room-accent-fg); }\n</style>';
    expect(has(lintDesign(code).findings, 'token-hallucination')).toBe(false);
  });

  it('a // comment in <script> quoting a violation is not flagged', () => {
    const code = "<script>\n  // don't use bg-red-500 here\n  const ok = 'bg-primary';\n</script>";
    expect(has(lintDesign(code).findings, 'raw-tailwind-color')).toBe(false);
  });

  it("a comment apostrophe does not swallow the literal after it (don't-case)", () => {
    const code = "<script>\n  // don't do this\n  const cls = 'bg-red-500';\n</script>";
    expect(has(lintDesign(code).findings, 'raw-tailwind-color')).toBe(true);
  });

  it('heuristics keep their whole-file view (style attrs still count for craft)', () => {
    // The craft axis is advisory and deliberately unscoped — generic-font on an
    // inline style attribute must keep firing.
    const code = '<div style="font-family: Helvetica, sans-serif">x</div>';
    expect(has(lintDesign(code).findings, 'generic-font')).toBe(true);
  });
});

const script = (code: string): string => `<script lang="ts">\n${code}\n</script>\n`;
/** `error`/`warning` of the one finding a source has, or `none`. */
function verdict(source: string, filename?: string): string {
  const { findings } = lintDesign(source, { skipHeuristics: true, filename });
  return findings.map((f) => f.severity).join() || 'none';
}

describe('code views — a string that is no class', () => {
  it.each([
    ['an id', '<label for={`text-${n}`}>x</label><input id={`text-${n}`} />'],
    ['a data attribute', '<li data-key={`size-${n}`}>x</li>'],
    ['an ARIA reference', '<p aria-describedby={`text-${n}`}>x</p>'],
    ['any other attribute of an element', `<option value={'from-status-open'}>x</option>`],
    ['an id on a component', '<Input id={`text-${n}`} name={`p-${n}`} />'],
    ['an API path', script('const url = `/api/p-${id}`;')],
    ['a file name', script('const cover = `cover-w-${w}-h-${h}.png`;')],
    ['an asset import', script("import hero from './bg-primary-pattern.svg';")],
    ['a route', script("goto('/to-success-page');")],
    ['a selector', script('document.querySelector(`#text-${n}`);')],
    ['an id by its name', script('const nextId = () => `m-${++n}`;')],
    ['a key by its name', script('messages.push({ id: `m-${n}`, itemKey: `p-${n}` });')],
    ['an option value', script("const options = [{ value: 'from-status-open', label: 'z-10' }];")],
    ['a comparison', `<p class={status === 'from-status-open' ? 'p-4' : 'p-2'}>x</p>`],
    ['a comparison in text', `{#if status === 'from-status-open'}<p>x</p>{/if}`],
    ['a lookup', `<p class={labels['from-status-open']}>x</p>`],
    ['a class that is asked for', script("if (el.classList.contains('z-50')) close();")],
    ['a lookup table key', script("const pad = { 'z-10': 'p-4' };") + '<p class={pad[cell]}>x</p>'],
    [
      'a variant value',
      script("const s = tv({ defaultVariants: { at: 'z-10' } });") + '<p class={s()}>x</p>'
    ],
    ['a compound condition', script("tv({ compoundVariants: [{ at: 'z-10', class: 'p-4' }] });")],
    ['prose', script("const help = 'Never use bg-red-500 or z-50 here.';")],
    ['rendered text', `<p>{'z-50'} {"<Button tone='x'>"}</p>`],
    ['a time', script('slots.push({ label: `${hour}:00`, title: `${hour}:30` });')],
    [
      'a union type',
      script("type Cell = 'z-10' | 'z-20';\nlet at: 'z-10' | 'z-20' = $props().at;")
    ],
    ['a CSS comment', '<style>/* @apply bg-red-500 */ .x { @apply p-4; }</style>'],
    [
      'a colour the stylesheet declares',
      '<p class="bg-surface-brand">x</p><style>@theme { --color-surface-brand: red; }</style>'
    ]
  ])('%s', (_, source) => {
    expect(verdict(source)).toBe('none');
  });
});

describe('code views — a string that may be a class is a warning', () => {
  it.each([
    ['a status key', script("const status = 'from-status-open';")],
    ['a grid cell', script("const cell = 'z-10';")],
    ['an interpolated name', script('const spacing = `gap-${n}`;')],
    ['an event', script("emit('focus:next');")],
    ['an unknown prop', `<Card tone2={'z-50'}>x</Card>`],
    ['a snippet argument', `{@render bar('z-50')}`],
    ['an argument in a class attribute', `<p class={toneFor('from-status-open')}>x</p>`],
    ['an argument next to a class', `<p class={cn('p-4', pick(tone, 'from-status-open'))}>x</p>`],
    [
      'a variable handed to a function',
      script("const at = 'from-status-open';") + '<p class={toneFor(at)}>x</p>'
    ]
  ])('%s', (_, source) => {
    expect(verdict(source)).toBe('warning');
  });

  it('goes by a name only when the name says the value is a class', () => {
    const named = (name: string): string => verdict(script(`const ${name} = 'z-10';`));
    for (const name of ['cardClass', 'classNames', 'BASE_CLASSES', 'clsMap', 'classForTone']) {
      expect(named(name), name).toBe('error');
    }
    for (const name of ['CLASS_GROUPS', 'classGroup', 'subclassed', 'classified', 'clash']) {
      expect(named(name), name).toBe('warning');
    }
    expect(verdict(script('checkClassLeaf(v, `gap-${i}`);'))).toBe('warning');
  });

  it('says so, and only there', () => {
    const [unsure] = lintDesign(script("const cell = 'z-10';")).findings;
    const [sure] = lintDesign('<p class="z-10">x</p>').findings;
    expect(unsure?.message).toContain('cannot see whether this string becomes a class');
    expect(sure?.message).not.toContain('cannot see');
  });
});

describe('code views — a class is an error wherever it is written', () => {
  it.each([
    ['read by a class attribute', script("const layer = 'z-50';") + '<p class={layer}>x</p>'],
    ['interpolated', script('const spacing = `gap-${n}`;') + '<p class={spacing}>x</p>'],
    ['named for it', script("const cardClass = 'z-50'; const BASE = 'p-4';")],
    [
      'derived',
      script("const layer = $derived(open ? 'z-50' : 'p-4');") + '<p class="p-2 {layer}">x</p>'
    ],
    [
      'returned',
      script("const at = $derived.by(() => { if (open) return 'z-50'; });") + '<p class={at}>x</p>'
    ],
    [
      'assigned',
      script("let layer = $state('');\nfunction up() { layer = 'z-50'; }") +
        '<p class={layer}>x</p>'
    ],
    [
      'from a map',
      script("const tones: Record<Tone, string> = { a: 'z-50' };") + '<p class={tones[t]}>x</p>'
    ],
    [
      'from a function',
      script("const map = { a: 'z-50' };\nfunction toneOf(t) { return map[t]; }") +
        '<p class={toneOf(t)}>x</p>'
    ],
    [
      'from a list',
      script("const rows = [{ id: 'from-status-x', tone: 'z-50' }];") +
        '{#each rows as row (row.id)}<p class={row.tone}>x</p>{/each}'
    ],
    [
      'destructured',
      script("const rows = [{ id: 'from-status-x', tone: 'z-50' }];") +
        '{#each rows as { id, tone: t } (id)}<p class={t}>x</p>{/each}'
    ],
    [
      'from the entries of a map',
      script("const tones = { 'from-status-x': 'z-50' };") +
        '{#each Object.entries(tones) as [id, cls] (id)}<p class={cls}>x</p>{/each}'
    ],
    ['a class object', `<p class={{ 'z-50': open }}>x</p>`],
    ['a compound class', script("tv({ compoundVariants: [{ at: 'top', class: 'z-50' }] });")],
    ['classList', `<button onclick={(e) => e.currentTarget.classList.add('z-50')}>x</button>`],
    ['spread', `<p {...{ class: 'z-50' }}>x</p>`],
    ['built as HTML', script('const html = `<${tag} class="z-50 ${extra}">`;')],
    ['rendered as HTML', '{@html `<p class="z-50">x</p>`}'],
    ['a class list by its form', script("const card = 'flex items-center gap-4 z-50';")],
    ['a single token no id is spelled like', script("const card = 'md:z-50';")],
    ['quotes inside an interpolated attribute', '<p class="p-4 {open ? "z-50" : ""}">x</p>'],
    ['next to a regex holding a quote', '<p class={"z-50 " + name.replace(/"/g, "")}>x</p>'],
    [
      'next to a regex after a keyword',
      '<p class={name.replace(/[/"]/g, () => { return /"/ })} title="x"><b class="z-50">x</b></p>'
    ],
    ['behind a comment in the tag', '<p\n  // don\'t "\n  /* it\'s */ class="z-50">x</p>'],
    ['behind a comment in an expression', `<p class={/* don't */ 'z-50'}>x</p>`]
  ])('%s', (_, source) => {
    expect(verdict(source)).toBe('error');
  });

  it('in a module: by name, call or form, else a warning', () => {
    expect(verdict("export const cardClass = 'z-50';", 'styles.ts')).toBe('error');
    expect(verdict("export const card = tv({ base: 'z-50' });", 'styles.ts')).toBe('error');
    expect(verdict("export const card = 'flex p-4 z-50';", 'styles.ts')).toBe('error');
    expect(verdict("export const card = { base: 'z-50' };", 'styles.ts')).toBe('warning');
  });
});

describe('a stylesheet', () => {
  const css = [
    '@import "tailwindcss";',
    '/* never @apply bg-red-500 */',
    '.card { @apply bg-white p-4 focus:ring-2; }',
    '.x { color: var(--text-white); background: url(bg-white.png); }'
  ].join('\n');

  it('is read like the <style> block of a component', () => {
    const findings = (source: string, filename: string): string[] =>
      lintDesign(source, { filename }).findings.map((f) => `${f.ruleId}:${f.line}:${f.match}`);
    const own = findings(css, 'app.css');
    expect(own).toContain('raw-tailwind-color:3:bg-white');
    expect(own).toContain('focus-not-visible:3:focus:');
    expect(own).toEqual(findings(`<style>${css}</style>`, 'App.svelte'));
  });

  it('knows the tokens and utilities it declares itself', () => {
    const source = '@theme { --color-surface-brand: red; }\n.x { @apply bg-surface-brand; }';
    expect(verdict(source, 'app.css')).toBe('none');
    expect(verdict('.x { @apply bg-surface-brand; }', 'app.css')).toBe('error');
    // On a selector it is a variable, which Tailwind makes no utility of.
    expect(verdict(source.replace('@theme', ':root'), 'app.css')).toBe('error');
  });
});

describe('what follows a literal the lexer finds hard', () => {
  const after = "\nconst ui = tv({ base: 'z-50' });";

  it('a long character class with a quote in it', () => {
    expect(verdict(script(`const re = /[${'a-z'.repeat(1_000)}\`]/;${after}`))).toBe('error');
  });
});

describe('class objects: the key is the class', () => {
  const open = script("import { cn, cx, tv } from '@urbicon-ui/blocks';\nlet { open } = $props();");
  it.each([
    [
      'cx() in slotClasses',
      `${open}<Card slotClasses={{ base: cx('p-4', { 'z-50': open }) }}>x</Card>`
    ],
    ['cn() in tv()', script("const ui = tv({ base: cn({ 'z-50': true }) });")],
    [
      'cn() under a key that is read',
      `${script("const styles = $derived({ row: cn('p-2', { 'z-50': open }) });")}<p class={styles.row}>x</p>`
    ],
    [
      'cn() in a column',
      `${script("const columns = [{ id: 'a', class: (r) => cn('p-2', { 'z-50': r.open }) }];")}<Table {columns} />`
    ],
    [
      'cx() in the provider defaults',
      `${open}<BlocksProvider defaults={{ Button: { slotClasses: { base: cx({ 'z-50': open }) } } }}>x</BlocksProvider>`
    ],
    ['an object under `class`', `<Own item={{ class: { 'z-50': open } }} />`],
    ['a function', `${script("const c = () => ({ 'z-50': open });")}<p class={c()}>x</p>`],
    [
      'a function with a body',
      `${script("function c() {\n  return { 'z-50': open };\n}")}<p class={c()}>x</p>`
    ],
    [
      'a function that returns several',
      `${script("function ui(): { row: object } {\n  return { row: { 'z-50': open } };\n}")}<p class={ui().row}>x</p>`
    ],
    ['a property', `${script("const c = { row: { 'z-50': open } };")}<p class={c.row}>x</p>`],
    ['a prop named for one', `<Own rowClass={{ 'z-50': open }} />`],
    ['a condition that starts with a list', `<p class={{ 'z-50': ['a', 'b'].includes(at) }}>x</p>`],
    ['a condition that starts with a text', `<p class={{ 'z-50': 'open' === state }}>x</p>`],
    [
      'such a condition in cx()',
      `<Card slotClasses={{ base: cx('p-4', { 'z-50': ['a', 'b'].includes(at) }) }}>x</Card>`
    ]
  ])('%s', (_, source) => {
    expect(verdict(source)).toBe('error');
  });

  it('a key that may be a name instead is a warning', () => {
    expect(verdict(`<Card slotClasses={{ base: { 'z-50': open } }}>x</Card>`)).toBe('warning');
    expect(verdict(script("const flags = { 'z-50': open };"))).toBe('warning');
    expect(verdict(`<p class={merge('p-4', { 'z-50': open })}>x</p>`)).toBe('warning');
    const tones = script("const tones = { 'z-50': tone };");
    expect(verdict(`${tones}<p class={Object.values(tones).join(' ')}>x</p>`)).toBe('warning');
  });

  it('a key that names a text is none', () => {
    const table = script("const toneClass = { 'from-status-x': 'p-4' };");
    expect(verdict(`${table}<p class={toneClass[tone]}>x</p>`)).toBe('none');
    expect(verdict(script("tv({ variants: { at: { 'z-10': 'p-4', 'z-20': ['p-2'] } } });"))).toBe(
      'none'
    );
  });
});

describe('what is not a class for certain', () => {
  const read = (code: string): string => `${script(code)}<p class={c}>x</p>`;

  it('the argument of a function, whatever its name and wherever it stands', () => {
    for (const call of [
      "toneFor('from-status-x')",
      "toneClass('from-status-x')",
      'toneClass(`gap-${tone}`)'
    ]) {
      expect(verdict(`<p class={${call}}>x</p>`), call).toBe('warning');
      expect(verdict(`<p class={\`p-2 \${${call}}\`}>x</p>`), call).toBe('warning');
      expect(verdict(read(`const c = $derived(\`p-2 \${${call}}\`);`)), call).toBe('warning');
    }
    const rows = script('const rows = [{ id: `p-${n}` }];');
    expect(
      verdict(`${rows}{#each rows as row (row.id)}<p class={rowClass(row)}>x</p>{/each}`)
    ).toBe('none');
  });

  it('an attribute that only mentions classes', () => {
    for (const name of ['classId', 'data-class-id', 'data-class', 'classroom']) {
      expect(verdict(`<Course ${name}="p-{n}" />`), name).toBe('none');
      expect(verdict(`<Course ${name}={\`p-\${n}\`} />`), name).not.toBe('error');
    }
    expect(verdict('<Course classPrefix="p-{n}" />')).toBe('warning');
    for (const name of ['class', 'slotClasses', 'rowClass', 'rowClasses', 'rowClassName']) {
      expect(verdict(`<Course ${name}="p-{n}" />`), name).toBe('error');
    }
  });

  it('a neighbour in an object', () => {
    const object = script("const id = `p-${n}`;\nconst cls = 'p-4';\nconst row = { id, cls };");
    expect(verdict(`${object}<p id={row.id} class={row.cls}>x</p>`)).toBe('none');
    expect(
      verdict(
        `${script("const id = 'a';\nconst cls = 'z-50';\nconst row = { id, cls };")}<p class={row.cls}>x</p>`
      )
    ).toBe('error');
    expect(verdict(script('const classes = $state([]);\nclasses.push({ id: `p-${n}` });'))).toBe(
      'none'
    );
  });

  it('a value that is part of a longer name', () => {
    const status = script("let status = $state('from-status-x');");
    expect(verdict(`${status}<p class="badge badge--{status}">x</p>`)).toBe('warning');
    expect(verdict(`${status}<p class={\`badge--\${status}\`}>x</p>`)).toBe('warning');
    expect(verdict(`${status}<p class="badge {status}">x</p>`)).toBe('error');
  });

  it('a type', () => {
    expect(verdict(read("const c = (at: 'from-status-x') => tones[at];"))).toBe('none');
    expect(verdict(read("const c = (at: Tone = 'z-50') => at;"))).toBe('error');
  });

  it('but a value named like its key is at least a warning', () => {
    expect(verdict(script("const TONES = { ok: { text: 'text-surface-x' } };"))).toBe('warning');
    expect(verdict(`<Own text={open ? 'text-surface-x' : ''} />`)).toBe('warning');
    expect(verdict(script("const TONES = { ok: { text: 'from-status-x' } };"))).toBe('none');
  });
});

describe('the vocabulary: every name has a case', () => {
  const inert =
    'id for name href src key url path slug itemId sortKey imageUrl backHref iconSrc filePath pageSlug ' +
    'value label title description text type kind';
  it.each(inert.split(' '))('%s holds no class', (name) => {
    expect(verdict(`<Own ${name}={\`gap-\${n}\`} />`)).toBe('none');
    expect(verdict(`<Own ${name}Of={\`gap-\${n}\`} />`)).toBe('warning');
  });

  it('nor does a data or an ARIA attribute', () => {
    expect(verdict('<Own data-tone={`gap-${n}`} aria-details={`gap-${n}`} />')).toBe('none');
  });

  it.each([
    'document.getElementById(`gap-${n}`)',
    'localStorage.getItem(`gap-${n}`)',
    'localStorage.setItem(`gap-${n}`, value)',
    "cells.includes('z-10')",
    "cell.startsWith('z-10')",
    "seen.has('z-10')",
    "cells.get('z-10')"
  ])('%s looks up', (code) => {
    expect(verdict(script(code))).toBe('none');
    expect(verdict(script(code.replace(/\w+\(/, 'use(')))).toBe('warning');
  });

  it.each('cn cx clsx classnames classNames twMerge twJoin'.split(' '))(
    '%s takes classes',
    (fn) => {
      expect(verdict(script(`${fn}('z-50', { 'p-4': open })`))).toBe('error');
      expect(verdict(script(`${fn}({ 'z-50': open })`))).toBe('error');
    }
  );

  it.each(['tv', 'cva'])('%s takes a config of classes', (fn) => {
    expect(verdict(script(`${fn}({ slots: { base: 'z-50', label: 'p-4' } })`))).toBe('error');
    expect(verdict(script(`${fn}({ slots: { base: 'p-4', label: 'z-50' } })`))).toBe('error');
    expect(verdict(script(`${fn}({ compoundVariants: [{ at: 'z-10', class: 'p-4' }] })`))).toBe(
      'none'
    );
    expect(verdict(script(`${fn}({ compoundSlots: [{ slots: ['z-10'], class: 'p-4' }] })`))).toBe(
      'none'
    );
  });

  it.each([
    "const c = $state('z-50');",
    "const c = $state.raw('z-50');",
    "const c = $derived('z-50');",
    "let { c = $bindable('z-50') } = $props();",
    "const tones = Object.freeze({ a: 'z-50' });\nconst c = $derived(tones[tone]);",
    "const c = $derived(rows.map(() => 'z-50'));",
    "const tones = { a: 'z-50' };\nconst c = Object.values(tones);",
    "const tones = { a: 'z-50' };\nconst [[, c]] = Object.entries(tones);",
    "const c = [];\nc.push('z-50');",
    "const c = [];\nc.unshift('z-50');",
    "const c = new SvelteSet();\nc.add('z-50');"
  ])('%s hands it on', (code) => {
    expect(verdict(`${script(code)}<p class={c}>x</p>`)).toBe('error');
  });

  it.each("join(' ') trim() concat('') filter(Boolean) flat() at(0) slice(1)".split(/ (?=[a-z])/))(
    '.%s keeps it a class',
    (method) => {
      const list = script("const list = ['z-50'];");
      expect(verdict(`${list}<p class={list.${method}}>x</p>`)).toBe('error');
      expect(verdict(`${list}<p class={list.reduce(toTitle)}>x</p>`)).toBe('warning');
    }
  );
});
