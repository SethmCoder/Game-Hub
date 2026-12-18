import type { Card, Rank } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type GoFishPhase = "playing" | "finished";

export interface GoFishAskLog {
  id: number;
  askerId: string;
  targetId: string;
  rank: Rank;
  gotCount: number;
  drewMatch: boolean;
  turn: number;
  drewCard: boolean;
  booksCompleted: Rank[];
  targetDrawCountAtAsk: number;
  askerDrawCountAfter: number;
}

export interface GoFishBookNotice {
  playerId: string;
  rank: Rank;
  turn: number;
}

export interface GoFishState {
  players: SeatConfig[];
  hands: Record<string, Card[]>;
  pond: Card[];
  books: Record<string, Rank[]>;
  drawCounts: Record<string, number>;
  currentPlayerIndex: number;
  turnNumber: number;
  phase: GoFishPhase;
  askHistory: GoFishAskLog[];
  lastAsk: GoFishAskLog | null;
  lastBooksCompleted: GoFishBookNotice[];
  statusText: string;
  result: GameResult | null;
  seed: string;
  actionCount: number;
}

export interface GoFishPlayerView extends SeatConfig {
  handCount: number;
  hand: null;
  bookCount: number;
  books: Rank[];
  drawCount: number;
}

export interface GoFishView extends BaseGameView {
  slug: "go-fish";
  players: GoFishPlayerView[];
  phase: GoFishPhase;
  viewerId: string | null;
  myHand: Card[];
  handCounts: Record<string, number>;
  books: Record<string, Rank[]>;
  totalBooks: number;
  pondCount: number;
  askHistory: GoFishAskLog[];
  lastAsk: GoFishAskLog | null;
  lastBooksCompleted: GoFishBookNotice[];
  currentPlayerId: string | null;
  actionCount: number;
}

export type GoFishAskAction = {
  type: "ask";
  targetId: string;
  rank: Rank;
};

export type GoFishDrawRefillAction = {
  type: "draw_refill";
};

export type GoFishAction = GoFishAskAction | GoFishDrawRefillAction;

// Compile-time check that GoFishAction satisfies GameAction
type _AssertGoFishActionExtendsGameAction = GoFishAction extends GameAction
  ? true
  : never;
export type GoFishActionCheck = _AssertGoFishActionExtendsGameAction;
