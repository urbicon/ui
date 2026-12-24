---
name: component-metadata
description: JSDoc contract for *Props interfaces in index.ts — the single source of truth feeding the urbicon CLI, llm.txt and the docs site. Use when adding or changing a component's props/index.ts, or when catalog/docs output looks stale or wrong.
---

# Component metadata via JSDoc

Every `*Props` interface in `index.ts` MUST have JSDoc tags — this is the single source of truth for the `urbicon` CLI, `llm.txt`, and the documentation site:

- `@summary` (required) — **one** sentence, ≤ 120 characters, no backticks/braces/version numbers. What a human reads under the component's name on the landing page and in the index. Gated by `bun run summary:lint`.
- `@description` (required) — the long form: the contract an agent reads out of `llm.txt` and the component catalog. May name edge cases, subsets and failure modes; length is not capped here.
- `@tag` (one or more) — category tags: `form`, `action`, `overlay`, `feedback`, `layout`, `navigation`, `display`, `data`, `documentation` (docs-site building blocks like `InlineCode`, `NoteList`), `ai` (the chat/agent family: conversation surfaces, streaming markdown, agent parts)
- `@related` (zero or more) — related component names
- `@synonym` (zero or more) — a name another library documents for the same component, singular, one per tag (`@synonym modal` on Dialog). It reaches the catalog that `urbicon find` searches, and nothing a person reads; an empty tag or a comma in one fails `docs:gen`. When a name earns its place: `docs/ComponentStructureStandard.md` § `@synonym`
- `@stability` (optional, default `stable`) — `experimental | beta | stable | deprecated`; drives the Editorial stability badge in the doc-page header. Level semantics + the beta→stable promotion criteria: `docs/COMPONENT-API-CONVENTIONS.md` § Stability
- `@standalone` (optional, multi-component `index.ts` only) — opt-in: this export gets its own catalog entry + `llm.txt` (e.g. the eight Guide surfaces). Without it, an additional export is a part (TabItem, MenuItem): its props are listed under **Subcomponents** in the directory component's entry, provided the package exports a `<Name>Props` type for it, and `urbicon get-component tab-item` answers with that entry. Requires a matching `export { default as X } from './X.svelte'` in the same file.

The two description tags are **not** interchangeable: a long form in `@summary` is truncated mid-clause on the landing page, and a one-liner in `@description` gives agents no more than the headline.

```ts
/**
 * @summary Type to filter, then pick — a searchable list for when the options are many.
 * @description Searchable menu (autocomplete) combining a text input with a filterable
 * option list. Implements the ARIA combobox pattern with keyboard navigation…
 * @tag form
 * @related Input
 * @related Select
 * @stability stable
 */
export interface ComboboxProps { ... }
```

## `@summary` on a prop — optional, and for one reader

The same split, one level down. A prop's own JSDoc is the contract; an optional `@summary` on it is the line a person reads **beside the knob** in a playground:

```ts
  /**
   * BCP 47 locale used for formatting (`Intl.NumberFormat`). Controls the
   * grouping separator … resolved once on the server so hydration cannot
   * disagree; `currency` is never auto-detected from it.
   * @default 'de-DE'
   * @summary Which conventions the number follows — separators, symbol placement, spacing.
   */
  locale?: string;
```

- **Optional by design.** Most props say all they need in one sentence and get no summary; `extractPlaygroundDocs` reads `summary ?? description`, so leaving it out changes nothing. A required second field would mean hundreds of copies of the first.
- **Required past 120 characters when the prop is a playground knob** — gated by `bun run playgrounds:lint`, which reports the component, the knob and the character count. Past that a hint is a wall beside a switch.
- **Only _direct_ props carry a hint.** A tv() axis gets the "V" badge and no hint line at all, so it needs no summary.
- The API table on the docs page keeps showing the **description** — that is where the contract belongs.

## The type decides which props there are, the JSDoc what they mean

docs-gen asks the TypeScript checker for the resolved `*Props` type. Which props exist, whether each is required and what type it has is read there, over every arm of a union; a prop only some arms take carries the condition ("Only with `purpose="dot"`"). So what must not be documented must not be in the type:

- **An axis the component sets for itself** (`buttonGroupConnected`, `messageType`) is `Omit`ted from the variants type the props extend. A tv() axis nobody can pass is not listed, and one that is in the type is.
- **A type the checker cannot resolve ends the run.** A `type XProps` exported from the module script of `X.svelte` resolves to nothing; declare it in a `.ts` file.
- **The name in the import line** is the package's own export. A documented component the package does not export ends the run.

## The default is read from the code

A default written as a literal in the `$props()` destructuring (`size = 'md'`, `open = $bindable(false)`) wins over the `@default` tag, and `$bindable` is read there too. A tv() axis of the component's own config falls back to its `defaultVariants`. The tag speaks for the rest, such as a default the component computes. No gate compares a tag with the code it repeats, and the editor still shows it, so change it in the same edit.

