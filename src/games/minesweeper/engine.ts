import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "minesweeper",
  "Reveal all safe tiles without hitting a mine"
);
