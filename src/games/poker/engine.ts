import {
  RANK_ORDER_ACE_HIGH,
  createDeck,
  rankDisplay,
  rankPlural,
  type Card,
  type Rank,
  type Suit,
} from "@/lib/game-engine/cards";
import {
  createRng,
  nextSeed,
  randomSeed,
  shuffleArray,
} from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  HandCategory,
  HandEvaluation,
  PokerAction,
  PokerConfig,
  PokerPlayerState,
  PokerPlayerView,
  PokerState,
  PokerView,
  PotAward,
  ResolvedPokerConfig,
  SidePot,
} from "./types";

const BASE = 15;
const WHEEL_MASK = (1 << 14) | (1 << 5) | (1 << 4) | (1 << 3) | (1 << 2);

const SUIT_INDEX: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

const VALUE_TO_RANK: Record<number, Rank> = {
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
  14: "A",
};

const CATEGORY_NAMES: Record<HandCategory, string> = {
  0: "High Card",
  1: "One Pair",
  2: "Two Pair",
  3: "Three of a Kind",
  4: "Straight",
  5: "Flush",
  6: "Full House",
  7: "Four of a Kind",
  8: "Straight Flush",
  9: "Royal Flush",
};

function packScore(
  cat: HandCategory,
  a = 0,
  b = 0,
  c = 0,
  d = 0,
  e = 0
): number {
  return ((((cat * BASE + a) * BASE + b) * BASE + c) * BASE + d) * BASE + e;
}

function findStraightHigh(mask: number): number {
  for (let high = 14; high >= 6; high--) {
    const windowMask = 0b11111 << (high - 4);
    if ((mask & windowMask) === windowMask) {
      return high;
    }
  }
  if ((mask & WHEEL_MASK) === WHEEL_MASK) {
    return 5;
  }
  return 0;
}

function topBits(mask: number, count: number): number[] {
  const out: number[] = [];
  for (let r = 14; r >= 2 && out.length < count; r--) {
    if ((mask & (1 << r)) !== 0) {
      out.push(r);
    }
  }
  return out;
}

/**
 * Fast allocation-light numeric hand scorer for 5–7 cards (used by AI rollouts).
 * Returns a strictly comparable packed integer (higher = stronger, equal = tie).
 */
export function evaluateHandScore(cards: readonly Card[]): number {
  const rankCounts = new Int8Array(15);
  const suitCounts = new Int8Array(4);
  const suitMasks = new Int32Array(4);
  let rankMask = 0;

  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const r = RANK_ORDER_ACE_HIGH[c.rank];
    const s = SUIT_INDEX[c.suit];
    rankCounts[r]++;
    suitCounts[s]++;
    const bit = 1 << r;
    suitMasks[s] |= bit;
    rankMask |= bit;
  }

  let flushSuit = -1;
  for (let s = 0; s < 4; s++) {
    if (suitCounts[s] >= 5) {
      flushSuit = s;
      break;
    }
  }

  if (flushSuit !== -1) {
    const sfHigh = findStraightHigh(suitMasks[flushSuit]);
    if (sfHigh === 14) return packScore(9, 14);
    if (sfHigh > 0) return packScore(8, sfHigh);
  }

  let quad = 0;
  let trip1 = 0;
  let trip2 = 0;
  let pair1 = 0;
  let pair2 = 0;

  for (let r = 14; r >= 2; r--) {
    const cnt = rankCounts[r];
    if (cnt === 4 && quad === 0) {
      quad = r;
    } else if (cnt === 3) {
      if (trip1 === 0) trip1 = r;
      else if (trip2 === 0) trip2 = r;
    } else if (cnt === 2) {
      if (pair1 === 0) pair1 = r;
      else if (pair2 === 0) pair2 = r;
    }
  }

  if (quad > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== quad && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return packScore(7, quad, kicker);
  }

  if (trip1 > 0 && (trip2 > 0 || pair1 > 0)) {
    const fhPair = Math.max(trip2, pair1);
    return packScore(6, trip1, fhPair);
  }

  if (flushSuit !== -1) {
    const fm = suitMasks[flushSuit];
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      e = 0,
      n = 0;
    for (let r = 14; r >= 2; r--) {
      if ((fm & (1 << r)) !== 0) {
        if (n === 0) a = r;
        else if (n === 1) b = r;
        else if (n === 2) c = r;
        else if (n === 3) d = r;
        else {
          e = r;
          break;
        }
        n++;
      }
    }
    return packScore(5, a, b, c, d, e);
  }

  const stHigh = findStraightHigh(rankMask);
  if (stHigh > 0) {
    return packScore(4, stHigh);
  }

  if (trip1 > 0) {
    let k1 = 0,
      k2 = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== trip1 && rankCounts[r] > 0) {
        if (k1 === 0) k1 = r;
        else {
          k2 = r;
          break;
        }
      }
    }
    return packScore(3, trip1, k1, k2);
  }

  if (pair1 > 0 && pair2 > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== pair1 && r !== pair2 && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return packScore(2, pair1, pair2, kicker);
  }

  if (pair1 > 0) {
    let k1 = 0,
      k2 = 0,
      k3 = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== pair1 && rankCounts[r] > 0) {
        if (k1 === 0) k1 = r;
        else if (k2 === 0) k2 = r;
        else {
          k3 = r;
          break;
        }
      }
    }
    return packScore(1, pair1, k1, k2, k3);
  }

  let a = 0,
    b = 0,
    c = 0,
    d = 0,
    e = 0,
    n = 0;
  for (let r = 14; r >= 2; r--) {
    if ((rankMask & (1 << r)) !== 0) {
      if (n === 0) a = r;
      else if (n === 1) b = r;
      else if (n === 2) c = r;
      else if (n === 3) d = r;
      else {
        e = r;
        break;
      }
      n++;
    }
  }
  return packScore(0, a, b, c, d, e);
}

function pickStraightCards(pool: readonly Card[], high: number): Card[] {
  const needed =
    high === 5
      ? [5, 4, 3, 2, 14]
      : [high, high - 1, high - 2, high - 3, high - 4];
  const out: Card[] = [];
  for (const val of needed) {
    const found = pool.find((c) => RANK_ORDER_ACE_HIGH[c.rank] === val);
    if (found) out.push(found);
  }
  return out;
}

function rankName(val: number): string {
  return rankDisplay(VALUE_TO_RANK[val] ?? "A");
}

function rankPluralName(val: number): string {
  return rankPlural(VALUE_TO_RANK[val] ?? "A");
}

