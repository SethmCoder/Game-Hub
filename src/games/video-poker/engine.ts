import {
  RANK_ORDER_ACE_HIGH,
  createDeck,
  type Card,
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
  VPHandEvaluation,
  VPHandKey,
  VPWinningHandKey,
  VideoPokerAction,
  VideoPokerConfig,
  VideoPokerState,
  VideoPokerView,
} from "./types";

export const COIN_VALUE = 5;
export const MAX_COINS = 5;

export const DEFAULT_VIDEO_POKER_CONFIG: VideoPokerConfig = {
  rounds: 15,
  startingChips: 250,
};

/**
 * Full-pay 9/6 Jacks or Better paytable (payouts in coins for 1–5 coins wagered).
 * Royal Flush pays the classic 800× bonus (4,000 coins) on a max 5-coin bet.
 */
export const PAYTABLE: Record<
  VPHandKey,
  readonly [number, number, number, number, number]
> = {
  royal_flush: [250, 500, 750, 1000, 4000],
  straight_flush: [50, 100, 150, 200, 250],
  four_kind: [25, 50, 75, 100, 125],
  full_house: [9, 18, 27, 36, 45],
  flush: [6, 12, 18, 24, 30],
  straight: [4, 8, 12, 16, 20],
  three_kind: [3, 6, 9, 12, 15],
  two_pair: [2, 4, 6, 8, 10],
  jacks_or_better: [1, 2, 3, 4, 5],
  none: [0, 0, 0, 0, 0],
};

export const HAND_LABELS: Record<VPHandKey, string> = {
  royal_flush: "Royal Flush",
  straight_flush: "Straight Flush",
  four_kind: "Four of a Kind",
  full_house: "Full House",
  flush: "Flush",
  straight: "Straight",
  three_kind: "Three of a Kind",
  two_pair: "Two Pair",
  jacks_or_better: "Jacks or Better",
  none: "No Win",
};

export const PAYTABLE_ROWS: readonly { key: VPWinningHandKey; label: string }[] = [
  { key: "royal_flush", label: HAND_LABELS.royal_flush },
  { key: "straight_flush", label: HAND_LABELS.straight_flush },
  { key: "four_kind", label: HAND_LABELS.four_kind },
  { key: "full_house", label: HAND_LABELS.full_house },
  { key: "flush", label: HAND_LABELS.flush },
  { key: "straight", label: HAND_LABELS.straight },
  { key: "three_kind", label: HAND_LABELS.three_kind },
  { key: "two_pair", label: HAND_LABELS.two_pair },
  { key: "jacks_or_better", label: HAND_LABELS.jacks_or_better },
];

const EMPTY_HOLD: readonly boolean[] = [false, false, false, false, false];
const ALL_INDICES: readonly number[] = [0, 1, 2, 3, 4];

const ROYAL_RANKS = new Set<number>([10, 11, 12, 13, 14]);
const HIGH_RANKS = new Set<number>([11, 12, 13, 14]);

const STRAIGHT_WINDOWS: readonly (readonly number[])[] = [
  [1, 2, 3, 4, 5],
  [2, 3, 4, 5, 6],
  [3, 4, 5, 6, 7],
  [4, 5, 6, 7, 8],
  [5, 6, 7, 8, 9],
  [6, 7, 8, 9, 10],
  [7, 8, 9, 10, 11],
  [8, 9, 10, 11, 12],
  [9, 10, 11, 12, 13],
  [10, 11, 12, 13, 14],
];

// ---------------------------------------------------------------------------
// 5-Card Jacks or Better Evaluator
// ---------------------------------------------------------------------------

/**
 * Evaluates a 5-card hand under standard Jacks or Better rules.
 * Returns the hand key, display label, and the 0-based indices that form
 * the paying combination.
 */
