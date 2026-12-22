import { type Kinds } from "./kinds.ts";
import { type Formatted } from "./normalise.ts";
/**
 * Compile host-owned figures once. A use call can only name a figure in this
 * instance. No global registry, user-selected paths, executable code or I/O.
 */
export declare function compileLibrary(definitions: Record<string, unknown>, kinds?: Kinds): {
    resolve: (input: unknown) => {
        ok: false;
        errors: string[];
        warnings: string[];
    } | {
        ok: true;
        value: unknown;
    };
    format: (input: unknown, format?: "figurescript" | "json" | "full") => Formatted;
};
