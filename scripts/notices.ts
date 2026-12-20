/**
 * The notices check (`pnpm run notices`): what a package or a bundle ships carries the licences and notices it owes.
 * A release never ships without it passing (see `.claude/skills/release/SKILL.md`). Node built-ins only.
 *
 *   node scripts/notices.ts                    check the core and every package in packages/ as npm would pack them
 *   node scripts/notices.ts <dir>              check one package directory (what `npm pack --dry-run` lists)
 *   node scripts/notices.ts --bundle <dir>     check a bundle directory (every file in it ships)
 *   node scripts/notices.ts --write <dir>      write a bundle's THIRD-PARTY-NOTICES.md and licenses/, then check it
 *
 * What it checks:
 * - Every runtime dependency in the installed tree has a licence on the allowlist. MPL-2.0 is allowed only with a
 *   recorded notice: a shipped notices file that names its source repository. GPL, LGPL, AGPL and
 *   anything unknown fail.
 * - What ships holds a LICENSE (FigureFactory's, Apache-2.0) and a NOTICE; the full MPL-2.0 text when it holds an
 *   MPL-2.0 package's files; the full SIL OFL 1.1 text when it holds a font.
 * - Fonts and any vendored file listed in `scripts/notices.json` are byte-identical to their upstream release, and
 *   no MPL-2.0 dependency is patched.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, parse, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MANIFEST = fileURLToPath(new URL("notices.json", import.meta.url));

const ALLOWED = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD", "MPL-2.0"]);
const FONT = /\.(ttf|otf|woff2?)$/i;
const MPL_TEXT = ["Mozilla Public License Version 2.0", "Exhibit A - Source Code Form License Notice"];
const OFL_TEXT = ["SIL OPEN FONT LICENSE Version 1.1", "PERMISSION & CONDITIONS"];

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
}

type Bag = Record<string, unknown>;

function readJson(path: string): Bag {
  return JSON.parse(readFileSync(path, "utf8")) as Bag;
}

function isLicenseFile(name: string): boolean {
  return /^(licen[cs]e|copying|ofl)([.-].*)?$/i.test(name);
}

/** The files that would ship, relative to `dir`, with `/` between parts. */
export function shippedFiles(dir: string, kind: Kind): string[] {
  if (kind === "package") {
    const out = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const packed = JSON.parse(out) as { files: { path: string }[] }[];
    return (packed[0]?.files ?? []).map((file) => file.path).sort();
  }
  const entries = readdirSync(dir, { recursive: true, encoding: "utf8" });
  return entries.filter((entry) => statSync(join(dir, entry)).isFile()).map((entry) => entry.split(sep).join("/")).sort();
}

/** The licence a manifest declares, or one recognised from its licence file's text; "" when neither says. */
function licenseOf(pkg: Bag, licenseFiles: string[]): string {
  const field = pkg["license"];
  if (typeof field === "string" && !/^(UNLICENSED|SEE LICEN[CS]E IN)/i.test(field)) return field;
  if (field && typeof field === "object" && typeof (field as Bag)["type"] === "string") return (field as Bag)["type"] as string;
  const legacy = pkg["licenses"];
  if (Array.isArray(legacy)) {
    const types = legacy.map((one) => (one as Bag)["type"]).filter((type) => typeof type === "string");
    if (types.length > 0) return types.join(" OR ");
  }
  const text = licenseFiles.map((file) => readFileSync(file, "utf8")).join("\n");
  if (/Permission is hereby granted, free of charge/.test(text)) return "MIT";
  if (/Apache License\s+Version 2\.0/.test(text)) return "Apache-2.0";
  if (text.includes(MPL_TEXT[0]!)) return "MPL-2.0";
  if (/Permission to use, copy, modify, and\/or distribute this software for any/.test(text)) return "ISC";
  return "";
}

/** Whether an SPDX expression is allowed, with `ids` as the allowlist. */
function allowedBy(expression: string, ids: Set<string>): boolean {
  const plain = expression.replace(/[()]/g, " ").trim();
  if (plain === "") return false;
  return plain.split(/\s+OR\s+/).some((alternative) => alternative.split(/\s+AND\s+/).every((id) => ids.has(id.trim())));
}

const WITHOUT_MPL = new Set([...ALLOWED].filter((id) => id !== "MPL-2.0"));

/** Whether a licence is allowed only through MPL-2.0, so it needs the MPL notices. */
export function needsMplNotice(license: string): boolean {
  return allowedBy(license, ALLOWED) && !allowedBy(license, WITHOUT_MPL);
}

