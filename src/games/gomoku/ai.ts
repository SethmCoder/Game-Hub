import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { BOARD_SIZE } from "./engine";
import type { GomokuAction, GomokuView, StoneColor } from "./types";

const CENTER = 7;
const TOTAL = BOARD_SIZE * BOARD_SIZE;

const SCORE_FIVE = 1_000_000;
const SCORE_OPEN_FOUR = 50_000;
const SCORE_CLOSED_FOUR = 8_000;
const SCORE_OPEN_THREE = 4_000;
const SCORE_CLOSED_THREE = 400;
const SCORE_OPEN_TWO = 200;
const SCORE_CLOSED_TWO = 30;

const AXES: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

function oppOf(color: StoneColor): StoneColor {
  return color === 1 ? 2 : 1;
}

function toFlat(board: readonly (readonly number[])[]): {
  cells: Uint8Array;
  stoneCount: number;
} {
  const cells = new Uint8Array(TOTAL);
  let stoneCount = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const v = row[c] ?? 0;
      if (v === 1 || v === 2) {
        cells[r * BOARD_SIZE + c] = v;
        stoneCount++;
      }
    }
  }
  return { cells, stoneCount };
}

function patternScore(len: number, openEnds: number): number {
  if (len >= 5) return SCORE_FIVE;
  if (openEnds === 0) return 0;
  if (len === 4) return openEnds === 2 ? SCORE_OPEN_FOUR : SCORE_CLOSED_FOUR;
  if (len === 3) return openEnds === 2 ? SCORE_OPEN_THREE : SCORE_CLOSED_THREE;
  if (len === 2) return openEnds === 2 ? SCORE_OPEN_TWO : SCORE_CLOSED_TWO;
  return 10 * openEnds;
}

/**
 * Evaluates the tactical value of placing `color` at `(row, col)` (cell assumed empty).
 */
function scorePlacement(
  cells: Uint8Array,
  row: number,
  col: number,
  color: StoneColor
): number {
  let total = 0;
  let openThrees = 0;
  let closedFours = 0;

  for (let a = 0; a < AXES.length; a++) {
    const [dr, dc] = AXES[a];
    let len = 1;
    let openEnds = 0;

    // Forward
    let r = row + dr;
    let c = col + dc;
    while (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      cells[r * BOARD_SIZE + c] === color
    ) {
      len++;
      r += dr;
      c += dc;
    }
    if (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      cells[r * BOARD_SIZE + c] === 0
    ) {
      openEnds++;
    }

    // Backward
    r = row - dr;
    c = col - dc;
    while (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      cells[r * BOARD_SIZE + c] === color
    ) {
      len++;
      r -= dr;
      c -= dc;
    }
    if (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      cells[r * BOARD_SIZE + c] === 0
    ) {
      openEnds++;
    }

    if (len >= 5) return SCORE_FIVE;
    if (len === 4 && openEnds === 1) closedFours++;
    if (len === 3 && openEnds === 2) openThrees++;
    total += patternScore(len, openEnds);
  }

  // Fork bonuses (double-four, four-three, double-three)
  if (closedFours >= 2) total += SCORE_OPEN_FOUR;
  else if (closedFours >= 1 && openThrees >= 1) total += 30_000;
  else if (openThrees >= 2) total += 15_000;

  return total;
}

/**
 * Generates candidate empty cell indices within Chebyshev distance 2 of existing stones.
 */
function getCandidateIndices(cells: Uint8Array): number[] {
  const seen = new Uint8Array(TOTAL);
  const candidates: number[] = [];

  for (let i = 0; i < TOTAL; i++) {
    if (cells[i] === 0) continue;
    const r = Math.floor(i / BOARD_SIZE);
    const c = i - r * BOARD_SIZE;
    const rMin = Math.max(0, r - 2);
    const rMax = Math.min(BOARD_SIZE - 1, r + 2);
    const cMin = Math.max(0, c - 2);
    const cMax = Math.min(BOARD_SIZE - 1, c + 2);

    for (let nr = rMin; nr <= rMax; nr++) {
      const base = nr * BOARD_SIZE;
      for (let nc = cMin; nc <= cMax; nc++) {
        const ni = base + nc;
        if (cells[ni] === 0 && seen[ni] === 0) {
          seen[ni] = 1;
          candidates.push(ni);
        }
      }
    }
  }

  return candidates;
}

interface ScoredCandidate {
  idx: number;
  row: number;
  col: number;
  attack: number;
  defense: number;
  combined: number;
}

function rankCandidates(
  cells: Uint8Array,
  candidates: number[],
  color: StoneColor
): ScoredCandidate[] {
  const opp = oppOf(color);
  const scored: ScoredCandidate[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const idx = candidates[i];
    const row = Math.floor(idx / BOARD_SIZE);
    const col = idx - row * BOARD_SIZE;
    const attack = scorePlacement(cells, row, col, color);
    const defense = scorePlacement(cells, row, col, opp);
    const centerBias =
      (14 - (Math.abs(row - CENTER) + Math.abs(col - CENTER))) * 3;
    const combined = attack * 1.05 + defense + centerBias;
    scored.push({ idx, row, col, attack, defense, combined });
  }

  scored.sort((a, b) => b.combined - a.combined);
  return scored;
}

/**
 * Fast global static evaluation from `color`'s perspective by scanning contiguous runs.
 */
