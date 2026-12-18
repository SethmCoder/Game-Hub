import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { BOARD_SIZE, DIRECTIONS } from "./engine";
import type { DiscColor, OthelloAction, OthelloView } from "./types";

const WEIGHTS: readonly number[] = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -40, -5, -5, -5, -5, -40, -20,
  10, -5, 10, 1, 1, 10, -5, 10,
  5, -5, 1, 1, 1, 1, -5, 5,
  5, -5, 1, 1, 1, 1, -5, 5,
  10, -5, 10, 1, 1, 10, -5, 10,
  -20, -40, -5, -5, -5, -5, -40, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];

const CORNERS: readonly [number, number, readonly number[]][] = [
  [0, 0, [1, 8, 9]],
  [0, 7, [6, 14, 15]],
  [7, 0, [48, 49, 57]],
  [7, 7, [54, 55, 62]],
];

const INF = 1_000_000;

function oppOf(color: DiscColor): DiscColor {
  return color === 1 ? 2 : 1;
}

function toFlat(board: readonly (readonly number[])[]): Uint8Array {
  const flat = new Uint8Array(64);
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const v = row[c] ?? 0;
      flat[r * BOARD_SIZE + c] = v === 1 || v === 2 ? v : 0;
    }
  }
  return flat;
}

function collectFlipsFlat(
  cells: Uint8Array,
  idx: number,
  color: DiscColor
): number[] {
  if (cells[idx] !== 0) return [];
  const row = idx >> 3;
  const col = idx & 7;
  const opp = oppOf(color);
  const flips: number[] = [];

  for (let d = 0; d < DIRECTIONS.length; d++) {
    const [dr, dc] = DIRECTIONS[d];
    let r = row + dr;
    let c = col + dc;
    let count = 0;
    while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
      const v = cells[(r << 3) | c];
      if (v === opp) {
        count++;
        r += dr;
        c += dc;
      } else if (v === color && count > 0) {
        let br = row + dr;
        let bc = col + dc;
        for (let k = 0; k < count; k++) {
          flips.push((br << 3) | bc);
          br += dr;
          bc += dc;
        }
        break;
      } else {
        break;
      }
    }
  }
  return flips;
}

function hasAnyMoveFlat(cells: Uint8Array, color: DiscColor): boolean {
  for (let i = 0; i < 64; i++) {
    if (cells[i] === 0 && collectFlipsFlat(cells, i, color).length > 0) {
      return true;
    }
  }
  return false;
}

function countMobilityFlat(cells: Uint8Array, color: DiscColor): number {
  let count = 0;
  for (let i = 0; i < 64; i++) {
    if (cells[i] === 0 && collectFlipsFlat(cells, i, color).length > 0) {
      count++;
    }
  }
  return count;
}

function evaluateFlat(cells: Uint8Array, color: DiscColor): number {
  const opp = oppOf(color);
  let myCount = 0;
  let oppCount = 0;
  let posScore = 0;

  for (let i = 0; i < 64; i++) {
    const v = cells[i];
    if (v === color) {
      myCount++;
      posScore += WEIGHTS[i];
    } else if (v === opp) {
      oppCount++;
      posScore -= WEIGHTS[i];
    }
  }

  // Once a corner is owned, its adjacent squares become safe/valuable instead of risky.
  for (let k = 0; k < CORNERS.length; k++) {
    const [cr, cc, adj] = CORNERS[k];
    const cornerVal = cells[(cr << 3) | cc];
    if (cornerVal === 0) continue;
    const sign = cornerVal === color ? 1 : -1;
    for (let j = 0; j < adj.length; j++) {
      const ai = adj[j];
      if (cells[ai] === cornerVal) {
        posScore += sign * (12 - WEIGHTS[ai]);
      }
    }
  }

  const empty = 64 - myCount - oppCount;
  if (empty === 0) {
    return (myCount - oppCount) * 1000;
  }

  const myMob = countMobilityFlat(cells, color);
  const oppMob = countMobilityFlat(cells, opp);
  const mobScore = (myMob - oppMob) * 10;

  // Shift weight toward disc count late in the game.
  const discWeight = empty <= 12 ? 12 : empty <= 24 ? 2 : 0;
  return posScore + mobScore + (myCount - oppCount) * discWeight;
}

