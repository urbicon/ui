# Versioning

This repo uses **Conventional Commits → git-cliff → Changelog** as its versioning pipeline. Commits are the source of truth — correct types and scopes drive the changelog automatically. All packages use **unified versioning** — every package shares the same version as root.

Quick reference (when/which-level) lives in the `release-bump` skill (`.claude/skills/release-bump/`); this file is the full detail.

## When to bump

Bump **after pushing a coherent set of changes**. Bump proactively — don't wait for the user to ask. A good rule of thumb:

- Multiple small commits in one session? → **bump once at the end**, not after each commit
- Do **not** bump if there are uncommitted changes, failing lint, or work-in-progress

## Which bump level

| Bump level | Command              | When to use                                                                                |
| ---------- | -------------------- | ------------------------------------------------------------------------------------------ |
| **Patch**  | `bun run bump`       | `fix`, `docs`, `refactor`, `chore`, `style`, `test`, `perf` — no new user-facing features  |
| **Minor**  | `bun run bump:minor` | `feat` — new component, new prop, new capability                                           |
| **Major**  | `bun run bump:major` | `feat!:` or a `BREAKING CHANGE:` footer — removal of props, renamed APIs, changed defaults |

`bun run bump` is an alias for `bun run bump:patch` (the most common case).

## The pre-launch window

Decided 2026-08-14, written down 2026-09-03. Until the public launch of ui.urbicon.de is
**announced** (it is technically complete: public repo, npm publishing, deployed docs), the table
above has one exception: a set containing `feat!:` / `BREAKING CHANGE:` commits is released as a
**minor**, not a major. There are no third-party consumers yet — the only consumers are the
maintainer's own apps — so a major bump would protect nobody, and neither would the `^` range.
Between 8.11.0 and 8.17.0 this shipped 13 breaking commits in six minors.

What it means for anyone on 8.x:

- **`^8.x` is not a promise.** Pin with `~` (or exactly) and treat every minor as a deliberate
  upgrade: read `CHANGELOG.md` → **Breaking Changes** and the `MIGRATION.md` shipped inside the
  package (`node_modules/@urbicon-ui/blocks/docs/MIGRATION.md`, `…/table/docs/MIGRATION.md`).
  `sv add @urbicon-ui` writes `~`.
- **The packages move together, patches too.** `table`, `auth` and `docs` name `blocks` as a peer of
  their own minor that is no older than they are (`~8.57.1` in 8.57.1), so raise all of them in one
  install. After raising one alone npm stops with
  `ERESOLVE` and pnpm 11 warns; Bun 1.5 says nothing.
- **`MIGRATION.md` groups entries by the release that shipped the change** (`## 8.14.0`), never by
  a future major.
- **Every breaking commit carries `!` in its subject.** The subject is the signal a `git log`
  reader gets without opening the commit; git-cliff groups on it and on a `BREAKING CHANGE:`
  footer alike (`cliff.toml` reads the footer — a `body` matcher never sees one). **Wrap the
  footer, but never open a wrapped line with a word that holds a colon**: git-cliff joins the
  footer's first paragraph into one changelog note, and commitlint rejects a footer line over 100
  characters — yet a line starting with `changed:` reads as the next footer and ends the note
  there. Inline code is safe: `cliff.toml` joins a line that opens with a backtick to the one
  before it. A blank line ends the note as well.

The window closes with the launch announcement: that release is **9.0.0**, and from then on the
table applies without exception.

## What the bump scripts do

`scripts/bump.sh` refuses a dirty tree (`bundle-size.baseline.json` is the one file allowed to be modified), a shallow clone, and a clone missing the tag of any release commit in its history — git-cliff rebuilds the whole changelog from the history and tags it can see, so either would drop or merge past releases (it prints the `git fetch` that fixes it). Before any of the steps below, it runs the build/test verification (skippable together via `BUMP_SKIP_VERIFY=1`) and then `bun run size --check` against `bundle-size.baseline.json`, aborting the bump on unexplained bundle growth until the baseline is updated deliberately. The script itself calls no node/npm, but the verification needs Node installed: `bun run test` runs every package's own `test` script, and those that name plain `vitest run` run on Node, as in CI.

