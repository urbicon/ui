# Component Structure Standard

Standard file structure for all Urbicon UI components. Enables automatic documentation generation via `docs-gen` and consistent DX.

## Folder Structure

```
packages/blocks/src/lib/primitives/[ComponentName]/
├── index.ts                 # Props interface + re-exports (single source of truth)
├── [ComponentName].svelte   # Svelte 5 implementation
├── [component].variants.ts  # in-house tv() (variants) definition
└── [ComponentName].svelte.test.ts
```

A compound component adds one file per part plus a `[component].context.ts`; a
`__fixtures__/` folder holds the mount hosts its tests need. There is no
per-component `docs/` folder.

**Never import another public component's `.svelte` for a trivial embedded
control** (close ×, loading spinner, icon-only nav button) — reach for the
behaviour-only cores in `src/lib/internal/core/` and give the control a variants
slot of your own (`closeButton`, `removeButton`, …). Essential compositions stay
public-to-public but need an allowlist entry in
`packages/blocks/scripts/imports-lint.ts` (`bun run imports:lint`). Which cores
exist and what each owns:
[ARCHITECTURE.md → The internal core layer](ARCHITECTURE.md#the-internal-core-layer).

## index.ts

The props interface extends `ComponentVariants` and relevant HTML attributes. Prop order: Content → Variants → Behavior → Callbacks → Mint → Styling → Accessibility.

```typescript
import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { ComponentSlots, ComponentVariants } from './component.variants';
import type { MintProp } from '#lib/mint/index.js';

export interface ComponentNameProps
  extends ComponentVariants, Omit<HTMLAttributes<HTMLElement>, 'children'> {
  children?: Snippet;
  class?: string;
  disabled?: boolean;
  onclick?: (event: MouseEvent) => void;
  mint?: MintProp;
  'aria-label'?: string;
  id?: string;

  // === Styling === (every visible component ships all three — see COMPONENT-API-CONVENTIONS.md)
  /** Remove default tv() classes — only user-provided classes apply. */
  unstyled?: boolean;
  /** Per-slot class overrides merged with tv() styles. Keys come from the tv() config. */
  slotClasses?: Partial<Record<ComponentSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ ComponentName: {...} }}>`. */
  preset?: string;
}

export { componentVariants, type ComponentVariants } from './component.variants';
export { default as ComponentName } from './ComponentName.svelte';
```

### Omit Pattern for Divergent Prop Types

When a prop type differs from `ComponentVariants` (e.g. `error: string` instead of `boolean`), use `Omit` and redefine the prop with specific JSDoc:

```typescript
export interface CheckboxProps
  extends
    Omit<CheckboxVariants, 'error' | 'checked'>,
    Omit<HTMLInputAttributes, 'type' | 'size' | 'checked' | 'class' | 'children'> {
  /** Error message that replaces helper text and sets aria-invalid. */
  error?: string;
  /** Current checked state. Supports bind:checked. */
  checked?: boolean;
}
```

Internal variant props that are not part of the public API (e.g. `elementType`, or `messageType`, which a field computes from `error`) should also be excluded via `Omit`.

A compound subcomponent that only owns a slice of the parent's slots constrains its `slotClasses` keys from the derived `*Slots` type via `Exclude`/`Extract`/`Pick` — never a hand-written union that drifts when a slot is renamed. `AccordionItem` uses `Partial<Record<Exclude<AccordionSlots, 'base'>, string>>`; `TabItem` uses `Partial<Record<Extract<TabSlots, 'trigger' | 'icon' | 'label' | 'badge'>, string>>`.

### Compound Components: Context Interface

For compound components (ButtonGroup + Button, Menu + MenuItem), define the context interface in the parent component's `index.ts`. Context values must be reactive (getters, not snapshots):

```typescript
export interface ButtonGroupContext {
  readonly size: ComponentSize;
  readonly intent: ComponentIntent;
  registerButton: (value: string | undefined) => {
    readonly isSelected: boolean;
    onClick: () => void;
    getButtonProps: () => { role?: 'radio' | 'checkbox'; 'aria-checked'?: boolean };
  };
}
```

## ComponentName.svelte

Imports the props type from `index.ts` – no redefinition. Uses `$props()` with defaults:

```svelte
<script lang="ts">
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import type { ComponentNameProps } from './index';
  import { componentVariants, type ComponentVariants } from './component.variants';

  let {
    id: idProp,
    children,
    variant = 'filled',
    size = 'md',
    intent = 'primary',
    disabled = false,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    ...restProps
  }: ComponentNameProps = $props();

  // 🔴 IDs: never `Math.random()` — it mismatches on hydration. `$props.id()`
  // is valid only as a top-level initializer (`props_id_invalid_placement`
  // otherwise), so a component with an `id` prop takes it in two steps.
  // Details: SVELTE5-PATTERNS.md § IDs.
  const propsId = $props.id();
  const fieldId = $derived(idProp ?? `componentname-${propsId}`);

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  // One object feeds both the tv() call and `resolveSlotClasses`, so the
  // rendered classes and a prop-conditional `overrides` rule can never match
  // against different variants. The `: ComponentVariants` annotation is
  // MANDATORY — without it the string-literal ternaries widen to `string` and
  // silently stop matching the tv() keys. Which keys belong in here is a rule
  // of its own: COMPONENT-API-CONVENTIONS.md § variantProps and the house axis
  // order.
  const variantProps: ComponentVariants = $derived({
    variant,
    size,
    intent,
    disabled
  });

  const styles = $derived(componentVariants(variantProps));

  // The last argument is this component's own tv() config, and it is required:
  // it answers a key written as `undefined` with that axis's default. It must
  // be the config `styles` above was built from — nothing checks that pairing.
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'ComponentName',
      preset,
      variantProps,
      slotClassesProp,
      componentVariants.config
    )
  );
