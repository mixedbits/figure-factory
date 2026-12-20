import { type Rendered } from "./diagram.ts";
import { type Report } from "./report.ts";
import type { ChartSpec } from "./spec.ts";
import { type Theme } from "./theme.ts";
export declare function renderChart(spec: ChartSpec, theme: Theme, id: string, maxWidth: number, report: Report): Rendered;
