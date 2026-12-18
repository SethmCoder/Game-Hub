import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "tetris",
  "Arrows/WASD to move & rotate • Space hard drop • C hold • P pause"
);
