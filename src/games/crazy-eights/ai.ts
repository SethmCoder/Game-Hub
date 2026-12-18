import { SUITS, type Card, type Suit } from "@/lib/game-engine/cards";
import type { GameAI } from "@/lib/game-engine/types";
import { cardPoints } from "./engine";
import type {
  CrazyEightsAction,
  CrazyEightsPlayAction,
  CrazyEightsPlayerView,
  CrazyEightsView,
} from "./types";

function isPlayAction(action: CrazyEightsAction): action is CrazyEightsPlayAction {
  return action.type === "play";
}

function pickRandom<T>(items: readonly T[]): T {
  const index = Math.floor(Math.random() * items.length);
  return items[index]!;
}

interface SuitStats {
  counts: Record<Suit, number>;
  points: Record<Suit, number>;
}

function computeNonEightSuitStats(
  hand: readonly Card[],
  excludeCardId?: string
): SuitStats {
  const counts: Record<Suit, number> = {
    spades: 0,
    hearts: 0,
    clubs: 0,
    diamonds: 0,
  };
  const points: Record<Suit, number> = {
    spades: 0,
    hearts: 0,
    clubs: 0,
    diamonds: 0,
  };

  for (const card of hand) {
    if (card.id === excludeCardId || card.rank === "8") continue;
    counts[card.suit] += 1;
    points[card.suit] += cardPoints(card);
  }

  return { counts, points };
}

function getDominantSuit(stats: SuitStats): Suit {
  let bestSuit: Suit = SUITS[0];
  let bestCount = -1;
  let bestPoints = -1;

  for (const suit of SUITS) {
    const c = stats.counts[suit];
    const p = stats.points[suit];
    if (c > bestCount || (c === bestCount && p > bestPoints)) {
      bestSuit = suit;
      bestCount = c;
      bestPoints = p;
    }
  }
  return bestSuit;
}

function getNextOpponent(
  players: readonly CrazyEightsPlayerView[],
  playerId: string
): CrazyEightsPlayerView | null {
  if (players.length <= 1) return null;
  const idx = players.findIndex((p) => p.id === playerId);
  if (idx === -1) return null;
  return players[(idx + 1) % players.length] ?? null;
}

function chooseBestByScore<T>(
  items: readonly T[],
  scoreFn: (item: T) => number
): T {
  let best: T = items[0]!;
  let bestScore = -Infinity;

  for (const item of items) {
    const score = scoreFn(item);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

export const ai: GameAI<CrazyEightsView, CrazyEightsAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("Crazy Eights AI received no legal actions.");
    }
    if (legalActions.length === 1) {
      return legalActions[0]!;
    }

    const handById = new Map<string, Card>();
    for (const card of view.myHand) {
      handById.set(card.id, card);
    }

    const playActions = legalActions.filter(isPlayAction);
    const nonEightPlays: CrazyEightsPlayAction[] = [];
    const eightPlays: CrazyEightsPlayAction[] = [];

    for (const action of playActions) {
      const card = handById.get(action.cardId);
      if (card?.rank === "8" || action.chosenSuit !== undefined) {
        eightPlays.push(action);
      } else {
        nonEightPlays.push(action);
      }
    }

    const drawAction = legalActions.find((a) => a.type === "draw") ?? null;
    const passAction = legalActions.find((a) => a.type === "pass") ?? null;
    const fallbackAction = drawAction ?? passAction ?? legalActions[0]!;

    // Easy: random non-8 play if available, else random 8 + suit, else draw/pass.
    if (difficulty === "easy") {
      if (nonEightPlays.length > 0) return pickRandom(nonEightPlays);
      if (eightPlays.length > 0) return pickRandom(eightPlays);
      return fallbackAction;
    }

    // Medium: save 8s, shed highest-point matching card, pick most frequent suit on 8.
    if (difficulty === "medium") {
      if (nonEightPlays.length > 0) {
        const stats = computeNonEightSuitStats(view.myHand);
        return chooseBestByScore(nonEightPlays, (action) => {
          const card = handById.get(action.cardId);
          if (!card) return 0;
          const pts = cardPoints(card);
          const remainingInSuit = Math.max(0, stats.counts[card.suit] - 1);
          return pts * 10 + remainingInSuit * 2;
        });
      }

      if (eightPlays.length > 0) {
        return chooseBestByScore(eightPlays, (action) => {
          const suit = action.chosenSuit;
          if (!suit) return -1;
          const remaining = computeNonEightSuitStats(view.myHand, action.cardId);
          return remaining.counts[suit] * 20 + remaining.points[suit] * 0.5;
        });
      }

      return fallbackAction;
    }

    // Hard: save 8s, dump high-point cards (K/Q/J/10), protect dominant suit
    // unless targeting next player's failed suits, and choose optimal wild suit.
    const nextOpp = getNextOpponent(view.players, playerId);
    const nextFailed = new Set<Suit>(
      nextOpp ? (view.failedSuits[nextOpp.id] ?? []) : []
    );
    const nextHandCount = nextOpp?.handCount ?? 99;
    const urgencyBonus = nextHandCount <= 2 ? 18 : nextHandCount === 3 ? 7 : 0;

    if (nonEightPlays.length > 0) {
      if (view.myHand.length === 1) {
        return nonEightPlays[0]!;
      }

      const currentStats = computeNonEightSuitStats(view.myHand);
      const dominantSuit = getDominantSuit(currentStats);

      return chooseBestByScore(nonEightPlays, (action) => {
        const card = handById.get(action.cardId);
        if (!card) return 0;

        const remaining = computeNonEightSuitStats(view.myHand, card.id);
        let score = cardPoints(card) * 4;

        const isSwitchingSuit = card.suit !== view.activeSuit;
        const targetsNextWeakness = nextFailed.has(card.suit);

        if (isSwitchingSuit) {
          if (targetsNextWeakness) {
            score += 22 + urgencyBonus;
          } else if (
            view.activeSuit === dominantSuit &&
            remaining.counts[card.suit] < remaining.counts[dominantSuit]
          ) {
            // Avoid abandoning our dominant suit without a tactical weakness target.
            score -= 18;
          } else if (card.suit === dominantSuit) {
            score += 10;
          }
        } else if (targetsNextWeakness) {
          // Keep pressuring the next player on a suit they already failed to match.
          score += 10 + urgencyBonus * 0.7;
        }

        // Prefer ending the play on a suit where we still hold follow-up cards.
        score += remaining.counts[card.suit] * 3;

        // Small extra pressure when any other opponent is down to their last card.
        for (const opp of view.players) {
          if (opp.id === playerId || opp.id === nextOpp?.id) continue;
          if (opp.handCount === 1 && (view.failedSuits[opp.id] ?? []).includes(card.suit)) {
            score += 6;
          }
        }

        return score;
      });
    }

    if (eightPlays.length > 0) {
      if (view.myHand.length === 1) {
        return eightPlays[0]!;
      }

      return chooseBestByScore(eightPlays, (action) => {
        const suit = action.chosenSuit;
        if (!suit) return -1;

        const remaining = computeNonEightSuitStats(view.myHand, action.cardId);
        let score = remaining.counts[suit] * 18 + remaining.points[suit] * 0.6;

        if (nextFailed.has(suit)) {
          score += 20 + urgencyBonus;
        }

        for (const opp of view.players) {
          if (opp.id === playerId || opp.id === nextOpp?.id) continue;
          if (opp.handCount === 1 && (view.failedSuits[opp.id] ?? []).includes(suit)) {
            score += 8;
          }
        }

        return score;
      });
    }

    return fallbackAction;
  },
};
