# Architecture

How the Urbicon UI monorepo is put together: which packages exist, how a component gets
from a design token to rendered markup, and which decisions are load-bearing.

**New here?** Read §1 for the map, then §2 for the one path that runs through everything
else. §3–§5 are reference — come back to them when you need them.

Deeper references this document links into rather than duplicating:
[COMPONENT-FAMILIES.md](COMPONENT-FAMILIES.md) (the taxonomy that drives ARIA, tier and
border decisions) · [COMPONENT-API-CONVENTIONS.md](COMPONENT-API-CONVENTIONS.md) (props and
callbacks) · [ComponentStructureStandard.md](ComponentStructureStandard.md) (file layout) ·
[DECISIONS.md](DECISIONS.md) (conscious trade-offs).

---

## 1 · The monorepo at a glance

Urbicon UI is a vertically integrated platform: UI primitives, a data table, auth, i18n,
documentation tooling and an AI-native developer surface, all under one version and with
**zero third-party runtime dependencies** in every package that can reach a consumer's bundle.

### The package map

A solid arrow is a `peerDependency`: the consumer names that package in the install line, and
the workspace wires the same edge as a `workspace:*` devDependency for local development. A
dashed arrow is a runtime `dependency`. In a package that can reach a consumer's bundle the only
one is `i18n`, a peer of the same packages as well
([DECISIONS.md](DECISIONS.md#i18n-is-a-dependency-and-a-peer-blocks-only-a-peer) says why). The
dev-time tools have the rest: `docs-gen` (plus `glob` and `typescript`, the only third-party ones), the
`urbicon` CLI in `design`, and the unscoped `urbicon` name that forwards to it. The edges are read
off the `package.json` files; this prints them, `i18n` under both kinds:

```sh
bun -e 'for (const f of new Bun.Glob("packages/*/package.json").scanSync()) { const p = await Bun.file(f).json(); for (const k of ["dependencies", "peerDependencies"]) for (const d of Object.keys(p[k] ?? {})) if (d.startsWith("@urbicon-ui/")) console.log(`${d} → ${p.name} (${k})`) }'
```

```mermaid
graph TD
    ST[shared-types<br/><i>TS types only</i>]
    I18N[i18n<br/><i>runes-based l10n</i>]
    BL[blocks<br/><i>primitives + components</i>]
    TB[table<br/><i>data table</i>]
    AU[auth<br/><i>sessions, passkeys, push</i>]
    SKU[sveltekit-utils]
    MCP[mcp-app<br/><i>MCP-App views</i>]
    DOCS[docs<br/><i>doc-site UI kit</i>]
    DG[docs-gen<br/><i>docs from the Props types</i>]
    DE[design-engine<br/><i>linter, manifest, rubric</i>]
    DC[design-content<br/><i>knowledge bundle</i>]
    DES[design<br/><i>urbicon CLI</i>]
    URB[urbicon<br/><i>unscoped bin name</i>]
    SV[sv<br/><i>Svelte-CLI add-on</i>]

    I18N -.-> BL
    I18N -.-> TB
    I18N -.-> AU
    I18N -.-> DOCS
    BL --> TB
    BL --> AU
    BL --> DOCS
    TB --> DOCS
    ST --> DOCS
    ST -.-> DG
    DE -.-> DG
    DE -.-> DES
    DC -.-> DES
    I18N -.-> DES
    DES -.-> URB

    classDef found fill:#e8f0fe,stroke:#5b7fb9,color:#1a3a5c
    classDef lib fill:#fff3e0,stroke:#c9884a,color:#5c3a10
    classDef tool fill:#f0f0f0,stroke:#999,color:#333
    class ST,I18N found
    class BL,TB,AU,SKU,MCP,DOCS lib
    class DG,DE,DC,DES,URB,SV tool
```

### What lives where

| Package           | Does                                                                                                                                                                                                                                               | Start reading at                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `shared-types`    | Docs-tooling types (playground, docs-config, navigation) for `docs` and `docs-gen`, no runtime code                                                                                                                                                | `src/index.ts`                        |
| `i18n`            | Runes-based localization + translation audit                                                                                                                                                                                                       | `src/lib/i18n/registry.svelte.ts`     |
| `blocks`          | The primitives and components, the token system, the `tv()` engine                                                                                                                                                                                 | `src/lib/index.ts`                    |
| `table`           | Data table: sorting, filtering, grouping, selection, keyboard nav, virtualization, remote mode                                                                                                                                                     | `src/lib/stores/TableStore.svelte.ts` |
| `auth`            | JWT sessions, refresh rotation, passkeys, Web Push, notifications                                                                                                                                                                                  | `src/lib/server/index.ts`             |
| `sveltekit-utils` | SvelteKit helpers (`createCronRunner`, URL-state runes). No arrow in the map: nothing peer-depends on it, and its table-view types are a deliberate mirror guarded by a parity test rather than an import                                          | `src/lib/index.ts`                    |
| `mcp-app`         | MCP-App views: the view's bridge to its host, the server's dispatcher, its `ui://` catalog, the SDK wire check, a test host after the spec, the views' single-file build. No arrow in the map: it depends on no package here, none on it           | `src/view/index.ts`                   |
| `docs`            | Reusable documentation UI components                                                                                                                                                                                                               | `src/lib/index.ts`                    |
| `docs-gen`        | Documentation generator over the types (CLI). Private: runs from its sources here, not on npm                                                                                                                                                      | `src/cli/index.ts`                    |
| `design-engine`   | Zero-dep design linter, manifest parser, rubric                                                                                                                                                                                                    | `src/linter/index.ts`                 |
| `design-content`  | Versioned design-knowledge bundle (`content/` is a build artifact)                                                                                                                                                                                 | `src/content-loader.ts`               |
| `design`          | The `urbicon` CLI — the consumer-facing surface                                                                                                                                                                                                    | `src/cli/index.ts`                    |
| `urbicon`         | The unscoped bin name: forwards in-process to the installed `design`, so `bunx urbicon` resolves in every project                                                                                                                                  | `bin/urbicon.js`                      |
| `sv`              | Svelte-CLI community add-on: `sv add @urbicon-ui` installs `blocks` and `design`, wires the stylesheet, then hands over to `urbicon init`. No arrow in the map: the packages it writes into a consumer's `package.json` are an edge npm cannot see | `src/index.ts`                        |

Applications live in `apps/`: [`apps/docs`](../apps/docs/README.md) is the documentation
site. End-to-end suites live in `e2e/`.

### Build order

`bun run build:ts` (and `build:packages`, since 2026-08-12) runs
`scripts/build-packages.ts`, which derives **layered build order from the
`workspace:*` edges** between the packages — each layer builds in parallel,
the next starts only when the previous finished. A flat
`--filter='./packages/*'` sweep is not equivalent: it races the topology, and
a package that types against a not-yet-built neighbour (docs against blocks'
`VariantProps`, table against sveltekit-utils, …) gets its inferred exports
silently emitted as `any` — exit code 0, declaration file present, every
variant prop gone (measured 2026-07-31 and again 2026-08-12; details in the
script header).

```mermaid
graph LR
    A["layer 1<br/>shared-types, …"] --> B["layer 2<br/>i18n, design-engine, …"]
    B --> C["layer 3<br/>blocks, …"] --> D["layer 4<br/>docs, table, auth, …"]
    D --> E["docs:gen:ci<br/><i>api.ts, catalogs, llms-full</i>"]
    E --> F["apps/* build"]
```

(The concrete layers are derived, not hand-written — run the script to see
the current assignment.)

Two things bite in a fresh worktree:

- `apps/docs` is no package, so `build:packages` does not sync it. Its `check`, `test` and
  `build` scripts and `vite dev` run `svelte-kit sync` themselves; a bare `svelte-check` there,
  or `vitest`, fails on the missing `$app/tsconfig` its `tsconfig.json` extends until
  `bunx svelte-kit sync` has run. The packages that extend it are synced by
  `build:packages`: each one's `build` starts with `svelte-kit sync`.
- `apps/docs` needs both the built packages **and** a `docs:gen:all` run — every page
  imports a generated, git-ignored `./api.ts`.

---

## 2 · From token to markup

This is the single path every visible component in the library follows. Understanding it
once explains how all of them are styled.

```mermaid
graph LR
    F["foundation.css<br/><i>OKLCH palette,<br/>spacing, radii, z-index</i>"]
    S["semantic.css<br/><i>surface-*, text-*, border-*<br/>light-dark()</i>"]
    I["interaction.css<br/><i>hover/focus, durations,<br/>easings, shadows</i>"]
    T["@theme<br/><i>Tailwind utilities</i>"]
    V["*.variants.ts<br/><i>tv() config</i>"]
    R["resolveSlotClasses<br/><i>override cascade</i>"]
    D["rendered element"]

    F --> S --> I --> T --> V --> R --> D
```

### The three token layers

All in `packages/blocks/src/lib/style/`:

| Layer       | File              | Purpose                                                                                                               |
| ----------- | ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| Foundation  | `foundation.css`  | OKLCH colour palette, spacing, radii, z-index scale, breakpoints                                                      |
| Semantic    | `semantic.css`    | Context-aware tokens (`surface-*`, `text-*`, `border-*`) with automatic dark mode via the CSS `light-dark()` function |
| Interaction | `interaction.css` | Hover/focus/active states, duration tokens, easing tokens, shadow tokens                                              |

Foundation defines raw values. Semantic maps them to UI purposes and handles light/dark
switching. Interaction defines motion and visual feedback.

All tokens are registered in Tailwind 4 `@theme` blocks, so they generate utility classes
automatically (`bg-surface-base`, `text-text-primary`). Dark mode needs **no `dark:`
overrides anywhere** — `light-dark()` follows `color-scheme`. Tailwind 4 specifics:
[TailwindCaveats.md](TailwindCaveats.md).

The surface ladder (`base` / `quiet` / `subtle` / `elevated` / `overlay`) and what each
container variant means is documented in the shipped
[variant contract](../packages/blocks/docs/VARIANT-CONTRACT.md).

### The tier system

> **Canon.** This section is the one description of the tier mechanism; the border-token half
> of the contract is [VARIANT-CONTRACT § 7](../packages/blocks/docs/VARIANT-CONTRACT.md#7--border-tokens-hairline-vs-subtle).
> Other docs link here instead of restating the rules.

Radius semantics follow a three-tier model. A component picks the tier whose _semantics_
match its purpose, never a fixed pixel value — so a brand can re-tune a tier's physical
radius without touching component code.

| Tier      | Token              | Purpose                                                                                                                                                                                                         | Default geometry            |
| --------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `commit`  | `--radius-commit`  | Action surfaces — buttons, menu triggers, toolbar items, toggle tracks. Declares identity ("press me").                                                                                                         | Pill (`9999px`)             |
| `modify`  | `--radius-modify`  | Tap surfaces — inputs, selects, checkboxes, tabs. Reads as editable, not as a commit-decision.                                                                                                                  | Soft (`var(--radius-sm)`)   |
| `contain` | `--radius-contain` | Architectural surfaces — cards, dialogs, drawers, alerts, popovers, tooltips. Reads as a frame holding content. (`Sidebar` sits outside: a full-height panel flush to the viewport edge has no corner to turn.) | Subtle (`var(--radius-xs)`) |

**Two axes share the name `tier`, deliberately — same vocabulary, different values.** The
**interactive tier** (`commit | modify`) is the one that cascades, on Action, Form and
Navigation primitives. The **container tier** (`contain | bridge`) is `Card`'s alone and
does **not** read the context: a Toolbar's `commit` must not reshape a Card inside it. Every
other container is `contain` by construction and exposes no prop.

**Defaults by family:** Action `commit` · Form `modify` · Navigation per component
(SegmentGroup `commit`, Tab `modify`, Stepper `commit`) · Container `contain`.
Feedback/Ambient (Toast, Spinner, Progress, Skeleton) and Identity (Avatar) are **not**
tier-aware: a Toast pops over the page chrome and must keep its identity even where the host
page is themed `tier="modify"`, and a Spinner is a circular affordance read at a glance, which
flattening would defeat. `Badge` is the lone Feedback exception — it exposes `tier` and reads
the context, because a Badge inside a `<Toolbar tier="modify">` does want to flatten. A family
default is not the same as reading the context, and the two come apart: `Slider`,
`FormField`, `Breadcrumb` and every Container including `Card` sit on a fixed tier without
consulting it. The live roster is whatever calls `getTierContext()` — grep it in
`packages/blocks/src/lib` rather than trusting a list here. Full taxonomy:
[COMPONENT-FAMILIES.md](COMPONENT-FAMILIES.md).

**One shape sits outside the tiers: `--radius-control`, the radio indicator.** It
defaults to the same pill as `commit` but is not tied to it, because the circle is the
only thing distinguishing a radio from a checkbox — both are otherwise the same small box
with the same label, and unlike a button's pill the circle is convention with meaning
(Material, HIG and Carbon all hold it). While the two shared a token, a brand taking this
section's own invitation to flatten `--radius-commit` squared its radios into things that
read as checkboxes; all four docs liveries needed a provider override to undo it, including
the one that only softens the tier to 2px. Set `--radius-control` if you want square radios
too — that is now a decision rather than a side effect.

The **checkbox** deliberately still follows the tier. It looks like the mirror case and is
not: a squared radio is damage a theme inflicts on a control it was not aiming at, whereas
a pill-shaped checkbox is what a consumer asked for by writing `tier="commit"` — the
status-chip look for checklists.

**Context propagation.** The tier context is a context, not a component: a wrapping container
calls `setTierContext()` for all its descendants and a tier-aware primitive reads it with
`getTierContext()` (both exported from `#lib/utils`, defined in `utils/tier-context.ts`).
`Toolbar` and `ButtonGroup` are the two that set it today, and they differ: `ButtonGroup`
both sets and reads, while **`Toolbar` only sets**. Its own surface is `rounded-contain` and
its `tier` prop (default `modify`) is a propagation value — it dresses the controls inside
the strip, never the strip.

```svelte
<Toolbar tier="modify">
  <!-- now rounded-modify instead of the commit pill -->
  <Button />
  <Toggle />
</Toolbar>
```

```ts
const tierCtx = getTierContext();
const effectiveTier = $derived(tier ?? tierCtx?.tier ?? 'commit'); // or 'modify'
```

Per-instance `tier` beats context; context beats the family default.

**The bridge token.** `--radius-bridge` is the _middle_ rung — 6px by default, living in
`foundation.css` — for the two cases where `contain` is too hard and `commit` too soft:

1. **Adjacency.** A floating panel anchored to a pill (`commit`) trigger sits between the pill
   edge and the `contain`-tier surface beneath — the `Menu` panel is the canonical case.
2. **Optical size.** Radius scales with the area it turns: 2px on a 600px Card reads as a
   precise edge, the same 2px on a ~200px tile reads as a plain rectangle. A small tinted
   surface is _content_, not architecture — the `ChatMessage` bubble, `Textarea` at
   `tier="commit"` (a pill would be absurd on a multi-line field), and `Card tier="bridge"`,
   which is how a consumer says "this tile is too small for the container radius" without
   hand-setting a `rounded-*` class and splitting the contain family.

Anything that genuinely _is_ a panel, dialog or container stays on `contain`.

### The tv() variant engine

> **Canon.** The fold order below is described once, here.
> [ComponentStructureStandard.md](ComponentStructureStandard.md) links to it for the
> authoring rules that follow from it.

All variant logic runs through a **custom `tv()` engine**
(`packages/blocks/src/lib/utils/variants.ts` — `wc -l` it before you read it — a
zero-dependency replacement for `tailwind-variants`). Each component has a
`*.variants.ts` defining slots, variants, sizes, intents, compound variants and defaults.

**The conflict resolver.** The pipeline is an ordered list of sources —
`slot-base → each variant axis in declaration order → each matching compoundVariant in
array order → call-site class` — folded sequentially: every later source **strips**
conflicting Tailwind utilities from everything before it. The call-site `class` is not one
source but as many as the array has top-level elements, so the shape the components already
write — `{ class: [slotClasses?.base, className] }` — is the override ladder's last two
rungs and resolves as one.

So `slotClasses={{ box: 'rounded-full' }}` deterministically defeats a base `rounded-sm`,
and an active-state compound's `bg-neutral` defeats an outlined variant's `bg-transparent`.
**Axis and compound order are therefore semantic**: declare the axis that must win a shared
bucket later. The house axis order that follows from it, and the `variantProps` rules that
decide which axes a component may be addressed on, are in
[COMPONENT-API-CONVENTIONS.md § variantProps and the house axis order](COMPONENT-API-CONVENTIONS.md#variantprops-and-the-house-axis-order).

The resolver works on **bucket equality** — two classes conflict only if they normalize to
the same key (`bg-color`, `border-t-width`, `text-size`, `opacity`, …). Modifier prefixes
(`hover:`, `focus-visible:`, `md:`, `!`, negative sign) are part of the bucket key, so they
isolate naturally: `hover:bg-red` and `bg-blue` coexist. The modifier/base split is
bracket-aware, and arbitrary properties bucket per CSS property name (`[gap:inherit]` shares
the `gap` bucket; `[--spinner-speed:1s]` conflicts only with the same custom property).
Within a _single_ class string nothing is stripped, so intentional pairings like
`rounded-md rounded-t-none` survive.

**Directional shorthand dominance** (a subset of `twMerge`'s map): a later shorthand strips
the longhands it fully covers — `p-0` defeats an earlier `px-4`/`pl-10`, `rounded-none`
defeats `rounded-t-*`, `inset-0` defeats `top-*`, `size-8` defeats `w-*`/`h-*`. The reverse
never strips: a later `pl-2` _refines_ an earlier `p-4`.

**Fail-loud configs.** Slot-map keys are compile-checked against declared slots (a
`wrapeer` typo is a type error), and every config is validated once at module init —
unknown slot keys, unknown compound axes, undeclared `defaultVariants`, `base` + `slots`
together all **throw** with precise messages rather than degrading silently. Every resolver
exposes its config as `.config`, which is what `bun run variants:lint` replays over the
pairwise variant matrix to find dead tokens. The same run asks the Tailwind compiler which
properties each class declares and compares that against `BUCKET_PATTERNS`, in two passes
over two populations. A family the table has **no** pattern for — where both classes would
survive and the stylesheet's emit order would decide again — is asked about the classes the
library ships, so a gap in a family no component writes stays invisible until one does. A
bucket holding classes that write **different** properties is asked about Tailwind's whole
class list as well, because such a bucket strips something for nothing in every consumer
bundle whether or not this library ever writes it. Neither population subsumes the other:
`getClassList()` enumerates no arbitrary value and no variant-prefixed form, so
`stroke-[2px]` and `active:scale-95` are visible only in the shipped half.

Coverage limits and why they are deliberate: [DECISIONS.md](DECISIONS.md#the-tv-engine-is-narrower-than-tailwind-variants).

### The override cascade

> **Canon.** The cascade, the ladder, `slotClasses`, `preset`, `overrides`, theme `props` and
> `unstyled` are described once — here. [COMPONENT-API-CONVENTIONS.md](COMPONENT-API-CONVENTIONS.md) carries
> the API-surface half (which props a component must offer, how they are named and typed) and
> links back for the mechanism.

Consumers restyle components through one ordered chain, conflict-resolved per Tailwind
bucket so a later source always wins — the instance `class` prop included, which reaches
`tv()` as a source of its own rather than glued to the resolved `slotClasses` string:

```mermaid
graph LR
    A["defaults<br/>.slotClasses"] --> B["defaults<br/>.overrides[match]"]
    B --> C["preset<br/>.slotClasses"]
    C --> D["preset<br/>.overrides[match]"]
    D --> E["instance<br/>.slotClasses"]
    E --> F["instance<br/>.class"]
```

**Which rung to reach for.** Take the narrowest one that solves the problem — the narrower
rungs preserve more of the system's behaviour (dark mode, the hover/active cascade, focus
rings):

1. **`class`** — restyle one element (the one that component's `class` prop names, usually
   the root slot) on one instance.
2. **`slotClasses.<slot>`** — restyle an inner element on one instance.
3. **`preset` / `BlocksProvider` defaults** — an app-wide look for a component type: `props`
   where the look is one the library ships as a variant, size or intent, `slotClasses` for the
   rest.
4. **`overrides`** — style only one variant / intent / state; prop-conditional, which is
   what unconditional `slotClasses` cannot express.
5. **`unstyled` + `slotClasses`** — strip every default and rebuild the look.

**That numbering is blast radius, not cascade strength, and the two run opposite ways.**
Rung 1 changes the least and also **wins** the most: the instance `class` is the last source
the fold sees, so `class="py-4"` strips a `slotClasses={{ base: 'py-8' }}`, which in turn
strips a provider default. Reaching higher up the list buys reach, never precedence.

`slotClasses` (unconditional) and `presets` (opt-in, named) are registered on
`BlocksProvider`; a preset is consumed via the `preset` prop on any component:

```svelte
<BlocksProvider
  presets={{ Button: { overlay: { slotClasses: { base: 'bg-neutral-950/20 text-neutral-0' } } } }}
>
  <Button preset="overlay">Weiter</Button>
</BlocksProvider>
```

**Theme `props` decide the variant before the cascade dresses it.** A provider entry and a preset
carry a `props` key beside their classes, and it sets the component's style props where the
instance sets none: instance prop → the active preset's `props` → `defaults.<Name>.props` → the
component's own default. Everything already ranked above that own default stays above the theme —
a `TierContext` from a Toolbar or ButtonGroup, a ButtonGroup's variant on its Buttons, Badge's
neutral `tag` intent — and a theme never decides what is announced: Alert paints a theme's `intent`,
from `defaults` or from a preset alike (a `preset="error"` written at the call site included), but
takes `role="alert"` from the instance `intent` alone. Which props a theme may set at all — style yes, behaviour and state no — and
the classification behind it are
[COMPONENT-API-CONVENTIONS.md § Theme props](COMPONENT-API-CONVENTIONS.md#theme-props-style-in-the-theme-behaviour-at-the-call-site).

```svelte
<BlocksProvider
  defaults={{
    Input: { props: { variant: 'underline' } },
    Card: { props: { variant: 'outlined' } }
  }}
>
  <!-- every Input without a variant of its own is the shipped underline: 2px edge, no focus ring -->
</BlocksProvider>
```

Nothing about the class cascade changes: it runs against the props the component resolved, so an
`overrides` rule keyed on `{ variant: 'outlined' }` fires on every instance a theme made outlined
(pinned in `provider/theme-props.svelte.test.ts`). That is also why a theme default beats repainting
a variant through `overrides`: an `outlined` repainted into an underline means something else in
that theme than everywhere else, and an agent asking for `outlined` gets an underline.

Each component reads its theme under its own name, where its own default is written
(`variant = theme.variant ?? 'outlined'`, after `preset` in the destructuring), so a value it
forwards to a component it renders is that component's instance value. Two shapes follow. A
composite with a default of its own sets the forwarded prop, and the inner name does not reach it:
DatePicker's field takes `DatePicker.props.inputVariant`, not `Input.props.variant`. A composite
without one forwards `undefined` where its name sets nothing, and the inner component resolves
under its own name — NumberInput's field takes `NumberInput`'s entry, then `Input`'s, the same order
the two names' classes fold in. Either way a value is resolved once. An agent-rendered component
gets the theme the same way, which is what presets could not do (an agent never writes `preset`):
the A2UI renderers leave a style prop the payload does not name `undefined` rather than writing a
fallback of their own, which would read as an instance value.

What holds the two halves together. The type derives each component's admissible keys and values
from its own props (`ThemePropsOf` in `provider/component-slots.ts`, the same barrel query the slot
map uses), so `Card: { props: { size } }` — a key Card does not declare — does not compile. Whether
the component _reads_ a key it declares is not a type question; `provider/theme-props-sweep.svelte.test.ts` mounts
every component of the cascade registry with every value the checker says `ThemePropsOf` admits, and
requires the theme mount to render what the call-site mount renders, plus the preset rung and the
instance-beats-theme order. Its population comes from the type, so a style prop a component
declares and does not read fails it. A style prop that also sets an attribute only the call site
may decide — Alert's `intent` and its `role` — fails it too until it is an entry in
`CALL_SITE_ATTRIBUTES` (`provider/__fixtures__/theme-call-site.ts`); the sweep then compares the rest
of the markup and requires the theme mount to carry that attribute as a mount with no value does. `provider/theme-props-ssr.test.ts` repeats the first route on
the server, where a style prop destructured ahead of `preset` throws. A value that paints only
behind another prop, a real child or an opened panel is mounted with it (the sweep's `PROBES`, each
stale once the prop shows without it). What neither reaches: a name outside the package barrel —
`Table`, held by its own tests in `@urbicon-ui/table`, and a consumer's wrapper, typed open as their
slots are — and a config typed `Record<string, ComponentDefaults>`, which checks nothing; a
development build reports a `props` key that is no style prop at all, once per component.

**Conditional `overrides`** target a specific variant/intent/state — what unconditional
`slotClasses` cannot express. Each entry is a `compoundVariant`-shaped matcher; on a match
its classes join the cascade and the resolver strips the library's conflicting class:

```svelte
<BlocksProvider
  defaults={{ Badge: { overrides: [{ variant: 'outlined', class: { base: 'border' } }] } }}
>
  <!-- every outlined Badge gets a 1px border; filled / soft / dot untouched -->
</BlocksProvider>
```

Entries match the component's **effective variant props** (via `matchesCompound`), so it
is irrelevant whether `border-2` lives in a `variant` or a `compoundVariant`. Effective
means: every axis the component's own condition object **names**, at its value, or at the
config's `defaultVariants` value where it named the axis but wrote `undefined`. `string`
matches by equality, `string[]` as "one of"; multiple matching entries merge additively.

Naming is the boundary, and it is deliberately narrower than `tv()`'s own fold. `tv()` may
fill in an axis the object never mentioned, because it styles one slot call at a time; an
`overrides` rule is resolved **once per component** and applied to every slot, so an axis
the object does not carry is one the component cannot speak for. Which keys a component
therefore puts in its `variantProps`, and why an axis shared with a sibling or handed to a
single slot call stays out, is the authoring rule in
[COMPONENT-API-CONVENTIONS.md § variantProps and the house axis order](COMPONENT-API-CONVENTIONS.md#variantprops-and-the-house-axis-order).

The keys are variant **axis** names. Those are the component's public prop names wherever
it has a prop for the axis, and internal where the axis is computed rather than received
(`hasRightIcon`, `messageType`, `open`, Card's `interactive`). Both sides of a boolean axis
are addressable: `{ disabled: false }` fires on every component that names a `disabled`
axis, while a component that dims through the `disabled:` CSS variant rather than a variant
branch has no such axis and cannot be addressed on it at all.

Components resolve through the shared
`resolveSlotClasses(config, name, preset, activeProps, instanceSlotClasses, variantConfig)`,
each feeding its active `variantProps` plus its own `tv()` config — the config is what
turns the raw bag into the effective one, so `overrides` applies library-wide and means the
same thing everywhere. Not every component reaches it, and the exceptions are shapes rather
than a list: a **wrapper** calls it indirectly — it hands its name down and the component it
wraps makes the call (below); `CalendarHeader` and `FormField` read their slot classes from
elsewhere (the Calendar context, and their own prop) yet still declare a `slotClasses` prop,
so an entry under either name type-checks, narrows, and arrives nowhere; and
`PaginationItem` has no provider name of its own — it declares no `slotClasses`, and the
`preset` it does declare resolves under `Button`, for its button form only, because the
`href` form dresses its own anchor with `buttonVariants()` and resolves no cascade. Routes
A–C of `provider/provider-cascade.svelte.test.ts` pin what that leaves unaddressable. Which names exist is derived from the components themselves in
`provider/component-slots.ts`, never listed here.

The name is not always the component's own. A **compound part** — `CalendarHeader`,
`MenuItem`, `CalendarDay` — renders only inside another component and is addressed under
_that_ component's name: `defaults.Calendar.slotClasses` reaches CalendarHeader's header,
nav and title. A **wrapper** carries both names at once instead, and resolves neither
itself: it hands its name, `preset` and instance `slotClasses` down the context
(`provider/wrapper-cascade.ts`), and the component it wraps resolves that cascade under the
wrapper's name against its **own** `variantProps` — which is where the axes are, since
`tier` (off a context), `messageType` and the coerced `error` are not knowable above it at
all, and Select's `open` not in time — it is `$bindable`, so a wrapper may hold the value,
but the wrapper's own `$derived` runs before the child ever writes to it. So
`defaults.NumberInput` reaches its own stepper _and_ that field, while
`defaults.Input` reaches the field alone — both measured, and the fold order with them, by
`provider/wrapper-cascade-order.svelte.test.ts`. The `preset` travels too; resolving it
under the wrapper's name is the point, because forwarded as the inner component's own
`preset` it would style every text field (#355). Only the resolved record goes back the
other way, for a wrapper that has slots of its own: NumberInput's stepper renders as Input's
`rightIcon`, so Input has resolved by the time that snippet runs. An entry written under a
name nothing resolves as matches no lookup and is never read, with nothing reported — the
same silence a misspelt component name buys.

**Writing your own wrapper** takes the same two steps minus that context, which is internal
to the package: destructure `preset` and `slotClasses` out of the rest spread, then hand the
inner component
`slotClasses={resolveSlotClasses(config, 'YourWrapper', preset, writtenProps, slotClasses, innerVariants.config)}`
and no `preset`. `writtenProps` names the axes your wrapper can speak for — not `label`,
which the inner condition object never carries either — and `resolveSlotClasses` answers the
ones it left out from the same `innerVariants.config`. Most of what the internal path buys
the library's four wrappers is still yours to write, because a derived axis is not a
hidden one: `error: !!error` and `messageType: error ? 'error' : 'helper'` are computed from a
prop you hold, and `getTierContext()` is exported, so
`tier: tierProp ?? getTierContext()?.tier ?? 'modify'` reads the same context `Input` reads.
`DatePicker` is the worked example in this package. Two axes stay out of reach: Select's
`open` is the component's own runtime state, and `hasRightIcon` diverges in one direction —
`clearable` with a value renders a clear button, which makes the axis `true` on a field whose
wrapper passed no `rightIcon` (measured), while the wrapper's `!!rightIcon` says `false`. For
those two, put the rule under the inner component's name. Theme `props` under your wrapper's name
are read the way the library reads its own:
`const theme = useThemeProps<YourWrapperProps>('YourWrapper', () => preset)`, then
`variant = theme.variant` in the destructuring, after `preset`, forwarded to the inner component —
which resolves its own name for whatever you leave `undefined`.

The chain's last two rungs are the call site's array (above), so a library class placed in it
belongs **before** the consumer's rungs (`Button`'s `pressCueClass`), never after. The
`unstyled` branch has no `tv()` to fold through and folds the same list with
`resolveClassChain` instead. The two are separate expressions per slot, so their agreement is
a thing the sweep asserts (route G) rather than a thing the shape guarantees: a one-line edit
to either branch parts them, and only route G notices.

An element with **state slots** carries a library default _and_ a consumer entry on each,
and all of them share that one array. The order is every library state first, then the
consumer's base slot, then the consumer's states in the same order the library's are in —
never the two halves of one state folded together, which puts a library class after a
consumer rung again. So a `slotClasses.option` beats `Combobox`'s active highlight the way
it beats the base slot, and a consumer who wants the highlight back addresses
`optionActive`; and because both halves are written the same way round, `optionSelected`
outranks `optionActive` for the consumer exactly as it does for the library. Route D reports
the fold only where the state holds on the **first** element the neighbouring slot lands on —
measured, and pinned by a purpose-built fixture in the sweep, because `slotElements` keeps
that first element and reads no other. Combobox's `optionSelected` holds there; its
`optionActive` is never entered by any mount the sweep makes, by keyboard or by pointer. What
route D cannot reach is held by mounted tests instead.

`unstyled` travels the same way — by prop, never by context. A component passes it to the
blocks components it renders itself (DatePicker → Input/Popover/Calendar, ChatMessage →
Avatar/Alert/Tooltip, …), so a half-stripped widget is not a state one instance can be in.
It deliberately does **not** reach components the consumer hands in as `children` or a
snippet: that would be action at a distance from a prop written on the wrapper.
`<BlocksProvider unstyled>` is the tool for a whole subtree.

Which components that covers is measured rather than listed: route H of
`provider/provider-cascade.svelte.test.ts` mounts a component twice and requires the instance
flag to remove exactly what the provider flag removes. It answers for the markup that mount
renders and no more — measured, it is blind to a child that appears only in a state the mount
does not reach: `AvatarGroup`'s avatars (no `items`), `CalendarHeader`'s overlays and
`FileUpload`'s progress bar (both closed). That is why the roster is _also_ derived from the
source rather than read off the sweep, and why those three are listed as `ROUTE_H_BLIND` in
the sweep itself — a mount fixture that reaches the child takes a component off that list, as
`Guide`'s tour fixture did.

**What `unstyled` does not remove — stated once, here.** It drops the `tv()` pass, not every
class. Two kinds of thing survive it, and a stylesheet styling a stripped tree targets them:

1. **The component's `blocks-*` hooks.** `Button` writes `blocks-button` + `blocks-intent-*`,
   `Avatar` writes `blocks-avatar` + `blocks-intent-*`, `PaginationItem`'s anchor writes
   `blocks-intent-*` alone. Most of the library carries none, and those components really do
   reduce to the classes the consumer wrote — `Input` and `Combobox` among them.
2. **The press-cue custom property** `[--blocks-press-scale:1]`, but only while the mint is
   off — `isMintOff` is true for `undefined`, `''` and `'none'`. It therefore depends on a
   default that differs per component: `Button`'s `mint` is `'scale'`, so the property is
   absent unless a consumer turns the mint off; `PaginationItem`'s is `'none'`, so it is
   present.

Both measured cases come to two surviving classes, for different reasons — `Button` two hooks
and no press cue, `PaginationItem`'s anchor one hook plus the press cue (the sweep's C row:
2 of that anchor's 39 root classes). Do not carry a count into a prop's JSDoc; name the hooks
and link here. The structural plumbing of an embedded core survives as well —
`CoreIconButton` takes no `unstyled` prop at all.

Key files: `provider/BlocksProvider.svelte`, `provider/blocks-context.ts`,
`provider/theme-props.ts`, `utils/variants.ts`. Which props a component must expose for all of this, and how they are
named and typed: [COMPONENT-API-CONVENTIONS.md § Styling props](COMPONENT-API-CONVENTIONS.md#styling-props-class-unstyled-slotclasses-preset).

### The internal core layer

> **Canon.** The core layer is described once, here. ComponentStructureStandard and
> COMPONENT-API-CONVENTIONS each keep one sentence and a link.

Public components never import each other for trivial embedded controls — that made every
Badge ship Button's full variants matrix and every Button ship the whole Spinner (measured:
Badge −29 %, Dialog/Drawer −30 % gz after the extraction). Shared behaviour lives in
`src/lib/internal/core/` instead — four cores today:

- **`CoreSpinner`** — the spinner arc (geometry shared with the public `Spinner` via
  `spinner-geometry.ts`) plus spin animation. No role/aria: the embedding context carries
  the semantics, and a `role="status"` here would nest live regions inside Toast.
- **`CoreIconButton`** — a behaviour-only native `<button>` (required `aria-label`, disabled
  inertness, focus-visible reset). Visual identity comes entirely from the call site's
  variants slot (`removeButton`, `closeButton`, `navButton`, …); the core runs no tv()/mint
  pass, so it stays a few hundred bytes.
- **`CoreFieldMessage`** — the helper/error line under a field. Its ten consumers are the
  components that render such a line, which is not the Form family: Input, Textarea,
  Select, Combobox, Checkbox, RadioGroup, Slider, PinInput, TimeInput and `Toggle` (Action
  by family), while `FormField` — Form family, and the wrapper the name suggests — is not
  among them. It owns error-beats-helper precedence, `role="alert"` on the error arm only,
  and putting the right id on the right arm. The **label** is deliberately not extracted
  alongside it: `<label for>` vs `<span id>` behind `aria-labelledby` vs a nested label are
  dictated by how many focusable elements the field has, so unifying them would be an a11y
  regression.
- **`CoreDateGridHeader`** — the month/year navigation strip shared by `Calendar` and the
  `Planner`/`ResourceTimeline` grids. It is the one core that renders a **public** component
  (its today button carries a `Tooltip`, which has a `tv()` config of its own), so unlike the
  other three it relays `unstyled` onward.

**The cores' own plumbing sits outside the override ladder.** The few structural classes they
write — flex centring, cursor, disabled inertness — are behaviour, not an override surface,
and `unstyled` leaves them alone under either flag. What a consumer styles instead is the
host's variants slot (`removeButton`, `closeButton`, `navButton`, `spinner`), which is on the
**host's** ladder; `Button`/`Spinner` presets and provider defaults never reach inside, and
never were the documented path.

Genuine compositions (ConfirmDialog = Dialog + Buttons, Menu → Popover, DatePicker →
Calendar, PaginationItem _is a_ Button) remain public-to-public — the rule targets
fixed-configuration utility embeds, not essence. `bun run imports:lint` enforces the
boundary: every cross-component edge needs a justified allowlist entry, and stale entries
error too, so the list only shrinks deliberately. Nothing under `internal/` is exported or
documented.

---

## 3 · Cross-cutting systems

### Form-field wiring

Every form primitive (Input, Textarea, Select, Combobox, Checkbox, Toggle, RadioGroup,
Slider) routes its ARIA wiring through one hook in
`packages/blocks/src/lib/utils/use-form-field.svelte.ts`:

```ts
const propsId = $props.id();
const ff = useFormField(() => ({
  fieldId: idProp ?? `prefix-${propsId}`,
  helper,
  error,
  required,
  disabled
}));
```

```svelte
<input
  id={ff.fieldId}
  aria-invalid={ff.invalid ? 'true' : undefined}
  aria-describedby={ff.describedBy}
/>
{#if ff.errorId}<div id={ff.errorId} role="alert">{error}</div>
{:else if ff.helperId}<div id={ff.helperId}>{helper}</div>{/if}
```

The hook derives `errorId`, `helperId`, `describedBy` (error-first), `invalid`, plus
pass-through `required`/`disabled`. Helper and error are mutually exclusive — an error
suppresses the helper (Material / Carbon / Polaris convention). `fieldId` is supplied by the
caller because `$props.id()` is only valid at component top level; routing it through the
hook input keeps the hook runnable from tests.

Pure logic lives in `computeFormFieldAria()` and is unit-tested directly; the reactive
wrapper is one line of `$derived` glue. The standalone `<FormField>` uses the same hook.

### Mint (micro-interactions)

`packages/blocks/src/lib/mint/` provides opt-in micro-interactions.

- **Effects:** `scale`, `translate`, `rotate`, `glow`, `pulse`, `wiggle` (hover), `bounce`,
  `shake`, `ripple` (click) — composable via array; `composite` bundles several. `BUILTIN_MINT_NAMES`
  is the single runtime list; the `MintName` union derives from it.
- **Two behaviour models:** hover/focus **hold** the effect while the pointer (or visible
  focus) stays on the element; click/load run it once and settle on the effect's own end
  event. Held hover requires `(hover: hover)` — touch devices never stick.
- **No setup required:** unknown names demand-load the built-in set on first use;
  `registerDefaultMints()` at startup remains available for first-interaction guarantees.
- **Config is real:** `duration`/`easing`/`intensity` become per-effect inline custom
  properties (`--blocks-mint-<effect>-duration/-easing`) the stylesheet reads with the theme
  tokens as fallback.
- **Accessibility:** respects `prefers-reduced-motion` automatically
- **Usage:** `<Button mint="scale">` or `<Card mint={['scale', 'ripple']}>`

**Where a mint lands.** On the smallest interactive unit, never on a label or a container:
Checkbox's box and Toggle's track rather than the `<label>` that wraps them with their text,
the `<input>` of Input and Combobox, and each item of Tab, SegmentGroup and Menu rather than
the bar or panel around them — the group holds the `mint` prop and hands it to its items
through context. And only while there is something to operate: `Card`, `Badge` and `Avatar`
apply their mint only while interactive, and no component applies one while disabled.
`RadioItem` is the exception today: its mint lands on the `<label>` that holds indicator and
text.

All effects share one stylesheet (`mint/styles.css`, imported once by `style/index.css`).
Components apply the `blocks-mint-*` class on the affected element and never inline the
keyframes, which keeps specificity uniform: a single `.blocks-mint-scale` rule wins in
source order and consumer overrides don't have to fight per-component duplicates.

The `glow` effect reads its colour from `--blocks-mint-glow-color`, set by **intent hooks**
on the root element:

| Hook class                 | Resolves to                                          |
| -------------------------- | ---------------------------------------------------- |
| `.blocks-intent-primary`   | `color-mix(var(--color-primary) 50%, transparent)`   |
| `.blocks-intent-secondary` | `color-mix(var(--color-secondary) 50%, transparent)` |
| `.blocks-intent-success`   | `color-mix(var(--color-success) 50%, transparent)`   |
| `.blocks-intent-warning`   | `color-mix(var(--color-warning) 50%, transparent)`   |
| `.blocks-intent-danger`    | `color-mix(var(--color-danger) 50%, transparent)`    |
| `.blocks-intent-neutral`   | `color-mix(var(--color-neutral) 40%, transparent)`   |
| _no hook_                  | primary (the `:root` default)                        |

Components that propagate `intent` to their root attach the matching class; the glow picks
up the right colour via the cascade with no per-component `box-shadow`. **Do not** redefine
`--blocks-mint-glow-color` in component-local variants — that re-introduces the duplication
these central tokens replaced.

### Overlay motion

The **modal/panel overlays** (Dialog, Drawer, ConfirmDialog, Toast) share one
Svelte-transition-driven contract. Tokens live in `style/interaction.css`, mirrored as JS
constants in `utils/overlay-tokens.ts`:

| Custom property                            | Default                          | Purpose                                              |
| ------------------------------------------ | -------------------------------- | ---------------------------------------------------- |
| `--blocks-overlay-enter-duration`          | `200ms`                          | Panel enter                                          |
| `--blocks-overlay-exit-duration`           | `180ms`                          | Panel exit                                           |
| `--blocks-overlay-backdrop-enter-duration` | `200ms`                          | Backdrop fade-in                                     |
| `--blocks-overlay-backdrop-exit-duration`  | `180ms`                          | Backdrop fade-out                                    |
| `--blocks-overlay-easing`                  | `cubic-bezier(0.83, 0, 0.17, 1)` | Shared easing                                        |
| `--blocks-overlay-panel-scale-start`       | `0.96`                           | Scale-in start (1 disables)                          |
| `--blocks-overlay-panel-fly-distance`      | `320px`                          | Fly-in distance along the placement axis             |
| `--blocks-overlay-backdrop-blur`           | `8px`                            | Backdrop `backdrop-filter` (Dialog, Drawer, Sidebar) |

`prefers-reduced-motion: reduce` collapses every duration to `1ms`, scale to `1` and
fly-distance to `0px` in a single media-query block — components never check the query
themselves.

Svelte transitions need numeric inputs, so components call `getOverlayMotion(override?)`
rather than hard-coding numbers. It resolves the live CSS values via `getComputedStyle`,
parses ms/s/px, and falls back to the JS defaults on the server.

### Press cue

One more motion token sits outside that family, in the same file:

| Custom property        | Default | Purpose                                    |
| ---------------------- | ------- | ------------------------------------------ |
| `--blocks-press-scale` | `0.98`  | How far a held control dips (`1` disables) |

Read by Button (its `active:` cue and its modelled `pressed` state), Badge's remove
control and the Drawer / Dialog close buttons — the same ghost-Button fold. Three things
set it: the theme, the reduced-motion block (to `1`, alongside the overlay scale), and
Button itself, which writes `1` on an element whose `mint` is off so `mint="none"` also
means "does not move". Only the movement goes either way; the paired `active:shadow-*`
step keeps reporting the press, which matters on the flat variants that have no fill to
darken. Interactive Badge/Avatar (`0.95`) and Table rows (`0.995`) are separate gestures
and stay literals.

The **anchored, native-popover surfaces** deliberately do _not_ run Svelte transitions —
their show/hide is owned by `showPopover()`/`hidePopover()` and native light dismiss, which
no JS transition can animate. They run CSS-native motion on faster token pairs, both
defaulting through `--blocks-duration-fast`:

- **Tooltip** — `--blocks-tooltip-duration` / `-easing`, opacity fade.
- **Popover** (and Menu / DatePicker through it) — `--blocks-popover-duration` / `-easing`,
  fade + scale. `@starting-style` supplies the enter before-state,
  `transition-behavior: allow-discrete` on `display`/`overlay` keeps the exit painted
  through the native hide, and the component lags its children-teardown to the computed
  duration. The panel stamps `data-state="open" | "closed"` as the styling hook.

**Don't** hard-code 200/250 ms or panel-scale numbers in a new overlay. A new modal overlay
picks up the `--blocks-overlay-*` tokens; a new anchored surface follows the Popover
mechanism. In neither case mint parallel tokens. A new `<dialog>`-based modal also takes its
lifecycle and dismiss policy from `createModalSurface`
(`packages/blocks/src/lib/internal/modal-surface.svelte.ts`) — open/outro, scroll lock, focus
return, Escape ownership, the overlay stack — the way Dialog and Drawer do, instead of
writing its own.

### i18n

Runes-based internationalization in `packages/i18n/`, a dependency of `blocks`, `table`, `auth`
and `docs`. A consumer imports the provider and the hooks from it directly.

- **SSR-correct:** the active locale lives in a request-scoped **context**
  (`<I18nProvider>` / `provideI18n`), not a module-global singleton — concurrent SSR
  requests with different locales don't leak. Static translation data stays module-global.
- **Package-based:** each package registers its own namespaced keys via `createPackageI18n`
  and exports a `use<Package>I18n()` hook.
- **Read-tolerant, write-strict:** reading without a provider resolves the base locale
  (`en`, SSR-safe); `setLocale` without a provider throws.
- **Type-safe:** literal key + param inference through the generic factory — typos are
  compile errors.
- **Authored as TS `as const`**, not JSON, so literal types flow into inference with no
  codegen step.
- **Plurals via `Intl.PluralRules`** (per-locale CLDR categories, cached), not a bundled
  ICU runtime.
- **Code-splitting:** non-base locales register as dynamic-import loaders. **blocks ships
  this way** — `en` eager, `de` lazy — so English-only apps don't bundle the `de` catalog.
  Because the provider loads lazy chunks in a client-only `$effect`, a server-rendered
  non-base app renders the fallback until hydration; register the bundle eagerly at server
  start to make it SSR-present.
- **Translation audit:** data-level `auditTranslations` plus a dev-only
  `@urbicon-ui/i18n/audit` source scanner, fronted by `urbicon i18n` and `bun run i18n:check`.
  `auditPackage` audits a package from the `source` it carries — bundles, lazy ones loaded,
  and base locale — so a test cannot name a different base.

The deliberate trade-off: a **runtime registry** (not a Paraglide-style compiler) keeps
translations reactive and SSR-context-scoped at the cost of full tree-shaking — acceptable
for a component library where locale data is small.

Locales: `en`, `de` (data); `fr`/`es`/`it`/`nl` declared. Server-side resolution via
`resolveLocale(request)`. Full reference: [`packages/i18n/README.md`](../packages/i18n/README.md).

### Date & planning infrastructure

Calendar, `Planner<T>` and `ResourceTimeline<T>` share a headless date-grid core.
`packages/blocks/src/lib/internal/date-grid/` holds the `DateGridController`, its context,
the keyboard model, the span packer and `DateGridScaffold` — deliberately **not** exported:
three in-repo consumers don't yet justify the API-stability cost, and a re-export is a
one-line `package.json` change if that ever shifts.

Pure date math lives in `packages/blocks/src/lib/date/` (`geometry`, `range`, `compare`,
`format`) and **is** public via the `./date` subpath export.

`Planner<T>` is the generic planning-board component built on that core — event type is
caller-supplied (`T`, not a fixed `CalendarEvent`), view-parametrised — and the only caller of
`DateGridScaffold`, which covers the cell-based views (month 6×7, week, range). Calendar shares
the `DateGridController` and `handleDateGridKeydown`, keeps a context of its own
(`calendar.context.ts`), and draws its own grid in `CalendarGrid.svelte`, by design: the
scaffold makes its own `role="gridcell"` element the interactive one (roving `tabindex`, click,
keyboard) and renders the caller's `cell` snippet inside it, while Calendar's `CalendarDay` is
itself an interactive `<button role="gridcell">` with its own popover, drag target and
`dayState` styling. On the scaffold every day would carry the gridcell role twice, or the
scaffold would have to absorb Calendar's specifics.

`ResourceTimeline<T>` is the third consumer and the one with a second axis: one lane per
resource against a day window, items drawn as bars over an inclusive `[start, end]` day
range. It takes the controller's navigation, bounds and today handling but **not**
`DateGridScaffold` or `handleDateGridKeydown` — that grid's vertical axis is the week
(`ArrowUp` = −7 days), and here it is the lane, so the two keyboard models cannot be
merged. What it does share is `pack-spans.ts`, the greedy first-fit row packer lifted out
of `calendar.engine.ts`: one packer now stacks both Calendar's month bars and the
timeline's lane bars.

Its `month`, `quarter` and `year` views have no cells and are not a grid. The internal
`ResourceTimelineScale` draws them as lists of buttons, placed in percent, from the same
lanes. Which row a label beside its mark takes depends on pixels, so it measures them and
hands the packer pixels instead of days.

**The facades share a vocabulary, not just an engine** (#191, 2026-08-12). Two public
types live in `date-grid.types.ts` and are re-exported by every surface that speaks them:
`DateRange` (the inclusive start/end pair) and `DateCategory` (the colour bucket behind
bars, dots and legends). They replaced six twins — `DateGridRange`, Calendar's
`DateRange`, `PlannerRange` and an inline `{ start; end }` on the one side,
`CalendarEventCategory` and `TimelineCategory` on the other — differing in which component
had declared them and, on Calendar's category, in an `icon` no legend ever rendered;
moving categories from a Calendar to a Timeline mapped a type onto itself. The `icon` did
not survive the merge rather than spreading to a second surface.

The small toolbar twinned the same way — 35 lines of markup in each of the two headers,
plus four byte-identical `tv()` slots and their three size steps — and is now
one internal core (`CoreDateGridHeader`) over one shared slot table
(`internal/core/date-grid-header-slots.ts`), spread into each surface's own `tv()` config
so the slots stay part of its public `slotClasses`. `CalendarHeader` stays its own: it
carries a month picker, a view switcher and a narrow-viewport grid, names its title slot
`title` rather than `headerTitle`, and resolves slots with a second `extra` argument the
core's resolver does not take.

What is deliberately **not** unified is the data vocabulary: `events`/`CalendarEvent`,
`items`/`getDate`, `items`/`getResourceId`+`getRange`. Those differ because the data models
do (see [COMPONENT-DECISION-MATRICES.md](COMPONENT-DECISION-MATRICES.md) → Date Surfaces),
and the accessor props are what carries one array onto a second surface without a
conversion step.

---

## 4 · The packages in profile

Each package's own README is the authoritative reference; these are orientation notes.

### `blocks`

The primitives and components, the token system, the `tv()` engine, the Mint system, the
icon set (363 icons) and the provider. Everything in §2 lives here.

Icons are tree-shaking-sensitive: **never call `getIcon('name')` inside a component** — the
dynamic key drags the whole set into the consumer bundle. Use `resolveIcon('name', NameIconDefault)`
with a direct import (`<Icon name="…" />` is the lone exception). See
[ICON-DESIGN.md](ICON-DESIGN.md).

### `table`

Feature-rich data table: smart filtering, grouping, summaries, search highlighting, column
visibility and reordering, persistence, virtualization, live updates, and responsive
desktop/mobile views.

All data processing is a reactive `$derived` chain in `TableStore.svelte.ts`:

```
items → filteredItems → sortedItems → grouped → paginatedItems
```

Each stage depends on the previous one plus the relevant state (search term, active
filters, sort column, group key, page).

**View state (v8).** The six axes that decide _which_ rows are shown — search, sort, page,
pageSize, filters, groupBy — live in one consumer-constructed `TableView` under a single
name scheme, resolved against its `defaults` at construction (SSR-safe, no effects). Where
they live is decided by bindings applied to that object, not by props of the table:
`bindViewToUrl` (in `sveltekit-utils`, needs `$app`) and `bindViewToStorage` (here,
Kit-free). Precedence comes from phases, not from registration order: defaults → URL (at
init, synchronously, SSR included) → storage (after hydration); at runtime only the URL
applies, storage only writes, and an axis is stored when its last change came from the
reader. Preferences (column visibility and order, summaries, opt-in selection) are a
separate channel — the `prefs` prop — and never enter the URL.

**Who processes the rows.** The data source is one union (`source`), and every variant
carries a `processing` tag: `{ processing: 'client', items, … }` when the table sorts,
filters and pages in the browser, `{ processing: 'server', items, total, … }` when your
backend does that work and you fetch each page, `{ processing: 'server', query }` when it
does that work and the table drives the fetch. The tag is required on all three because it
decides where the reader's sort headers act; the invalid combinations of the old
`mode`/`queryFn`/`loading` props are not expressible. In server mode the derived chain passes `state.items` through unchanged and
`totalPages` comes from the source's `total`. The managed path fetches, aborts superseded
requests and owns loading/error; `observeView(view, cb)` is the observer channel for
consumers who want view changes without a URL.

**How the rows render.** Two layouts behind one container query (the `cardsBelow` axis):
the desktop grid, and below the step a card list — a container query, not a media query, so
a table in a narrow column gets cards without the page being narrow. The desktop grid is a
single `<table>`: one `<colgroup>` sizes the tracks once for the header, the rows and the
totals, which render as a `<tfoot>`. Virtualization keeps that shape — the same one table
inside a scroll box of `virtualHeight`, the rendered window carried by two `aria-hidden`
spacer rows, `<thead>` and `<tfoot>` pinned to the box's edges. It was three independent
tables until v8.10.0, and that cost three column models: a reserved scrollbar gutter
narrowed only the body, so every proportional column drifted against its header.

Scroll models (page-relative sticky pinning vs. contained scroll):
[STICKY-PINNING.md](STICKY-PINNING.md). Upgrading from v7:
[MIGRATION-V8.md](MIGRATION-V8.md); breaking changes since:
[MIGRATION-TABLE.md](MIGRATION-TABLE.md).

### `auth`

Authentication, user management and notifications for SvelteKit without a third-party
dependency — all crypto via the Web Crypto API.

**Server** (`@urbicon-ui/auth/server`): JWT (HMAC-SHA256), PBKDF2 hashing, CSRF,
rate-limiting, security headers; handler factories for login/logout/register/
forgot-reset-password/verify-email/refresh; `createAuthHandle()` for session hydration,
route guards and transparent refresh-token rotation (15-min access + 30-day rotating
refresh cookies, token families, reuse detection); WebAuthn/passkeys (CBOR decoder, ECDSA
P-256 + RSA, FIDO2 Level 2); Web Push (ECDH + HKDF + AES-128-GCM, RFC 8291/8292/8188, VAPID
signing); an adapter pattern for repositories with a Prisma adapter shipped; pluggable
stores for challenges, rate limits and refresh tokens.

**Client** (`@urbicon-ui/auth`): blocks-based UI components, Svelte 5 runes stores
(`createAuthStore()`, `createNotificationStore()`), service-worker helpers.

Full reference incl. consumer integration and known security limitations:
[AUTH.md](AUTH.md).

### `docs-gen`

See §5.

### `design`, `design-content`, `design-engine`

The `urbicon` CLI is the **consumer-facing surface** — one dev-dependency with
version-pinned knowledge. Which command serves what:
[AI-NATIVE-DX.md § The `urbicon` CLI](AI-NATIVE-DX.md#the-urbicon-cli).

`design-engine` is the zero-dep linter, manifest parser and rubric; `design-content` is the
versioned knowledge bundle the CLI reads.

---

## 5 · Tooling & pipelines

### The docs-gen pipeline

Extraction of component metadata into every documentation channel. The `*Props` type in each
`index.ts` is the single source of truth: the resolved type says which props there are, its JSDoc
what they mean, and the component's `$props()` pattern which defaults apply.

```mermaid
graph LR
    SRC["index.ts<br/><i>*Props JSDoc</i>"] --> DISC[Discovery]
    VAR["*.variants.ts<br/><i>tv() config</i>"] --> DISC
    DISC --> EXT[Extraction<br/><i>TS checker</i>]
    EXT --> ENR[Enrichment<br/><i>cross-refs, stats</i>]
    ENR --> GEN[Generation]
    GEN --> A["api.ts<br/>per component"]
    GEN --> B["llm.txt tree<br/>llms-full.txt"]
    GEN --> C["component catalog<br/>design-content"]
    GEN --> D["docs site pages"]
```

**Program-backed extraction.** Every `ConfigurationFactory` preset carries
`input.typescript.configPath`; a shared TypeScript program per package resolves imported props
bases (`extends Omit<InputProps, …>`), type-only imports and their transitive references
from the **sources** — never `dist/`, never `node_modules`. A set-but-broken `configPath`
aborts the run (fail-loud; run `svelte-kit sync` first in a fresh tree); an unset one is the
documented single-file fallback for tests. The same program names what a package exports, which
decides the import lines and the parts (`TabItem`) an entry documents beside its component.

**The `:all` trap.** Run `bun run docs:gen:all`, **not** a per-target `docs:gen:<target>` —
only the `:all` run performs the final assembly that rebuilds `llms-full.txt` and the
component catalog. A per-target run writes only that scope's outputs.

Generated outputs (`**/api.ts`, `llms-full.txt`, `static/**/_catalog.json`, `apps/docs/static/mcp/`)
are **git-ignored** and rebuilt by `bun run build`. `llms.txt` (root and `apps/docs/static/`)
is generated from the component catalog too, but tracked: `llms:check` (`git diff --exit-code`
after `build:ts`) fails the gates job when a commit skipped `docs:gen`.

Components may provide a `docs.svelte` with custom content and a `docsConfig` export.
What extraction expects of a component's files:
[ComponentStructureStandard.md § docs-gen Integration](ComponentStructureStandard.md#docs-gen-integration).

### The lint gates

> **Canon.** What each gate catches is listed once, here. Which gates a PR must pass, and in
> which job, is `.github/workflows/ci.yml`; how to run one is AGENTS.md § Commands.

Beyond Biome and `svelte-check`, the repo runs purpose-built gates. Each exists because the
failure it catches was silent:

| Gate                              | Catches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fmt:check`                       | A tracked `.svelte` or `.md` file that is not `bun fmt` output — and a `bun fmt` that has stopped sorting Tailwind classes                                                                                                                                                                                                                                                                                                                                                                   |
| `variants:lint`                   | Over every tv() config: dead tokens (stripped by the fold in every reachable combination); classes Tailwind emits no CSS for, by unknown theme key and asked of the compiler itself; a class no `BUCKET_PATTERNS` entry matches, and a bucket whose classes declare different properties; an arbitrary transition list omitting a discrete `scale`/`translate`/`rotate` (not `transform` in Tailwind 4); a `hover:` fill naming a reading surface; a base intent token used as a text colour |
| `livery:check`                    | The generated livery shim stale against `semantic.css`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `tokens:reference:check`          | The generated module behind `urbicon css-reference` stale against `semantic.css` or `foundation.css`                                                                                                                                                                                                                                                                                                                                                                                         |
| `imports:lint`                    | Cross-component imports outside the allowlist — and stale allowlist entries                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `icons:lint`                      | Icon geometry contract, 0.5-grid, radius scale, registry integrity, documented icon counts                                                                                                                                                                                                                                                                                                                                                                                                   |
| `i18n:check`                      | Unused / used-but-undefined keys, hardcoded strings in `blocks`, `table` and `docs` (advisory findings do not fail). `auth` keeps its own locale system; its oracle is `translations.parity.test.ts` plus `satisfies AuthLocale`                                                                                                                                                                                                                                                             |
| `docs:refs:check`                 | A reference in AGENTS.md, `docs/*.md` or a skill that no longer resolves — a `bun run` script, a path, a `file.ts:line` pointer, an `UPPER_SNAKE` constant, a `#anchor`; a tracked file naming a path below a private directory; AGENTS.md over its word budget. Existence only                                                                                                                                                                                                              |
| `types:guard`                     | A published `*.variants.d.ts` typed `any`, because its package was built before one it types against                                                                                                                                                                                                                                                                                                                                                                                         |
| `a2ui:axes:check`                 | The generated A2UI axes module stale against the component catalog                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `llms:check`                      | A tracked `llms.txt` (root or `apps/docs/static/`) that differs from what `docs:gen` writes                                                                                                                                                                                                                                                                                                                                                                                                  |
| `summary:lint`                    | Component `@summary` budget                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `registry:lint`                   | A docs page missing from any of its three hand-maintained registration points                                                                                                                                                                                                                                                                                                                                                                                                                |
| `playgrounds:lint`                | Playground snippets and the knob-hint budget                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `refsections:lint`                | A component page that does not render `<ReferenceSections {componentData} />` — presence only                                                                                                                                                                                                                                                                                                                                                                                                |
| `examples:budget`                 | A component page outside the 2–4 `<CodeExample>` budget of [DocsPageGuide.md](DocsPageGuide.md)                                                                                                                                                                                                                                                                                                                                                                                              |
| `urbicon validate`                | The design linter the library ships, over the repo's own markup (`packages/docs` components, `apps/docs/src`): correctness errors, and craft scores below the floor `ci.yml` sets                                                                                                                                                                                                                                                                                                            |
| `examples:lint`                   | Every `@example` block type-checked as a real `.svelte` file; every `svelte` fence of `design-system/patterns/*.md`, and every recipe with its files, compiled as a whole component                                                                                                                                                                                                                                                                                                          |
| `docs:fences:lint`                | An opted-in `ts` fence of a package README or of a doc in a package's `docs/` that does not compile through the published exports map                                                                                                                                                                                                                                                                                                                                                        |
| `test:host`, `test:host:controls` | The published `mcp-app` (built, imported by name) failing its test host against the package's own fixture server and view: the URI report, the card at two widths, a redraw from history. The controls run one sabotaged fixture per `SABOTAGES` entry, which must fail at exactly the checks it names                                                                                                                                                                                       |
| `test:conformance`                | The published `mcp-app` dispatcher, behind the package's own fixture server, failing a scenario of the MCP conformance suite at 2026-07-28 (`@modelcontextprotocol/conformance`): the envelope, the status codes, the standard headers, the cache hints, every message against the revision's schema. A check excused in `fixture/conformance-baseline.yml` that passes fails the run as well                                                                                                |
| `assert-native-light-dark.ts`     | A built docs-app stylesheet in which Lightning CSS downlevelled `light-dark()`: its `--lightningcss-` guard variables freeze every token to the root's colour scheme, so a dark scope inside a light page renders wrong. Runs inside the docs-app `build`, so in CI's `build` and `e2e` jobs                                                                                                                                                                                                 |
| `consumer-css:check`              | A Tailwind class in a package's shipped markup that no shipped stylesheet compiles, asked of a consumer built from the packed tarballs                                                                                                                                                                                                                                                                                                                                                       |
| `consumer-install:check`          | A documented install line (every `bun add` / `npm install` of a Svelte package in a tracked `.md` or `.svelte` file) after which an app does not serve a page: the packed tarballs installed with npm and with Bun outside the workspace, `vite dev` and `vite preview` under Node. Also a Svelte package no line names                                                                                                                                                                      |
| `section-ids:check`               | Two `<section>` elements of one prerendered page sharing an id                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `size --check`                    | Per-component bundle growth against the baseline — runs in `scripts/bump.sh` before the release commit, not per PR; CI's `size-report` job prints the table without `--check`                                                                                                                                                                                                                                                                                                                |

### Bundle size

`bun run size` reports per-component tree-shaken min+gzip size across blocks/table/auth, net
of Svelte **and** of the shared foundation — the `net` column is what a component adds to a
project already using the library. It needs all three `dist/` directories. `--check` gates
solo `gz` against `bundle-size.baseline.json` at the release bump (`scripts/bump.sh` aborts with
the table; `--update-baseline` after judging the growth intentional, staged into the release
commit). Per PR, CI's `size-report` job runs it without `--check` and tees the table into the
run summary. It reports any catalogue component it never measured.

### Versioning

All published packages share the root version. `bun run bump` patches each of them, regenerates the
changelog via [git-cliff](https://git-cliff.org/) from conventional commits, creates one
release commit and an annotated tag. Details, bump levels and the commit-type → changelog
mapping: [VERSIONING.md](VERSIONING.md).

The docs site shows the current version in the sidebar footer (injected via Vite `define`
at build time) and the full changelog at `/changelog` (via the `virtual:changelog` module).

### AI-native developer surface

What an agent is served and from where — `llms.txt`, `llms-full.txt`, the `urbicon` CLI and
the `design-system/` knowledge it serves: [AI-NATIVE-DX.md](AI-NATIVE-DX.md).

---

## 6 · Conscious trade-offs

Decisions that look like oversights and are not:

→ **[DECISIONS.md](DECISIONS.md)**
