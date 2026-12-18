import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  applySingleMove,
  canBearOff,
  colorSign,
  computePipCount,
  getSingleDieMoves,
  opponentColor,
  positionKey,
} from "./engine";
import {
  NUM_POINTS,
  TOTAL_CHECKERS,
  type BgAction,
  type BgColor,
  type BgMoveAction,
  type BgPosition,
  type BgView,
} from "./types";

interface UnorderedRoll {
  d1: number;
  d2: number;
  weight: number;
}

const ALL_21_ROLLS: readonly UnorderedRoll[] = (() => {
  const rolls: UnorderedRoll[] = [];
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = d1; d2 <= 6; d2++) {
      rolls.push({ d1, d2, weight: d1 === d2 ? 1 : 2 });
    }
  }
  return rolls;
})();

/**
 * Positional value of making a point (2+ checkers), indexed by 1-based point
 * number from the player's own perspective (1 = ace point, 24 = far corner).
 */
const MADE_POINT_VALUE: readonly number[] = [
  0, // unused (0)
  2, // 1: ace point (deep, slightly inflexible)
  5.5, // 2
  9, // 3
  12, // 4
  16, // 5: golden point
  11, // 6
  13.5, // 7: bar point
  8.5, // 8
  5, // 9
  3.5, // 10
  3, // 11
  2.5, // 12
  6.5, // 13: midpoint
  2, // 14
  2, // 15
  3, // 16
  4, // 17
  9, // 18: opponent's bar point
  5.5, // 19
  13, // 20: golden anchor (opponent's 5-point)
  10.5, // 21: 4-point anchor
  6.5, // 22: 3-point anchor
  4, // 23
  2.5, // 24
];

const PRIME_BONUS: readonly number[] = [
  0, // 0
  0, // 1
  3, // 2
  12, // 3
  26, // 4
  46, // 5
  74, // 6-prime
  78, // 7+
];

const MAX_TERMINAL_STATES = 360;
const HARD_TOP_CANDIDATES = 5;

function ownPointNumber(index: number, color: BgColor): number {
  return color === "ivory" ? index + 1 : NUM_POINTS - index;
}

function isPureRace(pos: Readonly<BgPosition>): boolean {
  if (pos.bar.ivory > 0 || pos.bar.espresso > 0) return false;
  let maxIvory = -1;
  let minEspresso = NUM_POINTS;
  for (let i = 0; i < NUM_POINTS; i++) {
    const v = pos.points[i];
    if (v > 0 && i > maxIvory) maxIvory = i;
    if (v < 0 && i < minEspresso) minEspresso = i;
  }
  return maxIvory < minEspresso;
}

function countMadeHomePoints(pos: Readonly<BgPosition>, color: BgColor): number {
  const sign = colorSign(color);
  const start = color === "ivory" ? 0 : 18;
  let count = 0;
  for (let i = start; i < start + 6; i++) {
    if (pos.points[i] * sign >= 2) count++;
  }
  return count;
}

function countDirectHitDice(
  pos: Readonly<BgPosition>,
  blotIndex: number,
  defender: BgColor
): { directDice: number; hasIndirectBehind: boolean } {
  const attacker = opponentColor(defender);
  const attackerSign = colorSign(attacker);
  // Attacker moves in `attackerDir` toward defender's blot
  const attackerDir = attacker === "ivory" ? -1 : 1;
  let directMask = 0;
  let hasIndirectBehind = pos.bar[attacker] > 0;

  // Bar entry shot
  if (pos.bar[attacker] > 0) {
    const neededDie =
      attacker === "ivory" ? NUM_POINTS - blotIndex : blotIndex + 1;
    if (neededDie >= 1 && neededDie <= 6) {
      directMask |= 1 << (neededDie - 1);
    }
  }

  for (let d = 1; d <= 6; d++) {
    const src = blotIndex - attackerDir * d;
    if (src < 0 || src >= NUM_POINTS) break;
    if (pos.points[src] * attackerSign > 0) {
      directMask |= 1 << (d - 1);
      hasIndirectBehind = true;
    }
  }

  if (!hasIndirectBehind) {
    for (let d = 7; d <= 12; d++) {
      const src = blotIndex - attackerDir * d;
      if (src < 0 || src >= NUM_POINTS) break;
      if (pos.points[src] * attackerSign > 0) {
        hasIndirectBehind = true;
        break;
      }
    }
  }

  // Count set bits in directMask (0..6)
  let directDice = 0;
  let m = directMask;
  while (m > 0) {
    directDice += m & 1;
    m >>= 1;
  }

  return { directDice, hasIndirectBehind };
}

