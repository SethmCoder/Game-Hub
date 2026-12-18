import type { BaseGameView, GameResult, SeatConfig } from "@/lib/game-engine/types";

export const BOARD_CELL_COUNT = 121;
export const MARBLES_PER_PLAYER = 10;

export type CornerIndex = 0 | 1 | 2 | 3 | 4 | 5;

export const AXIAL_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
] as const;

export interface AxialCoord {
  q: number;
  r: number;
  s: number;
  key: string;
  corner: CornerIndex | -1;
}

export type ChineseCheckersPhase = "playing" | "finished";
export type ChineseCheckersConfig = Record<string, unknown>;

export interface ChineseCheckersLastMove {
  playerId: string;
  seatIndex: number;
  from: string;
  to: string;
  path: string[];
  isJump: boolean;
  turnNumber: number;
}

export interface ChineseCheckersState {
  slug: "chinese-checkers";
  seed: string;
  players: SeatConfig[];
  phase: ChineseCheckersPhase;
  currentPlayerIndex: number;
  /** Maps "q,r" -> -1 (empty) or seatIndex */
  board: Record<string, number>;
  /** Home corner index (0..5) keyed by playerId */
  homeCorners: Record<string, CornerIndex>;
  turnNumber: number;
  lastMove: ChineseCheckersLastMove | null;
  result: GameResult | null;
}

export type ChineseCheckersAction = {
  type: "move";
  from: string;
  to: string;
};

export interface ChineseCheckersView extends BaseGameView {
  slug: "chinese-checkers";
  phase: ChineseCheckersPhase;
  board: Record<string, number>;
  homeCorners: Record<string, CornerIndex>;
  goalCorners: Record<string, CornerIndex>;
  goalCounts: Record<string, number>;
  lastMove: ChineseCheckersLastMove | null;
  scores: Record<string, number>;
}
