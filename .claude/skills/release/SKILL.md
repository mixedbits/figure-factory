---
name: release
description: Build and release FigureFactory. Use when building, versioning, tagging, publishing or releasing any FigureFactory package (the core `figurefactory`, `figurefactory-png`, `figurefactory-chess`, the MCP server) or producing the MCP server's downloadable bundles.
---

# Build and release FigureFactory

A release is public and can't be taken back. Follow these steps in order; stop at the first failure and report it.

## 1. Before anything

- The owner has asked for this release in the conversation. **Never push a tag, create a GitHub release or publish to
  npm without the owner's explicit go-ahead for that step in the conversation.** Ask again at step 6.
- Work on a clean checkout of `main` at the commit to release: `git status --porcelain` prints nothing and
  `git rev-parse HEAD` equals `git rev-parse origin/main` after `git fetch origin`.
- Commit with the identity the repository's maintainer has configured, or the identity you were given for this
  repository. Check that one is set without printing it; if this prints nothing, stop and ask:

  ```sh
  git config user.name >/dev/null && git config user.email >/dev/null && echo set
  ```

  Never invent an identity, and never print an e-mail address or a token.
- npm publishing needs the owner's npm account. Stop and ask the owner to run `npm publish` themselves, or to provide
  authentication in the environment. Never print, echo or commit a token.

## 2. Versions

- The packages: the core `figurefactory` (the repository root), `figurefactory-png` (`packages/png`), `figurefactory-chess` (`packages/chess`) and, when
  `packages/mcp` exists, the MCP server. Each has its own version in its `package.json`.
- Choose each version by semver from what changed since its last tag: a fix is a patch; something added is a minor;
  something removed or changed in meaning is a major (before 1.0.0, a minor). A package with no change keeps its
  version.
- The format's version (`"version": 1` in a spec, `FORMAT_VERSION` in `src/format.ts`) is not a package version and
  does not change with a release. Within format version 1 a change only adds.
- When the core's version changes, update the exact `figurefactory` version that `figurefactory-png` and `figurefactory-chess` (peer) and the
  MCP server (dependency) name, and the `figurefactory-chess` version the MCP server names (peer and dev), then `pnpm install` so `pnpm-lock.yaml` follows.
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

Skip exactly these, which hold third-party copyright and licence notices copied verbatim (their licences require
them as they are): `THIRD-PARTY-NOTICES.md`, anything under `licenses/` or `scripts/licenses/`, the fonts' `LICENSE`
(`fonts/LICENSE`), and files byte-identical to a recorded upstream file in `scripts/notices.json`. Every other hit
fails. Read each one, and look through the shipped notes and examples for personal names, machine names, and model
or provider names (allowed only in setup notes for the harness they are for). Fix anything found through a PR before
going on.

## 4. Build the MCP server bundles (when `packages/mcp` exists)

**Hard stop: the notices of the Rust crates in resvg-js's binaries.** The `@resvg/resvg-js-<platform>` packages
ship a native binary and no licence for the crates built into it. `scripts/licenses/resvg-js-<version>-crates.md`
holds them, for the resvg-js version in `pnpm-lock.yaml`, with its SHA-256 under `crates` in
`scripts/notices.json`. If it is missing for that version, or resvg-js's version has changed, regenerate it first
(`sh scripts/licenses/resvg-js-crates.sh <version>`, which needs cargo and cargo-about), review it, record its
SHA-256, and record the new version's published files with `node scripts/notices.ts --record @resvg/resvg-js@<version>`
and the same for each of the 8 `@resvg/resvg-js-<platform>` packages (it refuses unless the tarball's sha512 equals
the registry's and the lockfile's integrity), through a PR. The same holds for `@resvg/resvg-wasm`'s WebAssembly binary, which is built
from the same crates, if a bundle carries it (`scripts/licenses/resvg-wasm-<version>-crates.md`, keyed `@resvg/resvg-wasm@<version>` under
`crates`). No bundle is released without them: the notices check fails a bundle that holds a recorded binary
without its crates' notice, and any native or WebAssembly binary that is not recorded.

**Hard stop: the licence texts of the libraries compiled into the MCP SDK's v2.** The published files of
`@modelcontextprotocol/server` and `@modelcontextprotocol/core` have other libraries compiled in (ajv, fast-uri and
others) without their licences. `scripts/licenses/mcp-sdk-<version>-bundled.md` holds them, for the SDK version in
`pnpm-lock.yaml`, with its SHA-256 under `bundled` in `scripts/notices.json` for each of the two packages. If the
SDK's version has changed, regenerate it first (`sh scripts/licenses/mcp-sdk-bundled.sh <version>`, which stops on a
licence off the allowlist), review its diff, record its SHA-256, and record the new version's published files with
`node scripts/notices.ts --record @modelcontextprotocol/server@<version>` and the same for `core`, through a PR. The
notices check fails a package or bundle that holds any recorded file of the SDK, or an SDK v2 package, without it.