function evaluateBoard(cells: Uint8Array, color: StoneColor): number {
  const opp = oppOf(color);
  let score = 0;

  for (let a = 0; a < AXES.length; a++) {
    const [dr, dc] = AXES[a];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const v = cells[r * BOARD_SIZE + c];
        if (v === 0) continue;

        // Only start counting at the beginning of a run along this axis.
        const pr = r - dr;
        const pc = c - dc;
        if (
          pr >= 0 &&
          pr < BOARD_SIZE &&
          pc >= 0 &&
          pc < BOARD_SIZE &&
          cells[pr * BOARD_SIZE + pc] === v
        ) {
          continue;
        }

        let len = 1;
        let nr = r + dr;
        let nc = c + dc;
        while (
          nr >= 0 &&
          nr < BOARD_SIZE &&
          nc >= 0 &&
          nc < BOARD_SIZE &&
          cells[nr * BOARD_SIZE + nc] === v
        ) {
          len++;
          nr += dr;
          nc += dc;
        }

        let openEnds = 0;
        if (
          pr >= 0 &&
          pr < BOARD_SIZE &&
          pc >= 0 &&
          pc < BOARD_SIZE &&
          cells[pr * BOARD_SIZE + pc] === 0
        ) {
          openEnds++;
        }
        if (
          nr >= 0 &&
          nr < BOARD_SIZE &&
          nc >= 0 &&
          nc < BOARD_SIZE &&
          cells[nr * BOARD_SIZE + nc] === 0
        ) {
          openEnds++;
        }

        const pts = patternScore(len, openEnds);
        if (v === color) score += pts;
        else if (v === opp) score -= pts * 1.1;
      }
    }
  }

  return score;
}

function resolveColor(view: GomokuView, playerId: string): StoneColor {
  const idx = view.players.findIndex((p) => p.id === playerId);
  if (idx === 0) return 1;
  if (idx === 1) return 2;
  return view.currentSeat === 0 ? 1 : 2;
}

export const ai: GameAI<GomokuView, GomokuAction> = {
  chooseAction(
    view: GomokuView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: GomokuAction[]
  ): GomokuAction {
    if (legalActions.length === 0) {
      throw new Error("Gomoku AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const actionByIdx = new Map<number, GomokuAction>();
    for (const action of legalActions) {
      if (action.type === "place") {
        actionByIdx.set(action.row * BOARD_SIZE + action.col, action);
      }
    }

    const { cells, stoneCount } = toFlat(view.board);
    if (stoneCount === 0) {
      return actionByIdx.get(CENTER * BOARD_SIZE + CENTER) ?? legalActions[0];
    }

    const color = resolveColor(view, playerId);
    const opp = oppOf(color);

    const rawCandidates = getCandidateIndices(cells).filter((idx) =>
      actionByIdx.has(idx)
    );
    const candidateIndices =
      rawCandidates.length > 0
        ? rawCandidates
        : Array.from(actionByIdx.keys());

    const ranked = rankCandidates(cells, candidateIndices, color);
    if (ranked.length === 0) {
      return legalActions[0];
    }

    const winMove = ranked.find((c) => c.attack >= SCORE_FIVE);
    const blockMove = ranked.find((c) => c.defense >= SCORE_FIVE);

    if (difficulty === "easy") {
      if (winMove && Math.random() < 0.8) {
        return actionByIdx.get(winMove.idx) ?? legalActions[0];
      }
      if (blockMove && Math.random() < 0.55) {
        return actionByIdx.get(blockMove.idx) ?? legalActions[0];
      }
      const poolSize =
        Math.random() < 0.2
          ? Math.min(12, ranked.length)
          : Math.min(5, ranked.length);
      const pick = ranked[Math.floor(Math.random() * poolSize)];
      return actionByIdx.get(pick.idx) ?? legalActions[0];
    }

    // Immediate win & immediate block shortcuts for medium and hard
    if (winMove) {
      return actionByIdx.get(winMove.idx) ?? legalActions[0];
    }
    if (blockMove) {
      return actionByIdx.get(blockMove.idx) ?? legalActions[0];
    }

    if (difficulty === "medium") {
      // Slight tie-break variety among near-equal top candidates
      const topScore = ranked[0].combined;
      const close = ranked.filter((c) => c.combined >= topScore - 5);
      const pick = close[Math.floor(Math.random() * Math.min(close.length, 3))];
      return actionByIdx.get(pick.idx) ?? legalActions[0];
    }

    // Hard: 2-ply minimax over top 12 candidates with alpha-beta pruning
    const topMine = ranked.slice(0, 12);
    let bestIdx = topMine[0].idx;
    let bestVal = -Infinity;

    for (let i = 0; i < topMine.length; i++) {
      const move = topMine[i];
      cells[move.idx] = color;

      const replyRaw = getCandidateIndices(cells);
      if (replyRaw.length === 0) {
        cells[move.idx] = 0;
        const drawVal = 0;
        if (drawVal > bestVal) {
          bestVal = drawVal;
          bestIdx = move.idx;
        }
        continue;
      }

      const replyRanked = rankCandidates(cells, replyRaw, opp).slice(0, 12);
      let worstForMe = Infinity;

      for (let j = 0; j < replyRanked.length; j++) {
        const reply = replyRanked[j];
        let val: number;
        if (reply.attack >= SCORE_FIVE) {
          val = -SCORE_FIVE * 1.1;
        } else {
          cells[reply.idx] = opp;
          val = evaluateBoard(cells, color);
          cells[reply.idx] = 0;
        }
        if (val < worstForMe) {
          worstForMe = val;
        }
        if (worstForMe <= bestVal) {
          break; // beta cutoff
        }
      }

      cells[move.idx] = 0;

      if (worstForMe > bestVal) {
        bestVal = worstForMe;
        bestIdx = move.idx;
      }
    }

    return actionByIdx.get(bestIdx) ?? legalActions[0];
  },
};
