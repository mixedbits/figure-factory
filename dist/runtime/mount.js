/**
 * `mount(element, figure, options)`: shows a figure in a page, plays its steps and lets a 3D one be turned. The
 * figure is what `renderFigure` answered with, or a spec (as text or as a value), which is drawn here first. This is
 * `runtime/player.ts` with the engine at hand; a page that only ever has results can load the player alone.
 */
import { renderFigure } from "../src/index.js";
import { mount as play } from "./player.js";
function isResult(figure) {
    return typeof figure === "object" && figure !== null && typeof figure.svg === "string";
}
/**
 * Nothing is mounted, and nothing is answered, when the spec is refused. Text is always a spec, read as JSON:
 * SVG as text is never mounted, since text can come from anywhere and only the engine's own result is known to be
 * the engine's.
 */
export function mount(element, figure, options = {}) {
    if (isResult(figure))
        return play(element, figure, options);
    const result = (options.figures?.renderFigure ?? renderFigure)(figure, options);
    if (!result.ok)
        return undefined;
    return play(element, result, options);
}
