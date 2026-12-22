import { type Kinds } from "./kinds.ts";
/** Every kind `helpFor` has instructions for, in the order of `HELP.md`. */
export declare const HELP_KINDS: readonly string[];
/**
 * The instructions for one kind (a type such as `flow` or `bar`, or `steps`): what every figure needs, that kind's
 * section of the help, and the list of kinds. For anything that is not a kind, only the list.
 */
export declare function helpFor(kind: unknown): string;
export declare function helpWith(kind: unknown, kinds: Kinds): string;
