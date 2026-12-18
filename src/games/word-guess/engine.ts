import { createArcadeEngine } from "@/lib/game-engine/arcade";

export const engine = createArcadeEngine(
  "word-guess",
  "Guess the 5-letter word in 6 tries"
);
