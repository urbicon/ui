# Conscious Trade-offs

Decisions recorded here so they are not repeatedly questioned or accidentally "corrected".
Each one looks like an oversight from the outside and is not.

If you are about to fix something on this list, the burden is to show the trade-off has
changed — not that the current state is imperfect. It is.

---

## Biome is not type-aware

Linting uses **Biome**, which does not consult the TypeScript type checker. Rules needing
type information (no-floating-promises, await-thenable, …) therefore do not apply.

This is a performance decision. Biome lints the whole repo in milliseconds; type-aware
linting would make every `lint` run and the pre-commit hook several times slower. Floating
promises and similar issues are caught by TypeScript itself (`strict`, `noImplicitAny`,
`strictNullChecks`) and in review.

**Known consequence:** four rules were lost in the ESLint → Biome migration:
`svelte/no-at-html-tags` (the `{@html}` XSS guard), `svelte/require-each-key`,
`svelte/prefer-svelte-reactivity`, `svelte/no-navigation-without-resolve`. Biome 2.6 has all
four as nursery rules (`noSvelteAtHtmlTags`, `useSvelteRequireEachKey`,
`useSvelteReactiveClasses`, `useSvelteKitResolve`), plus `noSvelteClassDirective` and
`noSvelteExportLet`. `biome.json` enforces these six on `.svelte` on top of everything `.ts`
gets — the recommended preset, the base config's rules, `organizeImports` — but no formatter:
`bun fmt` formats `.svelte`. They need
`html.experimentalFullSupportEnabled`, which takes effect only at the top level of
`biome.json`; inside an `overrides` entry Biome 2.6.2 ignores it and lints the `<script>`
alone. Nursery rules behind an experimental flag can change in any Biome release; the lockfile
pins Biome, so that happens in a deliberate upgrade, not silently. In markup a suppression is
`<!-- biome-ignore lint/<group>/<rule>: <reason> -->`, and Biome rejects one without a reason;
at an `{@html}` it shares the tag's line, under a bare
`<!-- eslint-disable-next-line svelte/no-at-html-tags -->` that the Svelte autofixer reads.
Biome's parsers gate every `<script>` and `<style>` (`css.parser.tailwindDirectives` lets
`@apply` and `@reference` through), and a parse error has no suppression, so a construct Biome
cannot parse gets rewritten.

Two rules are off for `.svelte`, because they are wrong there. `noUselessEscapeInString` flags
the `<\/script>` of a code sample inside `<script>`, and its fix ends the element early: the
file stops compiling (`Unterminated template`). `<\x2Fscript>` would keep the rule quiet and
compile to the same string, but it trades the spelling every Svelte author knows for a style
rule, and with the rule on, the pre-commit hook's `biome check --write` would apply the breaking
fix to the next `<\/script>` it is handed. `noInvalidGridAreas` compares the length of
each `grid-template-areas` string instead of its cells, so it rejects the valid
`'title view' 'scope scope'`. A deliberate site everywhere else carries a `biome-ignore` with
its reason, most of them at a blind spot: the a11y rules read a `role` given as an expression
as no role, see no attribute a spread may carry, take a component for a DOM element, and find
no text inside `{#if}` or `{@render}`; `useAnchorContent` counts no `aria-label`. A suppression
in markup covers the line below it, so an attribute flagged further down a multi-line tag takes
a `biome-ignore-start`/`-end` range, closed as the element's first child.

## Pre-commit runs neither `check` nor the tests

The lefthook pre-commit hook runs `biome check --write` (staged `.ts`/`.js`/`.json`/`.yml`/
`.svelte`) and `bun fmt` (staged `.svelte`/`.md`) — no `svelte-check`, no Vitest. Both tools
write a `.svelte` file, so its two jobs run piped, Biome first; in parallel they would write the
same file at once.

`bun run check` type-checks the whole workspace, not the staged files, and would noticeably block
every commit; tests are CI's job. The consequence — `svelte-check` errors surface only in CI — is
acceptable because CI failures reproduce locally in seconds.