function longestPrimeAndTrapped(
  pos: Readonly<BgPosition>,
  color: BgColor
): { longestPrime: number; trapsOpponent: boolean } {
  const sign = colorSign(color);
  const opp = opponentColor(color);
  const oppSign = -sign;

  let currentRun = 0;
  let runStart = 0;
  let bestRun = 0;
  let bestStart = 0;
  let bestEnd = 0;

  for (let i = 0; i < NUM_POINTS; i++) {
    if (pos.points[i] * sign >= 2) {
      if (currentRun === 0) runStart = i;
      currentRun++;
      if (currentRun > bestRun) {
        bestRun = currentRun;
        bestStart = runStart;
        bestEnd = i;
      }
    } else {
      currentRun = 0;
    }
  }

  if (bestRun < 3) {
    return { longestPrime: bestRun, trapsOpponent: false };
  }

  let trapsOpponent = pos.bar[opp] > 0;
  if (!trapsOpponent) {
    if (color === "ivory") {
      // Opponent (espresso) moves 0 -> 23, so trapped behind prime means index < bestStart
      for (let i = 0; i < bestStart; i++) {
        if (pos.points[i] * oppSign > 0) {
          trapsOpponent = true;
          break;
        }
      }
    } else {
      // Opponent (ivory) moves 23 -> 0, so trapped behind prime means index > bestEnd
      for (let i = bestEnd + 1; i < NUM_POINTS; i++) {
        if (pos.points[i] * oppSign > 0) {
          trapsOpponent = true;
          break;
        }
      }
    }
  }

  return { longestPrime: bestRun, trapsOpponent };
}

function evaluateSideStructure(
  pos: Readonly<BgPosition>,
  color: BgColor,
  oppHomeMade: number
): number {
  const sign = colorSign(color);
  const bearingOff = canBearOff(pos.points, pos.bar, color);
  let score = 0;
  let homeCheckers = 0;
  let hasAnchor = false;

  for (let i = 0; i < NUM_POINTS; i++) {
    const raw = pos.points[i] * sign;
    if (raw <= 0) continue;

    const pt = ownPointNumber(i, color);
    if (pt <= 6) {
      homeCheckers += raw;
    }

    if (raw === 1) {
      // Blot penalty weighted by direct shot probability and pip distance lost
      const { directDice, hasIndirectBehind } = countDirectHitDice(pos, i, color);
      const pipRisk = (NUM_POINTS - pt + 2) / 20;
      const reentryDanger = 1 + oppHomeMade * 0.22;
      if (directDice > 0) {
        const hittingRolls = 36 - (6 - directDice) * (6 - directDice);
        score -= (hittingRolls / 36) * 28 * pipRisk * reentryDanger;
      } else if (hasIndirectBehind) {
        score -= 2.4 * pipRisk * reentryDanger;
      }
    } else {
      // Made point bonus
      score += MADE_POINT_VALUE[pt];
      if (pt >= 18 && pt <= 22) {
        hasAnchor = true;
      }
      // Over-stacking penalty (reduces builder flexibility)
      if (!bearingOff && raw >= 4 && pt !== 6 && pt !== 13) {
        score -= (raw - 3) * 2.2;
      } else if (!bearingOff && raw >= 6) {
        score -= (raw - 5) * 1.8;
      }
    }
  }

  // Prime length bonus (amplified when opponent has checkers trapped behind it)
  const { longestPrime, trapsOpponent } = longestPrimeAndTrapped(pos, color);
  const primeIdx = Math.min(longestPrime, PRIME_BONUS.length - 1);
  score += PRIME_BONUS[primeIdx] * (trapsOpponent ? 1.45 : 0.7);

  // Anchor bonus when opponent is building a home board
  if (hasAnchor && oppHomeMade >= 2) {
    score += 4 + oppHomeMade * 2;
  }

  // Progress into home board
  score += homeCheckers * 1.1;
  if (bearingOff) {
    score += 14;
  }

  return score;
}

