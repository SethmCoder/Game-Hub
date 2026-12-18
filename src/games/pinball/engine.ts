import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "pinball",
  "Hold Space to launch • A/D or ←/→ for flippers"
);
