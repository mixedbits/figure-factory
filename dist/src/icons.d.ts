/**
 * The icon set: one small original drawing per kind of node, each a path on a 24-unit grid, drawn as a 1.5-unit
 * stroke with round ends and joins and no fill. A dot is a line of no length, which a round cap makes a point.
 */
export type IconName = "server" | "code" | "database" | "layers" | "queue" | "window" | "user" | "phone" | "globe" | "gate" | "split" | "bucket" | "bolt" | "cloud" | "chip" | "lock" | "search" | "chart" | "mail" | "file" | "clock" | "spark";
export declare const ICONS: Record<IconName, string>;