A file staged hunk by hunk is the hook's blind spot. lefthook sets the unstaged rest aside,
runs the formatter, and re-applies the rest as a patch without context. A hunk that replaces
lines finds its place again by their content; an unstaged hunk that only adds lines goes back
by line number, so when the formatter changes the line count above it, it lands as many lines
off — in the working copy only; the commit is right. That holds for any formatter,
`bun fmt --staged` included, because lefthook hides the rest before the formatter runs. After
such a commit, read `git diff` before staging what it shows.

## `bun fmt` formats `.svelte` and Markdown, on an unpinned Bun

`bun fmt` formats every tracked `.svelte` and `.md` file and Biome everything else;
`scripts/fmt.ts` is the scoped entry point, and `bun run fmt:check` gates it in the `lint` job.
`biome.json` keeps Biome's Markdown formatter and linter off, because Biome 2.6.2 formats
Markdown differently — on `README.md` it rewrites a CSS fence's `'tailwindcss'` to double quotes
and drops the blank line before a list — so with both on, two formatters would rewrite most
`.md` files against each other.

**Known consequence:** CI installs the latest Bun (`oven-sh/setup-bun` without a version), so
a Bun release that formats differently turns `lint` red on every PR until one `bun run fmt`
commit lands. Bun stays unpinned on purpose.

`.prettierrc` is `bun fmt`'s configuration, and its `plugins` array names packages the repo no
longer installs. It is not dead: the two entries switch on `bun fmt`'s built-in Svelte
formatter and Tailwind class sort. Without `prettier-plugin-svelte`, `bun fmt` refuses every
`.svelte` file and `fmt:check` fails. Without `prettier-plugin-tailwindcss`, or without a
`tailwindcss` package that resolves upward from the file, classes stay unsorted without a
word, so `scripts/fmt.ts` first formats a probe and fails unless its classes come back sorted.

`.prettierignore` holds only the files whose exact bytes are a contract — vendored upstream
pages, the generated changelog, test inputs whose syntax is what the test reads — each with its
reason. `bun fmt` reads ignore files from the working directory only, so `scripts/fmt.ts`
passes the root one explicitly and takes its file list from git.

## Stricter TS flags are not raised centrally

`tsconfig.base.json` holds the shared baseline (`strict`, `esModuleInterop`,
`moduleResolution`, `allowJs`/`checkJs`, …). Stronger flags are raised per package, and only
in packages whose `check` is plain `tsc` rather than `svelte-check`;
`grep -oE 'noUncheckedIndexedAccess|verbatimModuleSyntax|exactOptionalPropertyTypes' packages/*/tsconfig.json`
lists which package raises which. `shared-types` is `tsc`-checked too and raises none of them
— it declares types and has nothing to index or narrow.

Raising them centrally would mean migrating the SvelteKit packages, and that effort is not
yet justified.

## The type check runs on TypeScript 7, which `svelte-check` calls experimental

Its README says so and that results can differ from the default mode. We take that: with TypeScript 7
as the workspace's `typescript` there is no other mode, and errors planted in `.svelte` and `.ts` files
of the packages and apps came out at the same positions as with TypeScript 6. A type error that only
one side reports is a reason to look at `svelte-check` first.

## `import.meta.env?.DEV` instead of `esm-env`

The library build emits a `@sveltejs/package` advisory: _"Avoid usage of `import.meta.env`"_.
It is intentional and harmless.

`blocks` uses optional-chained `import.meta.env?.DEV` (safe in non-Vite consumers) rather
than `esm-env`, because `esm-env` would become a **runtime dependency in the published
`dist/`** and break the zero-dependency maxim. The advisory is a plain string match, so it
fires even with the optional chain.

**Never resolve it** by adding `esm-env` or `$app/env`.

## `i18n` is a dependency and a peer, `blocks` only a peer

`blocks`, `table`, `auth` and `docs` name `@urbicon-ui/i18n` twice, under `dependencies` and under
`peerDependencies`, both at `^<major>.0.0`. Each entry does what the other cannot, so neither is a
leftover:

