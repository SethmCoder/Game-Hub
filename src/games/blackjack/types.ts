import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export const BLACKJACK_NUM_DECKS = 6;
export const BLACKJACK_SHOE_TOTAL = BLACKJACK_NUM_DECKS * 52;
export const BLACKJACK_RESHUFFLE_THRESHOLD = 78;
export const BLACKJACK_MIN_BET = 10;
export const BLACKJACK_MAX_HANDS = 3;
export const BLACKJACK_BET_PRESETS = [10, 25, 50, 100] as const;

export const DEFAULT_BLACKJACK_CONFIG: BlackjackConfig = {
  rounds: 10,
  startingChips: 500,
};

export interface BlackjackConfig extends Record<string, unknown> {
  rounds: number;
  startingChips: number;
}

export type BlackjackPhase = "betting" | "playing" | "payout" | "finished";

export type BlackjackHandOutcome =
  | "blackjack"
  | "win"
  | "push"
  | "bust"
  | "lose"
  | null;

export interface BlackjackHandEvaluation {
  total: number;
  soft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
}

export interface BlackjackHand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  stood: boolean;
  busted: boolean;
  isBlackjack: boolean;
  fromSplit: boolean;
  outcome: BlackjackHandOutcome;
  payout: number;
}

export interface BlackjackHandView extends BlackjackHand {
  total: number;
  soft: boolean;
}

export interface BlackjackSeatState {
  playerId: string;
  chips: number;
  startingChips: number;
  hands: BlackjackHand[];
  activeHandIndex: number;
  hasBet: boolean;
  currentBet: number;
  lastBet: number;
  eliminated: boolean;
}

export interface BlackjackSeatView {
  player: SeatConfig;
  playerId: string;
  chips: number;
  startingChips: number;
  hands: BlackjackHandView[];
  activeHandIndex: number;
  hasBet: boolean;
  currentBet: number;
  lastBet: number;
  eliminated: boolean;
  isActive: boolean;
  totalBet: number;
  totalPayout: number;
  netRoundDelta: number;
}

export interface BlackjackState {
  slug: "blackjack";
  players: SeatConfig[];
  config: BlackjackConfig;
  phase: BlackjackPhase;
  seed: string;
  shuffleCount: number;
  shuffledThisRound: boolean;
  shoe: Card[];
  shoeTotal: number;
  runningCount: number;
  dealerCards: Card[];
  dealerHoleHidden: boolean;
  seats: BlackjackSeatState[];
  activeSeatIndex: number;
  roundNumber: number;
  maxRounds: number;
  turnNumber: number;
  eventSeq: number;
  statusText: string;
  result: GameResult | null;
}

export interface BlackjackView extends BaseGameView {
  slug: "blackjack";
  phase: BlackjackPhase;
  dealerCards: (Card | null)[];
  dealerHoleHidden: boolean;
  dealerTotal: number;
  dealerSoft: boolean;
  dealerIsBlackjack: boolean;
  dealerIsBust: boolean;
  seats: BlackjackSeatView[];
  activeSeatIndex: number;
  roundNumber: number;
  maxRounds: number;
  shoeRemaining: number;
  shoeTotal: number;
  runningCount: number;
  trueCount: number;
  minBet: number;
  betPresets: readonly number[];
  shuffleCount: number;
  shuffledThisRound: boolean;
  startingChips: number;
}

export interface BlackjackBetAction extends GameAction {
  type: "bet";
  amount: number;
}

export interface BlackjackSimpleAction extends GameAction {
  type: "hit" | "stand" | "double" | "split" | "next_round";
}

export type BlackjackAction = BlackjackBetAction | BlackjackSimpleAction;
