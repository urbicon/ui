/**
 * The markup rules: correctness checks that need to know *which attribute
 * belongs to which element* — what the line-based regex rules in `rules.ts`
 * structurally cannot see. They run on the flat element
 * list from {@link scanMarkup}, scanned once per lint and shared via a tiny cache.
 *
 * What a rule says about a library component it says only where the tag is one: the
 * file's imports decide, so a third-party or project-own `<Button>` is left alone and
 * an alias (`Button as B`) is not. Without an import to go by — a snippet — a
 * curated name set stands in.
 */

import { type Token, tokenize } from './js.js';
import { type Element, innerContent, scanMarkup } from './markup.js';
import { maskHtmlComments } from './mask.js';
import { blockBodySpans } from './scope.js';
import type { Finding, Rule, Severity } from './types.js';

/**
 * Urbicon UI's component names, for scoping the AST rules. A name missing here only
 * means a missed lint (never a false positive), so lagging a new component is safe;
 * keep it roughly in sync with the catalog. Not the catalog itself (props/docs) —
 * just the names, the same kind of design-system lint-data as the token sets.
 */
export const URBICON_COMPONENTS: ReadonlySet<string> = new Set([
  // primitives
  'Accordion',
  'Alert',
  'Avatar',
  'Badge',
  'Breadcrumb',
  'Button',
  'ButtonGroup',
  'Card',
  'Checkbox',
  'Collapsible',
  'Combobox',
  'ConfirmDialog',
  'Dialog',
  'Drawer',
  'FormField',
  'Input',
  'Menu',
  'Pagination',
  'Popover',
  'Progress',
  'RadioGroup',
  'SegmentGroup',
  'Select',
  'Separator',
  'Sidebar',
  'Skeleton',
  'Slider',
  'Spinner',
  'Stepper',
  'Tab',
  'Textarea',
  'Toast',
  'Toggle',
  'Toolbar',
  'Tooltip',
  // components
  'AreaChart',
  'BarChart',
  'Calendar',
  'ChartFrame',
  'CommandPalette',
  'CompositionBar',
  'CurrencyInput',
  'DatePicker',
  'DonutChart',
  'EmptyState',
  'FileUpload',
  'LineChart',
  'LocaleSwitcher',
  'Sankey',
  'SidebarLayout',
  'Sparkline',
  'ThemeSwitcher',
  'Table'
]);

/**
 * Prop names from other component libraries (Chakra/MUI/shadcn muscle memory) that
 * Urbicon UI does not have, mapped to the real prop. Every key is verified absent
 * from every `*Props` interface in the repo, and every value is a real prop — so
 * the fix hint is always correct. (`color`/`leftIcon`/`rightIcon` are deliberately
 * absent: they ARE real props on some components, so flagging them would misfire.)
 */
const PROP_NAME_CONFUSIONS: Readonly<Record<string, string>> = {
  tone: 'intent',
  colour: 'intent',
  colorScheme: 'intent',
  isLoading: 'loading',
  isDisabled: 'disabled'
};

/**
 * String-literal value confusions, per prop. Only values that are valid in NO
 * Urbicon component go here — variant vocabularies are per-component (`solid` is a
 * real Tab variant, `default` a real one elsewhere), so a global value map is only
 * safe for values that exist nowhere. `outline` (the shadcn spelling of `outlined`)
 * is the one that qualifies. Fuller per-component value validation needs the
 * catalog's per-component props, which the linter is not given.
 */
const VALUE_CONFUSIONS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  variant: { outline: 'outlined' }
};

interface Script {
  tokens: Token[];
  /** A module script (`<script module>`), whose exports are plain JavaScript. */
  isModule: boolean;
}

interface Import {
  source: string;
  /** The exported name, `default`, or `*` for a namespace. */
  name: string;
}

interface Document {
  raw: string;
  els: Element[];
  scripts: Script[];
  /** Local name → what the file imports under it. */
  imports: Map<string, Import>;
}

function readScripts(raw: string): Script[] {
  const source = maskHtmlComments(raw);
  return blockBodySpans(source, 'script').map(([start, end]) => {
    const tag = source.slice(source.toLowerCase().lastIndexOf('<script', start), start);
    return { tokens: tokenize(raw, start, end), isModule: /\smodule\b|context\s*=/.test(tag) };
  });
}