- **The dependency makes the page load.** vite-plugin-svelte hands Vite the Svelte packages it
  reaches from the app's `package.json` along `dependencies`; it does not follow peers. A Svelte
  package that is only a peer of what the app declares is installed, stays external on the server,
  and Node refuses its `.svelte` files: every page that loads it answers 500 in `vite dev` and
  `vite preview`, while `vite build` and `svelte-check` pass.
- **The peer keeps the app and the packages on one copy.** With two, components under the app's
  `<I18nProvider>` stay English without an error. An app that declares i18n and raises all its
  packages with one `add` gets two from pnpm 9 to 11 and from Yarn if i18n is only a dependency:
  the lockfile still holds the old i18n for `^<major>.0.0`. With the peer the packages take the
  app's.

`@urbicon-ui/blocks` stays only a peer of `table`, `auth` and `docs`, and their install lines name
it: an app imports blocks itself. i18n it may never import. That peer is `workspace:~`, the same minor and no older patch:
a minor may break, and a new table on an older blocks installed without a word and failed in the build,
on an export that blocks did not have yet. As it is no dependency, a mismatch installs no second copy.

**The range of i18n spans the major.** Measured with npm 11, Bun, pnpm 9 to 12, Yarn 1 and Yarn 4 on an app
that declares i18n and upgrades blocks alone by one release:

| Range in `blocks`               | Copies of i18n                                                       |
| ------------------------------- | -------------------------------------------------------------------- |
| `^8.0.0`                        | one, at the version the app declares                                 |
| `^8.49.0`, `~8.49.0` (or a pin) | two with npm, Bun and Yarn 1; one and a warning with pnpm and Yarn 4 |

So it is written out, and `scripts/bump.sh` keeps it at the major; `workspace:^`, `workspace:~` and
`workspace:*` are what `bun pm pack` turns into the second row.

