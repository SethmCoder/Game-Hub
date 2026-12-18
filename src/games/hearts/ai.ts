import {
  RANK_ORDER_ACE_HIGH,
  type Card,
  type Suit,
} from "@/lib/game-engine/cards";
import { createRng, type RngFn } from "@/lib/game-engine/rng";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { cardPenalty } from "./engine";
import type {
  HeartsAction,
  HeartsPassAction,
  HeartsPlayAction,
  HeartsView,
} from "./types";

const TWO_OF_CLUBS_ID = "2_clubs";
const QUEEN_OF_SPADES_ID = "Q_spades";
const KING_OF_SPADES_ID = "K_spades";
const ACE_OF_SPADES_ID = "A_spades";

function rankValue(card: Card): number {
  return RANK_ORDER_ACE_HIGH[card.rank];
}

function isPassAction(action: HeartsAction): action is HeartsPassAction {
  return action.type === "pass";
}

function isPlayAction(action: HeartsAction): action is HeartsPlayAction {
  return action.type === "play";
}

function countBySuit(cards: readonly Card[]): Record<Suit, number> {
  const counts: Record<Suit, number> = {
    spades: 0,
    hearts: 0,
    clubs: 0,
    diamonds: 0,
  };
  for (const c of cards) {
    counts[c.suit] += 1;
  }
  return counts;
}

function scorePassCard(
  card: Card,
  suitCounts: Record<Suit, number>,
  lowSpadesCount: number,
  difficulty: AIDifficulty,
  rng: RngFn
): number {
  const rv = rankValue(card);

  if (difficulty === "easy") {
    return rv * 0.65 + rng() * 11;
  }

  const isHard = difficulty === "hard";

  if (card.id === QUEEN_OF_SPADES_ID) {
    if (isHard && lowSpadesCount >= 4) return 16;
    return 105;
  }
  if (card.id === ACE_OF_SPADES_ID) {
    return lowSpadesCount < 3 ? 92 : 20;
  }
  if (card.id === KING_OF_SPADES_ID) {
    return lowSpadesCount < 3 ? 84 : 16;
  }

  if (card.suit === "hearts") {
    if (rv >= 10) {
      return 38 + (rv - 10) * 12;
    }
    return rv * 1.8;
  }

  if (card.id === TWO_OF_CLUBS_ID) {
    return -18;
  }

  if (card.suit === "spades") {
    // Low/mid spades protect against Q♠; avoid giving them away when short
    return suitCounts.spades <= 3 ? rv * 0.8 : rv * 1.5;
  }

  // Clubs / Diamonds: favor shedding high cards and short suits
  const count = suitCounts[card.suit];
  if (count <= 3) {
    const voidWeight = isHard ? 18 : 13;
    return (4 - count) * voidWeight + rv * 2.1;
  }
  return rv * 2.1;
}