A wrapper that takes another component's props through `Omit` / `Pick` (NumberInput over `InputProps`, CopyButton over `ButtonProps`) inherits that component's tv() axes with no JSDoc and no `@default` — and the base's `defaultVariants` is not the wrapper's default wherever the wrapper sets its own (CopyButton's `variant` is `ghost`, Button's `filled`). Redeclare each forwarded axis on the wrapper's interface, typed by reference (`size?: InputProps['size']`), with its JSDoc and `@default`; `docs:gen` fails naming every axis that is not, unless the wrapper's own tv() config declares an axis of that name.

A prop without JSDoc ships without a description. Write one where the sentence says something the name and the type do not; an axis whose values explain themselves needs none.

## A variant value's description lives in `*.variants.ts`

A tv() value is a bare key (`dot: {}`), so its meaning lives in the JSDoc block on that key — read exactly as a prop's JSDoc is (TypeScript's own attachment) — and becomes `variants[].valueDescriptions.<value>` in the catalog, the search index, and an indented line under the axis in `llm.txt`:

```ts
    variant: {
      /** Classic switch pill — a track with an animated thumb. */
      default: {},
      /** Small indicator dot left of the label — outline only when off, filled when on. */
      dot: {}
    },
```

- **The JSDoc block on the key, as for a prop.** A `//` line is a maintainer's note (the comment policy: constraints, not prose for a consumer) and is never read; a block on the _axis_ key belongs to the axis.
- **Ships only where the axis is a prop.** A value description reaches the catalog only for an axis that is a prop of the component, read from its `<name>Variants` declaration — on an axis the Props interface `Omit`s, or in a sibling `tv()` config (`smartFilterBarVariants` next to `tableFeaturesVariants`), the block is documentation for maintainers only.
- **Optional.** No block → no description, not an error. Most values (`sm`, `primary`) need none; write one where the value's name does not carry its meaning (`dot`, `ghost`, `proximity`).
- **Said once.** The prop's JSDoc keeps the contract — what the prop selects, its default, when to reach for a value in one clause if you must; it does not restate what a value block says.

## Placement — JSDoc vs docs page

The sentence rules of `docs/EDITORIAL.md`'s checklist (items 1–8; its page items 9–13 are about page
structure, not a single JSDoc block) apply in JSDoc unchanged. What belongs where:

- **The JSDoc carries the full contract of its prop** — every rule a caller needs at the call
  site, including the exceptions a page would push into a note. Agents read the generated output
  _instead of_ the page and follow no links, so nothing may live "on the page instead".
- **The page carries what no single JSDoc can:** which of several props to reach for, how they
  resolve against each other, the worked wiring.
- **The test is the subject.** A sentence about one prop and its rules → JSDoc. A sentence about
  two props in relation → page.
- **Where page and JSDoc disagree, the JSDoc is the copy to trust** and the page is the copy to
  fix — it sits next to the code and ships to every generated surface.

## `@example` blocks compile, or `examples:lint` fails

Every `svelte` code block in a `*Props` JSDoc of a package in `PACKAGES` (`packages/docs-gen/scripts/examples-lint.ts`) is written out as a real `.svelte` file and type-checked by `bun run examples:lint` — CI's `gates` job; slow, and it needs the workspace built. PascalCase tags are imported from `#lib` and free identifiers get an `any` slot, so a fragment may leave its state undeclared; what fails is a wrong prop name or enum value, a missing required prop, a component the library does not export. A consumer-context component in an example (`<SettingsForm>`) needs a `PLACEHOLDERS` entry with its reason in the same file, and a stale entry is an error.

The same run compiles every `svelte` fence of `design-system/patterns/*.md` and every recipe with its files as whole components, with nothing exempt — `urbicon pattern` and `urbicon recipe` serve those verbatim. A pattern takes consumer context as `{@render children()}`, a named snippet or an `<!-- your … -->` marker, never an import of a component that does not exist.

## Regeneration is two-step — run `docs:gen:all`, not `docs:gen:<target>`

`docs:gen:<target>` only writes `apps/docs/static/<group>/_catalog.json` + per-component `llm.txt`; the `CatalogAssembler` (runs only in `docs:gen:all` / `build`) globs every `_catalog.json` into `apps/docs/static/mcp/component-catalog.json` — the file root `llms.txt` and the design-content bundle (`urbicon find` / `get-component` / `recipe`) are built from. Editing `*Props` JSDoc and running only `docs:gen:<target>` leaves that file **stale**. All three artifacts are git-ignored (CI rebuilds them on `build`); the root `llms.txt` built from them is tracked, so commit what `docs:gen:all` rewrote there or `llms:check` fails. `summary:lint` and `playgrounds:lint` read the generated output as well — a JSDoc edit is checked only after the regeneration.

## Name the real server factory

For a component with a server counterpart (auth handler, SSE/stream endpoint), the `@description` MUST reference the shipped factory (e.g. `createInvitationHandlers`, `createStreamHandler`), cross-checked against the package's `server/index.ts` exports — never "create the CRUD/SSE endpoint yourself", which steers consumers into reimplementing a handler that already ships.

## Related

A new component has no bundle-size baseline entry; the release bump's `size --check` names it, and `--update-baseline` there records it.

`@stability` reaches the component catalog and with it the landing page's status column — set it truthfully.
