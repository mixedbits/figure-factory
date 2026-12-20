import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The core has no runtime dependencies: its manifest lists none, and what it ships imports nothing but its own
 * files. PNG output and anything else that needs a library is a package of its own (`packages/`).
 */

const ROOT = new URL("../", import.meta.url).pathname;

function filesUnder(directory: string): string[] {
  return readdirSync(ROOT + directory, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".js"))
    .map((name) => `${directory}/${name}`);
}

describe("the core's manifest", () => {
  it("lists no runtime dependencies of any sort", () => {
    const manifest = JSON.parse(readFileSync(`${ROOT}package.json`, "utf8")) as Record<string, unknown>;
    for (const key of ["dependencies", "peerDependencies", "optionalDependencies", "bundleDependencies", "bundledDependencies"]) {
      expect(manifest[key], key).toBeUndefined();
    }
  });

  it("ships only files that import its own files", () => {
    const files = [...filesUnder("dist/src"), ...filesUnder("dist/runtime")];
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const text = readFileSync(ROOT + file, "utf8");
      const statements = text.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["'];$/gm);
      const bare = text.matchAll(/^import\s*["']([^"']+)["'];$/gm);
      const calls = text.matchAll(/\bimport\(\s*["']([^"']+)["']/g);
      for (const match of [...statements, ...bare, ...calls]) {
        expect(match[1]!.startsWith("./") || match[1]!.startsWith("../"), `${file} imports ${match[1]}`).toBe(true);
      }
    }
  });
});
