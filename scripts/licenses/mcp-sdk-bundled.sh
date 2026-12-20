#!/bin/sh
# Writes scripts/licenses/mcp-sdk-<version>-bundled.md: the licence texts of the libraries compiled into the
# published files of the MCP TypeScript SDK's v2 (`@modelcontextprotocol/server` and `@modelcontextprotocol/core`),
# which its npm packages do not carry. Run it whenever the SDK's version changes, review the diff, and record the new
# file's SHA-256 in scripts/notices.json.
#
#   sh scripts/licenses/mcp-sdk-bundled.sh 2.6.0
#
# Needs npm, curl, tar, grep, sed and awk. A library is found by the pnpm store path its sources had when the SDK was
# built (`node_modules/.pnpm/<name>@<version>/...`), which the published files keep in their source maps and region
# comments; its version is checked against the SDK's lockfile at the release's tag. The bundler's own runtime helpers
# (`//#region rolldown:runtime`) are listed too, with the rolldown version the lockfile names. The licence texts are
# copied from each library's npm package, as published, or, for a package that ships none, from its GitHub
# repository at the release's tag; a licence off the allowlist stops the script.
#
# Code the SDK's own sources say they took from elsewhere is found by the words "vendored from", "adapted from",
# "ported from" and "copied from" anywhere in the published files (source maps included). Each note found must be
# one of VENDORED below, which names the library, its version, its licence and the repository and tag its licence text
# is taken from; a note that is not there stops the script, to be read and added.
set -eu
VERSION="$1"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/mcp-sdk-$VERSION-bundled.md"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
ALLOWED=" MIT ISC BSD-2-Clause BSD-3-Clause Apache-2.0 0BSD "
VENDORED="vendored from https://standardschema.dev (spec v1, Jan 2025)|@standard-schema/spec|1.0.0|MIT|standard-schema/standard-schema|v1.0.0"
SDK="https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/refs/tags/%40modelcontextprotocol/server%40$VERSION"

cd "$WORK"
for name in server core; do
  npm pack --silent "@modelcontextprotocol/$name@$VERSION" >/dev/null
  mkdir "$name"
  tar -xzf "modelcontextprotocol-$name-$VERSION.tgz" -C "$name"
done
curl -fsSL "$SDK/pnpm-lock.yaml" -o lock.yaml

# Every library a published file names by its store path: "name version", and the SDK packages it is in.
for name in server core; do
  grep -rhoE '\.pnpm/[^/"]+/node_modules/(@[^/"]+/)?[^/"]+' "$name/package/dist" | sort -u | while read -r path; do
    lib="${path##*/node_modules/}"
    key="${path#.pnpm/}"
    key="${key%%/node_modules/*}"
    version="${key#"$(echo "$lib" | tr / +)@"}"
    version="${version%%_*}"
    echo "$lib $version $name"
  done
done | sort -u > found.txt
awk '{ print $1" "$2 }' found.txt | sort -u > libraries.txt

# The bundler's runtime helpers, with the rolldown version the SDK's build used (through tsdown).
RUNTIME_IN="$(for name in server core; do grep -rlq '//#region rolldown:runtime' "$name/package/dist" && echo "$name"; done | paste -sd ' ' -)"
if [ -n "$RUNTIME_IN" ]; then
  tsdown="$(awk '/^  packages\/server:$/ { on = 1; next } on && /^  [^ ]/ { exit } on && /^      tsdown:$/ { getline; getline; print $2; exit }' lock.yaml)"
  ROLLDOWN="$(awk -v key="  tsdown@$tsdown:" '$0 == key { on = 1; next } on && /^  [^ ]/ { exit } on && /^      rolldown: / { print $2; exit }' lock.yaml)"
  [ -n "$ROLLDOWN" ] || { echo "rolldown's version is not in the SDK's lockfile" >&2; exit 1; }
fi

# Every note of code taken from elsewhere, attributed through VENDORED: "note|library|version|licence|repo|tag|in".
for name in server core; do
  grep -rhoE '(^|[^A-Za-z])(vendored|adapted|ported|copied) from [^"\\]*' "$name/package/dist" | sed -E 's/^[^a-z]*//; s/[[:space:]]+$//' | sort -u | while read -r note; do
    entry="$(echo "$VENDORED" | awk -F'|' -v note="$note" '$1 == note')"
    [ -n "$entry" ] || { echo "\"$note\" in @modelcontextprotocol/$name: code taken from elsewhere that is not attributed in VENDORED" >&2; exit 1; }
    echo "$entry|$name"
  done
done > vendored-in.txt
awk -F'|' '{ key = $1"|"$2"|"$3"|"$4"|"$5"|"$6; in_[key] = in_[key] ? in_[key]" "$7 : $7 } END { for (key in in_) print key"|"in_[key] }' vendored-in.txt | sort > vendored.txt

licence_of() { sed -nE 's/^  "license": "([^"]+)".*/\1/p' "$1/package.json" | head -1; }
licence_files() { find "$1" -maxdepth 1 -type f \( -iname 'licen[cs]e*' -o -iname 'copying*' \) | sort; }
fence() {
  echo '```text'
  tr -d '\r' < "$1"
  [ -z "$(tail -c 1 "$1")" ] || echo
  echo '```'
}

mkdir libs
while read -r lib version; do
  grep -qE "^  '?$lib@$version'?:\$" lock.yaml || { echo "$lib@$version is not in the SDK's lockfile at $VERSION" >&2; exit 1; }
  (cd libs && npm pack --silent "$lib@$version" >/dev/null)