function terminalWinScore(pos: Readonly<BgPosition>, winner: BgColor): number {
  const loser = opponentColor(winner);
  const loserSign = colorSign(loser);
  let bonus = 0;
  if (pos.borneOff[loser] === 0) {
    let inWinnerHome = false;
    const start = winner === "ivory" ? 0 : 18;
    for (let i = start; i < start + 6; i++) {
      if (pos.points[i] * loserSign > 0) {
        inWinnerHome = true;
        break;
      }
    }
    bonus = pos.bar[loser] > 0 || inWinnerHome ? 20_000 : 10_000;
  }
  return 100_000 + bonus;
}

function evaluateRace(pos: Readonly<BgPosition>, color: BgColor): number {
  const opp = opponentColor(color);
  const myPips = computePipCount(pos.points, pos.bar, color);
  const oppPips = computePipCount(pos.points, pos.bar, opp);
  let score = (oppPips - myPips) * 3.0;

  score += pos.borneOff[color] * 14 - pos.borneOff[opp] * 14;

  // Prefer checkers smoothly distributed inside home board without heavy wastage on ace/deuce
  const mySign = colorSign(color);
  const myBearing = canBearOff(pos.points, pos.bar, color);
  if (myBearing) {
    score += 12;
    let emptyHighPoints = 0;
    for (let pt = 6; pt >= 2; pt--) {
      const idx = color === "ivory" ? pt - 1 : NUM_POINTS - pt;
      const cnt = pos.points[idx] * mySign;
      if (cnt === 0) {
        emptyHighPoints++;
      } else if (cnt >= 4) {
        score -= (cnt - 3) * 1.4;
      }
    }
    score -= emptyHighPoints * 0.8;
  }

  // Mild penalty for checkers still outside home board (crossover count)
  for (let i = 0; i < NUM_POINTS; i++) {
    const cnt = pos.points[i] * mySign;
    if (cnt <= 0) continue;
    const pt = ownPointNumber(i, color);
    if (pt > 6) {
      const crossovers = Math.ceil((pt - 6) / 6);
      score -= cnt * crossovers * 1.1;
    }
  }

  return score;
}

export function evaluatePosition(
  pos: Readonly<BgPosition>,
  color: BgColor
): number {
  const opp = opponentColor(color);
  if (pos.borneOff[color] >= TOTAL_CHECKERS) {
    return terminalWinScore(pos, color);
  }
  if (pos.borneOff[opp] >= TOTAL_CHECKERS) {
    return -terminalWinScore(pos, opp);
  }

  if (isPureRace(pos)) {
    return evaluateRace(pos, color);
  }

  const myPips = computePipCount(pos.points, pos.bar, color);
  const oppPips = computePipCount(pos.points, pos.bar, opp);
  const myHomeMade = countMadeHomePoints(pos, color);
  const oppHomeMade = countMadeHomePoints(pos, opp);

  let score = (oppPips - myPips) * 1.15;
  score += (pos.borneOff[color] - pos.borneOff[opp]) * 10;

  // Bar advantage / disadvantage scaled by home-board blockade strength
  score += pos.bar[opp] * (26 + myHomeMade * 6.5);
  score -= pos.bar[color] * (30 + oppHomeMade * 7.2);

  score += evaluateSideStructure(pos, color, oppHomeMade);
  score -= evaluateSideStructure(pos, opp, myHomeMade) * 0.92;

  return score;
}

interface TurnCandidate {
  firstMove: BgMoveAction;
  endPos: BgPosition;
  diceUsed: number;
  score: number;
}

function removeDieOnce(dice: readonly number[], die: number): number[] {
  const next = [...dice];
  const idx = next.indexOf(die);
  if (idx !== -1) next.splice(idx, 1);
  return next;
}

/**
 * Enumerates reachable end-of-turn boards starting from `allowedFirstMoves`.
 * Every returned candidate's `firstMove` is strictly a reference from `allowedFirstMoves`.
 */
