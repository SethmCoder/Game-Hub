import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

/** 1 = Black slate (seat 0, moves first), 2 = White clamshell (seat 1). */
export type StoneColor = 1 | 2;

export type GomokuPhase = "playing" | "finished";

export interface GomokuLastMove {
  row: number;
  col: number;
  color: StoneColor;
}

export interface GomokuState {
  players: SeatConfig[];
  /** 15×15 grid; 0 = empty, 1 = black, 2 = white. */
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: GomokuLastMove | null;
  winningLine: [number, number][];
  moveCount: number;
  phase: GomokuPhase;
  statusText: string;
  result: GameResult | null;
}

export interface GomokuView extends BaseGameView {
  slug: "gomoku";
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: GomokuLastMove | null;
  winningLine: [number, number][];
  moveCount: number;
  phase: GomokuPhase;
  viewerId: string | null;
}

export interface GomokuAction extends GameAction {
  type: "place";
  row: number;
  col: number;
}
