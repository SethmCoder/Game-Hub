import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "pong",
  "First to win score takes the match • Space to pause"
);
