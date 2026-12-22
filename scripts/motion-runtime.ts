/**
 * The runtime (`runtime/player.ts`, and `runtime/mount.ts` which adds the engine) as minified scripts for a page,
 * and their sizes. Not part of the package: it uses the bundler, a dev dependency.
 *
 *   node scripts/motion-runtime.ts        prints the sizes
 */
import { gzipSync } from "node:zlib";
import { build } from "vite";

/** One of the runtime's files as a script for a page that defines `FiguresMount.mount`. */
async function bundled(entry: string): Promise<string> {
  const output = await build({
    logLevel: "silent",
    configFile: false,
    build: {
      write: false,
      minify: true,
      lib: { entry: new URL(entry, import.meta.url).pathname, formats: ["iife"], name: "FiguresMount" },
    },
  });
  const first = (Array.isArray(output) ? output[0] : output) as { output?: { code?: string }[] } | undefined;
  const code = first?.output?.[0]?.code;
  if (code === undefined) throw new Error("the bundler returned nothing");
  return code;
}

/** The player alone: what a page needs to play results it was given. */
export function runtimeScript(): Promise<string> {
  return bundled("../runtime/player.ts");
}

/** The player with the engine: `mount` that also takes a spec. */
export function mountScript(): Promise<string> {
  return bundled("../runtime/mount.ts");
}

/** `mount` with an engine that has an add-on, for its test. */
export function addOnScript(): Promise<string> {
  return bundled("./beads-page.ts");
}

export function chessScript(): Promise<string> {
  return bundled("./chess-page.ts");
}

function sizes(code: string): string {
  return `${code.length} bytes minified, ${gzipSync(code).length} gzipped`;
}

if (import.meta.main) {
  console.log(`player (runtime/player.ts): ${sizes(await runtimeScript())}`);
  console.log(`player with the engine (runtime/mount.ts): ${sizes(await mountScript())}`);
}
