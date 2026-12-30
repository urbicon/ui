# @urbicon-ui/design-engine

The deterministic core of the Urbicon UI **design loop** — one engine behind the
`urbicon` CLI, its editor hook and CI.

**Zero runtime dependencies.** Pure TypeScript over Web/Node built-ins; no framework,
no parser, no third-party packages.

## Modules

Each module is independent and also available as a subpath export.

| Import                                | What it does                                                                                                                                                                                                                                             | Question it answers                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `@urbicon-ui/design-engine/linter`    | Two-axis design linter: deterministic **correctness** rules (token whitelist, `dark:`/`focus:`, z-index, dynamic classes, Svelte 4 syntax) + system-agnostic **craft** heuristics (generic fonts, animated dimensions, grey-on-colour, touch targets, …) | _Is it correct — and does it look generic?_ |
| `@urbicon-ui/design-engine/manifest`  | Parse/edit `design.manifest.md` (product intent, token overrides, pattern usages, ADRs) + the validation-history ndjson; scan `data-design-pattern` markers                                                                                              | _What has this project decided?_            |
| `@urbicon-ui/design-engine/reference` | The CSS design-token reference text + design-system file parsers (principles topics, pattern entries) behind the CLI's `css-reference`/`principles`/`pattern`                                                                                            | _What does the token/pattern system say?_   |
| `@urbicon-ui/design-engine/rubric`    | The eight-criterion design-quality rubric                                                                                                                                                                                                                | _Is it good?_ (judged)                      |
| `@urbicon-ui/design-engine/search`    | Component-catalog + icon schemas, discovery rankers, and the `llm.txt` section parser behind the CLI's `find`/`get-component`/`icons`                                                                                                                    | _Which component/icon fits?_                |
| `@urbicon-ui/design-engine/theme`     | A theme from one hue (`urbicon theme`, the docs site's Theme Builder) + the CSS custom-property parser                                                                                                                                                   | _What does my brand colour look like here?_ |

The package root (`@urbicon-ui/design-engine`) re-exports all six.

<!-- typecheck -->

```ts
import { lintDesign } from '@urbicon-ui/design-engine/linter';
import { parseManifest, scanMarkers } from '@urbicon-ui/design-engine/manifest';
import { RUBRIC_CRITERIA, renderRubric } from '@urbicon-ui/design-engine/rubric';
```

## Notes

- Shipped as TypeScript source (no build step), like the rest of the Urbicon UI
  tooling — consume it with a TypeScript-aware runtime (Bun) or bundler.
- The linter's token whitelist is drift-guarded against the real CSS sources via a
  test; keep it in sync when foundation/semantic tokens change.

The engine is consumed by [`@urbicon-ui/design`](https://www.npmjs.com/package/@urbicon-ui/design)
(the `urbicon` CLI), a thin surface over it.