function makeEval(
  category: HandCategory,
  tiebreakers: number[],
  bestCards: Card[],
  label: string
): HandEvaluation {
  const [a = 0, b = 0, c = 0, d = 0, e = 0] = tiebreakers;
  return {
    category,
    categoryName: CATEGORY_NAMES[category],
    label,
    score: packScore(category, a, b, c, d, e),
    tiebreakers,
    bestCards,
    bestCardIds: bestCards.map((card) => card.id),
  };
}

/**
 * Exact 5–7 card Texas Hold'em hand evaluator.
 * Also handles fewer than 5 cards gracefully if ever called early.
 */
export function evaluateBestHand(cards: Card[]): HandEvaluation {
  const sorted = [...cards].sort(
    (a, b) => RANK_ORDER_ACE_HIGH[b.rank] - RANK_ORDER_ACE_HIGH[a.rank]
  );

  if (sorted.length < 5) {
    const counts = new Map<number, Card[]>();
    for (const c of sorted) {
      const v = RANK_ORDER_ACE_HIGH[c.rank];
      const list = counts.get(v) ?? [];
      list.push(c);
      counts.set(v, list);
    }
    const groups = [...counts.entries()].sort(
      (a, b) => b[1].length - a[1].length || b[0] - a[0]
    );
    const ordered = groups.flatMap((g) => g[1]);
    if (groups.length > 0 && groups[0][1].length === 4) {
      return makeEval(
        7,
        [groups[0][0]],
        ordered,
        `Four of a Kind, ${rankPluralName(groups[0][0])}`
      );
    }
    if (groups.length > 0 && groups[0][1].length === 3) {
      return makeEval(
        3,
        [groups[0][0], ...(groups[1] ? [groups[1][0]] : [])],
        ordered,
        `Three of a Kind, ${rankPluralName(groups[0][0])}`
      );
    }
    if (
      groups.length >= 2 &&
      groups[0][1].length === 2 &&
      groups[1][1].length === 2
    ) {
      return makeEval(
        2,
        [groups[0][0], groups[1][0]],
        ordered,
        `Two Pair, ${rankPluralName(groups[0][0])} & ${rankPluralName(groups[1][0])}`
      );
    }
    if (groups.length > 0 && groups[0][1].length === 2) {
      return makeEval(
        1,
        groups.map((g) => g[0]),
        ordered,
        `Pair of ${rankPluralName(groups[0][0])}`
      );
    }
    const hi = groups[0]?.[0] ?? 2;
    return makeEval(
      0,
      groups.map((g) => g[0]),
      ordered,
      `High Card, ${rankName(hi)}`
    );
  }

  const bySuit: Card[][] = [[], [], [], []];
  const byRank = new Map<number, Card[]>();
  let rankMask = 0;
  const suitMasks = [0, 0, 0, 0];

  for (const c of sorted) {
    const r = RANK_ORDER_ACE_HIGH[c.rank];
    const s = SUIT_INDEX[c.suit];
    bySuit[s].push(c);
    const list = byRank.get(r) ?? [];
    list.push(c);
    byRank.set(r, list);
    const bit = 1 << r;
    rankMask |= bit;
    suitMasks[s] |= bit;
  }

  let flushSuit = -1;
  for (let s = 0; s < 4; s++) {
    if (bySuit[s].length >= 5) {
      flushSuit = s;
      break;
    }
  }

  // Royal Flush / Straight Flush
  if (flushSuit !== -1) {
    const sfHigh = findStraightHigh(suitMasks[flushSuit]);
    if (sfHigh === 14) {
      const best = pickStraightCards(bySuit[flushSuit], 14);
      return makeEval(9, [14], best, "Royal Flush");
    }
    if (sfHigh > 0) {
      const best = pickStraightCards(bySuit[flushSuit], sfHigh);
      const label =
        sfHigh === 5
          ? "Straight Flush, 5-High (Steel Wheel)"
          : `Straight Flush, ${rankName(sfHigh)}-High`;
      return makeEval(8, [sfHigh], best, label);
    }
  }

  const quads: number[] = [];
  const trips: number[] = [];
  const pairs: number[] = [];
  for (let r = 14; r >= 2; r--) {
    const len = byRank.get(r)?.length ?? 0;
    if (len === 4) quads.push(r);
    else if (len === 3) trips.push(r);
    else if (len === 2) pairs.push(r);
  }

  // Four of a Kind
  if (quads.length > 0) {
    const q = quads[0];
    const kicker = sorted.find((c) => RANK_ORDER_ACE_HIGH[c.rank] !== q)!;
    const kv = RANK_ORDER_ACE_HIGH[kicker.rank];
    return makeEval(
      7,
      [q, kv],
      [...(byRank.get(q) ?? []), kicker],
      `Four of a Kind, ${rankPluralName(q)}`
    );
  }

  // Full House
  if (trips.length > 0 && (trips.length >= 2 || pairs.length > 0)) {
    const t = trips[0];
    const p =
      trips.length >= 2 && (pairs.length === 0 || trips[1] > pairs[0])
        ? trips[1]
        : pairs[0];
    const best = [
      ...(byRank.get(t) ?? []).slice(0, 3),
      ...(byRank.get(p) ?? []).slice(0, 2),
    ];
    return makeEval(
      6,
      [t, p],
      best,
      `Full House, ${rankPluralName(t)} full of ${rankPluralName(p)}`
    );
  }

  // Flush
  if (flushSuit !== -1) {
    const best = bySuit[flushSuit].slice(0, 5);
    const tb = topBits(suitMasks[flushSuit], 5);
    return makeEval(5, tb, best, `Flush, ${rankName(tb[0])}-High`);
  }

  // Straight
  const stHigh = findStraightHigh(rankMask);
  if (stHigh > 0) {
    const best = pickStraightCards(sorted, stHigh);
    return makeEval(4, [stHigh], best, `Straight, ${rankName(stHigh)}-High`);
  }

  // Three of a Kind
  if (trips.length > 0) {
    const t = trips[0];
    const kickers = sorted
      .filter((c) => RANK_ORDER_ACE_HIGH[c.rank] !== t)
      .slice(0, 2);
    const tb = [t, ...kickers.map((c) => RANK_ORDER_ACE_HIGH[c.rank])];
    return makeEval(
      3,
      tb,
      [...(byRank.get(t) ?? []), ...kickers],
      `Three of a Kind, ${rankPluralName(t)}`
    );
  }

  // Two Pair
  if (pairs.length >= 2) {
    const hi = pairs[0];
    const lo = pairs[1];
    const kicker = sorted.find((c) => {
      const v = RANK_ORDER_ACE_HIGH[c.rank];
      return v !== hi && v !== lo;
    })!;
    const kv = RANK_ORDER_ACE_HIGH[kicker.rank];
    return makeEval(
      2,
      [hi, lo, kv],
      [...(byRank.get(hi) ?? []), ...(byRank.get(lo) ?? []), kicker],
      `Two Pair, ${rankPluralName(hi)} & ${rankPluralName(lo)}`
    );
  }

  // One Pair
  if (pairs.length === 1) {
    const p = pairs[0];
    const kickers = sorted
      .filter((c) => RANK_ORDER_ACE_HIGH[c.rank] !== p)
      .slice(0, 3);
    const tb = [p, ...kickers.map((c) => RANK_ORDER_ACE_HIGH[c.rank])];
    return makeEval(
      1,
      tb,
      [...(byRank.get(p) ?? []), ...kickers],
      `Pair of ${rankPluralName(p)}`
    );
  }

  // High Card
  const best = sorted.slice(0, 5);
  const tb = best.map((c) => RANK_ORDER_ACE_HIGH[c.rank]);
  return makeEval(0, tb, best, `High Card, ${rankName(tb[0])}`);
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function resolveConfig(config?: Partial<PokerConfig>): ResolvedPokerConfig {
  const startingChips = Math.max(
    50,
    Math.floor(Number(config?.startingChips) || 1000)
  );
  const bigBlind = Math.max(2, Math.floor(Number(config?.bigBlind) || 20));
  const rawSmall =
    config?.smallBlind !== undefined
      ? Math.floor(Number(config.smallBlind))
      : Math.floor(bigBlind / 2);
  const smallBlind = Math.max(1, Math.min(bigBlind, rawSmall || 1));
  return { startingChips, bigBlind, smallBlind };
}

function cloneState(state: PokerState): PokerState {
  const players: Record<string, PokerPlayerState> = {};
  for (const id of state.seatOrder) {
    const p = state.players[id];
    players[id] = {
      ...p,
      holeCards: [...p.holeCards],
    };
  }
  return {
    ...state,
    config: { ...state.config },
    seats: state.seats.map((s) => ({ ...s })),
    seatOrder: [...state.seatOrder],
    players,
    deck: [...state.deck],
    communityCards: [...state.communityCards],
    actionLog: [...state.actionLog],
    potAwards: state.potAwards.map((a) => ({
      ...a,
      winnerIds: [...a.winnerIds],
      bestCardIds: [...a.bestCardIds],
    })),
    winningCardIds: [...state.winningCardIds],
  };
}

function appendLog(state: PokerState, line: string): void {
  state.lastActionText = line;
  state.actionLog.push(line);
  if (state.actionLog.length > 20) {
    state.actionLog.splice(0, state.actionLog.length - 20);
  }
}

function getNonBustedIndices(state: PokerState): number[] {
  const out: number[] = [];
  for (let i = 0; i < state.seatOrder.length; i++) {
    if (!state.players[state.seatOrder[i]].busted) {
      out.push(i);
    }
  }
  return out;
}

function nextIndexMatching(
  state: PokerState,
  fromIndex: number,
  predicate: (p: PokerPlayerState) => boolean
): number {
  const n = state.seatOrder.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromIndex + step) % n;
    const p = state.players[state.seatOrder[idx]];
    if (predicate(p)) return idx;
  }
  return -1;
}

