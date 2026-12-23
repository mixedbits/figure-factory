import { MATERIAL_NAMES, SHADE_NAMES, TEXTURE_NAMES } from "./figure/materials.js";
import { table } from "./read.js";
import { CUT_NAMES, VIEW_NAMES } from "./solid/types.js";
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
export const FORMAT_VERSION = 1;
/** Every version of the format this build reads. */
export const VERSIONS_READ = [1];
function spellingsOf(keys, renamed, aliases) {
    const spellings = {};
    for (const key of keys)
        spellings[key] = [key];
    // A spelling from before the format was fixed is read before any other word for the key.
    for (const others of [renamed, aliases]) {
        for (const [other, key] of Object.entries(others)) {
            if (spellings[key] === undefined)
                throw new Error(`"${other}" is another spelling of "${key}", which is not a key`);
            spellings[key].push(other);
        }
    }
    return table(spellings);
}
function object(keys, aliases = {}, renamed = {}, otherForms = [], style = []) {
    return { keys, aliases: table(aliases), renamed: table(renamed), otherForms, style, spellings: spellingsOf([...keys, ...style], renamed, aliases) };
}
/** What every kind of figure may carry, whatever its type. */
const EVERY_FIGURE = ["version", "type", "title", "subtitle", "caption"];
/** The keys of an object of an add-on's kind, and other spellings of them. */
export function objectFormat(keys, aliases = {}) {
    return object(keys, aliases);
}
/** The keys of a figure of an add-on's kind: its own, after the ones every figure has. */
export function figureFormat(keys, aliases = {}) {
    return object([...EVERY_FIGURE, ...keys], aliases);
}
/** Kinds that are add-ons of this project's: a spec of one that isn't there is told which package has it. */
export const KNOWN_ADD_ONS = table({ chess: "figurefactory-chess", poker: "figurefactory-poker", go: "figurefactory-go", blackjack: "figurefactory-blackjack" });
/** What every kind of figure may carry to be played in steps. */
const MOTION = ["steps", "animate"];
// ---------------------------------------------------------------------------------------------------------------
// The shapes of an illustration's part and of a solid: each is a key of its own, with the keys that go with it.
export const PART_SHAPES = ["blob", "poly", "path", "ellipse", "rect", "capsule", "ring", "sector", "band", "tube", "tree", "link"];
export const PART_SHAPE_ALIASES = table({ circle: "ellipse", polygon: "poly" });
/** The keys that go with each shape of a part, besides the ones every part may have. */
export const PART_SHAPE_OPTIONS = {
    blob: [],
    poly: [],
    path: [],
    ellipse: ["turn"],
    rect: ["r"],
    capsule: ["width"],
    ring: [],
    sector: ["inner"],
    band: [],
    tube: ["width"],
    tree: ["angle", "length", "depth", "spread", "width", "seed"],
    link: ["width", "coils"],
};
/** The keys every part may have, whatever its shape. */
const EVERY_PART = ["id", "material", "label", "note", "in", "fuse", "cut", "repeat", "anchor"];
/** How a part is shaded and what lies on it: the material says both, and no spec is told to override it. */
const PART_STYLE = ["shade", "texture"];
/** Spellings from before the format was fixed, of keys that go with one shape. */
const PART_SHAPE_RENAMED = { ellipse: { rot: "turn" } };
function partFormat(shape) {
    return object([...EVERY_PART, ...PART_SHAPE_OPTIONS[shape]], {}, PART_SHAPE_RENAMED[shape] ?? {}, [], PART_STYLE);
}
/** The format of a part of each shape: the keys every part may have and the ones that go with the shape. */
export const PART_FORMATS = {
    blob: partFormat("blob"),
    poly: partFormat("poly"),
    path: partFormat("path"),
    ellipse: partFormat("ellipse"),
    rect: partFormat("rect"),
    capsule: partFormat("capsule"),
    ring: partFormat("ring"),
    sector: partFormat("sector"),
    band: partFormat("band"),
    tube: partFormat("tube"),
    tree: partFormat("tree"),
    link: partFormat("link"),
};
/** What a link may not have: it is not clipped, fused or repeated. */
export const LINK_WITHOUT = ["in", "fuse", "repeat"];
/** The shapes that cannot be repeated. */
export const NOT_REPEATED = ["tree", "tube", "link"];
export const SOLID_SHAPES = ["box", "sphere", "hemisphere", "cylinder", "cone", "frustum", "prism", "pyramid", "wedge", "plane", "extrude", "revolve"];
export const SOLID_SHAPE_ALIASES = table({ cuboid: "box", cube: "box", ball: "sphere", dome: "hemisphere", ramp: "wedge", quad: "plane", lathe: "revolve" });
/** The keys only some solids have, besides the ones every solid may have. */
export const SOLID_SHAPE_OPTIONS = {
    box: [],
    sphere: ["cut", "layers"],
    hemisphere: [],
    cylinder: ["from", "to"],
    cone: ["from", "to"],
    frustum: [],
    prism: [],
    pyramid: [],
    wedge: [],
    plane: [],
    extrude: ["height"],
    revolve: [],
};
/** The keys every solid may have. */
const EVERY_SOLID = ["id", "material", "at", "on", "beside", "in", "axis", "turn", "label", "note", "ghost"];
// ---------------------------------------------------------------------------------------------------------------
// Objects
export const OBJECTS = {
    graph: object([...EVERY_FIGURE, "nodes", "edges", "groups", "direction", ...MOTION], { states: "nodes", transitions: "edges", links: "edges" }),
    node: object(["id", "label", "note", "kind", "group", "color"], { name: "label", description: "note", subtitle: "note", type: "kind", colour: "color" }, { detail: "note", tone: "color" }),
    group: object(["id", "label", "parent", "color"], { name: "label", colour: "color" }, { tone: "color" }, ["nodes"]),
    edge: object(["id", "from", "to", "label", "kind", "arrows"], { source: "from", target: "to", text: "label", on: "label", type: "kind" }, { style: "kind" }),
    sequence: object([...EVERY_FIGURE, "participants", "messages", ...MOTION], { actors: "participants" }),
    participant: object(["id", "label", "kind"], { name: "label", type: "kind" }),
    message: object(["id", "from", "to", "label", "kind", "note", "over"], { source: "from", target: "to", text: "label", type: "kind", style: "kind" }),
    chart: object([...EVERY_FIGURE, "source", "xLabel", "yLabel", "unit", "x", "series", "stacked", "trend", "slices", "values", "bins", "functions", "domain", "range", ...MOTION], { categories: "x", xlabel: "xLabel", x_label: "xLabel", ylabel: "yLabel", y_label: "yLabel" }, {}, ["chart", "data"]),
    series: object(["label", "values", "points", "color"], { colour: "color" }, { name: "label" }, ["data"]),
    slice: object(["label", "value"], { name: "label" }),
    fn: object(["label", "expr"], { name: "label" }),
    figure: object([...EVERY_FIGURE, "labels", "columns", "parts", "flows", "panels", ...MOTION, "motion"]),
    panel: object(["title", "note", "parts", "flows"]),
    part: object(EVERY_PART, {}, {}, [], PART_STYLE),
    flow: object(["id", "path", "color", "label", "note"], { colour: "color", points: "path" }, {}, [], ["width"]),
    repeat: object(["along", "in", "count", "follow", "seed"], {}, { inside: "in", turn: "follow" }),
    scene: object([...EVERY_FIGURE, "solids", "axes", "vectors", "lines", "points", "angles", "dims", "view", "views", "net", "hidden", ...MOTION]),
    solid: object([...EVERY_SOLID, "from", "to", "cut", "layers", "height"]),
    layer: object(["r", "material", "label", "note"]),
    axes: object(["length", "labels", "at"]),
    vector: object(["id", "from", "to", "dir", "length", "label", "color"], { colour: "color" }),
    line: object(["id", "from", "to", "label", "dashed"]),
    point: object(["id", "at", "label"]),
    angle: object(["id", "at", "from", "to", "label"]),
    dim: object(["id", "of", "measure", "from", "to", "label"]),
    molecule: object([...EVERY_FIGURE, "smiles", "view", "atoms", "interactions", "conditions"]),
    atom: object(["at", "label", "color"], { colour: "color" }),
    interaction: object(["from", "to", "label"]),
    step: object(["caption", "show", "hide", "focus", "run", "move", "turn", "grow", "set", "view"], { text: "caption", title: "caption", highlight: "focus" }),
    motion: object(["period", "loop", "still", "gravity", "scale", "parts", "phases"], { duration: "period", repeat: "loop", stages: "phases", g: "gravity", unitsPerMetre: "scale", unitsPerMeter: "scale" }),
    driven: object(["move", "turn", "grow", "about", "slide", "swing", "show", "set", "mass", "velocity", "bounce", "friction", "drag", "fixed", "stiffness", "damping", "length"], { rotate: "turn", scale: "grow", pivot: "about", visible: "show", along: "slide", rock: "swing", speed: "velocity", restitution: "bounce", static: "fixed", k: "stiffness", restLength: "length" }),
    phase: object(["from", "to", "caption"], { start: "from", end: "to", text: "caption", title: "caption", label: "caption" }),
};
/** The keys every solid may have, whatever its shape. */
export const SOLID_COMMON = EVERY_SOLID;
// ---------------------------------------------------------------------------------------------------------------
// Closed lists: every name a spec may choose from, and the other words read as one of them.
export const GRAPH_TYPES = ["architecture", "state", "flow"];
export const CHART_TYPES = ["bar", "line", "area", "scatter", "pie", "donut", "histogram", "plot"];
export const ALL_TYPES = [...GRAPH_TYPES, "sequence", ...CHART_TYPES, "illustration", "solid", "molecule"];
export const TYPE_ALIASES = table({
    system: "architecture",
    systemdesign: "architecture",
    statemachine: "state",
    flowchart: "flow",
    process: "flow",
    function: "plot",
    functions: "plot",
    doughnut: "donut",
    column: "bar",
    // Every spec is a figure, and the fenced block a reply holds one in is `figure`: the type has a name of its own.
    figure: "illustration",
    drawing: "illustration",
    picture: "illustration",
    "3d": "solid",
    solids: "solid",
    scene3d: "solid",
    smiles: "molecule",
    skeletal: "molecule",
    compound: "molecule",
});
/** What an architecture node or a sequence's participant is; each has its own icon and tint. */
export const ROLE_KINDS = [
    "user", "client", "mobile", "cdn", "loadbalancer", "gateway", "service", "api", "function", "worker", "queue", "cache",
    "database", "storage", "search", "auth", "external", "monitor", "mail", "scheduler", "model", "file",
];
/**
 * Other words read as a role, in a node's `kind` or in its label: common words for the same thing, and the names of
 * some well-known products, which say what a node is. A convenience, like every other spelling.
 */
