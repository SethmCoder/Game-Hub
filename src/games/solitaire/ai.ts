import type { GameAI } from "@/lib/game-engine/types";
import { getBestHint } from "./engine";
import type { SolitaireAction, SolitaireView } from "./types";

/**
 * Klondike Solitaire is a solo game; this AI delegates to `getBestHint`
 * so automated smoke tests and hint-driven autoplay can advance games
 * cleanly without ping-ponging between redundant moves.
 */
export const ai: GameAI<SolitaireView, SolitaireAction> = {
  chooseAction(view, _playerId, _difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("Solitaire AI has no legal actions available.");
    }

    const best = getBestHint(view, legalActions);
    if (best) {
      return best;
    }

    const draw = legalActions.find((action) => action.type === "draw_stock");
    if (draw) {
      return draw;
    }

    const nonUndo = legalActions.find((action) => action.type !== "undo");
    if (nonUndo) {
      return nonUndo;
    }

    return legalActions[0];
  },
};