function getContenders(state: PokerState): PokerPlayerState[] {
  return state.seatOrder
    .map((id) => state.players[id])
    .filter((p) => !p.busted && !p.folded);
}

function getActionable(state: PokerState): PokerPlayerState[] {
  return state.seatOrder
    .map((id) => state.players[id])
    .filter((p) => !p.busted && !p.folded && !p.allIn && p.chips > 0);
}

function postChips(
  state: PokerState,
  player: PokerPlayerState,
  amount: number
): number {
  const actual = Math.max(0, Math.min(amount, player.chips));
  player.chips -= actual;
  player.currentBet += actual;
  player.totalContribution += actual;
  state.pot += actual;
  if (player.chips === 0) {
    player.allIn = true;
  }
  return actual;
}

function sameEligible(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function calculateSidePots(
  players: readonly PokerPlayerState[]
): SidePot[] {
  const contributors = players.filter((p) => p.totalContribution > 0);
  if (contributors.length === 0) return [];

  const levels = Array.from(
    new Set(contributors.map((p) => p.totalContribution))
  ).sort((a, b) => a - b);

  const raw: { amount: number; eligible: string[] }[] = [];
  let prev = 0;

  for (const level of levels) {
    const slice = level - prev;
    if (slice <= 0) continue;
    const inLevel = contributors.filter((p) => p.totalContribution >= level);
    const amount = slice * inLevel.length;
    const eligible = inLevel
      .filter((p) => !p.folded)
      .map((p) => p.id)
      .sort();

    if (eligible.length === 0) {
      if (raw.length > 0) {
        raw[raw.length - 1].amount += amount;
      }
    } else if (
      raw.length > 0 &&
      sameEligible(raw[raw.length - 1].eligible, eligible)
    ) {
      raw[raw.length - 1].amount += amount;
    } else {
      raw.push({ amount, eligible });
    }
    prev = level;
  }

  return raw.map((pot, idx) => ({
    amount: pot.amount,
    eligiblePlayerIds: pot.eligible,
    label: idx === 0 ? "Main Pot" : `Side Pot ${idx}`,
  }));
}

function canPlayerRaise(state: PokerState, player: PokerPlayerState): boolean {
  // Players who already acted against the last full raise cannot re-raise an incomplete all-in
  if (
    player.actedThisStreet &&
    player.actedAgainstFullRaiseTo >= state.lastFullRaiseTo &&
    state.currentBet > 0
  ) {
    return false;
  }
  return true;
}

function getRaiseBounds(
  state: PokerState,
  player: PokerPlayerState
): {
  toCall: number;
  maxTotal: number;
  minTotal: number;
  canBetOrRaise: boolean;
} {
  const toCall = Math.max(0, state.currentBet - player.currentBet);
  const maxTotal = player.currentBet + player.chips;

  if (player.chips <= 0 || !canPlayerRaise(state, player)) {
    return { toCall, maxTotal, minTotal: 0, canBetOrRaise: false };
  }

  if (state.currentBet === 0) {
    // Opening bet
    if (player.chips <= 0) {
      return { toCall: 0, maxTotal, minTotal: 0, canBetOrRaise: false };
    }
    const minTotal = Math.min(state.config.bigBlind, maxTotal);
    return {
      toCall: 0,
      maxTotal,
      minTotal,
      canBetOrRaise: maxTotal > state.config.bigBlind || maxTotal === minTotal,
    };
  }

  // Raising an existing bet
  const minRaiseTo = state.currentBet + state.minRaiseIncrement;
  if (maxTotal < minRaiseTo) {
    // Can still go all-in for less if maxTotal > currentBet, handled via all_in
    return { toCall, maxTotal, minTotal: 0, canBetOrRaise: false };
  }
  return {
    toCall,
    maxTotal,
    minTotal: minRaiseTo,
    canBetOrRaise: true,
  };
}

function shouldSkipBetting(state: PokerState): boolean {
  const contenders = getContenders(state);
  if (contenders.length <= 1) return true;
  const actionable = getActionable(state);
  if (actionable.length === 0) return true;
  if (actionable.length === 1 && actionable[0].currentBet >= state.currentBet) {
    return true;
  }
  return false;
}

function isStreetComplete(state: PokerState): boolean {
  if (shouldSkipBetting(state)) return true;
  const actionable = getActionable(state);
  return actionable.every(
    (p) => p.actedThisStreet && p.currentBet === state.currentBet
  );
}

function buildScores(state: PokerState): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const id of state.seatOrder) {
    scores[id] = state.players[id].chips;
  }
  return scores;
}