export const ROLE_KIND_ALIASES = table({
    server: "service",
    microservice: "service",
    backend: "service",
    app: "service",
    db: "database",
    sql: "database",
    postgres: "database",
    postgresql: "database",
    mysql: "database",
    mongodb: "database",
    datastore: "database",
    replica: "database",
    redis: "cache",
    memcached: "cache",
    kafka: "queue",
    topic: "queue",
    stream: "queue",
    bus: "queue",
    broker: "queue",
    pubsub: "queue",
    sqs: "queue",
    rabbitmq: "queue",
    browser: "client",
    web: "client",
    frontend: "client",
    webapp: "client",
    spa: "client",
    person: "user",
    actor: "user",
    customer: "user",
    phone: "mobile",
    ios: "mobile",
    android: "mobile",
    thirdparty: "external",
    saas: "external",
    internet: "external",
    stripe: "external",
    apigateway: "gateway",
    proxy: "gateway",
    router: "gateway",
    ingress: "gateway",
    lb: "loadbalancer",
    balancer: "loadbalancer",
    bucket: "storage",
    s3: "storage",
    blob: "storage",
    objectstorage: "storage",
    objectstore: "storage",
    disk: "storage",
    lambda: "function",
    serverless: "function",
    edge: "cdn",
    job: "worker",
    consumer: "worker",
    processor: "worker",
    identity: "auth",
    idp: "auth",
    login: "auth",
    oauth: "auth",
    index: "search",
    elasticsearch: "search",
    metrics: "monitor",
    logs: "monitor",
    monitoring: "monitor",
    observability: "monitor",
    email: "mail",
    smtp: "mail",
    notification: "mail",
    notifications: "mail",
    document: "file",
    cron: "scheduler",
    timer: "scheduler",
    ml: "model",
    ai: "model",
    llm: "model",
});
export const FLOW_KINDS = ["start", "end", "decision", "io", "step"];
export const FLOW_KIND_ALIASES = table({
    terminal: "end",
    stop: "end",
    condition: "decision",
    if: "decision",
    input: "io",
    output: "io",
    data: "io",
    process: "step",
    action: "step",
});
export const STATE_KINDS = ["state", "initial", "final"];
export const STATE_KIND_ALIASES = table({ start: "initial", end: "final" });
export const DIRECTIONS = ["right", "down"];
export const DIRECTION_ALIASES = table({ lr: "right", horizontal: "right", leftright: "right", tb: "down", td: "down", vertical: "down", topbottom: "down" });
export const ARROWS = ["end", "both", "none"];
export const EDGE_KINDS = ["sync", "async", "data"];
export const EDGE_KIND_ALIASES = table({ dashed: "async", event: "async", asynchronous: "async", dotted: "data" });
export const MESSAGE_KINDS = ["sync", "reply", "async"];
export const MESSAGE_KIND_ALIASES = table({ return: "reply", response: "reply", dashed: "reply", event: "async" });
/**
 * The colours a spec may name, one list wherever a colour is named: a node, a group, a flow, a vector, a series.
 * Each is also a material. What a name looks like is the theme's.
 */
