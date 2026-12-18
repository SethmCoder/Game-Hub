import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export const BACCARAT_NUM_DECKS = 8;
export const BACCARAT_SHOE_TOTAL = BACCARAT_NUM_DECKS * 52;
export const BACCARAT_RESHUFFLE_THRESHOLD = 52;
export const BACCARAT_MIN_BET = 10;
export const BACCARAT_BET_PRESETS = [10, 25, 50, 100, 250] as const;
export const BACCARAT_CHIP_DENOMS = [10, 25, 50, 100] as const;
export const BACCARAT_SIDES = ["player", "banker", "tie"] as const;

export const DEFAULT_BACCARAT_CONFIG: BaccaratConfig = {
  rounds: 10,
  startingChips: 1000,
};

export interface BaccaratConfig extends Record<string, unknown> {
  rounds: number;
  startingChips: number;
}

export type BaccaratSide = "player" | "banker" | "tie";

export type BaccaratPhase = "betting" | "payout" | "finished";

export type BaccaratSeatOutcome = "win" | "lose" | "push" | null;

export interface BaccaratRoadEntry {
  round: number;
  winner: BaccaratSide;
  playerTotal: number;
  bankerTotal: number;
  isNatural: boolean;
}

export interface BaccaratSeatState {
  playerId: string;
  chips: number;
  startingChips: number;
  hasBet: boolean;
  betSide: BaccaratSide | null;
  betAmount: number;
  payout: number;
  netDelta: number;
  outcome: BaccaratSeatOutcome;
  lastSide: BaccaratSide;
  lastBet: number;
  eliminated: boolean;
}

export interface BaccaratSeatView extends BaccaratSeatState {
  player: SeatConfig;
  isActive: boolean;
}

export interface BaccaratState {
  slug: "baccarat";
  players: SeatConfig[];
  config: BaccaratConfig;
  phase: BaccaratPhase;
  seed: string;
  shuffleCount: number;
  shuffledThisRound: boolean;
  shoe: Card[];
  shoeTotal: number;
  playerCards: Card[];
  bankerCards: Card[];
  winner: BaccaratSide | null;
  isNatural: boolean;
  playerDrewThird: boolean;
  bankerDrewThird: boolean;
  roadHistory: BaccaratRoadEntry[];
  seats: BaccaratSeatState[];
  roundNumber: number;
  maxRounds: number;
  turnNumber: number;
  eventSeq: number;
  statusText: string;
  result: GameResult | null;
}

export interface BaccaratView extends BaseGameView {
  slug: "baccarat";
  phase: BaccaratPhase;
  playerCards: Card[];
  bankerCards: Card[];
  playerTotal: number;
  bankerTotal: number;
  winner: BaccaratSide | null;
  isNatural: boolean;
  playerDrewThird: boolean;
  bankerDrewThird: boolean;
  roadHistory: BaccaratRoadEntry[];
  seats: BaccaratSeatView[];
  roundNumber: number;
  maxRounds: number;
  shoeRemaining: number;
  shoeTotal: number;
  minBet: number;
  betPresets: readonly number[];
  shuffleCount: number;
  shuffledThisRound: boolean;
  startingChips: number;
}

export interface BaccaratBetAction extends GameAction {
  type: "bet";
  side: BaccaratSide;
  amount: number;
}

export interface BaccaratNextRoundAction extends GameAction {
  type: "next_round";
}

export type BaccaratAction = BaccaratBetAction | BaccaratNextRoundAction;