done < libraries.txt
[ -z "$RUNTIME_IN" ] || (cd libs && npm pack --silent "rolldown@$ROLLDOWN" >/dev/null)
for tarball in libs/*.tgz; do
  mkdir "${tarball%.tgz}"
  tar -xzf "$tarball" -C "${tarball%.tgz}"
done
dir_of() { echo "libs/$(echo "$1" | sed -E 's#^@##; s#/#-#')-$2/package"; }

# A library whose package ships no licence file: its licence from its GitHub repository, at the release's tag.
while read -r lib version; do
  dir="$(dir_of "$lib" "$version")"
  [ -z "$(licence_files "$dir")" ] || continue
  repo="$(grep -A3 '"repository"' "$dir/package.json" | grep -oE 'github\.com[:/][A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+' | head -1 | sed -E 's#^github\.com[:/]##; s#\.git$##')"
  for tag in "$(echo "$lib" | sed 's#@#%40#g')%40$version" "v$version" "$version"; do
    for file in LICENSE LICENSE.md LICENSE.txt; do
      url="https://raw.githubusercontent.com/$repo/refs/tags/$tag/$file"
      if [ -n "$repo" ] && curl -fsSL "$url" -o "$dir/../REPO-LICENSE" 2>/dev/null; then
        echo "$url" | sed 's#%40#@#g' > "$dir/../REPO-LICENSE.from"
        break 2
      fi
    done
  done
  [ -f "$dir/../REPO-LICENSE" ] || { echo "$lib@$version ships no licence file, and none was found in its repository" >&2; exit 1; }
done < libraries.txt

{
  echo "# Libraries compiled into the MCP TypeScript SDK $VERSION"
  echo
  echo "The published files of \`@modelcontextprotocol/server\` and \`@modelcontextprotocol/core\` $VERSION (Apache-2.0,"
  echo "<https://github.com/modelcontextprotocol/typescript-sdk>) have the libraries below compiled into them, and their"
  echo "packages do not carry these libraries' licences. Written by \`scripts/licenses/mcp-sdk-bundled.sh $VERSION\`: each"
  echo "library is named, with its version, by the paths its sources had when the SDK was built, kept in the published"
  echo "files; each version is the one in the SDK's lockfile at the tag \`@modelcontextprotocol/server@$VERSION\`; each"
  echo "licence text is copied from the library's npm package as published, or, where the package ships none, from its"
  echo "repository at the release's tag. Code the SDK's sources say they took from elsewhere (\"vendored from\" and the"
  echo "like) is listed with the library it came from, its licence text from that library's repository."
  while read -r lib version; do
    dir="$(dir_of "$lib" "$version")"
    licence="$(licence_of "$dir")"
    case "$ALLOWED" in *" $licence "*) ;; *) echo "$lib@$version: licence \"$licence\" is not on the allowlist" >&2; exit 1 ;; esac
    files="$(licence_files "$dir")"
    echo
    echo "## $lib $version"
    echo
    echo "Licence: $licence. In \`@modelcontextprotocol/$(awk -v lib="$lib" -v v="$version" '$1 == lib && $2 == v { print $3 }' found.txt | paste -sd ' ' - | sed 's# #` and `@modelcontextprotocol/#g')\`."
    if [ -z "$files" ]; then
      echo "Its package ships no licence file; the text is from its repository, <$(cat "$dir/../REPO-LICENSE.from")>."
      files="$dir/../REPO-LICENSE"
    fi
    for file in $files; do
      echo
      fence "$file"
    done
  done < libraries.txt
  while IFS='|' read -r note lib version licence repo tag in; do
    case "$ALLOWED" in *" $licence "*) ;; *) echo "$lib@$version: licence \"$licence\" is not on the allowlist" >&2; exit 1 ;; esac
    published="$(npm view "$lib@$version" license)"
    [ "$published" = "$licence" ] || { echo "$lib@$version: VENDORED says $licence, npm says $published" >&2; exit 1; }
    from=""
    for file in LICENSE LICENSE.md LICENSE.txt; do
      if curl -fsSL "https://raw.githubusercontent.com/$repo/refs/tags/$tag/$file" -o vendored-licence.txt 2>/dev/null; then
        from="https://raw.githubusercontent.com/$repo/refs/tags/$tag/$file"
        break
      fi
    done
    [ -n "$from" ] || { echo "$lib@$version: no licence file in $repo at $tag" >&2; exit 1; }
    echo
    echo "## $lib $version (vendored)"
    echo
    echo "Licence: $licence. In \`@modelcontextprotocol/$(echo "$in" | sed 's# #` and `@modelcontextprotocol/#g')\`, whose sources say \"$note\"."
    echo "The text is from its repository, <$from>."
    echo
    fence vendored-licence.txt
  done < vendored.txt
  if [ -n "$RUNTIME_IN" ]; then
    dir="$(dir_of rolldown "$ROLLDOWN")"
    curl -fsSL "https://raw.githubusercontent.com/rolldown/rolldown/refs/tags/v$ROLLDOWN/THIRD-PARTY-LICENSE" -o third-party.txt
    echo
    echo "## rolldown $ROLLDOWN (its runtime helpers)"
    echo
    echo "Licence: $(licence_of "$dir"). The bundler the SDK is built with adds its runtime helpers (\`//#region rolldown:runtime\`)"
    echo "to \`@modelcontextprotocol/$(echo "$RUNTIME_IN" | sed 's# #` and `@modelcontextprotocol/#g')\`. Its licence, then the licences of the code it is"
    echo "derived from (rollup and esbuild), from rolldown's \`THIRD-PARTY-LICENSE\` at the tag \`v$ROLLDOWN\`."
    for file in $(licence_files "$dir"); do
      echo
      fence "$file"
    done
    echo
    fence third-party.txt
  fi
} > bundled.md
mv bundled.md "$OUT"
echo "wrote $OUT"
shasum -a 256 "$OUT"