export const COLORS = ["red", "orange", "yellow", "green", "teal", "cyan", "blue", "indigo", "purple", "pink", "grey", "dark", "white"];
export const COLOR_ALIASES = table({ rose: "pink", amber: "yellow", gold: "yellow", violet: "purple", slate: "grey", gray: "grey", black: "dark" });
export const MATERIALS = MATERIAL_NAMES;
/** Other words for a material: what a spec is likely to write for something the list has under another name. */
export const MATERIAL_ALIASES = table({
    stone: "rock",
    granite: "bedrock",
    concrete: "bedrock",
    dirt: "soil",
    earth: "soil",
    mud: "clay",
    snow: "ice",
    smoke: "ash",
    iron: "steel",
    copper: "metal",
    plant: "leaf",
    grass: "leaf",
    bark: "wood",
    skin: "tissue",
    flesh: "tissue",
    blood: "red",
    liquid: "fluid",
    oil: "fluid",
    gas: "vapour",
    steam: "vapour",
    vapor: "vapour",
    gray: "grey",
    black: "dark",
    violet: "purple",
    gold: "yellow",
    amber: "yellow",
    rose: "pink",
    slate: "grey",
});
export const SHADES = SHADE_NAMES;
export const TEXTURES = TEXTURE_NAMES;
export const LABEL_SIDES = ["both", "left", "right"];
/** Where on a part a link's end may sit, written after a dot: `"block.left"`. */
export const LINK_SIDES = ["left", "right", "top", "bottom"];
export const VIEWS_NAMED = VIEW_NAMES;
/** What is read as `"views": "three"`. */
export const THREE_VIEWS = ["three", 3, "3", true, "all"];
export const VIEW_ALIASES = table({ isometric: "iso", "3d": "iso", default: "iso", plan: "top", elevation: "front" });
/** How a molecule is drawn: its skeletal formula, or a ball-and-stick model in 3D that can be turned. */
export const MOLECULE_VIEWS = ["skeletal", "3d"];
export const MOLECULE_VIEW_ALIASES = table({
    flat: "skeletal",
    "2d": "skeletal",
    structural: "skeletal",
    ballandstick: "3d",
    ballstick: "3d",
    balls: "3d",
    model: "3d",
    threed: "3d",
});
export const CUTS = CUT_NAMES;
export const AXES = ["x", "y", "z"];
/**
 * What of a solid a dimension measures. On a solid with flat faces `w`, `d` and `h` are its width, depth and
 * height, as in a box's `[w, d, h]`; on a round one `r` is its radius, `d` its diameter and `h` its height.
 */
