import { type KindDrawing, type KindSetting, type KindSteps } from "figurefactory/kind";
import { type Poker } from "./read.ts";
export declare function stepsOf(data: Poker): KindSteps | undefined;
export declare function drawPoker(data: Poker, { theme, id, maxWidth, played }: KindSetting): KindDrawing;
