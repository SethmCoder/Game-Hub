import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { cardPointValue } from "./engine";
import type {
  BlackjackAction,
  BlackjackBetAction,
  BlackjackHandView,
  BlackjackView,
} from "./types";

function isBetAction(action: BlackjackAction): action is BlackjackBetAction {
  return action.type === "bet";
}

function pickByPriority(
  legalActions: BlackjackAction[],
  priority: readonly BlackjackAction["type"][]
): BlackjackAction {
  for (const type of priority) {
    const match = legalActions.find((a) => a.type === type);
    if (match) return match;
  }
  return legalActions[0];
}

function pickClosestBet(
  legalActions: BlackjackAction[],
  targetAmount: number,
  maxCap?: number
): BlackjackAction {
  const bets = legalActions.filter(isBetAction).sort((a, b) => a.amount - b.amount);
  if (bets.length === 0) return legalActions[0];

  const bounded =
    maxCap !== undefined ? bets.filter((b) => b.amount <= maxCap) : bets;
  const pool = bounded.length > 0 ? bounded : [bets[0]];

  let best = pool[0];
  let bestDiff = Math.abs(best.amount - targetAmount);

  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i];
    const diff = Math.abs(candidate.amount - targetAmount);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }

  return best;
}

function chooseBet(
  view: BlackjackView,
  playerId: string,
  difficulty: AIDifficulty,
  legalActions: BlackjackAction[]
): BlackjackAction {
  const seat = view.seats.find((s) => s.playerId === playerId);
  const chips = seat?.chips ?? 0;

  if (difficulty === "easy") {
    return pickClosestBet(legalActions, 10, 10);
  }

  if (difficulty === "medium") {
    const target = chips >= 800 ? 50 : chips >= 150 ? 25 : 10;
    return pickClosestBet(legalActions, target, Math.max(10, Math.floor(chips * 0.25)));
  }

  // Hard: Hi-Lo true-count bet spread with conservative bankroll cap
  const decksRemaining = Math.max(0.5, view.shoeRemaining / 52);
  const trueCount = view.runningCount / decksRemaining;

  let target = 10;
  if (trueCount >= 3.5) {
    target = 100;
  } else if (trueCount >= 2.0) {
    target = 50;
  } else if (trueCount >= 1.0) {
    target = 25;
  }

  const bankrollCap = Math.max(10, Math.floor(chips * 0.35));
  return pickClosestBet(legalActions, target, bankrollCap);
}

function chooseEasyPlay(
  hand: BlackjackHandView,
  legalActions: BlackjackAction[]
): BlackjackAction {
  if (hand.total < 15) {
    return pickByPriority(legalActions, ["hit", "stand"]);
  }
  return pickByPriority(legalActions, ["stand", "hit"]);
}

