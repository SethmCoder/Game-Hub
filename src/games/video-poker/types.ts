import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export interface VideoPokerConfig extends Record<string, unknown> {
  rounds: number;
  startingChips: number;
}

export type VPHandKey =
  | "royal_flush"
  | "straight_flush"
  | "four_kind"
  | "full_house"
  | "flush"
  | "straight"
  | "three_kind"
  | "two_pair"
  | "jacks_or_better"
  | "none";

export type VPWinningHandKey = Exclude<VPHandKey, "none">;

export type VPPhase = "betting" | "holding" | "result" | "finished";

export interface VPHandEvaluation {
  key: VPHandKey;
  label: string;
  winningIndices: number[];
}

export interface VideoPokerState {
  slug: "video-poker";
  seed: string;
  players: SeatConfig[];
  playerId: string;
  config: VideoPokerConfig;
  phase: VPPhase;
  handNumber: number;
  maxRounds: number;
  turnNumber: number;
  credits: number;
  startingCredits: number;
  currentBet: number;
  lastBet: number;
  lastWin: number;
  totalWon: number;
  totalWagered: number;
  deck: Card[];
  hand: Card[];
  held: boolean[];
  replacedIndices: number[];
  evaluation: VPHandEvaluation | null;
  result: GameResult | null;
}

export interface VideoPokerView extends BaseGameView {
  slug: "video-poker";
  phase: VPPhase;
  playerId: string;
  config: VideoPokerConfig;
  handNumber: number;
  maxRounds: number;
  credits: number;
  startingCredits: number;
  coinValue: number;
  currentBet: number;
  lastBet: number;
  lastWin: number;
  totalWon: number;
  totalWagered: number;
  hand: Card[];
  held: boolean[];
  replacedIndices: number[];
  evaluation: VPHandEvaluation | null;
  deckCount: number;
}

export interface VideoPokerDealAction extends GameAction {
  type: "deal";
  coins: number;
}

export interface VideoPokerDrawAction extends GameAction {
  type: "draw";
  held: boolean[];
}

export interface VideoPokerNextHandAction extends GameAction {
  type: "next_hand";
}

export type VideoPokerAction =
  | VideoPokerDealAction
  | VideoPokerDrawAction
  | VideoPokerNextHandAction;
