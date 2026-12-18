import { type RngFn, shuffleArray } from "./rng";

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export type Rank =
  | "A"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K";

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export const SUITS: readonly Suit[] = ["spades", "hearts", "clubs", "diamonds"];
export const RANKS: readonly Rank[] = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: "\u2660",
  hearts: "\u2665",
  diamonds: "\u2666",
  clubs: "\u2663",
};

export const SUIT_NAMES: Record<Suit, string> = {
  spades: "Spades",
  hearts: "Hearts",
  diamonds: "Diamonds",
  clubs: "Clubs",
};

export const RANK_ORDER_ACE_LOW: Record<Rank, number> = {
  A: 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
};

export const RANK_ORDER_ACE_HIGH: Record<Rank, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
};

export function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

export function createDeck(deckIndex = 0): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      cards.push({
        id: deckIndex === 0 ? `${rank}_${suit}` : `${rank}_${suit}_${deckIndex}`,
        suit,
        rank,
      });
    }
  }
  return cards;
}

export function createShoe(numDecks: number, rng?: RngFn): Card[] {
  const all: Card[] = [];
  for (let i = 0; i < numDecks; i++) {
    all.push(...createDeck(i));
  }
  return rng ? shuffleArray(all, rng) : all;
}

export function sortCards(
  cards: readonly Card[],
  mode: "rank" | "suit" = "rank",
  aceHigh = true
): Card[] {
  const order = aceHigh ? RANK_ORDER_ACE_HIGH : RANK_ORDER_ACE_LOW;
  const suitOrder: Record<Suit, number> = {
    spades: 0,
    hearts: 1,
    clubs: 2,
    diamonds: 3,
  };
  return [...cards].sort((a, b) => {
    if (mode === "suit") {
      if (suitOrder[a.suit] !== suitOrder[b.suit]) {
        return suitOrder[a.suit] - suitOrder[b.suit];
      }
      return order[a.rank] - order[b.rank];
    }
    if (order[a.rank] !== order[b.rank]) {
      return order[a.rank] - order[b.rank];
    }
    return suitOrder[a.suit] - suitOrder[b.suit];
  });
}

export function cardLabel(card: Card): string {
  return `${card.rank}${SUIT_SYMBOLS[card.suit]}`;
}

export function rankDisplay(rank: Rank): string {
  switch (rank) {
    case "A":
      return "Ace";
    case "J":
      return "Jack";
    case "Q":
      return "Queen";
    case "K":
      return "King";
    default:
      return rank;
  }
}

export function rankPlural(rank: Rank): string {
  if (rank === "6") return "6s";
  if (rank === "A") return "Aces";
  if (rank === "J") return "Jacks";
  if (rank === "Q") return "Queens";
  if (rank === "K") return "Kings";
  return `${rank}s`;
}
