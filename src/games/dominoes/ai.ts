import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { canMatchEnd, orientTileForEnd, tilePipSum } from "./engine";
import {
  MAX_PIP,
  type DominoAction,
  type DominoTile,
  type DominoView,
} from "./types";

type PlayAction = Extract<DominoAction, { type: "play" }>;

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function chooseMedium(
  plays: readonly PlayAction[],
  tileMap: Map<string, DominoTile>
): PlayAction {
  let bestScore = -Infinity;
  let best: PlayAction[] = [];

  for (const act of plays) {
    const tile = tileMap.get(act.tileId);
    if (!tile) continue;
    const score = tilePipSum(tile) * 2 + (tile.a === tile.b ? 1.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = [act];
    } else if (score === bestScore) {
      best.push(act);
    }
  }

  return best.length > 0 ? pickRandom(best) : pickRandom(plays);
}

function chooseHard(
  view: DominoView,
  plays: readonly PlayAction[],
  tileMap: Map<string, DominoTile>
): PlayAction {
  // Count how many times each pip value is already visible on the chain
  const chainPipFreq = Array.from({ length: MAX_PIP + 1 }, () => 0);
  for (const t of view.chain) {
    chainPipFreq[t.a] += 1;
    if (t.b !== t.a) chainPipFreq[t.b] += 1;
  }

  let bestScore = -Infinity;
  let best: PlayAction[] = [];

  for (const act of plays) {
    const tile = tileMap.get(act.tileId);
    if (!tile) continue;

    // Determine resulting open ends
    let newLeft: number;
    let newRight: number;
    if (view.chain.length === 0) {
      newLeft = tile.a;
      newRight = tile.b;
    } else if (act.end === "left") {
      const placed = orientTileForEnd(tile, "left", view.leftEnd!);
      newLeft = placed.a;
      newRight = view.rightEnd!;
    } else {
      const placed = orientTileForEnd(tile, "right", view.rightEnd!);
      newLeft = view.leftEnd!;
      newRight = placed.b;
    }

    const remaining = view.myHand.filter((t) => t.id !== tile.id);
    if (remaining.length === 0) {
      // Winning move immediately!
      return act;
    }

    let score = tilePipSum(tile) * 2.2;

    // Shed heavy doubles early so we don't get stuck
    if (tile.a === tile.b) {
      score += 4.5;
    }

    // Count how many remaining tiles match the resulting ends
    let matchingLeft = 0;
    let matchingRight = 0;
    let matchingEither = 0;
    for (const r of remaining) {
      const ml = canMatchEnd(r, newLeft);
      const mr = canMatchEnd(r, newRight);
      if (ml) matchingLeft++;
      if (mr) matchingRight++;
      if (ml || mr) matchingEither++;
    }

    score += matchingEither * 3.0;
    score += (matchingLeft + matchingRight) * 1.1;

    // Avoid stranding ourselves with no matching tile on the next turn
    if (matchingEither === 0) {
      score -= 6.0;
    }

    // Closing both ends to the same number we hold pressures opponents
    if (newLeft === newRight && matchingLeft > 0) {
      score += 2.5;
    }

    // Prefer leaving scarce pips when we hold one ourselves
    const leftSeen = chainPipFreq[newLeft] + matchingLeft;
    const rightSeen = chainPipFreq[newRight] + matchingRight;
    if (matchingLeft > 0 && leftSeen >= 5) score += 2.0;
    if (matchingRight > 0 && rightSeen >= 5) score += 2.0;

    if (score > bestScore + 0.001) {
      bestScore = score;
      best = [act];
    } else if (Math.abs(score - bestScore) <= 0.001) {
      best.push(act);
    }
  }

  return best.length > 0 ? pickRandom(best) : pickRandom(plays);
}

export const ai: GameAI<DominoView, DominoAction> = {
  chooseAction(
    view: DominoView,
    _playerId: string,
    difficulty: AIDifficulty,
    legalActions: DominoAction[]
  ): DominoAction {
    if (legalActions.length <= 1) {
      return legalActions[0];
    }

    const plays = legalActions.filter((a): a is PlayAction => a.type === "play");
    if (plays.length === 0) {
      return legalActions[0];
    }

    if (difficulty === "easy") {
      return pickRandom(plays);
    }

    const tileMap = new Map<string, DominoTile>();
    for (const t of view.myHand) {
      tileMap.set(t.id, t);
    }

    if (difficulty === "medium") {
      return chooseMedium(plays, tileMap);
    }

    return chooseHard(view, plays, tileMap);
  },
};
