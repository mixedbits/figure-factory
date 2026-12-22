/**
 * The format of a spec, version 1, as tables: for every object a spec may hold, the keys it is told to write, and
 * for every closed list, its members. The reader checks keys and names against these tables and the JSON Schema
 * (`schema.ts`) is built from them, so the two cannot disagree about a key or a name.
 *
 * Within version 1 these tables only grow: a new key is optional, a new name joins a list, and nothing is removed
 * or changes its meaning (`SPEC.md`). Other spellings the reader accepts are kept apart from the format itself:
 * `aliases` are read without comment, and `renamed` are spellings from before the format was fixed, read with one
 * warning. Neither is in the schema; `normalise` writes them the way the format has them.
 */
/** The version of the format this build reads and writes. */
export declare const FORMAT_VERSION = 1;
/** Every version of the format this build reads. */
export declare const VERSIONS_READ: readonly number[];
export interface ObjectFormat {
    /** The keys of the format, in the order a message lists them. */
    keys: readonly string[];
    /** Another spelling of a key, and the key it is read as. */
    aliases: Readonly<Record<string, string>>;
    /** A spelling from before the format was fixed: read as the key it names, with a warning. */
    renamed: Readonly<Record<string, string>>;
    /**
     * Keys of another way to say what the format says with its own: a group that lists its nodes where each node
     * names its group, a chart's numbers under `data`. Read without comment, and written the format's way by
     * `normalise`.
     */
    otherForms: readonly string[];
    /**
     * Keys of style that the reader still reads, without comment, and that are not part of the format: no spec is
     * told to write them, the schema does not have them, and a later build may stop reading them.
     */
    style: readonly string[];
    /** For each key the reader may read: every spelling it is read under, the format's own first. */
    spellings: Readonly<Record<string, readonly string[]>>;
}
/** The keys of an object of an add-on's kind, and other spellings of them. */
export declare function objectFormat(keys: readonly string[], aliases?: Record<string, string>): ObjectFormat;
/** The keys of a figure of an add-on's kind: its own, after the ones every figure has. */
export declare function figureFormat(keys: readonly string[], aliases?: Record<string, string>): ObjectFormat;
/** Kinds that are add-ons of this project's: a spec of one that isn't there is told which package has it. */
export declare const KNOWN_ADD_ONS: Readonly<Record<string, string>>;
export declare const PART_SHAPES: readonly ["blob", "poly", "path", "ellipse", "rect", "capsule", "ring", "sector", "band", "tube", "tree", "link"];
export type PartShape = (typeof PART_SHAPES)[number];
export declare const PART_SHAPE_ALIASES: Readonly<Record<string, PartShape>>;
/** The keys that go with each shape of a part, besides the ones every part may have. */
export declare const PART_SHAPE_OPTIONS: Readonly<Record<PartShape, readonly string[]>>;
/** The format of a part of each shape: the keys every part may have and the ones that go with the shape. */
export declare const PART_FORMATS: Readonly<Record<PartShape, ObjectFormat>>;
/** What a link may not have: it is not clipped, fused or repeated. */
export declare const LINK_WITHOUT: readonly string[];
/** The shapes that cannot be repeated. */
export declare const NOT_REPEATED: readonly PartShape[];
export declare const SOLID_SHAPES: readonly ["box", "sphere", "hemisphere", "cylinder", "cone", "frustum", "prism", "pyramid", "wedge", "plane", "extrude", "revolve"];
export type SolidShape = (typeof SOLID_SHAPES)[number];
export declare const SOLID_SHAPE_ALIASES: Readonly<Record<string, SolidShape>>;
/** The keys only some solids have, besides the ones every solid may have. */
export declare const SOLID_SHAPE_OPTIONS: Readonly<Record<SolidShape, readonly string[]>>;
export declare const OBJECTS: {
    readonly graph: ObjectFormat;
    readonly node: ObjectFormat;
    readonly group: ObjectFormat;
    readonly edge: ObjectFormat;
    readonly sequence: ObjectFormat;
    readonly participant: ObjectFormat;
    readonly message: ObjectFormat;
    readonly chart: ObjectFormat;
    readonly series: ObjectFormat;
    readonly slice: ObjectFormat;
    readonly fn: ObjectFormat;
    readonly figure: ObjectFormat;
    readonly panel: ObjectFormat;
    readonly part: ObjectFormat;
    readonly flow: ObjectFormat;
    readonly repeat: ObjectFormat;
    readonly scene: ObjectFormat;
    readonly solid: ObjectFormat;
    readonly layer: ObjectFormat;
    readonly axes: ObjectFormat;
    readonly vector: ObjectFormat;
    readonly line: ObjectFormat;
    readonly point: ObjectFormat;
    readonly angle: ObjectFormat;
    readonly dim: ObjectFormat;
    readonly molecule: ObjectFormat;
    readonly atom: ObjectFormat;
    readonly interaction: ObjectFormat;
    readonly step: ObjectFormat;
    readonly motion: ObjectFormat;
    readonly driven: ObjectFormat;
    readonly phase: ObjectFormat;
};
export type ObjectName = keyof typeof OBJECTS;
/** The keys every solid may have, whatever its shape. */
export declare const SOLID_COMMON: readonly string[];
export declare const GRAPH_TYPES: readonly ["architecture", "state", "flow"];
export declare const CHART_TYPES: readonly ["bar", "line", "area", "scatter", "pie", "donut", "histogram", "plot"];
export declare const ALL_TYPES: readonly ["architecture", "state", "flow", "sequence", "bar", "line", "area", "scatter", "pie", "donut", "histogram", "plot", "illustration", "solid", "molecule"];
export declare const TYPE_ALIASES: Readonly<Record<string, string>>;
/** What an architecture node or a sequence's participant is; each has its own icon and tint. */
export declare const ROLE_KINDS: readonly ["user", "client", "mobile", "cdn", "loadbalancer", "gateway", "service", "api", "function", "worker", "queue", "cache", "database", "storage", "search", "auth", "external", "monitor", "mail", "scheduler", "model", "file"];
export type RoleKind = (typeof ROLE_KINDS)[number];
/**
 * Other words read as a role, in a node's `kind` or in its label: common words for the same thing, and the names of
 * some well-known products, which say what a node is. A convenience, like every other spelling.
 */
