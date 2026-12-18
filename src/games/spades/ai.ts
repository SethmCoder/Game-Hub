import {
  RANK_ORDER_ACE_HIGH,
  type Card,
  type Suit,
} from "@/lib/game-engine/cards";
import { createRng } from "@/lib/game-engine/rng";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  getPartnerSeat,
  SPADES_MAX_BID,
  type SpadesAction,
  type SpadesBidAction,
  type SpadesPlayAction,
  type SpadesView,
  type TrickPlay,
} from "./types";

const SIDE_SUITS: readonly Suit[] = ["hearts", "clubs", "diamonds"];

function isBidAction(action: SpadesAction): action is SpadesBidAction {
  return action.type === "bid";
}

function isPlayAction(action: SpadesAction): action is SpadesPlayAction {
  return action.type === "play";
}

function rankVal(card: Card): number {
  return RANK_ORDER_ACE_HIGH[card.rank];
}

function cardBeats(contender: Card, winner: Card, ledSuit: Suit): boolean {
  if (contender.suit === "spades" && winner.suit !== "spades") return true;
  if (contender.suit !== "spades" && winner.suit === "spades") return false;
  if (contender.suit === winner.suit) {
    return rankVal(contender) > rankVal(winner);
  }
  return contender.suit === ledSuit && winner.suit !== ledSuit;
}

function getCurrentWinner(trick: readonly TrickPlay[], ledSuit: Suit): TrickPlay | null {
  if (trick.length === 0) return null;
  let best = trick[0];
  for (let i = 1; i < trick.length; i++) {
    if (cardBeats(trick[i].card, best.card, ledSuit)) {
      best = trick[i];
    }
  }
  return best;
}

function groupBySuit(cards: readonly Card[]): Record<Suit, Card[]> {
  const groups: Record<Suit, Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };
  for (const card of cards) {
    groups[card.suit].push(card);
  }
  return groups;
}

function lowestByRank<T extends { card: Card }>(items: readonly T[]): T {
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (rankVal(items[i].card) < rankVal(best.card)) {
      best = items[i];
    }
  }
  return best;
}

function highestByRank<T extends { card: Card }>(items: readonly T[]): T {
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (rankVal(items[i].card) > rankVal(best.card)) {
      best = items[i];
    }
  }
  return best;
}

function chooseBid(
  view: SpadesView,
  playerId: string,
  difficulty: AIDifficulty,
  bidActions: SpadesBidAction[]
): SpadesBidAction {
  const hand = view.myHand;
  const bySuit = groupBySuit(hand);
  const spades = bySuit.spades;
  const rng = createRng(`spades-bid:${view.handNumber}:${view.turnNumber}:${playerId}`);

  const mySeat = view.players.findIndex((p) => p.id === playerId);
  const partner = mySeat >= 0 ? view.players[getPartnerSeat(mySeat)] : undefined;
  const partnerBid = partner ? view.bids[partner.id] : null;

  // Evaluate Nil candidate on Medium & Hard:
  // No spades higher than 9, <= 2 spades, and no side-suit Aces or Kings.
  const hasHighSpadeAbove9 = spades.some((c) => rankVal(c) > 9);
  const hasSideAceOrKing = SIDE_SUITS.some((suit) =>
    bySuit[suit].some((c) => c.rank === "A" || c.rank === "K")
  );
  const hasDangerousShortQueen = SIDE_SUITS.some(
    (suit) => bySuit[suit].length <= 2 && bySuit[suit].some((c) => c.rank === "Q")
  );
  const canBidNil = bidActions.some((a) => a.amount === 0);

  if (
    canBidNil &&
    difficulty !== "easy" &&
    spades.length <= 2 &&
    !hasHighSpadeAbove9 &&
    !hasSideAceOrKing &&
    !(difficulty === "hard" && hasDangerousShortQueen) &&
    !(difficulty === "hard" && partnerBid === 0)
  ) {
    return bidActions.find((a) => a.amount === 0)!;
  }

  let expected = 0;
  let highSpadeCount = 0;

  // High spades
  for (const c of spades) {
    if (c.rank === "A") {
      expected += 1.0;
      highSpadeCount++;
    } else if (c.rank === "K") {
      expected += spades.length >= 2 ? 0.85 : 0.4;
      highSpadeCount++;
    } else if (c.rank === "Q") {
      expected += spades.length >= 3 ? 0.65 : spades.length === 2 ? 0.25 : 0.05;
      highSpadeCount++;
    } else if (c.rank === "J" && spades.length >= 4 && difficulty === "hard") {
      expected += 0.3;
    }
  }

  // Extra spade length (4+)
  if (spades.length >= 4) {
    expected += (spades.length - 3) * 0.7;
  }

  // Side-suit honors & short suits
  let ruffBonus = 0;
  for (const suit of SIDE_SUITS) {
    const suitCards = bySuit[suit];
    const len = suitCards.length;
    if (len === 0) {
      ruffBonus += 0.9;
      continue;
    }
    if (len === 1) {
      ruffBonus += 0.45;
    }
    for (const c of suitCards) {
      if (c.rank === "A") {
        expected += len >= 6 ? 0.8 : 0.95;
      } else if (c.rank === "K") {
        expected += len === 1 ? 0.2 : len >= 6 ? 0.45 : 0.65;
      } else if (c.rank === "Q" && len >= 3 && len <= 5 && difficulty === "hard") {
        expected += 0.2;
      }
    }
  }

  // Only credit voids/singletons when holding usable trump
  if (spades.length >= 2) {
    const spareTrumps = Math.max(0, spades.length - highSpadeCount);
    const maxRuffCredit = spareTrumps * 0.75 + 0.5;
    expected += Math.min(ruffBonus, maxRuffCredit);
  }

  let targetBid = Math.max(1, Math.min(SPADES_MAX_BID, Math.round(expected)));

  // Hard AI checks table saturation slightly so it avoids overbidding on marginal hands
  if (difficulty === "hard") {
    let existingTotal = 0;
    for (const p of view.players) {
      const b = view.bids[p.id];
      if (b !== null && b > 0) existingTotal += b;
    }
    if (existingTotal + targetBid >= 14 && expected - Math.floor(expected) < 0.65) {
      targetBid = Math.max(1, targetBid - 1);
    }
  }

  // Easy AI adds slight jitter
  if (difficulty === "easy") {
    const roll = rng();
    if (roll < 0.3) targetBid = Math.max(1, targetBid - 1);
    else if (roll > 0.72) targetBid = Math.min(SPADES_MAX_BID, targetBid + 1);
  }

  // Return exact matching legal action (or closest)
  let bestAction = bidActions[0];
  let bestDist = Math.abs(bestAction.amount - targetBid);
  for (let i = 1; i < bidActions.length; i++) {
    const dist = Math.abs(bidActions[i].amount - targetBid);
    if (dist < bestDist) {
      bestDist = dist;
      bestAction = bidActions[i];
    }
  }
  return bestAction;
}