function chooseMediumPlay(
  hand: BlackjackHandView,
  dealerUp: number,
  legalActions: BlackjackAction[]
): BlackjackAction {
  if (hand.soft) {
    if (hand.total >= 18) {
      return pickByPriority(legalActions, ["stand", "hit"]);
    }
    if (hand.total >= 16 && dealerUp >= 4 && dealerUp <= 6) {
      return pickByPriority(legalActions, ["double", "hit", "stand"]);
    }
    return pickByPriority(legalActions, ["hit", "stand"]);
  }

  if (hand.total >= 17) {
    return pickByPriority(legalActions, ["stand", "hit"]);
  }
  if (hand.total >= 12 && hand.total <= 16) {
    return dealerUp >= 2 && dealerUp <= 6
      ? pickByPriority(legalActions, ["stand", "hit"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  if (hand.total === 11 && dealerUp <= 10) {
    return pickByPriority(legalActions, ["double", "hit", "stand"]);
  }
  if (hand.total === 10 && dealerUp <= 9) {
    return pickByPriority(legalActions, ["double", "hit", "stand"]);
  }
  return pickByPriority(legalActions, ["hit", "stand"]);
}

function shouldSplitHard(pairValue: number, dealerUp: number): boolean {
  switch (pairValue) {
    case 11: // A,A
    case 8: // 8,8
      return true;
    case 10: // 10,10
    case 5: // 5,5
      return false;
    case 9:
      return (dealerUp >= 2 && dealerUp <= 6) || dealerUp === 8 || dealerUp === 9;
    case 7:
    case 3:
    case 2:
      return dealerUp >= 2 && dealerUp <= 7;
    case 6:
      return dealerUp >= 2 && dealerUp <= 6;
    case 4:
      return dealerUp === 5 || dealerUp === 6;
    default:
      return false;
  }
}

function chooseHardPlay(
  hand: BlackjackHandView,
  dealerUp: number,
  legalActions: BlackjackAction[]
): BlackjackAction {
  const canSplit = legalActions.some((a) => a.type === "split");

  // 1. Pair splitting (6-deck S17 basic strategy)
  if (canSplit && hand.cards.length === 2) {
    const pairValue = cardPointValue(hand.cards[0].rank);
    if (shouldSplitHard(pairValue, dealerUp)) {
      return pickByPriority(legalActions, ["split", "stand", "hit"]);
    }
  }

  // 2. Soft totals
  if (hand.soft) {
    if (hand.total >= 19) {
      return pickByPriority(legalActions, ["stand", "hit"]);
    }
    if (hand.total === 18) {
      if (dealerUp >= 3 && dealerUp <= 6) {
        return pickByPriority(legalActions, ["double", "stand", "hit"]);
      }
      if (dealerUp === 2 || dealerUp === 7 || dealerUp === 8) {
        return pickByPriority(legalActions, ["stand", "hit"]);
      }
      return pickByPriority(legalActions, ["hit", "stand"]);
    }
    if (hand.total === 17 && dealerUp >= 3 && dealerUp <= 6) {
      return pickByPriority(legalActions, ["double", "hit", "stand"]);
    }
    if ((hand.total === 15 || hand.total === 16) && dealerUp >= 4 && dealerUp <= 6) {
      return pickByPriority(legalActions, ["double", "hit", "stand"]);
    }
    if ((hand.total === 13 || hand.total === 14) && (dealerUp === 5 || dealerUp === 6)) {
      return pickByPriority(legalActions, ["double", "hit", "stand"]);
    }
    return pickByPriority(legalActions, ["hit", "stand"]);
  }

  // 3. Hard totals
  if (hand.total >= 17) {
    return pickByPriority(legalActions, ["stand", "hit"]);
  }
  if (hand.total >= 13 && hand.total <= 16) {
    return dealerUp >= 2 && dealerUp <= 6
      ? pickByPriority(legalActions, ["stand", "hit"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  if (hand.total === 12) {
    return dealerUp >= 4 && dealerUp <= 6
      ? pickByPriority(legalActions, ["stand", "hit"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  if (hand.total === 11) {
    return dealerUp <= 10
      ? pickByPriority(legalActions, ["double", "hit", "stand"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  if (hand.total === 10) {
    return dealerUp <= 9
      ? pickByPriority(legalActions, ["double", "hit", "stand"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  if (hand.total === 9) {
    return dealerUp >= 3 && dealerUp <= 6
      ? pickByPriority(legalActions, ["double", "hit", "stand"])
      : pickByPriority(legalActions, ["hit", "stand"]);
  }
  return pickByPriority(legalActions, ["hit", "stand"]);
}

export const ai: GameAI<BlackjackView, BlackjackAction> = {
  chooseAction(
    view: BlackjackView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: BlackjackAction[]
  ): BlackjackAction {
    if (legalActions.length === 0) {
      throw new Error("Blackjack AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    if (view.phase === "payout") {
      return pickByPriority(legalActions, ["next_round"]);
    }

    if (view.phase === "betting") {
      return chooseBet(view, playerId, difficulty, legalActions);
    }

    const seat = view.seats.find((s) => s.playerId === playerId);
    const hand = seat?.hands[seat.activeHandIndex];
    if (!hand) {
      return pickByPriority(legalActions, ["stand", "hit"]);
    }

    const upcard = view.dealerCards[0];
    const dealerUp = upcard ? cardPointValue(upcard.rank) : 10;

    if (difficulty === "easy") {
      return chooseEasyPlay(hand, legalActions);
    }
    if (difficulty === "medium") {
      return chooseMediumPlay(hand, dealerUp, legalActions);
    }
    return chooseHardPlay(hand, dealerUp, legalActions);
  },
};
