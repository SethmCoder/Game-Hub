export type SudokuDifficulty = "easy" | "medium" | "hard" | "expert";

export interface SudokuDifficultyConfig {
  id: SudokuDifficulty;
  label: string;
  targetClues: number;
  baseScore: number;
}

export const SUDOKU_DIFFICULTIES: Record<SudokuDifficulty, SudokuDifficultyConfig> = {
  easy: { id: "easy", label: "Easy", targetClues: 42, baseScore: 1000 },
  medium: { id: "medium", label: "Medium", targetClues: 34, baseScore: 2000 },
  hard: { id: "hard", label: "Hard", targetClues: 27, baseScore: 3500 },
  expert: { id: "expert", label: "Expert", targetClues: 23, baseScore: 5000 },
};

export const SUDOKU_DIFFICULTY_LIST: SudokuDifficulty[] = ["easy", "medium", "hard", "expert"];

export interface SudokuPuzzle {
  difficulty: SudokuDifficulty;
  /** 81-length array; 0 means empty, 1..9 is a given clue */
  givens: number[];
  /** 81-length array; complete valid solution 1..9 */
  solution: number[];
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function boxIndex(row: number, col: number): number {
  return Math.floor(row / 3) * 3 + Math.floor(col / 3);
}

export function isPeer(a: number, b: number): boolean {
  if (a === b) return false;
  const ra = Math.floor(a / 9);
  const ca = a % 9;
  const rb = Math.floor(b / 9);
  const cb = b % 9;
  return ra === rb || ca === cb || boxIndex(ra, ca) === boxIndex(rb, cb);
}

function popcount9(mask: number): number {
  let m = mask;
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
}

const ALL_DIGITS = 0b1111111110; // bits 1..9

/**
 * Counts solutions up to `limit` using bitmasks + MRV (minimum remaining values).
 * Returns -1 only if the initial board already violates a Sudoku constraint.
 */
export function countSolutions(grid: readonly number[], limit = 2): number {
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);
  const board = new Int32Array(81);

  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    board[i] = v;
    if (v === 0) continue;
    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = boxIndex(r, c);
    const bit = 1 << v;
    if ((rowMask[r] | colMask[c] | boxMask[b]) & bit) return 0;
    rowMask[r] |= bit;
    colMask[c] |= bit;
    boxMask[b] |= bit;
  }

  let count = 0;

  function dfs(): void {
    if (count >= limit) return;

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = boxIndex(r, c);
      const avail = ALL_DIGITS & ~(rowMask[r] | colMask[c] | boxMask[b]);
      if (avail === 0) return;
      const pc = popcount9(avail);
      if (pc < bestCount) {
        bestCount = pc;
        bestIdx = i;
        bestMask = avail;
        if (pc === 1) break;
      }
    }

    if (bestIdx === -1) {
      count++;
      return;
    }

    const r = Math.floor(bestIdx / 9);
    const c = bestIdx % 9;
    const b = boxIndex(r, c);
    let m = bestMask;
    while (m) {
      const bit = m & -m;
      m ^= bit;
      board[bestIdx] = Math.clz32(bit) ^ 31;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      dfs();
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
      board[bestIdx] = 0;
      if (count >= limit) return;
    }
  }

  dfs();
  return count;
}

/** Generates a uniformly shuffled complete valid 9x9 Sudoku solution. */
export function generateCompleteBoard(rng: () => number = Math.random): number[] {
  const board = new Array<number>(81).fill(0);
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);

  // Seed the three independent diagonal 3x3 boxes first for instant solving
  for (let band = 0; band < 3; band++) {
    const digits = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    let k = 0;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        const r = band * 3 + dr;
        const c = band * 3 + dc;
        const v = digits[k++];
        const bit = 1 << v;
        board[r * 9 + c] = v;
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[boxIndex(r, c)] |= bit;
      }
    }
  }

  function fill(): boolean {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = boxIndex(r, c);
      const avail = ALL_DIGITS & ~(rowMask[r] | colMask[c] | boxMask[b]);
      if (avail === 0) return false;
      const pc = popcount9(avail);
      if (pc < bestCount) {
        bestCount = pc;
        bestIdx = i;
        bestMask = avail;
        if (pc === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = Math.floor(bestIdx / 9);
    const c = bestIdx % 9;
    const b = boxIndex(r, c);
    const candidates: number[] = [];
    for (let d = 1; d <= 9; d++) {
      if (bestMask & (1 << d)) candidates.push(d);
    }
    shuffleInPlace(candidates, rng);

    for (const d of candidates) {
      const bit = 1 << d;
      board[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (fill()) return true;
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
      board[bestIdx] = 0;
    }
    return false;
  }

  fill();
  return board;
}

/**
 * Generates a Sudoku puzzle guaranteed to have a single unique solution.
 */
export function generateSudokuPuzzle(
  difficulty: SudokuDifficulty,
  rng: () => number = Math.random
): SudokuPuzzle {
  const targetClues = SUDOKU_DIFFICULTIES[difficulty].targetClues;
  const solution = generateCompleteBoard(rng);
  const givens = solution.slice();
  const order = shuffleInPlace(
    Array.from({ length: 81 }, (_, i) => i),
    rng
  );

  let clues = 81;
  for (const idx of order) {
    if (clues <= targetClues) break;
    const backup = givens[idx];
    givens[idx] = 0;
    if (countSolutions(givens, 2) !== 1) {
      givens[idx] = backup;
    } else {
      clues--;
    }
  }

  return { difficulty, givens, solution };
}

/** Returns indices of all cells participating in a duplicate row/col/box value. */
export function findConflicts(values: readonly number[]): Set<number> {
  const conflicts = new Set<number>();
  for (let i = 0; i < 81; i++) {
    const v = values[i];
    if (v === 0) continue;
    for (let j = i + 1; j < 81; j++) {
      if (values[j] === v && isPeer(i, j)) {
        conflicts.add(i);
        conflicts.add(j);
      }
    }
  }
  return conflicts;
}

/** Checks whether the board is a complete, valid Sudoku grid. */
export function isValidSolution(values: readonly number[]): boolean {
  if (values.length !== 81) return false;
  for (let i = 0; i < 81; i++) {
    if (values[i] < 1 || values[i] > 9) return false;
  }
  return findConflicts(values).size === 0;
}

export function calculateSudokuScore(
  difficulty: SudokuDifficulty,
  elapsedSec: number,
  mistakes: number,
  hintsUsed: number
): number {
  const base = SUDOKU_DIFFICULTIES[difficulty].baseScore;
  const speedBonus = Math.max(0, 1200 - elapsedSec * 2);
  const penalty = mistakes * 250 + hintsUsed * 300;
  return Math.max(250, Math.round(base + speedBonus - penalty));
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