/** `import A, { b as c } from '…'` and `import * as D from '…'`; a type import binds no component. */
function readImports(raw: string, scripts: readonly Script[]): Document['imports'] {
  const imports: Document['imports'] = new Map();
  for (const { tokens } of scripts) {
    tokens.forEach((token, at) => {
      if (token.text !== 'import' || tokens[at + 1]?.text === 'type') return;
      const from = tokens.findIndex((t, i) => i > at && t.kind === 'string');
      if (tokens[from - 1]?.text !== 'from') return;
      const { start, end } = tokens[from] as Token;
      const source = raw.slice(start + 1, end - 1);
      const clause = tokens.slice(at + 1, from - 1);
      const open = clause.findIndex((t) => t.text === '{');
      clause.forEach((t, i) => {
        if (t.kind !== 'word' || t.text === 'as' || clause[i + 1]?.text === 'as') return;
        const original = clause[i - 1]?.text === 'as' ? clause[i - 2]?.text : undefined;
        const name = original ?? (open !== -1 && i > open ? t.text : 'default');
        imports.set(t.text, { source, name });
      });
    });
  }
  return imports;
}

/** Single-entry scan cache: lintDesign runs the rules sequentially on one source. */
let cache: Document | null = null;
function scanCached(raw: string): Document {
  if (cache?.raw !== raw) {
    const scripts = readScripts(raw);
    cache = { raw, els: scanMarkup(raw), scripts, imports: readImports(raw, scripts) };
  }
  return cache;
}

/**
 * The library component a tag or an identifier names, and whether an import says so.
 * `null` for anything else, a component of the same name from elsewhere included.
 */
function libraryComponent(
  tag: string,
  imports: Document['imports']
): { name: string; imported: boolean } | null {
  const [local = '', member] = tag.split('.');
  const found = imports.get(local);
  if (!found) return URBICON_COMPONENTS.has(tag) ? { name: tag, imported: false } : null;
  if (!found.source.startsWith('@urbicon-ui/')) return null;
  return { name: (found.name === '*' ? member : found.name) ?? tag, imported: true };
}

const apiHallucination: Rule = {
  id: 'api-hallucination',
  scope: 'markup',
  severity: 'warning',
  description:
    'Component prop/value from another UI library (e.g. `tone=`, `variant="outline"`) that Urbicon UI does not have.',
  check(_lines, raw) {
    const findings: Finding[] = [];
    const { els, imports } = scanCached(raw);
    for (const el of els) {
      const component = el.isComponent ? libraryComponent(el.tag, imports) : null;
      if (!component || !URBICON_COMPONENTS.has(component.name)) continue;
      for (const attr of el.attrs) {
        const rightName = PROP_NAME_CONFUSIONS[attr.name];
        if (rightName) {
          findings.push({
            ruleId: this.id,
            severity: this.severity,
            kind: 'deterministic',
            message: `\`${el.tag}\` has no \`${attr.name}\` prop — that is another library's name.`,
            fix: `Use \`${rightName}\` instead.`,
            line: attr.line,
            match: attr.name
          });
          continue;
        }
        if (attr.kind === 'string' && attr.value !== null) {
          const right = VALUE_CONFUSIONS[attr.name]?.[attr.value];
          if (right) {
            findings.push({
              ruleId: this.id,
              severity: this.severity,
              kind: 'deterministic',
              message: `\`${attr.name}="${attr.value}"\` is not an Urbicon UI value.`,
              fix: `Use \`${attr.name}="${right}"\`.`,
              line: attr.line,
              match: `${attr.name}="${attr.value}"`
            });
          }
        }
      }
    }
    return findings;
  }
};

/** Attributes that give an interactive control its accessible name. */
const LABEL_ATTRS: ReadonlySet<string> = new Set(['aria-label', 'aria-labelledby', 'title']);
/** Controls that are commonly rendered icon-only and then forgotten a label. */
const ICON_CONTROL_TAGS: ReadonlySet<string> = new Set(['Button', 'button']);

