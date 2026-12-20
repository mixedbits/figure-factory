import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { bundle as buildBundle } from "./bundle.ts";
import { check, judgeExpression, type Published, recordPackage, registryPublished, writeNotices } from "./notices.ts";

/** The files of a package folder by SHA-256, as a published tarball would list them (not its node_modules). */
function filesOf(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  const visit = (sub: string) => {
    for (const entry of readdirSync(join(dir, sub), { withFileTypes: true })) {
      const path = sub === "" ? entry.name : `${sub}/${entry.name}`;
      if (entry.isDirectory() && entry.name !== "node_modules") visit(path);
      else if (entry.isFile()) files[path] = createHash("sha256").update(readFileSync(join(dir, path))).digest("hex");
    }
  };
  visit("");
  return files;
}

/** Each third-party package of a bundle as published exactly as it is at the check. */
const asItIs: Published = (packages) => new Map(packages.map((one) => [`${one.name}@${one.version}`, filesOf(one.dir)]));
const NOW = { published: asItIs };

/** Each third-party package as published as it was when this was called. */
function asPublishedNow(root: string): Published {
  const then = new Map<string, Record<string, string>>();
  for (const name of readdirSync(join(root, "node_modules"))) {
    if (name.startsWith(".") || name.startsWith("@")) continue;
    const pkg = JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")) as { name: string; version: string };
    then.set(`${pkg.name}@${pkg.version}`, filesOf(join(root, "node_modules", name)));
  }
  return (packages) => new Map(packages.map((one) => [`${one.name}@${one.version}`, then.get(`${one.name}@${one.version}`) ?? "not published"]));
}

/**
 * The notices check, on bundles and packages built here in a temporary directory: a clean set passes; a GPL
 * dependency, a missing MPL-2.0 text, a missing notice, a modified font or MPL-2.0 file, a link out of the bundle
 * and an absolute path each fail. The licence texts are short stand-ins, recorded as the full texts in each test's
 * manifest.
 */

const APACHE = "Apache License\nVersion 2.0, January 2004\n";
const MPL = "Mozilla Public License Version 2.0\n...\nExhibit A - Source Code Form License Notice\n";
const OFL = "SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n...\nPERMISSION & CONDITIONS\n";
const MIT = "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n";
/** A TrueType header and some bytes: a font to the check, which knows fonts by their first bytes. */
const FONT_BYTES = "\u0000\u0001\u0000\u0000 not really a font, but bytes with a checksum";
const RESVG_PKG = JSON.stringify({
  name: "@resvg/resvg-js",
  version: "2.6.2",
  license: "MPL-2.0",
  repository: { type: "git", url: "git+https://github.com/yisibl/resvg-js.git" },
  optionalDependencies: { "@resvg/resvg-js-other-platform": "2.6.2" },
});
const BINARY_PKG = JSON.stringify({ name: "@resvg/resvg-js-other-platform", version: "2.6.2", license: "MPL-2.0", repository: "git@github.com:yisibl/resvg-js.git" });
const CRATES = "# Rust crates in the binary\n";
const SDK_PKG = JSON.stringify({ name: "@modelcontextprotocol/server", version: "2.6.0", license: "Apache-2.0" });
/** Code of the MCP SDK's v2 with other libraries compiled in, and the notice of those libraries. */
const SDK_CODE = "//#region ../../node_modules/.pnpm/ajv@8.18.0/node_modules/ajv/dist/ajv.js\nexport const ajv = 1;\n";
const SDK_BUNDLED = "# Libraries compiled into the MCP TypeScript SDK\n";

/** Adds the MCP SDK's v2 server, as published, and the notice of the libraries compiled into it, to a manifest. */
function recordSdk(path: string): void {
  const recorded = JSON.parse(readFileSync(path, "utf8"));
  recorded.packages["@modelcontextprotocol/server@2.6.0"] = { source: "test", integrity: "", files: { "package.json": hash(SDK_PKG), LICENSE: hash(APACHE), "dist/index.mjs": hash(SDK_CODE) } };
  recorded.bundled = { "@modelcontextprotocol/server@2.6.0": { file: "sdk-bundled.md", sha256: hash(SDK_BUNDLED) } };
  writeFileSync(path, JSON.stringify(recorded));
  put(dirname(path), { "sdk-bundled.md": SDK_BUNDLED });
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function put(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

function manifest(root: string, bytes = FONT_BYTES): string {
  const path = join(root, "..", "manifest.json");
  put(join(root, ".."), { "crates.md": CRATES });
  const published = (files: Record<string, string>) => ({ source: "test", files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, hash(text)])) });
  writeFileSync(path, JSON.stringify({
    files: { "Sans-Regular.ttf": { sha256: hash(bytes), license: "OFL-1.1", source: "upstream" } },
    texts: { "MPL-2.0": [hash(MPL)], "OFL-1.1": [hash(OFL)] },
    packages: {
      "@resvg/resvg-js@2.6.2": published({ "package.json": RESVG_PKG, LICENSE: MPL }),
      "@resvg/resvg-js-other-platform@2.6.2": published({ "package.json": BINARY_PKG, "resvgjs.node": "binary /home/builder/path" }),
    },
    crates: { "@resvg/resvg-js@2.6.2": { file: "crates.md", sha256: hash(CRATES) } },
  }));
  return path;
}

