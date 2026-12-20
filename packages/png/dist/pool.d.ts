import type { Job } from "./rasterise.ts";
/**
 * The processes that draw, a few at most, started when first needed and left idle without holding the caller's
 * process open. Each draws one picture at a time. A picture not drawn in its time has its process stopped, which
 * stops resvg wherever it is; a process that ends by itself (it held too much memory, or ran past its time) is
 * replaced the same way, when one is next needed.
 */
export type Outcome = {
    png: Uint8Array;
    none: number[];
}
/** Finding the system's fonts took too long. */
 | "fonts late"
/** The drawing took too long. */
 | "late"
/** Every process was busy until the picture's time was up. */
 | "busy"
/** The process held more memory than it may. */
 | "too large" | "failed";
export type Request = Omit<Job, "id">;
/**
 * Draws a picture in a process of its own. It may wait for a process until `deadline`; once it has one, finding its
 * fonts has `fontTime` and drawing it `drawTime`, each counted apart.
 */
export declare function drawApart(job: Request, deadline: number): Promise<Outcome>;
