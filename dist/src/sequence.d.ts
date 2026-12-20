import { type Rendered } from "./diagram.ts";
import { type Report } from "./report.ts";
import type { SequenceSpec } from "./spec.ts";
import { type Theme } from "./theme.ts";
export declare function renderSequence(spec: SequenceSpec, theme: Theme, id: string, maxWidth: number, report: Report): Rendered;
