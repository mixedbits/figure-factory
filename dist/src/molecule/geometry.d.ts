import { type Vec3 } from "../solid/vec.ts";
import { type Molecule } from "./graph.ts";
import type { Interaction } from "./types.ts";
/**
 * A molecule in space, for its ball-and-stick view: every atom with a position in ångströms, its hydrogens added as
 * atoms of their own. Worked out from the graph alone, written for this engine:
 *
 * - each atom's steric number (its neighbours and lone pairs) gives the angles round it, as VSEPR has them: 180°,
 *   120° or 109.5°, closed up by lone pairs (water 104.5°, ammonia 107°), and the shapes of five and six;
 * - bond lengths come from a table by element pair and bond order, and the atoms' radii where the table has none;
 * - rings take the angles of their polygon when flat (aromatic) and puckers of their own when not;
 * - the atoms start from the flat layout and are moved until every bond, angle and flat group is right, single
 *   bonds between two tetrahedral atoms are staggered, and no two atoms sit on each other;
 * - separate molecules joined by an interaction are set so a hydrogen bond is straight and 1.9 Å long.
 *
 * Its work is bounded: a fixed number of rounds, fewer the more pairs of atoms there are.
 */
export interface Atom3 {
    element: string;
    charge: number;
    at: Vec3;
    /** The SMILES atom it is; for a hydrogen that was added, the atom it is on. */
    of: number;
    added: boolean;
}
export interface Bond3 {
    a: number;
    b: number;
    order: number;
    aromatic: boolean;
}
export interface Join3 {
    from: number;
    to: number;
    label: string;
}
export interface Model3 {
    /** The SMILES atoms first, by their numbers; then the hydrogens added. */
    atoms: Atom3[];
    bonds: Bond3[];
    neighbours: number[][];
    /** The interactions, between model atoms: a hydrogen bond goes from the hydrogen. */
    joins: Join3[];
    /** Pairs of atoms that still sit closer than they should. */
    crowded: number;
}
export declare function bondLength(first: string, second: string, order: number, aromatic: boolean): number;
/**
 * The molecule in space. Interactions between separate molecules set them against each other; a molecule written
 * apart from the rest is set beside it.
 */
export declare function buildModel(molecule: Molecule, interactions: readonly Interaction[]): Model3;
