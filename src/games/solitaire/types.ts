import type { Card, Suit } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export const FOUNDATION_SUITS: readonly Suit[] = [
  "spades",
  "hearts",
  "clubs",
  "diamonds",
] as const;

export const TABLEAU_COLUMNS = 7;
export const FOUNDATION_COUNT = 4;
export const MAX_UNDO_HISTORY = 40;

export type SolitaireDrawCount = 1 | 3;

export interface SolitaireConfig extends Record<string, unknown> {
  drawCount: SolitaireDrawCount;
}

export const DEFAULT_SOLITAIRE_CONFIG: SolitaireConfig = {
  drawCount: 1,
};

export interface TableauCard {
  card: Card;
  faceUp: boolean;
}

export interface TableauCardView {
  card: Card | null;
  faceUp: boolean;
}

export type SolitairePhase = "playing" | "finished";

export interface SolitaireSnapshot {
  tableau: TableauCard[][];
  foundations: Card[][];
  stock: Card[];
  waste: Card[];
  score: number;
  moves: number;
  recycles: number;
  statusText: string;
}

export interface SolitaireState {
  slug: "solitaire";
  players: SeatConfig[];
  config: SolitaireConfig;
  seed: string;
  phase: SolitairePhase;
  tableau: TableauCard[][];
  foundations: Card[][];
  stock: Card[];
  waste: Card[];
  score: number;
  moves: number;
  recycles: number;
  turnNumber: number;
  statusText: string;
  result: GameResult | null;
  history: SolitaireSnapshot[];
}

export interface SolitaireView extends BaseGameView {
  slug: "solitaire";
  phase: SolitairePhase;
  drawCount: SolitaireDrawCount;
  foundationSuits: readonly Suit[];
  tableau: TableauCardView[][];
  foundations: Card[][];
  stockCount: number;
  wasteVisible: Card[];
  wasteCount: number;
  score: number;
  moves: number;
  recycles: number;
  foundationTotal: number;
  canAutoComplete: boolean;
  canUndo: boolean;
  undoCount: number;
}

export interface DrawStockAction extends GameAction {
  type: "draw_stock";
}

export interface WasteToFoundationAction extends GameAction {
  type: "waste_to_foundation";
  foundationIndex: number;
}

export interface WasteToTableauAction extends GameAction {
  type: "waste_to_tableau";
  toCol: number;
}

export interface TableauToFoundationAction extends GameAction {
  type: "tableau_to_foundation";
  fromCol: number;
  foundationIndex: number;
}

export interface TableauToTableauAction extends GameAction {
  type: "tableau_to_tableau";
  fromCol: number;
  cardIndex: number;
  toCol: number;
}

export interface FoundationToTableauAction extends GameAction {
  type: "foundation_to_tableau";
  foundationIndex: number;
  toCol: number;
}

export interface AutoCompleteAction extends GameAction {
  type: "auto_complete";
}

export interface UndoAction extends GameAction {
  type: "undo";
}

export type SolitaireAction =
  | DrawStockAction
  | WasteToFoundationAction
  | WasteToTableauAction
  | TableauToFoundationAction
  | TableauToTableauAction
  | FoundationToTableauAction
  | AutoCompleteAction
  | UndoAction;
