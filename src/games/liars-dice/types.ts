import type { BaseGameView, GameResult, SeatConfig } from "@/lib/game-engine/types";

export const STARTING_DICE = 5;

export type LiarsPhase = "bidding" | "round_end" | "finished";

export interface LiarsBid {
  playerId: string;
  quantity: number;
  face: number; // 1..6
}

export interface LiarsReveal {
  bid: LiarsBid;
  callerId: string;
  actualCount: number;
  matchingByPlayer: Record<string, number>;
  bidderLied: boolean;
  loserId: string;
  eliminatedId: string | null;
  revealedCups: Record<string, number[]>;
}

export interface LiarsConfig extends Record<string, unknown> {
  startingDice?: number;
}

export interface LiarsState {
  slug: "liars-dice";
  players: SeatConfig[];
  seed: string;
  phase: LiarsPhase;
  round: number;
  turnNumber: number;
  currentPlayerIndex: number;
  nextStarterId: string | null;
  diceCounts: Record<string, number>;
  cups: Record<string, number[]>;
  currentBid: LiarsBid | null;
  bidHistory: LiarsBid[];
  lastReveal: LiarsReveal | null;
  statusText: string;
  result: GameResult | null;
}

export interface LiarsView extends BaseGameView {
  slug: "liars-dice";
  phase: LiarsPhase;
  round: number;
  currentPlayerIndex: number;
  diceCounts: Record<string, number>;
  totalDiceInPlay: number;
  myDice: number[];
  revealedCups: Record<string, number[]> | null;
  currentBid: LiarsBid | null;
  bidHistory: LiarsBid[];
  lastReveal: LiarsReveal | null;
}

export type LiarsAction =
  | { type: "bid"; quantity: number; face: number }
  | { type: "call_liar" }
  | { type: "next_round" };
