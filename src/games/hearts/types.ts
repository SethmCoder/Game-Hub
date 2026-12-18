import type { Card, Suit } from "@/lib/game-engine/cards";
import type { BaseGameView } from "@/lib/game-engine/types";

export interface HeartsConfig extends Record<string, unknown> {
  targetScore: 50 | 100;
}

export type PassDirection = "left" | "right" | "across" | "none";

export type HeartsPhase = "passing" | "playing" | "round_end" | "finished";

export interface TrickPlay {
  playerId: string;
  card: Card;
}

export interface CompletedTrick {
  plays: TrickPlay[];
  ledSuit: Suit;
  winnerId: string;
  points: number;
  trickNumber: number;
}

export type HeartsPassAction = {
  type: "pass";
  cardIds: [string, string, string];
};

export type HeartsPlayAction = {
  type: "play";
  cardId: string;
};

export type HeartsNextHandAction = {
  type: "next_hand";
};

export type HeartsAction =
  | HeartsPassAction
  | HeartsPlayAction
  | HeartsNextHandAction;

export interface HeartsState {
  seed: string;
  config: HeartsConfig;
  players: BaseGameView["players"];
  phase: HeartsPhase;
  handNumber: number;
  passDirection: PassDirection;
  hands: Record<string, Card[]>;
  pendingPasses: Record<string, [string, string, string]>;
  receivedCardIds: Record<string, string[]>;
  trickNumber: number;
  currentTurnId: string | null;
  currentTrick: TrickPlay[];
  lastTrick: CompletedTrick | null;
  heartsBroken: boolean;
  queenOfSpadesPlayed: boolean;
  roundPoints: Record<string, number>;
  lastRoundDeltas: Record<string, number> | null;
  totalScores: Record<string, number>;
  moonShooterId: string | null;
  lastActorId: string | null;
  turnNumber: number;
  statusText: string;
}

export interface HeartsView extends BaseGameView {
  slug: "hearts";
  phase: HeartsPhase;
  viewerId: string | null;
  targetScore: 50 | 100;
  handNumber: number;
  passDirection: PassDirection;
  trickNumber: number;
  currentTurnId: string | null;
  myHand: Card[];
  myPendingPassIds: string[];
  handCount: Record<string, number>;
  passedPlayerIds: Record<string, boolean>;
  receivedCardIds: string[];
  currentTrick: TrickPlay[];
  lastTrick: CompletedTrick | null;
  heartsBroken: boolean;
  queenOfSpadesPlayed: boolean;
  roundPoints: Record<string, number>;
  lastRoundDeltas: Record<string, number> | null;
  totalScores: Record<string, number>;
  moonShooterId: string | null;
}
