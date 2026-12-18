import type { BaseGameView, GameResult, SeatConfig } from "@/lib/game-engine/types";

export const MAX_PIP = 6;

export interface DominoTile {
  id: string;
  a: number;
  b: number;
}

export type DominoEnd = "left" | "right";
export type DominoPhase = "playing" | "finished";
export type DominoConfig = Record<string, unknown>;

export type DominoLastMove =
  | {
      type: "play";
      playerId: string;
      tile: DominoTile;
      end: DominoEnd;
      turnNumber: number;
    }
  | {
      type: "draw";
      playerId: string;
      turnNumber: number;
    }
  | {
      type: "pass";
      playerId: string;
      turnNumber: number;
    };

export interface DominoState {
  slug: "dominoes";
  seed: string;
  players: SeatConfig[];
  phase: DominoPhase;
  currentPlayerIndex: number;
  hands: Record<string, DominoTile[]>;
  boneyard: DominoTile[];
  chain: DominoTile[];
  consecutivePasses: number;
  turnNumber: number;
  lastMove: DominoLastMove | null;
  result: GameResult | null;
}

export type DominoAction =
  | { type: "play"; tileId: string; end: DominoEnd }
  | { type: "draw" }
  | { type: "pass" };

export interface DominoView extends BaseGameView {
  slug: "dominoes";
  phase: DominoPhase;
  chain: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  myPlayerId: string | null;
  myHand: DominoTile[];
  handCounts: Record<string, number>;
  boneyardCount: number;
  consecutivePasses: number;
  lastMove: DominoLastMove | null;
  revealedHands: Record<string, DominoTile[]> | null;
  pipCounts: Record<string, number> | null;
  scores: Record<string, number>;
}
