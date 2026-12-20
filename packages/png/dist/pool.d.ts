import type { Job } from "./rasterise.ts";
/**
 * The processes that draw, a few at most, started when first needed and left idle without holding the caller's
 * process open. Each draws one picture at a time; a picture not drawn by its deadline has its process stopped, which
 * stops resvg wherever it is, and a fresh one takes its place when next needed.
 */
export type Outcome = {
    png: Uint8Array;
} | "late" | "failed";
/** Draws `job` in a process of its own; `late` when it is not done by `deadline` (a time from `Date.now()`). */
export declare function drawApart(job: Omit<Job, "id">, deadline: number): Promise<Outcome>;