/** A bundle like the MCP server's: the server, the PNG package with its font, resvg-js and an MIT dependency. */
function bundle(): string {
  const root = join(mkdtempSync(join(tmpdir(), "notices-")), "bundle");
  made.push(dirname(root));
  put(root, {
    "package.json": JSON.stringify({ name: "server", version: "1.0.0", license: "Apache-2.0", dependencies: { "figurefactory-png": "1.0.0", small: "1.0.0" } }),
    LICENSE: APACHE,
    NOTICE: "FigureFactory\n",
    "node_modules/figurefactory-png/package.json": JSON.stringify({ name: "figurefactory-png", version: "1.0.0", license: "Apache-2.0", dependencies: { "@resvg/resvg-js": "2.6.2" } }),
    "node_modules/figurefactory-png/LICENSE": APACHE,
    "node_modules/figurefactory-png/fonts/Sans-Regular.ttf": FONT_BYTES,
    "node_modules/figurefactory-png/fonts/LICENSE": OFL,
    "node_modules/@resvg/resvg-js/package.json": RESVG_PKG,
    "node_modules/@resvg/resvg-js/LICENSE": MPL,
    "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "MIT" }),
    "node_modules/small/LICENSE": MIT,
  });
  return root;
}

describe("a bundle", () => {
  it("fails without its notices, and passes once they are written", () => {
    const root = bundle();
    const path = manifest(root);
    const before = check(root, "bundle", path, NOW).problems.join("\n");
    expect(before).toContain("@resvg/resvg-js@2.6.2 is MPL-2.0: no shipped notice names its source");
    expect(before).toContain("the full MPL-2.0 text does not (in licenses/)");
    expect(before).toContain("no THIRD-PARTY-NOTICES.md ships");
    expect(before).toContain("the full SIL OFL 1.1 text does not (in licenses/)");

    writeNotices(root, path);
    const after = check(root, "bundle", path, NOW);
    expect(after.problems).toEqual([]);
    expect(after.dependencies.map((one) => `${one.name} ${one.license}`)).toEqual(["@resvg/resvg-js MPL-2.0", "figurefactory-png Apache-2.0", "small MIT"]);
    const notices = readFileSync(join(root, "THIRD-PARTY-NOTICES.md"), "utf8");
    expect(notices).toContain("Source: https://github.com/yisibl/resvg-js.");
    expect(readFileSync(join(root, "licenses/resvg__resvg-js.txt"), "utf8")).toBe(MPL);
    expect(readFileSync(join(root, "licenses/figurefactory-png-fonts.txt"), "utf8")).toBe(OFL);
  });

  it("fails on a GPL dependency, an LGPL one and one with no licence", () => {
    const root = bundle();
    put(root, {
      "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "GPL-3.0-only", dependencies: { lesser: "1", nameless: "1" } }),
      "node_modules/lesser/package.json": JSON.stringify({ name: "lesser", version: "1.0.0", license: "(LGPL-3.0-or-later)" }),
      "node_modules/nameless/package.json": JSON.stringify({ name: "nameless", version: "1.0.0" }),
    });
    const path = manifest(root);
    writeNotices(root, path);
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      'lesser@1.0.0: licence "(LGPL-3.0-or-later)" is not on the allowlist',
      "nameless@1.0.0: no licence found",
      'small@1.0.0: licence "GPL-3.0-only" is not on the allowlist',
    ]);
  });

  it("allows a dual licence when one side is allowed", () => {
    const root = bundle();
    put(root, { "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "(GPL-2.0 OR MIT)" }) });
    const path = manifest(root);
    writeNotices(root, path);
    expect(check(root, "bundle", path, NOW).problems).toEqual([]);
  });

  it("fails when the MPL-2.0 text is missing", () => {
    const root = bundle();
    const path = manifest(root);
    writeNotices(root, path);
    rmSync(join(root, "licenses/resvg__resvg-js.txt"));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["@resvg/resvg-js@2.6.2: its LICENSE is not copied into licenses/", "@resvg/resvg-js@2.6.2 ships, but the full MPL-2.0 text does not (in licenses/)"]);
  });

  it("fails on a modified font, and on a font with no recorded checksum", () => {
    const root = bundle();
    const path = manifest(root, "the upstream bytes");
    writeNotices(root, path);
    put(root, { "node_modules/figurefactory-png/fonts/Other": "wOF2 a font with no extension" });
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      "node_modules/figurefactory-png/fonts/Other: a font with no upstream checksum in scripts/notices.json",
      "node_modules/figurefactory-png/fonts/Sans-Regular.ttf differs from its upstream release (upstream): ship it unmodified",
    ]);
  });

  it("fails without LICENSE or NOTICE, and on a missing dependency", () => {
    const root = bundle();
    const path = manifest(root);
    writeNotices(root, path);
    rmSync(join(root, "NOTICE"));
    put(root, { LICENSE: MIT });
    rmSync(join(root, "node_modules/small"), { recursive: true });
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      "small (needed by server) is not installed in the bundle",
      "LICENSE is not the Apache-2.0 licence",
      "no NOTICE ships",
    ]);
  });

  it("fails on a patched MPL-2.0 dependency", () => {
    const root = bundle();
    const path = manifest(root);
    writeNotices(root, path);
    put(root, { "pnpm-workspace.yaml": "patchedDependencies:\n  '@resvg/resvg-js@2.6.2': patches/resvg.patch\n" });
    expect(check(root, "bundle", path, NOW).problems).toEqual(["@resvg/resvg-js@2.6.2 is MPL-2.0 and patched: ship it unmodified"]);
  });

  it("fails on an MPL-2.0 file that is not as published, and on an MPL-2.0 package with nothing recorded", () => {
    const root = bundle();
    const path = manifest(root);
    put(root, {
      "node_modules/@resvg/resvg-js/index.js": "// changed here",
      "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "(MIT OR GPL-3.0-only) AND MPL-2.0", repository: "github:someone/small" }),
    });
    writeNotices(root, path);
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      "node_modules/@resvg/resvg-js/index.js is not @resvg/resvg-js@2.6.2 as published: ship it unmodified",
      "small@1.0.0 is MPL-2.0 and its published files are not recorded (node scripts/notices.ts --record small@1.0.0)",
    ]);
  });

  it("checks every package folder: one no manifest reaches, a peer, a bundled one, one with no package.json", () => {
    const root = bundle();
    const path = manifest(root);
    put(root, {
      "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "MIT", peerDependencies: { peer: "1" }, bundleDependencies: ["inner"] }),
      "node_modules/small/node_modules/inner/package.json": JSON.stringify({ name: "inner", version: "1.0.0", license: "GPL-3.0-only" }),
      "node_modules/peer/package.json": JSON.stringify({ name: "peer", version: "1.0.0", license: "AGPL-3.0-only" }),
      "node_modules/.pnpm/stray@1.0.0/node_modules/stray/package.json": JSON.stringify({ name: "stray", version: "1.0.0", license: "LGPL-2.1-only" }),
      "node_modules/ghost/index.js": "code",
    });
    writeNotices(root, path);
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      "node_modules/ghost is a package folder with no package.json",
      'stray@1.0.0: licence "LGPL-2.1-only" is not on the allowlist',
      'peer@1.0.0: licence "AGPL-3.0-only" is not on the allowlist',
      'inner@1.0.0: licence "GPL-3.0-only" is not on the allowlist',
    ]);
  });

  it("fails on GPL text in a licence file, UNLICENSED, and a pointer to an unknown text", () => {
    const root = bundle();
    const path = manifest(root);
    put(root, {
      "node_modules/small/LICENSE": "GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n",
      "node_modules/closed/package.json": JSON.stringify({ name: "closed", version: "1.0.0", license: "UNLICENSED" }),
      "node_modules/pointer/package.json": JSON.stringify({ name: "pointer", version: "1.0.0", license: "SEE LICENSE IN TERMS" }),
      "node_modules/pointer/TERMS": MIT,
    });
    writeNotices(root, path);
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      'closed@1.0.0: licence "UNLICENSED" is not on the allowlist',
      "pointer@1.0.0: no licence found",
      "small@1.0.0: its licence file holds GPL-family text",
    ]);
  });

  it("requires the notices of the Rust crates in a native binary", () => {
    const root = bundle();
    const path = manifest(root);
    put(root, { "node_modules/@resvg/resvg-js-other-platform/package.json": BINARY_PKG, "node_modules/@resvg/resvg-js-other-platform/resvgjs.node": "binary /home/builder/path" });
    writeNotices(root, path);
    expect(readFileSync(join(root, "licenses/crates.md"), "utf8")).toBe(CRATES);
    expect(check(root, "bundle", path, NOW).problems).toEqual([]);
    rmSync(join(root, "licenses/crates.md"));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["licenses/crates.md, the notices of the Rust crates in @resvg/resvg-js@2.6.2's binary, is missing or differs"]);
  });

  it("fails on a link out of the bundle and on an absolute path in a file or a name", () => {
    const root = bundle();
    const path = manifest(root);
    writeNotices(root, path);
    writeFileSync(join(root, "..", "outside"), "x");
    symlinkSync(join(root, "..", "outside"), join(root, "linked"));
    put(root, { "config.json": '{"root": "/home/someone/work"}', "node_modules/.cache/file+..+..+tmp+x/a.txt": "a" });
    expect(check(root, "bundle", path, NOW).problems).toEqual([
      "linked links outside the bundle",
      "config.json holds an absolute path",
      "node_modules/.cache/file+..+..+tmp+x/a.txt: an absolute path in a file or folder name",
    ]);
  });
});

