import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { check, writeNotices } from "./notices.ts";

/**
 * The notices check, on bundles and packages built here in a temporary directory: a clean set passes; a GPL
 * dependency, a missing MPL-2.0 text, a missing notice and a modified font each fail.
 */

const APACHE = "Apache License\nVersion 2.0, January 2004\n";
const MPL = "Mozilla Public License Version 2.0\n...\nExhibit A - Source Code Form License Notice\n";
const OFL = "SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n...\nPERMISSION & CONDITIONS\n";
const MIT = "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n";
const FONT_BYTES = "not really a font, but bytes with a checksum";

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
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const path = join(root, "..", "manifest.json");
  writeFileSync(path, JSON.stringify({ files: { "Sans-Regular.ttf": { sha256, license: "OFL-1.1", source: "upstream" } } }));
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
    "node_modules/@resvg/resvg-js/package.json": JSON.stringify({
      name: "@resvg/resvg-js",
      version: "2.6.2",
      license: "MPL-2.0",
      repository: { type: "git", url: "git+https://github.com/yisibl/resvg-js.git" },
      optionalDependencies: { "@resvg/resvg-js-other-platform": "2.6.2" },
    }),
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
    const before = check(root, "bundle", path).problems.join("\n");
    expect(before).toContain("@resvg/resvg-js@2.6.2 is MPL-2.0: no shipped notice names its source");
    expect(before).toContain("the MPL-2.0 text does not");
    expect(before).toContain("the SIL OFL 1.1 text does not");

    writeNotices(root, path);
    const after = check(root, "bundle", path);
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
    expect(check(root, "bundle", path).problems).toEqual([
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
    expect(check(root, "bundle", path).problems).toEqual([]);
  });

  it("fails when the MPL-2.0 text is missing", () => {
    const root = bundle();
    const path = manifest(root);
    writeNotices(root, path);
    rmSync(join(root, "licenses/resvg__resvg-js.txt"));
    expect(check(root, "bundle", path).problems).toEqual(["@resvg/resvg-js@2.6.2 ships, but the MPL-2.0 text does not (outside node_modules)"]);
  });

  it("fails on a modified font, and on a font with no recorded checksum", () => {
    const root = bundle();
    const path = manifest(root, "the upstream bytes");
    writeNotices(root, path);
    put(root, { "node_modules/figurefactory-png/fonts/Other.otf": "another font" });
    expect(check(root, "bundle", path).problems).toEqual([
      "node_modules/figurefactory-png/fonts/Other.otf: a font with no upstream checksum in scripts/notices.json",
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
    expect(check(root, "bundle", path).problems).toEqual([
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
    expect(check(root, "bundle", path).problems).toEqual(["@resvg/resvg-js@2.6.2 is MPL-2.0 and patched: ship it unmodified"]);
  });
});

describe("a package", () => {
  it("passes for the core as npm would pack it", () => {
    const result = check(fileURLToRoot(), "package");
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
});

function fileURLToRoot(): string {
  return new URL("../", import.meta.url).pathname;
}
