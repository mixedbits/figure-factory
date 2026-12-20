/**
 * A molecule as a graph: its atoms, its bonds, and what is worked out from them (which bonds are in rings, where the
 * double bonds of an aromatic ring go, how many hydrogens each atom carries). Made from a SMILES string by
 * `smiles.ts`; drawn flat by `layout.ts` and `render.ts`. Nothing here knows about drawing, so a 3D view can be built
 * on the same graph.
 */
export interface Atom {
    /** The element's symbol ("C", "Cl"), or "*" for any atom. */
    element: string;
    /** Written in lower case in the SMILES: part of an aromatic ring. */
    aromatic: boolean;
    charge: number;
    /** The mass number written before the symbol, or 0. */
    isotope: number;
    /** Hydrogens on the atom that are not atoms of their own: implicit, or counted in a bracket. */
    hydrogens: number;
    /** Written in brackets: its hydrogens and charge are as written, never worked out. */
    bracket: boolean;
    /** The connected piece of the molecule it belongs to, from 0. */
    part: number;
    /** In a reaction: 0 for the reactants, 1 for what is written over the arrow, 2 for the products. 0 otherwise. */
    side: number;
}
export interface Bond {
    a: number;
    b: number;
    /** 1, 2, 3 or 4. An aromatic bond is given 1 or 2, so the ring is drawn with alternating double bonds. */
    order: number;
    aromatic: boolean;
    /** In a ring. */
    ring: boolean;
}
export interface Molecule {
    atoms: Atom[];
    bonds: Bond[];
    /** For each atom, the indices of its bonds. */
    bondsOf: number[][];
    /** How many connected pieces it has. */
    parts: number;
    /** Whether it is a reaction (`A>>B`). */
    reaction: boolean;
    /** What is wrong with it as chemistry, for whoever wrote it: an atom with too many bonds, a ring with no Kekulé form. */
    problems: string[];
}
/** Every element's symbol, by atomic number from 1. */
export declare const ELEMENTS: readonly string[];
/** The valences an element has with a charge: a nitrogen with + makes four bonds, an oxygen with − one. */
export declare function valencesOf(element: string, charge: number): number[];
/**
 * Works out everything about a molecule that the SMILES leaves unsaid, given its atoms and bonds as written: the
 * pieces, the ring bonds, a Kekulé form for aromatic rings, and every implicit hydrogen.
 */
export declare function perceive(atoms: Atom[], bonds: Bond[], reaction: boolean): Molecule;
/** The atom at the other end of bond `k` from `atom`. */
export declare function across(molecule: Molecule, k: number, atom: number): number;
/** The atoms bonded to `atom`. */
export declare function neighboursOf(molecule: Molecule, atom: number): number[];
/**
 * The smallest set of smallest rings, near enough: for every ring bond, the shortest cycle through it, kept when it
 * is not made of rings already kept. Each ring is its atoms in order round it. As many rings as the molecule has
 * independent cycles, at most.
 */
export declare function ringsOf(molecule: Molecule): number[][];
