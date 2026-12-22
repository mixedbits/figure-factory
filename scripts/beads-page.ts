/** `mount` with an engine that knows the tests' own kind, as a page with an add-on has it (`scripts/mount-test.ts`). */
import { createFigures } from "../src/index.ts";
import { beads } from "./beads-kind.ts";

export { mount } from "../runtime/mount.ts";
export const figures = createFigures({ kinds: [beads] });