interface PlayOption {
  action: SpadesPlayAction;
  card: Card;
}

function choosePlay(
  view: SpadesView,
  playerId: string,
  difficulty: AIDifficulty,
  playActions: SpadesPlayAction[]
): SpadesPlayAction {
  const handMap = new Map<string, Card>();
  for (const card of view.myHand) {
    handMap.set(card.id, card);
  }

  const options: PlayOption[] = [];
  for (const action of playActions) {
    const card = handMap.get(action.cardId);
    if (card) options.push({ action, card });
  }
  if (options.length === 0) return playActions[0];
  if (options.length === 1) return options[0].action;

  const rng = createRng(
    `spades-play:${view.handNumber}:${view.trickNumber}:${view.turnNumber}:${playerId}`
  );

  // Easy AI occasionally makes a loose random legal play
  if (difficulty === "easy" && rng() < 0.25) {
    return options[Math.floor(rng() * options.length)].action;
  }

  const mySeat = view.players.findIndex((p) => p.id === playerId);
  const partner = mySeat >= 0 ? view.players[getPartnerSeat(mySeat)] : undefined;
  const myBid = view.bids[playerId] ?? 1;
  const partnerBid = partner ? (view.bids[partner.id] ?? 1) : 1;
  const isNil = myBid === 0;
  const partnerIsNil = partnerBid === 0;

  const teamBid = (isNil ? 0 : myBid) + (partnerIsNil ? 0 : partnerBid);
  const teamTricks =
    (isNil ? 0 : (view.tricksWon[playerId] ?? 0)) +
    (partnerIsNil ? 0 : partner ? (view.tricksWon[partner.id] ?? 0) : 0);
  const avoidBags = difficulty === "hard" && !isNil && teamBid > 0 && teamTricks >= teamBid;

  const nonSpades = options.filter((o) => o.card.suit !== "spades");
  const spades = options.filter((o) => o.card.suit === "spades");

  // LEADING
  if (view.currentTrick.length === 0) {
    if (isNil || avoidBags) {
      // Duck safely: lead lowest non-spade if available, else lowest spade.
      return lowestByRank(nonSpades.length > 0 ? nonSpades : options).action;
    }

    // Lead a side-suit Ace first to cash safe tricks before opponents go void.
    const sideAces = nonSpades.filter((o) => o.card.rank === "A");
    if (sideAces.length > 0) {
      return sideAces[0].action;
    }

    // On Hard, if holding a strong spade suit and spades are broken, pull trumps.
    if (difficulty === "hard" && spades.length >= 4) {
      const spadeAce = spades.find((o) => o.card.rank === "A");
      if (spadeAce) return spadeAce.action;
    }

    // Prefer leading a low card from a side suit (shortest without a lone King to avoid getting caught).
    if (nonSpades.length > 0) {
      const bySuit = groupBySuit(view.myHand);
      let best = nonSpades[0];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const opt of nonSpades) {
        const len = bySuit[opt.card.suit].length;
        // Lower score = preferred lead: prefer small cards, slightly prefer longer suits to stay safe
        const hasKing = bySuit[opt.card.suit].some((c) => c.rank === "K");
        const penalty = hasKing && len === 2 && opt.card.rank === "K" ? 6 : 0;
        const score = rankVal(opt.card) + penalty - len * 0.6;
        if (score < bestScore) {
          bestScore = score;
          best = opt;
        }
      }
      return best.action;
    }

    return lowestByRank(options).action;
  }

  // FOLLOWING
  const ledSuit = view.ledSuit ?? view.currentTrick[0].card.suit;
  const currentWinner = getCurrentWinner(view.currentTrick, ledSuit)!;
  const partnerWinning = Boolean(partner && currentWinner.playerId === partner.id);
  const isLastToPlay = view.currentTrick.length === 3;
  const isFollowingSuit = options.every((o) => o.card.suit === ledSuit);

  const winners = options.filter((o) => cardBeats(o.card, currentWinner.card, ledSuit));
  const losers = options.filter((o) => !cardBeats(o.card, currentWinner.card, ledSuit));

  // Strategy A: Playing Nil — aggressively duck and dump highest non-spades when void.
  if (isNil) {
    if (!isFollowingSuit) {
      // Void in led suit: dump highest non-spade loser (or highest spade loser if only spades).
      const nonSpadeLosers = losers.filter((o) => o.card.suit !== "spades");
      if (nonSpadeLosers.length > 0) {
        return highestByRank(nonSpadeLosers).action;
      }
      if (losers.length > 0) {
        return highestByRank(losers).action;
      }
      // Forced to win with a spade
      return (isLastToPlay ? highestByRank(options) : lowestByRank(options)).action;
    }

    // Following suit on Nil
    if (losers.length > 0) {
      // Duck safely with the highest losing card to shed future danger
      return highestByRank(losers).action;
    }
    // Forced to beat current winner: if last to play dump highest; else dump lowest hoping someone overtakes
    return (isLastToPlay ? highestByRank(winners) : lowestByRank(winners)).action;
  }

  // Strategy B: Protect partner's Nil if they are currently winning the trick!
  if (partnerWinning && partnerIsNil && winners.length > 0 && difficulty !== "easy") {
    const nonSpadeWinners = winners.filter((o) => o.card.suit !== "spades");
    if (nonSpadeWinners.length > 0) {
      return lowestByRank(nonSpadeWinners).action;
    }
    return lowestByRank(winners).action;
  }

  // Strategy C: Already made contract on Hard — dodge unnecessary bags safely.
  if (avoidBags) {
    if (losers.length > 0) {
      const nonSpadeLosers = losers.filter((o) => o.card.suit !== "spades");
      if (nonSpadeLosers.length > 0) {
        // Shed highest safe non-spade when last or when partner is winning; else play highest safe loser
        return highestByRank(nonSpadeLosers).action;
      }
      return highestByRank(losers).action;
    }
    return lowestByRank(options).action;
  }

  // Strategy D: Trying to make contract
  const partnerStrong =
    partnerWinning &&
    !partnerIsNil &&
    (isLastToPlay ||
      (currentWinner.card.suit === "spades" && rankVal(currentWinner.card) >= 11) ||
      (currentWinner.card.suit === ledSuit &&
        (currentWinner.card.rank === "A" ||
          (currentWinner.card.rank === "K" && view.currentTrick.length >= 2))));

  if (partnerStrong) {
    // Don't overtake a strongly winning partner; slough lowest non-spade card.
    return lowestByRank(nonSpades.length > 0 ? nonSpades : options).action;
  }

  if (winners.length > 0) {
    if (isFollowingSuit) {
      return lowestByRank(winners).action;
    }
    // Void in led suit: trump with lowest winning spade.
    const spadeWinners = winners.filter((o) => o.card.suit === "spades");
    if (spadeWinners.length > 0) {
      return lowestByRank(spadeWinners).action;
    }
    return lowestByRank(winners).action;
  }

  // Cannot win: slough lowest non-spade (preserve trumps).
  return lowestByRank(nonSpades.length > 0 ? nonSpades : options).action;
}

export const ai: GameAI<SpadesView, SpadesAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length <= 1) {
      return legalActions[0];
    }

    const nextHand = legalActions.find((a) => a.type === "next_hand");
    if (nextHand) return nextHand;

    const bidActions = legalActions.filter(isBidAction);
    if (bidActions.length > 0) {
      return chooseBid(view, playerId, difficulty, bidActions);
    }

    const playActions = legalActions.filter(isPlayAction);
    if (playActions.length > 0) {
      return choosePlay(view, playerId, difficulty, playActions);
    }

    return legalActions[0];
  },
};
