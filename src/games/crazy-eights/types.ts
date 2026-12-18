import type { Card, Suit } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type CrazyEightsPhase = "playing" | "finished";

export interface CrazyEightsLastAction {
  id: number;
  playerId: string;
  type: "play" | "draw" | "pass";
  card?: Card;
  chosenSuit?: Suit;
  reshuffled?: boolean;
  /** True when the player drew a playable card and retained their turn. */
  keptTurn?: boolean;
  turn: number;
}

export interface CrazyEightsState {
  players: SeatConfig[];
  hands: Record<string, Card[]>;
  stock: Card[];
  /** Bottom-to-top discard pile; the last element is the top face-up card. */
  discard: Card[];
  activeSuit: Suit;
  /** True when activeSuit was declared via a wild 8. */
  wildSuitActive: boolean;
  currentPlayerIndex: number;
  /** Number of cards drawn by the active player during their current turn. */
  drawsThisTurn: number;
  /** Public memory of suits each player drew or passed on, cleared when they play. */
  failedSuits: Record<string, Suit[]>;
  /** Consecutive passes while stock is exhausted, used to detect total stalemate. */
  consecutivePasses: number;
  scores: Record<string, number>;
  turnNumber: number;
  actionCount: number;
  reshuffleCount: number;
  phase: CrazyEightsPhase;
  statusText: string;
  lastAction: CrazyEightsLastAction | null;
  result: GameResult | null;
  seed: string;
}

export interface CrazyEightsPlayerView extends SeatConfig {
  handCount: number;
  hand: null;
  failedSuits: Suit[];
  score: number;
}

export interface CrazyEightsView extends BaseGameView {
  slug: "crazy-eights";
  players: CrazyEightsPlayerView[];
  phase: CrazyEightsPhase;
  viewerId: string | null;
  /** Viewer's sorted hand (empty for spectators). */
  myHand: Card[];
  handCounts: Record<string, number>;
  stockCount: number;
  discardCount: number;
  topDiscard: Card | null;
  /** Card directly beneath topDiscard for subtle fanned rendering. */
  previousDiscard: Card | null;
  activeSuit: Suit;
  wildSuitActive: boolean;
  currentPlayerId: string | null;
  drawsThisTurn: number;
  failedSuits: Record<string, Suit[]>;
  /** True when at least one card lies beneath the top discard and can be reshuffled. */
  canReshuffle: boolean;
  actionCount: number;
  lastAction: CrazyEightsLastAction | null;
  /** Remaining hand point totals, revealed only once the game finishes. */
  revealedHandPoints: Record<string, number> | null;
}

export type CrazyEightsPlayAction = {
  type: "play";
  cardId: string;
  chosenSuit?: Suit;
};

export type CrazyEightsDrawAction = {
  type: "draw";
};

export type CrazyEightsPassAction = {
  type: "pass";
};

export type CrazyEightsAction =
  | CrazyEightsPlayAction
  | CrazyEightsDrawAction
  | CrazyEightsPassAction;

type _AssertCrazyEightsAction = CrazyEightsAction extends GameAction
  ? true
  : never;
export type CrazyEightsActionCheck = _AssertCrazyEightsAction;
