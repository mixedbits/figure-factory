import { type RoleKind } from "./format.ts";
import type { IconName } from "./icons.ts";
import { type Report } from "./report.ts";
import type { GraphSpec } from "./spec.ts";
import { type HueName, type Theme } from "./theme.ts";
/**
 * Architecture, state and flow diagrams: three looks over one layout. The spec says what each node is; this file
 * decides its shape, size, icon and colour from that, has the graph laid out, finds a clear place for each edge's
 * label, and paints the result.
 */
interface Role {
    icon: IconName;
    hue: HueName;
}
/**
 * How each role the format has is drawn: its icon and its hue. Roles that often sit side by side (a service and its
 * database, cache or queue) get hues that stay apart to a colour-blind eye, and no role is red: red beside blue
 * reads as a meaning (hot and cold, + and −) that a role does not have.
 */
export declare const ROLES: Readonly<Record<RoleKind, Role>>;
/** The role of an architecture node: the kind it names, else one a word of its label gives away, else a service. */
export declare function roleOf(kind: string, label: string): Role;
/** Room between a diagram and a caption under it. */
export declare const CAPTION_GAP = 16;
export interface Rendered {
    svg: string;
    width: number;
    height: number;
}
export declare function renderDiagram(spec: GraphSpec, theme: Theme, id: string, maxWidth: number, report: Report): Rendered;
export {};
