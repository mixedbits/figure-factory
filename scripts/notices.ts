/**
 * The notices check (`pnpm run notices`): what a package or a bundle ships carries the licences and notices it owes.
 * A release never ships without it passing (see `.claude/skills/release/SKILL.md`). Node built-ins only.
 *
 *   node scripts/notices.ts                    check the core and every package in packages/ as npm would pack them
 *   node scripts/notices.ts <dir>              check one package directory (what `npm pack --dry-run` lists)
 *   node scripts/notices.ts --bundle <dir>     check a bundle directory (every file in it ships)
 *   node scripts/notices.ts --write <dir>      write a bundle's THIRD-PARTY-NOTICES.md and licenses/, then check it
 *   node scripts/notices.ts --record <name>@<version>
 *                                              record a package's published files in scripts/notices.json, after
 *                                              checking its tarball against the registry's and the lockfile's integrity
 *
 * What it checks:
 * - Every runtime dependency has a licence on the allowlist, read as an SPDX expression. A licence file may put a
 *   package's documentation under CC-BY-4.0 (the MCP SDK's do), which a bundle's notices then name with its address;
 *   that licence is allowed for documentation only, never as a package's licence. MPL-2.0 is allowed only
 *   with a shipped notice that names its source repository. GPL, LGPL, AGPL, UNLICENSED, an exception (`WITH`) and
 *   anything unknown fail, and so does any licence-like file (LICENSE, COPYING, *gpl*, in subfolders too) holding
 *   GPL-family text, whatever the manifest says. With no licence field, only a known full text counts.
 * - What ships holds a LICENSE (FigureFactory's, Apache-2.0) and a NOTICE; the full MPL-2.0 text when it holds an
 *   MPL-2.0 package's files; the full SIL OFL 1.1 text when it holds a font. Full texts are checked by checksum.
 * - Fonts (known by their first bytes or their extension) and vendored files are byte-identical to their upstream
 *   release, and no MPL-2.0 dependency is patched.
 * - A bundle besides: every package folder in it (`.pnpm` too) is checked, not only those its manifests reach; it
 *   holds THIRD-PARTY-NOTICES.md and a copy of each package's licence files in licenses/; a package whose name is
 *   recorded is exactly a recorded version as published, and an MPL-2.0 package must be recorded; every native
 *   binary is a recorded one, and a resvg-js binary comes with the notices of the Rust crates built into it; the MCP
 *   SDK's v2 files (known by their recorded digests, in a package too) come with the licence texts of the libraries
 *   compiled into them (`scripts/licenses/mcp-sdk-bundled.sh`); files outside the packages declare no licence off
 *   the allowlist; no link points outside the bundle; every package
 *   that is not the workspace's own holds exactly its files as published (its tarball, kept by integrity, hashed against
 *   the lockfile's integrity and read on every run), no more and no other; and no file name or folder name, and no file but one verified as
 *   published, holds an absolute path (in a binary, as UTF-16 too).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MANIFEST = fileURLToPath(new URL("notices.json", import.meta.url));

const ALLOWED = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD", "MPL-2.0"]);
/**
 * Licences allowed for a package's documentation only (its README and other prose, which ship unmodified), never for
 * its code: a package's own licence is still judged against ALLOWED. Each with the address its notice must give.
 */