</script>

<!-- restProps spreads FIRST; the component's own attributes come after it and win.
     See COMPONENT-API-CONVENTIONS.md § restProps ordering. -->
<button
  {...restProps}
  id={fieldId}
  class={[
    'blocks-componentname',
    unstyled
      ? [slotClasses?.base, className].filter(Boolean).join(' ')
      : styles.base({ class: [slotClasses?.base, className] })
  ]}
>
  {@render children?.()}
</button>
```

The root slot folds `class` and `slotClasses.base` together (so `class` reaches the outermost element); every **other** slot reads only `slotClasses.<slot>`:

```svelte
<!-- Multi-slot pattern (e.g. Input, whose root slot is `wrapper`, not `base`) -->
<span class={unstyled ? (slotClasses?.icon ?? '') : styles.icon({ class: slotClasses?.icon })}>
  …
</span>
```

**Every declared tv-slot must be wired in the markup.** A slot that exists in `*.variants.ts` (and therefore in `ComponentSlots`) but is never rendered with `styles.<slot>(…)` / `slotClasses?.<slot>` is dead surface — it autocompletes for the consumer but silently does nothing. Typed == wired.

**IDs, in full.** `$props.id()` is the only ID source; `Math.random()` causes an SSR hydration mismatch in the consumer's app. The two-step shape above is required because the rune may appear only as a top-level initializer. The rest of the mandatory Svelte 5 patterns — reactive collections from `svelte/reactivity`, `createContext<T>()` over string keys, stable `{#each}` keys, `{@attach}` over `use:` — are in [SVELTE5-PATTERNS.md](SVELTE5-PATTERNS.md).

## component.variants.ts

Uses the in-house `tv()` engine (`#lib/utils/variants`, zero-dep) with slots, variants, and semantic design tokens (see [COMPONENT-API-CONVENTIONS.md](COMPONENT-API-CONVENTIONS.md)):

```typescript
import { tv, type SlotNames, type VariantProps } from '#lib/utils/variants.js';

export const componentVariants = tv({
  slots: {
    base: ['...']
  },
  variants: {
    variant: { filled: {}, outlined: {}, ghost: {} },
    size: { sm: {}, md: {}, lg: {} },
    intent: { primary: {}, neutral: {}, danger: {} }
  },
  defaultVariants: { variant: 'filled', size: 'md', intent: 'primary' }
});

export type ComponentVariants = VariantProps<typeof componentVariants>;
/** Slot names derived from the tv() config — single source of truth for slotClasses. */
export type ComponentSlots = SlotNames<typeof componentVariants>;
```

### Variant Interactions — axis order is semantic

The engine folds axes in declaration order and every later source strips the earlier one's Tailwind buckets — [ARCHITECTURE.md § The tv() variant engine](ARCHITECTURE.md#the-tv-variant-engine) has the pipeline, and [COMPONENT-API-CONVENTIONS.md § variantProps and the house axis order](COMPONENT-API-CONVENTIONS.md#variantprops-and-the-house-axis-order) has the order to declare them in. The authoring rules that follow when you write a config:

1. **Declare the axis that must win a shared bucket later** — follow the house order, and leave a comment where you deviate.
2. **Shared styles may live in the base slot** — any axis overrides them cleanly (`bg-surface-base` in base, `bg-transparent` in ghost).
3. **Within one class string nothing is stripped** — intentional pairings like `rounded-md rounded-t-none` stay intact.
4. **A class every reachable combination strips is dead** and fails `bun run variants:lint`. Don't leave aspirational tokens in an axis that a later axis always overrides — move them to a compound or delete them.

**Variant × Intent conflicts:** if `intent` (declared after `variant`) sets a `border-color`, it deterministically replaces the variant's border. Where a specific combination needs a different answer than the axis order gives (ghost must stay `border-transparent` under intents), use `compoundVariants` — they resolve **after** all axes:

```typescript
compoundVariants: [
  {
    variant: 'ghost',
    intent: ['success', 'warning', 'danger'],
    error: false,
    class: { base: 'border-transparent' }
  }
];
```

### Variant Distinctness

Every variant option must produce a visible difference. Empty variant definitions (`variant: { outlined: {}, filled: {} }`) are a bug. When differences are state-dependent (e.g. Checkbox unchecked vs. checked), use `compoundVariants`:

```typescript
compoundVariants: [
  { checked: false, variant: 'outlined', class: { box: 'bg-surface-base border-border-default' } },
  { checked: false, variant: 'ghost', class: { box: 'bg-transparent border-transparent' } }
];
```

### Size Progressions

Each size step must differ noticeably from adjacent sizes. Identical values for neighboring sizes (e.g. `xs` and `sm` both `w-4 h-4`) should be corrected.

### Tier-aware components

Whether your component takes a `tier` prop at all, which values it may carry and whether it reads the tier context is decided in [ARCHITECTURE.md § The tier system](ARCHITECTURE.md#the-tier-system); the prop's shape and the resolution order are in [COMPONENT-API-CONVENTIONS.md § `tier` Prop](COMPONENT-API-CONVENTIONS.md#tier-prop). What belongs here is the variants-file half — `tier` is an ordinary axis, declared first:

```ts
// componentname.variants.ts
variants: {
  tier: {
    commit: { base: 'rounded-commit' },
    modify: { base: 'rounded-modify' }
  }
}
defaultVariants: { tier: 'commit' /* or 'modify' per family */ }
```

Role model: `Toggle/toggle.variants.ts` + `Toggle.svelte` (Action family, commit default). A compound puts the resolved tier on its own context so the parts pick it up — see [`Tab/tab.context.ts`](../packages/blocks/src/lib/primitives/Tab/tab.context.ts).

## JSDoc Quality

Every prop in `index.ts` needs specific JSDoc. Generic descriptions like "Controls the visual appearance" are marked as tv-only in the playground and provide no added value.

```typescript
// Bad: generic
/** Controls the size of the component. */
size?: 'sm' | 'md' | 'lg';

// Good: specific
/** Stack direction. */
orientation?: 'horizontal' | 'vertical';

// Good: explains behavior
/** Show a clear button when the input has a value. Press Escape or click to clear. */
clearable?: boolean;

// Good: names side effects
/** Error message that replaces helper text, styles the message red, and sets aria-invalid. */
error?: string;
```

Props whose description comes exclusively from `tv()` (no JSDoc in `index.ts`) automatically show a "V" badge in the playground instead of an info tooltip.

### `@synonym`: what other libraries call it

`urbicon find` ranks by name, tags and text, so a component nobody here calls a "modal" is not
found by someone who does. `@synonym` on the `*Props` interface, beside `@tag`, adds such a name:

```typescript
/**
 * @tag overlay
 * @synonym modal
 */
export interface DialogProps {}
```

It is optional, one name per tag, singular, and a phrase counts as one name in any word order
(`@synonym alert dialog`). An empty tag or a comma in one fails `docs:gen`. It reaches the component
catalog and nothing a person reads. Use the name another library documents for the same thing, and
only when `find` does not already lead with the component; a category belongs in `@tag`, which is a
closed list. A word that describes a different component better, or none we have, stays out: a wrong
lead costs more than a miss. Where a synonym takes a phrase from the component it belongs to, that
component gets the phrase: `switch` is Toggle, so LocaleSwitcher has `@synonym language switch`.

## Example Quality (Docs.svelte)

Page content is not this document's subject — see **[DocsPageGuide.md](DocsPageGuide.md)** for
section order, the examples strategy and the accessibility section.

> This file carries no "Required Example Sections" list, and a Variants, an Intents or a Sizes
> section is not one to add back: rule 1 of the
> [Examples Strategy](DocsPageGuide.md#examples-strategy) has authors delete exactly those, and
> the pages follow it. The Playground is the variant explorer; examples are use-cases.

## docs-gen Integration

The `docs-gen` pipeline automatically extracts from this structure: props from the resolved `*Props` type with the JSDoc of each declaration, variant options + defaults from `*.variants.ts`, defaults and `$bindable` from the `$props()` pattern. Inherited DOM attributes become one line (`...HTMLAttributes`).

- **The `*Props` declaration lives in `index.ts` itself** — an `interface`, or a `type` that is a union of interfaces declared in the same `index.ts`. docs-gen looks it up in that file (`findPropsDeclaration` in `packages/docs-gen/src/extractors/typescript/PropsExtractor.ts`), so a props interface declared elsewhere and only re-exported is not found. What it references — an imported base, a type from another file, a barrel re-export — resolves across files through the package's TypeScript program.
- **A default comes from the code**: from the `$props()` destructuring where it is a literal, else from `defaultVariants` for a tv() axis, else from the `@default` tag. The tag contract is the `component-metadata` skill (`.claude/skills/component-metadata/SKILL.md`).
- **`compoundVariants` are not extracted** — the docs list each axis and its values, never a combination.
- **Type links are generated**: a prop type naming a type that the component's `index.ts` declares or type-imports links to its `#type-<Name>` anchor in the Types section, a component or `*Props` name to that component's API, Svelte and DOM/HTML types to their reference docs, and the library's token types (`ComponentIntent`, `ComponentSize`, `MintProp`) to the token pages (`getUrbiconTypeLink` in `packages/docs-gen/src/core/enrichment/APIDataGenerator.ts`). `@see` is for everything else.

In the playground, use `extractPlaygroundDocs(componentData.props)` to separate `propDocs` (hand-written descriptions) from `variantKeys` (tv-only props).
