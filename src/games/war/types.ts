import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export const DEFAULT_MAX_BATTLES = 60;
export const WAR_FACE_DOWN_COUNT = 3;
export const TOTAL_DECK_CARDS = 52;

export interface WarConfig extends Record<string, unknown> {
  maxBattles: number;
}

export type WarPhase = "ready" | "war" | "finished";

export interface WarBattleRecord {
  p0Card: Card | null;
  p1Card: Card | null;
  p0FaceDownCount: number;
  p1FaceDownCount: number;
  potSize: number;
  winnerId: string | null;
  wasWar: boolean;
  warDepth: number;
  battleNumber: number;
}

export interface WarState {
  players: SeatConfig[];
  decks: [Card[], Card[]];
  warPot: Card[];
  phase: WarPhase;
  committedPlayerIds: string[];
  battleNumber: number;
  maxBattles: number;
  warDepth: number;
  warsFought: number;
  lastBattle: WarBattleRecord | null;
  statusText: string;
  result: GameResult | null;
  seed: string;
}

export interface WarPlayerView extends SeatConfig {
  deckCount: number;
  hasCommitted: boolean;
  seatSlot: 0 | 1;
}

export interface WarView extends BaseGameView {
  slug: "war";
  players: WarPlayerView[];
  phase: WarPhase;
  viewerId: string | null;
  battleNumber: number;
  maxBattles: number;
  warPotCount: number;
  warDepth: number;
  warsFought: number;
  committedPlayerIds: string[];
  lastBattle: WarBattleRecord | null;
}

export interface WarAction extends GameAction {
  type: "flip";
}