function checkGameFinished(state: PokerState, events: GameEvent[]): boolean {
  const withChips = state.seatOrder
    .map((id) => state.players[id])
    .filter((p) => p.chips > 0);

  if (withChips.length <= 1) {
    const winner = withChips[0];
    state.phase = "finished";
    state.activePlayerId = null;
    for (const id of state.seatOrder) {
      const p = state.players[id];
      if (p.chips <= 0) p.busted = true;
    }
    const scores = buildScores(state);
    if (winner) {
      state.result = {
        winners: [winner.id],
        isDraw: false,
        scores,
        summary: `${winner.name} wins the table with $${winner.chips.toLocaleString()}!`,
      };
      appendLog(state, state.result.summary);
      events.push(
        makeEvent("game_over", {
          actorId: winner.id,
          message: state.result.summary,
        })
      );
    } else {
      state.result = {
        winners: [],
        isDraw: true,
        scores,
        summary: "The table ended in a draw.",
      };
      events.push(
        makeEvent("game_over", {
          message: state.result.summary,
        })
      );
    }
    return true;
  }
  return false;
}

function resolveHand(state: PokerState, events: GameEvent[]): void {
  const contenders = getContenders(state);
  const pots = calculateSidePots(
    state.seatOrder.map((id) => state.players[id])
  );

  // If 2+ contenders, ensure all 5 community cards are dealt (all-in runout)
  const reachedShowdown = contenders.length >= 2;
  state.reachedShowdown = reachedShowdown;

  if (reachedShowdown) {
    while (state.communityCards.length < 5 && state.deck.length > 0) {
      // Burn 1 if possible before dealing next street card
      if (state.deck.length > 5 - state.communityCards.length) {
        state.deck.shift();
      }
      const needed = state.communityCards.length === 0 ? 3 : 1;
      for (let i = 0; i < needed && state.communityCards.length < 5; i++) {
        const card = state.deck.shift();
        if (card) state.communityCards.push(card);
      }
    }
    if (state.communityCards.length === 5) {
      events.push(
        makeEvent("card_flip", {
          message: "Showdown — revealing remaining hands.",
        })
      );
    }

    for (const p of contenders) {
      p.handEval = evaluateBestHand([...p.holeCards, ...state.communityCards]);
    }
  }

  const awards: PotAward[] = [];
  const winCardSet = new Set<string>();
  const summaryParts: string[] = [];

  for (const pot of pots) {
    const eligiblePlayers = pot.eligiblePlayerIds
      .map((id) => state.players[id])
      .filter((p) => Boolean(p) && !p.folded);

    if (eligiblePlayers.length === 0) continue;

    let winners: PokerPlayerState[];
    let handLabel: string | null = null;
    let bestCardIds: string[] = [];

    if (eligiblePlayers.length === 1 || !reachedShowdown) {
      winners = [eligiblePlayers[0]];
    } else {
      let bestScore = -1;
      winners = [];
      for (const p of eligiblePlayers) {
        const sc = p.handEval?.score ?? 0;
        if (sc > bestScore) {
          bestScore = sc;
          winners = [p];
        } else if (sc === bestScore) {
          winners.push(p);
        }
      }
      handLabel = winners[0]?.handEval?.label ?? null;
      const potBestIds = new Set<string>();
      for (const w of winners) {
        for (const cid of w.handEval?.bestCardIds ?? []) {
          potBestIds.add(cid);
          winCardSet.add(cid);
        }
      }
      bestCardIds = Array.from(potBestIds);
    }

    // Order winners clockwise from left of dealer for odd-chip distribution
    const n = state.seatOrder.length;
    winners.sort((a, b) => {
      const ia = state.seatOrder.indexOf(a.id);
      const ib = state.seatOrder.indexOf(b.id);
      const da = (ia - state.dealerIndex - 1 + n * 2) % n;
      const db = (ib - state.dealerIndex - 1 + n * 2) % n;
      return da - db;
    });

    const share = Math.floor(pot.amount / winners.length);
    const remainder = pot.amount % winners.length;
    for (let i = 0; i < winners.length; i++) {
      const payout = share + (i < remainder ? 1 : 0);
      winners[i].chips += payout;
      winners[i].winningsThisHand += payout;
    }

    // Only list contested pots (or main pot if uncontested) in UI banner cleanly;
    // uncalled excess returns still go back to player's stack!
    const isUncalledReturn =
      eligiblePlayers.length === 1 && reachedShowdown && pots.length > 1;
    const potLabel = isUncalledReturn ? "Uncalled Bet" : pot.label;

    awards.push({
      potLabel,
      amount: pot.amount,
      winnerIds: winners.map((w) => w.id),
      handLabel: isUncalledReturn ? null : handLabel,
      bestCardIds,
    });

    if (!isUncalledReturn) {
      const names = winners.map((w) => w.name).join(" & ");
      const verb = winners.length > 1 ? "split" : "wins";
      const withStr = handLabel ? ` (${handLabel})` : " (opponents folded)";
      summaryParts.push(
        `${names} ${verb} $${pot.amount.toLocaleString()}${withStr}`
      );
    }
  }

  for (const id of state.seatOrder) {
    const p = state.players[id];
    p.currentBet = 0;
    if (p.winningsThisHand > 0) {
      p.lastAction = "win";
      p.lastActionLabel = `+$${p.winningsThisHand.toLocaleString()}`;
    }
  }

  state.currentBet = 0;
  state.potAwards = awards;
  state.winningCardIds = Array.from(winCardSet);
  state.phase = "showdown";
  state.activePlayerId = null;

  const summary =
    summaryParts.join(" • ") || "Hand complete.";
  appendLog(state, summary);

  events.push(
    makeEvent("pot_award", {
      actorId: awards[0]?.winnerIds[0] ?? null,
      message: summary,
      payload: { pot: state.pot, awards },
    })
  );
  events.push(makeEvent("round_end", { message: summary }));

  checkGameFinished(state, events);
}

