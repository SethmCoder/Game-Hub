import { describe, expect, it } from "vitest";
import {
  SUDOKU_DIFFICULTIES,
  SUDOKU_DIFFICULTY_LIST,
  calculateSudokuScore,
  countSolutions,
  createSeededRng,
  findConflicts,
  formatDuration,
  generateCompleteBoard,
  generateSudokuPuzzle,
  isValidSolution,
} from "../sudoku/generator";

describe("Sudoku Generator & Helpers", () => {
  it("generates a valid complete 9x9 board", () => {
    const board = generateCompleteBoard(createSeededRng(42));
    expect(board).toHaveLength(81);
    expect(isValidSolution(board)).toBe(true);
    expect(countSolutions(board, 2)).toBe(1);
  });

  it("generates uniquely solvable puzzles across all 4 difficulties", () => {
    for (let i = 0; i < SUDOKU_DIFFICULTY_LIST.length; i++) {
      const diff = SUDOKU_DIFFICULTY_LIST[i];
      const puzzle = generateSudokuPuzzle(diff, createSeededRng(1000 + i * 77));
      expect(isValidSolution(puzzle.solution)).toBe(true);

      const clues = puzzle.givens.filter((v) => v !== 0).length;
      expect(clues).toBeGreaterThanOrEqual(SUDOKU_DIFFICULTIES[diff].targetClues);
      expect(clues).toBeLessThanOrEqual(SUDOKU_DIFFICULTIES[diff].targetClues + 4);

      // Every given matches the solution
      for (let k = 0; k < 81; k++) {
        if (puzzle.givens[k] !== 0) {
          expect(puzzle.givens[k]).toBe(puzzle.solution[k]);
        }
      }

      // Guaranteed unique solution
      expect(countSolutions(puzzle.givens, 2)).toBe(1);
    }
  });

  it("detects row, column, and 3x3 box conflicts accurately", () => {
    const grid = new Array<number>(81).fill(0);
    grid[0] = 5;
    grid[8] = 5; // same row
    grid[18] = 5; // same column
    grid[10] = 5; // same 3x3 box
    grid[40] = 5; // safe center cell
    const conflicts = findConflicts(grid);
    expect(conflicts.has(0)).toBe(true);
    expect(conflicts.has(8)).toBe(true);
    expect(conflicts.has(18)).toBe(true);
    expect(conflicts.has(10)).toBe(true);
    expect(conflicts.has(40)).toBe(false);
  });

  it("scores higher difficulties & faster times higher and formats durations", () => {
    const fastExpert = calculateSudokuScore("expert", 120, 0, 0);
    const slowEasy = calculateSudokuScore("easy", 500, 2, 2);
    expect(fastExpert).toBeGreaterThan(slowEasy);
    expect(calculateSudokuScore("easy", 9999, 3, 3)).toBe(250);
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(65)).toBe("01:05");
  });
});
