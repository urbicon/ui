import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Scanner } from '@tailwindcss/oxide';
import { __unstable__loadDesignSystem, compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';
import { areVariants, INTERPOLATED_ROOTS, WORD_ROOTS } from './utilities.js';

/**
 * Tailwind is the oracle for `dynamic-class-interpolation`: a spelling is a violation
 * exactly when the class that reaches the browser is not among the ones Tailwind
 * generates from that source.
 */

const theme = readFileSync(createRequire(import.meta.url).resolve('tailwindcss/theme.css'), 'utf8');

async function generated(source: string): Promise<Set<string>> {
  const found = new Scanner({}).getCandidatesWithPositions({
    content: source,
    extension: 'svelte'
  });
  const system = await compile(`${theme}\n@tailwind utilities;`);
  const css = system.build(found.map((c) => c.candidate));
  return new Set(
    // `divide-*` and `space-*` select from inside a `:where(…)`.
    [...css.matchAll(/^\s*(?::where\()?\.((?:\\.|[^\s{:>,[])+)/gm)].map((m) =>
      (m[1] ?? '').replace(/\\(.)/g, '$1')
    )
  );
}

const reported = (source: string): string[] =>
  lintDesign(source, { skipHeuristics: true })
    .findings.filter((f) => f.ruleId === 'dynamic-class-interpolation')
    .map((f) => f.severity);

/** Attribute source → the class it renders. Every hole is a plain variable. */
const BROKEN: [attribute: string, rendered: string][] = [
  ['class="gap-{n}"', 'gap-4'],
  ['class="-mt-{n}"', '-mt-4'],
  ['class="!p-{n}"', '!p-4'],
  ['class="md:hover:p-{n}"', 'md:hover:p-4'],
  ['class="p-{n}!"', 'p-4!'],
  ['class="w-{n}/12"', 'w-5/12'],
  ['class="w-1/{n}"', 'w-1/2'],
  ['class={`p-2 py-${n}`}', 'py-4'],
  ['class="bg-{c}-500"', 'bg-red-500'],
  ['class="bg-red-{n}"', 'bg-red-500'],
  ['class="border-l-{c}"', 'border-l-black'],
  ['class="bg-black/{n}"', 'bg-black/50'],
  ['class="rounded-t-{s}"', 'rounded-t-lg'],
  ['class="p{side}-4"', 'px-4'],
  // Inside brackets.
  ['class="w-[{pct}%]"', 'w-[40%]'],
  ['class={`h-[${px}px]`}', 'h-[40px]'],
  ['class="md:w-[{pct}%]"', 'md:w-[40%]'],
  ['class="!w-[{pct}%]"', '!w-[40%]'],
  ['class="-mt-[{px}px]"', '-mt-[40px]'],
  ['class="mt-[-{px}px]"', 'mt-[-40px]'],
  ['class="w-[calc(100%-{px}px)]"', 'w-[calc(100%-40px)]'],
  ['class="grid-cols-[200px_{w}]"', 'grid-cols-[200px_1fr]'],
  ['class="bg-[var(--c-{n})]"', 'bg-[var(--c-1)]'],
  ['class="bg-(--c-{n})"', 'bg-(--c-1)'],
  ['class="text-[{s}px]/[{l}px]"', 'text-[12px]/[16px]'],
  ['class="[--w:{px}px]"', '[--w:40px]'],
  ['class="data-[state={s}]:p-4"', 'data-[state=open]:p-4'],
  ['class="[&:nth-child({n})]:p-4"', '[&:nth-child(2)]:p-4'],
  ['class="basis-[{pct}%]"', 'basis-[40%]'],
  // A variant apart from its utility.
  ['class="hover:{cls}"', 'hover:p-4'],
  ['class={`md:${cls}`}', 'md:p-4'],
  ['class="{bp}:p-4"', 'md:p-4'],
  // Concatenation.
  ["class={'gap-' + n}", 'gap-4'],
  ["class={'flex w-[' + pct + '%]'}", 'w-[40%]'],
  ["class={'hover:gap-' + n}", 'hover:gap-4']
];

/** Interpolations next to whole classes: Tailwind generates what they render. */
const WHOLE: [attribute: string, rendered: string][] = [
  ['class="w-[40%]"', 'w-[40%]'],
  ['class="p-4 {cls}"', 'p-4'],
  ['class="{cls} p-4"', 'p-4'],
  ["class=\"p-4{open ? ' flex' : ''}\"", 'p-4'],
  ["class=\"{open ? 'p-4' : 'p-2'} gap-4\"", 'p-4'],
  ['class={`${cls} gap-4`}', 'gap-4'],
  ["class={'p-4 ' + cls}", 'p-4'],
  ['class="w-(--w)" style:--w={`${pct}%`}', 'w-(--w)'],
  ["class={['p-4', n > 2 ? 'grid-cols-3' : 'grid-cols-2']}", 'grid-cols-3'],
  ["class={map[`gap-${n}`]} data-c='gap-4'", 'gap-4']
];

describe('dynamic-class-interpolation agrees with Tailwind', () => {
  it.each(BROKEN)('%s never generates %s', async (attribute, rendered) => {
    const source = `<div ${attribute}>x</div>`;
    expect([...(await generated(source))], 'generated').not.toContain(rendered);
    expect([...(await generated(`<div class="${rendered}">x</div>`))], 'control').toContain(
      rendered
    );
    expect(reported(source)).toContain('error');
  });

  it.each(WHOLE)('%s generates %s', async (attribute, rendered) => {
    const source = `<div ${attribute}>x</div>`;
    expect([...(await generated(source))]).toContain(rendered);
    expect(reported(source)).toEqual([]);
  });

  it('lists only roots Tailwind has, and none that survives the interpolation', async () => {
    const values = ['4', '1', 'red-500', 'lg', 'bold', 'in', 'tight'];
    const all = INTERPOLATED_ROOTS.flatMap((root) => values.map((value) => `${root}-${value}`));
    const real = await generated(`<div class="${all.join(' ')}">x</div>`);
    const unknown = INTERPOLATED_ROOTS.filter((r) => !values.some((v) => real.has(`${r}-${v}`)));
    expect(unknown, `not a Tailwind root: ${unknown.join(', ')}`).toEqual([]);

    const as = (severity: string): string[] =>
      INTERPOLATED_ROOTS.filter(
        (root) => reported(`<div class="${root}-{x}">x</div>`)[0] === severity
      );
    expect(as('warning').sort()).toEqual([...WORD_ROOTS].sort());
    expect(as('warning').length + as('error').length).toBe(INTERPOLATED_ROOTS.length);
  });

  it('warns where the root is a word, since another stylesheet may define the class', () => {
    const [finding] = lintDesign('<div class="slide from-{side}">x</div>').findings;
    expect(finding?.message).toContain('If a stylesheet of yours defines the `from-…` classes');
    expect(reported("<div class={'from-' + side}>x</div>")).toEqual(['warning']);
    // Neither a class nor a utility for certain: nothing to say.
    expect(reported('<script>const key = `from-${side}`;</script>')).toEqual([]);
    // The word with a value only a utility takes.
    expect(reported('<div class="from-red-{n}">x</div>')).toEqual(['error']);
    expect(reported('<div class="from-[{x}]">x</div>')).toEqual(['error']);
  });

  it('leaves a class alone that only begins like a utility with a side', () => {
    for (const own of ['h{n}-title', 'w{week}-day', 'm{month}-cell', 'top{rank}-item', 'h{n}-2']) {
      expect(reported(`<div class="${own}">x</div>`), own).toEqual([]);
    }
    for (const side of ['m{s}-auto', 'gap{axis}-4', 'border{s}-2', 'rounded{s}-[3px]']) {
      expect(reported(`<div class="${side}">x</div>`), side).toEqual(['error']);
    }
  });

  it('suggests a variable that keeps its unit', () => {
    const [finding] = lintDesign('<div class="w-[{pct}%]">x</div>').findings;
    expect(finding?.fix).toContain('style:--w="{pct}%"');
  });

  it('knows every variant Tailwind has, and reports no other prefix', async () => {
    const system = await __unstable__loadDesignSystem(`${theme}\n@tailwind utilities;`);
    const missing = system
      .getVariants()
      .flatMap((v) =>
        v.values.length > 0 ? v.values.map((value) => `${v.name}-${value}`) : v.name
      )
      .map((name) => name.replace(/^@-/, '@'))
      // `aria`, `data` and `nth` take a value and never stand alone.
      .filter((name) => !areVariants(name) && !areVariants(`${name}-[x]`));
    expect(missing, `not in the list: ${missing.join(', ')}`).toEqual([]);

    expect(reported('<div class="md:[&:hover]:{cls}">x</div>')).toEqual(['error']);
    // A project's own prefix: nothing says a stylesheet does not know it.
    expect(reported('<div class="state:{status} md:state:{status}">x</div>')).toEqual([]);
  });

  it('leaves a class alone that the file styles itself', () => {
    const styled = (css: string): string => `<div class="size-{size}">x</div><style>${css}</style>`;
    expect(reported(styled('.size-lg { width: 4rem }'))).toEqual([]);
    expect(reported(styled('.other { width: 4rem }'))).toEqual(['error']);
    expect(reported(styled('/* .size-lg { } */ .other { width: 4rem }'))).toEqual(['error']);
  });
});