function advanceStreet(state: PokerState, events: GameEvent[]): void {
  // If everyone else folded, award immediately without dealing further cards
  if (getContenders(state).length <= 1) {
    resolveHand(state, events);
    return;
  }

  if (state.phase === "river") {
    resolveHand(state, events);
    return;
  }

  // Reset per-street betting
  for (const id of state.seatOrder) {
    const p = state.players[id];
    p.currentBet = 0;
    p.actedThisStreet = false;
    p.actedAgainstFullRaiseTo = 0;
    if (!p.folded && !p.allIn && !p.busted) {
      p.lastAction = null;
      p.lastActionLabel = null;
    }
  }
  state.currentBet = 0;
  state.minRaiseIncrement = state.config.bigBlind;
  state.lastFullRaiseTo = 0;

  if (state.phase === "preflop") {
    // Burn 1, deal 3
    if (state.deck.length > 3) state.deck.shift();
    for (let i = 0; i < 3; i++) {
      const card = state.deck.shift();
      if (card) state.communityCards.push(card);
    }
    state.phase = "flop";
    events.push(makeEvent("card_deal", { message: "The Flop is dealt." }));
  } else if (state.phase === "flop") {
    if (state.deck.length > 1) state.deck.shift();
    const card = state.deck.shift();
    if (card) state.communityCards.push(card);
    state.phase = "turn";
    events.push(makeEvent("card_deal", { message: "The Turn is dealt." }));
  } else if (state.phase === "turn") {
    if (state.deck.length > 1) state.deck.shift();
    const card = state.deck.shift();
    if (card) state.communityCards.push(card);
    state.phase = "river";
    events.push(makeEvent("card_deal", { message: "The River is dealt." }));
  }

  // If no further betting is possible, run out straight to showdown
  if (shouldSkipBetting(state)) {
    resolveHand(state, events);
    return;
  }

  // Postflop: first actionable player strictly left of dealer
  const firstIdx = nextIndexMatching(
    state,
    state.dealerIndex,
    (p) => !p.busted && !p.folded && !p.allIn && p.chips > 0
  );
  if (firstIdx === -1) {
    resolveHand(state, events);
    return;
  }
  state.activePlayerId = state.seatOrder[firstIdx];
}

function startNewHand(state: PokerState, events: GameEvent[]): void {
  // Mark zero-chip players as busted
  for (const id of state.seatOrder) {
    const p = state.players[id];
    p.busted = p.chips <= 0;
    p.holeCards = [];
    p.currentBet = 0;
    p.totalContribution = 0;
    p.folded = p.busted;
    p.allIn = false;
    p.actedThisStreet = false;
    p.actedAgainstFullRaiseTo = 0;
    p.lastAction = null;
    p.lastActionLabel = null;
    p.handEval = null;
    p.winningsThisHand = 0;
  }

  if (checkGameFinished(state, events)) {
    return;
  }

  const aliveIndices = getNonBustedIndices(state);
  state.handNumber += 1;
  state.phase = "preflop";
  state.communityCards = [];
  state.pot = 0;
  state.potAwards = [];
  state.winningCardIds = [];
  state.reachedShowdown = false;
  state.currentBet = 0;
  state.minRaiseIncrement = state.config.bigBlind;
  state.lastFullRaiseTo = 0;

  // Rotate dealer button
  if (state.handNumber === 1) {
    state.dealerIndex = aliveIndices[0];
  } else {
    state.dealerIndex = nextIndexMatching(
      state,
      state.dealerIndex,
      (p) => !p.busted
    );
  }

  // Blinds assignment (heads-up vs 3+ players)
  if (aliveIndices.length === 2) {
    state.smallBlindIndex = state.dealerIndex;
    state.bigBlindIndex = nextIndexMatching(
      state,
      state.dealerIndex,
      (p) => !p.busted
    );
  } else {
    state.smallBlindIndex = nextIndexMatching(
      state,
      state.dealerIndex,
      (p) => !p.busted
    );
    state.bigBlindIndex = nextIndexMatching(
      state,
      state.smallBlindIndex,
      (p) => !p.busted
    );
  }

  // Deterministic shuffle for this hand
  const rng = createRng(nextSeed(state.seed, `hand-${state.handNumber}`));
  state.deck = shuffleArray(createDeck(), rng);

  // Deal 2 hole cards, 1 at a time starting left of dealer
  const dealOrder: string[] = [];
  let cursor = state.dealerIndex;
  for (let i = 0; i < aliveIndices.length; i++) {
    cursor = nextIndexMatching(state, cursor, (p) => !p.busted);
    dealOrder.push(state.seatOrder[cursor]);
  }
  for (let round = 0; round < 2; round++) {
    for (const pid of dealOrder) {
      const card = state.deck.shift();
      if (card) state.players[pid].holeCards.push(card);
    }
  }

  // Post blinds
  const sbPlayer = state.players[state.seatOrder[state.smallBlindIndex]];
  const bbPlayer = state.players[state.seatOrder[state.bigBlindIndex]];
  const sbPosted = postChips(state, sbPlayer, state.config.smallBlind);
  sbPlayer.lastAction = sbPlayer.allIn ? "all_in" : "sb";
  sbPlayer.lastActionLabel = sbPlayer.allIn ? "All-In" : `SB $${sbPosted}`;

  const bbPosted = postChips(state, bbPlayer, state.config.bigBlind);
  bbPlayer.lastAction = bbPlayer.allIn ? "all_in" : "bb";
  bbPlayer.lastActionLabel = bbPlayer.allIn ? "All-In" : `BB $${bbPosted}`;

  state.currentBet = Math.max(sbPlayer.currentBet, bbPlayer.currentBet);
  state.minRaiseIncrement = state.config.bigBlind;
  state.lastFullRaiseTo = state.currentBet;

  appendLog(
    state,
    `Hand #${state.handNumber} — ${sbPlayer.name} posts $${sbPosted}, ${bbPlayer.name} posts $${bbPosted}.`
  );

  events.push(
    makeEvent("shuffle", {
      message: `Shuffling deck for Hand #${state.handNumber}.`,
    })
  );
  events.push(
    makeEvent("card_deal", {
      message: `Hand #${state.handNumber} dealt.`,
    })
  );

  // If blind posting put everyone all-in (or only 1 actionable who already covers the bet)
  if (shouldSkipBetting(state)) {
    resolveHand(state, events);
    return;
  }

  // Preflop first to act:
  // Heads-up: dealer/SB acts first. 3+: first player left of BB.
  const firstIdx =
    aliveIndices.length === 2
      ? nextIndexMatching(
          state,
          (state.dealerIndex - 1 + state.seatOrder.length) %
            state.seatOrder.length,
          (p) => !p.busted && !p.folded && !p.allIn && p.chips > 0
        )
      : nextIndexMatching(
          state,
          state.bigBlindIndex,
          (p) => !p.busted && !p.folded && !p.allIn && p.chips > 0
        );

  if (firstIdx === -1) {
    resolveHand(state, events);
    return;
  }
  state.activePlayerId = state.seatOrder[firstIdx];
}

