import type { MotionDraft } from "../motion/steps.ts";
import type { HueName } from "../theme.ts";
import type { Model3 } from "./geometry.ts";
import type { Molecule } from "./graph.ts";
export type MoleculeView = "skeletal" | "3d";
/** A molecule's skeletal formula, read from a spec: everything checked, every atom number within the molecule. */
export interface MoleculeSpec {
    type: "molecule";
    title: string;
    subtitle: string;
    caption: string;
    /** The SMILES as it was read. */
    smiles: string;
    molecule: Molecule;
    /** Drawn as a skeletal formula, or in 3D as balls and sticks. */
    view: MoleculeView;
    /** For the 3D view: the molecule in space, worked out once and drawn from every side it is turned to. */
    model?: Model3;
    /** Atoms marked by number: a label beside one, a colour behind it. */
    atoms: MarkedAtom[];
    /** Bonds between molecules, such as hydrogen bonds: dashed lines between two atoms. */
    interactions: Interaction[];
    /** For a reaction: what is written over its arrow. */
    conditions: string;
    /** A molecule has no steps; this is never set. */
    motion?: MotionDraft;
}
export interface MarkedAtom {
    at: number;
    label: string;
    color: HueName | undefined;
}
export interface Interaction {
    from: number;
    to: number;
    label: string;
}