function enumerateTerminalTurns(
  rootPos: Readonly<BgPosition>,
  color: BgColor,
  remainingDice: readonly number[],
  allowedFirstMoves: readonly BgMoveAction[]
): TurnCandidate[] {
  const terminalByKey = new Map<string, TurnCandidate>();
  const visitedStates = new Set<string>();
  const totalDice = remainingDice.length;
  let globalMaxUsed = 0;

  function recordTerminal(
    firstMove: BgMoveAction,
    pos: BgPosition,
    used: number
  ): void {
    const effectiveUsed = pos.borneOff[color] >= TOTAL_CHECKERS ? totalDice : used;
    if (effectiveUsed > globalMaxUsed) {
      globalMaxUsed = effectiveUsed;
    }
    const key = positionKey(pos);
    const existing = terminalByKey.get(key);
    if (!existing || effectiveUsed > existing.diceUsed) {
      terminalByKey.set(key, {
        firstMove,
        endPos: pos,
        diceUsed: effectiveUsed,
        score: evaluatePosition(pos, color),
      });
    }
  }

  function dfs(
    firstMove: BgMoveAction,
    pos: BgPosition,
    diceLeft: readonly number[],
    used: number
  ): void {
    if (terminalByKey.size >= MAX_TERMINAL_STATES) return;
    if (diceLeft.length === 0 || pos.borneOff[color] >= TOTAL_CHECKERS) {
      recordTerminal(firstMove, pos, used);
      return;
    }

    const stateKey = `${positionKey(pos)}|${diceLeft.join(",")}`;
    if (visitedStates.has(stateKey)) return;
    visitedStates.add(stateKey);

    const uniqueDice = Array.from(new Set(diceLeft));
    let anyMove = false;

    for (const die of uniqueDice) {
      const moves = getSingleDieMoves(pos, color, die);
      if (moves.length === 0) continue;
      anyMove = true;
      const nextDice = removeDieOnce(diceLeft, die);
      for (const move of moves) {
        const { position: nextPos } = applySingleMove(pos, color, move);
        dfs(firstMove, nextPos, nextDice, used + 1);
        if (terminalByKey.size >= MAX_TERMINAL_STATES) return;
      }
    }

    if (!anyMove) {
      recordTerminal(firstMove, pos, used);
    }
  }

  for (const firstMove of allowedFirstMoves) {
    const { position: nextPos } = applySingleMove(rootPos, color, firstMove);
    const nextDice = removeDieOnce(remainingDice, firstMove.die);
    dfs(firstMove, nextPos, nextDice, 1);
    if (terminalByKey.size >= MAX_TERMINAL_STATES) break;
  }

  return Array.from(terminalByKey.values()).filter(
    (c) => c.diceUsed === globalMaxUsed
  );
}

/**
 * Fast greedy reply for `opp` given an unordered roll (d1, d2).
 * Returns the resulting board score from `myColor`'s perspective (opponent minimizes it).
 */
function greedyOpponentReplyScore(
  pos: Readonly<BgPosition>,
  myColor: BgColor,
  opp: BgColor,
  d1: number,
  d2: number
): number {
  if (d1 === d2) {
    // Doubles: up to 4 greedy single-die steps
    let cur: BgPosition = pos;
    for (let step = 0; step < 4; step++) {
      if (cur.borneOff[opp] >= TOTAL_CHECKERS) break;
      const moves = getSingleDieMoves(cur, opp, d1);
      if (moves.length === 0) break;
      let bestPos = cur;
      let bestScore = Infinity;
      for (const m of moves) {
        const { position: nextPos } = applySingleMove(cur, opp, m);
        const s = evaluatePosition(nextPos, myColor);
        if (s < bestScore) {
          bestScore = s;
          bestPos = nextPos;
        }
      }
      cur = bestPos;
    }
    return evaluatePosition(cur, myColor);
  }

  // Non-doubles: evaluate greedy play for (d1, d2) and (d2, d1), respecting max-dice & higher-die rules
  let bestTwoScore = Infinity;
  let bestOneHighScore = Infinity;
  let bestOneLowScore = Infinity;
  const high = Math.max(d1, d2);
  const low = Math.min(d1, d2);

  for (const [firstDie, secondDie] of [
    [high, low],
    [low, high],
  ] as const) {
    const firstMoves = getSingleDieMoves(pos, opp, firstDie);
    if (firstMoves.length === 0) continue;

    // Pick top greedy first move (or all if very few)
    let bestFirstPos: BgPosition | null = null;
    let bestFirstScore = Infinity;
    for (const m1 of firstMoves) {
      const { position: p1 } = applySingleMove(pos, opp, m1);
      const s1 = evaluatePosition(p1, myColor);
      if (s1 < bestFirstScore) {
        bestFirstScore = s1;
        bestFirstPos = p1;
      }
    }

    if (!bestFirstPos) continue;
    if (bestFirstPos.borneOff[opp] >= TOTAL_CHECKERS) {
      if (bestFirstScore < bestTwoScore) bestTwoScore = bestFirstScore;
      continue;
    }

    const secondMoves = getSingleDieMoves(bestFirstPos, opp, secondDie);
    if (secondMoves.length > 0) {
      for (const m2 of secondMoves) {
        const { position: p2 } = applySingleMove(bestFirstPos, opp, m2);
        const s2 = evaluatePosition(p2, myColor);
        if (s2 < bestTwoScore) bestTwoScore = s2;
      }
    } else if (firstDie === high) {
      if (bestFirstScore < bestOneHighScore) bestOneHighScore = bestFirstScore;
    } else if (bestFirstScore < bestOneLowScore) {
      bestOneLowScore = bestFirstScore;
    }
  }

  if (bestTwoScore < Infinity) return bestTwoScore;
  if (bestOneHighScore < Infinity) return bestOneHighScore;
  if (bestOneLowScore < Infinity) return bestOneLowScore;
  return evaluatePosition(pos, myColor);
}

