import { createRng, type RngFn } from "@/lib/game-engine/rng";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import type {
  BaccaratAction,
  BaccaratBetAction,
  BaccaratSide,
  BaccaratView,
} from "./types";

function isBetAction(action: BaccaratAction): action is BaccaratBetAction {
  return action.type === "bet";
}

function getRecentStreak(view: BaccaratView): {
  side: "player" | "banker" | null;
  length: number;
} {
  let streakSide: "player" | "banker" | null = null;
  let length = 0;

  for (let i = view.roadHistory.length - 1; i >= 0; i -= 1) {
    const winner = view.roadHistory[i].winner;
    if (winner === "tie") continue;
    if (streakSide === null) {
      streakSide = winner;
      length = 1;
    } else if (winner === streakSide) {
      length += 1;
    } else {
      break;
    }
  }

  return { side: streakSide, length };
}

function pickWeightedSide(
  weights: Record<BaccaratSide, number>,
  rng: RngFn
): BaccaratSide {
  const total = weights.player + weights.banker + weights.tie;
  if (total <= 0) return "banker";
  const roll = rng() * total;
  if (roll < weights.banker) return "banker";
  if (roll < weights.banker + weights.player) return "player";
  return "tie";
}

function pickClosestBet(
  bets: readonly BaccaratBetAction[],
  targetAmount: number,
  maxCap?: number
): BaccaratBetAction {
  const sorted = [...bets].sort((a, b) => a.amount - b.amount);
  const bounded =
    maxCap !== undefined ? sorted.filter((b) => b.amount <= maxCap) : sorted;
  const pool = bounded.length > 0 ? bounded : [sorted[0]];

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
  view: BaccaratView,
  playerId: string,
  difficulty: AIDifficulty,
  legalActions: BaccaratAction[]
): BaccaratAction {
  const allBets = legalActions.filter(isBetAction);
  if (allBets.length === 0) return legalActions[0];

  const seat = view.seats.find((s) => s.playerId === playerId);
  const chips = seat?.chips ?? 0;
  const lastEntry =
    view.roadHistory.length > 0
      ? view.roadHistory[view.roadHistory.length - 1]
      : null;

  const rng = createRng(
    `bac-ai:${playerId}:${view.roundNumber}:${view.turnNumber}:${view.shoeRemaining}:${lastEntry?.winner ?? "none"}:${chips}`
  );

  let chosenSide: BaccaratSide;
  let targetAmount: number;
  let maxCap: number | undefined;

  if (difficulty === "easy") {
    // Random side including occasional Tie, small/medium bet
    chosenSide = pickWeightedSide({ banker: 0.4, player: 0.42, tie: 0.18 }, rng);
    const desiredTargets = [10, 25, 25, 50];
    targetAmount = desiredTargets[Math.floor(rng() * desiredTargets.length)];
    maxCap = Math.max(view.minBet, Math.min(100, Math.floor(chips * 0.35)));
  } else if (difficulty === "medium") {
    // Favors Banker/Player with slight streak-following
    const weights: Record<BaccaratSide, number> = {
      banker: 0.5,
      player: 0.44,
      tie: 0.06,
    };
    const streak = getRecentStreak(view);
    if (streak.side && streak.length >= 1) {
      const boost = streak.length >= 3 ? 0.24 : streak.length === 2 ? 0.16 : 0.06;
      weights[streak.side] += boost;
    }
    chosenSide = pickWeightedSide(weights, rng);

    const streakScale = streak.length >= 2 ? 0.12 : 0.08;
    const baseTarget = Math.max(view.minBet, Math.round(chips * streakScale));
    targetAmount = chosenSide === "tie" ? Math.min(25, baseTarget) : baseTarget;
    maxCap = Math.max(view.minBet, Math.floor(chips * 0.25));
  } else {
    // Hard: strictly favors lowest-house-edge Banker (occasionally Player), disciplined flat ~5-10% sizing
    chosenSide = pickWeightedSide({ banker: 0.88, player: 0.12, tie: 0 }, rng);
    const flatFraction = 0.05 + rng() * 0.05;
    targetAmount = Math.max(view.minBet, Math.round(chips * flatFraction));
    maxCap = Math.max(view.minBet, Math.floor(chips * 0.12));
  }

  const sideBets = allBets.filter((b) => b.side === chosenSide);
  const pool = sideBets.length > 0 ? sideBets : allBets;
  return pickClosestBet(pool, targetAmount, maxCap);
}

export const ai: GameAI<BaccaratView, BaccaratAction> = {
  chooseAction(
    view: BaccaratView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: BaccaratAction[]
  ): BaccaratAction {
    if (legalActions.length === 0) {
      throw new Error("Baccarat AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    if (view.phase === "payout") {
      const nextRound = legalActions.find((a) => a.type === "next_round");
      return nextRound ?? legalActions[0];
    }

    if (view.phase === "betting") {
      return chooseBet(view, playerId, difficulty, legalActions);
    }

    return legalActions[0];
  },
};