/** Any non-whitespace text once child tags are stripped (catches visible + sr-only labels). */
function hasTextLabel(inner: string): boolean {
  return inner.replace(/<[^>]*>/g, '').trim().length > 0;
}
/** An icon child — an `<svg>`, an `<Icon>`, or any `<…Icon>` component. */
function hasIconChild(inner: string): boolean {
  return /<svg\b/i.test(inner) || /<[A-Za-z][\w.]*Icon\b/.test(inner) || /<Icon\b/.test(inner);
}

/**
 * An icon-only Button/button with no accessible name — a screen reader
 * announces nothing. Conservative: skips when a spread might carry the label, when
 * content holds a `{…}` expression (a dynamic label), when any text (visible or
 * sr-only) is present, and only fires when an actual icon child is the sole
 * content. Errs toward silence so a labelled control is never flagged.
 */
const iconButtonNoLabel: Rule = {
  id: 'icon-button-no-label',
  scope: 'markup',
  severity: 'warning',
  description: 'Icon-only Button/button with no accessible name (aria-label / title / text).',
  check(_lines, raw) {
    const findings: Finding[] = [];
    for (const el of scanCached(raw).els) {
      if (!ICON_CONTROL_TAGS.has(el.tag)) continue;
      if (el.attrs.some((a) => a.kind === 'spread')) continue; // {...rest} may carry aria-label
      const labelled = el.attrs.some(
        (a) => LABEL_ATTRS.has(a.name) && a.value !== null && a.value.trim() !== ''
      );
      if (labelled) continue;
      const inner = innerContent(raw, el);
      if (inner === null) continue; // self-closing / unbalanced — content unknown, skip
      if (inner.includes('{')) continue; // a dynamic child like {label} might be the name
      if (hasTextLabel(inner)) continue; // visible or visually-hidden text present
      if (!hasIconChild(inner)) continue; // only genuine icon-only controls
      findings.push({
        ruleId: this.id,
        severity: this.severity,
        kind: 'deterministic',
        message: `Icon-only \`<${el.tag}>\` has no accessible name — a screen reader announces nothing.`,
        fix: 'Add an `aria-label="…"` (or visually-hidden text) naming the action.',
        line: el.line
      });
    }
    return findings;
  }
};

const slotName = (el: Element): string | undefined =>
  el.attrs.find((a) => a.name === 'slot' && a.kind === 'string')?.value ?? undefined;

/** Whether a `<slot>` is the platform's: in a custom element, or in declarative shadow DOM. */
function isShadowSlot(el: Element, els: readonly Element[]): boolean {
  for (let up = el.parent; up !== null; up = up.parent) {
    if (up.tag === 'template' && up.attrs.some((a) => a.name === 'shadowrootmode')) return true;
  }
  return els.some(
    (o) => o.tag === 'svelte:options' && o.attrs.some((a) => /^(?:customElement|tag)$/.test(a.name))
  );
}

/**
 * Svelte 4 syntax. Svelte 5 still compiles all of it, and a project may keep files of
 * its own that way, so a finding is a warning — except on a component of this library,
 * whose props are callbacks and snippets: there an `on:` handler is never called and
 * content in a named slot never rendered, and neither the compiler nor the browser says
 * so. That is an error. `svelte4-consumer.svelte.test.ts` in blocks measures both,
 * `svelte4.test.ts` here asks the compiler about each form.
 */
