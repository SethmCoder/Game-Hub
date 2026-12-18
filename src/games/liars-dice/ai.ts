import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { countMatchingInCup } from "./engine";
import type { LiarsAction, LiarsView } from "./types";

function expectedCount(myDice: readonly number[], totalDice: number, face: number): number {
  const myMatching = countMatchingInCup(myDice, face);
  const unknownDice = Math.max(0, totalDice - myDice.length);
  const p = face === 1 ? 1 / 6 : 2 / 6;
  return myMatching + unknownDice * p;
}

function deterministicJitter(view: LiarsView, playerId: string, salt: number): number {
  let h = view.turnNumber * 31 + view.round * 17 + salt * 13;
  for (let i = 0; i < playerId.length; i++) {
    h = (h * 33 + playerId.charCodeAt(i)) >>> 0;
  }
  // Returns value in [-1, 1]
  return ((h % 1000) / 500) - 1;
}

function shouldCallLiar(
  view: LiarsView,
  playerId: string,
  difficulty: AIDifficulty
): boolean {
  const bid = view.currentBid;
  if (!bid) return false;

  const myMatching = countMatchingInCup(view.myDice, bid.face);
  const unknownDice = Math.max(0, view.totalDiceInPlay - view.myDice.length);
  const maxPossible = myMatching + unknownDice;

  // Impossible bid
  if (bid.quantity > maxPossible) return true;
  if (bid.quantity >= view.totalDiceInPlay && bid.face === 6) return true;

  const p = bid.face === 1 ? 1 / 6 : 2 / 6;
  const exp = myMatching + unknownDice * p;
  const sd = Math.sqrt(Math.max(1, unknownDice) * p * (1 - p));
  const margin = bid.quantity - exp;

  const jitter = deterministicJitter(view, playerId, 7);

  if (difficulty === "hard") {
    return margin > sd * 0.55 + jitter * 0.25;
  }
  if (difficulty === "medium") {
    return margin > sd * 0.85 + jitter * 0.55;
  }
  // Easy: slightly gullible / noisy
  return margin > sd * 1.15 + jitter * 0.95;
}

export const ai: GameAI<LiarsView, LiarsAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    const nextRound = legalActions.find((a) => a.type === "next_round");
    if (nextRound) return nextRound;

    const callLiar = legalActions.find((a) => a.type === "call_liar");
    const legalBids = legalActions.filter(
      (a): a is Extract<LiarsAction, { type: "bid" }> => a.type === "bid"
    );

    if (legalBids.length === 0 && callLiar) {
      return callLiar;
    }

    if (callLiar && shouldCallLiar(view, playerId, difficulty)) {
      return callLiar;
    }

    // Opening bid: pick a strong face we hold (or conservative 2-6 count)
    if (!view.currentBid) {
      let bestFace = 2;
      let bestScore = -Infinity;
      for (let face = 1; face <= 6; face++) {
        const myMatch = countMatchingInCup(view.myDice, face);
        const exp = expectedCount(view.myDice, view.totalDiceInPlay, face);
        const jitter = deterministicJitter(view, playerId, face) * (difficulty === "easy" ? 1.1 : 0.35);
        const score = exp + myMatch * 0.35 + (face === 1 ? -0.6 : 0) + jitter;
        if (score > bestScore) {
          bestScore = score;
          bestFace = face;
        }
      }
      const exp = expectedCount(view.myDice, view.totalDiceInPlay, bestFace);
      const targetQty = Math.max(
        1,
        Math.min(
          view.totalDiceInPlay,
          Math.floor(exp - (difficulty === "hard" ? 0.45 : 0.2))
        )
      );
      const exact = legalBids.find((b) => b.quantity === targetQty && b.face === bestFace);
      if (exact) return exact;
      return legalBids[0];
    }

    // Raise: keep bids grounded near the minimum legal quantity
    const minQty = legalBids.reduce((m, b) => Math.min(m, b.quantity), Infinity);
    const maxStep = difficulty === "easy" ? 2 : 1;
    const candidates = legalBids.filter((b) => b.quantity <= minQty + maxStep);

    let bestBid = candidates[0] ?? legalBids[0];
    let bestUtility = -Infinity;

    for (const bid of candidates) {
      const exp = expectedCount(view.myDice, view.totalDiceInPlay, bid.face);
      const myMatch = countMatchingInCup(view.myDice, bid.face);
      const jitter =
        deterministicJitter(view, playerId, bid.quantity * 10 + bid.face) *
        (difficulty === "easy" ? 1.2 : difficulty === "medium" ? 0.45 : 0.15);

      const utility =
        (exp - bid.quantity) * 2.2 +
        myMatch * 0.45 -
        (bid.quantity - minQty) * 1.1 +
        (bid.face === 1 ? -0.35 : 0) +
        jitter;

      if (utility > bestUtility) {
        bestUtility = utility;
        bestBid = bid;
      }
    }

    // If even the best raise is wildly implausible and we can call liar, call liar instead
    const bestExp = expectedCount(view.myDice, view.totalDiceInPlay, bestBid.face);
    if (callLiar && difficulty !== "easy" && bestBid.quantity - bestExp > 2.4) {
      return callLiar;
    }

    return bestBid;
  },
};
