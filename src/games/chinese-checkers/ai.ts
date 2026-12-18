import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  COORD_BY_KEY,
  CORNER_CELLS,
  CORNER_TIPS,
  hexDistance,
  STAR_COORDS,
} from "./engine";
import type { ChineseCheckersAction, ChineseCheckersView } from "./types";

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function axialToUnitPixel(q: number, r: number): [number, number] {
  return [Math.sqrt(3) * (q + r / 2), 1.5 * r];
}

function perpDistanceToAxis(
  p: { q: number; r: number },
  a: { q: number; r: number },
  b: { q: number; r: number }
): number {
  const [px, py] = axialToUnitPixel(p.q, p.r);
  const [ax, ay] = axialToUnitPixel(a.q, a.r);
  const [bx, by] = axialToUnitPixel(b.q, b.r);
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  return Math.abs((px - ax) * dy - (py - ay) * dx) / len;
}

export const ai: GameAI<ChineseCheckersView, ChineseCheckersAction> = {
  chooseAction(
    view: ChineseCheckersView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: ChineseCheckersAction[]
  ): ChineseCheckersAction {
    if (legalActions.length <= 1) {
      return legalActions[0];
    }

    const seat = view.players.find((p) => p.id === playerId);
    const homeCorner = view.homeCorners[playerId];
    const goalCorner = view.goalCorners[playerId];
    if (!seat || homeCorner === undefined || goalCorner === undefined) {
      return pickRandom(legalActions);
    }

    const homeTip = CORNER_TIPS[homeCorner];
    const goalTip = CORNER_TIPS[goalCorner];
    const homeSet = new Set(CORNER_CELLS[homeCorner]);
    const goalSet = new Set(CORNER_CELLS[goalCorner]);

    if (difficulty === "easy") {
      const forward = legalActions.filter((act) => {
        const from = COORD_BY_KEY.get(act.from);
        const to = COORD_BY_KEY.get(act.to);
        if (!from || !to) return false;
        return hexDistance(from, goalTip) > hexDistance(to, goalTip);
      });
      if (forward.length > 0 && Math.random() < 0.8) {
        return pickRandom(forward);
      }
      return pickRandom(legalActions);
    }

    if (difficulty === "medium") {
      let bestScore = -Infinity;
      let best: ChineseCheckersAction[] = [];

      for (const act of legalActions) {
        const from = COORD_BY_KEY.get(act.from);
        const to = COORD_BY_KEY.get(act.to);
        if (!from || !to) continue;

        const progress = hexDistance(from, goalTip) - hexDistance(to, goalTip);
        const entersGoal = !goalSet.has(act.from) && goalSet.has(act.to);
        const leavesGoal = goalSet.has(act.from) && !goalSet.has(act.to);

        const score =
          progress * 10 +
          (entersGoal ? 6 : 0) -
          (leavesGoal ? 10 : 0) +
          (Math.random() - 0.5) * 3.5;

        if (score > bestScore) {
          bestScore = score;
          best = [act];
        } else if (score === bestScore) {
          best.push(act);
        }
      }

      return best.length > 0 ? pickRandom(best) : pickRandom(legalActions);
    }

    // Hard: maximize progress + advance lagging marbles + fill goal triangle cleanly
    let maxMarbleDist = 1;
    for (const c of STAR_COORDS) {
      if (view.board[c.key] === seat.seatIndex) {
        const d = hexDistance(c, goalTip);
        if (d > maxMarbleDist) maxMarbleDist = d;
      }
    }

    let bestScore = -Infinity;
    let best: ChineseCheckersAction[] = [];

    for (const act of legalActions) {
      const from = COORD_BY_KEY.get(act.from);
      const to = COORD_BY_KEY.get(act.to);
      if (!from || !to) continue;

      const distFrom = hexDistance(from, goalTip);
      const distTo = hexDistance(to, goalTip);
      const progress = distFrom - distTo;

      const inHomeFrom = homeSet.has(act.from);
      const inHomeTo = homeSet.has(act.to);
      const inGoalFrom = goalSet.has(act.from);
      const inGoalTo = goalSet.has(act.to);

      let score = progress * 14;

      // Strongly encourage advancing the most lagging marbles
      const lagRatio = distFrom / maxMarbleDist;
      score += lagRatio * (progress > 0 ? 5.5 : -2.0);

      // Evacuate home corner
      if (inHomeFrom && !inHomeTo) score += 4.5;

      // Enter & settle deeper inside goal corner
      if (!inGoalFrom && inGoalTo) score += 10.0;
      if (inGoalFrom && !inGoalTo) score -= 14.0;
      if (inGoalTo && progress > 0) score += progress * 3.0;

      // Subtle preference to stay near the central axis for better hop chains
      const perpTo = perpDistanceToAxis(to, homeTip, goalTip);
      score -= perpTo * 0.25;

      // Avoid reversing the exact last move unless forced
      if (
        view.lastMove &&
        view.lastMove.playerId === playerId &&
        view.lastMove.from === act.to &&
        view.lastMove.to === act.from
      ) {
        score -= 8.0;
      }

      score += Math.random() * 0.15;

      if (score > bestScore) {
        bestScore = score;
        best = [act];
      } else if (score === bestScore) {
        best.push(act);
      }
    }

    return best.length > 0 ? pickRandom(best) : pickRandom(legalActions);
  },
};