**Known consequence:** npm refused an i18n of another major while it was only a peer. Now npm, Bun
and Yarn 1 install it as a second copy; pnpm and Yarn 4 keep one and warn. Yarn 1 also reports an
unmet i18n peer in an app that does not declare it, although it has installed it. What a consumer
does about a second copy is in
[the i18n README § One copy per app](../packages/i18n/README.md#one-copy-per-app).

`bun run consumer-install:check` holds the install lines to it, and its controls fail when one of
the two entries is missing.

**Revisit only if:** vitefu follows peer dependencies, or a release of `blocks` needs an export
that an older `i18n` of the same major lacks. An upgrade of blocks alone does not move i18n, so the
floor has to rise, and `scripts/bump.sh` has to learn it first: every bump writes the range back to
`^<major>.0.0`.

## The tv() engine is narrower than `tailwind-variants`

The zero-dependency replacement in `packages/blocks/src/lib/utils/variants.ts` deliberately
implements a subset: bucket-equality conflict resolution plus directional shorthand
dominance, not the full `twMerge` conflict map.

Classes outside `BUCKET_PATTERNS` never participate in stripping; `decoration-*` splits
across three orthogonal buckets; `text-size` → `line-height` dominance is deliberately
absent (the library pairs slot-base `leading-*` with axis-supplied text sizes by design).

The subset is a decision, but a silent one was not: `variants:lint` compares the table
against the compiler — a missing family over the classes the library ships, a bucket whose
classes write different properties over Tailwind's whole class list too — so it is reported
rather than discovered by a consumer whose override does not land. Deriving the table from
the compiler instead was measured and rejected in 2026-08 (#335): a breaking change, at
+7.8 KB gzip in every consumer bundle then, while the gate ships nothing.

Two other override architectures were weighed and not built. **Cascade layers** (`@layer`)
would make the conflict unrepresentable instead of computed: one declared layer order decides,
per property, with no vocabulary to maintain. Two redesigns drafted independently from the
requirements alone, without sight of the current mechanism, both chose it. It is a new
styling contract rather than a change to this one — the library would ship its own layered
stylesheet instead of Tailwind utilities in its markup, a migration across every component and
every documented override route. A **runtime reading of the CSSOM** is ruled out: the engine
also runs during server rendering, where there is no `document.styleSheets`, so server and
client would merge differently.

If a future change genuinely needs full `twMerge` semantics, extend `variants.ts` — do not
re-introduce `tailwind-variants`. See
[ARCHITECTURE.md § The tv() variant engine](ARCHITECTURE.md#the-tv-variant-engine).

## A theme is a token file, or it is not a theme

A theme rebinds custom properties in the three token layers (foundation → semantic →
interaction) and reaches the docs chrome through the declared `data-docs-*` hooks. If a look
needs component code, a new variant, or an `if (theme === …)` branch, it is not a theme and
does not ship as one.

This is why there is no `glass` or `filled` Card variant — both existed and were removed in v5.
Aesthetics that cannot be expressed as tokens stay reachable through `unstyled` /
`slotClasses`, which makes them the consumer's call rather than a maintained surface.

Two consequences, because both look like gaps from the outside:

- **Structural aesthetics need a generic token, never a theme-specific branch.** A resting glow
  would take one bounded token set that primitives opt into generically. That set is not
  being built: shipping an aesthetic skin was decided against in 2026-08, and without one the
  investment has no consumer. Blur is the exception that already has its token —
  `--blocks-overlay-backdrop-blur`, read by every backdrop — while a resting glow has none,
  so a neon look stays a consumer's `class`/`slotClasses` job.
- **Brand themes are unbounded; full aesthetic identities are not.** Palette, accent hue and
  radius cost one file each under `style/themes/`, so there can be any number. Density is not
  one of them: it is a component prop (`size`, or `density` where a component has one), because
  the geometry lives in the Tailwind utilities the variants write, not in tokens a file could
  rebind. Two table density theme files were shipped as if it could be, and deleted in 2026-08:
  every one of their seven overrides was a variable nothing read. A complete visual identity is
  a larger one-time token investment, and those stay a small curated set — never an open
  "any aesthetic" engine.
- **A colour that is a signal goes into `secondary`, and `ink.css` frees it.** `primary` means
  "everything you operate", and the components spell it in their classes. An app whose one
  colour carries a meaning therefore keeps it out of `primary` instead of decoupling links,
  focus and default intents from it (#624). Not built: a `--color-action-*` layer, which would
  rename those classes in every component for the same result; a `signal` token, which no
  component has an intent for; a manifest field that `validate` checks, because with `ink.css`
  there is nothing left to check. The price is the name: the loudest colour on the page is
  called `secondary` in code.

The proof that the boundary holds is in the repo: the Color Rooms skin
(`apps/docs/src/lib/style/rooms*.css`) carries a complete identity — own paper, ink, intent
ramps, typography, first-class light and dark via `light-dark()` — as a scoped token override
with no parallel component tree.

## No semantic typography tier

Colour has a semantic layer; typography has none — no `--text-body`, no `--text-caption`. It is
themed through Tailwind's own `@theme` namespaces (`--text-*`, `--font-*`, `--leading-*`,
`--tracking-*`). `packages/blocks/src/lib/style/index.css` does not import Tailwind, so the
library's `@theme` and the consumer's run in the consumer's one compilation, and a consumer
`@theme` declared after the library's stylesheet wins. The Color Rooms skin rebinds
`--font-sans` and `--font-mono` on `.docs-rooms` (`apps/docs/src/lib/style/rooms-docs.css`),
and the components follow without a change.

A semantic name would add nothing and break something:

- **It would be a pure alias.** `--radius-commit` earns its name because it carries a contract
  across components — every commit-tier control reads it, so one rebinding reshapes them
  together ([ARCHITECTURE.md § The tier system](ARCHITECTURE.md#the-tier-system)).
  `--text-body` would stand for one size and nothing more.
- **The `tv()` engine would read it as a colour.** `BUCKET_PATTERNS` in
  `packages/blocks/src/lib/utils/variants.ts` buckets `text-(\d+xs|xs|sm|base|lg|xl|\d+xl)` as
  `text-size`, and a `text-<word>` that no pattern names (not an alignment, wrap, overflow or
  shadow keyword) falls through to the text-colour catch-all. `text-body`
  would be classified as a colour, and any text-colour override would silently strip it.

The one real gap, sizes below Tailwind's 12px `--text-xs`, was closed inside Tailwind's
namespace: `--text-2xs` and `--text-3xs` in `foundation.css`, with the `text-size` pattern
extended by `\d+xs`.

**Revisit only if:** a typography token has to carry a behaviour contract rather than a value.

## Rendered Markdown and the docs prose are two typographies

Running text has two sources, and each is the only one for its half:

- **Rendered Markdown** is `streamingMarkdownVariants`: a chat answer at `sm` and `md`, an article or
  a guide at `lg`. The docs site renders the package guides (`/auth/guide`, the MCP App pages) with it
  too, so it is measured against a long document and not only against a chat bubble.
- **Prose written by hand in a docs page** is a property of the docs theme: structural rules in
  `apps/docs/src/lib/style/rooms-docs.css`, on the 46rem reading measure. It carries no classes, so
  there is nothing at a call site that could disagree.

They share the link, which both take from `linkVariants`.

There is no `Prose` component that styles whatever it wraps. Its descendant selectors would be a third
source, and what it would serve is served: `streamingMarkdownVariants` is exported, so a tool that
compiles Markdown to components, such as mdsvex, maps each element to a slot. `@tailwindcss/typography`
stays out as well: its colours are a set of variables of its own, and its dark mode is a class where
this library has `light-dark()`.

**Revisit only if:** a consumer has running text that is neither Markdown nor written in their own
components, such as HTML from a CMS.

## Deliberately not in the catalog

A component the library lacks is not automatically a gap. These were weighed and left out:

- **Layout primitives** (Stack, Grid, AspectRatio, VisuallyHidden) — Tailwind's job, and
  `sr-only` for the last one.
- **A rich-text editor** — not seriously buildable without ProseMirror or Tiptap, which breaks
  the zero-dependency rule.
- **Kanban and Gantt** — at most a recipe over existing components.
- **Voice/persona UI, transfer lists, cascaders** — too far from the core, or no demand in the
  target segment.
- **A carousel.** Auto-rotating slides are a long-documented usability anti-pattern: motion
  the reader did not start competes with reading. The heavier reason is this
  library's own: it ships a linter and a primer that steer agents, and a component whose main
  function is a known anti-pattern would be used by them the moment it exists — anything named
  `Carousel` gets used as one. `Scroller` is an overflow behaviour and never rotates. If
  rotation is ever needed, it is opt-in only, with a pause control that cannot be switched off
  (WCAG 2.2.2), a stop on hover and focus, and `prefers-reduced-motion` honoured.
- **A pager as a `Scroller` mode.** One item at a time diverges from a scrolling row on all
  three axes — ARIA (slides in a carousel vs. a group), keyboard (paging vs. scrolling), state
  (active index vs. scroll position) — so a `mode` prop would be two components in one coat.
  A pager is its own component, built when a real case appears; until then `Tab` covers one
  item at a time.
- **Stateless layout compositions** such as a page header — no state, no variants, no
  behaviour — are recipes, not components; the page header is one.

**Revisit only if:** a consumer asks for one, with the use case rather than the name.

## Positioning stays in JavaScript

Anchored overlays — Popover (and Menu and DatePicker through it), Select, Combobox, Tooltip,
the Guide — are placed by `packages/blocks/src/lib/utils/floating.ts`, a zero-dependency
`computePosition` with middleware and `autoUpdate`. Two platform features would replace parts
of it and are held back:

- **CSS Anchor Positioning** is Baseline only as _newly_ available. Browsers without it are
  still in use, so the JS path would have to stay beside it — adopting it now adds a second
  positioning path instead of removing one.
- **`popover="hint"`** for Tooltip is blocked by Safari, which does not ship it.

**Revisit only if:** Anchor Positioning is Baseline _widely_ available (then replace, do not
add), or Safari ships `popover="hint"` (then Tooltip migrates).

## The MCP server was retired

`packages/mcp-server` was a thin remote adapter over the same engine
(`@urbicon-ui/design-engine`) and content (`@urbicon-ui/design-content`) the `urbicon` CLI
uses. It was deployed next to the docs site but never advertised: no page named the
endpoint, and no local-install consumer path was documented.

It was **retired** (#500, decided 2026-09-24): next to the CLI, which is the consumer surface,
it had no use case of its own. The CLI serves the knowledge of the version a project
installed, where the remote served _latest_, and it does what a stateless remote server
structurally cannot — read and write the project's `design.manifest.md`, and tell an
importable component from one whose package is not installed. The engine and the content
bundle stay, behind the CLI.

## The publishing job holds a credential and nothing else

The tag pushed by `bun run bump` triggers `.github/workflows/release.yml`, and that workflow
both gates and publishes. It is split into two jobs, which looks like ceremony and is not:

- **`gate`** runs lint, typecheck, unit tests and e2e, and packs the tarballs. It installs the
  workspace — so every third-party `postinstall` script runs here — and it holds no publishing
  credential of any kind.
- **`publish`** takes the packed tarballs as an artifact. It does not check out the repo and
  never runs `bun install`, so no dependency code shares a process with the credential.

Before the split, a single job carried `NPM_TOKEN` in its job-level `env`, which put it in
scope for `bun install` and every transitive `postinstall`.

Authentication is npm **trusted publishing** (OIDC), so there is no long-lived token: the job
mints a short-lived credential bound to this repository _and_ this workflow file, useless
anywhere else. It needs `id-token: write`, npm ≥ 11.5.1, Node ≥ 22.14, and a trusted publisher
configured per package on npmjs.com. Provenance attestations are automatic — the
`--provenance` flag is not needed. The surviving `NPM_TOKEN` fallback is dead weight kept as
an escape hatch, scoped to the publish job's single step.

**This reverses the earlier arrangement.** Until 2026-08-01 the effective publisher was the
deploy host and both this file and `VERSIONING.md` said so. Since v6.48.1 every release of a package in
`RELEASE_PACKAGES` (`scripts/release-packages.mjs`) after its first, hand-made publish goes out
from here over OIDC. Publishing is gated on the repository variable
`NPM_TRUSTED_PUBLISHING=true`; clearing it turns the job back into a rehearsal, which is the
way back if it is ever needed.

The docs site is a separate path — `.github/workflows/deploy.yml`, triggered by a green
pipeline rather than by the tag itself. See [VERSIONING.md](VERSIONING.md).

## The bundle-size gate runs at the release bump, not per PR

`bun run size --check` gates in `scripts/bump.sh`, once per release; per PR, CI's
`size-report` job runs the same measurement as a report and fails nothing.

As a per-PR gate it fired on intentional growth too — a new feature is bigger — and the
answer was a baseline commit rather than a decision
(`git log -i -E --grep='^(chore|test|docs)(\(.*\))?:.*size baseline'` lists them). A baseline refreshed by hand after every intentional change is a second hand-written
copy of what the build already knows. At the bump the growth of a whole release is judged
once, and a deliberate `--update-baseline` travels in the release commit.

**Revisit only if:** growth the bump catches keeps turning out unintended and hard to trace to
its PR — then a per-PR gate that fires only on undeclared growth, not the baseline ritual.

## Prop-driven state is derived, never synced in an effect

A value that follows a prop is a `$derived`, even when other writers assign to it (deriveds
are overridable as of Svelte 5.25) and even when the state lives in a shared `$state` bucket
— hand that bucket getters instead of values.

The reason is not tidiness. **`$effect` never runs during server rendering**, so every value
a component ingests in an effect is missing from the prerendered HTML and appears only after
hydration. Measured on three surfaces in v7 (#10): the table served an **empty** body because
every prop reached the store through an effect, `CodePanel` shipped a spinner where the code
should be, and `PlaygroundConfigurator` served empty controls. After the fix, in 2026-08, 154
of 173 prerendered pages carried real highlighted code; the remaining 19 were 5 redirect stubs
and 14 pages with no code on them.

**Known consequence:** a `$state` bucket cannot hold a derivation, which is why a provider
that mirrors every prop needs one effect per prop — the table's had ten of them, mirroring
twelve fields, before #153 removed them. The way out is the getter, not the effect. What
legitimately stays an effect: consumer callbacks, DEV validation, network/abort/timers, focus
and overlay lifecycle, and latches (`hasBeenActive`) — a value with memory is not an
expression. Full rules and role models: [SVELTE5-PATTERNS.md](SVELTE5-PATTERNS.md).

## Table view state belongs in the URL, not only in `localStorage`

Search, sort, page, page size, filters and grouping live in one consumer-owned `TableView`;
`bindViewToUrl(view)` puts them in the address bar, `bindViewToStorage(view, { key })` keeps
them between visits, and both are decorations over the same object rather than props of the
table.

Storage is a client-only layer — its accessor (module-private in `@urbicon-ui/blocks`) returns
`null` outside the browser — so state read from it at construction desynchronises the client's
first render from the server's HTML: a persisted sort produces one row order on the server and
another after hydration. The URL is visible to both, which is what makes a sorted, filtered
table server-renderable: the URL binding applies synchronously at init, storage only after
hydration.

**Known consequence:** combining the two needs a rule about who wins, and v8 spends exactly
one — precedence comes from _phases_, not from registration order. Defaults → URL (at init) →
storage (after hydration); at runtime only the URL applies, storage only writes, and an axis
is stored when its last change came from the reader, which is what keeps someone else's link
out of storage. v7 needed two mechanisms for this (presence-based reads, prop-wiring-based
writes) plus a `persistControlled` flag; #157 counted the cost in documentation, and the v8
cut removed the question rather than the symptoms. Column visibility and column order stay
out of the URL entirely — they are presentation, not selection, and live in the `prefs`
channel.

## Fetching belongs to the app's data layer, not to the table

The table asks for rows and a total (`source={{ processing: 'server', items, total }}`) and does
not care who fetched them. That is the way in for every data layer: a SvelteKit `load`, a remote
function, TanStack Query. `source.query` is the shortcut for an app without one. It fetches when the
view changes, debounces and aborts, and gets fixes but no features.

A refresh button, a poll, a cache, retries and a refetch after a mutation all need a request the view
did not cause. Growing them inside a component would repeat what SvelteKit and TanStack Query
already do. `Combobox`'s `queryFn` has the same limit for the same reason. Rows that change
under the reader come in through `enableLiveUpdates`: they are pushed, not fetched again.

**Known consequence:** an app that needs a refresh button leaves `query` and writes the fetch
itself. The recipe with a remote function is on the _Server Processing_ page of the
docs site. No package depends on remote functions: they are experimental, and the table works
without SvelteKit.

**Revisit only if:** remote functions leave experimental. Then the recipe can be the first one on
that page, still without a dependency.

## Three auth restructurings wait for a re-wiring that happens anyway

Redesigns of `packages/auth` drafted from its requirements alone proposed three shapes the code
does not have:

- **One constructor** — a single `createAuth` yielding the handle and every handler from one
  resolved config, instead of `createAuthDeps`, `createAuthHandle` and handler factories the
  consumer wires one by one.
  It would make the two entry points unable to disagree.
- **Token families** — one descriptor per single-use token purpose feeding both the runtime
  and the conformance suite, instead of a column group and purpose-specific methods per token
  on the user repository.
- **The cascade from the library** — account deletion driven by a declared list of dependent
  repositories, instead of the adapter's transaction and the schema's `onDelete: Cascade`.

Each divergence is real, and each fix is a breaking change: the first rewrites the public
wiring and every wiring snippet in the docs, the other two change the adapter contract for
every custom adapter. The damage each would prevent has already been paid down another way —
resolved-config accessors keep the entry points in agreement (#307), and the conformance suite
pins that a deletion erases every declared dependent, against a test double whose cascade is
read from the reference schema (#305). None of them is worth a break on its own.

**Revisit only if:** a consumer pays for the divergence again, or another change already makes
consumers re-wire the place a restructuring would touch — the public wiring for the one
constructor, a custom adapter for token families or the cascade. That re-wiring is the cost of
each break, and a change that pays it anyway can carry the restructuring too. A breaking
release alone is no such occasion: under
[VERSIONING.md § The pre-launch window](VERSIONING.md#the-pre-launch-window) a breaking set
ships as a minor, so most releases are breaking ones.

## The docs highlighter is synchronous, and pays for it in the eager bundle

`highlighterService.highlightCode()` returns a string, not a promise: Shiki's `Sync` core with
its JavaScript regex engine and ten statically imported grammars.

An awaited highlighter can only be driven from an effect, and by the rule above that means no
prerendered page contains highlighted code. The cost is real, and the numbers below are the
measurement recorded at the head of `packages/docs/src/lib/utils/highlighter.ts` — re-verified
here against the built chunk, which carries 121 KB gz: the eager chunk grows 44 → 121 KB gz.
It is still the cheaper side,
because Vite never sets shiki's `unwasm` condition, so `./wasm` resolves to the base64-inlined
oniguruma build — a 607 KB raw / 225 KB gz JavaScript chunk the JS engine makes unnecessary.
Total for a page with code: ~333 → 121 KB gz.

**Known consequence:** `shiki` and `@shikijs/langs` are both peers of `@urbicon-ui/docs`, and
a language outside the ten bundled grammars renders unhighlighted (DEV warns). Adding one is
an import in `utils/highlighter.ts`, not a config option.

## No round-trip / codegen tool for domain projection

A two-day spike (local branch `experiment/domain-projection`, tip `9b8afdb6`, never pushed) asked whether an
AI-driven meta-system that projects a consumer's domain model onto the library, keeping
changes cheap as that model evolves, is worth building. **Decision: no round-trip/codegen
tool.** Determinism belongs in verification — drift linters, types, `urbicon validate` as
gates — not in generation; the AI sits at the upper seam as the _executor_ of changes, never
as a generator whose output then has to be kept in sync with hand edits.

A UI's skeleton falls out almost entirely from the schema (Drizzle + Zod); the value that is
hard to get is concentrated in a few seams — labels/i18n, layout, FK options, list
composition — and those live in a presentation/intent layer a projection cannot shortcut. A
thin hand-written `.svelte` file converges on the shape a generator would have produced
(`presentation.ts` + `seams.ts`); the only real difference is addressable data versus merged
markup, which was never the generator's value. A UI is an inhabited artefact — generated code
a person then hand-edits degrades the way Sencha-style codegen did — and a good library plus
an LLM already closes most of the gap a round-trip tool would have bought.

The same holds one level up: **no design DSL** — no page-level spec language compiled into
pages. It would be a second source of truth next to the code; it would fight the one thing the
LLM is good at, fuzzy inference ("past a handful of options, prefer a Combobox"), by forcing it
back into explicit thresholds; and it has an expressiveness ceiling — real pages deviate from
any schema, and then the DSL is bypassed or bloated. Recipes as scaffolds are the dose that
works.

**Revisit only if:** the library grows dozens of consumers with "domain → app" as a product
in its own right (then the answer is LLM generation plus deterministic verification, not
deterministic projection), or hundreds of near-identical entities need scaffolding (then a
config-driven library extension, not a projection tool). The DSL half is revisited only if
non-developers are to iterate on designs themselves. The full write-up lives on that
maintainer-local branch.
