import { type Molecule } from "./graph.ts";
/**
 * Reading SMILES, the line notation a molecule is written in (`CCO` is ethanol, `c1ccccc1` benzene). Written for
 * this engine from the notation's published description. It reads the organic subset (B, C, N, O, P, S, F, Cl, Br,
 * I and their aromatic forms), atoms in brackets with an isotope, hydrogens and a charge, single, double, triple,
 * quadruple and aromatic bonds, branches, ring closures (`1` to `9`, `%10` to `%99`), separate pieces (`.`) and
 * reactions (`A.B>>C`). Chirality (`@`), atom classes (`:1`) and the directions of double bonds (`/`, `\`) are
 * read and not drawn.
 *
 * Bounded before it is read: at most `SMILES_LIMITS.chars` characters, `heavyAtoms` atoms other than hydrogen,
 * branches `depth` deep. It never throws: what it cannot read is said, with the place in the text where it stopped.
 */
export declare const SMILES_LIMITS: {
    readonly chars: 500;
    readonly heavyAtoms: 100;
    /** Every atom, hydrogens written as atoms ([H]) among them. */
    readonly atoms: 160;
    readonly depth: 16;
};
export type SmilesRead = {
    ok: true;
    molecule: Molecule;
} | {
    ok: false;
    error: string;
};
/** Reads a SMILES string into a molecule, or says where and why it could not. */
export declare function readSmiles(text: string): SmilesRead;
