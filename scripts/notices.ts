/**
 * The notices check (`pnpm run notices`): what a package or a bundle ships carries the licences and notices it owes.
 * A release never ships without it passing (see `.claude/skills/release/SKILL.md`). Node built-ins only.
 *
 *   node scripts/notices.ts                    check the core and every package in packages/ as npm would pack them
 *   node scripts/notices.ts <dir>              check one package directory (what `npm pack --dry-run` lists)
 *   node scripts/notices.ts --bundle <dir>     check a bundle directory (every file in it ships)
 *   node scripts/notices.ts --write <dir>      write a bundle's THIRD-PARTY-NOTICES.md and licenses/, then check it
 *   node scripts/notices.ts --record <name>@<version>
 *                                              record an MPL-2.0 package's published files in scripts/notices.json
 *
 * What it checks:
 * - Every runtime dependency has a licence on the allowlist, read as an SPDX expression. MPL-2.0 is allowed only
 *   with a shipped notice that names its source repository. GPL, LGPL, AGPL, UNLICENSED, an exception (`WITH`) and
 *   anything unknown fail, and so does a licence file holding GPL-family text, whatever the manifest says.
 * - What ships holds a LICENSE (FigureFactory's, Apache-2.0) and a NOTICE; the full MPL-2.0 text when it holds an
 *   MPL-2.0 package's files; the full SIL OFL 1.1 text when it holds a font. Full texts are checked by checksum.
 * - Fonts (known by their first bytes or their extension) and vendored files are byte-identical to their upstream
 *   release, and no MPL-2.0 dependency is patched.
 * - A bundle besides: every package folder in it (`.pnpm` too) is checked, not only those its manifests reach; it
 *   holds THIRD-PARTY-NOTICES.md and a copy of each package's licence files in licenses/; each MPL-2.0 package's
 *   files are those it was published with; a native resvg-js binary comes with the notices of the Rust crates built
 *   into it; no link points outside the bundle; and no file or folder name holds an absolute path.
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
const FONT_EXTENSION = /\.(ttf|otf|ttc|otc|woff2?|eot|pfb|pfa|dfont)$/i;
const FONT_MAGIC = ["00010000", "4f54544f", "74746366", "774f4646", "774f4632", "74727565", "74797031"]; // 1.0, OTTO, ttcf, wOFF, wOF2, true, typ1
/** The title of a GPL-family licence text (the MPL-2.0 text names them in mixed case, so case matters). */
const GPL_TEXT = /GNU (LESSER |LIBRARY |AFFERO )?GENERAL PUBLIC LICENSE/;
const ABSOLUTE_PATH = /\/Users\/|\/home\/|\/private\/|\/tmp\/|C:\\|file:\/\//;
const ABSOLUTE_IN_NAME = /\/Users\/|\/home\/|\/private\/|\/tmp\/|C:\\|file:\/\/|file\+|\+(Users|home|private|tmp)\+/;
/** Packages that hold a native binary built from Rust crates whose notices they do not carry. */
const BINARY_PACKAGE = /^@resvg\/resvg-js-/;
const BINARY_NOTICE_KEY = "@resvg/resvg-js";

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
  packages: Record<string, { source: string; files: Record<string, string> }>;
  crates: Record<string, { file: string; sha256: string }>;
}

type Bag = Record<string, unknown>;

function readJson(path: string): Bag {
  return JSON.parse(readFileSync(path, "utf8")) as Bag;
}