export const MEASURES = ["r", "d", "h", "w"];
export const MEASURE_ALIASES = table({ radius: "r", diameter: "d", depth: "d", l: "d", length: "d", height: "h", width: "w" });
/** The measures that mean something on a solid with flat faces, and on a round one. */
export const FLAT_MEASURES = ["w", "d", "h"];
export const ROUND_MEASURES = ["r", "d", "h"];
/** The directions a vector may name instead of giving `[x, y, z]`. */
export const VECTOR_DIRECTIONS = ["up", "down", "x", "y", "z", "-x", "-y", "-z", "normal", "-normal", "uphill", "downhill"];
export const VECTOR_DIRECTION_ALIASES = table({ "-up": "down", "-down": "up", "-uphill": "downhill", "-downhill": "uphill" });
/** The places on a solid a point may name after a dot, besides three signs: `"box.top"`. */
export const SOLID_PLACES = ["top", "bottom"];
export const SOLID_PLACE_ALIASES = table({ apex: "top", base: "bottom", centre: "000", center: "000" });
// ---------------------------------------------------------------------------------------------------------------
// Ids and bounds: defined once, for the reader and for the schema.
/** An id: letters, digits, `_` and `-`. None of the marks a reference is written with (`.`, `>`, `*`) can be in one. */
export const ID_PATTERN = "^[A-Za-z0-9_-]{1,40}$";
export const ID_LENGTH = 40;
export const BOUNDS = {
    partTurn: [-360, 360],
    rectRadius: [0, 50],
    rodWidth: [0.2, 60],
    tubeWidth: [0.2, 40],
    sectorAngle: [-720, 720],
    treeAngle: [-720, 720],
    treeLength: [1, 120],
    treeSpread: [0, 90],
    treeWidth: [0.2, 30],
    seed: [0, 1_000_000],
    coils: [2, 24],
    columns: [1, 4],
    flowWidth: [0.5, 8],
    sides: [3, 12],
    bins: [2, 40],
    stepTurn: [-1080, 1080],
    stepGrow: [0.05, 8],
    viewRound: [-3600, 3600],
    viewUp: [-90, 90],
    /** Motion over time: seconds of one cycle, a time within it (0 to 1), and what a formula's value is held to. */
    period: [0.5, 60],
    cycleTime: [0, 1],
    driveTurn: [-36_000, 36_000],
    driveGrow: [0.05, 8],
    /**
     * Physics: gravity (m/s², down), figure units to a metre, a body's mass (kg), each part of its starting velocity
     * (m/s), its bounce, friction and drag (kg/m), a spring's stiffness (N/m), damping (N·s/m) and natural length.
     */
    gravity: [-100, 100],
    physicsScale: [0.5, 1000],
    mass: [0.001, 1000],
    velocity: [-100, 100],
    bounce: [0, 1],
    friction: [0, 2],
    drag: [0, 100],
    stiffness: [0, 1_000_000],
    damping: [0, 10_000],
    springLength: [0, 400],
};