function negamax(
  cells: Uint8Array,
  depth: number,
  alpha: number,
  beta: number,
  color: DiscColor,
  prevPassed: boolean
): number {
  if (depth === 0) {
    return evaluateFlat(cells, color);
  }

  const opp = oppOf(color);
  let best = -INF;
  let foundMove = false;

  for (let i = 0; i < 64; i++) {
    if (cells[i] !== 0) continue;
    const flips = collectFlipsFlat(cells, i, color);
    if (flips.length === 0) continue;
    foundMove = true;

    cells[i] = color;
    for (let k = 0; k < flips.length; k++) {
      cells[flips[k]] = color;
    }

    const score = -negamax(cells, depth - 1, -beta, -alpha, opp, false);

    cells[i] = 0;
    for (let k = 0; k < flips.length; k++) {
      cells[flips[k]] = opp;
    }

    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  if (!foundMove) {
    if (prevPassed || !hasAnyMoveFlat(cells, opp)) {
      let diff = 0;
      for (let i = 0; i < 64; i++) {
        if (cells[i] === color) diff++;
        else if (cells[i] === opp) diff--;
      }
      return diff * 1000;
    }
    return -negamax(cells, depth - 1, -beta, -alpha, opp, true);
  }

  return best;
}

function isCorner(row: number, col: number): boolean {
  return (row === 0 || row === 7) && (col === 0 || col === 7);
}

function resolveColor(view: OthelloView, playerId: string): DiscColor {
  const idx = view.players.findIndex((p) => p.id === playerId);
  if (idx === 0) return 1;
  if (idx === 1) return 2;
  return view.currentSeat === 0 ? 1 : 2;
}

function pickEasy(legalActions: OthelloAction[]): OthelloAction {
  const corners = legalActions.filter((a) => isCorner(a.row, a.col));
  if (corners.length > 0 && Math.random() < 0.7) {
    return corners[Math.floor(Math.random() * corners.length)];
  }
  return legalActions[Math.floor(Math.random() * legalActions.length)];
}

function pickMedium(
  cells: Uint8Array,
  color: DiscColor,
  legalActions: OthelloAction[]
): OthelloAction {
  let bestAction = legalActions[0];
  let bestScore = -INF;

  for (const action of legalActions) {
    const idx = (action.row << 3) | action.col;
    const flips = collectFlipsFlat(cells, idx, color);
    const score = WEIGHTS[idx] + flips.length * 4 + Math.random() * 1.5;
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }
  return bestAction;
}

function pickHard(
  cells: Uint8Array,
  color: DiscColor,
  legalActions: OthelloAction[]
): OthelloAction {
  const opp = oppOf(color);
  // Order root moves by positional weight for faster alpha-beta pruning.
  const ordered = [...legalActions].sort(
    (a, b) =>
      WEIGHTS[(b.row << 3) | b.col] - WEIGHTS[(a.row << 3) | a.col]
  );

  let bestAction = ordered[0];
  let bestScore = -INF;
  let alpha = -INF;
  const beta = INF;

  for (const action of ordered) {
    const idx = (action.row << 3) | action.col;
    const flips = collectFlipsFlat(cells, idx, color);
    if (flips.length === 0) continue;

    cells[idx] = color;
    for (let k = 0; k < flips.length; k++) {
      cells[flips[k]] = color;
    }

    const score = -negamax(cells, 2, -beta, -alpha, opp, false);

    cells[idx] = 0;
    for (let k = 0; k < flips.length; k++) {
      cells[flips[k]] = opp;
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
    if (score > alpha) alpha = score;
  }

  return bestAction;
}

export const ai: GameAI<OthelloView, OthelloAction> = {
  chooseAction(
    view: OthelloView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: OthelloAction[]
  ): OthelloAction {
    if (legalActions.length === 0) {
      throw new Error("Othello AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    if (difficulty === "easy") {
      return pickEasy(legalActions);
    }

    const color = resolveColor(view, playerId);
    const cells = toFlat(view.board);

    if (difficulty === "medium") {
      return pickMedium(cells, color, legalActions);
    }

    return pickHard(cells, color, legalActions);
  },
};
