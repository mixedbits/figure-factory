import type { Bag } from "./read.ts";
export interface Tile {
    columns: number;
    rows: number;
    dx: number;
    dy: number;
    shape: string;
}
export declare function expandTile(args: string[], item: Bag, available: number): Bag[];
/** Greedily join complete identical rows. Only emit a tile if every expanded item matches. */
export declare function tileAt(items: Bag[], start: number): Tile | undefined;
