import type { Box, Pt } from "../svg.ts";
import type { Theme } from "../theme.ts";
import type { Plan } from "./plan.ts";
/**
 * Marking what a step can name. While a figure with steps is drawn, each thing a step may show, dim, run along or
 * move is wrapped in a group carrying a key the engine made (`data-k="e3"`), and what the timeline needs to know of
 * it is noted here: how long a line is, where a part's middle is, which label belongs to which part.
 *
 * The collector is a module-level variable set for the length of one synchronous draw. That keeps the renderers'
 * signatures as they were: a renderer asks `mark(key, svg)` and gets its markup back unchanged when nothing is being
 * collected, which is every figure without steps.
 *
 * A key is only ever letters, digits and `~`, made here or by a renderer from an index; no text of the spec's is in one.
 */
export type Reveal = "fade" | "rise" | "draw" | "grow";
export interface MarkInfo {
    key: string;
    reveal: Reveal;
    /** The key whose coming and going this one follows: a label follows its part, a bar its series. */
    parent?: string;
    /** A follower that is a piece of its parent appears with it, in turn; one that names it appears after it. */
    when?: "with" | "after";
    /** For a line: its length, and the dash offset at which its mask hides all of it. */
    length?: number;
    hiddenAt?: number;
    /** Where what runs along it starts and ends, as dash offsets. */
    pulse?: [number, number];
    /** The dash offset at which the trail left along it is not there at all; absent when running leaves no trail. */
    trail?: number;
    /** For a thing that grows from a baseline, the baseline; for a part that can move, its middle. In pixels. */
    origin?: Pt;
    /** The key whose pose this one takes: what is clipped inside a part moves with it. */
    carrier?: string;
    /**
     * The key of the one group around everything this key names, when it names several pieces drawn apart. It is
     * that group which fades and dims: dimmed one by one, each piece would show through the piece over it.
     */
    wrapper?: string;
    /**
     * A leader from a label to a spot on a part: it turns and stretches about `from` to keep its end on the part.
     * `lift` is how far the part's drawing sits below where its own coordinates say, which the leader's do not.
     */
    leader?: {
        from: Pt;
        to: Pt;
        lift: number;
    };
    /**
     * A rod kept on two places. Each end is where it is drawn and, when it is on a part, that part's key: the rod
     * goes where that part goes. This key is the rod's outer group, which carries it and turns it about its first
     * end; `inner` is the group inside that is stretched along the rod to reach the second.
     */
    link?: {
        from: LinkPoint;
        to: LinkPoint;
        inner: string;
    };
}
export interface LinkPoint {
    at: Pt;
    on?: string;
    /** When the part it is on is clipped inside another: that one's key, whose pose it takes as well. */
    within?: string;
}
export interface LineMark {
    /** The line as path data, from where it starts to where it ends. */
    d: string;
    length: number;
    /** How wide a stroke along `d` covers everything drawn for the line (its heads, a ribbon's body). */
    cover: number;
    /** A box holding everything drawn for the line. */
    box: Box;
    /** For a ribbon: its outline, which the pulse is kept inside. */
    within?: string;
    /**
     * Dashes along it are counted in hundredths of its length instead of pixels. A 3D figure is drawn again from every
     * new camera, where the same vector is a different length on the page: its timeline must not depend on that.
     */
    normal?: boolean;
}
export declare class Marks {
    readonly infos: Map<string, MarkInfo>;
    readonly order: string[];
    /** Pixels to one of the figure's units, for an illustration. */
    unit: number;
    /**
     * Set when a figure's steps are drawn as panels, one drawing for each step: called with each panel's markup once
     * it is whole, it answers with the markup as that step leaves it, and forgets what was noted for the next.
     */
    panelDone?: (index: number, markup: string) => string;
    private counter;
    readonly plan: Plan;
    readonly theme: Theme;
    readonly id: string;
    constructor(plan: Plan, theme: Theme, id: string);
    note(key: string, info: Omit<MarkInfo, "key">): void;
    /** Forgets everything noted, for the same things to be drawn again somewhere else. */
    forget(): void;
    nextId(): string;
}
/** Starts collecting for one draw; `endMarks` must follow it, whatever the draw does. */
export declare function beginMarks(marks: Marks | undefined): void;
export declare function endMarks(): void;
export declare function marking(): Marks | undefined;
export interface MarkOptions {
    reveal?: Reveal;
    parent?: string;
    when?: "with" | "after";
    origin?: Pt;
    carrier?: string;
    wrapper?: string;
    leader?: {
        from: Pt;
        to: Pt;
        lift: number;
    };
    link?: {
        from: LinkPoint;
        to: LinkPoint;
        inner: string;
    };
}
/** `svg` as the thing `key` names. The same key may be given to several pieces drawn apart. */
export declare function mark(key: string, svg: string, options?: MarkOptions): string;
/** Notes a key that has no markup of its own: a series whose bars are its pieces. */
export declare function markKey(key: string): void;
/**
 * A line as the thing `key` names. When a step draws it in, it is given a mask whose stroke the runtime runs along
 * it; when something runs along it, a short bright dash lies on it, unseen until then. Both are plain markup at rest:
 * a still with them looks like one without.
 */
export declare function markLine(key: string, svg: string, line: LineMark, options?: MarkOptions): string;
/** The outline that marks a node as where things are now, unseen until something arrives. Follows nothing. */
export declare function markRing(key: string, d: string): string;
