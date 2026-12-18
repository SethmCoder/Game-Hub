import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type MancalaPhase = "playing" | "finished";

export interface MancalaConfig {
  stonesPerPit?: number;
  [key: string]: unknown;
}

export interface MancalaLastMove {
  seat: 0 | 1;
  pit: number;
  stonesSown: number;
  endPit: number;
  extraTurn: boolean;
  captured: number;
  capturedFrom: number | null;
  touchedPits: number[];
}

export interface MancalaState {
  players: SeatConfig[];
  /**
   * Length 14:
   * - 0..5: Seat 0 pits (left-to-right from Seat 0's side)
   * - 6: Seat 0 store (Kalah)
   * - 7..12: Seat 1 pits (left-to-right from Seat 1's side)
   * - 13: Seat 1 store (Kalah)
   */
  pits: number[];
  stonesPerPit: number;
  currentSeat: 0 | 1;
  lastMove: MancalaLastMove | null;
  moveCount: number;
  phase: MancalaPhase;
  statusText: string;
  result: GameResult | null;
}

export interface MancalaView extends BaseGameView {
  slug: "mancala";
  pits: number[];
  stonesPerPit: number;
  currentSeat: 0 | 1;
  lastMove: MancalaLastMove | null;
  moveCount: number;
  phase: MancalaPhase;
  viewerId: string | null;
}

export interface MancalaAction extends GameAction {
  type: "sow";
  pit: number;
}
