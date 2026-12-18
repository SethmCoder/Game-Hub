import {
  RANK_ORDER_ACE_LOW,
  type Card,
  type Rank,
  type Suit,
} from "@/lib/game-engine/cards";
import { createRng } from "@/lib/game-engine/rng";
import type { GameAI } from "@/lib/game-engine/types";
import { canLayOff, cardDeadwood, handDeadwood } from "./engine";
import type {
  RummyAction,
  RummyDiscardAction,
  RummyDiscardPickup,
  RummyLayOffAction,
  RummyMeld,
  RummyMeldAction,
  RummyView,
} from "./types";

interface CandidateMeld {
  mask: number;
  points: number;
}

interface HandEvaluation {
  bestMeldDeadwoodReduction: number;
  nearMeldConnectors: number;
  deadwood: number;
  compositeScore: number;
}

function isMeldAction(action: RummyAction): action is RummyMeldAction {
  return action.type === "meld";
}

function isLayOffAction(action: RummyAction): action is RummyLayOffAction {
  return action.type === "layoff";
}

function isDiscardAction(action: RummyAction): action is RummyDiscardAction {
  return action.type === "discard";
}

function findCandidateMelds(cards: readonly Card[]): CandidateMeld[] {
  const n = cards.length;
  if (n < 3) return [];

  const melds: CandidateMeld[] = [];

  // Sets (by rank)
  const byRank = new Map<Rank, number[]>();
  for (let i = 0; i < n; i++) {
    const list = byRank.get(cards[i].rank) ?? [];
    list.push(i);
    byRank.set(cards[i].rank, list);
  }

  for (const indices of byRank.values()) {
    if (indices.length < 3) continue;
    // Deduplicate by suit
    const unique: number[] = [];
    const seen = new Set<Suit>();
    for (const idx of indices) {
      if (!seen.has(cards[idx].suit)) {
        seen.add(cards[idx].suit);
        unique.push(idx);
      }
    }
    const m = unique.length;
    if (m < 3) continue;
    for (let a = 0; a < m; a++) {
      for (let b = a + 1; b < m; b++) {
        for (let c = b + 1; c < m; c++) {
          const ia = unique[a];
          const ib = unique[b];
          const ic = unique[c];
          melds.push({
            mask: (1 << ia) | (1 << ib) | (1 << ic),
            points:
              cardDeadwood(cards[ia]) +
              cardDeadwood(cards[ib]) +
              cardDeadwood(cards[ic]),
          });
        }
      }
    }
    if (m === 4) {
      const [i0, i1, i2, i3] = unique;
      melds.push({
        mask: (1 << i0) | (1 << i1) | (1 << i2) | (1 << i3),
        points:
          cardDeadwood(cards[i0]) +
          cardDeadwood(cards[i1]) +
          cardDeadwood(cards[i2]) +
          cardDeadwood(cards[i3]),
      });
    }
  }

  // Runs (by suit, Ace low)
  const bySuit = new Map<Suit, number[]>();
  for (let i = 0; i < n; i++) {
    const list = bySuit.get(cards[i].suit) ?? [];
    list.push(i);
    bySuit.set(cards[i].suit, list);
  }

  for (const indices of bySuit.values()) {
    if (indices.length < 3) continue;
    const sorted = [...indices].sort(
      (a, b) =>
        RANK_ORDER_ACE_LOW[cards[a].rank] - RANK_ORDER_ACE_LOW[cards[b].rank]
    );
    const unique: number[] = [];
    let prev = -1;
    for (const idx of sorted) {
      const val = RANK_ORDER_ACE_LOW[cards[idx].rank];
      if (val !== prev) {
        unique.push(idx);
        prev = val;
      }
    }
    let start = 0;
    while (start < unique.length) {
      let end = start;
      while (
        end + 1 < unique.length &&
        RANK_ORDER_ACE_LOW[cards[unique[end + 1]].rank] ===
          RANK_ORDER_ACE_LOW[cards[unique[end]].rank] + 1
      ) {
        end++;
      }
      const len = end - start + 1;
      if (len >= 3) {
        for (let l = 3; l <= len; l++) {
          for (let s = start; s + l - 1 <= end; s++) {
            let mask = 0;
            let pts = 0;
            for (let t = 0; t < l; t++) {
              const idx = unique[s + t];
              mask |= 1 << idx;
              pts += cardDeadwood(cards[idx]);
            }
            melds.push({ mask, points: pts });
          }
        }
      }
      start = end + 1;
    }
  }

  // Highest point melds first for tight branch-and-bound pruning
  melds.sort((a, b) => b.points - a.points);
  return melds;
}

