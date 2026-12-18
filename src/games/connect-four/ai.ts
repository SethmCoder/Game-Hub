import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { COLS, ROWS } from "./engine";
import type {
  ConnectFourAction,
  ConnectFourView,
  DiscColor,
} from "./types";

const MOVE_ORDER: readonly number[] = [3, 2, 4, 1, 5, 0, 6];
const CENTER_COL = 3;
const TOTAL_CELLS = ROWS * COLS;

const WIN_SCORE = 100_000;
const MATE_THRESHOLD = 90_000;
const INF = 1_000_000_000;

const MEDIUM_NODE_CAP = 50_000;
const HARD_NODE_CAP = 80_000;
const EASY_NOISE = 18;

type TTFlag = "exact" | "lower" | "upper";

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
}

interface SearchContext {
  cells: Uint8Array;
  heights: Int8Array;
  tt: Map<string, TTEntry>;
  nodes: number;
  nodeCap: number;
  aborted: boolean;
}

/** Precomputed flat indices for all 69 four-cell windows on a 6×7 board. */
const WINDOWS: Int8Array = (() => {
  const list: number[] = [];
  // Horizontal (24)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      const base = r * COLS + c;
      list.push(base, base + 1, base + 2, base + 3);
    }
  }
  // Vertical (21)
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c < COLS; c++) {
      const base = r * COLS + c;
      list.push(base, base + COLS, base + COLS * 2, base + COLS * 3);
    }
  }
  // Diagonal down-right (12)
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      const base = r * COLS + c;
      const step = COLS + 1;
      list.push(base, base + step, base + step * 2, base + step * 3);
    }
  }
  // Diagonal down-left (12)
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 3; c < COLS; c++) {
      const base = r * COLS + c;
      const step = COLS - 1;
      list.push(base, base + step, base + step * 2, base + step * 3);
    }
  }
  return Int8Array.from(list);
})();

const WINDOW_COUNT = WINDOWS.length / 4;

function opponentOf(color: DiscColor): DiscColor {
  return color === 1 ? 2 : 1;
}

/**
 * Lossless compact string key for a 42-cell board plus side to move.
 * Packs 14 cells (28 bits) into each of 3 small positive integers, plus 1 bit for `color`.
 */
function encodeKey(cells: Uint8Array, color: DiscColor): string {
  let a = 0;
  let b = 0;
  let c = color === 1 ? 1 : 0;
  for (let i = 0; i < 14; i++) {
    a = (a << 2) | cells[i];
    b = (b << 2) | cells[i + 14];
    c = (c << 2) | cells[i + 28];
  }
  return `${a.toString(36)}:${b.toString(36)}:${c.toString(36)}`;
}

function hasFourAt(
  cells: Uint8Array,
  row: number,
  col: number,
  color: DiscColor
): boolean {
  // Horizontal
  let count = 1;
  for (let c = col - 1; c >= 0 && cells[row * COLS + c] === color; c--) count++;
  for (let c = col + 1; c < COLS && cells[row * COLS + c] === color; c++) count++;
  if (count >= 4) return true;

  // Vertical
  count = 1;
  for (let r = row + 1; r < ROWS && cells[r * COLS + col] === color; r++) count++;
  for (let r = row - 1; r >= 0 && cells[r * COLS + col] === color; r--) count++;
  if (count >= 4) return true;

  // Diagonal down-right
  count = 1;
  for (
    let r = row - 1, c = col - 1;
    r >= 0 && c >= 0 && cells[r * COLS + c] === color;
    r--, c--
  ) {
    count++;
  }
  for (
    let r = row + 1, c = col + 1;
    r < ROWS && c < COLS && cells[r * COLS + c] === color;
    r++, c++
  ) {
    count++;
  }
  if (count >= 4) return true;

  // Diagonal down-left
  count = 1;
  for (
    let r = row - 1, c = col + 1;
    r >= 0 && c < COLS && cells[r * COLS + c] === color;
    r--, c++
  ) {
    count++;
  }
  for (
    let r = row + 1, c = col - 1;
    r < ROWS && c >= 0 && cells[r * COLS + c] === color;
    r++, c--
  ) {
    count++;
  }
  return count >= 4;
}

function evaluateBoard(cells: Uint8Array, color: DiscColor): number {
  const opp = opponentOf(color);
  let score = 0;

  // Center column preference
  for (let r = 0; r < ROWS; r++) {
    const cell = cells[r * COLS + CENTER_COL];
    if (cell === color) score += 4;
    else if (cell === opp) score -= 4;
  }

  // Score all 69 four-cell windows
  for (let w = 0; w < WINDOW_COUNT; w++) {
    const offset = w * 4;
    let mine = 0;
    let theirs = 0;
    let empty = 0;

    for (let k = 0; k < 4; k++) {
      const cell = cells[WINDOWS[offset + k]];
      if (cell === color) mine++;
      else if (cell === opp) theirs++;
      else empty++;
    }

    if (mine === 4) {
      return WIN_SCORE;
    }
    if (theirs === 4) {
      return -WIN_SCORE;
    }
    if (mine === 3 && empty === 1) {
      score += 12;
    } else if (mine === 2 && empty === 2) {
      score += 3;
    } else if (theirs === 3 && empty === 1) {
      score -= 16;
    }
  }

  return score;
}

