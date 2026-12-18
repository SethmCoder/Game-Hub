import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export const BOARD_SIZE = 8;
export const INITIAL_PIECES_PER_SIDE = 12;
export const DRAW_PLY_LIMIT = 80;

export type CheckerColor = "red" | "black";

export type BoardCoord = [number, number];

export interface CheckerPiece {
  id: string;
  color: CheckerColor;
  king: boolean;
}

export type CheckersBoard = (CheckerPiece | null)[][];

export type CheckersPhase = "playing" | "multi_jump" | "finished";

export interface CheckersLastMove {
  from: BoardCoord;
  to: BoardCoord;
  color: CheckerColor;
  captured: BoardCoord | null;
  capturedPiece: CheckerPiece | null;
  promoted: boolean;
}

export interface SideStats {
  remaining: number;
  kings: number;
  captured: number;
}

export interface CheckersPlayerView extends SeatConfig {
  color: CheckerColor;
  remaining: number;
  kings: number;
  captured: number;
}

export interface CheckersState {
  players: SeatConfig[];
  playerColors: Record<string, CheckerColor>;
  board: CheckersBoard;
  currentTurnId: string;
  currentColor: CheckerColor;
  forcedPiece: BoardCoord | null;
  movesWithoutCaptureOrAdvance: number;
  turnNumber: number;
  plyCount: number;
  phase: CheckersPhase;
  lastMove: CheckersLastMove | null;
  capturedBy: Record<CheckerColor, CheckerPiece[]>;
  chainCaptures: number;
  statusText: string;
  result: GameResult | null;
}

export interface CheckersView extends BaseGameView {
  slug: "checkers";
  players: CheckersPlayerView[];
  board: CheckersBoard;
  currentTurnId: string;
  currentColor: CheckerColor;
  forcedPiece: BoardCoord | null;
  hasMandatoryCapture: boolean;
  movesWithoutCaptureOrAdvance: number;
  drawPlyLimit: number;
  phase: CheckersPhase;
  lastMove: CheckersLastMove | null;
  chainCaptures: number;
  viewerId: string | null;
  viewerColor: CheckerColor | null;
  counts: Record<CheckerColor, SideStats>;
  capturedBy: Record<CheckerColor, CheckerPiece[]>;
}

export interface CheckersAction extends GameAction {
  type: "move";
  from: [number, number];
  to: [number, number];
}