function readManifest(path: string): Manifest {
  const raw = readJson(path) as Partial<Manifest>;
  return { files: raw.files ?? {}, texts: raw.texts ?? {}, packages: raw.packages ?? {}, crates: raw.crates ?? {} };
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function isLicenseFile(name: string): boolean {
  return /^(licen[cs]e|copying|ofl)([.-].*)?$/i.test(name);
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

/** The licence a package declares as an expression, or recognised from its licence file; "" when neither says. */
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
  const text = licenseFiles.map((file) => readFileSync(file, "utf8")).join("\n");
  if (/Permission is hereby granted, free of charge/.test(text)) return "MIT";
  if (/Apache License\s+Version 2\.0/.test(text)) return "Apache-2.0";
  if (/Permission to use, copy, modify, and\/or distribute this software for any/.test(text)) return "ISC";
  return "";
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

/** Checks a package or a bundle directory; `problems` is empty when it may ship. */
export function check(dir: string, kind: Kind, manifestPath = MANIFEST): Result {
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
  /** Files byte-identical to a recorded upstream file: not ours to search for paths. */
  const upstream = new Set<string>();

  let dependencies = tree.dependencies;
  if (kind === "bundle") {
    dependencies = [];
    for (const folder of packageFolders(files)) {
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
  for (const dependency of dependencies) {
    const id = `${dependency.name}@${dependency.version}`;
    const folder = relative(dir, dependency.dir).split(sep).join("/");
    const knownTexts = new Set(Object.values(manifest.texts).flat());
    if (dependency.licenseFiles.some((file) => !knownTexts.has(sha256(file)) && GPL_TEXT.test(readFileSync(file, "utf8")))) {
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
      if (BINARY_PACKAGE.test(dependency.name)) {
        const recorded = manifest.crates[`${BINARY_NOTICE_KEY}@${dependency.version}`];
        if (!recorded) problems.push(`${id}: no notice of the Rust crates in its binary is recorded (scripts/licenses/resvg-js-crates.sh)`);
        else if (digests.get(`licenses/${basename(recorded.file)}`) !== recorded.sha256) problems.push(`${id}: licenses/${basename(recorded.file)}, the notices of the Rust crates in its binary, is missing or differs`);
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
    if (kind !== "bundle") continue;
    const published = manifest.packages[id];
    if (!published) {
      problems.push(`${id} is MPL-2.0 and its published files are not recorded (node scripts/notices.ts --record ${id})`);
      continue;
    }
    for (const file of files.filter((one) => one.startsWith(`${folder}/`))) {
      const inside = file.slice(folder.length + 1);
      if (published.files[inside] === digests.get(file)) upstream.add(file);
      else problems.push(`${file} is not ${id} as published: ship it unmodified`);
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
    else upstream.add(file);
  }

  if (kind === "bundle") {
    const texts = new Set([...Object.values(manifest.texts).flat(), ...Object.values(manifest.crates).map((one) => one.sha256)]);
    for (const file of files) {
      if (ABSOLUTE_IN_NAME.test(file)) problems.push(`${file}: an absolute path in a file or folder name`);
      else if (!upstream.has(file) && !texts.has(digests.get(file)!) && ABSOLUTE_PATH.test(readFileSync(join(dir, file), "latin1"))) {
        problems.push(`${file} holds an absolute path`);
      }
    }
  }
  return { dependencies, files, problems };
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
    if (needsMplNotice(dependency.license)) lines.push("Used unmodified; its source code is available from the address above (MPL-2.0, https://mozilla.org/MPL/2.0/).");
    const crates = BINARY_PACKAGE.test(dependency.name) ? manifest.crates[`${BINARY_NOTICE_KEY}@${dependency.version}`] : undefined;
    if (crates) {
      const target = `licenses/${basename(crates.file)}`;
      copyFileSync(join(dirname(manifestPath), crates.file), join(dir, target));
      lines.push(`Its native binary is built with the Rust crates, the Rust standard library and mimalloc listed, with their licences, in \`${target}\`.`);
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

/** Records the files of a package as published on npm, by SHA-256, in the manifest. */
export function recordPackage(spec: string, manifestPath = MANIFEST): string {
  const work = mkdtempSync(join(tmpdir(), "notices-record-"));
  try {
    const tarball = execFileSync("npm", ["pack", spec, "--silent"], { cwd: work, encoding: "utf8" }).trim().split("\n").pop()!;
    execFileSync("tar", ["-xzf", tarball], { cwd: work });
    const root = join(work, "package");
    const pkg = readJson(join(root, "package.json"));
    const id = `${String(pkg["name"])}@${String(pkg["version"])}`;
    const listed: Record<string, string> = {};
    for (const file of listBundle(root).files) listed[file] = sha256(join(root, file));
    const raw = readJson(manifestPath);
    const packages = (raw["packages"] as Bag | undefined) ?? {};
    packages[id] = { source: "https://registry.npmjs.org/ (the published tarball)", files: listed };
    raw["packages"] = Object.fromEntries(Object.entries(packages).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(manifestPath, JSON.stringify(raw, null, 2) + "\n");
    return id;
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
