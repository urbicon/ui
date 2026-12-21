# Svelte 5 — Patterns & Anti-Patterns

Mandatory best practices for the Urbicon UI codebase. This file is the detailed reference for the short section in [`AGENTS.md`](../AGENTS.md#svelte-5--mandatory-patterns).

> **Context:** A 2026-05 review found five recurring anti-patterns (`Math.random()` IDs, `setContext('string')`, `$state(new Map())`, index keys, `class:foo`) in an otherwise fully Svelte-5-migrated codebase. All were fixed — this file prevents regressions. Source for the rules themselves: the official Svelte 5 documentation.
>
> **2026-08:** the inventory of the then 185 `$effect` in the repo measured the rules below against real SSR output. The "State sync" row had named `$derived` as the replacement but said nothing about values with **other writers** — a silence that led one issue to conclude a derivation was "architecturally impossible". It is not: deriveds are overridable as of 5.25. See "Prop-derived state" below.

## Anti-Patterns (do NOT do)

| Pattern                                                                                                               | Replacement                                                            | Severity |
| --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------- |
| `$:` reactive blocks                                                                                                  | `$derived` / `$effect`                                                 | 🔴       |
| `export let foo`                                                                                                      | `let { foo } = $props()`                                               | 🔴       |
| `$$props` / `$$restProps`                                                                                             | `let { ...rest } = $props()`                                           | 🔴       |
| `on:click={handler}`                                                                                                  | `onclick={handler}`                                                    | 🔴       |
| `Math.random()` for IDs                                                                                               | `$props.id()` (see below)                                              | 🔴       |
| `<slot />` / `$$slots` / `<svelte:fragment>`                                                                          | `{@render children()}` + snippets                                      | 🟠       |
| Stores from `svelte/store` for component state                                                                        | `class { … = $state(...) }`                                            | 🟠       |
| `setContext('string', …)` (≥ 5.40)                                                                                    | `createContext<T>()`                                                   | 🟠       |
| `$state(new Map())` / `$state(new Set())`                                                                             | `new SvelteMap(...)` / `new SvelteSet(...)` from `svelte/reactivity`   | 🟠       |
| Plain `$state` holding an object or array, or an in-place write into one (`list.push(x)`)                             | `$state.raw` + reassignment (see below)                                | 🟠       |
| Index as key in `{#each}`                                                                                             | Stable unique key (ID, ISO date, slug)                                 | 🟠       |
| State sync via `$effect` (`foo = bar` inside the effect)                                                              | `$derived` — **including when the value has other writers**, see below | 🟠       |
| `bind:this` + `$effect` only to decorate/measure an element                                                           | `{@attach …}` — no ref, no null guard, teardown built in               | 🟠       |
| `$effect` to observe an external source (listener, observer, socket)                                                  | `createSubscriber` from `svelte/reactivity`                            | 🟠       |
| `if (browser)` inside `$effect`                                                                                       | `$effect` runs client-only — the guard is redundant                    | 🟠       |
| `<svelte:component this={X}>`                                                                                         | `<X />` (Svelte 5 allows dynamic components directly)                  | 🟡       |
| `<svelte:self>`                                                                                                       | `import Self from './ThisComponent.svelte'`                            | 🟡       |
| `use:action`                                                                                                          | `{@attach …}`                                                          | 🟡       |
| `class:foo={bar}`                                                                                                     | Array/object in `class={[...]}`                                        | 🟡       |
| `{@const x = y}`                                                                                                      | `{const x = $derived(y)}` — a declaration tag (≥ 5.56)                 | 🟡       |
| `onMount + addEventListener('window', …)`                                                                             | `<svelte:window onkeydown={…}>`                                        | 🟡       |
| `onMount + matchMedia(…)`                                                                                             | `new MediaQuery('(...)')` from `svelte/reactivity`                     | 🟡       |
| `console.log($state(...))`                                                                                            | `$inspect(...)` or `$state.snapshot(...)`                              | 🟡       |
| Late-init singleton (`export const x = new ReactiveClass()`) dereferenced from another module at **module eval** time | Side effect on first use + hoisted lazy getter (see below)             | 🟠       |

The compiler enforces the table where it can. Every workspace that compiles `.svelte` forces runes mode for its own components (`compilerOptions.runes`: the packages take it from `scripts/svelte-compiler-options.ts`, the apps set it in their `vite.config.ts`; dependencies keep the compiler's inference), so `export let`, `$:`, `$$props` and the other legacy-only syntax fail to compile. `check` runs `svelte-check --fail-on-warnings`, which turns the constructs Svelte deprecates in runes mode red too: `{@const}`, `class:`, `use:`, `on:`, `<slot>`, `<svelte:fragment>`, `<svelte:component>` and `<svelte:self>`. `sveltekit-utils` runs it without the flag: the package has no `.svelte` file, and svelte-check reports "No svelte input files" as a warning.

## Positive Patterns (do!)

- `let { value = $bindable(false) } = $props()` — two-way binding with a default
- `$derived(expression)` for computed values; `$derived.by(() => …)` for multi-line computations
- `$effect(() => { …DOM…; return () => /* cleanup */; })` — use `onMount` only when the effect truly needs to run exactly once at mount time
- `<script lang="ts" generics="T extends …">` for generic components
- `Snippet<[ArgType]>` for typed snippets
- Class with a `$state` field + `get` properties for compound state (role model: `overlay-stack.svelte.ts`)
- `createContext<T>()` (≥ 5.40) — no string keys
- `<svelte:window onkeydown={…}>`, `<svelte:document>`, `<svelte:head>` for global listeners
- `<svelte:boundary failed={…} pending={…}>` for error/loading boundaries
- `untrack(() => …)` _deliberately_ against effect loops, never as a workaround for broken state

## Library-specific obligations

### IDs — `$props.id()` with the two-step pattern

`$props.id()` may **only** appear as a top-level initializer (`const foo = $props.id()`). Inside a `$props()` destructuring, a template literal, or a function call, the compiler reports `props_id_invalid_placement`.

In components with consumer-passable `id`/`name` props, the two-step pattern is therefore **always** mandatory:

```svelte
<script lang="ts">
  let { id: idProp, name: nameProp, ... }: FooProps = $props();
  const propsId = $props.id();
  const fieldId = $derived(idProp ?? `foo-${propsId}`);
  const labelId = $derived(`${fieldId}-label`);
</script>
```

Never use `Math.random()`, `Date.now()`, or a module-global `let counter = 0` for SSR-relevant IDs — otherwise the consumer gets a hydration mismatch.

### Reactive collections from `svelte/reactivity`

| Instead of                         | Use                                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `$state(new Map())`                | `import { SvelteMap } from 'svelte/reactivity'; new SvelteMap()`                                                                  |
| `$state(new Set())`                | `import { SvelteSet } from 'svelte/reactivity'; new SvelteSet()`                                                                  |
| `$state(new Date())`               | `import { SvelteDate } from 'svelte/reactivity'; new SvelteDate()`                                                                |
| `$state(new URL(...))`             | `import { SvelteURL } from 'svelte/reactivity'; new SvelteURL(...)`                                                               |
| `onMount + matchMedia(...)`        | `import { MediaQuery } from 'svelte/reactivity'; new MediaQuery('(max-width: 1023px)')` — `query.current` is a reactive `boolean` |
| `onMount + window-resize-listener` | `import { innerWidth, innerHeight } from 'svelte/reactivity/window'`                                                              |

Role models in the repo: `Tab.svelte` (`SvelteMap`), `Calendar.svelte` (`SvelteMap`), `Sidebar.svelte` + `Pagination.svelte` (`MediaQuery`, instance-local — deliberately chosen over the module-global `svelte/reactivity/window`).

### Objects and arrays in state — `$state.raw`, changed by reassignment

The packages ship uncompiled `.svelte` and `.svelte.ts`, so the consumer's compiler decides what a `$state` in them means, and Svelte 6 changes that meaning: plain `$state(…)` becomes shallow, the way `$state.raw` is today, and `$state.deep(…)` becomes the deep form ([sveltejs/svelte#19750](https://github.com/sveltejs/svelte/pull/19750)). A plain `$state` holding an object or an array therefore means one thing under Svelte 5 and another under Svelte 6. An in-place write such as `list.push(x)` or `form.value = v` re-renders under the first and silently stops re-rendering under the second.

**Rule:** a `$state` whose type admits a plain object or array is declared `$state.raw` and changed by reassignment. That includes `$state<T | null>(null)` when an object is assigned to it later.

```ts
let items = $state.raw<Item[]>([]);
items = [...items, item]; // not items.push(item)

let cells = $state.raw<string[]>(toCells(value));
cells = cells.with(i, char); // not cells[i] = char

let tooltip = $state.raw({ x: 0, y: 0, visible: false });
tooltip = { ...tooltip, visible: false }; // not tooltip.visible = false
```

Where reassignment would read worse than the write it replaces:

| The state                                      | Holds it as                                                      | Role model                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A collection written key by key                | `SvelteMap` / `SvelteSet`                                        | `translations` in `packages/i18n/src/lib/i18n/registry.svelte.ts`                   |
| A record written field by field (`bind:value`) | A class with one `$state` field per field                        | `FilterForm` in `packages/table/src/lib/features/SmartFilterBar/FilterPanel.svelte` |
| A store object with writable fields            | One signal per field behind a `get`/`set` pair, the object plain | `createTableState` in `packages/table/src/lib/stores/TableStore.svelte.ts`          |

Plain `$state` stays for primitives and for class instances that are replaced whole, never mutated (elements, a `File`, a `Date` or `Set` that is only ever reassigned): Svelte proxies only plain objects and arrays, so both compilers read those alike. A class instance that is mutated is a `SvelteDate`, `SvelteSet`, `SvelteMap` or `SvelteURL`, as the [collections table](#reactive-collections-from-sveltereactivity) above says. `$state.deep` is not used: it needs Svelte 5.63 or later in every consumer, and none of the cases above reads better with it.

`$state.raw` holds the assigned value itself — `selected === options[0]` holds, where a proxy breaks it — and pays for no proxy. It also shares that value with whoever assigned it, so a receiver whose state must not move with the caller's object copies it on the way in (`ownSort` and `ownFilters` in `packages/table/src/lib/view/view.svelte.ts` keep `view.defaults` out of reach of an edit to the live axis).

The compile-time check is upstream's planned warning on a plain `$state` given a literal object or array (step 2 of the plan in [sveltejs/svelte#19750](https://github.com/sveltejs/svelte/pull/19750)), which `check --fail-on-warnings` enforces once it ships; until then the grep under [Code smells](#code-smells-grep-targets) is the check. Svelte 5.63 has no option that compiles `$state` shallow (the plan's step 3, `experimental.explicitDeepState`, is unreleased and the compiler rejects it), so this repo's suites run deep `$state` and catch no in-place write. When Svelte 6 deprecates `$state.raw`, the declarations become plain `$state` by a rename.

### Context — `createContext<T>()`, no string keys

```ts
// foo.context.ts
import { createContext } from 'svelte';

const [getFooContext, setFooContext] = createContext<{
  selected: string;
  select: (id: string) => void;
}>(); // a third element, `has`, tells whether an ancestor set it

export { getFooContext, setFooContext };

// compound parent:
setFooContext(value);

// compound child:
const ctx = getFooContext();
```

`setContext('string-key', …)` / `getContext('string-key')` are forbidden:

1. Magic strings, no compile-time check
2. Type casts (`getContext<T>('foo')`) are unsafe
3. Refactor-hostile (rename does not propagate)

Role models: `Tab/tab.context.ts`, `Accordion/accordion.context.ts`, `Stepper/stepper.context.ts`, `RadioGroup/radioGroup.context.ts`, `SegmentGroup/segmentGroup.context.ts`, `Menu/menu.context.ts`.

#### `createContext` vs. `createOptionalContext`

`createContext<T>()` from `svelte` is the right choice **when the child makes no sense without a parent** (compound pattern). The getter throws `missing_context`, which narrows the return type — a subsequent `ctx.value` is guaranteed to be present.

`createOptionalContext<T>()` from `packages/blocks/src/lib/utils/optional-context.ts` is the right choice **when the child works both with and without a parent**. The getter returns `T | undefined` without throwing — the typical pattern for opt-in wrappers whose presence enriches behavior but is not required:

| Compound pattern (mandatory parent) | Opt-in pattern (optional parent)                      |
| ----------------------------------- | ----------------------------------------------------- |
| `Tab` → `TabItem`                   | `BlocksProvider` → any component (presets, defaults)  |
| `Accordion` → `AccordionItem`       | `IconProvider` → `Icon` (registry override)           |
| `RadioGroup` → `RadioItem`          | `ButtonGroup` → individual `Button` (selection state) |
| `Stepper` → `StepperStep`           | `Calendar` → `CalendarDay` (read-only style context)  |

```ts
// menu.context.ts — compound, throws without a parent
import { createContext } from 'svelte';
export const [getMenuContext, setMenuContext] = createContext<MenuContextValue>();

// buttonGroup.context.ts — opt-in, undefined without a parent
import { createOptionalContext } from '#lib/utils/optional-context.js';
export const [getButtonGroupContext, setButtonGroupContext] =
  createOptionalContext<ButtonGroupContextValue>();
```

Rule of thumb: **if the parent's existence already follows from the DOM structure (same file, same component family) → `createContext`. If the parent is a free-standing wrapper the consumer may omit → `createOptionalContext`.** Role models in the repo: `provider/blocks-context.ts`, `primitives/ButtonGroup/buttonGroup.context.ts`, `primitives/Menu/menu.context.ts` (parent value for nested menus), `icons/icon.context.ts`.

### Module-global singletons — avoid eval-time access across module boundaries

A module-global reactive singleton is **fine in itself** — `export const overlayStack = new OverlayStack()`, `toaster`, `mintRegistry` are role models. **One specific combination** becomes dangerous: a late-init singleton (`export const x = new ReactiveClass()`, often at the end of the module) that **another** module dereferences **during its own module eval** — typically an eager registration side effect required for SSR correctness:

```ts
// Dangerous form — i18n had exactly this (now solved by registering on first use, below):
// my-service.svelte.ts
export const svc = new ReactiveService(); // at end of module → late init

// consumer/index.ts
export const x = createThing('x'); // TOP-LEVEL → svc.register(...) during module eval
```

Under **Vite 8 / Rolldown** the bundler may split statically and dynamically imported modules into chunks such that the consumer side effect runs **before** the singleton chunk. Result (only in the **prod build in the browser**, not in `vite dev`, not in the build exit code):

- `Cannot read properties of undefined (reading 'registerPackage')` — the `const` binding is still in the TDZ/undefined, **or**
- `X is not a constructor` — the reactive class (`SvelteMap`, `ReactiveValue`) in the singleton's constructor is not yet initialized in the chunk order.

**The nuance:** singletons consumed **lazily only** (in component scripts, `$derived`, event handlers — i.e. at render time, after module eval) are safe. `overlayStack`/`toaster` are used exactly this way → not a concern. The trigger is solely **eval-time access from a foreign module**.

**Fix — take the access out of module eval.** The trigger is eval-time access, so the fix is to have none: the foreign module's side effect runs on **first use** instead, when every chunk has evaluated. Role model: `createPackageI18n` in `packages/i18n/src/lib/i18n/package-integration.ts` — a top-level `createPackageI18n(...)` builds closures and touches no registry; the registration runs in `ensureRegistered()`, called synchronously from `useTranslate()`, `t()`, `exists()`, `getLocales()` and `register()`, so the first call already resolves the real string.

The **hoisted lazy getter** (`getRegistry()` in `packages/i18n/src/lib/i18n/registry.svelte.ts`) stays, but it is **not sufficient on its own**: a function declaration is callable from module start where a `const` is in the TDZ, yet the `class` it constructs is still a TDZ binding until its statement has run — an eval-time call in a reordered chunk reaches the getter and ends in `X is not a constructor`. The **proxy facade** is optional — only needed when a value-import API (`import { x }`) must be preserved; i18n removed it along with the public singleton, and the registry is now purely internal (only `getRegistry()`):

```ts
// 1. The eval-time side effect becomes a first-use one. A top-level
//    `createThing('x')` only builds closures; nothing reaches the service until
//    a component or a call asks for it — by then every chunk has evaluated.
export function createThing(name: string) {
  let registered = false;
  const ensureRegistered = () => {
    if (registered) return;
    registered = true;
    getMyService().register(name);
  };
  return {
    t: (key: string) => {
      ensureRegistered();
      return getMyService().t(name, key);
    }
  };
}

// 2. Lazy getter as a HOISTED function declaration — callable from module start
//    (a const would be in the TDZ until its line) and defers the `new` (including
//    its inner SvelteMap/SvelteSet) to first call. Necessary, not sufficient: the
//    class it constructs is itself in the TDZ until its line, which is why step 1
//    carries the fix.
let _svc: MyService | undefined;
export function getMyService(): MyService {
  return (_svc ??= new MyService());
}

// 3. Optional proxy facade: `import { myService }` stays a value (API compat).
//    Bind methods in the get trap to the instance (internal `this`); getters
//    dispatch synchronously so a $state read in `$derived(myService.foo)` stays
//    tracked.
export const myService: MyService = new Proxy({} as MyService, {
  get(_t, p) {
    const inst = getMyService();
    const v = inst[p as keyof MyService];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(inst) : v;
  }
});
```

A characterization test **before** the rework is mandatory when the service is untested — otherwise you refactor resolution/fallback behavior blindly (role model: `packages/i18n/src/lib/i18n/registry.test.ts` + `reactivity.svelte.test.ts`).

### `{@attach}` instead of `use:`

`use:action` is deprecated in 5.x. Migration:

```svelte
<!-- Old -->
<div use:swipeable={{ onSwipeLeft }} />

<!-- New -->
<div {@attach swipeable({ onSwipeLeft })} />
```

Action definitions accordingly move from `(node, params) => { … return { destroy } }` to `(params) => (node) => { … return () => /* cleanup */ }`. Reactivity per attach is the default — restrict it deliberately with `untrack(...)` when needed.

An `$effect` that only exists to decorate or measure an element — `bind:this`, a null guard, a teardown — is an attachment written the long way. `{@attach}` drops all three: the element is the argument, so it cannot be null, and the return value _is_ the teardown. Role model: `mintAttachment` in `packages/blocks/src/lib/mint/svelte.ts`.

### Prop-derived state — `$derived` covers all four cases

**Why this matters beyond tidiness:** `$effect` never runs during SSR. Every value a component syncs in an effect is absent from the server-rendered HTML. A `$derived` is evaluated during SSR and lands in the markup.

Deriveds have been **overridable since 5.25** ([docs](https://svelte.dev/docs/svelte/$derived#Overriding-derived-values)), which is what makes them work even where a second writer exists. Assigning to a derived holds until one of its dependencies changes — then it re-seeds. That is exactly the semantics of "the prop seeds it, local interaction then owns it".

**That lifetime only exists under client codegen.** Measured in a controlled matrix (2026-08-20, Svelte 5.56.10 — [sveltejs/svelte#18681](https://github.com/sveltejs/svelte/issues/18681), repro linked there): under **server codegen** a reassigned derived is never evaluated again — the override survives every dependency change, permanently. Client codegen honours the documented discard in every context (owned and unowned, flat and chained; the per-read re-evaluation of [#15934](https://github.com/sveltejs/svelte/issues/15934)/[#15414](https://github.com/sveltejs/svelte/issues/15414) does not break it). The sharp edges: a universal `.svelte.ts` store silently has _two override semantics_ — client vs. SSR — and test setups fall into the server world unnoticed (Vitest `environment: 'node'` = server codegen; jsdom **without** `resolve.conditions: ['browser']` = client codegen but the server `svelte` entry, against which all three tests in `packages/i18n/src/lib/i18n/reactivity.svelte.test.ts` fail). **Rule:** a store that also runs under server codegen (anything that SSRs, or is tested in node) must not rely on the built-in discard for an override lifetime — especially when two states seed the _same value_, where value-based invalidation has nothing to discard on. Make the lifetime explicit instead: memoise a seed box per (epoch, seed-value) episode in a plain closure and bind the override to the box identity with `$state.raw` — see the role model below, whose comments record the two measured traps (deep `$state` proxies the box so identity comparison always fails; an unmemoised box derived dies per unowned read).

**1. Plain mirror — no other writer:**

```svelte
<!-- ❌ invisible during SSR -->
let mode = $state('client');
$effect(() => { mode = modeProp; });

<!-- ✅ -->
const mode = $derived(modeProp);
```

**2. Prop seeds a buffer that local writers take over.** Recognisable by the guard against your own feedback (`if (next !== untrack(() => local))`):

```svelte
<!-- ✅ the override holds; a new prop value re-seeds -->
let cells = $derived(toCells(value ?? ''));

function type(i: string, char: string) {
  cells = cells.with(i, char); // plain assignment — no effect, no untrack
}
```

**3. Reset on trigger** — "when X changes, put Y back":

```svelte
<!-- ❌ -->
$effect(() => { void query; selectedIndex = 0; });

<!-- ✅ arrow keys still assign to it; a new query resets it -->
let selectedIndex = $derived.by(() => { query; return 0; });
```

**4. The value lives in a shared store.** A `$state({ … })` bucket **cannot hold a derivation** — that, not carelessness, is why a provider ends up mirroring every prop in an effect. Hand the store getters instead of values. A getter reads its signals itself, so it stays reactive _and_ is visible during SSR without a `$state` around the object; a field the store also writes is a signal behind a `get`/`set` pair ([objects and arrays in state](#objects-and-arrays-in-state--stateraw-changed-by-reassignment)):

```ts
// ❌ the bucket must be filled from outside, so it needs ~14 effects
const state = $state({ mode: 'client', selectionMode: 'none' });

// ✅ nothing to fill
let showSummary = $state(false);
const state = {
  get mode() {
    return props.mode;
  },
  get selectionMode() {
    return props.selectionMode;
  },
  get showSummary() {
    return showSummary;
  },
  set showSummary(next: boolean) {
    showSummary = next;
  }
};
```

A getter-only field throws on assignment, so a field with a **second** writer (live updates, remote data) needs a real `$derived` class field rather than a hand-written `get`/`set` pair — a hand-built `override ?? prop` getter never re-seeds, while `$derived` does it for free.

**What stays an effect:** consumer callbacks, DEV validation, network/abort/timers, focus and overlay lifecycle, and latches (`hasBeenActive`, `reachedStep`) — a value with memory cannot be an expression without hiding a side effect in a getter.

### Do not rely on effect order within one flush

Under `experimental.async`, which remote functions require and Svelte 6 makes the only mode, `{#if}` and `{#each}` blocks update before the `$effect.pre` of the same flush runs, and a zero-duration outro ends, `onoutroend` included, inside that update; attribute and text updates still wait for it (measured, Svelte 5.63). So an `$effect.pre` neither sees the DOM from before a block update nor gets its cleanup in ahead of one. What works instead:

- Do the work where the change is handled: the modal surface releases its overlay-stack entry in its own `onoutroend` handler (`packages/blocks/src/lib/internal/modal-surface.svelte.ts`).
- Make what a block reads a `$derived`, which the block computes when it reads it: Popover's exit lag keeps the children mounted through the fade (`packages/blocks/src/lib/primitives/Popover/Popover.svelte`).
- Measure after the update, against a value kept current before it: ChatMessageList anchors a prepend on the content height below the viewport's top edge, recorded on every scroll, resize and list change (`packages/blocks/src/lib/components/Chat/ChatMessageList/ChatMessageList.svelte`).

`SVELTE_ASYNC=1 bun run test` compiles the packages' components in that mode, and CI runs it on every PR.

### Observing an external source — `createSubscriber`

For anything event-based outside Svelte (listeners, `ResizeObserver`, `IntersectionObserver`, sockets), `createSubscriber` turns the source into a value that components simply read — instead of every call site repeating `$effect(() => thing.observe())`:

```ts
import { createSubscriber } from 'svelte/reactivity';
import { on } from 'svelte/events';

class ScrollSpy {
  #subscribe = createSubscriber((update) => on(window, 'scroll', update, { passive: true }));

  get active() {
    this.#subscribe(); // makes the getter reactive when read in an effect/template
    return computeActive();
  }
}
```

`start` runs once no matter how many effects read the value, and its teardown runs when the last one is destroyed. `MediaQuery` from `svelte/reactivity` is the same idea, already built.

### Stable keys in `{#each}`

```svelte
<!-- ❌ Index key — breaks on reorder/insert -->
{#each items as item, i (i)}

<!-- ✅ Stable key -->
{#each items as item (item.id)}

<!-- ✅ Composite for duplicate slugs -->
{#each links as link, i (`${link.source.id}-${link.target.id}-${i}`)}

<!-- ✅ Date-based (Calendar) -->
{#each days as day (day.toISOString())}
```

Exception: purely static skeletons with `Array(count)` — here the index is semantically the correct stable key (no per-item state).

## Code smells (grep targets)

For future reviews and pre-merge checks:

```bash
# 0. Effect used as a trigger — a bare `void x;` is hand-written dependency
#    tracking, i.e. "I want to react to a change", which is a $derived (141 hits, 115 outside tests; 2026-09)
rg "^\s*void [a-zA-Z]" packages/ apps/

# 0b. Element decoration written the long way — `bind:this` ref + null guard + teardown.
#     `-U` is required: the shape spans two lines and rg is line-based, so `\s*`
#     cannot cross the newline. Without it the guard matches nothing, forever.
rg -U "\\\$effect\(\(\) => \{\s*if \([a-zA-Z]+(El|Ref|Element)" packages/

# 1. Math.random for IDs (🔴) — expect 2 hits, both utils/id.ts (a documented
#    non-component fallback plus the comment above it), not a violation
rg "Math\.random\(\)" packages/

# 2. setContext with a string key (🟠)
rg "setContext\(['\"]" packages/

# 3. Reactive Map/Set without SvelteMap/SvelteSet (🟠)
rg "\\\$state\(new (Map|Set)\(" packages/

# 3b. Plain $state holding a literal object or array (🟠) — expect 1 hit, a comment in
#     TableStore.svelte.ts. Catches a literal initializer only: `$state<T[]>(fn())`,
#     `$state<T | null>(null)` and a nested type argument (`$state<Array<T>>([])`) need a read.
rg '\$state(<[^>]*>)?\(\s*[\[{]' packages/*/src -g '!*.test.*' -g '!**/__fixtures__/**'

# 4. class:foo directives (🟡)
rg "class:[a-z][a-zA-Z]*=" packages/

# 5. Index-as-key (🟠)
rg "\(\s*i\s*\)\s*\}" packages/ -t svelte
```

## Role models in the repo

| Pattern                                                                                              | Role-model file                                                               |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Class with a `$state` field + **lazily consumed** singleton + `untrack`                              | `packages/blocks/src/lib/utils/overlay-stack.svelte.ts`                       |
| Registration on first use, never at module eval                                                      | `packages/i18n/src/lib/i18n/package-integration.ts` (`createPackageI18n`)     |
| Hoisted lazy getter (defers the `new`; not enough alone at module eval)                              | `packages/i18n/src/lib/i18n/registry.svelte.ts` (`getRegistry()`)             |
| `createContext<T>()` for compounds                                                                   | `packages/blocks/src/lib/primitives/Tab/tab.context.ts`                       |
| `SvelteMap` + reactive `$effect`                                                                     | `packages/blocks/src/lib/primitives/Tab/Tab.svelte`                           |
| `MediaQuery` from `svelte/reactivity` (instance-local, deliberately over `svelte/reactivity/window`) | `Sidebar/Sidebar.svelte`, `Pagination/Pagination.svelte`                      |
| Generic component                                                                                    | `packages/blocks/src/lib/primitives/Combobox/Combobox.svelte`                 |
| Attachment factory instead of `bind:this` + `$effect`                                                | `packages/blocks/src/lib/mint/svelte.ts` (`mintAttachment`)                   |
| `createSubscriber` for an external event source                                                      | `packages/docs/src/lib/stores/scroll-spy.svelte.ts`                           |
| Explicit override lifetime for a server-writable slot (owned/unowned/SSR-consistent)                 | `packages/table/src/lib/stores/TableStore.svelte.ts` (`createServerSlot`)     |
| `$props.id()` two-step pattern                                                                       | every primitive with an `id` prop (e.g. `Checkbox`, `RadioItem`, `FormField`) |
