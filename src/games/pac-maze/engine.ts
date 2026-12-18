import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "pac-maze",
  "Arrow keys or WASD to navigate • P to pause"
);
