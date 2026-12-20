export const CUT_NAMES = ["octant", "quarter", "half"];
/** The named places a scene can be seen from, each as degrees round the vertical and degrees above the ground. */
export const VIEWS = {
    iso: [28, 22],
    front: [0, 0],
    side: [90, 0],
    top: [0, 90],
    above: [28, 48],
    low: [28, 8],
};
export const VIEW_NAMES = Object.keys(VIEWS);
