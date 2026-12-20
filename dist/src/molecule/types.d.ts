import type { MotionDraft } from "../motion/steps.ts";
import type { HueName } from "../theme.ts";
import type { Molecule } from "./graph.ts";
/** A molecule's skeletal formula, read from a spec: everything checked, every atom number within the molecule. */
export interface MoleculeSpec {
    type: "molecule";
    title: string;
    subtitle: string;
    caption: string;
    /** The SMILES as it was read. */
    smiles: string;
    molecule: Molecule;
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