export function evaluateVPHand(cards: readonly Card[]): VPHandEvaluation {
  if (cards.length !== 5) {
    return { key: "none", label: HAND_LABELS.none, winningIndices: [] };
  }

  const rankGroups = new Map<number, number[]>();
  const ranks: number[] = [];
  const firstSuit: Suit = cards[0].suit;
  let isFlush = true;

  for (let i = 0; i < 5; i++) {
    const card = cards[i];
    const rankVal = RANK_ORDER_ACE_HIGH[card.rank];
    ranks.push(rankVal);
    if (card.suit !== firstSuit) {
      isFlush = false;
    }
    const existing = rankGroups.get(rankVal);
    if (existing) {
      existing.push(i);
    } else {
      rankGroups.set(rankVal, [i]);
    }
  }

  const sortedRanks = [...ranks].sort((a, b) => a - b);
  const uniqueCount = rankGroups.size;

  const isWheel =
    uniqueCount === 5 &&
    sortedRanks[0] === 2 &&
    sortedRanks[1] === 3 &&
    sortedRanks[2] === 4 &&
    sortedRanks[3] === 5 &&
    sortedRanks[4] === 14;

  const isSequential =
    uniqueCount === 5 && sortedRanks[4] - sortedRanks[0] === 4;

  const isStraight = isSequential || isWheel;
  const isRoyal = isFlush && isSequential && sortedRanks[0] === 10;

  if (isRoyal) {
    return {
      key: "royal_flush",
      label: HAND_LABELS.royal_flush,
      winningIndices: [...ALL_INDICES],
    };
  }
  if (isFlush && isStraight) {
    return {
      key: "straight_flush",
      label: HAND_LABELS.straight_flush,
      winningIndices: [...ALL_INDICES],
    };
  }

  const groups = Array.from(rankGroups.entries()).sort(
    (a, b) => b[1].length - a[1].length || b[0] - a[0]
  );

  if (groups[0][1].length === 4) {
    return {
      key: "four_kind",
      label: HAND_LABELS.four_kind,
      winningIndices: [...groups[0][1]].sort((a, b) => a - b),
    };
  }

  if (groups[0][1].length === 3 && groups[1]?.[1].length === 2) {
    return {
      key: "full_house",
      label: HAND_LABELS.full_house,
      winningIndices: [...ALL_INDICES],
    };
  }

  if (isFlush) {
    return {
      key: "flush",
      label: HAND_LABELS.flush,
      winningIndices: [...ALL_INDICES],
    };
  }

  if (isStraight) {
    return {
      key: "straight",
      label: HAND_LABELS.straight,
      winningIndices: [...ALL_INDICES],
    };
  }

  if (groups[0][1].length === 3) {
    return {
      key: "three_kind",
      label: HAND_LABELS.three_kind,
      winningIndices: [...groups[0][1]].sort((a, b) => a - b),
    };
  }

  if (groups[0][1].length === 2 && groups[1]?.[1].length === 2) {
    return {
      key: "two_pair",
      label: HAND_LABELS.two_pair,
      winningIndices: [...groups[0][1], ...groups[1][1]].sort((a, b) => a - b),
    };
  }

  if (groups[0][1].length === 2 && groups[0][0] >= 11) {
    return {
      key: "jacks_or_better",
      label: HAND_LABELS.jacks_or_better,
      winningIndices: [...groups[0][1]].sort((a, b) => a - b),
    };
  }

  return { key: "none", label: HAND_LABELS.none, winningIndices: [] };
}

// ---------------------------------------------------------------------------
// Heuristic Optimal Hold Advisor (9/6 Jacks or Better)
// ---------------------------------------------------------------------------

function maskFromIndices(indices: readonly number[]): boolean[] {
  const mask = [false, false, false, false, false];
  for (const idx of indices) {
    if (idx >= 0 && idx < 5) mask[idx] = true;
  }
  return mask;
}

function getSubsets(size: number): number[][] {
  const result: number[][] = [];
  const current: number[] = [];
  function backtrack(start: number): void {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let i = start; i < 5; i++) {
      current.push(i);
      backtrack(i + 1);
      current.pop();
    }
  }
  backtrack(0);
  return result;
}

const SUBSETS_4 = getSubsets(4);
const SUBSETS_3 = getSubsets(3);
const SUBSETS_2 = getSubsets(2);

function isSameSuit(cards: readonly Card[], indices: readonly number[]): boolean {
  const suit = cards[indices[0]].suit;
  for (let i = 1; i < indices.length; i++) {
    if (cards[indices[i]].suit !== suit) return false;
  }
  return true;
}

