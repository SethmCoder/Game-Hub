import type { BaseGameView, GameResult, SeatConfig } from "@/lib/game-engine/types";

export const UPPER_CATEGORIES = [
  "ones",
  "twos",
  "threes",
  "fours",
  "fives",
  "sixes",
] as const;

export const LOWER_CATEGORIES = [
  "three_kind",
  "four_kind",
  "full_house",
  "small_straight",
  "large_straight",
  "yahtzee",
  "chance",
] as const;

export const ALL_CATEGORIES = [
  ...UPPER_CATEGORIES,
  ...LOWER_CATEGORIES,
] as const;

export type UpperCategory = (typeof UPPER_CATEGORIES)[number];
export type LowerCategory = (typeof LOWER_CATEGORIES)[number];
export type YahtzeeCategory = (typeof ALL_CATEGORIES)[number];

export const UPPER_BONUS_THRESHOLD = 63;
export const UPPER_BONUS_POINTS = 35;
export const YAHTZEE_BONUS_POINTS = 100;
export const TOTAL_ROUNDS = 13;
export const MAX_ROLLS_PER_TURN = 3;
export const DICE_COUNT = 5;

export interface CategoryMeta {
  id: YahtzeeCategory;
  label: string;
  shortLabel: string;
  hint: string;
  section: "upper" | "lower";
  pipFace?: number;
}

export const CATEGORY_META: Record<YahtzeeCategory, CategoryMeta> = {
  ones: { id: "ones", label: "Ones", shortLabel: "1s", hint: "Sum of 1s", section: "upper", pipFace: 1 },
  twos: { id: "twos", label: "Twos", shortLabel: "2s", hint: "Sum of 2s", section: "upper", pipFace: 2 },
  threes: { id: "threes", label: "Threes", shortLabel: "3s", hint: "Sum of 3s", section: "upper", pipFace: 3 },
  fours: { id: "fours", label: "Fours", shortLabel: "4s", hint: "Sum of 4s", section: "upper", pipFace: 4 },
  fives: { id: "fives", label: "Fives", shortLabel: "5s", hint: "Sum of 5s", section: "upper", pipFace: 5 },
  sixes: { id: "sixes", label: "Sixes", shortLabel: "6s", hint: "Sum of 6s", section: "upper", pipFace: 6 },
  three_kind: { id: "three_kind", label: "Three of a Kind", shortLabel: "3×", hint: "Sum of all dice", section: "lower" },
  four_kind: { id: "four_kind", label: "Four of a Kind", shortLabel: "4×", hint: "Sum of all dice", section: "lower" },
  full_house: { id: "full_house", label: "Full House", shortLabel: "FH", hint: "25 pts", section: "lower" },
  small_straight: { id: "small_straight", label: "Small Straight", shortLabel: "Sm", hint: "30 pts (4 in row)", section: "lower" },
  large_straight: { id: "large_straight", label: "Large Straight", shortLabel: "Lg", hint: "40 pts (5 in row)", section: "lower" },
  yahtzee: { id: "yahtzee", label: "Yahtzee", shortLabel: "YZ", hint: "50 pts (5 of a kind)", section: "lower" },
  chance: { id: "chance", label: "Chance", shortLabel: "Ch", hint: "Sum of all dice", section: "lower" },
};

export type Scorecard = Record<YahtzeeCategory, number | null>;

export interface ScorecardTotals {
  upperSubtotal: number;
  upperBonus: number;
  upperTotal: number;
  lowerSubtotal: number;
  yahtzeeBonus: number;
  lowerTotal: number;
  grandTotal: number;
  filledCount: number;
}

export type YahtzeePhase = "playing" | "finished";

export interface YahtzeeLastScored {
  playerId: string;
  category: YahtzeeCategory;
  points: number;
  bonusAwarded: boolean;
}

export interface YahtzeeConfig extends Record<string, unknown> {
  targetBonus?: number;
}

export interface YahtzeeState {
  slug: "yahtzee";
  players: SeatConfig[];
  seed: string;
  rollCounter: number;
  phase: YahtzeePhase;
  round: number; // 1..13
  currentPlayerIndex: number;
  turnNumber: number;
  dice: [number, number, number, number, number];
  held: [boolean, boolean, boolean, boolean, boolean];
  rollsLeft: number; // 3 down to 0
  scorecards: Record<string, Scorecard>;
  yahtzeeBonuses: Record<string, number>; // count of +100 bonuses
  lastScored: YahtzeeLastScored | null;
  statusText: string;
  result: GameResult | null;
}

export interface YahtzeeView extends BaseGameView {
  slug: "yahtzee";
  phase: YahtzeePhase;
  round: number;
  totalRounds: number;
  currentPlayerIndex: number;
  rollCounter: number;
  dice: [number, number, number, number, number];
  held: [boolean, boolean, boolean, boolean, boolean];
  rollsLeft: number;
  scorecards: Record<string, Scorecard>;
  yahtzeeBonuses: Record<string, number>;
  totals: Record<string, ScorecardTotals>;
  lastScored: YahtzeeLastScored | null;
}

export type YahtzeeAction =
  | { type: "roll" }
  | { type: "toggle_hold"; index: number }
  | { type: "score"; category: YahtzeeCategory };
