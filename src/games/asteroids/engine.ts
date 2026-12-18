import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "asteroids",
  "Arrows/WASD to steer & thrust • Space fire • Shift/H hyperspace • P pause"
);