function findRoyalDraw(cards: readonly Card[], size: 3 | 4): number[] | null {
  const subsets = size === 4 ? SUBSETS_4 : SUBSETS_3;
  let best: number[] | null = null;
  let bestScore = -1;

  for (const sub of subsets) {
    if (!isSameSuit(cards, sub)) continue;
    let valid = true;
    let highCount = 0;
    let sum = 0;
    for (const idx of sub) {
      const r = RANK_ORDER_ACE_HIGH[cards[idx].rank];
      if (!ROYAL_RANKS.has(r)) {
        valid = false;
        break;
      }
      if (HIGH_RANKS.has(r)) highCount += 1;
      sum += r;
    }
    if (!valid) continue;
    const score = highCount * 100 + sum;
    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }

  return best;
}

function findStraightFlushDraw(
  cards: readonly Card[],
  size: 3 | 4
): number[] | null {
  const subsets = size === 4 ? SUBSETS_4 : SUBSETS_3;
  let best: number[] | null = null;
  let bestScore = -Infinity;

  for (const sub of subsets) {
    if (!isSameSuit(cards, sub)) continue;
    const ranks = sub.map((idx) => RANK_ORDER_ACE_HIGH[cards[idx].rank]);
    if (new Set(ranks).size !== size) continue;

    let matchingWindows = 0;
    let bestSpan = 10;

    for (const win of STRAIGHT_WINDOWS) {
      const usesLowAce = win[0] === 1;
      const mapped = ranks.map((r) => (usesLowAce && r === 14 ? 1 : r));
      if (mapped.every((r) => r >= win[0] && r <= win[4])) {
        matchingWindows += 1;
        const span = Math.max(...mapped) - Math.min(...mapped);
        if (span < bestSpan) bestSpan = span;
      }
    }

    if (matchingWindows === 0) continue;

    const highCount = ranks.filter((r) => HIGH_RANKS.has(r)).length;
    const gaps = bestSpan - (size - 1);
    const rankSum = ranks.reduce((acc, r) => acc + r, 0);
    // Prefer more high cards, fewer gaps, more completing windows, then higher ranks
    const score =
      highCount * 10000 - gaps * 1000 + matchingWindows * 200 + rankSum;

    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }

  return best;
}

function findFourToFlush(cards: readonly Card[]): number[] | null {
  for (const sub of SUBSETS_4) {
    if (isSameSuit(cards, sub)) return sub;
  }
  return null;
}

function findFourToOutsideStraight(cards: readonly Card[]): number[] | null {
  let best: number[] | null = null;
  let bestLow = -1;

  for (const sub of SUBSETS_4) {
    const ranks = sub
      .map((idx) => RANK_ORDER_ACE_HIGH[cards[idx].rank])
      .sort((a, b) => a - b);
    if (new Set(ranks).size !== 4) continue;
    // Open-ended: 4 strictly consecutive cards starting between 2 (A-2-3-4-5-6) and 10 (9-10-J-Q-K-A)
    if (
      ranks[0] >= 2 &&
      ranks[0] <= 10 &&
      ranks[1] === ranks[0] + 1 &&
      ranks[2] === ranks[0] + 2 &&
      ranks[3] === ranks[0] + 3
    ) {
      if (ranks[0] > bestLow) {
        bestLow = ranks[0];
        best = sub;
      }
    }
  }

  return best;
}

function findTwoSuitedHighCards(cards: readonly Card[]): number[] | null {
  let best: number[] | null = null;
  let bestScore = -Infinity;

  for (const sub of SUBSETS_2) {
    if (!isSameSuit(cards, sub)) continue;
    const r0 = RANK_ORDER_ACE_HIGH[cards[sub[0]].rank];
    const r1 = RANK_ORDER_ACE_HIGH[cards[sub[1]].rank];
    if (!HIGH_RANKS.has(r0) || !HIGH_RANKS.has(r1)) continue;
    // Slightly prefer tighter/lower high-card pairs (e.g., QJ suited > KJ > AJ) for straight connectivity
    const score = -(r0 + r1);
    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }

  return best;
}

/**
 * Fast heuristic optimal hold for 9/6 Jacks or Better.
 * Returns a 5-element boolean array indicating which card indices to hold.
 */