**If a bundler that merges packages into one file is ever added** (esbuild, rolldown, ncc or the like, for the
server or for anything else that ships), the merged packages' licence texts must be generated and carried by hand,
as `scripts/licenses/mcp-sdk-bundled.sh` does for the SDK: the notices check knows packages by their folders and
their published files' digests, and cannot see code inlined into another file.

One bundle for each of these 8 platforms, which resvg-js ships prebuilt binaries for:

| Bundle | resvg-js binary package |
|---|---|
| `darwin-arm64`, `darwin-x64` | `@resvg/resvg-js-darwin-arm64`, `-darwin-x64` |
| `linux-x64-gnu`, `linux-arm64-gnu` | `@resvg/resvg-js-linux-x64-gnu`, `-linux-arm64-gnu` |
| `linux-x64-musl`, `linux-arm64-musl` | `@resvg/resvg-js-linux-x64-musl`, `-linux-arm64-musl` |
| `win32-x64`, `win32-arm64` | `@resvg/resvg-js-win32-x64-msvc`, `-win32-arm64-msvc` |

For each platform:

1. `node scripts/bundle.ts packages/mcp <platform> out/bundle/<platform>`. It deploys the server with its
   production dependencies as real files (`pnpm --filter <name> deploy --prod --config.node-linker=hoisted
   --os=<os> --cpu=<cpu> [--libc=<glibc|musl>] <dir>`; the flags take the `=` form, or they swallow the directory),
   removes pnpm's metadata files and gives workspace dependencies their versions (pnpm writes the workspace's
   absolute path into both), keeps only that platform's resvg-js binary, as published, writes `LICENSE`, `NOTICE`,
   `THIRD-PARTY-NOTICES.md` and `licenses/` (each package's licence text, the MPL-2.0 text and resvg-js's source,
   the notices of the Rust crates, the fonts' OFL text), and runs the notices check on the bundle, which fetches
   each third-party package's tarball from the registry (`npm pack`; kept in `out/published/` under its
   integrity, hashed against the lockfile's sha512 and unpacked again on every run, so nothing written there can
   stand for what was published) and fails any file that is not byte for byte as published, any extra file and any missing one. It must print no
   `FAIL`. **A bundle without its notices is not released.** Never rebuild, patch or replace a binary.
2. Run the public-readiness scan of step 3 over every file in `out/bundle/<platform>`, not only what `npm pack`
   lists, `node_modules/.bin/` and every other dot-folder included. Once the notices check has passed, every file
   in a third-party package folder (not `node_modules/figurefactory*`) is verified byte for byte against its
   package's published tarball, itself checked against the lockfile's integrity. In those verified files only, a hit
   of the e-mail pattern is exempt (an author's address in a manifest or a licence). Every other hit fails, with the
   exemptions of step 3 and a resvg-js binary recorded as published (it holds its builder's paths); except that a
   hit in a verified file which is the upstream authors' own text may pass when read and named, file and line, in
   the release report (with the SDK's v2 at 2.6.0 there are none: its files are recorded upstream files, and the
   other hits are e-mail examples in `zod`'s tests). A hit in FigureFactory's own files, in a dot-folder or in a file not verified as published always fails.
3. Archive it as `figurefactory-mcp-<version>-<platform>.tar.gz` (`.zip` for Windows) in `out/release/`, list the
   archive (`tar -tzf` or `unzip -l`) and check the names hold no path of this machine.

Each add-on (`figurefactory-chess`) is a download of its own, and **no bundle holds one**: check that
`out/bundle/*/node_modules` has no add-on's folder. Pack it with `pnpm --filter figurefactory-chess pack
--pack-destination "$PWD/out/release"`, run the scan of step 3 over what it holds, and try it as
`packages/mcp/README.md` says, in a server unpacked from its archive: without it `--add-on chess` says what to
download, and with it a board is drawn.

Then `cd out/release && shasum -a 256 * > SHA256SUMS`.

## 5. Publish to npm (only when the owner says go)

For each package whose version changed, in dependency order (core, then `figurefactory-png` and `figurefactory-chess`, then the MCP server):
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
