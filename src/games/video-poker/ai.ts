import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { MAX_COINS, getRecommendedHold } from "./engine";
import type {
  VideoPokerAction,
  VideoPokerDealAction,
  VideoPokerDrawAction,
  VideoPokerView,
} from "./types";

function isDealAction(action: VideoPokerAction): action is VideoPokerDealAction {
  return action.type === "deal";
}

function isDrawAction(action: VideoPokerAction): action is VideoPokerDrawAction {
  return action.type === "draw";
}

function sameHoldMask(a: readonly boolean[], b: readonly boolean[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export const ai: GameAI<VideoPokerView, VideoPokerAction> = {
  chooseAction(
    view: VideoPokerView,
    _playerId: string,
    _difficulty: AIDifficulty,
    legalActions: VideoPokerAction[]
  ): VideoPokerAction {
    if (view.phase === "betting") {
      const targetCoins = Math.min(MAX_COINS, view.credits);
      const exact = legalActions.find(
        (action) => isDealAction(action) && action.coins === targetCoins
      );
      if (exact) return exact;

      const dealActions = legalActions.filter(isDealAction);
      if (dealActions.length > 0) {
        return dealActions.reduce((best, cur) =>
          cur.coins > best.coins ? cur : best
        );
      }
      return { type: "deal", coins: Math.max(1, targetCoins) };
    }

    if (view.phase === "holding") {
      const recommended = getRecommendedHold(view.hand);
      const exact = legalActions.find(
        (action) => isDrawAction(action) && sameHoldMask(action.held, recommended)
      );
      return exact ?? { type: "draw", held: recommended };
    }

    const next = legalActions.find((action) => action.type === "next_hand");
    return next ?? legalActions[0] ?? { type: "next_hand" };
  },
};
