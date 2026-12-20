#!/bin/sh
# Writes scripts/licenses/resvg-wasm-<version>-crates.md: the notices of the Rust crates built into resvg-wasm's
# WebAssembly module, which its npm package does not carry. The same as resvg-js-crates.sh (beside this file, on the
# release branch) for the wasm32-unknown-unknown target. Run it whenever the resvg-wasm version changes, review the
# diff, and record the new file's SHA-256 in scripts/notices.json.
#
#   sh scripts/licenses/resvg-wasm-crates.sh 2.6.2
#
# Needs git, npm, a Rust toolchain (cargo) and cargo-about (`cargo install --locked cargo-about --features cli`).
# resvg-js commits no Cargo.lock, so one is generated and each crate is pinned to the version the module was built
# with (read from the paths the module holds), where crates.io still has that version.
set -eu
VERSION="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/resvg-wasm-$VERSION-crates.md"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git clone -q --depth 1 --branch "v$VERSION" https://github.com/yisibl/resvg-js.git "$WORK/src"
mkdir "$WORK/npm"
(cd "$WORK/npm" && npm pack --silent "@resvg/resvg-wasm@$VERSION" >/dev/null && tar -xzf "resvg-resvg-wasm-$VERSION.tgz")
strings -a "$WORK/npm/package/index_bg.wasm" | grep -oE '(registry/src/[^/]+|registry\\src\\[^\\]+|checkouts)[/\\][a-zA-Z0-9_.-]+-[0-9]+\.[0-9]+\.[0-9]+[^/\\]*' | sed -E 's#.*[/\\]##' | sort -u > "$WORK/built.txt"

cat > "$WORK/about.toml" <<'TOML'
accepted = ["MIT", "Apache-2.0", "MPL-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unicode-3.0"]
targets = ["wasm32-unknown-unknown"]
ignore-build-dependencies = true
ignore-dev-dependencies = true
TOML

cd "$WORK/src"
cargo generate-lockfile -q
locked() { grep -A1 '^name = ' Cargo.lock | paste - - - | awk '{print $3"-"$6}' | tr -d '"' | sort -u; }
for round in 1 2 3; do
  locked > "$WORK/locked.txt"
  for crate in $(comm -23 "$WORK/built.txt" "$WORK/locked.txt"); do
    name="$(echo "$crate" | sed -E 's/-[0-9]+\.[0-9]+\.[0-9]+.*$//')"
    want="${crate#"$name"-}"
    for have in $(grep -A1 "^name = \"$name\"$" Cargo.lock | grep version | tr -d '"' | awk '{print $3}'); do
      cargo update -q -p "$name@$have" --precise "$want" 2>/dev/null && break
    done
  done
done
locked > "$WORK/locked.txt"
UNPINNED="$(comm -23 "$WORK/built.txt" "$WORK/locked.txt" | paste -sd ' ' -)"

cargo about generate -c "$WORK/about.toml" "$HERE/about.hbs" --locked -o "$WORK/crates.md"
RUST_DOC="$(rustc --print sysroot)/share/doc/rust/licenses"

{
  echo "# Rust crates in resvg-wasm $VERSION's WebAssembly module"
  echo
  echo "The \`@resvg/resvg-wasm\` package holds a WebAssembly module (\`index_bg.wasm\`) built from resvg-js (MPL-2.0,"
  echo "<https://github.com/yisibl/resvg-js>, tag v$VERSION) and the Rust crates below, statically linked, with the Rust"
  echo "standard library. Written by \`scripts/licenses/resvg-wasm-crates.sh $VERSION\` with cargo-about, for the"
  echo "wasm32-unknown-unknown target. Crate versions are those the module was built with, where crates.io still has them."
  if [ -n "$UNPINNED" ]; then
    echo "Not there any more, so a newer version under the same licence is listed: $UNPINNED."
  else
    echo "Every one was."
  fi
  echo
  echo "## The Rust standard library"
  echo
  echo "Licensed under MIT OR Apache-2.0 (<https://github.com/rust-lang/rust>)."
  echo
  echo '```text'; cat "$RUST_DOC/MIT.txt"; echo '```'
  echo
  echo '```text'; cat "$RUST_DOC/Apache-2.0.txt"; echo '```'
  echo
  echo "## The crates"
  cat "$WORK/crates.md"
} | tr -d '\r' > "$OUT"
echo "wrote $OUT"
shasum -a 256 "$OUT"
