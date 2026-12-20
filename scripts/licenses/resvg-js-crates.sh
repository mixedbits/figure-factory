#!/bin/sh
# Writes scripts/licenses/resvg-js-<version>-crates.md: the notices of the Rust crates built into resvg-js's
# prebuilt binaries, which its npm packages do not carry. Run it whenever the resvg-js version changes, review the
# diff, and record the new file's SHA-256 in scripts/notices.json.
#
#   sh scripts/licenses/resvg-js-crates.sh 2.6.2
#
# Needs git, npm, a Rust toolchain (cargo) and cargo-about (`cargo install --locked cargo-about --features cli`).
# resvg-js commits no Cargo.lock, so one is generated and each crate is pinned to the version its binaries were built
# with (read from the paths the binaries hold), where crates.io still has that version.
set -eu
VERSION="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/resvg-js-$VERSION-crates.md"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git clone -q --depth 1 --branch "v$VERSION" https://github.com/yisibl/resvg-js.git "$WORK/src"
mkdir "$WORK/npm"
for platform in darwin-arm64 darwin-x64 linux-x64-gnu linux-arm64-gnu linux-x64-musl linux-arm64-musl win32-x64-msvc win32-arm64-msvc; do
  (cd "$WORK/npm" && npm pack --silent "@resvg/resvg-js-$platform@$VERSION" >/dev/null && tar -xzf "resvg-resvg-js-$platform-$VERSION.tgz" && mv package "$platform")
done
for binary in "$WORK"/npm/*/*.node; do
  strings -a "$binary" | grep -oE '(registry/src/[^/]+|registry\\src\\[^\\]+|checkouts)[/\\][a-zA-Z0-9_.-]+-[0-9]+\.[0-9]+\.[0-9]+[^/\\]*' | sed -E 's#.*[/\\]##'
done | sort -u > "$WORK/built.txt"

cd "$WORK/src"
cargo generate-lockfile -q
locked() { grep -A1 '^name = ' Cargo.lock | paste - - - | awk '{print $3"-"$6}' | tr -d '"' | sort -u; }
# fontconfig-parser is not in the binaries' paths; 0.5.6 is the newest that uses roxmltree 0.19, as they do.
cargo update -q -p fontconfig-parser --precise 0.5.6 || true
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

cargo about generate -c "$HERE/about.toml" "$HERE/about.hbs" --locked -o "$WORK/crates.md"
RUST_DOC="$(rustc --print sysroot)/share/doc/rust/licenses"
MIMALLOC="$(find "${CARGO_HOME:-$HOME/.cargo}/registry/src" -path '*libmimalloc-sys-*/c_src/mimalloc/v2/LICENSE' | sort | tail -1)"

{
  echo "# Rust crates in resvg-js $VERSION's prebuilt binaries"
  echo
  echo "The \`@resvg/resvg-js-<platform>\` packages hold a binary built from resvg-js (MPL-2.0,"
  echo "<https://github.com/yisibl/resvg-js>, tag v$VERSION) and the Rust crates below, statically linked, with the Rust"
  echo "standard library and mimalloc. Written by \`scripts/licenses/resvg-js-crates.sh $VERSION\` with cargo-about,"
  echo "for the targets of the macOS (arm64, x64), Linux (x64, arm64; glibc and musl) and Windows (x64, arm64)"
  echo "binaries. Crate versions are those the binaries were built with, where crates.io still has them."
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
  echo "## mimalloc"
  echo
  echo "The allocator (<https://github.com/microsoft/mimalloc>), through the mimalloc and libmimalloc-sys crates."
  echo
  echo '```text'; cat "$MIMALLOC"; echo '```'
  echo
  echo "## The crates"
  cat "$WORK/crates.md"
} | tr -d '\r' > "$OUT"
echo "wrote $OUT"
shasum -a 256 "$OUT"
