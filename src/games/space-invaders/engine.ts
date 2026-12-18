import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "space-invaders",
  "Arrows/AD or drag to move • Space/W/↑ to fire • P pause"
);
