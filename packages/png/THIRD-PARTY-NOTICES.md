# Third-party notices

## Liberation Sans 2.1.5 (bundled, in `fonts/`)

`LiberationSans-Regular.ttf`, `LiberationSans-Bold.ttf` and `LiberationSans-Italic.ttf`, unmodified, from
<https://github.com/liberationfonts/liberation-fonts> (release 2.1.5).

Digitized data copyright (c) 2010 Google Corporation with Reserved Font Arimo, Tinos and Cousine.
Copyright (c) 2012 Red Hat, Inc. with Reserved Font Name Liberation.

Licensed under the SIL Open Font License, Version 1.1: the full text is in [`fonts/LICENSE`](fonts/LICENSE). The
fonts are shipped as they were released; a modified copy would have to drop the name "Liberation".

## resvg-js 2.6.2 and resvg-wasm 2.6.2 (dependencies, installed from the registry; not bundled)

`@resvg/resvg-js` and its prebuilt binary for the platform (`@resvg/resvg-js-<platform>`), and `@resvg/resvg-wasm`, from
<https://github.com/yisibl/resvg-js>. Licensed under the Mozilla Public License 2.0
(<https://mozilla.org/MPL/2.0/>). This package uses them unmodified, through their published interfaces; their source
is available from the address above. Their binaries are built from resvg and the libraries it uses (usvg, tiny-skia,
fontdb, rustybuzz, ttf-parser, roxmltree, svgtypes and others), each under its own licence (MPL-2.0, MIT,
Apache-2.0 or BSD); a copy of this package that bundled the binaries would carry their notices too. Those of the crates
in resvg-wasm's WebAssembly module are in
[`scripts/licenses/resvg-wasm-2.6.2-crates.md`](../../scripts/licenses/resvg-wasm-2.6.2-crates.md), written by
`scripts/licenses/resvg-wasm-crates.sh`; those of resvg-js's native binaries are written the same way by the release
check.
