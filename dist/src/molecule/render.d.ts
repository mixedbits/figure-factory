import { type Rendered } from "../diagram.ts";
import type { Report } from "../report.ts";
import { type Theme } from "../theme.ts";
import type { MoleculeSpec } from "./types.ts";
export declare function renderMolecule(spec: MoleculeSpec, theme: Theme, id: string, maxWidth: number, report: Report): Rendered;
