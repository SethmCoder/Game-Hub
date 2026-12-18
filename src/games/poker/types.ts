import type { Card } from "@/lib/game-engine/cards";
import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export interface PokerConfig extends Record<string, unknown> {
  startingChips: number;
  bigBlind: number;
  smallBlind?: number;
}

export interface ResolvedPokerConfig {
  startingChips: number;
  bigBlind: number;
  smallBlind: number;
}

export type PokerPhase =
  | "preflop"
  | "flop"
  | "turn"
  | "river"
  | "showdown"
  | "finished";

export type HandCategory = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface HandEvaluation {
  /** 0 = High Card, 1 = One Pair, ..., 8 = Straight Flush, 9 = Royal Flush */
  category: HandCategory;
  /** Short category name, e.g. "Full House" */
  categoryName: string;
  /** Descriptive label, e.g. "Full House, Kings full of 9s" */
  label: string;
  /** Strictly comparable packed base-15 integer (higher is stronger; equal = tie) */
  score: number;
  /** Tiebreaker rank values (2..14, ace-low wheel represented with high 5) */
  tiebreakers: number[];
  /** Best 5 cards forming this hand */
  bestCards: Card[];
  /** IDs of the best 5 cards */
  bestCardIds: string[];
}

export type PokerActionStatus =
  | "fold"
  | "check"
  | "call"
  | "bet"
  | "raise"
  | "all_in"
  | "sb"
  | "bb"
  | "win"
  | null;

export interface SidePot {
  amount: number;
  eligiblePlayerIds: string[];
  label: string;
}

export interface PotAward {
  potLabel: string;
  amount: number;
  winnerIds: string[];
  handLabel: string | null;
  bestCardIds: string[];
}

export interface PokerPlayerState {
  id: string;
  name: string;
  seatIndex: number;
  chips: number;
  holeCards: Card[];
  /** Amount wagered on the current betting street */
  currentBet: number;
  /** Cumulative amount wagered in the entire hand (used for side pots) */
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  /** True when the player started the current hand with 0 chips */
  busted: boolean;
  actedThisStreet: boolean;
  /** Tracks the highest full-raise bet level this player has already acted against on this street */
  actedAgainstFullRaiseTo: number;
  lastAction: PokerActionStatus;
  lastActionLabel: string | null;
  handEval: HandEvaluation | null;
  winningsThisHand: number;
}

export interface PokerState {
  seed: string;
  config: ResolvedPokerConfig;
  seats: SeatConfig[];
  seatOrder: string[];
  players: Record<string, PokerPlayerState>;
  handNumber: number;
  turnNumber: number;
  phase: PokerPhase;
  dealerIndex: number;
  smallBlindIndex: number;
  bigBlindIndex: number;
  deck: Card[];
  communityCards: Card[];
  /** Total chips currently in the pot for this hand (equals sum of totalContribution) */
  pot: number;
  /** Highest currentBet on the active betting street */
  currentBet: number;
  /** Minimum full-raise increment on the active betting street */
  minRaiseIncrement: number;
  /** Highest bet level established by a full bet/raise (or big blind) on this street */
  lastFullRaiseTo: number;
  activePlayerId: string | null;
  lastActorId: string | null;
  lastActionText: string;
  actionLog: string[];
  potAwards: PotAward[];
  winningCardIds: string[];
  /** True when 2+ non-folded players reached showdown (cards are revealed) */
  reachedShowdown: boolean;
  result: GameResult | null;
}

export interface PokerPlayerView {
  id: string;
  name: string;
  seatIndex: number;
  chips: number;
  holeCards: Card[] | null;
  holeCardCount: number;
  currentBet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  busted: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  isActive: boolean;
  lastAction: PokerActionStatus;
  lastActionLabel: string | null;
  handEval: HandEvaluation | null;
  winningsThisHand: number;
}

export interface PokerView extends BaseGameView {
  slug: "poker";
  phase: PokerPhase;
  handNumber: number;
  config: ResolvedPokerConfig;
  seatOrder: string[];
  pokerPlayers: Record<string, PokerPlayerView>;
  communityCards: Card[];
  pot: number;
  sidePots: SidePot[];
  currentBet: number;
  minRaiseIncrement: number;
  /** Minimum legal total bet/raise-to amount for the reference player (0 if cannot bet/raise) */
  minBetOrRaiseTo: number;
  /** Maximum legal total bet/raise-to amount for the reference player */
  maxBetOrRaiseTo: number;
  /** Amount needed to call for the reference player */
  toCall: number;
  dealerId: string;
  smallBlindId: string;
  bigBlindId: string;
  activePlayerId: string | null;
  lastActionText: string;
  actionLog: string[];
  potAwards: PotAward[];
  winningCardIds: string[];
  reachedShowdown: boolean;
  viewerHandEval: HandEvaluation | null;
  deckCount: number;
}

export type PokerAction = GameAction &
  (
    | { type: "fold" }
    | { type: "check" }
    | { type: "call" }
    | { type: "bet"; amount: number }
    | { type: "raise"; amount: number }
    | { type: "all_in" }
    | { type: "next_hand" }
  );
