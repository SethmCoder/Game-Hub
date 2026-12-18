import type { Card, Suit } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type SpadesTargetScore = 200 | 500;

export type SpadesConfig = {
  targetScore: SpadesTargetScore;
};

/** Team 0 = seats 0 & 2 ("Your Team" / Team A), Team 1 = seats 1 & 3 ("Opponents" / Team B). */
export type SpadesTeam = 0 | 1;

export type SpadesPhase = "bidding" | "playing" | "round_end" | "finished";

export interface TrickPlay {
  playerId: string;
  seatIndex: number;
  card: Card;
}

export interface CompletedTrick {
  plays: TrickPlay[];
  ledSuit: Suit;
  winnerId: string;
  winnerSeatIndex: number;
}

export interface SpadesNilResult {
  playerId: string;
  name: string;
  seatIndex: number;
  tricksWon: number;
  made: boolean;
  delta: number;
}

export interface SpadesTeamRoundSummary {
  team: SpadesTeam;
  playerIds: [string, string];
  teamBid: number;
  teamTricks: number;
  /** `null` when both players on the team bid Nil (no non-Nil contract). */
  contractMade: boolean | null;
  contractDelta: number;
  overtricks: number;
  nilResults: SpadesNilResult[];
  nilDelta: number;
  bagsBefore: number;
  bagsAdded: number;
  bagsAfter: number;
  bagPenaltyCount: number;
  bagPenalty: number;
  totalDelta: number;
  scoreBefore: number;
  scoreAfter: number;
}

export interface SpadesRoundSummary {
  handNumber: number;
  teams: [SpadesTeamRoundSummary, SpadesTeamRoundSummary];
}

export interface SpadesState {
  players: SeatConfig[];
  config: SpadesConfig;
  seed: string;
  handNumber: number;
  dealerIndex: number;
  currentTurnIndex: number;
  phase: SpadesPhase;
  turnNumber: number;
  hands: Record<string, Card[]>;
  bids: Record<string, number | null>;
  tricksWon: Record<string, number>;
  teamScores: [number, number];
  teamBags: [number, number];
  spadesBroken: boolean;
  currentTrick: TrickPlay[];
  ledSuit: Suit | null;
  lastTrick: CompletedTrick | null;
  trickNumber: number;
  lastRoundSummary: SpadesRoundSummary | null;
  result: GameResult | null;
  statusText: string;
}

export interface SpadesView extends BaseGameView {
  slug: "spades";
  phase: SpadesPhase;
  config: SpadesConfig;
  viewerId: string | null;
  myHand: Card[];
  handCount: Record<string, number>;
  bids: Record<string, number | null>;
  tricksWon: Record<string, number>;
  teamScores: [number, number];
  teamBags: [number, number];
  spadesBroken: boolean;
  currentTrick: TrickPlay[];
  ledSuit: Suit | null;
  lastTrick: CompletedTrick | null;
  dealerIndex: number;
  currentTurnIndex: number;
  handNumber: number;
  trickNumber: number;
  lastRoundSummary: SpadesRoundSummary | null;
}

export type SpadesBidAction = {
  type: "bid";
  amount: number;
};

export type SpadesPlayAction = {
  type: "play";
  cardId: string;
};

export type SpadesNextHandAction = {
  type: "next_hand";
};

export type SpadesAction =
  | SpadesBidAction
  | SpadesPlayAction
  | SpadesNextHandAction;

// Compile-time check that SpadesAction satisfies GameAction
export type AssertSpadesAction = SpadesAction extends GameAction ? true : never;

export const SPADES_PLAYER_COUNT = 4;
export const SPADES_HAND_SIZE = 13;
export const SPADES_MIN_BID = 0;
export const SPADES_MAX_BID = 13;
export const SPADES_NIL_BONUS = 100;
export const SPADES_BAGS_PER_PENALTY = 10;
export const SPADES_BAG_PENALTY = 100;
export const SPADES_MERCY_FLOOR = -200;

export function getTeamForSeat(seatIndex: number): SpadesTeam {
  return (Math.abs(seatIndex) % 2) as SpadesTeam;
}

export function getPartnerSeat(seatIndex: number): number {
  return (seatIndex + 2) % SPADES_PLAYER_COUNT;
}

export function getTeamSeats(team: SpadesTeam): [number, number] {
  return team === 0 ? [0, 2] : [1, 3];
}
