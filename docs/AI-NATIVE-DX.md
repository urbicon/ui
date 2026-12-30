# AI-Native DX

How this library makes itself usable by an agent: what is served, from where, and which
surface is the one consumers actually install.

This is about the coding agent. What a consumer's app shows its own users through an agent at
runtime is elsewhere: `A2UIView` in [A2UI.md](A2UI.md), and MCP-App views in
[`packages/mcp-app/README.md`](../packages/mcp-app/README.md). The site's `/ai` page maps all three.

## The three surfaces

| Surface                               | What it is                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `llms.txt`                            | Brief library overview (llms.txt standard) — generated from the component catalog + a small template, tracked, checked by `llms:check` |
| `llms-full.txt`                       | Complete API reference with examples, tokens and patterns — generated                                                                  |
| **`urbicon` CLI** (`packages/design`) | **The consumer surface**: one dev-dependency, version-pinned knowledge                                                                 |

There is no remote tool server: the MCP server that once mirrored the CLI was retired.
Why: [DECISIONS.md](DECISIONS.md#the-mcp-server-was-retired).

## The `urbicon` CLI

One dev-dependency, so the knowledge a project gets is pinned to the CLI it installed. When the
library beside it is another version, the knowledge commands say so on stderr (`skewNote` in
`packages/design/src/cli/installed.ts`).
`urbicon --help` lists every command.

- **Knowledge** — `primer` (the always-needed bundle: component selection plus the token
  core, the override ladder and the link-as-button recipe, one call, run first), `find`,
  `get-component`, `icons`, `recipe`, `guide` (the bundled package guides — reference,
  migration and integration docs shipped in the package tarballs; `--help` and a bare `guide`
  list them from the bundle's index), `pattern`, `principles` (`--topic`, `--rubric`),
  `css-reference`.
- **Judgment** — `validate`, plus `hook` and the CI entry point; `i18n`, the audit of a
  project's `@urbicon-ui/i18n` usage.
- **Memory** — `context`, `record-decision`, `sync-manifest`.
- **Process** — `verbs` / `verb <name>`, plus the `urbicon-design` skill.
- **Onboarding** — `init`: writes the AGENTS.md block, wires CLAUDE.md to it, scaffolds the
  manifest, optionally `--hook` / `--ci`.

`init` details worth knowing before changing it:

- `--claude-md` (default on) exists because Claude Code loads `CLAUDE.md` and does not read
  `AGENTS.md` on its own. `init` creates a `CLAUDE.md` carrying an `@AGENTS.md` import, or
  prepends the import to an existing one; a `CLAUDE.md` symlinked to `AGENTS.md` already
  delivers and is left alone. A prose mention of AGENTS.md does not count as delivery.
  `--claude-md=false` is for a harness that delivers the block itself.
- `--with-primer` (default on) adds the "load the primer" step. The shipped template
  deliberately omits it, so a harness that injects the primer itself can take the template
  verbatim.
- The block is stamped with the CLI version, and a plain re-run refreshes it in place
  wherever it lives — AGENTS.md or CLAUDE.md, any casing.
- `context` warns when the block no longer matches the installed template. The check is
  content-based, so a version bump without a template change stays quiet.
- Customised hook entries and CI workflows are kept and reported, never overwritten.

## Design System Intelligence

In the [five-layer model](../design-system/principles.md#the-5-layer-token-hierarchy),
**tokens propagate through code, patterns only through knowledge** — a changed pattern reaches
no page until an agent finds every page that followed it, which is why pattern usage is marked
in the code (`data-design-pattern`) and indexed in the manifest (see the design loop below).

`design-system/` holds layers 4 and 5:

- `principles.md` — heuristics, paradigm profiles, the change decision tree
- `patterns/*.md` — composition patterns, one file per page archetype; `urbicon pattern`
  with no name lists what the bundle ships

Served by `urbicon principles` / `urbicon pattern` out of the `design-content` bundle.

## The design loop

Serving knowledge is only half of it. The loop is generate → validate → judge → synthesise:

- **`urbicon validate`** lints generated markup: deterministic rules, a token whitelist,
  heuristics. Over several files it also lists habits that only show when counted across the
  project, as advice.
- **`data-design-pattern` markers + `design.manifest.md`** persist design intent per
  consumer project, maintained consumer-side through `context` / `record-decision` /
  `sync-manifest`.
- **`urbicon principles --rubric`** serves the 1–5 judge rubric.
- **The design verbs** — onboard, adopt, compose, redesign, polish, critique, fix, retheme,
  audit, migrate — ship as the local skill in `@urbicon-ui/design`.
- **Enforcement is local**: a `PostToolUse` hook (`urbicon hook`) and CI (`urbicon validate`)
  turn the loop from advisory into required. Correctness always gates; the craft axis is
  opt-in via `--craft-floor`. Templates ship under `@urbicon-ui/design/templates`.

**What it is measured to do — and not to do.** Blind-judged A/B runs support one claim: the loop
holds generated markup on the token system — on a budget model, a run reading the installed
package on its own failed `validate` where the wired run passed it. Three things it does **not**
do, each measured rather than assumed: it does not raise design-craft scores, and more principle
prose in the primer did not change that in the one run that tried it, which is why
`CORE_PRINCIPLES` stays small; it does not make runs cheaper; and a clean gate is not the same
as correct. The token check knows the library's own roots — `text-on-surface-muted` or
`bg-surface-made-up` fails — but a colour class on a root it does not know, such as
`bg-made-up-token`, passes, because it cannot be told apart from a project's own colour. Public
claims are held to this list.
