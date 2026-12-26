import { type Kinds } from "./kinds.ts";
/** Every kind `helpFor` has instructions for, in the order of `HELP.md`. */
export declare const HELP_KINDS: readonly string[];
/**
 * The kinds whose every place is worked out by the engine: the writer says what is there, never where. With no notes,
 * such a drawing has nothing cut, hidden or overlapping that a second look would find.
 */
export declare const LAID_OUT_KINDS: readonly string[];
/**
 * The instructions for one kind (a type such as `flow` or `bar`, or `steps`): what every figure needs, that kind's
 * section of the help, and the list of kinds. For anything that is not a kind, only the list.
 */
export declare function helpFor(kind: unknown): string;
export declare function helpWith(kind: unknown, kinds: Kinds): string;
/**
 * The instructions for some kinds at once, for a host that knows which its subject draws: the opening, each kind's
 * section as `FIGURES_HELP` has it, in its order, and the list of every kind. Unknown kinds are passed over; with none
 * left, only the list.
 */
export declare function helpForKinds(kinds: readonly string[]): string;
