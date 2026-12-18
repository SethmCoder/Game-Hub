import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "snake",
  "Use Arrow keys or WASD to steer • Space to pause"
);