function scoreNearMeldConnectors(
  leftovers: readonly Card[],
  tableMelds: readonly RummyMeld[]
): number {
  let score = 0;
  const n = leftovers.length;

  for (let i = 0; i < n; i++) {
    const a = leftovers[i];
    const ra = RANK_ORDER_ACE_LOW[a.rank];
    for (let j = i + 1; j < n; j++) {
      const b = leftovers[j];
      if (a.rank === b.rank && a.suit !== b.suit) {
        score += 3.0;
      } else if (a.suit === b.suit) {
        const diff = Math.abs(ra - RANK_ORDER_ACE_LOW[b.rank]);
        if (diff === 1) {
          const isEdge = ra === 1 || ra === 13 || RANK_ORDER_ACE_LOW[b.rank] === 1 || RANK_ORDER_ACE_LOW[b.rank] === 13;
          score += isEdge ? 2.6 : 3.4;
        } else if (diff === 2) {
          score += 1.25;
        }
      }
    }

    // Small synergy bonus for cards one step away from extending a table run
    for (const meld of tableMelds) {
      if (meld.type !== "run" || meld.cards.length === 0) continue;
      if (meld.cards[0].suit !== a.suit) continue;
      const minR = RANK_ORDER_ACE_LOW[meld.cards[0].rank];
      const maxR = RANK_ORDER_ACE_LOW[meld.cards[meld.cards.length - 1].rank];
      if (ra === minR - 2 || ra === maxR + 2) {
        score += 0.5;
      }
    }
  }

  return score;
}

function evaluateHand(
  cards: readonly Card[],
  tableMelds: readonly RummyMeld[]
): HandEvaluation {
  const totalDeadwood = handDeadwood(cards);
  if (cards.length === 0) {
    return {
      bestMeldDeadwoodReduction: 0,
      nearMeldConnectors: 0,
      deadwood: 0,
      compositeScore: 1000,
    };
  }

  // Only use bitmask search when cards fit comfortably in 30-bit signed mask
  if (cards.length > 28) {
    return {
      bestMeldDeadwoodReduction: 0,
      nearMeldConnectors: 0,
      deadwood: totalDeadwood,
      compositeScore: -totalDeadwood * 1.6,
    };
  }

  const candidates = findCandidateMelds(cards);
  const suffixMax = new Array<number>(candidates.length + 1).fill(0);
  for (let i = candidates.length - 1; i >= 0; i--) {
    suffixMax[i] = suffixMax[i + 1] + candidates[i].points;
  }

  let bestReduction = 0;
  let bestUsedMask = 0;

  function dfs(index: number, usedMask: number, currentPoints: number): void {
    if (currentPoints > bestReduction) {
      bestReduction = currentPoints;
      bestUsedMask = usedMask;
    }
    if (index >= candidates.length) return;
    if (currentPoints + suffixMax[index] <= bestReduction) return;

    const cand = candidates[index];
    if ((usedMask & cand.mask) === 0) {
      dfs(index + 1, usedMask | cand.mask, currentPoints + cand.points);
    }
    dfs(index + 1, usedMask, currentPoints);
  }

  dfs(0, 0, 0);

  // Collect unmelded cards and also credit immediate lay-offs onto table melds
  let layOffReduction = 0;
  const remaining: Card[] = [];
  for (let i = 0; i < cards.length; i++) {
    if ((bestUsedMask & (1 << i)) === 0) {
      remaining.push(cards[i]);
    }
  }

  const simulatedMelds: RummyMeld[] = tableMelds.map((m) => ({
    ...m,
    cards: [...m.cards],
  }));

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = remaining.length - 1; i >= 0; i--) {
      const card = remaining[i];
      const target = simulatedMelds.find((m) => canLayOff(card, m));
      if (target) {
        layOffReduction += cardDeadwood(card);
        target.cards = [...target.cards, card].sort((a, b) =>
          target.type === "run"
            ? RANK_ORDER_ACE_LOW[a.rank] - RANK_ORDER_ACE_LOW[b.rank]
            : a.suit.localeCompare(b.suit)
        );
        remaining.splice(i, 1);
        changed = true;
      }
    }
  }

  const bestMeldDeadwoodReduction = bestReduction + layOffReduction;
  const deadwood = Math.max(0, totalDeadwood - bestMeldDeadwoodReduction);
  const nearMeldConnectors = scoreNearMeldConnectors(remaining, simulatedMelds);
  const compositeScore =
    bestMeldDeadwoodReduction * 2.2 -
    deadwood * 1.6 +
    nearMeldConnectors * 2.8;

  return {
    bestMeldDeadwoodReduction,
    nearMeldConnectors,
    deadwood,
    compositeScore,
  };
}

