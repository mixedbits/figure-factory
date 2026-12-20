import { type Bag } from "../read.ts";
import { type Report } from "../report.ts";
import type { MoleculeSpec } from "./types.ts";
/** How the molecule is drawn: skeletal unless the spec asks for 3D, and a reaction always skeletal. */
/** The most atoms a 3D view draws, hydrogens included: more is unreadable as balls and slow to work out. */
export declare const MOST_3D_ATOMS = 120;
export declare function readMolecule(bag: Bag, out: Report): MoleculeSpec | undefined;
