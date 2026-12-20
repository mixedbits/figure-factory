---
name: release
description: Build and release FigureFactory. Use when building, versioning, tagging, publishing or releasing any FigureFactory package (the core `figurefactory`, `figurefactory-png`, the MCP server) or producing the MCP server's downloadable bundles.
---

# Build and release FigureFactory

A release is public and can't be taken back. Follow these steps in order; stop at the first failure and report it.

## 1. Before anything

- The owner has asked for this release in the conversation. **Never push a tag, create a GitHub release or publish to
  npm without the owner's explicit go-ahead for that step in the conversation.** Ask again at step 6.
- Work on a clean checkout of `main` at the commit to release: `git status --porcelain` prints nothing and
  `git rev-parse HEAD` equals `git rev-parse origin/main` after `git fetch origin`.
- Commit with the identity the repository's maintainer has configured (`git config user.name` and `user.email`, or
  the identity you were given for this repository). Never invent one, and never print an e-mail address or a token.
- npm publishing needs the owner's npm account. Stop and ask the owner to run `npm publish` themselves, or to provide
  authentication in the environment. Never print, echo or commit a token.

## 2. Versions

- The packages: the core `figurefactory` (the repository root), `figurefactory-png` (`packages/png`) and, when
  `packages/mcp` exists, the MCP server. Each has its own version in its `package.json`.
- Choose each version by semver from what changed since its last tag: a fix is a patch; something added is a minor;
  something removed or changed in meaning is a major (before 1.0.0, a minor). A package with no change keeps its
  version.
- The format's version (`"version": 1` in a spec, `FORMAT_VERSION` in `src/format.ts`) is not a package version and
  does not change with a release. Within format version 1 a change only adds.
- When the core's version changes, update the exact `figurefactory` version that `figurefactory-png` (peer) and the
  MCP server (dependency) name, then `pnpm install` so `pnpm-lock.yaml` follows.
- At the first release (FE11), remove `"private": true` from each package to be published.
- Add an entry at the top of `CHANGELOG.md` (create it at the first release): the version, the date, and what
  changed for someone using the package, one line each.
- Commit the version change on a branch and land it through a PR as `AGENTS.md` says; then return to step 1 on the
  merged commit.

## 3. Checks (every one must pass)

Run with `HOME` set to a temporary directory, from the repository's root:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build && git diff --exit-code -- dist packages/*/dist && test -z "$(git status --porcelain)"
pnpm test              # includes the core's manifest test: the core has no runtime dependencies
pnpm conformance
pnpm mount-test        # needs Chromium: pnpm exec playwright-core install chromium
pnpm png-check         # when packages/png exists
pnpm run notices       # licences and notices of what each package ships
```

Then the **public-readiness scan** over exactly what will ship. For each package, list its files with
`npm pack --dry-run --json --ignore-scripts` (in the package's directory), and search them:

```sh
grep -nIE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}|/Users/|/home/|[A-Z]:\\Users|PRIVATE KEY|(ghp|gho|npm|sk)_[A-Za-z0-9]{16,}' <files>
```

Read every hit, and look through the shipped notes and examples for personal names, machine names, and model or
provider names (allowed only in setup notes for the harness they are for). Fix anything found through a PR before
going on.

## 4. Build the MCP server bundles (when `packages/mcp` exists)

One bundle per platform that resvg-js ships a prebuilt binary for:

| Bundle | resvg-js binary package |
|---|---|
| `darwin-arm64`, `darwin-x64` | `@resvg/resvg-js-darwin-arm64`, `-darwin-x64` |
| `linux-x64-gnu`, `linux-arm64-gnu` | `@resvg/resvg-js-linux-x64-gnu`, `-linux-arm64-gnu` |
| `linux-x64-musl`, `linux-arm64-musl` | `@resvg/resvg-js-linux-x64-musl`, `-linux-arm64-musl` |
| `win32-x64`, `win32-arm64` | `@resvg/resvg-js-win32-x64-msvc`, `-win32-arm64-msvc` |

For each platform:

1. Deploy the server with its production dependencies into an empty directory, installing for that platform:
   `pnpm --filter <mcp package name> deploy --prod --os <os> --cpu <cpu> [--libc <glibc|musl>] out/bundle/<platform>`.
   The directory holds real files, not links out of it.
2. Check that it holds exactly one `@resvg/resvg-js-<platform>` package, the one for its platform, with its `.node`
   binary as published. The binary comes from the registry through the lockfile; never rebuild, patch or replace it.
3. Write its notices: `node scripts/notices.ts --write out/bundle/<platform>`. This adds `LICENSE` and `NOTICE`
   (FigureFactory's, if missing), `THIRD-PARTY-NOTICES.md`, and `licenses/` with each dependency's licence text, the
   MPL-2.0 text and resvg-js's source repository, and the fonts' OFL text. It then checks the bundle and must print
   no `FAIL`. **A bundle without its notices is not released.**
4. Archive it as `figurefactory-mcp-<version>-<platform>.tar.gz` (`.zip` for Windows) in `out/release/`.

Then `cd out/release && shasum -a 256 * > SHA256SUMS`.

The resvg binary is built from Rust crates under MIT, Apache-2.0 and BSD licences as well as MPL-2.0. If resvg-js
does not ship their notices, tell the owner before the first bundle is released.

## 5. Publish to npm (only when the owner says go)

For each package whose version changed, in dependency order (core, then `figurefactory-png`, then the MCP server):
ask the owner to run `npm publish` in its directory, or run it with the authentication they provided. Publish exactly
what the tagged commit builds.

## 6. Tag and GitHub release (only when the owner says go)

- `git tag -a v<version> -m "FigureFactory <version>"` on the released commit (for several packages, the core's
  version, with every package's version in the notes), and `git push origin v<version>` once the owner has said go.
- `gh release create v<version> --title "FigureFactory <version>" --notes-file <notes> out/release/*`: the notes
  are the changelog entry; the bundles and `SHA256SUMS` are attached.

## 7. After

On this machine's platform, in a new empty directory:

- `npm install <package>@<version>` for each package published; draw an example with the core
  (`node -e 'import("figurefactory").then(m => console.log(m.renderFigure({version: 1, type: "flow", nodes: [{id: "a", label: "A"}], edges: []}).ok))'`
  prints `true`), and with the PNG package make a PNG.
- Download this platform's bundle from the release, check it against `SHA256SUMS`, unpack it, check that `LICENSE`,
  `NOTICE`, `THIRD-PARTY-NOTICES.md` and `licenses/` are in it, run `node scripts/notices.ts --bundle <dir>` from the
  repository on it, and start the server with its one command.

Report the versions, the tag, the release's address, the checksums, and the result of each check.