function cardConnectivityScore(card: Card, hand: readonly Card[]): number {
  let score = 0;
  const rankVal = RANK_ORDER_ACE_LOW[card.rank];

  for (const other of hand) {
    if (other.id === card.id) continue;
    if (other.rank === card.rank && other.suit !== card.suit) {
      score += 12;
    } else if (other.suit === card.suit) {
      const diff = Math.abs(rankVal - RANK_ORDER_ACE_LOW[other.rank]);
      if (diff === 1) {
        score += 11;
      } else if (diff === 2) {
        score += 4;
      }
    }
  }

  return score;
}

function computeFeedPenalty(
  card: Card,
  pickups: readonly RummyDiscardPickup[],
  selfId: string
): number {
  let penalty = 0;
  const rankVal = RANK_ORDER_ACE_LOW[card.rank];
  const total = pickups.length;

  for (let i = 0; i < total; i++) {
    const entry = pickups[i];
    if (entry.playerId === selfId) continue;

    // Weight more recent pickups more heavily (0.65 .. 1.15)
    const recency = total <= 1 ? 1 : 0.65 + (0.5 * i) / (total - 1);
    const picked = entry.card;

    if (picked.rank === card.rank) {
      penalty += 9 * recency;
    } else if (picked.suit === card.suit) {
      const diff = Math.abs(rankVal - RANK_ORDER_ACE_LOW[picked.rank]);
      if (diff === 1) {
        penalty += 8 * recency;
      } else if (diff === 2) {
        penalty += 3 * recency;
      }
    }
  }

  return penalty;
}

function discardCardCompletesMeld(
  discardTop: Card,
  hand: readonly Card[]
): boolean {
  const combined = [...hand, discardTop];
  const candidates = findCandidateMelds(combined);
  const targetBit = 1 << hand.length;
  return candidates.some((m) => (m.mask & targetBit) !== 0);
}

