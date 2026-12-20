# Working on FigureFactory (for agents)

What the engine does and how it is used is in [`README.md`](README.md); the format is in [`SPEC.md`](SPEC.md); the
roadmap and status are in [`PLAN.md`](PLAN.md).

## Pull requests

- One PR per step of [`PLAN.md`](PLAN.md), branched from `main` and opened against `main`. Update `PLAN.md` in the
  same PR.
- A separate agent reviews the diff; fix what it confirms before merging.
- **Anything that reads model text** (the reader, a new kind, a door that takes a spec or a path) gets an adversarial
  review with real payloads before it merges, and hostile-input tests: specs at and over the limits, markup in text,
  references to nothing, inherited object keys.
- **Code PRs:** merge (merge commit) once CI passes. While CI cannot run, merge once the local checks pass:
  `pnpm typecheck`, `pnpm build` (with `dist/` committed), `pnpm test`, `pnpm conformance` and `pnpm mount-test`
  (which needs Chromium: `pnpm exec playwright-core install chromium`).
- **Docs-only PRs** (only Markdown files): **don't wait for CI**. Merge after the review:
  `gh pr merge <n> --merge --admin`.
- Commits pushed after a PR merges aren't in it: open a new PR for them.
- Several sessions may work in this repository at once. If the main checkout is on someone else's branch or has their
  uncommitted changes, work in your own `git worktree` from `origin/main` instead of switching branches under them.

## Rules for every change

- `dist/` is committed: run `pnpm build` and commit what it changes. CI fails when `dist/` is not what the sources
  build.
- `src/help.ts`, `schema/figure.v1.schema.json` and the tables of `SPEC.md` are generated (`pnpm run help`,
  `pnpm run schema`, `pnpm run spec`); a test fails when they drift.
- The format is version 1: within it a change only adds (see the compatibility rule in the README). A change to what
  a recorded case does is recorded with `node conformance/run.ts --write`, and only when it is meant.
- The core has no runtime dependencies, and reads no file, no environment variable and nothing from the network.
- **The repository is public.** No personal names, no e-mail addresses, no home paths, no machine names, no keys or
  tokens, in files, commit messages or PR text. No model or provider names in fixtures, examples or notes; setup notes
  may name the harnesses and providers they are for.
  Third-party copyright and licence notices copied verbatim are exempt, since their licences require them as they
  are: `THIRD-PARTY-NOTICES.md`, `licenses/`, `scripts/licenses/` and the fonts' `LICENSE`.
- Any release (a version, a tag, a publish, a bundle) follows the release skill,
  [`.claude/skills/release/SKILL.md`](.claude/skills/release/SKILL.md); nothing ships without `pnpm run notices`
  passing.
- Commits made with an AI tool end with the `Co-Authored-By:` trailer that tool gives; PR descriptions end with the
  line it gives. Nothing else about the tool or the model goes into commits, PRs or files.