function getActiveIds(state: PokerState): string[] {
  if (state.phase === "finished") return [];
  if (state.phase === "showdown") {
    const alive = state.seatOrder.filter(
      (id) => state.players[id].chips > 0
    );
    // Order lastActorId first so local pass-and-play doesn't flash a handoff shield during showdown
    if (state.lastActorId && alive.includes(state.lastActorId)) {
      return [
        state.lastActorId,
        ...alive.filter((id) => id !== state.lastActorId),
      ];
    }
    return alive;
  }
  return state.activePlayerId ? [state.activePlayerId] : [];
}

function buildStatusText(state: PokerState): string {
  if (state.phase === "finished" && state.result) {
    return state.result.summary;
  }
  if (state.phase === "showdown") {
    return state.lastActionText || "Showdown — ready for next hand";
  }
  const active = state.activePlayerId
    ? state.players[state.activePlayerId]
    : null;
  const streetLabel =
    state.phase === "preflop"
      ? "Pre-Flop"
      : state.phase === "flop"
        ? "Flop"
        : state.phase === "turn"
          ? "Turn"
          : "River";
  if (!active) return `${streetLabel} • Hand #${state.handNumber}`;
  const turnOwner = active.name === "You" ? "Your turn" : `${active.name}'s turn`;
  return `${turnOwner} • ${streetLabel} • Pot $${state.pot.toLocaleString()}`;
}

