/**
 * Every bound on what a spec may ask for, for every kind of figure. A whole list over its limit refuses the spec,
 * naming the limit; a single entry over its own limit is left out with a warning. Work is bounded by these alone.
 */
export declare const LIMITS: {
    /** Characters of JSON text read at all. */
    readonly input: 200000;
    readonly title: 120;
    readonly label: 80;
    readonly note: 140;
    readonly caption: 320;
    readonly nodes: 60;
    readonly edges: 120;
    readonly groups: 16;
    readonly groupDepth: 4;
    readonly participants: 12;
    readonly messages: 60;
    readonly series: 6;
    readonly points: 400;
    readonly categories: 40;
    readonly slices: 12;
    readonly histogramValues: 5000;
    readonly functions: 4;
    readonly expression: 120;
    readonly parts: 80;
    readonly flows: 16;
    readonly panels: 6;
    /** Points in one outline of an illustration's part. */
    readonly outlinePoints: 64;
    readonly pathChars: 1500;
    readonly pathSegments: 120;
    readonly repeatCount: 60;
    readonly repeatTotal: 300;
    readonly treeDepth: 5;
    readonly clipDepth: 4;
    readonly coordMin: -50;
    readonly coordMax: 150;
    /** Motion: steps of one figure, things one step may name under one verb, points of one move's path. */
    readonly steps: 20;
    readonly stepRefs: 40;
    readonly movePoints: 8;
    /** Motion over time: parts one figure drives, its phases, and the ranges or changes of material of one part. */
    readonly driven: 24;
    readonly phases: 8;
    readonly cycleEntries: 8;
    /** Physics: bodies that move or stand fixed, and the rods and springs joining them. */
    readonly bodies: 24;
    readonly ties: 24;
    /** A 3D scene: its solids, the shells of one ball, each kind of mark, the points of an outline or a profile. */
    readonly solids: 40;
    readonly shells: 8;
    readonly marks: 24;
    readonly profilePoints: 32;
    /** The largest size or coordinate of a solid, and the smallest size. */
    readonly solidMax: 10000;
    readonly solidMin: 0.001;
    /** A molecule: the characters of its SMILES, its atoms other than hydrogen, every atom, how deep its branches nest. */
    readonly smiles: 500;
    readonly heavyAtoms: 100;
    readonly atoms: 160;
    readonly branchDepth: 16;
    /** How many of each kind of message one figure can produce. */
    readonly errors: 20;
    readonly warnings: 40;
    readonly notes: 30;
};