const svelte4Syntax: Rule = {
  id: 'svelte-4-syntax',
  scope: 'markup',
  severity: 'warning',
  description:
    'Svelte 4 syntax (`export let`, `on:click`, `<slot>`, …); an error where a library component ignores it.',
  check(_lines, raw, ctx) {
    if (ctx?.plainHtml) return [];
    const { els, scripts, imports } = scanCached(raw);
    const findings: Finding[] = [];
    const report = (
      line: number,
      match: string,
      message: string,
      fix: string,
      severity: Severity = 'warning'
    ): void => {
      findings.push({
        ruleId: this.id,
        severity,
        kind: 'deterministic',
        message,
        fix,
        line,
        match
      });
    };
    const lineAt = (offset: number): number => raw.slice(0, offset).split('\n').length;
    /** The library component an element renders, `<svelte:component this={Button}>` included. */
    const rendered = (el: Element): string | null => {
      const current = el.attrs.find((a) => a.name === 'this')?.value?.trim();
      const tag = el.tag === 'svelte:component' && current ? current : el.tag;
      const component = libraryComponent(tag, imports);
      return component?.imported ? component.name : null;
    };

    for (const { tokens, isModule } of scripts) {
      const dispatcher = tokens.find((t) => t.text === 'createEventDispatcher');
      if (dispatcher && imports.get('createEventDispatcher')?.source === 'svelte') {
        report(
          lineAt(dispatcher.start),
          'createEventDispatcher',
          '`createEventDispatcher` is Svelte 4; a parent that passes a callback prop never hears it.',
          'Take the callback as a prop (`let { onselect } = $props()`) and call it.'
        );
      }
      if (isModule) continue;
      let depth = 0;
      tokens.forEach((token, i) => {
        if (/^[([{]$/.test(token.text)) depth++;
        else if (/^[)\]}]$/.test(token.text)) depth--;
        if (depth !== 0) return;
        const next = tokens[i + 1];
        if (token.text === 'export' && next?.text === 'let') {
          report(
            lineAt(token.start),
            'export let',
            '`export let` declares a prop the Svelte 4 way and keeps the component out of runes mode.',
            'Declare props with `let { … } = $props()`.'
          );
        }
        const prev = tokens[i - 1];
        const startsStatement =
          !prev || /^[;}]$/.test(prev.text) || raw.slice(prev.end, token.start).includes('\n');
        if (token.text === '$' && next?.text === ':' && startsStatement && prev?.text !== '?') {
          report(
            lineAt(token.start),
            '$:',
            '`$:` is a Svelte 4 reactive statement.',
            'Use `$derived` for a value and `$effect` for a side effect.'
          );
        }
      });
    }

    for (const el of els) {
      for (const directive of el.attrs.filter((a) => a.name.startsWith('on:'))) {
        const component = rendered(el);
        const event = directive.name.slice(3).split('|')[0] ?? '';
        report(
          directive.line,
          directive.name,
          component
            ? `\`${component}\` never calls an \`${directive.name}\` handler: it takes callbacks as props.`
            : `\`${directive.name}\` is the Svelte 4 event directive.`,
          component
            ? `Pass a prop instead: \`on${event}={…}\` for a DOM event, or the component's own callback such as \`onValueChange\`.`
            : `Use the event attribute: \`on${event}={…}\`.`,
          component ? 'error' : undefined
        );
      }

      const slot = slotName(el);
      const holder = el.parent;
      const inComponent =
        holder !== null && (holder.isComponent || /^svelte:(?:component|self)$/.test(holder.tag));
      if (el.tag === 'svelte:fragment' || (slot !== undefined && inComponent)) {
        const component =
          slot !== undefined && slot !== 'default' && holder ? rendered(holder) : null;
        const form = el.tag === 'svelte:fragment' ? '<svelte:fragment>' : `slot="${slot}"`;
        report(
          el.line,
          form,
          component
            ? `\`${component}\` does not render \`slot="${slot}"\`: it takes named content as snippets.`
            : `\`${form}\` is Svelte 4 slot content.`,
          `Pass a snippet: \`{#snippet ${slot && /^\w+$/.test(slot) ? slot : 'name'}()}…{/snippet}\`, or plain children for the default one.`,
          component ? 'error' : undefined
        );
      }
      if (el.tag === 'slot' && !isShadowSlot(el, els)) {
        report(
          el.line,
          '<slot>',
          '`<slot>` is the Svelte 4 way to render what a parent passes in.',
          'Take a snippet as a prop and render it: `{@render children?.()}`.'
        );
      }
      if (el.tag === 'svelte:component') {
        report(
          el.line,
          '<svelte:component>',
          '`<svelte:component>` is no longer needed: a component in a variable is dynamic by itself.',
          'Render the variable: `<Current />`.'
        );
      }
    }
    return findings;
  }
};

/** The markup rules, appended to the linter's RULES registry. */
export const MARKUP_RULES: Rule[] = [apiHallucination, iconButtonNoLabel, svelte4Syntax];