export function getRecommendedHold(cards: readonly Card[]): boolean[] {
  if (cards.length !== 5) return [...EMPTY_HOLD];

  const evalResult = evaluateVPHand(cards);

  // 1. Pat Royal Flush / Straight Flush / Four of a Kind / Full House / Flush / Straight
  if (
    evalResult.key === "royal_flush" ||
    evalResult.key === "straight_flush" ||
    evalResult.key === "four_kind" ||
    evalResult.key === "full_house" ||
    evalResult.key === "flush" ||
    evalResult.key === "straight"
  ) {
    return [true, true, true, true, true];
  }

  // 2. 4-to-Royal Flush
  const fourRoyal = findRoyalDraw(cards, 4);
  if (fourRoyal) return maskFromIndices(fourRoyal);

  // 3. Three of a Kind
  if (evalResult.key === "three_kind") {
    return maskFromIndices(evalResult.winningIndices);
  }

  // 4. 4-to-Straight Flush
  const fourSF = findStraightFlushDraw(cards, 4);
  if (fourSF) return maskFromIndices(fourSF);

  // 5. Two Pair
  if (evalResult.key === "two_pair") {
    return maskFromIndices(evalResult.winningIndices);
  }

  // 6. High Pair (Jacks or Better)
  if (evalResult.key === "jacks_or_better") {
    return maskFromIndices(evalResult.winningIndices);
  }

  // 7. 3-to-Royal Flush
  const threeRoyal = findRoyalDraw(cards, 3);
  if (threeRoyal) return maskFromIndices(threeRoyal);

  // 8. 4-to-Flush
  const fourFlush = findFourToFlush(cards);
  if (fourFlush) return maskFromIndices(fourFlush);

  // 9. Low Pair (2s through 10s)
  const rankMap = new Map<number, number[]>();
  for (let i = 0; i < 5; i++) {
    const r = RANK_ORDER_ACE_HIGH[cards[i].rank];
    const list = rankMap.get(r);
    if (list) list.push(i);
    else rankMap.set(r, [i]);
  }
  for (const [rank, indices] of rankMap.entries()) {
    if (indices.length === 2 && rank <= 10) {
      return maskFromIndices(indices);
    }
  }

  // 10. 4-to-Outside (Open-Ended) Straight
  const fourOutsideStraight = findFourToOutsideStraight(cards);
  if (fourOutsideStraight) return maskFromIndices(fourOutsideStraight);

  // 11. 2 Suited High Cards (J, Q, K, A)
  const suitedHigh = findTwoSuitedHighCards(cards);
  if (suitedHigh) return maskFromIndices(suitedHigh);

  // 12. 3-to-Straight Flush
  const threeSF = findStraightFlushDraw(cards, 3);
  if (threeSF) return maskFromIndices(threeSF);

  // 13. 1–2 Unsuited High Cards (J, Q, K, A) — keep lowest 2 when 2+ present for connectivity
  const highIndices = ALL_INDICES.filter((i) =>
    HIGH_RANKS.has(RANK_ORDER_ACE_HIGH[cards[i].rank])
  ).sort(
    (a, b) =>
      RANK_ORDER_ACE_HIGH[cards[a].rank] - RANK_ORDER_ACE_HIGH[cards[b].rank]
  );
  if (highIndices.length >= 1) {
    return maskFromIndices(highIndices.slice(0, 2));
  }

  // 14. Otherwise discard all 5 cards
  return [...EMPTY_HOLD];
}

// ---------------------------------------------------------------------------
// Internal Engine Helpers
// ---------------------------------------------------------------------------

function resolveConfig(config?: Partial<VideoPokerConfig>): VideoPokerConfig {
  const rawRounds = Number(config?.rounds);
  const rounds =
    Number.isFinite(rawRounds) && rawRounds >= 1
      ? Math.floor(rawRounds)
      : DEFAULT_VIDEO_POKER_CONFIG.rounds;

  const rawChips = Number(config?.startingChips);
  const startingChips =
    Number.isFinite(rawChips) && rawChips >= COIN_VALUE
      ? Math.floor(rawChips)
      : DEFAULT_VIDEO_POKER_CONFIG.startingChips;

  return { rounds, startingChips };
}