function choosePassAction(
  view: HeartsView,
  difficulty: AIDifficulty,
  passActions: HeartsPassAction[],
  rng: RngFn
): HeartsPassAction {
  const hand = view.myHand;
  const cardById = new Map<string, Card>();
  for (const c of hand) {
    cardById.set(c.id, c);
  }

  const suitCounts = countBySuit(hand);
  const lowSpadesCount = hand.filter(
    (c) => c.suit === "spades" && rankValue(c) < 12
  ).length;

  const baseScores = new Map<string, number>();
  for (const c of hand) {
    baseScores.set(
      c.id,
      scorePassCard(c, suitCounts, lowSpadesCount, difficulty, rng)
    );
  }

  if (difficulty !== "hard") {
    const sorted = [...hand].sort(
      (a, b) => (baseScores.get(b.id) ?? 0) - (baseScores.get(a.id) ?? 0)
    );
    const chosen = new Set(sorted.slice(0, 3).map((c) => c.id));
    return (
      passActions.find((a) => a.cardIds.every((id) => chosen.has(id))) ??
      passActions[0]!
    );
  }

  // Hard: evaluate all C(13,3) combinations to capture exact suit-voiding synergy
  let bestAction = passActions[0]!;
  let bestScore = -Infinity;

  for (const action of passActions) {
    const [id0, id1, id2] = action.cardIds;
    const c0 = cardById.get(id0);
    const c1 = cardById.get(id1);
    const c2 = cardById.get(id2);
    if (!c0 || !c1 || !c2) continue;

    let score =
      (baseScores.get(id0) ?? 0) +
      (baseScores.get(id1) ?? 0) +
      (baseScores.get(id2) ?? 0);

    const passedSuits: Record<Suit, number> = {
      spades: 0,
      hearts: 0,
      clubs: 0,
      diamonds: 0,
    };
    passedSuits[c0.suit] += 1;
    passedSuits[c1.suit] += 1;
    passedSuits[c2.suit] += 1;

    // Bonus for creating a complete void in clubs or diamonds
    for (const minor of ["clubs", "diamonds"] as const) {
      if (suitCounts[minor] > 0 && suitCounts[minor] - passedSuits[minor] === 0) {
        score += 28;
      }
    }

    // Bonus for voiding hearts if they were all dangerous high cards
    if (suitCounts.hearts > 0 && suitCounts.hearts - passedSuits.hearts === 0) {
      score += 22;
    }

    // Penalize stripping spade guards while keeping A♠/K♠/Q♠
    const passedSet = new Set(action.cardIds);
    const remainingSpades = hand.filter(
      (c) => c.suit === "spades" && !passedSet.has(c.id)
    );
    const keepsDangerousSpade = remainingSpades.some(
      (c) =>
        c.id === QUEEN_OF_SPADES_ID ||
        c.id === KING_OF_SPADES_ID ||
        c.id === ACE_OF_SPADES_ID
    );
    const remainingLowSpades = remainingSpades.filter(
      (c) => rankValue(c) < 12
    ).length;
    if (keepsDangerousSpade && remainingLowSpades < 2) {
      score -= 32;
    }

    // Tiny deterministic tiebreaker
    score += rng() * 0.05;

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

interface PlayCandidate {
  action: HeartsPlayAction;
  card: Card;
}

function highestByRank(list: readonly PlayCandidate[]): PlayCandidate {
  let best = list[0]!;
  for (const item of list) {
    if (rankValue(item.card) > rankValue(best.card)) {
      best = item;
    }
  }
  return best;
}

function lowestByRank(list: readonly PlayCandidate[]): PlayCandidate {
  let best = list[0]!;
  for (const item of list) {
    if (rankValue(item.card) < rankValue(best.card)) {
      best = item;
    }
  }
  return best;
}

function detectMoonThreat(view: HeartsView, playerId: string): string | null {
  let total = 0;
  let leaderId: string | null = null;
  let leaderPts = 0;
  for (const [id, pts] of Object.entries(view.roundPoints)) {
    total += pts;
    if (pts > leaderPts) {
      leaderPts = pts;
      leaderId = id;
    }
  }
  if (leaderId && leaderId !== playerId && leaderPts >= 14 && leaderPts === total) {
    return leaderId;
  }
  return null;
}

function currentTrickWinnerId(view: HeartsView): string | null {
  if (view.currentTrick.length === 0) return null;
  const ledSuit = view.currentTrick[0]!.card.suit;
  let winner = view.currentTrick[0]!;
  for (const play of view.currentTrick) {
    if (
      play.card.suit === ledSuit &&
      rankValue(play.card) > rankValue(winner.card)
    ) {
      winner = play;
    }
  }
  return winner.playerId;
}

function choosePlayAction(
  view: HeartsView,
  playerId: string,
  difficulty: AIDifficulty,
  playActions: HeartsPlayAction[],
  rng: RngFn
): HeartsPlayAction {
  const cardById = new Map<string, Card>();
  for (const c of view.myHand) {
    cardById.set(c.id, c);
  }

  const candidates: PlayCandidate[] = [];
  for (const action of playActions) {
    const card = cardById.get(action.cardId);
    if (card) candidates.push({ action, card });
  }
  if (candidates.length === 0) return playActions[0]!;

  // Easy: mostly random with a slight lean toward low cards
  if (difficulty === "easy") {
    if (rng() < 0.42) {
      return lowestByRank(candidates).action;
    }
    return candidates[Math.floor(rng() * candidates.length)]!.action;
  }

  const isHard = difficulty === "hard";
  const holdsQueen = view.myHand.some((c) => c.id === QUEEN_OF_SPADES_ID);
  const holdsAceOrKingSpades = view.myHand.some(
    (c) => c.id === ACE_OF_SPADES_ID || c.id === KING_OF_SPADES_ID
  );
  const queenOut = !view.queenOfSpadesPlayed && !holdsQueen;
  const suitCounts = countBySuit(view.myHand);
  const moonThreatId = isHard ? detectMoonThreat(view, playerId) : null;

  // --- LEADING ---
  if (view.currentTrick.length === 0) {
    if (!isHard) {
      const nonHearts = candidates.filter((c) => c.card.suit !== "hearts");
      const pool = nonHearts.length > 0 ? nonHearts : candidates;
      const safe = pool.filter(
        (c) =>
          !(
            c.card.suit === "spades" &&
            (c.card.id === QUEEN_OF_SPADES_ID ||
              c.card.id === KING_OF_SPADES_ID ||
              c.card.id === ACE_OF_SPADES_ID)
          )
      );
      return lowestByRank(safe.length > 0 ? safe : pool).action;
    }

    // Hard: inspect lastTrick for any opponent who showed void
    let lastTrickVoidSuit: Suit | null = null;
    if (view.lastTrick) {
      const led = view.lastTrick.ledSuit;
      if (
        view.lastTrick.plays.some(
          (p) => p.playerId !== playerId && p.card.suit !== led
        )
      ) {
        lastTrickVoidSuit = led;
      }
    }

    let best = candidates[0]!;
    let bestScore = -Infinity;

    for (const item of candidates) {
      const { card } = item;
      const rv = rankValue(card);
      // Lower rank is safer to lead
      let score = (15 - rv) * 5;

      // Avoid leading high spades when Q♠ is still out or held
      if (card.suit === "spades") {
        if (card.id === QUEEN_OF_SPADES_ID) {
          score -= 70;
        } else if (
          (card.id === ACE_OF_SPADES_ID || card.id === KING_OF_SPADES_ID) &&
          queenOut
        ) {
          score -= 55;
        } else if (queenOut && holdsAceOrKingSpades) {
          score -= 18;
        } else if (queenOut && !holdsAceOrKingSpades && rv < 12) {
          // Classic safe flush: lead a spade below Q to draw out Q/K/A♠
          score += 12;
        }
      }

      // Slightly avoid leading hearts unless very low or needed
      if (card.suit === "hearts") {
        score -= rv >= 7 ? 24 : 8;
        if (view.heartsBroken && rv <= 4) {
          score += 6;
        }
      }

      // Slightly favor leading from shorter minor suits to maintain duck control
      if (
        (card.suit === "clubs" || card.suit === "diamonds") &&
        suitCounts[card.suit] <= 2 &&
        rv <= 6
      ) {
        score += 7;
      }

      // Be cautious re-leading a suit someone just showed void in
      if (lastTrickVoidSuit === card.suit && rv >= 6) {
        score -= 12;
      }

      if (moonThreatId && card.suit === "hearts" && rv >= 10) {
        score += 16;
      }

      score += rng() * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    return best.action;
  }

  // --- FOLLOWING OR VOID ---
  const ledSuit = view.currentTrick[0]!.card.suit;
  const isFollowing = candidates[0]!.card.suit === ledSuit;
  const isLastToPlay = view.currentTrick.length === 3;
  const trickPoints = view.currentTrick.reduce(
    (sum, p) => sum + cardPenalty(p.card),
    0
  );
  const winningId = currentTrickWinnerId(view);

  if (isFollowing) {
    let highestLed = 0;
    for (const play of view.currentTrick) {
      if (play.card.suit === ledSuit && rankValue(play.card) > highestLed) {
        highestLed = rankValue(play.card);
      }
    }

    // If A♠ or K♠ is already winning a spade trick and we hold Q♠, dump Q♠ immediately!
    if (ledSuit === "spades" && highestLed > 12) {
      const queen = candidates.find((c) => c.card.id === QUEEN_OF_SPADES_ID);
      if (queen) {
        if (!moonThreatId || winningId !== moonThreatId) {
          return queen.action;
        }
      }
    }

    const ducks = candidates.filter((c) => rankValue(c.card) < highestLed);
    const nonQueen = candidates.filter((c) => c.card.id !== QUEEN_OF_SPADES_ID);

    // Last to play on a 0-point trick: safely dump our highest non-penalty card
    if (isLastToPlay && trickPoints === 0) {
      const safeNonPenalty = candidates.filter(
        (c) => cardPenalty(c.card) === 0
      );
      if (safeNonPenalty.length > 0) {
        return highestByRank(safeNonPenalty).action;
      }
    }

    // Hard: break an opponent's moon attempt if they're winning points
    if (
      moonThreatId &&
      winningId === moonThreatId &&
      trickPoints > 0 &&
      nonQueen.length > 0
    ) {
      const over = nonQueen.filter((c) => rankValue(c.card) > highestLed);
      if (over.length > 0) {
        return highestByRank(over).action;
      }
    }

    if (ducks.length > 0) {
      // Duck safely with the highest card still below the current winner
      return highestByRank(ducks).action;
    }

    // Forced to win (no card below highestLed)
    const pool = nonQueen.length > 0 ? nonQueen : candidates;
    if (isLastToPlay) {
      // Guaranteed to take the trick — shed highest card (avoiding Q♠ if possible)
      return highestByRank(pool).action;
    }
    // Players remain behind us — play lowest non-Q♠ card
    return lowestByRank(pool).action;
  }

  // --- VOID (SLOUGHING) ---
  const avoidFeedingMoon = moonThreatId !== null && winningId === moonThreatId;

  // 1. Dump Q♠ first (unless feeding a moon shooter)
  if (!avoidFeedingMoon) {
    const queen = candidates.find((c) => c.card.id === QUEEN_OF_SPADES_ID);
    if (queen) return queen.action;
  }

  // 2. Hard: dump A♠ / K♠ when Q♠ hasn't appeared yet
  if (isHard && queenOut) {
    const aceSpades = candidates.find((c) => c.card.id === ACE_OF_SPADES_ID);
    if (aceSpades) return aceSpades.action;
    const kingSpades = candidates.find((c) => c.card.id === KING_OF_SPADES_ID);
    if (kingSpades) return kingSpades.action;
  }

  // 3. Dump highest Heart (unless feeding a moon shooter)
  if (!avoidFeedingMoon) {
    const hearts = candidates.filter((c) => c.card.suit === "hearts");
    if (hearts.length > 0) {
      return highestByRank(hearts).action;
    }
  }

  // 4. Medium: dump A♠ / K♠ if Q♠ is still out
  if (!isHard && queenOut) {
    const highSpade = candidates.find(
      (c) => c.card.id === ACE_OF_SPADES_ID || c.card.id === KING_OF_SPADES_ID
    );
    if (highSpade) return highSpade.action;
  }

  // 5. Hard: prefer shedding highest card, favoring creating a void in short suits
  if (isHard) {
    let best = candidates[0]!;
    let bestScore = -Infinity;
    for (const item of candidates) {
      const rv = rankValue(item.card);
      let score = rv * 4;
      if (suitCounts[item.card.suit] === 1 && rv >= 7) {
        score += 12;
      } else if (suitCounts[item.card.suit] === 2 && rv >= 10) {
        score += 6;
      }
      if (avoidFeedingMoon && cardPenalty(item.card) > 0) {
        score -= 100;
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best.action;
  }

  // 6. Fallback: highest card overall
  return highestByRank(candidates).action;
}

export const ai: GameAI<HeartsView, HeartsAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("No legal actions available for Hearts AI.");
    }
    if (legalActions.length === 1) {
      return legalActions[0]!;
    }

    const rng = createRng(
      `hearts-ai:${view.handNumber}:${view.trickNumber}:${view.turnNumber}:${playerId}:${difficulty}`
    );

    if (view.phase === "passing") {
      const passActions = legalActions.filter(isPassAction);
      if (passActions.length > 0) {
        return choosePassAction(view, difficulty, passActions, rng);
      }
    }

    if (view.phase === "playing") {
      const playActions = legalActions.filter(isPlayAction);
      if (playActions.length > 0) {
        return choosePlayAction(view, playerId, difficulty, playActions, rng);
      }
    }

    return legalActions[0]!;
  },
};