function buildPreflopOrRaisePresets(
  state: PokerState,
  player: PokerPlayerState
): number[] {
  const { minTotal, maxTotal, toCall, canBetOrRaise } = getRaiseBounds(
    state,
    player
  );
  if (!canBetOrRaise) return [];

  // Pot after calling is the standard basis for pot-sized bets/raises
  const potAfterCall = state.pot + toCall;
  const candidates = [
    minTotal,
    state.currentBet + Math.round(potAfterCall * 0.5),
    state.currentBet + potAfterCall,
    state.currentBet + potAfterCall * 2,
  ];

  const unique = new Set<number>();
  for (const raw of candidates) {
    const clamped = Math.max(minTotal, Math.min(maxTotal, Math.round(raw)));
    // Keep strictly below maxTotal when all_in is already emitted as its own action,
    // except if minTotal === maxTotal (handled by all_in)
    if (clamped >= minTotal && clamped < maxTotal) {
      unique.add(clamped);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// GameEngine Implementation
// ---------------------------------------------------------------------------

export const engine: GameEngine<
  PokerState,
  PokerView,
  PokerAction,
  PokerConfig
> = {
  slug: "poker",

  createInitialState(
    players: SeatConfig[],
    config?: Partial<PokerConfig>,
    seed?: string
  ): { state: PokerState; events: GameEvent[] } {
    const resolved = resolveConfig(config);
    const orderedSeats = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const seatOrder = orderedSeats.map((s) => s.id);
    const playerMap: Record<string, PokerPlayerState> = {};

    for (const s of orderedSeats) {
      playerMap[s.id] = {
        id: s.id,
        name: s.name,
        seatIndex: s.seatIndex,
        chips: resolved.startingChips,
        holeCards: [],
        currentBet: 0,
        totalContribution: 0,
        folded: false,
        allIn: false,
        busted: false,
        actedThisStreet: false,
        actedAgainstFullRaiseTo: 0,
        lastAction: null,
        lastActionLabel: null,
        handEval: null,
        winningsThisHand: 0,
      };
    }

    const state: PokerState = {
      seed: seed ?? randomSeed(),
      config: resolved,
      seats: orderedSeats.map((s) => ({ ...s })),
      seatOrder,
      players: playerMap,
      handNumber: 0,
      turnNumber: 1,
      phase: "preflop",
      dealerIndex: 0,
      smallBlindIndex: 0,
      bigBlindIndex: 0,
      deck: [],
      communityCards: [],
      pot: 0,
      currentBet: 0,
      minRaiseIncrement: resolved.bigBlind,
      lastFullRaiseTo: 0,
      activePlayerId: null,
      lastActorId: null,
      lastActionText: "Welcome to Texas Hold'em.",
      actionLog: [],
      potAwards: [],
      winningCardIds: [],
      reachedShowdown: false,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Texas Hold'em started — $${resolved.smallBlind}/$${resolved.bigBlind} blinds, $${resolved.startingChips.toLocaleString()} stacks.`,
      }),
    ];

    startNewHand(state, events);
    return { state, events };
  },

  getActivePlayerIds(state: PokerState): string[] {
    return getActiveIds(state);
  },

  getLegalActions(state: PokerState, playerId: string): PokerAction[] {
    const activeIds = getActiveIds(state);
    if (!activeIds.includes(playerId)) return [];

    if (state.phase === "showdown") {
      return [{ type: "next_hand" }];
    }

    const player = state.players[playerId];
    if (!player || player.folded || player.allIn || player.busted || player.chips <= 0) {
      return [];
    }

    const actions: PokerAction[] = [];
    const toCall = Math.max(0, state.currentBet - player.currentBet);
    const maxTotal = player.currentBet + player.chips;

    if (toCall === 0) {
      actions.push({ type: "check" });
      const wagerType: "bet" | "raise" =
        state.currentBet === 0 ? "bet" : "raise";
      const presets = buildPreflopOrRaisePresets(state, player);
      for (const amt of presets) {
        actions.push({ type: wagerType, amount: amt });
      }
      if (player.chips > 0) {
        actions.push({ type: "all_in" });
      }
    } else {
      actions.push({ type: "fold" });
      const otherActionable = getActionable(state).some(
        (p) => p.id !== playerId
      );
      if (player.chips > toCall) {
        actions.push({ type: "call" });
        if (otherActionable) {
          const presets = buildPreflopOrRaisePresets(state, player);
          for (const amt of presets) {
            actions.push({ type: "raise", amount: amt });
          }
          // Always include all-in when player can raise (including short all-in raise)
          if (maxTotal > state.currentBet && canPlayerRaise(state, player)) {
            actions.push({ type: "all_in" });
          }
        }
      } else {
        // Player's remaining stack is <= toCall: calling puts them all-in
        actions.push({ type: "all_in" });
      }
    }

    return actions;
  },

  validateAction(
    state: PokerState,
    playerId: string,
    action: PokerAction
  ): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "The game is already finished." };
    }

    const activeIds = getActiveIds(state);
    if (!activeIds.includes(playerId)) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (state.phase === "showdown") {
      if (action.type === "next_hand") return { valid: true };
      return {
        valid: false,
        reason: "Wait for the next hand to be dealt.",
      };
    }

    const player = state.players[playerId];
    if (!player || player.folded || player.allIn || player.busted) {
      return { valid: false, reason: "Player cannot act." };
    }

    const toCall = Math.max(0, state.currentBet - player.currentBet);
    const { minTotal, maxTotal, canBetOrRaise } = getRaiseBounds(state, player);

    switch (action.type) {
      case "fold":
        // Allow fold whenever facing a bet (or even harmlessly if no bet, though UI hides it)
        return toCall > 0
          ? { valid: true }
          : { valid: false, reason: "You can check for free instead of folding." };

      case "check":
        return toCall === 0
          ? { valid: true }
          : { valid: false, reason: `You must call $${toCall}, raise, or fold.` };

      case "call":
        return toCall > 0 && player.chips > 0
          ? { valid: true }
          : { valid: false, reason: "There is no bet to call." };

      case "all_in":
        if (player.chips <= 0) {
          return { valid: false, reason: "You have no chips left." };
        }
        if (
          toCall > 0 &&
          player.chips > toCall &&
          !canPlayerRaise(state, player)
        ) {
          return {
            valid: false,
            reason: "Betting is not reopened; you may only call or fold.",
          };
        }
        return { valid: true };

      case "bet": {
        if (state.currentBet > 0) {
          return {
            valid: false,
            reason: "There is already a bet on this street; raise instead.",
          };
        }
        const amt = Number(action.amount);
        if (!Number.isInteger(amt)) {
          return { valid: false, reason: "Bet amount must be a whole number." };
        }
        if (amt < minTotal || amt > maxTotal) {
          return {
            valid: false,
            reason: `Bet must be between $${minTotal} and $${maxTotal}.`,
          };
        }
        return { valid: true };
      }

      case "raise": {
        if (state.currentBet === 0) {
          return {
            valid: false,
            reason: "No bet to raise; place a bet instead.",
          };
        }
        if (!canBetOrRaise) {
          return {
            valid: false,
            reason: "You cannot raise this bet; call, fold, or go all-in.",
          };
        }
        const amt = Number(action.amount);
        if (!Number.isInteger(amt)) {
          return {
            valid: false,
            reason: "Raise amount must be a whole number.",
          };
        }
        if (amt < minTotal || amt > maxTotal) {
          return {
            valid: false,
            reason: `Raise must be between $${minTotal} and $${maxTotal}.`,
          };
        }
        return { valid: true };
      }

      case "next_hand":
        return {
          valid: false,
          reason: "Next hand can only be dealt after showdown.",
        };

      default:
        return { valid: false, reason: "Unknown poker action." };
    }
  },

  applyAction(
    prevState: PokerState,
    playerId: string,
    action: PokerAction
  ): { state: PokerState; events: GameEvent[] } {
    const state = cloneState(prevState);
    const events: GameEvent[] = [];

    if (state.phase === "showdown" && action.type === "next_hand") {
      state.turnNumber += 1;
      state.lastActorId = playerId;
      startNewHand(state, events);
      return { state, events };
    }

    const player = state.players[playerId];
    const toCall = Math.max(0, state.currentBet - player.currentBet);
    state.turnNumber += 1;
    state.lastActorId = playerId;

    const handleWagerTo = (targetTotal: number, isExplicitAllIn: boolean) => {
      const clampedTarget = Math.min(targetTotal, player.currentBet + player.chips);
      const delta = Math.max(0, clampedTarget - player.currentBet);
      const prevCurrentBet = state.currentBet;
      postChips(state, player, delta);
      const nowBet = player.currentBet;
      const isAllIn = player.allIn || isExplicitAllIn;

      if (nowBet > prevCurrentBet) {
        const raiseSize = nowBet - prevCurrentBet;
        const isFullRaise =
          prevCurrentBet === 0 || raiseSize >= state.minRaiseIncrement;

        state.currentBet = nowBet;
        if (isFullRaise) {
          state.minRaiseIncrement = Math.max(state.config.bigBlind, raiseSize);
          state.lastFullRaiseTo = nowBet;
        }

        // Everyone else who can still act must respond to the higher bet
        for (const id of state.seatOrder) {
          if (id === player.id) continue;
          const other = state.players[id];
          if (!other.folded && !other.allIn && !other.busted) {
            if (isFullRaise) {
              other.actedThisStreet = false;
            }
          }
        }

        if (isAllIn) {
          player.lastAction = "all_in";
          player.lastActionLabel = `All-In $${nowBet}`;
          appendLog(state, `${player.name} goes all-in for $${nowBet.toLocaleString()}!`);
        } else if (prevCurrentBet === 0) {
          player.lastAction = "bet";
          player.lastActionLabel = `Bet $${nowBet}`;
          appendLog(state, `${player.name} bets $${nowBet.toLocaleString()}.`);
        } else {
          player.lastAction = "raise";
          player.lastActionLabel = `Raise $${nowBet}`;
          appendLog(state, `${player.name} raises to $${nowBet.toLocaleString()}.`);
        }
      } else {
        // Calling (possibly short all-in)
        if (isAllIn) {
          player.lastAction = "all_in";
          player.lastActionLabel = `All-In $${nowBet}`;
          appendLog(
            state,
            `${player.name} calls all-in for $${delta.toLocaleString()}.`
          );
        } else {
          player.lastAction = "call";
          player.lastActionLabel = `Call $${delta}`;
          appendLog(state, `${player.name} calls $${delta.toLocaleString()}.`);
        }
      }

      player.actedThisStreet = true;
      player.actedAgainstFullRaiseTo = state.lastFullRaiseTo;

      events.push(
        makeEvent("chip_bet", {
          actorId: player.id,
          message: state.lastActionText,
          payload: { amount: delta, totalBet: nowBet, allIn: isAllIn },
        })
      );
    };

    switch (action.type) {
      case "fold":
        player.folded = true;
        player.actedThisStreet = true;
        player.lastAction = "fold";
        player.lastActionLabel = "Fold";
        appendLog(state, `${player.name} folds.`);
        events.push(
          makeEvent("card_move", {
            actorId: player.id,
            message: `${player.name} folds.`,
          })
        );
        break;

      case "check":
        player.actedThisStreet = true;
        player.actedAgainstFullRaiseTo = state.lastFullRaiseTo;
        player.lastAction = "check";
        player.lastActionLabel = "Check";
        appendLog(state, `${player.name} checks.`);
        events.push(
          makeEvent("check", {
            actorId: player.id,
            message: `${player.name} checks.`,
          })
        );
        break;

      case "call":
        handleWagerTo(player.currentBet + toCall, false);
        break;

      case "bet":
      case "raise":
        handleWagerTo(Math.round(Number(action.amount)), false);
        break;

      case "all_in":
        handleWagerTo(player.currentBet + player.chips, true);
        break;
    }

    // Check if only 1 contender remains
    if (getContenders(state).length <= 1) {
      resolveHand(state, events);
      return { state, events };
    }

    // Check if the betting street is complete
    if (isStreetComplete(state)) {
      advanceStreet(state, events);
      return { state, events };
    }

    // Otherwise advance to the next player who still needs to act on this street
    const actorIdx = state.seatOrder.indexOf(playerId);
    const nextIdx = nextIndexMatching(
      state,
      actorIdx,
      (p) =>
        !p.busted &&
        !p.folded &&
        !p.allIn &&
        p.chips > 0 &&
        (!p.actedThisStreet || p.currentBet < state.currentBet)
    );

    if (nextIdx === -1) {
      advanceStreet(state, events);
    } else {
      state.activePlayerId = state.seatOrder[nextIdx];
    }

    return { state, events };
  },

  sanitizeState(state: PokerState, viewerId: string | null): PokerView {
    const activeIds = getActiveIds(state);
    const dealerId = state.seatOrder[state.dealerIndex] ?? "";
    const smallBlindId = state.seatOrder[state.smallBlindIndex] ?? "";
    const bigBlindId = state.seatOrder[state.bigBlindIndex] ?? "";

    const isRevealPhase =
      (state.phase === "showdown" || state.phase === "finished") &&
      state.reachedShowdown;

    const pokerPlayers: Record<string, PokerPlayerView> = {};

    for (const id of state.seatOrder) {
      const p = state.players[id];
      const isViewer = viewerId !== null && id === viewerId;
      const revealCards = isViewer || (isRevealPhase && !p.folded && !p.busted);

      pokerPlayers[id] = {
        id: p.id,
        name: p.name,
        seatIndex: p.seatIndex,
        chips: p.chips,
        holeCards: revealCards ? [...p.holeCards] : null,
        holeCardCount: p.holeCards.length,
        currentBet: p.currentBet,
        totalContribution: p.totalContribution,
        folded: p.folded,
        allIn: p.allIn,
        busted: p.busted,
        isDealer: id === dealerId && !p.busted,
        isSmallBlind: id === smallBlindId && !p.busted && state.phase !== "finished",
        isBigBlind: id === bigBlindId && !p.busted && state.phase !== "finished",
        isActive: state.activePlayerId === id,
        lastAction: p.lastAction,
        lastActionLabel: p.lastActionLabel,
        handEval: revealCards && isRevealPhase ? p.handEval : null,
        winningsThisHand: p.winningsThisHand,
      };
    }

    // Compute live hand evaluation for the viewer when they have 5+ visible cards
    let viewerHandEval: HandEvaluation | null = null;
    if (viewerId && state.players[viewerId]) {
      const vp = state.players[viewerId];
      if (!vp.folded && !vp.busted && vp.holeCards.length === 2) {
        if (state.communityCards.length >= 3) {
          viewerHandEval = evaluateBestHand([
            ...vp.holeCards,
            ...state.communityCards,
          ]);
        }
      }
    }

    const refId =
      viewerId && state.activePlayerId === viewerId
        ? viewerId
        : state.activePlayerId;
    const refPlayer = refId ? state.players[refId] : null;
    const bounds =
      refPlayer &&
      state.phase !== "showdown" &&
      state.phase !== "finished"
        ? getRaiseBounds(state, refPlayer)
        : { toCall: 0, maxTotal: 0, minTotal: 0, canBetOrRaise: false };

    const sidePots =
      state.phase === "showdown" || state.phase === "finished"
        ? state.potAwards
            .filter((a) => a.potLabel !== "Uncalled Bet")
            .map((a) => ({
              amount: a.amount,
              eligiblePlayerIds: a.winnerIds,
              label: a.potLabel,
            }))
        : calculateSidePots(state.seatOrder.map((id) => state.players[id]));

    return {
      slug: "poker",
      players: state.seats.map((s) => ({ ...s })),
      currentPlayerIds: activeIds,
      statusText: buildStatusText(state),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores: buildScores(state),
      handNumber: state.handNumber,
      config: { ...state.config },
      seatOrder: [...state.seatOrder],
      pokerPlayers,
      communityCards: [...state.communityCards],
      pot: state.pot,
      sidePots,
      currentBet: state.currentBet,
      minRaiseIncrement: state.minRaiseIncrement,
      minBetOrRaiseTo: bounds.canBetOrRaise ? bounds.minTotal : 0,
      maxBetOrRaiseTo: bounds.maxTotal,
      toCall: bounds.toCall,
      dealerId,
      smallBlindId,
      bigBlindId,
      activePlayerId: state.activePlayerId,
      lastActionText: state.lastActionText,
      actionLog: [...state.actionLog],
      potAwards: state.potAwards.map((a) => ({
        ...a,
        winnerIds: [...a.winnerIds],
        bestCardIds: [...a.bestCardIds],
      })),
      winningCardIds: [...state.winningCardIds],
      reachedShowdown: state.reachedShowdown,
      viewerHandEval,
      deckCount: state.deck.length,
    };
  },

  sanitizeEvent(event: GameEvent): GameEvent {
    // Engine events never include hidden hole card data
    return event;
  },

  getResult(state: PokerState): GameResult | null {
    return state.result;
  },
};
