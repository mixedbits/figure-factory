# Third-party notices

This package bundles nothing: its dependencies are installed from the registry, each with its own licence. A
downloadable bundle of the server holds them all, and its own `THIRD-PARTY-NOTICES.md` and `licenses/` list each
one with its licence text.

## The Model Context Protocol TypeScript SDK (dependency)

`@modelcontextprotocol/server` and `@modelcontextprotocol/core`, from
<https://github.com/modelcontextprotocol/typescript-sdk>, under the Apache License 2.0, with `zod` (MIT) and
`@opentelemetry/api` (Apache-2.0). The SDK's published files have other libraries compiled into them (ajv and
others, under MIT, BSD-2-Clause and BSD-3-Clause); a downloadable bundle carries their licence texts in
`licenses/mcp-sdk-<version>-bundled.md`.

## resvg-js 2.6.2 and resvg-wasm 2.6.2 (dependencies of figurefactory-png; not bundled)

`@resvg/resvg-js` and its prebuilt binary for the platform (`@resvg/resvg-js-<platform>`), and `@resvg/resvg-wasm`,
from <https://github.com/yisibl/resvg-js>. Licensed under the Mozilla Public License 2.0
(<https://mozilla.org/MPL/2.0/>). They are used unmodified, through their published interfaces; their source is
available from the address above. See `figurefactory-png`'s `THIRD-PARTY-NOTICES.md` for the crates built into
their binaries and the bundled Liberation Sans fonts.