function repositoryOf(pkg: Bag): string {
  const field = pkg["repository"];
  const url = typeof field === "string" ? field : field && typeof field === "object" ? (field as Bag)["url"] : undefined;
  if (typeof url !== "string") return "";
  return url
    .replace(/^github:/, "github.com/")
    .replace(/^git\+/, "")
    .replace(/^[a-z]+:\/\/(git@)?/, "")
    .replace(/^git@([^:]+):/, "$1/")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");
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

/** Every runtime dependency installed under `dir`, from its manifest down. */
export function dependencyTree(dir: string, kind: Kind): { dependencies: Dependency[]; problems: string[] } {
  const root = realpathSync(dir);
  const boundary = kind === "bundle" ? root : parse(root).root;
  const problems: string[] = [];
  const seen = new Map<string, Dependency>();
  if (!existsSync(join(root, "package.json"))) return { dependencies: [], problems };
  const queue: { from: string; pkg: Bag }[] = [{ from: root, pkg: readJson(join(root, "package.json")) }];
  while (queue.length > 0) {
    const { from, pkg } = queue.shift()!;
    const wanted: [string, boolean][] = [];
    for (const name of Object.keys((pkg["dependencies"] as Bag) ?? {})) wanted.push([name, true]);
    for (const name of Object.keys((pkg["optionalDependencies"] as Bag) ?? {})) wanted.push([name, false]);
    for (const [name, required] of wanted) {
      const found = resolvePackage(name, from, boundary);
      if (!found) {
        if (required) problems.push(`${name} (needed by ${String(pkg["name"])}) is not installed${kind === "bundle" ? " in the bundle" : ": run pnpm install"}`);
        continue;
      }
      if (kind === "bundle" && relative(root, found).startsWith("..")) {
        problems.push(`${name} links outside the bundle`);
        continue;
      }
      if (seen.has(found)) continue;
      const manifest = readJson(join(found, "package.json"));
      const licenseFiles = readdirSync(found).filter(isLicenseFile).map((file) => join(found, file));
      const dependency: Dependency = {
        name,
        version: String(manifest["version"] ?? ""),
        license: licenseOf(manifest, licenseFiles),
        repository: repositoryOf(manifest),
        dir: found,
        licenseFiles,
      };
      seen.set(found, dependency);
      queue.push({ from: found, pkg: manifest });
    }
  }
  const dependencies = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { dependencies, problems };
}

/** The text of every shipped notices or licence file outside node_modules. */
function noticeTexts(dir: string, files: string[]): string[] {
  const notices = files.filter((file) => {
    if (file.split("/").includes("node_modules")) return false;
    const name = basename(file);
    return file.startsWith("licenses/") || isLicenseFile(name) || /notice/i.test(name) || /\.(md|txt)$/i.test(name);
  });
  return notices.map((file) => readFileSync(join(dir, file), "utf8"));
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Names of patched dependencies recorded in a manifest or a pnpm workspace file. */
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
  const files = shippedFiles(dir, kind);
  const { dependencies, problems } = dependencyTree(dir, kind);
  const texts = noticeTexts(dir, files);
  const anyText = (needles: string[]) => texts.some((text) => needles.every((needle) => text.includes(needle)));
  const manifest = readJson(manifestPath) as unknown as Manifest;

  const license = files.find((file) => /^licen[cs]e(\.(md|txt))?$/i.test(file));
  if (!license) problems.push("no LICENSE ships");
  else if (!/Apache License\s+Version 2\.0/.test(readFileSync(join(dir, license), "utf8"))) problems.push(`${license} is not the Apache-2.0 licence`);
  if (!files.some((file) => /^notice(\.(md|txt))?$/i.test(file))) problems.push("no NOTICE ships");

  const patched = patchedNames(dir);
  for (const dependency of dependencies) {
    const id = `${dependency.name}@${dependency.version}`;
    if (!allowedBy(dependency.license, ALLOWED)) {
      const why = dependency.license === "" ? "no licence found" : `licence "${dependency.license}" is not on the allowlist`;
      problems.push(`${id}: ${why}`);
      continue;
    }
    if (!needsMplNotice(dependency.license)) continue;
    if (patched.includes(dependency.name)) problems.push(`${id} is MPL-2.0 and patched: ship it unmodified`);
    if (dependency.repository === "") problems.push(`${id} is MPL-2.0 and its manifest names no source repository`);
    else if (!texts.some((text) => text.includes(dependency.repository))) {
      problems.push(`${id} is MPL-2.0: no shipped notice names its source (${dependency.repository})`);
    }
    const contained = kind === "bundle" || files.some((file) => file.startsWith(`node_modules/${dependency.name}/`));
    if (contained && !anyText(MPL_TEXT)) problems.push(`${id} ships, but the MPL-2.0 text does not (outside node_modules)`);
  }

  const fonts = files.filter((file) => FONT.test(file));
  if (fonts.length > 0 && !anyText(OFL_TEXT)) problems.push(`fonts ship (${fonts.map((font) => basename(font)).join(", ")}), but the SIL OFL 1.1 text does not (outside node_modules)`);
  for (const file of files) {
    const recorded = manifest.files[basename(file)];
    if (!recorded) {
      if (FONT.test(file)) problems.push(`${file}: a font with no upstream checksum in scripts/notices.json`);
      continue;
    }
    if (sha256(join(dir, file)) !== recorded.sha256) problems.push(`${file} differs from its upstream release (${recorded.source}): ship it unmodified`);
  }
  return { dependencies, files, problems };
}

function safeName(name: string): string {
  return name.replace(/^@/, "").replace(/\//g, "__");
}

/** Writes a bundle's THIRD-PARTY-NOTICES.md and licenses/, and FigureFactory's LICENSE and NOTICE if missing. */
export function writeNotices(dir: string, manifestPath = MANIFEST): void {
  const { dependencies } = dependencyTree(dir, "bundle");
  const manifest = readJson(manifestPath) as unknown as Manifest;
  mkdirSync(join(dir, "licenses"), { recursive: true });
  for (const file of ["LICENSE", "NOTICE"]) if (!existsSync(join(dir, file))) copyFileSync(join(ROOT, file), join(dir, file));

  const lines = [
    "# Third-party notices",
    "",
    "This bundle holds FigureFactory (Apache-2.0: see `LICENSE` and `NOTICE`) and the packages and files below, each",
    "unmodified. Their licence texts are in `licenses/`.",
    "",
  ];
  for (const dependency of dependencies) {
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
    lines.push("");
  }

  const fonts = shippedFiles(dir, "bundle").filter((file) => FONT.test(file));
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
  let ok = true;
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

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
