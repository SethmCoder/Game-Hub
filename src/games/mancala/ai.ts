import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  oppStore,
  ownStore,
  SEAT_0_PITS,
  SEAT_1_PITS,
  simulateSow,
} from "./engine";
import type { MancalaAction, MancalaView } from "./types";

const INF = 1_000_000;

function otherSeat(seat: 0 | 1): 0 | 1 {
  return seat === 0 ? 1 : 0;
}

function evaluate(pits: readonly number[], maxSeat: 0 | 1, terminal: boolean): number {
  const myS = pits[ownStore(maxSeat)];
  const oppS = pits[oppStore(maxSeat)];
  const diff = myS - oppS;
  if (terminal) {
    if (diff > 0) return 10_000 + diff * 100;
    if (diff < 0) return -10_000 + diff * 100;
    return 0;
  }

  const myPits = maxSeat === 0 ? SEAT_0_PITS : SEAT_1_PITS;
  const oppPits = maxSeat === 0 ? SEAT_1_PITS : SEAT_0_PITS;
  let mySide = 0;
  let oppSide = 0;
  for (let i = 0; i < 6; i++) {
    mySide += pits[myPits[i]];
    oppSide += pits[oppPits[i]];
  }
  return diff * 4 + (mySide - oppSide);
}

function minimax(
  pits: readonly number[],
  depth: number,
  alpha: number,
  beta: number,
  turnSeat: 0 | 1,
  maxSeat: 0 | 1
): number {
  const myPits = turnSeat === 0 ? SEAT_0_PITS : SEAT_1_PITS;
  let hasMove = false;
  for (let i = 0; i < 6; i++) {
    if (pits[myPits[i]] > 0) {
      hasMove = true;
      break;
    }
  }
  if (!hasMove) {
    return evaluate(pits, maxSeat, true);
  }
  if (depth <= 0) {
    return evaluate(pits, maxSeat, false);
  }

  const isMax = turnSeat === maxSeat;
  const nextOpp = otherSeat(turnSeat);

  if (isMax) {
    let best = -INF;
    // Search from pit closest to store first (often hits free turns early).
    for (let i = 5; i >= 0; i--) {
      const pit = myPits[i];
      if (pits[pit] === 0) continue;
      const sim = simulateSow(pits, turnSeat, pit);
      const val = sim.gameEnded
        ? evaluate(sim.nextPits, maxSeat, true)
        : minimax(
            sim.nextPits,
            depth - 1,
            alpha,
            beta,
            sim.extraTurn ? turnSeat : nextOpp,
            maxSeat
          );
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = INF;
    for (let i = 5; i >= 0; i--) {
      const pit = myPits[i];
      if (pits[pit] === 0) continue;
      const sim = simulateSow(pits, turnSeat, pit);
      const val = sim.gameEnded
        ? evaluate(sim.nextPits, maxSeat, true)
        : minimax(
            sim.nextPits,
            depth - 1,
            alpha,
            beta,
            sim.extraTurn ? turnSeat : nextOpp,
            maxSeat
          );
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (alpha >= beta) break;
    }
    return best;
  }
}

function resolveSeat(view: MancalaView, playerId: string): 0 | 1 {
  const idx = view.players.findIndex((p) => p.id === playerId);
  if (idx === 0) return 0;
  if (idx === 1) return 1;
  return view.currentSeat;
}

function pickMedium(
  pits: readonly number[],
  seat: 0 | 1,
  legalActions: MancalaAction[]
): MancalaAction {
  const myStore = ownStore(seat);
  let bestAction = legalActions[0];
  let bestScore = -INF;

  for (const action of legalActions) {
    const sim = simulateSow(pits, seat, action.pit);
    const storeGain = sim.nextPits[myStore] - pits[myStore];
    const score =
      (sim.extraTurn ? 28 : 0) +
      sim.captured * 5 +
      storeGain * 3 +
      (sim.gameEnded ? (sim.nextPits[myStore] - sim.nextPits[oppStore(seat)]) * 4 : 0) +
      Math.random() * 1.5;

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }
  return bestAction;
}

function pickHard(
  pits: readonly number[],
  seat: 0 | 1,
  legalActions: MancalaAction[]
): MancalaAction {
  const opp = otherSeat(seat);
  // Order closest-to-store pits first for stronger pruning.
  const ordered = [...legalActions].sort((a, b) => b.pit - a.pit);
  let bestAction = ordered[0];
  let bestScore = -INF;
  let alpha = -INF;
  const beta = INF;

  for (const action of ordered) {
    const sim = simulateSow(pits, seat, action.pit);
    const score = sim.gameEnded
      ? evaluate(sim.nextPits, seat, true)
      : minimax(
          sim.nextPits,
          4,
          alpha,
          beta,
          sim.extraTurn ? seat : opp,
          seat
        );

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
    if (score > alpha) alpha = score;
  }

  return bestAction;
}

export const ai: GameAI<MancalaView, MancalaAction> = {
  chooseAction(
    view: MancalaView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: MancalaAction[]
  ): MancalaAction {
    if (legalActions.length === 0) {
      throw new Error("Mancala AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    if (difficulty === "easy") {
      return legalActions[Math.floor(Math.random() * legalActions.length)];
    }

    const seat = resolveSeat(view, playerId);
    if (difficulty === "medium") {
      return pickMedium(view.pits, seat, legalActions);
    }

    return pickHard(view.pits, seat, legalActions);
  },
};
