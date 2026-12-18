import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

/** 1 = Coral (seat 0, moves first), 2 = Amber (seat 1). */
export type DiscColor = 1 | 2;

export type ConnectFourPhase = "playing" | "finished";

export interface ConnectFourLastMove {
  row: number;
  col: number;
  color: DiscColor;
}

export interface ConnectFourState {
  players: SeatConfig[];
  /** 6 rows × 7 cols; row 0 = top, row 5 = bottom; 0 = empty, 1 = coral, 2 = amber. */
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: ConnectFourLastMove | null;
  winningCells: [number, number][];
  moveCount: number;
  phase: ConnectFourPhase;
  statusText: string;
  result: GameResult | null;
}

export interface ConnectFourView extends BaseGameView {
  slug: "connect-four";
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: ConnectFourLastMove | null;
  winningCells: [number, number][];
  moveCount: number;
  phase: ConnectFourPhase;
  viewerId: string | null;
}

export interface ConnectFourAction extends GameAction {
  type: "drop";
  col: number;
}
