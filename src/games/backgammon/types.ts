import type {
  BaseGameView,
  GameAction,
  GameResult,
  SeatConfig,
} from "@/lib/game-engine/types";

export type BgColor = "ivory" | "espresso";
export type BgPhase = "roll" | "move" | "finished";
export type BgSource = number | "bar";
export type BgTarget = number | "off";
export type BgWinType = "standard" | "gammon" | "backgammon";

export const TOTAL_CHECKERS = 15;
export const NUM_POINTS = 24;

export interface BgCounts {
  ivory: number;
  espresso: number;
}

export interface BgPosition {
  /**
   * Length 24 (index 0..23):
   * - Positive = ivory checkers (seat 0, moves 23 -> 0, home 0..5, bears off past 0).
   * - Negative = espresso checkers (seat 1, moves 0 -> 23, home 18..23, bears off past 23).
   */
  points: number[];
  bar: BgCounts;
  borneOff: BgCounts;
}

export interface BgLastMove {
  from: BgSource;
  to: BgTarget;
  die: number;
  color: BgColor;
  hit: boolean;
  moveNumber: number;
}

export interface BgState extends BgPosition {
  players: SeatConfig[];
  currentTurn: BgColor;
  phase: BgPhase;
  /** Dice rolled for the active turn, or null while waiting for a roll. */
  dice: [number, number] | null;
  /** Most recent roll kept visible even after a blocked roll or turn pass. */
  lastDice: [number, number] | null;
  /** Which player rolled `lastDice`. */
  lastDiceOwner: BgColor | null;
  /** Remaining unspent dice values for the active turn (4 entries for doubles). */
  remainingDice: number[];
  /** Increments on every roll to trigger board dice animations. */
  rollNumber: number;
  /** Increments on every checker move. */
  moveNumber: number;
  /** 1-based turn counter; increments whenever the turn passes. */
  turnNumber: number;
  lastMessage: string;
  lastMove: BgLastMove | null;
  lastRollBlocked: boolean;
  statusText: string;
  result: GameResult | null;
  seed: string;
}

export interface BgView extends BaseGameView {
  slug: "backgammon";
  phase: BgPhase;
  points: number[];
  bar: BgCounts;
  borneOff: BgCounts;
  pips: BgCounts;
  currentTurn: BgColor;
  dice: [number, number] | null;
  lastDice: [number, number] | null;
  lastDiceOwner: BgColor | null;
  remainingDice: number[];
  rollNumber: number;
  moveNumber: number;
  lastMessage: string;
  lastMove: BgLastMove | null;
  lastRollBlocked: boolean;
  viewerColor: BgColor | null;
  playerColors: Record<string, BgColor>;
}

export interface BgRollAction extends GameAction {
  type: "roll";
}

export interface BgMoveAction extends GameAction {
  type: "move";
  from: BgSource;
  to: BgTarget;
  die: number;
}

export interface BgPassTurnAction extends GameAction {
  type: "pass_turn";
}

export type BgAction = BgRollAction | BgMoveAction | BgPassTurnAction;