function cloneState(state: VideoPokerState): VideoPokerState {
  return {
    ...state,
    config: { ...state.config },
    players: state.players.map((p) => ({ ...p })),
    deck: state.deck.map((c) => ({ ...c })),
    hand: state.hand.map((c) => ({ ...c })),
    held: [...state.held],
    replacedIndices: [...state.replacedIndices],
    evaluation: state.evaluation
      ? {
          ...state.evaluation,
          winningIndices: [...state.evaluation.winningIndices],
        }
      : null,
    result: state.result
      ? {
          ...state.result,
          winners: [...state.result.winners],
          scores: { ...state.result.scores },
          details: state.result.details ? { ...state.result.details } : undefined,
        }
      : null,
  };
}

function buildStatusText(state: VideoPokerState): string {
  if (state.phase === "finished" && state.result) {
    return state.result.summary;
  }
  if (state.phase === "betting") {
    const nextHand = Math.min(state.handNumber + 1, state.maxRounds);
    return `Hand ${nextHand} of ${state.maxRounds} — Choose 1–${Math.min(MAX_COINS, state.credits)} credits and press Deal.`;
  }
  if (state.phase === "holding") {
    if (state.evaluation && state.evaluation.key !== "none") {
      return `Dealt ${state.evaluation.label} — Select cards to hold, then press Draw.`;
    }
    return `Hand ${state.handNumber} of ${state.maxRounds} — Select cards to hold, then press Draw.`;
  }
  if (state.lastWin > 0 && state.evaluation) {
    return `${state.evaluation.label}! Won ${state.lastWin.toLocaleString()} credits ($${(state.lastWin * COIN_VALUE).toLocaleString()}).`;
  }
  return `No winning hand — Press Next Hand to continue.`;
}

function formatSigned(n: number): string {
  if (n > 0) return `+${n.toLocaleString()}`;
  if (n < 0) return `-${Math.abs(n).toLocaleString()}`;
  return "0";
}

// ---------------------------------------------------------------------------
// GameEngine Implementation
// ---------------------------------------------------------------------------

export const engine: GameEngine<
  VideoPokerState,
  VideoPokerView,
  VideoPokerAction,
  VideoPokerConfig