const DOCS_ALLOWED: Record<string, string> = { "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/" };
/** A Creative Commons licence named in a licence file, by its SPDX id. */
const CREATIVE_COMMONS = /\bCC-BY(?:-(?:SA|NC|ND))*-\d\.\d\b/g;
const FONT_EXTENSION = /\.(ttf|otf|ttc|otc|woff2?|eot|pfb|pfa|dfont)$/i;
const FONT_MAGIC = ["00010000", "4f54544f", "74746366", "774f4646", "774f4632", "74727565", "74797031"]; // 1.0, OTTO, ttcf, wOFF, wOF2, true, typ1
/** A GPL-family licence, by its title or its SPDX id; read with whitespace collapsed. Known full texts are exempt. */
const GPL_TEXT = /GNU (LESSER |LIBRARY |AFFERO )?GENERAL PUBLIC LICEN[CS]E|\b(A|L)?GPL-[23]/i;
/** Paths of a machine: Unix homes and temporary folders, mounts, drive letters, UNC shares, `~/`, file URLs. */
const ABSOLUTE_PATH = /\/Users\/|\/home\/|\/private\/|\/tmp\/|\/var\/folders\/|\/Volumes\/|\/root\/|\/mnt\/|(?<![A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[A-Za-z0-9._$-]+\\|(^|[\s"'`=(:,])~\/|file:\/\/|file:%2F%2F|%2F(Users|home)%2F/i;
const ABSOLUTE_IN_NAME = /file\+|\+(Users|home|private|tmp|Volumes|root|mnt)\+/i;
/** The first bytes of a native library: ELF, Mach-O (both byte orders, 32 and 64 bits, universal) and PE. */
const NATIVE_MAGIC = ["7f454c46", "feedface", "feedfacf", "cefaedfe", "cffaedfe", "cafebabe", "0061736d"]; // and WebAssembly
const NATIVE_EXTENSION = /\.(node|so|dylib|dll|wasm)$/i;
/** System folders a package may name on purpose (where Windows keeps its fonts): not a path of the builder's machine. */
const SYSTEM_PATH = /(?<![A-Za-z0-9])[A-Za-z]:(\\\\|\\|\/)Windows\b/gi;
/** Packages that hold a binary built from Rust crates whose notices they do not carry, and the key of those notices. */
const BINARY_PACKAGE = /^@resvg\/resvg-js-/;
const BINARY_NOTICE_KEY = "@resvg/resvg-js";
const WASM_PACKAGE = "@resvg/resvg-wasm";
/** Packages of the MCP SDK's v2 (not v1's `sdk`), whose published files have other libraries compiled into them. */
const COMPILED_IN_PACKAGE = /^@modelcontextprotocol\/(?!sdk$)/;
/** The files of a recorded package that hold its compiled code, not its manifest, readme or licence. */
const CODE_FILE = /\.[cm]?js$|\.d\.[cm]?ts$|\.map$/;

export type Kind = "package" | "bundle";

export interface Dependency {
  name: string;
  version: string;
  license: string;
  /** The source repository, as `host/owner/name`, or "" when the manifest names none. */
  repository: string;
  dir: string;
  /** Licence files in the package's own directory. */
  licenseFiles: string[];
}

export interface Result {
  dependencies: Dependency[];
  files: string[];
  problems: string[];
}

interface Manifest {
  files: Record<string, { sha256: string; license: string; source: string }>;
  texts: Record<string, string[]>;
  packages: Record<string, { source: string; integrity: string; files: Record<string, string> }>;
  crates: Record<string, { file: string; sha256: string }>;
  bundled: Record<string, { file: string; sha256: string }>;
}

type Bag = Record<string, unknown>;

function readJson(path: string): Bag {
  return JSON.parse(readFileSync(path, "utf8")) as Bag;
}

function readManifest(path: string): Manifest {
  const raw = readJson(path) as Partial<Manifest>;
  return { files: raw.files ?? {}, texts: raw.texts ?? {}, packages: raw.packages ?? {}, crates: raw.crates ?? {}, bundled: raw.bundled ?? {} };
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function isLicenseFile(name: string): boolean {
  return /^(licen[cs]e|copying|ofl)([.-].*)?$/i.test(name);
}

/** A file that may hold licence text: LICENSE, COPYING, OFL, or any name with "gpl" in it. */
function isLicenceLike(name: string): boolean {
  return isLicenseFile(name) || /gpl/i.test(name);
}

function holdsGplText(text: string): boolean {
  return GPL_TEXT.test(text.replace(/\s+/g, " "));
}

function isNative(path: string): boolean {
  if (NATIVE_EXTENSION.test(path)) return true;
  const head = readFileSync(path).subarray(0, 4);
  return NATIVE_MAGIC.includes(head.toString("hex")) || head.subarray(0, 2).toString("latin1") === "MZ";
}

/** Whether a file holds an absolute path, read as text and, for a binary, as UTF-16 at both alignments. */
function holdsAbsolutePath(path: string): boolean {
  const bytes = readFileSync(path);
  const found = (text: string) => ABSOLUTE_PATH.test(text.replace(SYSTEM_PATH, ""));
  if (found(bytes.toString("latin1"))) return true;
  if (!bytes.includes(0)) return false;
  return found(bytes.toString("utf16le")) || found(bytes.subarray(1).toString("utf16le"));
}

/** The names of a workspace's own packages: its root's and each one in its packages/ folder. */
export function workspacePackageNames(root: string = ROOT): Set<string> {
  const names = new Set<string>();
  const packages = existsSync(join(root, "packages")) ? readdirSync(join(root, "packages")).map((name) => join(root, "packages", name, "package.json")) : [];
  for (const path of [join(root, "package.json"), ...packages]) if (existsSync(path)) names.add(String(readJson(path)["name"]));
  return names;
}

/** A package of a bundle that is not one of the workspace's own: where it is, and what it says it is. */
export interface ThirdParty {
  name: string;
  version: string;
  dir: string;
}

/**
 * The files of each package as published, by path and SHA-256, or why they could not be had. The registry's, by
 * default (`registryPublished`); a test gives its own.
 */
export type Published = (packages: ThirdParty[]) => Map<string, Record<string, string> | string>;

/** Fetches the published tarballs of packages (`name@version`) into `into`, and gives each one's file name. */
export type FetchTarballs = (ids: string[], into: string) => Map<string, string>;

/** `npm pack` of every package at once, from the registry npm is set to use. */
const npmPack: FetchTarballs = (ids, into) => {
  const packed = JSON.parse(execFileSync("npm", ["pack", ...ids, "--json", "--pack-destination", into], { cwd: into, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 })) as { id: string; filename: string }[];
  return new Map(packed.map((one) => [one.id, one.filename]));
};

function integrityOf(bytes: Buffer): string {
  return `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
}

/**
 * The files of packages as published on npm, by SHA-256, read from each package's tarball on every run. A tarball
 * is kept in `cache` under its integrity, and taken only when its bytes have the integrity the lockfile records
 * (a package the lockfile lacks is not taken); one missing, or whose bytes differ, is fetched again. Nothing but the
 * tarballs is read from the cache, so nothing written there can stand for what was published.
 */
export function registryPublished(lockfile = join(ROOT, "pnpm-lock.yaml"), cache = join(ROOT, "out", "published"), fetch: FetchTarballs = npmPack): Published {
  return (packages) => {
    const found = new Map<string, Record<string, string> | string>();
    const wanted = new Map<string, { integrity: string; file: string }>();
    for (const { name, version } of packages) {
      const id = `${name}@${version}`;
      if (found.has(id) || wanted.has(id)) continue;
      const integrity = lockfileIntegrity(lockfile, name, version);
      if (integrity === undefined || !/^sha512-[A-Za-z0-9+/]+=*$/.test(integrity)) {
        found.set(id, "not in the lockfile with a sha512 integrity, so what was published cannot be checked");
        continue;
      }
      wanted.set(id, { integrity, file: join(cache, `${Buffer.from(integrity.slice(7), "base64").toString("hex")}.tgz`) });
    }
    if (wanted.size === 0) return found;
    mkdirSync(cache, { recursive: true });
    const work = mkdtempSync(join(tmpdir(), "notices-published-"));
    try {
      const kept = (file: string, integrity: string) => existsSync(file) && lstatSync(file).isFile() && integrityOf(readFileSync(file)) === integrity;
      const missing = [...wanted].filter(([, one]) => !kept(one.file, one.integrity)).map(([id]) => id);
      if (missing.length > 0) {
        let fetched = new Map<string, string>();
        try {
          fetched = fetch(missing, work);
        } catch {
          // Each package not fetched is said below.
        }
        for (const id of missing) {
          const one = wanted.get(id)!;
          const name = fetched.get(id);
          const bytes = name === undefined ? undefined : readFileSync(join(work, name));
          if (bytes === undefined) found.set(id, "its tarball could not be fetched");
          else if (integrityOf(bytes) !== one.integrity) found.set(id, `its tarball's integrity is not the lockfile's (${one.integrity})`);
          else writeFileSync(one.file, bytes);
        }
      }
      for (const [id, one] of wanted) {
        if (found.has(id)) continue;
        // Read again, and hashed again, from what is unpacked now.
        const bytes = readFileSync(one.file);
        if (integrityOf(bytes) !== one.integrity) {
          found.set(id, `its tarball's integrity is not the lockfile's (${one.integrity})`);
          continue;
        }
        const into = join(work, id.replace("/", "__"));
        mkdirSync(into);
        writeFileSync(join(work, "tarball.tgz"), bytes);
        execFileSync("tar", ["-xzf", join(work, "tarball.tgz"), "-C", into]);
        const [top, ...more] = readdirSync(into);
        if (top === undefined || more.length > 0) {
          found.set(id, "its tarball does not hold one folder");
          continue;
        }
        const root = join(into, top);
        const files: Record<string, string> = {};
        for (const file of listBundle(root).files) files[file] = sha256(join(root, file));
        found.set(id, files);
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
    return found;
  };
}

export interface CheckOptions {
  /** Where third-party packages' published files come from; the registry by default. */
  published?: Published;
  /** The names of the workspace's own packages, held to every rule; this repository's by default. */
  own?: Set<string>;
}

/** Files under `dir` with licence-like names, in subfolders too, but not in a nested node_modules. */
function licenceLikeFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== "node_modules" && !entry.name.startsWith(".")) found.push(...licenceLikeFiles(path));
    else if (entry.isFile() && isLicenceLike(entry.name)) found.push(path);
  }
  return found;
}

function isFont(path: string): boolean {
  if (FONT_EXTENSION.test(path)) return true;
  const head = readFileSync(path).subarray(0, 4).toString("hex");
  return FONT_MAGIC.includes(head);
}

/** Every file of a bundle, and a problem for each link that points outside it or nowhere. */
function listBundle(root: string): { files: string[]; problems: string[] } {
  const files: string[] = [];
  const problems: string[] = [];
  const realRoot = realpathSync(root);
  const visit = (dir: string) => {
    for (const name of readdirSync(join(root, dir)).sort()) {
      const path = dir === "" ? name : `${dir}/${name}`;
      const stat = lstatSync(join(root, path));
      if (stat.isSymbolicLink()) {
        let target: string;
        try {
          target = realpathSync(join(root, path));
        } catch {
          problems.push(`${path} is a link to nothing`);
          continue;
        }
        const inside = relative(realRoot, target);
        if (inside.startsWith("..") || isAbsolute(inside)) problems.push(`${path} links outside the bundle`);
        else if (statSync(target).isFile()) files.push(path);
        continue;
      }
      if (stat.isDirectory()) visit(path);
      else if (stat.isFile()) files.push(path);
    }
  };
  visit("");
  return { files, problems };
}

/** The files that would ship, relative to `dir`, with `/` between parts. */
export function shippedFiles(dir: string, kind: Kind): string[] {
  if (kind === "bundle") return listBundle(dir).files;
  const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const packed = JSON.parse(out) as { files: { path: string }[] }[];
  return (packed[0]?.files ?? []).map((file) => file.path).sort();
}

interface Verdict {
  ok: boolean;
  mpl: boolean;
}

/**
 * Reads an SPDX expression and says whether it is allowed, choosing for each OR the side that needs no MPL notice
 * when it can. Operators are upper case, as SPDX writes them; anything else (a lower-case `or`, a `WITH`
 * exception, an unbalanced parenthesis) is not allowed.
 */
export function judgeExpression(expression: string): Verdict {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const no: Verdict = { ok: false, mpl: false };
  const factor = (): Verdict | undefined => {
    const token = tokens[at++];
    if (token === "(") {
      const inner = either();
      if (tokens[at++] !== ")") return undefined;
      return inner;
    }
    if (token === undefined || token === ")" || token === "AND" || token === "OR" || token === "WITH") return undefined;
    if (tokens[at] === "WITH") {
      at += 2;
      return no;
    }
    return { ok: ALLOWED.has(token), mpl: token === "MPL-2.0" };
  };
  const both = (): Verdict | undefined => {
    let left = factor();
    while (left && tokens[at] === "AND") {
      at++;
      const right = factor();
      if (!right) return undefined;
      left = { ok: left.ok && right.ok, mpl: left.mpl || right.mpl };
    }
    return left;
  };
  const either = (): Verdict | undefined => {
    let left = both();
    while (left && tokens[at] === "OR") {
      at++;
      const right = both();
      if (!right) return undefined;
      const allowed = [left, right].filter((side) => side.ok);
      left = allowed.length === 0 ? no : { ok: true, mpl: allowed.every((side) => side.mpl) };
    }
    return left;
  };
  const verdict = either();
  if (!verdict || at !== tokens.length) return no;
  return verdict;
}

/** Whether a licence is allowed only through MPL-2.0, so it needs the MPL notices. */
export function needsMplNotice(license: string): boolean {
  const verdict = judgeExpression(license);
  return verdict.ok && verdict.mpl;
}

/** The licence a package declares as an expression, or a known full text it ships; "" when neither says. */
function licenseOf(pkg: Bag, dir: string, licenseFiles: string[], manifest: Manifest): string {
  const field = pkg["license"];
  if (typeof field === "string") {
    const pointer = /^SEE LICEN[CS]E IN (.+)$/i.exec(field.trim());
    if (!pointer) return field;
    const file = join(dir, pointer[1]!);
    if (relative(dir, file).startsWith("..") || !existsSync(file)) return "";
    const digest = sha256(file);
    return Object.keys(manifest.texts).find((id) => manifest.texts[id]!.includes(digest)) ?? "";
  }
  if (Array.isArray(field)) return field.map((one) => `(${String(one)})`).join(" AND ");
  if (field && typeof field === "object" && typeof (field as Bag)["type"] === "string") return (field as Bag)["type"] as string;
  const legacy = pkg["licenses"];
  if (Array.isArray(legacy)) return legacy.map((one) => `(${String((one as Bag)["type"])})`).join(" AND ");
  // No licence field: only a full licence text the manifest knows says what it is.
  const digests = licenseFiles.map(sha256);
  return Object.keys(manifest.texts).find((id) => manifest.texts[id]!.some((digest) => digests.includes(digest))) ?? "";
}

function repositoryOf(pkg: Bag): string {
  const field = pkg["repository"];
  const url = typeof field === "string" ? field : field && typeof field === "object" ? (field as Bag)["url"] : undefined;
  if (typeof url !== "string") return "";
  return url
    .replace(/^github:/, "github.com/")
    .replace(/^gitlab:/, "gitlab.com/")
    .replace(/^bitbucket:/, "bitbucket.org/")
    .replace(/^git\+/, "")
    .replace(/^[a-z]+:\/\/(git@)?/, "")
    .replace(/^git@([^:]+):/, "$1/")
    .replace(/^([\w.-]+\/[\w.-]+)$/, "github.com/$1")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");
}

function describe(dir: string, manifest: Manifest): Dependency {
  const pkg = readJson(join(dir, "package.json"));
  const licenseFiles = readdirSync(dir).filter(isLicenseFile).map((file) => join(dir, file)).filter((file) => statSync(file).isFile());
  return {
    name: String(pkg["name"] ?? basename(dir)),
    version: String(pkg["version"] ?? ""),
    license: licenseOf(pkg, dir, licenseFiles, manifest),
    repository: repositoryOf(pkg),
    dir,
    licenseFiles,
  };
}

/** Where `name` resolves from `from`, the way Node looks it up, without leaving `boundary`. */
function resolvePackage(name: string, from: string, boundary: string): string | undefined {
  let dir = from;
  for (;;) {
    const candidate = join(dir, "node_modules", name, "package.json");
    if (existsSync(candidate)) return realpathSync(dirname(candidate));
    const parent = dirname(dir);
    if (parent === dir || dir === boundary) return undefined;
    dir = parent;
  }
}

/** Every runtime dependency reached from `dir`'s manifest: dependencies, optional, peer and bundled ones. */
export function dependencyTree(dir: string, kind: Kind, manifest = readManifest(MANIFEST)): { dependencies: Dependency[]; problems: string[] } {
  const root = realpathSync(dir);
  const boundary = kind === "bundle" ? root : parse(root).root;
  const problems: string[] = [];
  const seen = new Map<string, Dependency>();
  if (!existsSync(join(root, "package.json"))) return { dependencies: [], problems };
  const queue: { from: string; pkg: Bag }[] = [{ from: root, pkg: readJson(join(root, "package.json")) }];
  while (queue.length > 0) {
    const { from, pkg } = queue.shift()!;
    const peersMeta = (pkg["peerDependenciesMeta"] as Record<string, Bag> | undefined) ?? {};
    const bundled = pkg["bundleDependencies"] ?? pkg["bundledDependencies"];
    const wanted: [string, boolean][] = [];
    for (const name of Object.keys((pkg["dependencies"] as Bag) ?? {})) wanted.push([name, true]);
    for (const name of Object.keys((pkg["optionalDependencies"] as Bag) ?? {})) wanted.push([name, false]);
    for (const name of Object.keys((pkg["peerDependencies"] as Bag) ?? {})) wanted.push([name, kind === "bundle" && peersMeta[name]?.["optional"] !== true]);
    if (Array.isArray(bundled)) for (const name of bundled) wanted.push([String(name), true]);
    for (const [name, required] of wanted) {
      const found = resolvePackage(name, from, boundary);
      if (!found) {
        if (required) problems.push(`${name} (needed by ${String(pkg["name"])}) is not installed${kind === "bundle" ? " in the bundle" : ": run pnpm install"}`);
        continue;
      }
      if (seen.has(found) || found === root) continue;
      const dependency = describe(found, manifest);
      seen.set(found, dependency);
      queue.push({ from: found, pkg: readJson(join(found, "package.json")) });
    }
  }
  const dependencies = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { dependencies, problems };
}

/** The folders of a bundle that are packages: each `node_modules/<name>` and `node_modules/@scope/<name>`. */
function packageFolders(files: string[]): string[] {
  const folders = new Set<string>();
  for (const file of files) {
    const parts = file.split("/");
    for (let index = 0; index < parts.length - 2; index++) {
      if (parts[index] !== "node_modules") continue;
      const first = parts[index + 1]!;
      if (first.startsWith(".")) continue;
      const depth = first.startsWith("@") ? 3 : 2;
      if (index + depth < parts.length) folders.add(parts.slice(0, index + depth).join("/"));
    }
  }
  return [...folders].sort();
}

/** Names of patched dependencies recorded in a manifest or a pnpm workspace file, from `dir` up. */
function patchedNames(dir: string): string[] {
  const names: string[] = [];
  for (let at = realpathSync(dir); ; at = dirname(at)) {
    const manifest = join(at, "package.json");
    if (existsSync(manifest)) {
      const pnpm = (readJson(manifest)["pnpm"] as Bag | undefined) ?? {};
      names.push(...Object.keys((pnpm["patchedDependencies"] as Bag) ?? {}));
    }
    const workspace = join(at, "pnpm-workspace.yaml");
    if (existsSync(workspace)) {
      const section = /^patchedDependencies:\s*\n((?:[ \t]+.*\n?)*)/m.exec(readFileSync(workspace, "utf8"));
      for (const line of section?.[1]?.split("\n") ?? []) {
        const key = /^\s+['"]?([^'":\s]+)/.exec(line);
        if (key) names.push(key[1]!);
      }
      break;
    }
    if (dirname(at) === at) break;
  }
  return names.map((name) => name.replace(/(.)@.*$/, "$1"));
}

/** The key of the crates' notice a recorded package's binary needs, from its id; "" for none. */
function cratesKeyOf(id: string): string {
  const name = id.slice(0, id.lastIndexOf("@"));
  const version = id.slice(id.lastIndexOf("@") + 1);
  if (BINARY_PACKAGE.test(name)) return `${BINARY_NOTICE_KEY}@${version}`;
  if (name === WASM_PACKAGE) return `${WASM_PACKAGE}@${version}`;
  return "";
}

/** Recorded native binaries, by digest, with the key of the crates' notice each needs ("" for none). */
function recordedBinaries(manifest: Manifest): Map<string, string> {
  const binaries = new Map<string, string>();
  for (const [id, published] of Object.entries(manifest.packages)) {
    for (const [file, digest] of Object.entries(published.files)) {
      if (NATIVE_EXTENSION.test(file)) binaries.set(digest, cratesKeyOf(id));
    }
  }
  return binaries;
}

/** The recorded code files of the MCP SDK's v2 packages, by digest, with the id of the package each is from. */
function recordedCompiledIn(manifest: Manifest): Map<string, string> {
  const compiled = new Map<string, string>();
  for (const [id, published] of Object.entries(manifest.packages)) {
    if (!COMPILED_IN_PACKAGE.test(id.slice(0, id.lastIndexOf("@")))) continue;
    for (const [file, digest] of Object.entries(published.files)) if (CODE_FILE.test(file)) compiled.set(digest, id);
  }
  return compiled;
}

/** The Creative Commons licences a package's licence files name (for its documentation, as the MCP SDK's do). */
function documentationLicences(dependency: Dependency): string[] {
  const named = dependency.licenseFiles.flatMap((file) => readFileSync(file, "utf8").match(CREATIVE_COMMONS) ?? []);
  return [...new Set(named)].sort();
}

/** The line a bundle's notices give for a package whose documentation is under a licence of DOCS_ALLOWED. */
function documentationLine(id: string): string {
  return `Its licence file puts its documentation (not its code) under ${id} (${DOCS_ALLOWED[id]}); the documentation ships unmodified.`;
}

/** The SPDX ids a file declares in `SPDX-License-Identifier:` lines. */
function spdxHeaders(text: string): string[] {
  return [...text.matchAll(/SPDX-License-Identifier:\s*([^\n*]+?)\s*(\*\/|-->|$)/gm)].map((match) => match[1]!);
}

/** Checks a package or a bundle directory; `problems` is empty when it may ship. */
export function check(dir: string, kind: Kind, manifestPath = MANIFEST, options: CheckOptions = {}): Result {
  const manifest = readManifest(manifestPath);
  const problems: string[] = [];
  let files: string[];
  if (kind === "bundle") {
    const listed = listBundle(dir);
    files = listed.files;
    problems.push(...listed.problems);
  } else {
    files = shippedFiles(dir, kind);
  }
  const tree = dependencyTree(dir, kind, manifest);
  problems.push(...tree.problems);
  const digests = new Map(files.map((file) => [file, sha256(join(dir, file))]));
  const knownTexts = new Set(Object.values(manifest.texts).flat());
  /** Every recorded upstream file: fonts, full licence texts, the crates' notices, published package files. */
  const recordedDigests = new Set([
    ...knownTexts,
    ...Object.values(manifest.files).map((one) => one.sha256),
    ...Object.values(manifest.crates).map((one) => one.sha256),
    ...Object.values(manifest.bundled).map((one) => one.sha256),
    ...Object.values(manifest.packages).flatMap((one) => Object.values(one.files)),
  ]);
  const binaries = recordedBinaries(manifest);
  const recordedNames = new Set(Object.keys(manifest.packages).map((id) => id.slice(0, id.lastIndexOf("@"))));

  let dependencies = tree.dependencies;
  const folders = kind === "bundle" ? packageFolders(files) : [];
  if (kind === "bundle") {
    dependencies = [];
    for (const folder of folders) {
      if (!digests.has(`${folder}/package.json`)) problems.push(`${folder} is a package folder with no package.json`);
      else dependencies.push(describe(join(dir, folder), manifest));
    }
  }

  // Where notices and full licence texts may be: a bundle's own notices and licenses/, or for a package anything
  // it ships outside node_modules.
  const noticeFiles = files.filter((file) => {
    if (kind === "bundle") return file === "THIRD-PARTY-NOTICES.md" || file.startsWith("licenses/");
    return !file.split("/").includes("node_modules");
  });
  const noticeText = noticeFiles.filter((file) => /\.(md|txt)$/i.test(file) || isLicenseFile(basename(file)) || /notice/i.test(basename(file))).map((file) => readFileSync(join(dir, file), "utf8"));
  const hasText = (id: string) => noticeFiles.some((file) => (manifest.texts[id] ?? []).includes(digests.get(file)!));

  const license = files.find((file) => /^licen[cs]e(\.(md|txt))?$/i.test(file));
  if (!license) problems.push("no LICENSE ships");
  else if (!/Apache License\s+Version 2\.0/.test(readFileSync(join(dir, license), "utf8"))) problems.push(`${license} is not the Apache-2.0 licence`);
  if (!files.some((file) => /^notice(\.(md|txt))?$/i.test(file))) problems.push("no NOTICE ships");
  if (kind === "bundle" && !digests.has("THIRD-PARTY-NOTICES.md")) problems.push("no THIRD-PARTY-NOTICES.md ships");
  const copied = new Set(files.filter((file) => file.startsWith("licenses/")).map((file) => digests.get(file)));

  const patched = patchedNames(dir);
  // A bundle's third-party packages are held to their files as published: every file one of them holds must be in
  // its published tarball, byte for byte, so nothing of this machine's (a path, a stray .npmrc) can hide in them.
  const own = options.own ?? workspacePackageNames();
  const thirdParty = kind === "bundle" ? dependencies.filter((dependency) => !own.has(dependency.name) && !recordedNames.has(dependency.name)) : [];
  const publishedFiles = thirdParty.length > 0 ? (options.published ?? registryPublished())(thirdParty.map(({ name, version, dir: where }) => ({ name, version, dir: where }))) : new Map<string, Record<string, string> | string>();
  const verified = new Set<string>();
  for (const dependency of dependencies) {
    const id = `${dependency.name}@${dependency.version}`;
    const folder = relative(dir, dependency.dir).split(sep).join("/");
    const inFolder = kind === "bundle" ? files.filter((file) => file.startsWith(`${folder}/`) && !file.slice(folder.length + 1).includes("node_modules/")) : [];

    // A package whose name is recorded is held to a recorded version, whatever its manifest says.
    if (kind === "bundle" && recordedNames.has(dependency.name)) {
      const published = manifest.packages[id];
      if (!published) {
        problems.push(`${id}: ${dependency.name} is recorded in scripts/notices.json, but not this version`);
        continue;
      }
      const shipped = new Set(inFolder.map((file) => file.slice(folder.length + 1)));
      const changed = inFolder.filter((file) => published.files[file.slice(folder.length + 1)] !== digests.get(file));
      const missing = Object.keys(published.files).filter((file) => !shipped.has(file));
      for (const file of changed) problems.push(`${file} is not ${id} as published: ship it unmodified`);
      for (const file of missing) problems.push(`${folder}/${file} is missing from ${id} as published`);
      if (changed.length + missing.length > 0) continue;
      for (const file of inFolder) verified.add(file);
    } else if (thirdParty.includes(dependency)) {
      const published = publishedFiles.get(id);
      if (published === undefined || typeof published === "string") {
        problems.push(`${id}: ${published ?? "its published files could not be had"}`);
        continue;
      }
      const shipped = new Set(inFolder.map((file) => file.slice(folder.length + 1)));
      const extra = inFolder.filter((file) => published[file.slice(folder.length + 1)] === undefined);
      const changed = inFolder.filter((file) => published[file.slice(folder.length + 1)] !== undefined && published[file.slice(folder.length + 1)] !== digests.get(file));
      const missing = Object.keys(published).filter((file) => !shipped.has(file));
      for (const file of extra) problems.push(`${file} is not in ${id} as published`);
      for (const file of changed) problems.push(`${file} differs from ${id} as published`);
      for (const file of missing) problems.push(`${folder}/${file} is missing from ${id} as published`);
      if (extra.length + changed.length + missing.length > 0) continue;
      for (const file of inFolder) verified.add(file);
    }

    const licenceLike = kind === "bundle" ? inFolder.filter((file) => isLicenceLike(basename(file))).map((file) => join(dir, file)) : licenceLikeFiles(dependency.dir);
    if (licenceLike.some((file) => !knownTexts.has(sha256(file)) && holdsGplText(readFileSync(file, "utf8")))) {
      problems.push(`${id}: its licence file holds GPL-family text`);
      continue;
    }
    const verdict = judgeExpression(dependency.license);
    if (!verdict.ok) {
      const why = dependency.license === "" ? "no licence found" : `licence "${dependency.license}" is not on the allowlist`;
      problems.push(`${id}: ${why}`);
      continue;
    }
    if (kind === "bundle") {
      for (const file of dependency.licenseFiles) {
        if (!copied.has(sha256(file))) problems.push(`${id}: its ${basename(file)} is not copied into licenses/`);
      }
      for (const named of documentationLicences(dependency)) {
        if (DOCS_ALLOWED[named] === undefined) problems.push(`${id}: its licence file names ${named}, which is not allowed, not even for documentation`);
        else if (!noticeText.some((text) => text.includes(documentationLine(named)))) problems.push(`${id}: its documentation is under ${named}, and no shipped notice says so with the licence's address`);
      }
      if (BINARY_PACKAGE.test(dependency.name) && !manifest.crates[`${BINARY_NOTICE_KEY}@${dependency.version}`]) {
        problems.push(`${id}: no notice of the Rust crates in its binary is recorded (scripts/licenses/resvg-js-crates.sh)`);
      }
    }
    if (!verdict.mpl) continue;
    if (patched.includes(dependency.name)) problems.push(`${id} is MPL-2.0 and patched: ship it unmodified`);
    if (dependency.repository === "") problems.push(`${id} is MPL-2.0 and its manifest names no source repository`);
    else if (!noticeText.some((text) => text.includes(dependency.repository))) {
      problems.push(`${id} is MPL-2.0: no shipped notice names its source (${dependency.repository})`);
    }
    const contained = kind === "bundle" || files.some((file) => file.startsWith(`node_modules/${dependency.name}/`));
    if (contained && !hasText("MPL-2.0")) problems.push(`${id} ships, but the full MPL-2.0 text does not${kind === "bundle" ? " (in licenses/)" : ""}`);
    if (kind === "bundle" && !manifest.packages[id]) {
      problems.push(`${id} is MPL-2.0 and its published files are not recorded (node scripts/notices.ts --record ${id})`);
    }
  }

  const fonts = files.filter((file) => isFont(join(dir, file)));
  if (fonts.length > 0 && !hasText("OFL-1.1")) problems.push(`fonts ship (${fonts.map((font) => basename(font)).join(", ")}), but the full SIL OFL 1.1 text does not${kind === "bundle" ? " (in licenses/)" : ""}`);
  for (const file of files) {
    const recorded = manifest.files[basename(file)];
    if (!recorded) {
      if (fonts.includes(file)) problems.push(`${file}: a font with no upstream checksum in scripts/notices.json`);
      continue;
    }
    if (digests.get(file) !== recorded.sha256) problems.push(`${file} differs from its upstream release (${recorded.source}): ship it unmodified`);
  }

  // The MCP SDK's v2 files, known by their recorded digests (and in a bundle by their package's name too), ship
  // with the licence texts of the libraries compiled into them.
  const compiled = recordedCompiledIn(manifest);
  const compiledIn = new Set<string>();
  for (const file of files) {
    const id = compiled.get(digests.get(file)!);
    if (id) compiledIn.add(id);
  }
  if (kind === "bundle") for (const dependency of dependencies) if (COMPILED_IN_PACKAGE.test(dependency.name)) compiledIn.add(`${dependency.name}@${dependency.version}`);
  for (const id of [...compiledIn].sort()) {
    const recorded = manifest.bundled[id];
    if (!recorded) problems.push(`${id} ships, but no notice of the libraries compiled into its files is recorded (scripts/licenses/mcp-sdk-bundled.sh)`);
    else if (!noticeFiles.some((file) => digests.get(file) === recorded.sha256)) problems.push(`${basename(recorded.file)}, the notices of the libraries compiled into ${id}, does not ship${kind === "bundle" ? " in licenses/" : ""}`);
  }

  if (kind === "bundle") {
    // Native binaries: each one recorded as published, and a resvg-js one with the notices of its crates.
    const neededCrates = new Set<string>();
    for (const file of files.filter((one) => isNative(join(dir, one)))) {
      const key = binaries.get(digests.get(file)!);
      if (key === undefined) problems.push(`${file}: a native binary that is not recorded as published in scripts/notices.json`);
      else if (key !== "") neededCrates.add(key);
    }
    for (const dependency of dependencies) if (BINARY_PACKAGE.test(dependency.name)) neededCrates.add(`${BINARY_NOTICE_KEY}@${dependency.version}`);
    for (const key of [...neededCrates].sort()) {
      const recorded = manifest.crates[key];
      if (!recorded) problems.push(`a binary of ${key} ships, but no notice of the Rust crates in it is recorded (scripts/licenses/resvg-js-crates.sh)`);
      else if (digests.get(`licenses/${basename(recorded.file)}`) !== recorded.sha256) problems.push(`licenses/${basename(recorded.file)}, the notices of the Rust crates in ${key}'s binary, is missing or differs`);
    }

    // Files outside any package folder (the bundle's own, and its notices) declare no licence off the allowlist.
    // THIRD-PARTY-NOTICES.md names licences by design, and a copy in licenses/ of a package's licence file was
    // judged with the package.
    const copies = new Set(dependencies.flatMap((dependency) => dependency.licenseFiles.map(sha256)));
    const judged = (file: string) => file === "THIRD-PARTY-NOTICES.md" || (file.startsWith("licenses/") && copies.has(digests.get(file)!));
    const outside = files.filter((file) => !folders.some((folder) => file.startsWith(`${folder}/`)) && !recordedDigests.has(digests.get(file)!) && !judged(file));
    for (const file of outside) {
      const bytes = readFileSync(join(dir, file));
      if (bytes.includes(0)) continue;
      const text = bytes.toString("utf8");
      for (const header of spdxHeaders(text)) if (!judgeExpression(header).ok) problems.push(`${file}: SPDX-License-Identifier "${header}" is not on the allowlist`);
      if (holdsGplText(text)) problems.push(`${file} holds GPL-family licence text`);
    }

    // A file verified as its package published it holds what its authors wrote (a pattern for drive letters,
    // `file://` in a URL parser), not anything of this machine's. Every other file may hold no absolute path.
    for (const file of files) {
      if (ABSOLUTE_IN_NAME.test(file) || ABSOLUTE_PATH.test(file)) problems.push(`${file}: an absolute path in a file or folder name`);
      else if (!recordedDigests.has(digests.get(file)!) && !verified.has(file) && holdsAbsolutePath(join(dir, file))) problems.push(`${file} holds an absolute path`);
    }
  }
  return { dependencies, files, problems };
}

/** The key of the crates' notice a package needs: from a recorded binary it holds, or from its name. */
function cratesKey(dir: string, files: string[], dependency: Dependency, binaries: Map<string, string>): string | undefined {
  const folder = relative(dir, dependency.dir).split(sep).join("/");
  for (const file of files) {
    if (!file.startsWith(`${folder}/`)) continue;
    const key = binaries.get(sha256(join(dir, file)));
    if (key) return key;
  }
  if (BINARY_PACKAGE.test(dependency.name)) return `${BINARY_NOTICE_KEY}@${dependency.version}`;
  return undefined;
}

/** The id of the MCP SDK package whose compiled-in libraries' notice a package needs: from a recorded file it holds, or from its name. */
function compiledInKey(dir: string, files: string[], dependency: Dependency, compiled: Map<string, string>): string | undefined {
  const folder = relative(dir, dependency.dir).split(sep).join("/");
  for (const file of files) {
    if (!file.startsWith(`${folder}/`)) continue;
    const id = compiled.get(sha256(join(dir, file)));
    if (id) return id;
  }
  if (COMPILED_IN_PACKAGE.test(dependency.name)) return `${dependency.name}@${dependency.version}`;
  return undefined;
}

function safeName(name: string): string {
  return name.replace(/^@/, "").replace(/\//g, "__");
}

/** Writes a bundle's THIRD-PARTY-NOTICES.md and licenses/, and FigureFactory's LICENSE and NOTICE if missing. */
export function writeNotices(dir: string, manifestPath = MANIFEST): void {
  const manifest = readManifest(manifestPath);
  const files = listBundle(dir).files;
  const dependencies = packageFolders(files)
    .filter((folder) => files.includes(`${folder}/package.json`))
    .map((folder) => describe(join(dir, folder), manifest))
    .sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir));
  mkdirSync(join(dir, "licenses"), { recursive: true });
  for (const file of ["LICENSE", "NOTICE"]) if (!existsSync(join(dir, file))) copyFileSync(join(ROOT, file), join(dir, file));

  const lines = [
    "# Third-party notices",
    "",
    "This bundle holds FigureFactory (Apache-2.0: see `LICENSE` and `NOTICE`) and the packages and files below, each",
    "unmodified. Their licence texts are in `licenses/`.",
    "",
  ];
  const written = new Set<string>();
  for (const dependency of dependencies) {
    const id = `${dependency.name}@${dependency.version}`;
    if (written.has(id)) continue;
    written.add(id);
    const copies = dependency.licenseFiles.map((file, index) => {
      const suffix = dependency.licenseFiles.length > 1 ? `-${index + 1}` : "";
      const target = `licenses/${safeName(dependency.name)}${suffix}.txt`;
      copyFileSync(file, join(dir, target));
      return `\`${target}\``;
    });
    lines.push(`## ${dependency.name} ${dependency.version}`, "");
    lines.push(`Licence: ${dependency.license}.${dependency.repository ? ` Source: https://${dependency.repository}.` : ""}`);
    lines.push(copies.length > 0 ? `Licence text: ${copies.join(", ")}.` : "The package ships no licence file.");
    for (const named of documentationLicences(dependency)) if (DOCS_ALLOWED[named] !== undefined) lines.push(documentationLine(named));
    if (needsMplNotice(dependency.license)) lines.push("Used unmodified; its source code is available from the address above (MPL-2.0, https://mozilla.org/MPL/2.0/).");
    const key = cratesKey(dir, files, dependency, recordedBinaries(manifest));
    const crates = key ? manifest.crates[key] : undefined;
    if (crates) {
      const target = `licenses/${basename(crates.file)}`;
      copyFileSync(join(dirname(manifestPath), crates.file), join(dir, target));
      lines.push(`Its native binary is built with the Rust crates, the Rust standard library and mimalloc listed, with their licences, in \`${target}\`.`);
    }
    const compiledKey = compiledInKey(dir, files, dependency, recordedCompiledIn(manifest));
    const compiledNotice = compiledKey ? manifest.bundled[compiledKey] : undefined;
    if (compiledNotice) {
      const target = `licenses/${basename(compiledNotice.file)}`;
      copyFileSync(join(dirname(manifestPath), compiledNotice.file), join(dir, target));
      lines.push(`Its published files have other libraries compiled into them, listed with their licences in \`${target}\`.`);
    }
    lines.push("");
  }

  const fonts = files.filter((file) => isFont(join(dir, file)));
  const fontDirs = [...new Set(fonts.map((font) => dirname(font)))];
  for (const fontDir of fontDirs) {
    const names = fonts.filter((font) => dirname(font) === fontDir).map((font) => basename(font));
    const licenseFile = readdirSync(join(dir, fontDir)).find(isLicenseFile);
    const target = `licenses/${safeName(fontDir.replace(/^node_modules\//, "").replace(/\//g, "-"))}.txt`;
    if (licenseFile) copyFileSync(join(dir, fontDir, licenseFile), join(dir, target));
    const sources = [...new Set(names.map((name) => manifest.files[name]?.source).filter(Boolean))];
    lines.push(`## Fonts in \`${fontDir}\``, "");
    lines.push(`${names.join(", ")}, unmodified${sources.length > 0 ? `, from ${sources.join(", ")}` : ""}.`);
    lines.push(licenseFile ? `Licence: SIL Open Font License 1.1; the text is in \`${target}\`.` : "No licence file next to them.");
    lines.push("");
  }
  writeFileSync(join(dir, "THIRD-PARTY-NOTICES.md"), lines.join("\n"));
}

/** The integrity a pnpm lockfile records for `name@version`, if it has the package. */
function lockfileIntegrity(lockfile: string, name: string, version: string): string | undefined {
  if (!existsSync(lockfile)) return undefined;
  const key = `${name}@${version}`.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const entry = new RegExp(`^  '?${key}'?:\\n    resolution: \\{integrity: ([^,}\\s]+)`, "m").exec(readFileSync(lockfile, "utf8"));
  return entry?.[1];
}

/**
 * Records the files of a package as published on npm, by SHA-256, with the tarball's integrity, in the manifest.
 * Only `name@exact-version`; the tarball's sha512 must equal what the registry says and what the lockfile records.
 */
export function recordPackage(spec: string, manifestPath = MANIFEST, lockfile = join(ROOT, "pnpm-lock.yaml")): string {
  const parsed = /^((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*)@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(spec);
  if (!parsed) throw new Error(`${spec}: give a package from the registry as name@exact-version`);
  const [, name, version] = parsed as unknown as [string, string, string];
  const work = mkdtempSync(join(tmpdir(), "notices-record-"));
  try {
    const tarball = execFileSync("npm", ["pack", spec, "--silent"], { cwd: work, encoding: "utf8" }).trim().split("\n").pop()!;
    const integrity = `sha512-${createHash("sha512").update(readFileSync(join(work, tarball))).digest("base64")}`;
    const registry = execFileSync("npm", ["view", spec, "dist.integrity"], { cwd: work, encoding: "utf8" }).trim();
    if (registry !== integrity) throw new Error(`${spec}: the tarball's integrity is not the registry's (${registry})`);
    const locked = lockfileIntegrity(lockfile, name, version);
    if (locked !== undefined && locked !== integrity) throw new Error(`${spec}: the tarball's integrity is not the lockfile's (${locked})`);
    execFileSync("tar", ["-xzf", tarball], { cwd: work });
    const root = join(work, "package");
    const pkg = readJson(join(root, "package.json"));
    if (pkg["name"] !== name || pkg["version"] !== version) throw new Error(`${spec}: the tarball holds ${String(pkg["name"])}@${String(pkg["version"])}`);
    const listed: Record<string, string> = {};
    for (const file of listBundle(root).files) listed[file] = sha256(join(root, file));
    const raw = readJson(manifestPath);
    const packages = (raw["packages"] as Bag | undefined) ?? {};
    packages[spec] = { source: "https://registry.npmjs.org/ (the published tarball)", integrity, files: listed };
    raw["packages"] = Object.fromEntries(Object.entries(packages).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(manifestPath, JSON.stringify(raw, null, 2) + "\n");
    return spec;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function report(dir: string, kind: Kind): boolean {
  const result = check(dir, kind);
  console.log(`${relative(ROOT, dir) || "."} (${kind}): ${result.files.length} files, ${result.dependencies.length} runtime dependencies`);
  for (const dependency of result.dependencies) console.log(`  ${dependency.name}@${dependency.version}  ${dependency.license || "?"}`);
  for (const problem of result.problems) console.log(`  FAIL ${problem}`);
  return result.problems.length === 0;
}

function main(): void {
  const args = process.argv.slice(2);
  const write = args.indexOf("--write");
  const bundle = args.indexOf("--bundle");
  const record = args.indexOf("--record");
  let ok = true;
  if (record >= 0) {
    const spec = args[record + 1];
    if (!spec) throw new Error("usage: notices.ts --record <name>@<version>");
    console.log(`recorded ${recordPackage(spec)} in scripts/notices.json`);
    return;
  }
  if (write >= 0 || bundle >= 0) {
    const dir = args[Math.max(write, bundle) + 1];
    if (!dir) throw new Error("usage: notices.ts --write <dir> | --bundle <dir>");
    if (write >= 0) writeNotices(dir);
    ok = report(dir, "bundle");
  } else if (args[0]) {
    ok = report(args[0], "package");
  } else {
    const packages = existsSync(join(ROOT, "packages")) ? readdirSync(join(ROOT, "packages")).map((name) => join(ROOT, "packages", name)) : [];
    for (const dir of [ROOT, ...packages.filter((dir) => existsSync(join(dir, "package.json")))]) ok = report(dir, "package") && ok;
  }
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
