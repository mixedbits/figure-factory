import { type ChildProcess, fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import type { Answer, Job } from "./rasterise.ts";

/**
 * The processes that draw, a few at most, started when first needed and left idle without holding the caller's
 * process open. Each draws one picture at a time. A picture not drawn in its time has its process stopped, which
 * stops resvg wherever it is; a process that ends by itself (it held too much memory, or ran past its time) is
 * replaced the same way, when one is next needed.
 */

export type Outcome =
  | { png: Uint8Array; none: number[] }
  /** Finding the system's fonts took too long. */
  | "fonts late"
  /** The drawing took too long. */
  | "late"
  /** Every process was busy until the picture's time was up. */
  | "busy"
  /** The process held more memory than it may. */
  | "too large"
  | "failed";

export type Request = Omit<Job, "id">;

interface Waiting {
  job: Request;
  /** When the picture's time is up if it is still waiting for a process, from `Date.now()`. */
  deadline: number;
  settle: (outcome: Outcome) => void;
}

interface Drawer {
  child: ChildProcess;
  /** Whether it has loaded resvg: until then a picture's time has not started. */
  ready: boolean;
  busy: { id: number; job: Request; settle: (outcome: Outcome) => void; timer: NodeJS.Timeout | undefined; phase: "fonts" | "draw" } | undefined;
}

const MOST_DRAWERS = Math.max(1, Math.min(4, availableParallelism() - 1));
/** The JavaScript heap of a drawing process; resvg's own memory is watched by the process itself. */
const HEAP_MB = 256;
/** How long a process may take to start and load resvg before it is taken for broken. */
const STARTING = 20_000;
// Built, this file is `pool.js` beside `rasterise.js`; in the sources, `pool.ts` beside `rasterise.ts`.
const ENTRY = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "./rasterise.ts" : "./rasterise.js", import.meta.url));

const drawers: Drawer[] = [];
const queue: Waiting[] = [];
let next = 1;

/**
 * Draws a picture in a process of its own. It may wait for a process until `deadline`; once it has one, finding its
 * fonts has `fontTime` and drawing it `drawTime`, each counted apart.
 */
export function drawApart(job: Request, deadline: number): Promise<Outcome> {
  return new Promise((settle) => {
    const waiting: Waiting = { job, deadline, settle };
    queue.push(waiting);
    // If every process is still busy when its time is up, it is answered then, not when one comes free.
    const timer = setTimeout(() => {
      const at = queue.indexOf(waiting);
      if (at < 0) return;
      queue.splice(at, 1);
      settle("busy");
    }, Math.max(0, deadline - Date.now()));
    timer.unref();
    waiting.settle = (outcome) => {
      clearTimeout(timer);
      settle(outcome);
    };
    pump();
  });
}

function pump(): void {
  while (queue.length > 0) {
    const waiting = queue[0]!;
    if (Date.now() >= waiting.deadline) {
      queue.shift();
      waiting.settle("busy");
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
  const child = fork(ENTRY, [], { execArgv: [`--max-old-space-size=${HEAP_MB}`], serialization: "advanced", stdio: ["ignore", "ignore", "ignore", "ipc"] });
  const drawer: Drawer = { child, ready: false, busy: undefined };
  // A process that never gets ready is ended, and its picture fails.
  const starting = setTimeout(() => {
    if (!drawer.ready) child.kill("SIGKILL");
  }, STARTING);
  starting.unref();
  child.on("message", (answer: Answer) => {
    if ("ready" in answer) {
      clearTimeout(starting);
      drawer.ready = true;
      if (drawer.busy !== undefined) startTimer(drawer);
      return;
    }
    const busy = drawer.busy;
    if (busy === undefined || answer.id !== busy.id) return;
    if ("ended" in answer) {
      // The process ends itself: whatever it was doing is over.
      const late = busy.phase === "fonts" ? "fonts late" : "late";
      stop(drawer, answer.ended === "memory" ? "too large" : late);
      return;
    }
    if ("fonts" in answer) {
      // The fonts are found: the drawing's own time starts now.
      clearTimeout(busy.timer);
      busy.phase = "draw";
      busy.timer = setTimeout(() => stop(drawer, "late"), busy.job.drawTime);
      return;
    }
    finish(drawer, "png" in answer ? { png: new Uint8Array(answer.png), none: answer.none } : "failed");
  });
  child.on("exit", () => {
    forget(drawer);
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
  const { job } = waiting;
  const phase = job.missing.length > 0 ? "fonts" : "draw";
  drawer.busy = { id, job, settle: waiting.settle, timer: undefined, phase };
  // A process just started has its picture's time start once it is ready.
  if (drawer.ready) startTimer(drawer);
  drawer.child.ref();
  (drawer.child.channel as { ref?: () => void } | null | undefined)?.ref?.();
  drawer.child.send({ ...job, id } satisfies Job);
}

/** Starts the time of a drawer's picture: for finding its fonts first, if it needs any, else for drawing it. */
function startTimer(drawer: Drawer): void {
  const busy = drawer.busy!;
  const fonts = busy.phase === "fonts";
  busy.timer = setTimeout(() => stop(drawer, fonts ? "fonts late" : "late"), fonts ? busy.job.fontTime : busy.job.drawTime);
}

/** Stops a drawer in the middle of its picture: resvg can't be interrupted from inside, so the process is ended. */
function stop(drawer: Drawer, outcome: Outcome): void {
  const busy = drawer.busy;
  drawer.busy = undefined;
  forget(drawer);
  drawer.child.kill("SIGKILL");
  if (busy !== undefined) {
    clearTimeout(busy.timer);
    busy.settle(outcome);
  }
  pump();
}

function forget(drawer: Drawer): void {
  const at = drawers.indexOf(drawer);
  if (at >= 0) drawers.splice(at, 1);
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
