import { type Bag } from "../read.ts";
import { type Report } from "../report.ts";
import type { MoleculeSpec } from "./types.ts";
export declare function readMolecule(bag: Bag, out: Report): MoleculeSpec | undefined;
