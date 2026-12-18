import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type ChessColor = "w" | "b";
export type ChessPieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type PromotionPiece = "q" | "r" | "b" | "n";
export type ChessPhase = "playing" | "finished";

export interface ChessLastMove {
  from: string;
  to: string;
  san: string;
}

export interface ChessBoardSquare {
  square: string;
  type: ChessPieceType;
  color: ChessColor;
}

export interface ChessState {
  fen: string;
  players: SeatConfig[];
  whiteId: string;
  blackId: string;
  historySan: string[];
  positionCounts: Record<string, number>;
  lastMove: ChessLastMove | null;
  capturedByWhite: string[];
  capturedByBlack: string[];
  turnNumber: number;
  resignedBy: string | null;
  result: GameResult | null;
}

export interface ChessView extends BaseGameView {
  slug: "chess";
  phase: ChessPhase;
  board: (ChessBoardSquare | null)[][];
  fen: string;
  turnColor: ChessColor;
  inCheck: boolean;
  checkSquare: string | null;
  lastMove: ChessLastMove | null;
  historySan: string[];
  capturedByWhite: string[];
  capturedByBlack: string[];
  /** Positive when White is ahead in material, negative when Black is ahead. */
  materialAdvantage: number;
  whiteId: string;
  blackId: string;
  resignedBy: string | null;
}

export type ChessMoveAction = GameAction & {
  type: "move";
  from: string;
  to: string;
  promotion?: PromotionPiece;
};

export type ChessResignAction = GameAction & {
  type: "resign";
};

export type ChessAction = ChessMoveAction | ChessResignAction;

export const PROMOTION_PIECES: readonly PromotionPiece[] = ["q", "r", "b", "n"];

export const PIECE_MATERIAL_VALUE: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const CAPTURE_SORT_ORDER: Record<string, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
};
