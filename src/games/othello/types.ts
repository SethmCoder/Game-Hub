import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

/** 1 = Obsidian / Black (seat 0, moves first), 2 = Ivory / White (seat 1). */
export type DiscColor = 1 | 2;

export type OthelloPhase = "playing" | "finished";

export interface OthelloLastMove {
  row: number;
  col: number;
  color: DiscColor;
}

export interface OthelloState {
  players: SeatConfig[];
  /** 8×8 grid; 0 = empty, 1 = black, 2 = white. */
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: OthelloLastMove | null;
  lastFlipped: [number, number][];
  passMessage: string | null;
  moveCount: number;
  phase: OthelloPhase;
  statusText: string;
  result: GameResult | null;
}

export interface OthelloView extends BaseGameView {
  slug: "othello";
  board: number[][];
  currentSeat: 0 | 1;
  lastMove: OthelloLastMove | null;
  lastFlipped: [number, number][];
  passMessage: string | null;
  moveCount: number;
  /** [blackCount, whiteCount] */
  counts: [number, number];
  phase: OthelloPhase;
  viewerId: string | null;
}

export interface OthelloAction extends GameAction {
  type: "place";
  row: number;
  col: number;
}
