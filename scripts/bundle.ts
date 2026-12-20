/**
 * Builds a downloadable bundle of a workspace package for one platform: the package with its production
 * dependencies as real files, the one resvg-js binary for that platform, and its notices, checked.
 *
 *   node scripts/bundle.ts <package-dir> <platform> <out-dir>
 *
 * Platforms: the 8 that resvg-js ships a prebuilt binary for and the release makes bundles for (see PLATFORMS).
 * `pnpm deploy` writes the workspace's absolute path into its metadata and into workspace dependencies; this removes
 * pnpm's metadata files and gives each workspace dependency its version, so the bundle names no path of this machine.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, registryPublished, workspacePackageNames, writeNotices } from "./notices.ts";

interface Platform {
  os: string;
  cpu: string;
  libc?: string;
  /** The suffix of resvg-js's binary package for it. */
  binary: string;
}

export const PLATFORMS: Record<string, Platform> = {
  "darwin-arm64": { os: "darwin", cpu: "arm64", binary: "darwin-arm64" },
  "darwin-x64": { os: "darwin", cpu: "x64", binary: "darwin-x64" },
  "linux-x64-gnu": { os: "linux", cpu: "x64", libc: "glibc", binary: "linux-x64-gnu" },
  "linux-arm64-gnu": { os: "linux", cpu: "arm64", libc: "glibc", binary: "linux-arm64-gnu" },
  "linux-x64-musl": { os: "linux", cpu: "x64", libc: "musl", binary: "linux-x64-musl" },
  "linux-arm64-musl": { os: "linux", cpu: "arm64", libc: "musl", binary: "linux-arm64-musl" },
  "win32-x64": { os: "win32", cpu: "x64", binary: "win32-x64-msvc" },
  "win32-arm64": { os: "win32", cpu: "arm64", binary: "win32-arm64-msvc" },
};

/** pnpm's own files in a deployed directory: each names the workspace's absolute path. */
const PNPM_METADATA = ["pnpm-lock.yaml", "pnpm-workspace.yaml", "node_modules/.modules.yaml", "node_modules/.pnpm", "node_modules/.pnpm-workspace-state-v1.json"];
const DEPENDENCY_FIELDS = ["dependencies", "optionalDependencies", "peerDependencies"];

function workspaceRoot(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    if (dirname(dir) === dir) throw new Error(`${from} is not in a pnpm workspace`);
  }
}

const LOCAL_RANGE = /^(workspace|file|link):|@(file|link):/;

/** The version of `name` installed where `from` would find it, without leaving `out`. */
function installedVersion(name: string, from: string, out: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    const manifest = join(dir, "node_modules", name, "package.json");
    if (existsSync(manifest)) return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string }).version;
    if (dir === out) throw new Error(`${name}, needed by ${from}, is not in the bundle`);
  }
}

/** What a published package says for a local range: `workspace:^` becomes `^1.2.3`, as `pnpm publish` writes it. */
function publishedRange(range: string, version: string): string {
  const workspace = /^workspace:(.*)$/.exec(range);
  if (!workspace) return version;
  const rest = workspace[1]!;
  if (rest === "*" || rest === "") return version;
  if (rest === "^" || rest === "~") return `${rest}${version}`;
  return rest;
}

/**
 * Gives each dependency that points at the workspace or a path the version installed in the bundle, in the bundle's
 * own manifest and in every workspace package deployed into it, and drops their devDependencies.
 */
function pinLocalDependencies(out: string): void {
  const manifests = [join(out, "package.json")];
  const entries = readdirSync(join(out, "node_modules"), { recursive: true, withFileTypes: true });
  for (const entry of entries) if (entry.isFile() && entry.name === "package.json") manifests.push(join(entry.parentPath, entry.name));
  for (const path of manifests) {
    const text = readFileSync(path, "utf8");
    const pkg = JSON.parse(text) as Record<string, unknown>;
    const fields = [...DEPENDENCY_FIELDS, "devDependencies"];
    const local = fields.some((field) => Object.values((pkg[field] as Record<string, string> | undefined) ?? {}).some((range) => LOCAL_RANGE.test(range)));
    if (!local && path !== join(out, "package.json")) continue;
    delete pkg["devDependencies"];
    for (const field of DEPENDENCY_FIELDS) {
      const deps = pkg[field] as Record<string, string> | undefined;
      if (!deps) continue;
      for (const [name, range] of Object.entries(deps)) {
        if (LOCAL_RANGE.test(range)) deps[name] = publishedRange(range, installedVersion(name, dirname(path), out));
      }
      if (Object.keys(deps).length === 0) delete pkg[field];
    }
    writeFileSync(path, JSON.stringify(pkg, null, 2) + "\n");
  }
}

/** Removes resvg-js binaries for other platforms; fails unless the one for `platform` is there when resvg-js is. */
function keepOneBinary(out: string, platform: Platform): void {
  const entries = readdirSync(join(out, "node_modules"), { recursive: true, withFileTypes: true });
  const scopes = entries.filter((entry) => entry.isDirectory() && entry.name === "@resvg").map((entry) => join(entry.parentPath, entry.name));
  for (const scope of scopes) {
    const binaries = readdirSync(scope).filter((name) => name.startsWith("resvg-js-"));
    for (const name of binaries) if (name !== `resvg-js-${platform.binary}`) rmSync(join(scope, name), { recursive: true });
    if (readdirSync(scope).includes("resvg-js") && !binaries.includes(`resvg-js-${platform.binary}`)) {
      throw new Error(`no @resvg/resvg-js-${platform.binary} was installed`);
    }
  }
}

/** Builds the bundle and returns the notices check's problems (none when it may ship). */
export function bundle(packageDir: string, platformName: string, outDir: string): string[] {
  const platform = PLATFORMS[platformName];
  if (!platform) throw new Error(`unknown platform ${platformName}; one of ${Object.keys(PLATFORMS).join(", ")}`);
  const source = resolve(packageDir);
  const out = resolve(outDir);
  const name = (JSON.parse(readFileSync(join(source, "package.json"), "utf8")) as { name: string }).name;
  rmSync(out, { recursive: true, force: true });
  const flags = [`--os=${platform.os}`, `--cpu=${platform.cpu}`, ...(platform.libc ? [`--libc=${platform.libc}`] : [])];
  execFileSync("pnpm", ["--filter", name, "deploy", "--prod", "--config.node-linker=hoisted", ...flags, out], { cwd: workspaceRoot(source), stdio: ["ignore", "ignore", "inherit"] });
  for (const file of PNPM_METADATA) rmSync(join(out, file), { recursive: true, force: true });
  pinLocalDependencies(out);
  keepOneBinary(out, platform);
  writeNotices(out);
  const root = workspaceRoot(source);
  return check(out, "bundle", undefined, { own: workspacePackageNames(root), published: registryPublished(join(root, "pnpm-lock.yaml")) }).problems;
}

function main(): void {
  const [packageDir, platform, outDir] = process.argv.slice(2);
  if (!packageDir || !platform || !outDir) throw new Error("usage: bundle.ts <package-dir> <platform> <out-dir>");
  const problems = bundle(packageDir, platform, outDir);
  for (const problem of problems) console.log(`FAIL ${problem}`);
  console.log(problems.length === 0 ? `${outDir}: bundle for ${platform}, notices checked` : `${outDir}: ${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
