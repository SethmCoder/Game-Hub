import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type RummyPhase = "draw" | "play" | "finished";
export type RummyMeldType = "set" | "run";

export interface RummyMeld {
  id: string;
  type: RummyMeldType;
  cards: Card[];
  ownerId: string;
}

export interface RummyDiscardPickup {
  playerId: string;
  card: Card;
}

export interface RummyState {
  players: SeatConfig[];
  hands: Record<string, Card[]>;
  stock: Card[];
  discardPile: Card[];
  melds: RummyMeld[];
  currentPlayerIndex: number;
  dealerIndex: number;
  phase: RummyPhase;
  turnNumber: number;
  drawnFromDiscardId: string | null;
  recentDiscardPickups: RummyDiscardPickup[];
  stockRecycles: number;
  dryDraws: number;
  meldCounter: number;
  actionCount: number;
  seed: string;
  statusText: string;
  lastActionText: string | null;
  lastMeldId: string | null;
  scores: Record<string, number>;
  result: GameResult | null;
}

export interface RummyPlayerView extends SeatConfig {
  handCount: number;
  deadwood: number | null;
}

export interface RummyView extends BaseGameView {
  slug: "rummy";
  players: RummyPlayerView[];
  phase: RummyPhase;
  viewerId: string | null;
  currentPlayerId: string | null;
  dealerId: string | null;
  myHand: Card[];
  myDeadwood: number;
  handCounts: Record<string, number>;
  stockCount: number;
  discardTop: Card | null;
  discardCount: number;
  melds: RummyMeld[];
  drawnFromDiscardId: string | null;
  recentDiscardPickups: RummyDiscardPickup[];
  stockRecycles: number;
  lastActionText: string | null;
  lastMeldId: string | null;
  revealedHands: Record<string, Card[]> | null;
  actionCount: number;
  scores: Record<string, number>;
}

export type RummyDrawStockAction = {
  type: "draw_stock";
};

export type RummyDrawDiscardAction = {
  type: "draw_discard";
};

export type RummyMeldAction = {
  type: "meld";
  cardIds: string[];
};

export type RummyLayOffAction = {
  type: "layoff";
  cardId: string;
  meldId: string;
};

export type RummyDiscardAction = {
  type: "discard";
  cardId: string;
};

export type RummyAction =
  | RummyDrawStockAction
  | RummyDrawDiscardAction
  | RummyMeldAction
  | RummyLayOffAction
  | RummyDiscardAction;

// Compile-time assertion ensuring RummyAction satisfies GameAction
type AssertRummyActionExtendsGameAction = RummyAction extends GameAction
  ? true
  : never;
export type RummyActionCheck = AssertRummyActionExtendsGameAction;
