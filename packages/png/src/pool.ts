import { type ChildProcess, fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import type { Answer, Job } from "./rasterise.ts";

/**
 * The processes that draw, a few at most, started when first needed and left idle without holding the caller's
 * process open. Each draws one picture at a time; a picture not drawn by its deadline has its process stopped, which
 * stops resvg wherever it is, and a fresh one takes its place when next needed.
 */

export type Outcome = { png: Uint8Array } | "late" | "failed";

interface Waiting {
  job: Omit<Job, "id">;
  deadline: number;
  settle: (outcome: Outcome) => void;
}

interface Drawer {
  child: ChildProcess;
  busy: { id: number; settle: (outcome: Outcome) => void; timer: NodeJS.Timeout } | undefined;
}

const MOST_DRAWERS = Math.max(1, Math.min(4, availableParallelism() - 1));
// Built, this file is `pool.js` beside `rasterise.js`; in the sources, `pool.ts` beside `rasterise.ts`.
const ENTRY = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "./rasterise.ts" : "./rasterise.js", import.meta.url));

const drawers: Drawer[] = [];
const queue: Waiting[] = [];
let next = 1;

/** Draws `job` in a process of its own; `late` when it is not done by `deadline` (a time from `Date.now()`). */
export function drawApart(job: Omit<Job, "id">, deadline: number): Promise<Outcome> {
  return new Promise((settle) => {
    queue.push({ job, deadline, settle });
    pump();
  });
}

function pump(): void {
  while (queue.length > 0) {
    const waiting = queue[0]!;
    if (Date.now() >= waiting.deadline) {
      queue.shift();
      waiting.settle("late");
      continue;
    }
    const drawer = drawers.find((one) => one.busy === undefined) ?? (drawers.length < MOST_DRAWERS ? started() : undefined);
    if (drawer === undefined) return;
    queue.shift();
    give(drawer, waiting);
  }
}

function started(): Drawer {
  // No flags of the caller's (a test runner's, a debugger's) are passed on: the drawer is a plain process.
  const child = fork(ENTRY, [], { execArgv: [], serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"] });
  const drawer: Drawer = { child, busy: undefined };
  child.on("message", (answer: Answer) => {
    const busy = drawer.busy;
    if (busy === undefined || answer.id !== busy.id) return;
    finish(drawer, "png" in answer ? { png: new Uint8Array(answer.png) } : "failed");
  });
  child.on("exit", () => {
    const at = drawers.indexOf(drawer);
    if (at >= 0) drawers.splice(at, 1);
    if (drawer.busy !== undefined) finish(drawer, "failed");
    pump();
  });
  child.on("error", () => child.kill("SIGKILL"));
  drawers.push(drawer);
  idle(drawer);
  return drawer;
}

function give(drawer: Drawer, waiting: Waiting): void {
  const id = next++;
  const timer = setTimeout(() => {
    // Stopped, not asked: resvg can't be interrupted from inside.
    const settle = drawer.busy?.settle;
    drawer.busy = undefined;
    const at = drawers.indexOf(drawer);
    if (at >= 0) drawers.splice(at, 1);
    drawer.child.kill("SIGKILL");
    settle?.("late");
  }, waiting.deadline - Date.now());
  drawer.busy = { id, settle: waiting.settle, timer };
  drawer.child.ref();
  (drawer.child.channel as { ref?: () => void } | null | undefined)?.ref?.();
  drawer.child.send({ ...waiting.job, id } satisfies Job);
}

function finish(drawer: Drawer, outcome: Outcome): void {
  const busy = drawer.busy;
  if (busy === undefined) return;
  clearTimeout(busy.timer);
  drawer.busy = undefined;
  idle(drawer);
  busy.settle(outcome);
  pump();
}

/** An idle drawer keeps nothing running: the caller's process may end without waiting for it. */
function idle(drawer: Drawer): void {
  drawer.child.unref();
  (drawer.child.channel as { unref?: () => void } | null | undefined)?.unref?.();
}