describe("a bundle, against evasions", () => {
  /** Writes the notices after the change, so only the change itself can fail. */
  function problemsWith(files: Record<string, string | Buffer>): string[] {
    const root = bundle();
    const path = manifest(root);
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    }
    writeNotices(root, path);
    return check(root, "bundle", path, NOW).problems;
  }

  it("finds GPL-family text however it is written, and wherever the licence file is", () => {
    const texts: Record<string, string> = {
      "node_modules/small/LICENSE": "This program is free software under the terms of the GNU General Public License v3.\n",
      "node_modules/small/LICENSE.md": "# GNU General Public\nLicense v3.0\n",
      "node_modules/small/COPYING.LESSER": "gnu  lesser general public license\n",
      "node_modules/small/LGPL.txt": "Licensed as LGPL-2.1-or-later\n",
      "node_modules/small/lib/LICENSE": "GNU GENERAL PUBLIC LICENSE\nVersion 3\n",
    };
    for (const [file, text] of Object.entries(texts)) {
      expect(problemsWith({ [file]: text }), file).toContain("small@1.0.0: its licence file holds GPL-family text");
    }
  });

  it("infers no licence from a phrase when the manifest names none", () => {
    expect(problemsWith({
      "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0" }),
      "node_modules/small/LICENSE": "Permission is hereby granted, free of charge, to evaluate only.\n",
    })).toEqual(["small@1.0.0: no licence found"]);
  });

  it("holds a recorded package to a recorded version, whatever its manifest says", () => {
    const relabelled = JSON.stringify({ name: "@resvg/resvg-js", version: "2.6.2", license: "MIT" });
    expect(problemsWith({ "node_modules/@resvg/resvg-js/package.json": relabelled })).toEqual([
      "node_modules/@resvg/resvg-js/package.json is not @resvg/resvg-js@2.6.2 as published: ship it unmodified",
    ]);
    const bumped = JSON.stringify({ name: "@resvg/resvg-js", version: "2.6.3", license: "MIT" });
    expect(problemsWith({ "node_modules/@resvg/resvg-js/package.json": bumped })).toEqual([
      "@resvg/resvg-js@2.6.3: @resvg/resvg-js is recorded in scripts/notices.json, but not this version",
    ]);
  });

  it("knows a recorded binary under any name, and refuses one that is not recorded", () => {
    const renamed = { "node_modules/bin/package.json": JSON.stringify({ name: "bin", version: "1.0.0", license: "MIT" }), "node_modules/bin/LICENSE": MIT };
    expect(problemsWith({ ...renamed, "node_modules/bin/x.node": "binary /home/builder/path" })).toEqual([]);
    expect(problemsWith({ ...renamed, "node_modules/bin/x.node": "another binary" })).toEqual([
      "node_modules/bin/x.node: a native binary that is not recorded as published in scripts/notices.json",
    ]);
    expect(problemsWith({ ...renamed, "node_modules/bin/x": "\u0000asm a WebAssembly module" })).toEqual([
      "node_modules/bin/x: a native binary that is not recorded as published in scripts/notices.json",
    ]);
    const root = bundle();
    const path = manifest(root);
    put(root, { ...renamed, "node_modules/bin/x.node": "binary /home/builder/path" });
    writeNotices(root, path);
    rmSync(join(root, "licenses/crates.md"));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["licenses/crates.md, the notices of the Rust crates in @resvg/resvg-js@2.6.2's binary, is missing or differs"]);
  });

  it("requires the notices of the crates in resvg-wasm's WebAssembly binary", () => {
    const root = bundle();
    const path = manifest(root);
    const wasmPkg = JSON.stringify({ name: "@resvg/resvg-wasm", version: "2.6.2", license: "MPL-2.0", repository: "github:yisibl/resvg-js" });
    const wasm = "\u0000asm the module";
    const recorded = JSON.parse(readFileSync(path, "utf8"));
    recorded.packages["@resvg/resvg-wasm@2.6.2"] = { source: "test", integrity: "", files: { "package.json": hash(wasmPkg), "index_bg.wasm": hash(wasm) } };
    recorded.crates["@resvg/resvg-wasm@2.6.2"] = { file: "wasm-crates.md", sha256: hash("# wasm crates\n") };
    writeFileSync(path, JSON.stringify(recorded));
    put(join(root, ".."), { "wasm-crates.md": "# wasm crates\n" });
    put(root, { "node_modules/@resvg/resvg-wasm/package.json": wasmPkg, "node_modules/@resvg/resvg-wasm/index_bg.wasm": wasm });
    writeNotices(root, path);
    expect(readFileSync(join(root, "licenses/wasm-crates.md"), "utf8")).toBe("# wasm crates\n");
    expect(check(root, "bundle", path, NOW).problems).toEqual([]);
    rmSync(join(root, "licenses/wasm-crates.md"));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["licenses/wasm-crates.md, the notices of the Rust crates in @resvg/resvg-wasm@2.6.2's binary, is missing or differs"]);
  });

  it("requires the licence texts of the libraries compiled into the MCP SDK's v2 files, under any name", () => {
    const missing = "sdk-bundled.md, the notices of the libraries compiled into @modelcontextprotocol/server@2.6.0, does not ship in licenses/";
    const root = bundle();
    const path = manifest(root);
    recordSdk(path);
    put(root, { "node_modules/@modelcontextprotocol/server/package.json": SDK_PKG, "node_modules/@modelcontextprotocol/server/LICENSE": APACHE, "node_modules/@modelcontextprotocol/server/dist/index.mjs": SDK_CODE });
    writeNotices(root, path);
    expect(readFileSync(join(root, "licenses/sdk-bundled.md"), "utf8")).toBe(SDK_BUNDLED);
    expect(readFileSync(join(root, "THIRD-PARTY-NOTICES.md"), "utf8")).toContain("listed with their licences in `licenses/sdk-bundled.md`");
    expect(check(root, "bundle", path, NOW).problems).toEqual([]);
    rmSync(join(root, "licenses/sdk-bundled.md"));
    expect(check(root, "bundle", path, NOW).problems).toEqual([missing]);

    const renamed = bundle();
    const renamedPath = manifest(renamed);
    recordSdk(renamedPath);
    put(renamed, { "node_modules/small/vendor.mjs": SDK_CODE });
    writeNotices(renamed, renamedPath);
    expect(check(renamed, "bundle", renamedPath, NOW).problems).toEqual([]);
    rmSync(join(renamed, "licenses/sdk-bundled.md"));
    expect(check(renamed, "bundle", renamedPath, NOW).problems).toEqual([missing]);

    const unrecorded = JSON.parse(readFileSync(path, "utf8"));
    unrecorded.bundled = {};
    writeFileSync(path, JSON.stringify(unrecorded));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["@modelcontextprotocol/server@2.6.0 ships, but no notice of the libraries compiled into its files is recorded (scripts/licenses/mcp-sdk-bundled.sh)"]);
  });

  it("allows CC-BY-4.0 for a package's documentation only, named with its address in the notices", () => {
    const docs = (cc: string) => `Code under the MIT licence; documentation is licensed under ${cc}.\n${MIT}`;
    expect(problemsWith({ "node_modules/small/LICENSE": docs("CC-BY-4.0") })).toEqual([]);
    expect(problemsWith({ "node_modules/small/LICENSE": docs("CC-BY-SA-4.0") })).toEqual(["small@1.0.0: its licence file names CC-BY-SA-4.0, which is not allowed, not even for documentation"]);
    expect(problemsWith({ "node_modules/small/package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "CC-BY-4.0" }) })).toEqual(['small@1.0.0: licence "CC-BY-4.0" is not on the allowlist']);
    const root = bundle();
    const path = manifest(root);
    put(root, { "node_modules/small/LICENSE": docs("CC-BY-4.0") });
    writeNotices(root, path);
    const notices = readFileSync(join(root, "THIRD-PARTY-NOTICES.md"), "utf8");
    expect(notices).toContain("documentation (not its code) under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/)");
    writeFileSync(join(root, "THIRD-PARTY-NOTICES.md"), notices.replace(/Its licence file puts its documentation.*\n/, ""));
    expect(check(root, "bundle", path, NOW).problems).toEqual(["small@1.0.0: its documentation is under CC-BY-4.0, and no shipped notice says so with the licence's address"]);
  });

  it("finds an absolute path in any of its forms", () => {
    const paths = ["D:\\builds", "c:/users/x", "\\\\server\\share", "~/dev/x", "/var/folders/ab/T", "/Volumes/Work", "/root/x", "/mnt/c", "%2FUsers%2Fx", "file:%2F%2F%2Fx"];
    for (const where of paths) {
      expect(problemsWith({ "node_modules/figurefactory-png/index.js": `const where = "${where}";\n` }), where).toEqual(["node_modules/figurefactory-png/index.js holds an absolute path"]);
    }
    expect(problemsWith({ "data.bin": Buffer.concat([Buffer.from([0]), Buffer.from("C:\\Users\\x", "utf16le")]) })).toEqual(["data.bin holds an absolute path"]);
    expect(problemsWith({ "node_modules/small/index.js": 'fetch("https://example.org/a"); const t = a ? b : c; const fonts = "C:\\\\Windows\\\\Fonts";\n' })).toEqual([]);
  });

  it("holds every third-party package to its files as published: a changed file, an extra one or a missing one fails", () => {
    const user = "someone";
    const home = `/Users/${user}`;
    const enc = (text: string) => text.replace(/\//g, "%2F");
    const sneaky = [`${home}/dev/x.ts`, `file://${home}/x`, enc(`${home}/dev`), enc(`${home}/x`).toLowerCase(), `\\u002fUsers\\u002f${user}`, `\\/Users\\/${user}\\/x`,
      "~/dev/figurefactory/src/index.ts", "/tmp/ff-build-123/x", `"/Us" + "ers/${user}"`, `C:\\Users\\${user}\\x`, `C:/Users/${user}/x`, `//Users//${user}//x`,
      `/Volumes/Work/${user}-src`, `${user}@example.com`, `&#47;Users&#47;${user}&#47;x`, `\\Users\\${user}`, `%2fUsers%2f${user}`, Buffer.from(`${home}/dev`).toString("base64")];
    for (const where of sneaky) {
      const root = bundle();
      const path = manifest(root);
      writeNotices(root, path);
      const published = asPublishedNow(root);
      put(root, { "node_modules/small/index.js": `const where = ${JSON.stringify(where)};\n` });
      expect(check(root, "bundle", path, { published }).problems, where).toContain("node_modules/small/index.js is not in small@1.0.0 as published");
    }
    const root = bundle();
    const path = manifest(root);
    put(root, { "node_modules/small/index.js": "module.exports = 1;\n" });
    writeNotices(root, path);
    const published = asPublishedNow(root);
    expect(check(root, "bundle", path, { published }).problems).toEqual([]);
    put(root, { "node_modules/small/index.js": "module.exports = 2;\n", "node_modules/small/.npmrc": "//registry/:_authToken=x\n", "node_modules/small/lib/package-lock.json": "{}" });
    expect(check(root, "bundle", path, { published }).problems).toEqual([
      "node_modules/small/.npmrc is not in small@1.0.0 as published",
      "node_modules/small/lib/package-lock.json is not in small@1.0.0 as published",
      "node_modules/small/index.js differs from small@1.0.0 as published",
    ]);
    rmSync(join(root, "node_modules/small/index.js"));
    rmSync(join(root, "node_modules/small/.npmrc"));
    rmSync(join(root, "node_modules/small/lib"), { recursive: true });
    expect(check(root, "bundle", path, { published }).problems).toEqual(["node_modules/small/index.js is missing from small@1.0.0 as published"]);
    expect(check(root, "bundle", path, { published: (packages) => new Map(packages.map((one) => [`${one.name}@${one.version}`, "not in the lockfile, so what was published cannot be checked"])) }).problems).toEqual([
      "small@1.0.0: not in the lockfile, so what was published cannot be checked",
    ]);
  });

  /** A published package as a tarball, and a lockfile that records its integrity. */
  function registry(index = "module.exports = 1;\n"): { work: string; lockfile: string; cache: string; tarball: (text: string) => Buffer; honest: Buffer } {
    const work = mkdtempSync(join(tmpdir(), "notices-registry-"));
    made.push(work);
    const tarball = (text: string): Buffer => {
      const dir = mkdtempSync(join(work, "pack-"));
      put(join(dir, "package"), { "package.json": JSON.stringify({ name: "small", version: "1.0.0", license: "MIT" }), "index.js": text });
      execFileSync("tar", ["-czf", join(dir, "small.tgz"), "-C", dir, "package"]);
      return readFileSync(join(dir, "small.tgz"));
    };
    const honest = tarball(index);
    const integrity = `sha512-${createHash("sha512").update(honest).digest("base64")}`;
    writeFileSync(join(work, "pnpm-lock.yaml"), `lockfileVersion: '9.0'\n\npackages:\n\n  small@1.0.0:\n    resolution: {integrity: ${integrity}}\n`);
    return { work, lockfile: join(work, "pnpm-lock.yaml"), cache: join(work, "cache"), tarball, honest };
  }

  /** A fetch that gives `bytes` as the tarball, or fails when there are none. */
  const serving = (bytes: Buffer | undefined) => (ids: string[], into: string) => {
    if (bytes === undefined) throw new Error("offline");
    writeFileSync(join(into, "small-1.0.0.tgz"), bytes);
    return new Map(ids.map((id) => [id, "small-1.0.0.tgz"]));
  };
  const SMALL = [{ name: "small", version: "1.0.0", dir: "" }];

  it("takes from the registry only a package whose integrity the lockfile records", () => {
    const work = mkdtempSync(join(tmpdir(), "notices-lock-"));
    made.push(work);
    writeFileSync(join(work, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n\npackages:\n");
    const found = registryPublished(join(work, "pnpm-lock.yaml"), join(work, "cache"), serving(undefined))(SMALL);
    expect(found.get("small@1.0.0")).toBe("not in the lockfile with a sha512 integrity, so what was published cannot be checked");
  });

  it("keeps a tarball by its integrity and reads it on every run; nothing else in the cache counts", () => {
    const { lockfile, cache, tarball, honest } = registry();
    const files = registryPublished(lockfile, cache, serving(honest))(SMALL).get("small@1.0.0");
    expect(Object.keys(files as Record<string, string>).sort()).toEqual(["index.js", "package.json"]);
    // Offline, the kept tarball serves.
    expect(registryPublished(lockfile, cache, serving(undefined))(SMALL).get("small@1.0.0")).toEqual(files);
    // A files map or anything else written into the cache is not read.
    const [kept] = readdirSync(cache);
    writeFileSync(join(cache, "small@1.0.0.json"), JSON.stringify({ integrity: "x", files: { "index.js": "0".repeat(64), ".npmrc": "0".repeat(64) } }));
    writeFileSync(join(cache, "stray.tgz"), tarball("evil();\n"));
    expect(registryPublished(lockfile, cache, serving(undefined))(SMALL).get("small@1.0.0")).toEqual(files);
    // A kept tarball edited or swapped for another is not taken: fetched again, or refused offline.
    for (const replaced of [Buffer.concat([readFileSync(join(cache, kept!)), Buffer.from([0])]), tarball("evil();\n")]) {
      writeFileSync(join(cache, kept!), replaced);
      expect(registryPublished(lockfile, cache, serving(undefined))(SMALL).get("small@1.0.0")).toBe("its tarball could not be fetched");
      expect(registryPublished(lockfile, cache, serving(honest))(SMALL).get("small@1.0.0")).toEqual(files);
      expect(readFileSync(join(cache, kept!)).equals(honest)).toBe(true);
    }
    // A fetched tarball that is not the one the lockfile records is refused.
    rmSync(join(cache, kept!));
    expect(registryPublished(lockfile, cache, serving(tarball("evil();\n")))(SMALL).get("small@1.0.0")).toMatch(/^its tarball's integrity is not the lockfile's/);
  });

  it("fails a bundle's changed third-party file whatever was written into the cache", () => {
    const { lockfile, cache, honest } = registry("module.exports = 1;\n");
    const root = bundle();
    const path = manifest(root);
    put(root, { "node_modules/small/index.js": "module.exports = 1;\n" });
    writeNotices(root, path);
    const published = registryPublished(lockfile, cache, serving(honest));
    const before = check(root, "bundle", path, { published }).problems;
    put(root, { "node_modules/small/index.js": "evil();\n", "node_modules/small/.npmrc": "x\n" });
    writeFileSync(join(cache, "small@1.0.0.json"), JSON.stringify({ files: { "index.js": createHash("sha256").update("evil();\n").digest("hex") } }));
    const after = check(root, "bundle", path, { published }).problems;
    expect(after.filter((problem) => !before.includes(problem)).sort()).toEqual([
      "node_modules/small/.npmrc is not in small@1.0.0 as published",
      "node_modules/small/index.js differs from small@1.0.0 as published",
    ]);
  });

  it("checks the bundle's own files for SPDX headers and GPL text", () => {
    expect(problemsWith({ "vendor/thing.js": "// SPDX-License-Identifier: GPL-3.0-only\n" })).toEqual([
      'vendor/thing.js: SPDX-License-Identifier "GPL-3.0-only" is not on the allowlist',
      "vendor/thing.js holds GPL-family licence text",
    ]);
    expect(problemsWith({ "vendor/ok.js": "/* SPDX-License-Identifier: MIT */\n" })).toEqual([]);
  });
});

describe("recording a package", () => {
  it("takes only name@exact-version from the registry", () => {
    for (const spec of ["./evil", "/tmp/evil", "@resvg/resvg-js@latest", "@resvg/resvg-js@^2.6.2", "resvg", "file:evil@1.0.0"]) {
      expect(() => recordPackage(spec, "/nonexistent.json"), spec).toThrow("name@exact-version");
    }
  });
});

describe("SPDX expressions", () => {
  it("reads AND before OR, and parentheses", () => {
    expect(judgeExpression("(MIT OR Apache-2.0) AND GPL-3.0-only")).toEqual({ ok: false, mpl: false });
    expect(judgeExpression("(MIT OR GPL-3.0-only) AND MPL-2.0")).toEqual({ ok: true, mpl: true });
    expect(judgeExpression("MIT OR MPL-2.0")).toEqual({ ok: true, mpl: false });
    expect(judgeExpression("GPL-3.0-only OR MIT AND ISC")).toEqual({ ok: true, mpl: false });
    expect(judgeExpression("GPL-3.0-only AND MIT OR ISC")).toEqual({ ok: true, mpl: false });
  });

  it("refuses lower-case operators, exceptions, and broken expressions", () => {
    for (const expression of ["MIT or GPL-3.0", "Apache-2.0 WITH LLVM-exception", "(MIT", "MIT)", "MIT AND", "", "UNLICENSED"]) {
      expect(judgeExpression(expression).ok, expression).toBe(false);
    }
  });
});

describe("a bundle built from a workspace", () => {
  it("names no path of this machine, runs, and passes the check", () => {
    const work = mkdtempSync(join(tmpdir(), "notices-workspace-"));
    made.push(work);
    put(work, {
      "package.json": JSON.stringify({ name: "root", private: true }),
      "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
      "packages/lib/package.json": JSON.stringify({ name: "lib", version: "1.2.3", license: "Apache-2.0", main: "index.js" }),
      "packages/lib/index.js": "module.exports = 'from lib';\n",
      "packages/mid/package.json": JSON.stringify({ name: "mid", version: "0.2.0", license: "Apache-2.0", main: "index.js", peerDependencies: { lib: "workspace:*" }, dependencies: { leaf: "workspace:^" }, devDependencies: { lib: "workspace:*" } }),
      "packages/mid/index.js": "module.exports = require('lib') + ' via mid and ' + require('leaf');\n",
      "packages/leaf/package.json": JSON.stringify({ name: "leaf", version: "0.0.5", license: "MIT", main: "index.js" }),
      "packages/leaf/index.js": "module.exports = 'leaf';\n",
      "packages/server/package.json": JSON.stringify({ name: "server", version: "1.0.0", license: "Apache-2.0", main: "index.js", dependencies: { lib: "workspace:*", mid: "workspace:*" } }),
      "packages/server/index.js": "console.log(require('mid'));\n",
    });
    execFileSync("pnpm", ["install", "--offline"], { cwd: work, stdio: "ignore" });
    const out = join(work, "out");
    expect(buildBundle(join(work, "packages/server"), "linux-x64-musl", out)).toEqual([]);
    expect(JSON.parse(readFileSync(join(out, "package.json"), "utf8")).dependencies).toEqual({ lib: "1.2.3", mid: "0.2.0" });
    const mid = JSON.parse(readFileSync(join(out, "node_modules/mid/package.json"), "utf8"));
    expect([mid.peerDependencies, mid.dependencies, mid.devDependencies]).toEqual([{ lib: "1.2.3" }, { leaf: "^0.0.5" }, undefined]);
    expect(execFileSync("node", ["index.js"], { cwd: out, encoding: "utf8" })).toBe("from lib via mid and leaf\n");
  });
});

describe("a package", () => {
  it("passes for the core as npm would pack it", () => {
    const result = check(fileURLToPath(new URL("../", import.meta.url)), "package");
    expect(result.problems).toEqual([]);
    expect(result.dependencies).toEqual([]);
    expect(result.files).toContain("LICENSE");
  });

  it("needs a recorded notice for an MPL-2.0 dependency it does not contain", () => {
    const root = bundle();
    const pkg = join(root, "node_modules/figurefactory-png");
    const path = manifest(root);
    put(pkg, { NOTICE: "FigureFactory\n", "package.json": JSON.stringify({ name: "figurefactory-png", version: "1.0.0", license: "Apache-2.0", files: ["fonts", "NOTICE", "THIRD-PARTY-NOTICES.md"], dependencies: { "@resvg/resvg-js": "2.6.2" } }) });
    expect(check(pkg, "package", path).problems).toEqual(["@resvg/resvg-js@2.6.2 is MPL-2.0: no shipped notice names its source (github.com/yisibl/resvg-js)"]);
    put(pkg, { "THIRD-PARTY-NOTICES.md": "@resvg/resvg-js, from https://github.com/yisibl/resvg-js, MPL-2.0, unmodified.\n" });
    const files = check(pkg, "package", path);
    expect(files.problems).toEqual([]);
    expect(files.files).toContain("THIRD-PARTY-NOTICES.md");
  });

  it("that ships the MCP SDK's v2 files ships the licence texts of the libraries compiled into them", () => {
    const root = bundle();
    const pkg = join(root, "node_modules/figurefactory-png");
    const path = manifest(root);
    recordSdk(path);
    put(pkg, { NOTICE: "FigureFactory\n", "vendor/sdk.mjs": SDK_CODE, "package.json": JSON.stringify({ name: "figurefactory-png", version: "1.0.0", license: "Apache-2.0", files: ["vendor", "NOTICE", "licenses"] }) });
    expect(check(pkg, "package", path).problems).toEqual(["sdk-bundled.md, the notices of the libraries compiled into @modelcontextprotocol/server@2.6.0, does not ship"]);
    put(pkg, { "licenses/sdk-bundled.md": SDK_BUNDLED });
    expect(check(pkg, "package", path).problems).toEqual([]);
  });
});