function toTTScore(score: number, ply: number): number {
  if (score > MATE_THRESHOLD) return score + ply;
  if (score < -MATE_THRESHOLD) return score - ply;
  return score;
}

function fromTTScore(score: number, ply: number): number {
  if (score > MATE_THRESHOLD) return score - ply;
  if (score < -MATE_THRESHOLD) return score + ply;
  return score;
}

function negamax(
  ctx: SearchContext,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  color: DiscColor,
  filledCount: number
): number {
  ctx.nodes++;
  if (ctx.nodes >= ctx.nodeCap) {
    ctx.aborted = true;
    return evaluateBoard(ctx.cells, color);
  }

  if (filledCount >= TOTAL_CELLS) {
    return 0;
  }

  const origAlpha = alpha;
  const key = encodeKey(ctx.cells, color);
  const cached = ctx.tt.get(key);
  if (cached && cached.depth >= depth) {
    const ttScore = fromTTScore(cached.score, ply);
    if (cached.flag === "exact") {
      return ttScore;
    }
    if (cached.flag === "lower") {
      if (ttScore > alpha) alpha = ttScore;
    } else if (cached.flag === "upper") {
      if (ttScore < beta) beta = ttScore;
    }
    if (alpha >= beta) {
      return ttScore;
    }
  }

  if (depth === 0) {
    return evaluateBoard(ctx.cells, color);
  }

  const opp = opponentOf(color);
  let best = -INF;

  for (let i = 0; i < MOVE_ORDER.length; i++) {
    const col = MOVE_ORDER[i];
    const row = ctx.heights[col];
    if (row < 0) continue;

    ctx.cells[row * COLS + col] = color;
    ctx.heights[col] = row - 1;

    let value: number;
    if (hasFourAt(ctx.cells, row, col, color)) {
      value = WIN_SCORE - ply - 1;
    } else {
      value = -negamax(
        ctx,
        depth - 1,
        ply + 1,
        -beta,
        -alpha,
        opp,
        filledCount + 1
      );
    }

    ctx.heights[col] = row;
    ctx.cells[row * COLS + col] = 0;

    if (ctx.aborted) {
      return best === -INF ? evaluateBoard(ctx.cells, color) : best;
    }

    if (value > best) {
      best = value;
    }
    if (value > alpha) {
      alpha = value;
    }
    if (alpha >= beta) {
      break;
    }
  }

  let flag: TTFlag = "exact";
  if (best <= origAlpha) {
    flag = "upper";
  } else if (best >= beta) {
    flag = "lower";
  }
  ctx.tt.set(key, {
    depth,
    score: toTTScore(best, ply),
    flag,
  });

  return best;
}

function buildContext(
  board: readonly (readonly number[])[],
  nodeCap: number
): { ctx: SearchContext; filledCount: number } {
  const cells = new Uint8Array(TOTAL_CELLS);
  const heights = new Int8Array(COLS);
  heights.fill(-1);
  let filledCount = 0;

  for (let r = 0; r < ROWS; r++) {
    const row = board[r];
    for (let c = 0; c < COLS; c++) {
      const val = row?.[c] ?? 0;
      const clamped = val === 1 || val === 2 ? val : 0;
      cells[r * COLS + c] = clamped;
      if (clamped !== 0) {
        filledCount++;
      } else {
        heights[c] = r;
      }
    }
  }

  return {
    ctx: {
      cells,
      heights,
      tt: new Map<string, TTEntry>(),
      nodes: 0,
      nodeCap,
      aborted: false,
    },
    filledCount,
  };
}

function findImmediateWinningCols(
  ctx: SearchContext,
  orderedCols: readonly number[],
  color: DiscColor
): number[] {
  const winners: number[] = [];
  for (const col of orderedCols) {
    const row = ctx.heights[col];
    if (row < 0) continue;
    ctx.cells[row * COLS + col] = color;
    if (hasFourAt(ctx.cells, row, col, color)) {
      winners.push(col);
    }
    ctx.cells[row * COLS + col] = 0;
  }
  return winners;
}