export declare const ROLE_KIND_ALIASES: Readonly<Record<string, RoleKind>>;
export declare const FLOW_KINDS: readonly ["start", "end", "decision", "io", "step"];
export declare const FLOW_KIND_ALIASES: Readonly<Record<string, string>>;
export declare const STATE_KINDS: readonly ["state", "initial", "final"];
export declare const STATE_KIND_ALIASES: Readonly<Record<string, string>>;
export declare const DIRECTIONS: readonly ["right", "down"];
export declare const DIRECTION_ALIASES: Readonly<Record<string, string>>;
export declare const ARROWS: readonly ["end", "both", "none"];
export declare const EDGE_KINDS: readonly ["sync", "async", "data"];
export declare const EDGE_KIND_ALIASES: Readonly<Record<string, string>>;
export declare const MESSAGE_KINDS: readonly ["sync", "reply", "async"];
export declare const MESSAGE_KIND_ALIASES: Readonly<Record<string, string>>;
/**
 * The colours a spec may name, one list wherever a colour is named: a node, a group, a flow, a vector, a series.
 * Each is also a material. What a name looks like is the theme's.
 */
export declare const COLORS: readonly ["red", "orange", "yellow", "green", "teal", "cyan", "blue", "indigo", "purple", "pink", "grey", "dark", "white"];
export type ColorName = (typeof COLORS)[number];
export declare const COLOR_ALIASES: Readonly<Record<string, string>>;
export declare const MATERIALS: readonly string[];
/** Other words for a material: what a spec is likely to write for something the list has under another name. */
export declare const MATERIAL_ALIASES: Readonly<Record<string, string>>;
export declare const SHADES: readonly string[];
export declare const TEXTURES: readonly string[];
export declare const LABEL_SIDES: readonly ["both", "left", "right"];
/** Where on a part a link's end may sit, written after a dot: `"block.left"`. */
export declare const LINK_SIDES: readonly ["left", "right", "top", "bottom"];
export declare const VIEWS_NAMED: readonly string[];
/** What is read as `"views": "three"`. */
export declare const THREE_VIEWS: readonly unknown[];
export declare const VIEW_ALIASES: Readonly<Record<string, string>>;
/** How a molecule is drawn: its skeletal formula, or a ball-and-stick model in 3D that can be turned. */
export declare const MOLECULE_VIEWS: readonly ["skeletal", "3d"];
export declare const MOLECULE_VIEW_ALIASES: Readonly<Record<string, string>>;
export declare const CUTS: readonly string[];
export declare const AXES: readonly ["x", "y", "z"];
/**
 * What of a solid a dimension measures. On a solid with flat faces `w`, `d` and `h` are its width, depth and
 * height, as in a box's `[w, d, h]`; on a round one `r` is its radius, `d` its diameter and `h` its height.
 */
