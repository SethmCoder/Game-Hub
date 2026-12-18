import type {
  BaseGameView,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type TileSuit = "dots" | "bamboo" | "characters" | "wind" | "dragon";

export interface MahjongTile {
  id: string;
  suit: TileSuit;
  /**
   * 1..9 for dots/bamboo/characters;
   * 1=East, 2=South, 3=West, 4=North for wind;
   * 1=Red, 2=Green, 3=White for dragon.
   */
  value: number;
  /** Canonical kind identifier, e.g. 'dots_3', 'wind_1', 'dragon_2'. */
  kind: string;
}

export interface MahjongMeld {
  type: "chow" | "pung" | "kong";
  tiles: MahjongTile[];
  concealed: boolean;
  fromPlayerId?: string;
}

export interface FaanItem {
  name: string;
  faan: number;
}

export type MahjongConfig = {
  minFaan: 0 | 1 | 3;
};

export type MahjongPhase = "discard" | "claim" | "finished";

export interface LastDiscard {
  tile: MahjongTile;
  playerId: string;
}

export interface LastClaimBanner {
  playerId: string;
  playerName: string;
  type: "chow" | "pung" | "kong" | "hu";
  tiles: MahjongTile[];
  turnNumber: number;
}

export type MahjongClaimAction =
  | { type: "claim_pass" }
  | { type: "claim_hu" }
  | { type: "claim_kong" }
  | { type: "claim_pung" }
  | { type: "claim_chow"; tileIds: [string, string] };

export type MahjongAction =
  | { type: "discard"; tileId: string }
  | { type: "self_hu" }
  | { type: "concealed_kong"; kind: string }
  | { type: "add_kong"; tileId: string }
  | MahjongClaimAction;

export interface MahjongPlayerState {
  id: string;
  /** 1=East, 2=South, 3=West, 4=North */
  seatWind: number;
  hand: MahjongTile[];
  melds: MahjongMeld[];
  discards: MahjongTile[];
}

export interface WinningSummary {
  winnerId: string;
  selfDraw: boolean;
  fromPlayerId: string | null;
  winningTile: MahjongTile | null;
  concealed: MahjongTile[];
  melds: MahjongMeld[];
  totalFaan: number;
  breakdown: FaanItem[];
  points: number;
}

export interface MahjongState {
  seed: string;
  config: MahjongConfig;
  players: SeatConfig[];
  playerStates: Record<string, MahjongPlayerState>;
  /** 4 player IDs in counterclockwise turn order (East, South, West, North). */
  seatOrder: string[];
  wall: MahjongTile[];
  /** 1=East, 2=South, 3=West, 4=North */
  prevalentWind: number;
  phase: MahjongPhase;
  currentTurnId: string;
  turnNumber: number;
  lastDiscard: LastDiscard | null;
  lastDrawnTileId: string | null;
  lastClaim: LastClaimBanner | null;
  pendingClaimers: string[];
  claimChoices: Record<string, MahjongClaimAction>;
  winnerId: string | null;
  winningSummary: WinningSummary | null;
  scores: Record<string, number>;
  result: GameResult | null;
}

export interface MahjongPlayerView {
  id: string;
  seatWind: number;
  handCount: number;
  melds: MahjongMeld[];
  discards: MahjongTile[];
  isDealer: boolean;
  isPendingClaimer: boolean;
  hasSubmittedClaim: boolean;
}

export interface MahjongView extends BaseGameView {
  phase: MahjongPhase;
  config: MahjongConfig;
  seatOrder: string[];
  playerViews: Record<string, MahjongPlayerView>;
  myHand: MahjongTile[];
  lastDrawnTileId: string | null;
  wallCount: number;
  prevalentWind: number;
  currentTurnId: string;
  lastDiscard: LastDiscard | null;
  lastClaim: LastClaimBanner | null;
  pendingClaimers: string[];
  viewerClaimSubmitted: boolean;
  winningSummary: WinningSummary | null;
}
