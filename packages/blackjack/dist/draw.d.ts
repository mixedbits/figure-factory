import { type KindDrawing, type KindSetting, type KindSteps } from "figurefactory/kind";
import { type Blackjack } from "./game.ts";
export declare function stepsOf(data: Blackjack): KindSteps | undefined;
export declare function drawBlackjack(data: Blackjack, { theme, id, maxWidth, played }: KindSetting): KindDrawing;
