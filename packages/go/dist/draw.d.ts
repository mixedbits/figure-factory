import { type KindDrawing, type KindSetting, type KindSteps } from "figurefactory/kind";
import { type Go } from "./game.ts";
export declare function stepsOf(data: Go): KindSteps | undefined;
export declare function drawGo(data: Go, { maxWidth, theme, id, played }: KindSetting): KindDrawing;
