# @urbicon-ui/design

The **`urbicon` CLI** — version-pinned design validation and design-manifest
tooling for projects built with [Urbicon UI](https://ui.urbicon.de).

It is the Urbicon design loop, run where your project lives: the knowledge and
rules are those of the library release this CLI was published with, and the
filesystem operations (reading/writing your project's `design.manifest.md`) run on
your machine. Under the hood it wraps the zero-dependency
[`@urbicon-ui/design-engine`](https://github.com/urbicon/ui/blob/main/packages/design-engine/README.md).

**What the loop buys, measured.** One A/B pair on v8.3.1 (2026-08-18): Haiku 4.5
built the same three-page auth app twice, with `@urbicon-ui/*` installed either
way. One run had this CLI and its edit-time gate wired in, the other had neither.

|                                   | left to itself | CLI + gate wired |
| --------------------------------- | -------------- | ---------------- |
| `urbicon validate src/`           | **373 errors** | **clean**        |
| — raw Tailwind colours            | 273            | 0                |
| — hand-written `dark:` patches    | 96             | 0                |
| — focus not `focus-visible`       | 4              | 0                |
| knowledge lookups / package reads | 0 / 8          | 23 / 0           |
| catalog components re-implemented | 72             | 29               |
| blind-judged design quality       | 16/40          | 17/40            |

The mechanism is the lookups row: without the CLI the agent reads the installed
package and guesses; with it, it asks and gets the answer for the version it
actually has.

The last three rows are the honest limits, and they matter more than the
headline. A clean `validate` means the linter found nothing, which is not the
same as correct — the wired run still shipped `text-on-surface-muted`, a class
naming no token, which therefore renders as nothing, and the v8.3.1 linter missed
it. It fails that class now, as it fails any made-up name on a root it knows
(`bg-surface-made-up`); a colour class on a root it does not know, such as
`bg-made-up-token`, still passes, because it cannot be told apart from your
project's own colour.
Re-implementation drops but does not stop: a wired agent still hand-builds
components the catalog ships. And design quality does not move. Two further
findings from the same eval: the loop raises craft scores on no model tier
(three tiers, three arms), and it does not make runs cheaper (two independent
pairs, no advantage either time). Token discipline is what you get; taste and
budget stay with you.

## Install

```bash
bun add -d @urbicon-ui/design   # dev tooling — not a runtime dependency
```

This exposes the `urbicon` command (a self-contained, Node-runnable bundle — no
Bun required at the consumer side).

> **Running it without a local install.** The bin is `urbicon` but the package is
> `@urbicon-ui/design`; the unscoped [`urbicon`](https://www.npmjs.com/package/urbicon)
> package exists so that `bunx urbicon …` still resolves — it depends on this package at
> the same version and forwards to it. So `bunx urbicon validate src/` works from any
> directory. `urbicon init` is the exception: it needs `@urbicon-ui/design` installed in
> the project, because every line it writes runs `bunx urbicon …` there, and it exits 2
> without writing anything otherwise.

## Onboarding a consumer project

```bash
bun add -d @urbicon-ui/design   # then:
bunx urbicon init               # wire the project into the design loop
```

`init` requires the package installed in the project (the `bun add` above): the context
block, the hook entry and the CI workflow it writes all run `bunx urbicon …`, which resolves
against that install.

> Starting from scratch? The [`@urbicon-ui/sv`](https://github.com/urbicon/ui/blob/main/packages/sv/README.md) add-on does the mechanical
> setup in one line — `bunx sv create my-app --add @urbicon-ui` installs blocks + this CLI and
> wires the Tailwind stylesheet — and then hands over to `urbicon init --hook` below.

`urbicon init` is idempotent and non-destructive. It:

1. **Gives the agent context** — inserts a managed `<!-- urbicon:start … -->` block into
   `AGENTS.md` (or `--agents-file CLAUDE.md`) describing the tools, the design loop, and the
   token rules. The single biggest lever on whether generated UI stays on-system.
2. **Seeds the design memory** — scaffolds `design.manifest.md` (never overwriting an existing one).
3. With `--hook`, merges the PostToolUse [gate](#enforcement--hook--ci) into `.claude/settings.json`;
   with `--ci`, writes the design-gate workflow.

**After upgrading the library, re-run `bunx urbicon init`.** The block is stamped with the CLI
version that wrote it, and `urbicon context` — step 1 of the design loop — warns when the block's
content no longer matches the installed CLI's template, so an agent sees the drift and can fix it
itself. (The check is content-based: a release that doesn't change the template stays quiet, and
a verbatim hand-paste of the current template counts as current.) A re-run refreshes the block in
place wherever it lives (`AGENTS.md` or `CLAUDE.md`, in your casing); a hook entry or CI workflow
you have customised is kept and reported, never overwritten.

Then run the guided intake — `bunx urbicon verb adopt` (brownfield) or `onboard` (greenfield) —
to fill the manifest with this project's design intent. From there an agent can `urbicon primer`
for the knowledge every task needs (component selection, the token core, the override ladder,
the link-as-button recipe — one call),
`urbicon context` to read the intent, `urbicon find` / `get-component` to discover the catalog,
`urbicon pattern` / `principles` / `css-reference` for the task-specific rest, compose, and
`urbicon validate` what it produced.

> The component knowledge is **local and version-pinned**: `@urbicon-ui/design` pulls in the
> [`@urbicon-ui/design-content`](https://github.com/urbicon/ui/blob/main/packages/design-content/README.md) bundle, so `find` / `get-component` describe the
> library version this CLI was released with — no extra install, no skew against the latest-only
> hosted docs. Library and CLI are separate packages, though, and an upgrade can move one without
> the other. The commands that hand out knowledge compare themselves with the `blocks`, `table`
> and `auth` in your `node_modules` and, when a version differs, say so in one line on stderr. If
> those packages agree on a version, the line names the command that moves the CLI to it, or says that
> the project has that CLI and another copy is running. If they do not agree, it lists which version
> is where, and they have to agree first. stdout and the exit code stay as they are.
>
> At the root of a workspace that has none of the three itself, the members listed under
> `workspaces` in `package.json` are compared. `pnpm-workspace.yaml` is not read: with pnpm, run the
> CLI inside a member to get the check.

## Commands

| Command                        | What it does                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `urbicon init`                 | Wire a project into the design loop (AGENTS.md block, manifest scaffold, `--hook`/`--ci`).            |
| `urbicon validate [paths...]`  | Lint `.svelte` markup and stylesheets against the design rules. The CI gate.                          |
| `urbicon i18n [check]`         | Audit `@urbicon-ui/i18n`: `parity` / `unused` keys / `hardcoded` strings / `audit` (all).             |
| `urbicon hook`                 | PostToolUse adapter — validate the just-edited file, block on failure.                                |
| `urbicon primer`               | The always-needed bundle in one call: component selection, token core, override ladder, link recipe.  |
| `urbicon find [query]`         | Fuzzy component discovery over the version-pinned catalog; says so when nothing matches.              |
| `urbicon get-component <slug>` | A component's API (its `llm.txt`) from the bundle.                                                    |
| `urbicon icons [query]`        | Icon discovery (no query: the full grouped reference).                                                |
| `urbicon recipe [id]`          | Complete Svelte 5 code recipes from the catalog.                                                      |
| `urbicon guide [slug]`         | The bundled package guides: reference, migration and integration docs; a bare `guide` lists them all. |
| `urbicon pattern [name]`       | Composition patterns per page archetype.                                                              |
| `urbicon principles`           | Design heuristics (`--topic <t>`); `--rubric` for the judge rubric.                                   |
| `urbicon css-reference [sect]` | The token truth: naming, dark mode, override patterns.                                                |
| `urbicon theme <hue>`          | A theme from one OKLCH hue, as CSS: accent, companion, chassis, shadows.                              |
| `urbicon context`              | Print the project's `design.manifest.md` summary.                                                     |
| `urbicon record-decision …`    | Append an ADR to the manifest.                                                                        |
| `urbicon sync-manifest`        | Re-index `data-design-pattern` markers into the manifest.                                             |
| `urbicon verbs`                | List the design verbs (recipes over the design loop).                                                 |
| `urbicon verb <name>`          | Print one verb recipe to stdout.                                                                      |

The CLI covers the full knowledge surface locally, so the design loop runs
offline and version-pinned end to end. Manifest upkeep belongs on the consumer
side too — this CLI, or the agent's own write tools.

### validate

```bash
urbicon validate src/                    # lint a whole tree (CI)
urbicon validate App.svelte --strict     # fail on warnings too, not just errors
urbicon validate src/ --craft-floor 40   # also fail files scoring < 40/100 on craft
urbicon validate src/app.css             # lint the @apply lines and the theme of a stylesheet
cat Page.svelte | urbicon validate -     # lint stdin
urbicon validate src/ --json             # machine-readable: { ok, craftFloor, results }
urbicon validate src/ --record           # also append a drift entry to the history (CI)
```

A directory is searched for `.svelte` files, which is also all the edit hook reads. Name a
file to have other markup (`.svx`, `.md`, `.html`), a stylesheet (`.css`, `.pcss`, `.postcss`)
or a module (`.ts`, `.js`) linted. Any other kind of file ends the run with exit 2, because
"no issues" would claim a check that never ran.

`validate` reads `## Token Overrides` from your `design.manifest.md` (if present)
and treats those token cores as valid, so a token your project defines on top of
Urbicon's is not flagged as hallucinated. Since v6.44 that is a genuine gate
release rather than a warning tweak: `token-hallucination` is an **error**
(a token that names nothing renders with no styling at all), so a manifest that
declares your token is what keeps `validate` at exit 0. Nothing else is relaxed —
the other error rules are unaffected. `--record` appends one
`ValidationHistoryEntry` per run to the sidecar `design.manifest.history.ndjson`
so drift is measurable over time (CI opts in; the editor hook stays silent).

**An error means a class.** The class rules (raw colours, `dark:`/`focus:`, z-index/motion,
hallucinated tokens, interpolated classes) report an error only where a string is one:

- in `class`, `slotClasses` and every attribute, variable or key whose name ends in `Class`,
  `Classes` or `ClassName`; in `tv()`, `cn()` and `@apply`; in a variable that one of these reads;
- in a list only classes are written like, wherever it stands.

A string that may be something else, such as `const status = 'from-status-open'` or the argument
in `class={toneFor('…')}`, is a warning at most, and the message says so. An `id`, a `data-*`
attribute, a path, a comparison and rendered text are not reported.

Two limits. A name counts once per file: if one snippet uses its parameter `status` as a class,
the string in an unrelated variable `status` is read as one too. And markup quoted in element text
passes, but in a script (`` const before = `<div class="bg-green-500">` ``) it is read like
markup, because HTML that a script builds looks the same. Exempt a deliberate example with a
pragma, see below. Input on stdin is read as Svelte; the engine takes `mode: 'code'` or
`mode: 'css'` for the rest.

**Interpolated classes.** Tailwind generates only the classes it finds written out, so
`gap-{n}`, `w-[{pct}%]`, `hover:{cls}` and `'gap-' + n` render without any styling. Each is an
error, also behind a variant, `!` or `-`. Where the utility is an ordinary word too, as in
`from-{side}` or `placeholder-{kind}`, it is a warning: another stylesheet may define the class.

**Svelte 4 syntax** (`export let`, `$:`, `on:click`, `<slot>`, `slot="…"`, `<svelte:fragment>`,
`<svelte:component>`, `createEventDispatcher`) is a warning. On a component imported from
`@urbicon-ui/*`, `on:…` and a named `slot="…"` are errors: the handler is never called and the
content never rendered, and Svelte only notes that the syntax is deprecated.

**What can turn a green run red since 8.51.0.** These are errors now and passed before:

- an interpolation inside brackets (`w-[{pct}%]`, `bg-(--c-{n})`), in a colour (`bg-red-{n}`), an
  opacity (`bg-primary/{o}`) or a fraction (`w-1/{n}`), next to a variant (`hover:{cls}`), of the
  side (`p{side}-4`), and on a utility with a side or a second word (`rounded-t-{r}`,
  `inset-x-{n}`, `col-start-{n}`, `ps-{n}`); a concatenation (`'gap-' + n`);
- `focus:` before anything but a letter (`focus:!ring-2`, `focus:2xl:ring-2`), as a selector
  (`[&:focus]:ring-2`) and in a named group (`group-focus/row:ring-2`); `dark:` before a sign or a
  digit (`dark:-mt-2`);
- `z-[-1]`, `z-99999` and `duration-[.2s]`;
- `on:…` and a named `slot="…"` on a library component;
- a class in an element where an attribute holds a quote or a bracket inside a regex or a comment, or
  the same quotes again (`class="p-4 {open ? "z-50" : ""}"`), and in the `@apply` of a stylesheet
  you name;
- a named file of a kind `validate` has no reading of (`.mdx`, `.scss`): exit 2.

What to write instead is in the
[migration guide](https://github.com/urbicon/ui/blob/main/packages/blocks/docs/MIGRATION.md#urbicon-validate-finds-more-broken-classes-and-svelte-4-handlers).

**Exemptions for deliberately off-system surfaces** (a landing poster, a page
rendering linter output): suppress specific rules — never everything — via

- an in-file pragma, visible next to what it exempts:
  `<!-- urbicon-ignore magic-dimension inline-style — reason -->`
  (`//` and `/* */` forms work in TS/JS); the em-dash starts the free-text
  reason;
- or a `## Exempt` section in `design.manifest.md`, one bullet per path:
  ``- `src/routes/+page.svelte` — `magic-dimension`, `inline-style` — reason``
  (a trailing `/` on the path exempts the subtree).

Suppressions are always visible: the report prints `n suppressed` with per-rule
counts (`--json` carries `results[].suppressed`), a suppression that matched
nothing is marked stale, and an unknown rule id raises an
`invalid-suppression` warning instead of silently suppressing nothing.

The linter scores two independent axes: **correctness** (raw
colours, `dark:`/`focus:`, hallucinated tokens — deterministic, always the
blocking gate) and **craft** (20 "looks generic" heuristics — advisory by default,
because they are FP-prone). `--craft-floor <n>` opts the craft axis into the gate:
any file scoring below `n` fails, checked per file so one generic page cannot hide
behind clean ones. Leave it off and craft stays informational.

**Habits of a project.** With two components or more, `validate` also counts what no file shows on its
own, and lists it after the files with the places it was seen (`--json`: `project.notes`). It is
advice: no file loses points for it, and no flag turns it into a failure.

| Rule                 | What it counts                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tracked-caps-label` | Small labels in tracked capitals (`text-xs tracking-wide uppercase`), from 8 on. A `<th>` and a `<dt>` may have them                              |
| `pill-run`           | A heading with three or more `Badge`, or a loop of them, in the row above it                                                                      |
| `nested-surface`     | A framed or filled box inside a `Card` or another box, from 3 on                                                                                  |
| `prose-measure`      | Serif paragraphs in lines of more than about 80 characters, from 3 on. Estimated from `max-w-*` and `text-*` of the page and its `+layout.svelte` |

A pragma or an `## Exempt` bullet takes a file out of the count.

Exit codes — designed for hooks and CI:

| Code | Meaning                                                                                                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | Clean, or only warnings/notes                                                                                                   |
| `1`  | Failed — `validate` found errors (with `--strict`, warnings too), or a command could not complete (e.g. a manifest write error) |
| `2`  | Usage error — bad flags / unreadable input                                                                                      |

`--skip-heuristics` runs only the deterministic rules (no distribution notes). For `i18n`, a
translations dir that loads nothing also fails the run (`1`), not a usage error. A source dir with
no file to scan (missing, with no `.ts`, `.js` or `.svelte` file outside tests, `.d.ts` files
and skipped folders, or with every such file left out by `"ignoreFiles"`), or an empty `sources`
list, is a usage error (`2`) for `unused`, `hardcoded` and `audit`; `parity` reads no sources.

### i18n

Audit `@urbicon-ui/i18n` usage — one check, or `audit` for all. Run under Bun (it
dynamic-imports `.ts` locale bundles).

```bash
urbicon i18n audit src/ --translations src/lib/translations  # parity + unused + hardcoded
urbicon i18n parity --json                                   # data-level locale audit only
urbicon i18n unused --dynamic-keys 'errors.*'                # scan, allowlisting dynamic key families
urbicon i18n hardcoded src/ --strict                         # gate the advisory hardcoded-string lint too
```

| Check       | Finds                                                                               | Gates?                                    |
| ----------- | ----------------------------------------------------------------------------------- | ----------------------------------------- |
| `parity`    | missing/extra keys, empty values, `{{param}}` drift, malformed/incomplete `_plural` | errors gate                               |
| `unused`    | defined keys referenced nowhere (`confirmed`/`suspect`) + keys used-but-undefined   | used-but-undefined gates; unused advisory |
| `hardcoded` | literal UI copy in `.svelte` markup that bypassed i18n                              | advisory (gate with `--strict`)           |

Sources are `.svelte`, `.ts` and `.js` files (`.tsx`/`.jsx` are not scanned), and a source a
check cannot parse fails the run: its keys would otherwise be missing from a report that reads
clean. A `.ts`/`.js` file is parsed the way `svelte/compiler` reads `<script lang="ts">`, which
rejects some valid TypeScript: `using`/`await using`, `import defer`, `const` type parameters
in method signatures and function types, an anonymous `export default abstract class`, and
`a ? (b) : c => d`. Leave such a file out with `"ignoreFiles"`.

In `i18n.audit.json`, `"sources"` lists the directories to scan (default `["src"]`, replaced by
directories given on the command line) and `"ignoreFiles"` the source files to leave out, written
as the report prints them, relative to the working directory (`"src/lib/server/db.ts"`). A trailing
`*` matches every path with that prefix, subdirectories included. The report lists every file
`"ignoreFiles"` left out and marks an entry that matched nothing as stale (`--json` carries
`ignoredFiles` and `staleIgnoreFiles`).

Config via `i18n.audit.json` / `--config` + flags (`--translations`, `--dynamic-keys`,
`--ignore-keys`, `--ignore-strings`, `--base-locale`); `--json` for CI. A `--translations`
dir that loads no locale bundle (missing, without an `en.ts`/`de.ts`/…, or whose locale files
all fail to load) fails any run that needs bundles (`parity`, `unused`, `audit`): the two are
not compared against nothing, `hardcoded` reads no bundles and runs unaffected — alone it
still exits 0. Backed by the `@urbicon-ui/i18n/audit` subpath; the pure data-level
`auditTranslations` also runs as a Vitest assertion without the CLI.

### context / record-decision / sync-manifest

```bash
urbicon context                       # summarise ./design.manifest.md
urbicon context --json                # the parsed manifest (+ history + contextBlock) as JSON

urbicon record-decision \
  --title "Tabs for settings" \
  --decision "Use Tab over Sidebar" \
  --rationale "Three groups, shallow nesting"

# Changed your mind? Link both ends instead of leaving two contradictory ADRs:
urbicon record-decision \
  --title "Sidebar for settings" \
  --decision "Use Sidebar over Tab" \
  --supersedes "Tabs for settings"

urbicon sync-manifest                 # scan ./src for data-design-pattern markers
urbicon sync-manifest --src app --manifest app/design.manifest.md
```

`context` summarises the whole manifest — the product intent (audience, voice,
references, anti-references), the token overrides, the pattern-usage index, the
recorded ADRs — and, when a `*.history.ndjson` sidecar exists, the recent
validation-drift trend. All commands default the manifest to
`./design.manifest.md` and the scan root to `./src`; override with `--manifest`
/ `--src`. A project without a manifest is a normal answer for `context` (exit 0); a
`--manifest` it cannot read or whose directory does not exist, a source tree that does not
exist and a `--date` that is no calendar day are usage errors (exit 2), and nothing is
written.

The manifest is a plain Markdown file with these sections (`urbicon` creates a
scaffold on first write):

```markdown
## Product Intent

**Audience:** who uses this — context, constraints, expertise
**Voice:** three adjectives, comma-separated
**References:** / **Anti-references:** bullet (or comma) lists

## Token Overrides

- `surface-brand` # project tokens `urbicon validate` should accept

## Pattern Usages # auto-generated by sync-manifest

## Design Decisions # append-only ADRs from record-decision, newest first by date
```

The ADR log is append-only and ordered by `--date`, so a back-dated entry lands
where it belongs rather than on top. `--supersedes "<title>"` marks the named
entry `superseded` and links both ends; `urbicon context` then lists it as
history instead of as a current stand (it stays in the file — seeing that a stand
was tried and dropped is the point of an append-only log). An unknown or
ambiguous title fails loud rather than recording a dangling link.

## Design verbs

Ten recipes that string the knowledge, the linter, and the manifest into one loop.
They ship in this package under `skill/`, so they run offline and version-locked.

```bash
urbicon verbs            # list them
urbicon verb compose     # print one recipe — pipe it to an agent, or read it inline
```

| Verb                              | Use-case                                                   |
| --------------------------------- | ---------------------------------------------------------- |
| `onboard` / `adopt`               | seed the manifest for a greenfield / brownfield project    |
| `compose` / `redesign` / `polish` | build / rework / tighten a page (gated on linter + rubric) |
| `critique` / `fix`                | judge without changing / repair correctness defects        |
| `retheme` / `audit` / `migrate`   | rebrand / check consistency / roll out a change app-wide   |

`skill/SKILL.md` is the router (intent → verb). Every recipe opens by reading the
manifest and closes by writing the decision back.

## Enforcement — hook + CI

The gate runs in two places: at edit time (a Claude Code hook) and in CI.
Ready-to-copy templates ship in [`templates/`](./templates/).

**Edit-time hook.** Wire `urbicon hook` as a `PostToolUse` hook so every edited
`.svelte` file is validated the moment it is written — the loop becomes enforced,
not something the agent must remember. On a failure the hook exits 2 and the
findings are fed back to the agent to fix; a clean edit is silent. Merge
[`templates/claude-settings.json`](./templates/claude-settings.json) into your
`.claude/settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|MultiEdit|Write",
        "hooks": [{ "type": "command", "command": "bunx urbicon hook" }]
      }
    ]
  }
}
```

Add `--craft-floor 40` to the command to gate the craft axis too. (`urbicon hook`
reads the edited path from the hook event on stdin — it does not take path
arguments.)

Keep the `bunx` prefix. A hook command runs in a plain shell whose PATH does not
include your `node_modules/.bin`, so a bare `urbicon hook` exits 127 and gates
nothing — and it fails silently, because the agent only ever sees exit 2. If your
project was scaffolded before this was fixed, re-run `urbicon init --hook`: it
repairs that exact entry in place.

**CI.** Run `urbicon validate` over your source tree; a non-zero exit fails the
build. Copy [`templates/ci-github.yml`](./templates/ci-github.yml), or add one step
to an existing workflow:

```bash
bunx urbicon validate src/ --json              # correctness gate (blocking)
# add --craft-floor 40 to also gate the craft axis — one run, correctness is always on
```

## Notes

- Bundled to `dist/cli.js` at publish time (`bun build --target node`, shebang
  preserved). In the monorepo, run the TypeScript source directly:
  `bun run packages/design/src/cli/index.ts <command>`.
- `validate` / `hook` / `context` / `record-decision` / `sync-manifest` / `init` are
  content-free (engine + your repo only); `verbs` / `verb` read the recipes shipped
  under `skill/` (package-relative, still no content-bundle dependency);
  `css-reference` and `principles --rubric` come straight from the engine.
- An empty argument or flag value (`--src "$DIR"` with the variable unset) is a usage
  error everywhere, never a silent fallback to the default.
- `find` / `get-component` / `icons` / `recipe` / `guide` / `pattern` / `principles`
  read the version-pinned [`@urbicon-ui/design-content`](https://github.com/urbicon/ui/blob/main/packages/design-content/README.md) bundle (a
  runtime dependency). The guided onboarding _interview_ lives in the `adopt` /
  `onboard` verbs.

## Related

- [`@urbicon-ui/design-engine`](https://github.com/urbicon/ui/blob/main/packages/design-engine/README.md) — the deterministic engine this CLI wraps
- [`@urbicon-ui/design-content`](https://github.com/urbicon/ui/blob/main/packages/design-content/README.md) — the version-pinned knowledge bundle `find` / `get-component` / `pattern` read