function pickGreedyPlayAction(
  hand: readonly Card[],
  meldActions: readonly RummyMeldAction[],
  layOffActions: readonly RummyLayOffAction[]
): RummyAction | null {
  const byId = new Map<string, Card>();
  for (const card of hand) {
    byId.set(card.id, card);
  }

  let bestAction: RummyAction | null = null;
  let bestScore = -1;

  for (const action of meldActions) {
    let pts = 0;
    for (const id of action.cardIds) {
      const c = byId.get(id);
      if (c) pts += cardDeadwood(c);
    }
    const leavesEmpty = action.cardIds.length === hand.length ? 1000 : 0;
    const score = leavesEmpty + pts * 10 + action.cardIds.length;
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  for (const action of layOffActions) {
    const c = byId.get(action.cardId);
    const pts = c ? cardDeadwood(c) : 0;
    const leavesEmpty = hand.length === 1 ? 1000 : 0;
    const score = leavesEmpty + pts * 10 + 1;
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

function chooseEasy(
  view: RummyView,
  playerId: string,
  legalActions: readonly RummyAction[]
): RummyAction {
  const rng = createRng(
    `rummy:easy:${view.turnNumber}:${view.actionCount}:${playerId}:${view.stockCount}:${view.myHand.length}`
  );

  if (view.phase === "draw") {
    const stockAction = legalActions.find((a) => a.type === "draw_stock");
    return stockAction ?? legalActions[0];
  }

  const meldActions = legalActions.filter(isMeldAction);
  const layOffActions = legalActions.filter(isLayOffAction);
  const greedy = pickGreedyPlayAction(view.myHand, meldActions, layOffActions);
  if (greedy) return greedy;

  const discardActions = legalActions.filter(isDiscardAction);
  if (discardActions.length === 0) return legalActions[0];

  // Mix of random and high-deadwood discard
  if (rng() < 0.5) {
    const idx = Math.floor(rng() * discardActions.length);
    return discardActions[idx];
  }

  const byId = new Map(view.myHand.map((c) => [c.id, c]));
  let best = discardActions[0];
  let bestVal = -1;
  for (const action of discardActions) {
    const card = byId.get(action.cardId);
    const val = (card ? cardDeadwood(card) : 0) + rng() * 3;
    if (val > bestVal) {
      bestVal = val;
      best = action;
    }
  }
  return best;
}

function chooseMedium(
  view: RummyView,
  legalActions: readonly RummyAction[]
): RummyAction {
  if (view.phase === "draw") {
    const stockAction = legalActions.find((a) => a.type === "draw_stock");
    const discardAction = legalActions.find((a) => a.type === "draw_discard");
    const top = view.discardTop;

    if (discardAction && top) {
      const canUseForLayOff = view.melds.some((m) => canLayOff(top, m));
      const canUseForMeld = discardCardCompletesMeld(top, view.myHand);
      if (canUseForLayOff || canUseForMeld) {
        return discardAction;
      }
    }

    return stockAction ?? legalActions[0];
  }

  const meldActions = legalActions.filter(isMeldAction);
  const layOffActions = legalActions.filter(isLayOffAction);
  const greedy = pickGreedyPlayAction(view.myHand, meldActions, layOffActions);
  if (greedy) return greedy;

  const discardActions = legalActions.filter(isDiscardAction);
  if (discardActions.length === 0) return legalActions[0];

  const byId = new Map(view.myHand.map((c) => [c.id, c]));
  let best = discardActions[0];
  let bestScore = -Infinity;

  for (const action of discardActions) {
    const card = byId.get(action.cardId);
    if (!card) continue;
    const connectivity = cardConnectivityScore(card, view.myHand);
    const score = cardDeadwood(card) * 1.4 - connectivity;
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }

  return best;
}

function chooseHard(
  view: RummyView,
  playerId: string,
  legalActions: readonly RummyAction[]
): RummyAction {
  if (view.phase === "draw") {
    const stockAction = legalActions.find((a) => a.type === "draw_stock");
    const discardAction = legalActions.find((a) => a.type === "draw_discard");
    const top = view.discardTop;

    if (!stockAction) return legalActions[0];
    if (!discardAction || !top) return stockAction;

    const currentEval = evaluateHand(view.myHand, view.melds);
    const withTop = [...view.myHand, top];

    // If taking the discard lets us immediately lay it off, check whether it
    // meaningfully improves our hand (and lets us shed a weak card).
    let bestPostDeadwood = Infinity;
    let bestPostScore = -Infinity;
    let bestPostReduction = 0;

    for (const candidateDiscard of withTop) {
      // Respect same-turn discard restriction
      if (candidateDiscard.id === top.id && withTop.length > 1) continue;
      const afterDiscard = withTop.filter((c) => c.id !== candidateDiscard.id);
      const ev = evaluateHand(afterDiscard, view.melds);
      const feedPenalty = computeFeedPenalty(
        candidateDiscard,
        view.recentDiscardPickups,
        playerId
      );
      const adjustedScore = ev.compositeScore - feedPenalty * 0.8;
      if (adjustedScore > bestPostScore) {
        bestPostScore = adjustedScore;
        bestPostDeadwood = ev.deadwood;
        bestPostReduction = ev.bestMeldDeadwoodReduction;
      }
    }

    const canGoOut = bestPostDeadwood === 0;
    const reducesDeadwoodSignificantly =
      bestPostDeadwood <= currentEval.deadwood - 6;
    const createsStrongMeld =
      bestPostReduction > currentEval.bestMeldDeadwoodReduction + 4 &&
      bestPostScore > currentEval.compositeScore + 3;

    if (canGoOut || reducesDeadwoodSignificantly || createsStrongMeld) {
      return discardAction;
    }

    return stockAction;
  }

  // Play phase: evaluate melds & lay-offs using optimal remaining-hand score
  const meldActions = legalActions.filter(isMeldAction);
  const layOffActions = legalActions.filter(isLayOffAction);
  const byId = new Map(view.myHand.map((c) => [c.id, c]));

  if (meldActions.length > 0 || layOffActions.length > 0) {
    let bestAction: RummyAction | null = null;
    let bestValue = -Infinity;

    for (const action of meldActions) {
      const idSet = new Set(action.cardIds);
      const remaining = view.myHand.filter((c) => !idSet.has(c.id));
      if (remaining.length === 0) return action;

      let removedPts = 0;
      for (const id of action.cardIds) {
        const c = byId.get(id);
        if (c) removedPts += cardDeadwood(c);
      }

      const remEval = evaluateHand(remaining, view.melds);
      const value = removedPts * 2.5 + remEval.compositeScore;
      if (value > bestValue) {
        bestValue = value;
        bestAction = action;
      }
    }

    for (const action of layOffActions) {
      const card = byId.get(action.cardId);
      if (!card) continue;
      const remaining = view.myHand.filter((c) => c.id !== action.cardId);
      if (remaining.length === 0) return action;

      const updatedMelds = view.melds.map((m) =>
        m.id === action.meldId
          ? {
              ...m,
              cards: [...m.cards, card].sort((a, b) =>
                m.type === "run"
                  ? RANK_ORDER_ACE_LOW[a.rank] - RANK_ORDER_ACE_LOW[b.rank]
                  : a.suit.localeCompare(b.suit)
              ),
            }
          : m
      );

      const remEval = evaluateHand(remaining, updatedMelds);
      const value = cardDeadwood(card) * 2.5 + remEval.compositeScore;
      if (value > bestValue) {
        bestValue = value;
        bestAction = action;
      }
    }

    if (bestAction) return bestAction;
  }

  // Discard phase: maximize remaining hand evaluation while avoiding feeding opponents
  const discardActions = legalActions.filter(isDiscardAction);
  if (discardActions.length === 0) return legalActions[0];

  let bestDiscard = discardActions[0];
  let bestScore = -Infinity;

  for (const action of discardActions) {
    const card = byId.get(action.cardId);
    if (!card) continue;
    const remaining = view.myHand.filter((c) => c.id !== card.id);
    if (remaining.length === 0) return action;

    const remEval = evaluateHand(remaining, view.melds);
    const feedPenalty = computeFeedPenalty(
      card,
      view.recentDiscardPickups,
      playerId
    );
    const layOffPenalty = view.melds.some((m) => canLayOff(card, m)) ? 14 : 0;

    // Slight tie-breaker toward dumping higher deadwood first
    const score =
      remEval.compositeScore -
      feedPenalty * 1.4 -
      layOffPenalty +
      cardDeadwood(card) * 0.05;

    if (score > bestScore) {
      bestScore = score;
      bestDiscard = action;
    }
  }

  return bestDiscard;
}

export const ai: GameAI<RummyView, RummyAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length === 0) {
      throw new Error("No legal actions available for Rummy AI.");
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    if (difficulty === "easy") {
      return chooseEasy(view, playerId, legalActions);
    }
    if (difficulty === "medium") {
      return chooseMedium(view, legalActions);
    }
    return chooseHard(view, playerId, legalActions);
  },
};