1. Computes the next version from the root `package.json` and the bump level, and writes it there (`bun -e`)
2. Sets every non-private `package.json` under `packages/` to the same version, and rewrites an explicit semver range on a bumped sibling to `^<major>.0.0` — `workspace:` ranges stay untouched, and `bun pm pack` writes the version into them (`workspace:~` becomes `~X.Y.Z`)
3. Runs `bun install` so the lockfile follows
4. Runs `bunx git-cliff --tag vX.Y.Z --output CHANGELOG.md` — regenerates the full changelog
5. Stages exactly the files it touched — plus the lockfile if the install changed it, and a baseline updated ahead of the run — and creates a single release commit: `chore: release vX.Y.Z`
6. Creates annotated git tag `vX.Y.Z` on HEAD

A failure in any of these steps rolls back to the commit the bump started from and deletes the tag.

Result: one release commit + one annotated tag on HEAD. The tag on HEAD is critical — pushing it is what starts the release. Push with `git push --follow-tags`, or land the commit through a PR ([Releasing through a pull request](#releasing-through-a-pull-request)). **Never edit `CHANGELOG.md` manually** — it is fully auto-generated.

**Where publishing actually happens.** The tag triggers `.github/workflows/release.yml`, which both gates and publishes: a `gate` job runs lint, typecheck, unit tests and e2e against the tagged commit (e2e only when CI has not already passed on it) and packs the tarballs, then a separate `publish` job uploads them over npm trusted publishing (OIDC — no long-lived token, and no `bun install` in the credential-bearing job). Live since 2026-08-01 (v6.48.1). The docs site is deployed separately by `.github/workflows/deploy.yml`, after a green pipeline — but a green CI run deploys only a version npm already has, so a release goes live from its Release run, after the publish. See [DECISIONS.md](DECISIONS.md#the-publishing-job-holds-a-credential-and-nothing-else).

**`apps/*` are intentionally out of scope.** The bump only scans `packages/`, and the version write is additionally guarded to non-private packages. `apps/docs` is a private, never-published app, so it keeps its own `package.json` version (currently `0.0.1`) rather than tracking the library version — a private app sharing the public library version would be misleading. This is by design, not a drift to fix.

## Releasing through a pull request

The release commit can reach `main` through a PR instead of a direct push. The tag then comes second, and it cannot be the one `bump.sh` made: that one points at the branch commit, and the squash merge puts a different commit on `main`.

1. Run the bump on a branch, then delete its tag right away (`git tag -d vX.Y.Z`) — pushed, it would start the Release run on a commit that never reaches `main`.
2. Push the branch, open the PR, and squash-merge it with the title exactly `chore: release vX.Y.Z` — delete the ` (#N)` GitHub appends. Merge only while `main` has not moved since the bump (after `git fetch origin`, `origin/main` is still the release commit's parent): the ruleset does not require an up-to-date branch, and the bump computed the version and the changelog without whatever `main` gained since. If it has moved, close the PR and bump again on current `main`.
3. Tag the merge commit, annotated and signed, and push only the tag:

   ```bash
   git fetch origin
   git tag -a -s vX.Y.Z -m vX.Y.Z "$(gh pr view <N> --json mergeCommit --jq .mergeCommit.oid)"
   git push origin vX.Y.Z
   ```

No GitHub Release objects — `CHANGELOG.md` is the release note, so no `gh release create` in any form. With `--target main` it would also cut the tag itself: lightweight, unsigned, and on whatever `main` points at by then.

Between the merge and the publish the docs site stays on the previous release, and commits merged in that window do not deploy either: the Release run puts the release commit live, the next push to `main` (or a manual run of `deploy.yml`) the commits after it.

## Commit types → Changelog sections

| Commit type | Changelog section | When to use                                |
| ----------- | ----------------- | ------------------------------------------ |
| `feat`      | Features          | New capability or user-facing behavior     |
| `fix`       | Bug Fixes         | Corrects broken behavior                   |
| `refactor`  | Refactoring       | Code restructuring without behavior change |
| `perf`      | Performance       | Measurable performance improvement         |
| `docs`      | Documentation     | Docs, comments, CLAUDE.md                  |
| `style`     | Styling           | Formatting, whitespace (no logic change)   |
| `test`      | Testing           | Adding or fixing tests                     |
| `build`     | Build System      | Build config, dependencies                 |
| `ci`        | CI/CD             | CI pipeline changes                        |
| `chore`     | Miscellaneous     | Tooling, version bumps, cleanup            |

## Scope

Always scope by package when the change is package-specific: `feat(blocks): ...`, `fix(table): ...`, `docs(i18n): ...`. Omit scope for cross-cutting changes.