export declare const MEASURES: readonly ["r", "d", "h", "w"];
export declare const MEASURE_ALIASES: Readonly<Record<string, string>>;
/** The measures that mean something on a solid with flat faces, and on a round one. */
export declare const FLAT_MEASURES: readonly string[];
export declare const ROUND_MEASURES: readonly string[];
/** The directions a vector may name instead of giving `[x, y, z]`. */
export declare const VECTOR_DIRECTIONS: readonly ["up", "down", "x", "y", "z", "-x", "-y", "-z", "normal", "-normal", "uphill", "downhill"];
export declare const VECTOR_DIRECTION_ALIASES: Readonly<Record<string, string>>;
/** The places on a solid a point may name after a dot, besides three signs: `"box.top"`. */
export declare const SOLID_PLACES: readonly ["top", "bottom"];
export declare const SOLID_PLACE_ALIASES: Readonly<Record<string, string>>;
/** An id: letters, digits, `_` and `-`. None of the marks a reference is written with (`.`, `>`, `*`) can be in one. */
export declare const ID_PATTERN = "^[A-Za-z0-9_-]{1,40}$";
export declare const ID_LENGTH = 40;
/** The least and the most a number may be. A number outside is not read, or, in a step, is brought back inside. */
export type Bounds = readonly [least: number, most: number];
export declare const BOUNDS: {
    readonly partTurn: readonly [-360, 360];
    readonly rectRadius: readonly [0, 50];
    readonly rodWidth: readonly [0.2, 60];
    readonly tubeWidth: readonly [0.2, 40];
    readonly sectorAngle: readonly [-720, 720];
    readonly treeAngle: readonly [-720, 720];
    readonly treeLength: readonly [1, 120];
    readonly treeSpread: readonly [0, 90];
    readonly treeWidth: readonly [0.2, 30];
    readonly seed: readonly [0, 1000000];
    readonly coils: readonly [2, 24];
    readonly columns: readonly [1, 4];
    readonly flowWidth: readonly [0.5, 8];
    readonly sides: readonly [3, 12];
    readonly bins: readonly [2, 40];
    readonly stepTurn: readonly [-1080, 1080];
    readonly stepGrow: readonly [0.05, 8];
    readonly viewRound: readonly [-3600, 3600];
    readonly viewUp: readonly [-90, 90];
    /** Motion over time: seconds of one cycle, a time within it (0 to 1), and what a formula's value is held to. */
    readonly period: readonly [0.5, 60];
    readonly cycleTime: readonly [0, 1];
    readonly driveTurn: readonly [-36000, 36000];
    readonly driveGrow: readonly [0.05, 8];
    /**
     * Physics: gravity (m/s², down), figure units to a metre, a body's mass (kg), each part of its starting velocity
     * (m/s), its bounce, friction and drag (kg/m), a spring's stiffness (N/m), damping (N·s/m) and natural length.
     */
    readonly gravity: readonly [-100, 100];
    readonly physicsScale: readonly [0.5, 1000];
    readonly mass: readonly [0.001, 1000];
    readonly velocity: readonly [-100, 100];
    readonly bounce: readonly [0, 1];
    readonly friction: readonly [0, 2];
    readonly drag: readonly [0, 100];
    readonly stiffness: readonly [0, 1000000];
    readonly damping: readonly [0, 10000];
    readonly springLength: readonly [0, 400];
};