function searchRoot(
  ctx: SearchContext,
  orderedCols: readonly number[],
  depth: number,
  aiColor: DiscColor,
  filledCount: number
): { bestCol: number; bestScore: number; completed: boolean } {
  const opp = opponentOf(aiColor);
  let bestCol = orderedCols[0];
  let bestScore = -INF;
  let alpha = -INF;
  const beta = INF;

  for (const col of orderedCols) {
    const row = ctx.heights[col];
    if (row < 0) continue;

    ctx.cells[row * COLS + col] = aiColor;
    ctx.heights[col] = row - 1;

    let score: number;
    if (hasFourAt(ctx.cells, row, col, aiColor)) {
      score = WIN_SCORE;
    } else if (depth <= 1) {
      score = -evaluateBoard(ctx.cells, opp);
    } else {
      score = -negamax(
        ctx,
        depth - 1,
        1,
        -beta,
        -alpha,
        opp,
        filledCount + 1
      );
    }

    ctx.heights[col] = row;
    ctx.cells[row * COLS + col] = 0;

    if (ctx.aborted) {
      return { bestCol, bestScore, completed: false };
    }

    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (bestScore >= WIN_SCORE - 1) {
      break;
    }
  }

  return { bestCol, bestScore, completed: true };
}

function resolveAIColor(view: ConnectFourView, playerId: string): DiscColor {
  const idx = view.players.findIndex((p) => p.id === playerId);
  if (idx === 0) return 1;
  if (idx === 1) return 2;
  return view.currentSeat === 0 ? 1 : 2;
}

function pickEasyCol(
  ctx: SearchContext,
  orderedCols: readonly number[],
  aiColor: DiscColor,
  filledCount: number
): number {
  const opp = opponentOf(aiColor);
  const myWins = findImmediateWinningCols(ctx, orderedCols, aiColor);
  if (myWins.length > 0 && Math.random() < 0.85) {
    return myWins[0];
  }

  const oppWins = findImmediateWinningCols(ctx, orderedCols, opp);
  const shouldBlock = oppWins.length > 0 && Math.random() < 0.5;
  if (shouldBlock) {
    return oppWins[0];
  }

  const candidates =
    oppWins.length > 0 && oppWins.length < orderedCols.length
      ? orderedCols.filter((c) => !oppWins.includes(c))
      : orderedCols;

  let bestCol = candidates[0];
  let bestScore = -INF;

  for (const col of candidates) {
    const row = ctx.heights[col];
    if (row < 0) continue;

    ctx.cells[row * COLS + col] = aiColor;
    ctx.heights[col] = row - 1;

    const rawScore = hasFourAt(ctx.cells, row, col, aiColor)
      ? WIN_SCORE
      : -negamax(ctx, 1, 1, -INF, INF, opp, filledCount + 1);

    ctx.heights[col] = row;
    ctx.cells[row * COLS + col] = 0;

    const noisyScore = rawScore + (Math.random() * 2 - 1) * EASY_NOISE;
    if (noisyScore > bestScore) {
      bestScore = noisyScore;
      bestCol = col;
    }
  }

  return bestCol;
}

function pickSearchCol(
  view: ConnectFourView,
  orderedCols: readonly number[],
  aiColor: DiscColor,
  difficulty: Exclude<AIDifficulty, "easy">
): number {
  const maxDepth = difficulty === "hard" ? 8 : 5;
  const nodeCap = difficulty === "hard" ? HARD_NODE_CAP : MEDIUM_NODE_CAP;
  const { ctx, filledCount } = buildContext(view.board, nodeCap);

  // Immediate win shortcut
  const myWins = findImmediateWinningCols(ctx, orderedCols, aiColor);
  if (myWins.length > 0) {
    return myWins[0];
  }

  // Immediate block shortcut
  const oppWins = findImmediateWinningCols(ctx, orderedCols, opponentOf(aiColor));
  if (oppWins.length > 0) {
    return oppWins[0];
  }

  let bestCol = orderedCols[0];

  if (difficulty === "hard") {
    // Iterative deepening up to depth 8 warms the transposition table and keeps a
    // complete best move if the 80,000-node cap is reached mid-iteration.
    for (let d = 2; d <= maxDepth; d++) {
      const res = searchRoot(ctx, orderedCols, d, aiColor, filledCount);
      if (res.completed) {
        bestCol = res.bestCol;
        if (Math.abs(res.bestScore) >= MATE_THRESHOLD) {
          break;
        }
      } else {
        break;
      }
    }
  } else {
    const res = searchRoot(ctx, orderedCols, maxDepth, aiColor, filledCount);
    bestCol = res.bestCol;
  }

  return bestCol;
}

export const ai: GameAI<ConnectFourView, ConnectFourAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("Connect Four AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const actionByCol = new Map<number, ConnectFourAction>();
    for (const action of legalActions) {
      if (action.type === "drop") {
        actionByCol.set(action.col, action);
      }
    }

    const orderedCols = MOVE_ORDER.filter((col) => actionByCol.has(col));
    if (orderedCols.length === 0) {
      return legalActions[0];
    }

    const aiColor = resolveAIColor(view, playerId);

    let chosenCol: number;
    if (difficulty === "easy") {
      const { ctx, filledCount } = buildContext(view.board, 20_000);
      chosenCol = pickEasyCol(ctx, orderedCols, aiColor, filledCount);
    } else {
      chosenCol = pickSearchCol(view, orderedCols, aiColor, difficulty);
    }

    return actionByCol.get(chosenCol) ?? legalActions[0];
  },
};
