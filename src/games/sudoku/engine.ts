import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "sudoku",
  "Fill every row, column & 3×3 box with 1–9"
);
