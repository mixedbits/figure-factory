import type { Subpath } from "./types.ts";
export type PathResult = {
    ok: true;
    subpaths: Subpath[];
} | {
    ok: false;
    error: string;
};
export declare function parsePathData(text: string): PathResult;
