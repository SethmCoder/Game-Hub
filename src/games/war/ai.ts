import type { GameAI } from "@/lib/game-engine/types";
import type { WarAction, WarView } from "./types";

export const ai: GameAI<WarView, WarAction> = {
  chooseAction(_view, _playerId, _difficulty, legalActions) {
    const flipAction = legalActions.find((action) => action.type === "flip");
    return flipAction ?? legalActions[0] ?? { type: "flip" };
  },
};
