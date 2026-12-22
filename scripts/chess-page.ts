/**
 * `mount` with an engine that knows chess, as a page with the add-on has it (`scripts/mount-test.ts`). The engine is
 * the built one, which is the copy the add-on's own imports find: with two copies nothing of the add-on's would move.
 */
import { createFigures } from "../dist/src/index.js";
import { chess } from "../packages/chess/dist/index.js";

export { mount } from "../dist/runtime/mount.js";
export const figures = createFigures({ kinds: [chess] });