> = {
  slug: "video-poker",

  createInitialState(
    players: SeatConfig[],
    config?: Partial<VideoPokerConfig>,
    seed?: string
  ): { state: VideoPokerState; events: GameEvent[] } {
    const resolved = resolveConfig(config);
    const orderedPlayers = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .slice(0, 1)
      .map((p) => ({ ...p }));

    const playerId = orderedPlayers[0]?.id ?? "player_0";
    const startingCredits = Math.max(1, Math.floor(resolved.startingChips / COIN_VALUE));
    const initialBet = Math.min(MAX_COINS, startingCredits);

    const state: VideoPokerState = {
      slug: "video-poker",
      seed: seed ?? randomSeed(),
      players: orderedPlayers,
      playerId,
      config: resolved,
      phase: "betting",
      handNumber: 0,
      maxRounds: resolved.rounds,
      turnNumber: 1,
      credits: startingCredits,
      startingCredits,
      currentBet: initialBet,
      lastBet: initialBet,
      lastWin: 0,
      totalWon: 0,
      totalWagered: 0,
      deck: [],
      hand: [],
      held: [...EMPTY_HOLD],
      replacedIndices: [],
      evaluation: null,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        actorId: playerId,
        message: `Video Poker (9/6 Jacks or Better) started — ${startingCredits} credits ($${(startingCredits * COIN_VALUE).toLocaleString()}), ${resolved.rounds} hands.`,
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state: VideoPokerState): string[] {
    if (state.phase === "finished") return [];
    return [state.playerId];
  },

  getLegalActions(state: VideoPokerState, playerId: string): VideoPokerAction[] {
    if (state.phase === "finished" || playerId !== state.playerId) {
      return [];
    }

    if (state.phase === "betting") {
      const maxCoins = Math.min(MAX_COINS, state.credits);
      const actions: VideoPokerAction[] = [];
      for (let coins = 1; coins <= maxCoins; coins++) {
        actions.push({ type: "deal", coins });
      }
      return actions;
    }

    if (state.phase === "holding") {
      const actions: VideoPokerAction[] = [];
      for (let mask = 0; mask < 32; mask++) {
        actions.push({
          type: "draw",
          held: [
            Boolean(mask & 1),
            Boolean(mask & 2),
            Boolean(mask & 4),
            Boolean(mask & 8),
            Boolean(mask & 16),
          ],
        });
      }
      return actions;
    }

    return [{ type: "next_hand" }];
  },

  validateAction(
    state: VideoPokerState,
    playerId: string,
    action: VideoPokerAction
  ): ValidationResult {
    if (state.phase === "finished") {
      return { valid: false, reason: "The session is already finished." };
    }
    if (playerId !== state.playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (action.type === "deal") {
      if (state.phase !== "betting") {
        return { valid: false, reason: "You can only deal during betting." };
      }
      const maxCoins = Math.min(MAX_COINS, state.credits);
      if (maxCoins < 1) {
        return { valid: false, reason: "You have no credits remaining." };
      }
      if (!Number.isInteger(action.coins)) {
        return { valid: false, reason: "Bet must be a whole number of coins." };
      }
      if (action.coins < 1 || action.coins > maxCoins) {
        return {
          valid: false,
          reason: `Bet must be between 1 and ${maxCoins} coins.`,
        };
      }
      return { valid: true };
    }

    if (action.type === "draw") {
      if (state.phase !== "holding") {
        return { valid: false, reason: "You can only draw after cards are dealt." };
      }
      if (
        !Array.isArray(action.held) ||
        action.held.length !== 5 ||
        !action.held.every((flag) => typeof flag === "boolean")
      ) {
        return {
          valid: false,
          reason: "Hold selection must be an array of 5 booleans.",
        };
      }
      return { valid: true };
    }

    if (action.type === "next_hand") {
      if (state.phase !== "result") {
        return { valid: false, reason: "Finish the current hand first." };
      }
      return { valid: true };
    }

    return { valid: false, reason: "Unknown video poker action." };
  },

  applyAction(
    prevState: VideoPokerState,
    playerId: string,
    action: VideoPokerAction
  ): { state: VideoPokerState; events: GameEvent[] } {
    const check = this.validateAction(prevState, playerId, action);
    if (!check.valid) {
      return { state: prevState, events: [] };
    }

    const state = cloneState(prevState);
    const events: GameEvent[] = [];
    state.turnNumber += 1;

    if (action.type === "deal") {
      state.handNumber += 1;
      state.currentBet = action.coins;
      state.lastBet = action.coins;
      state.credits -= action.coins;
      state.totalWagered += action.coins;
      state.lastWin = 0;

      const rng = createRng(nextSeed(state.seed, "hand:" + state.handNumber));
      const shuffled = shuffleArray(createDeck(), rng);
      state.hand = shuffled.slice(0, 5);
      state.deck = shuffled.slice(5);
      state.held = [...EMPTY_HOLD];
      state.replacedIndices = [];
      state.evaluation = evaluateVPHand(state.hand);
      state.phase = "holding";

      events.push(
        makeEvent("chip_bet", {
          actorId: playerId,
          message: `Bet ${action.coins} ${action.coins === 1 ? "credit" : "credits"} ($${action.coins * COIN_VALUE}).`,
          payload: { coins: action.coins, dollars: action.coins * COIN_VALUE },
        }),
        makeEvent("shuffle", {
          message: `Shuffling fresh 52-card deck for hand #${state.handNumber}.`,
        }),
        makeEvent("card_deal", {
          actorId: playerId,
          message: `Dealt 5 cards for hand #${state.handNumber}.`,
        })
      );

      return { state, events };
    }

    if (action.type === "draw") {
      const held = [...action.held];
      const nextHand = [...state.hand];
      const replacedIndices: number[] = [];
      let cursor = 0;

      for (let i = 0; i < 5; i++) {
        if (!held[i]) {
          const replacement = state.deck[cursor];
          if (replacement) {
            nextHand[i] = replacement;
            cursor += 1;
            replacedIndices.push(i);
          }
        }
      }

      state.deck = state.deck.slice(cursor);
      state.hand = nextHand;
      state.held = held;
      state.replacedIndices = replacedIndices;

      const evaluation = evaluateVPHand(nextHand);
      state.evaluation = evaluation;

      const payout = PAYTABLE[evaluation.key][state.currentBet - 1] ?? 0;
      state.lastWin = payout;
      if (payout > 0) {
        state.credits += payout;
        state.totalWon += payout;
      }
      state.phase = "result";

      const heldCount = held.filter(Boolean).length;
      if (replacedIndices.length > 0) {
        events.push(
          makeEvent("card_draw", {
            actorId: playerId,
            message: `Held ${heldCount}, drew ${replacedIndices.length} ${replacedIndices.length === 1 ? "card" : "cards"}.`,
            payload: { heldCount, drawnCount: replacedIndices.length },
          })
        );
      }

      if (payout > 0) {
        events.push(
          makeEvent("pot_award", {
            actorId: playerId,
            message: `${evaluation.label}! Paid ${payout.toLocaleString()} credits ($${(payout * COIN_VALUE).toLocaleString()}).`,
            payload: {
              handKey: evaluation.key,
              coins: payout,
              dollars: payout * COIN_VALUE,
            },
          })
        );
      }

      events.push(
        makeEvent("round_end", {
          actorId: playerId,
          message:
            payout > 0
              ? `Hand #${state.handNumber}: ${evaluation.label} (+${payout.toLocaleString()} credits).`
              : `Hand #${state.handNumber}: No winning hand.`,
        })
      );

      return { state, events };
    }

    // action.type === "next_hand"
    if (state.handNumber < state.maxRounds && state.credits > 0) {
      state.phase = "betting";
      state.hand = [];
      state.deck = [];
      state.held = [...EMPTY_HOLD];
      state.replacedIndices = [];
      state.evaluation = null;
      state.currentBet = Math.min(state.lastBet, state.credits);
      return { state, events };
    }

    state.phase = "finished";
    state.deck = [];
    const netCredits = state.credits - state.startingCredits;
    const netDollars = netCredits * COIN_VALUE;
    const finalDollars = state.credits * COIN_VALUE;
    const summary =
      state.credits <= 0
        ? `Out of credits after ${state.handNumber} ${state.handNumber === 1 ? "hand" : "hands"}.`
        : `Session complete! Finished with ${state.credits.toLocaleString()} credits ($${finalDollars.toLocaleString()}) — ${formatSigned(netCredits)} credits (${netDollars >= 0 ? "+" : "-"}$${Math.abs(netDollars).toLocaleString()}).`;

    state.result = {
      winners: state.credits > 0 ? [state.playerId] : [],
      isDraw: false,
      scores: { [state.playerId]: finalDollars },
      summary,
      details: {
        credits: state.credits,
        startingCredits: state.startingCredits,
        netCredits,
        handsPlayed: state.handNumber,
        totalWagered: state.totalWagered,
        totalWon: state.totalWon,
      },
    };

    events.push(
      makeEvent("game_over", {
        actorId: state.credits > 0 ? state.playerId : null,
        message: summary,
      })
    );

    return { state, events };
  },

  sanitizeState(state: VideoPokerState): VideoPokerView {
    return {
      slug: "video-poker",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: state.phase === "finished" ? [] : [state.playerId],
      statusText: buildStatusText(state),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result
        ? {
            ...state.result,
            winners: [...state.result.winners],
            scores: { ...state.result.scores },
          }
        : null,
      scores: { [state.playerId]: state.credits * COIN_VALUE },
      playerId: state.playerId,
      config: { ...state.config },
      handNumber: state.handNumber,
      maxRounds: state.maxRounds,
      credits: state.credits,
      startingCredits: state.startingCredits,
      coinValue: COIN_VALUE,
      currentBet: state.currentBet,
      lastBet: state.lastBet,
      lastWin: state.lastWin,
      totalWon: state.totalWon,
      totalWagered: state.totalWagered,
      hand: state.hand.map((c) => ({ ...c })),
      held: [...state.held],
      replacedIndices: [...state.replacedIndices],
      evaluation: state.evaluation
        ? {
            ...state.evaluation,
            winningIndices: [...state.evaluation.winningIndices],
          }
        : null,
      deckCount: state.deck.length,
    };
  },

  sanitizeEvent(event: GameEvent): GameEvent {
    return event;
  },

  getResult(state: VideoPokerState): GameResult | null {
    return state.result;
  },
};
