import { type Molecule } from "./graph.ts";
/**
 * A flat layout of a molecule, the way a textbook draws its skeletal formula: every bond one length (1 here), rings
 * as regular polygons with fused rings sharing an edge, chains in a zigzag at 120°, substituents pointing out of
 * their ring, and branches turned over where they would land on something else. Separate pieces are set in a row;
 * a reaction's reactants and products either side of an arrow.
 *
 * Written for this engine. Its work is bounded by the size of a molecule, which the SMILES reader holds to its
 * limits.
 */
export interface Point {
    x: number;
    y: number;
}
export interface Layout {
    /** Where each atom is, in bond lengths, y down. */
    at: Point[];
    /** The rings found, each its atoms in order. */
    rings: number[][];
    /** Where a "+" goes between two pieces of a reaction's side. */
    plus: Point[];
    /** A reaction's arrow, from its tail to its head. */
    arrow: {
        from: Point;
        to: Point;
    } | undefined;
}
/** Two atoms bonded to each other, to tell an interaction which pieces it joins. */
export interface Joined {
    from: number;
    to: number;
}
/** How far apart two atoms of different pieces joined by an interaction are drawn, in bond lengths. */
export declare const INTERACTION_LENGTH = 2;
/**
 * Lays out a molecule. `joined` are interactions between atoms (a hydrogen bond): two pieces joined by one are set
 * so the two atoms face each other across it.
 */
export declare function layOut(molecule: Molecule, joined?: readonly Joined[]): Layout;