function chooseEasy(
  rootPos: Readonly<BgPosition>,
  color: BgColor,
  moveActions: readonly BgMoveAction[]
): BgMoveAction {
  const opp = opponentColor(color);
  let bestAction = moveActions[0];
  let bestScore = -Infinity;

  for (const action of moveActions) {
    const { position: nextPos, hit } = applySingleMove(rootPos, color, action);
    const myPips = computePipCount(nextPos.points, nextPos.bar, color);
    const oppPips = computePipCount(nextPos.points, nextPos.bar, opp);
    const winBonus = nextPos.borneOff[color] >= TOTAL_CHECKERS ? 10_000 : 0;
    const hitBonus = hit ? 8 : 0;
    const bearOffBonus = action.to === "off" ? 12 : 0;
    const noise = (Math.random() - 0.5) * 24;
    const score = (oppPips - myPips) + winBonus + hitBonus + bearOffBonus + noise;
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

function chooseMedium(candidates: readonly TurnCandidate[]): BgMoveAction {
  let bestScore = -Infinity;
  for (const c of candidates) {
    if (c.score > bestScore) bestScore = c.score;
  }
  const nearBest = candidates.filter((c) => c.score >= bestScore - 0.15);
  return nearBest[Math.floor(Math.random() * nearBest.length)].firstMove;
}

function chooseHard(
  candidates: readonly TurnCandidate[],
  color: BgColor
): BgMoveAction {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  if (sorted[0].endPos.borneOff[color] >= TOTAL_CHECKERS) {
    return sorted[0].firstMove;
  }

  const top = sorted.slice(0, HARD_TOP_CANDIDATES);
  const opp = opponentColor(color);

  let bestMove = top[0].firstMove;
  let bestExpected = -Infinity;

  for (const candidate of top) {
    let weightedSum = 0;
    for (const roll of ALL_21_ROLLS) {
      weightedSum +=
        roll.weight *
        greedyOpponentReplyScore(
          candidate.endPos,
          color,
          opp,
          roll.d1,
          roll.d2
        );
    }
    const expected = weightedSum / 36;
    if (expected > bestExpected) {
      bestExpected = expected;
      bestMove = candidate.firstMove;
    }
  }

  return bestMove;
}

export const ai: GameAI<BgView, BgAction> = {
  chooseAction(view, playerId, difficulty: AIDifficulty, legalActions) {
    if (legalActions.length === 0) {
      return { type: "pass_turn" };
    }
    if (view.phase === "roll") {
      const rollAction = legalActions.find((a) => a.type === "roll");
      return rollAction ?? legalActions[0];
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const moveActions = legalActions.filter(
      (a): a is BgMoveAction => a.type === "move"
    );
    if (moveActions.length === 0) {
      return legalActions[0];
    }

    const color: BgColor = view.playerColors[playerId] ?? view.currentTurn;
    const rootPos: BgPosition = {
      points: view.points,
      bar: view.bar,
      borneOff: view.borneOff,
    };

    if (difficulty === "easy") {
      return chooseEasy(rootPos, color, moveActions);
    }

    const candidates = enumerateTerminalTurns(
      rootPos,
      color,
      view.remainingDice,
      moveActions
    );
    if (candidates.length === 0) {
      return moveActions[0];
    }

    if (difficulty === "medium") {
      return chooseMedium(candidates);
    }

    return chooseHard(candidates, color);
  },
};
