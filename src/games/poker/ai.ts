import {
  RANK_ORDER_ACE_HIGH,
  createDeck,
  type Card,
} from "@/lib/game-engine/cards";
import { createRng, type RngFn } from "@/lib/game-engine/rng";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { evaluateHandScore } from "./engine";
import type { PokerAction, PokerView } from "./types";

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Chen-style preflop starting hand score normalized to [0, 1].
 */
function preflopStrength(c1: Card, c2: Card, opponents: number): number {
  const r1 = RANK_ORDER_ACE_HIGH[c1.rank];
  const r2 = RANK_ORDER_ACE_HIGH[c2.rank];
  const hi = Math.max(r1, r2);
  const lo = Math.min(r1, r2);
  const suited = c1.suit === c2.suit;
  const isPair = hi === lo;

  let score: number;
  if (hi === 14) score = 10;
  else if (hi === 13) score = 8;
  else if (hi === 12) score = 7;
  else if (hi === 11) score = 6;
  else score = hi / 2;

  if (isPair) {
    score = Math.max(5, score * 2);
    if (hi === 5) score += 1;
  } else {
    if (suited) score += 2;
    const gap = hi - lo - 1;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;

    if (gap <= 1 && hi < 12) {
      score += 1;
    }
  }

  let normalized = clamp((score + 1) / 21, 0, 1);

  // Adjust slightly for multi-way pots
  const extraOpps = Math.max(0, opponents - 1);
  if (isPair || (suited && hi - lo <= 3)) {
    normalized -= extraOpps * 0.015;
  } else {
    normalized -= extraOpps * 0.03;
  }

  return clamp(normalized, 0.02, 0.99);
}

/**
 * Quick draw detector for semi-bluff awareness (flush draw or 4-to-a-straight).
 */
function hasStrongDraw(hole: readonly Card[], board: readonly Card[]): boolean {
  if (board.length < 3 || board.length >= 5) return false;
  const all = [...hole, ...board];
  const suitCounts: Record<string, number> = {};
  let rankMask = 0;

  for (const c of all) {
    suitCounts[c.suit] = (suitCounts[c.suit] ?? 0) + 1;
    const r = RANK_ORDER_ACE_HIGH[c.rank];
    rankMask |= 1 << r;
    if (r === 14) rankMask |= 1 << 1; // Ace-low straight draw
  }

  for (const count of Object.values(suitCounts)) {
    if (count === 4) return true;
  }

  // Open-ended or gutshot straight draw (4 of 5 consecutive bits set)
  for (let low = 1; low <= 10; low++) {
    let bits = 0;
    for (let k = 0; k < 5; k++) {
      if ((rankMask & (1 << (low + k))) !== 0) bits++;
    }
    if (bits === 4) return true;
  }

  return false;
}

/**
 * Fast Monte Carlo postflop equity estimate using only unseen deck cards.
 */
function estimatePostflopEquity(
  hole: readonly Card[],
  board: readonly Card[],
  numOpponents: number,
  trials: number,
  rng: RngFn
): number {
  const known = new Set<string>();
  for (const c of hole) known.add(c.id);
  for (const c of board) known.add(c.id);

  const unseen = createDeck().filter((c) => !known.has(c.id));
  const boardNeeded = Math.max(0, 5 - board.length);
  const opps = Math.max(1, numOpponents);
  const cardsNeeded = boardNeeded + opps * 2;
  if (cardsNeeded > unseen.length) return 0.5;

  const myHand: Card[] = new Array(7);
  const oppHand: Card[] = new Array(7);
  myHand[0] = hole[0];
  myHand[1] = hole[1];
  for (let i = 0; i < board.length; i++) {
    myHand[2 + i] = board[i];
    oppHand[2 + i] = board[i];
  }

  let equitySum = 0;
  const n = unseen.length;

  for (let t = 0; t < trials; t++) {
    // Partial Fisher-Yates for only the needed prefix
    for (let i = 0; i < cardsNeeded; i++) {
      const j = i + Math.floor(rng() * (n - i));
      const tmp = unseen[i];
      unseen[i] = unseen[j];
      unseen[j] = tmp;
    }

    for (let b = 0; b < boardNeeded; b++) {
      const card = unseen[b];
      myHand[2 + board.length + b] = card;
      oppHand[2 + board.length + b] = card;
    }

    const myScore = evaluateHandScore(myHand);
    let beaten = false;
    let ties = 1;
    let offset = boardNeeded;

    for (let o = 0; o < opps; o++) {
      oppHand[0] = unseen[offset++];
      oppHand[1] = unseen[offset++];
      const oppScore = evaluateHandScore(oppHand);
      if (oppScore > myScore) {
        beaten = true;
        break;
      } else if (oppScore === myScore) {
        ties++;
      }
    }

    if (!beaten) {
      equitySum += 1 / ties;
    }
  }

  return equitySum / trials;
}

/**
 * Compute normalized position in [0, 1] (0 = earliest / SB, 1 = latest / BTN).
 */
function getPositionFactor(view: PokerView, playerId: string): number {
  const activeSeats = view.seatOrder.filter((id) => {
    const p = view.pokerPlayers[id];
    return p && !p.busted && (view.phase === "preflop" || !p.folded);
  });
  if (activeSeats.length <= 1) return 1;

  const sbIdx = activeSeats.indexOf(view.smallBlindId);
  const start = sbIdx >= 0 ? sbIdx : 0;
  const ordered = [
    ...activeSeats.slice(start),
    ...activeSeats.slice(0, start),
  ];

  // Preflop heads-up: SB/BTN acts first (early); postflop SB acts first
  if (view.phase === "preflop" && activeSeats.length >= 3) {
    // Move SB and BB to the end of preflop order
    const rotated = [...ordered.slice(2), ordered[0], ordered[1]];
    const idx = rotated.indexOf(playerId);
    return idx >= 0 ? idx / (rotated.length - 1) : 0.5;
  }

  const idx = ordered.indexOf(playerId);
  return idx >= 0 ? idx / (ordered.length - 1) : 0.5;
}

function findAction(
  legalActions: readonly PokerAction[],
  type: PokerAction["type"]
): PokerAction | undefined {
  return legalActions.find((a) => a.type === type);
}

function pickWagerAction(
  legalActions: readonly PokerAction[],
  targetTotal: number,
  allowAllIn: boolean
): PokerAction | undefined {
  const wagers = legalActions.filter(
    (a): a is PokerAction & { amount: number } =>
      (a.type === "bet" || a.type === "raise") && typeof a.amount === "number"
  );
  const allIn = allowAllIn ? findAction(legalActions, "all_in") : undefined;

  if (wagers.length === 0) {
    return allIn;
  }

  let best = wagers[0];
  let bestDiff = Math.abs(best.amount - targetTotal);
  for (let i = 1; i < wagers.length; i++) {
    const diff = Math.abs(wagers[i].amount - targetTotal);
    if (diff < bestDiff) {
      best = wagers[i];
      bestDiff = diff;
    }
  }

  // If target is much larger than the largest discrete preset and all-in is permitted, jam
  if (allIn && targetTotal > best.amount * 1.45) {
    return allIn;
  }

  return best;
}

export const ai: GameAI<PokerView, PokerAction> = {
  chooseAction(
    view: PokerView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: PokerAction[]
  ): PokerAction {
    if (legalActions.length === 0) {
      return { type: "check" };
    }
    if (legalActions.length === 1) {
      return legalActions[0];
    }

    const nextHand = findAction(legalActions, "next_hand");
    if (view.phase === "showdown" && nextHand) {
      return nextHand;
    }

    const me = view.pokerPlayers[playerId];
    const hole = me?.holeCards;
    if (!me || !hole || hole.length < 2) {
      return (
        findAction(legalActions, "check") ??
        findAction(legalActions, "call") ??
        legalActions[0]
      );
    }

    const rng = createRng();
    const foldAction = findAction(legalActions, "fold");
    const checkAction = findAction(legalActions, "check");
    const callAction = findAction(legalActions, "call");
    const allInAction = findAction(legalActions, "all_in");

    const opponents = view.seatOrder.filter((id) => {
      if (id === playerId) return false;
      const p = view.pokerPlayers[id];
      return p && !p.busted && !p.folded;
    }).length;

    const toCall = Math.max(0, view.currentBet - me.currentBet);
    const pot = Math.max(1, view.pot);
    const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
    const spr = me.chips / pot;
    const position = getPositionFactor(view, playerId);
    const isPreflop = view.phase === "preflop";
    const bigBlind = Math.max(1, view.config.bigBlind);
    const facingRaise = isPreflop
      ? view.currentBet > bigBlind * 1.5
      : toCall > 0;
    const isShortCallAllIn = toCall > 0 && me.chips <= toCall;

    let strength: number;
    if (isPreflop) {
      strength = preflopStrength(hole[0], hole[1], opponents);
    } else {
      const trials = difficulty === "hard" ? 90 : difficulty === "medium" ? 40 : 12;
      strength = estimatePostflopEquity(
        hole,
        view.communityCards,
        opponents,
        trials,
        rng
      );
    }

    const hasDraw = !isPreflop && hasStrongDraw(hole, view.communityCards);

    // -----------------------------------------------------------------------
    // EASY: Loose, noisy, passive, rarely bluffs
    // -----------------------------------------------------------------------
    if (difficulty === "easy") {
      const noisy = clamp(strength + (rng() - 0.5) * 0.28, 0, 1);

      if (toCall === 0 && checkAction) {
        if (noisy > 0.72 && rng() < 0.7) {
          const target = Math.round(pot * (noisy > 0.88 ? 0.9 : 0.5));
          return (
            pickWagerAction(legalActions, target, noisy > 0.92 && spr < 3) ??
            checkAction
          );
        }
        if (rng() < 0.03) {
          return (
            pickWagerAction(legalActions, Math.round(pot * 0.4), false) ??
            checkAction
          );
        }
        return checkAction;
      }

      // Facing a bet
      if (noisy > 0.8 && !isShortCallAllIn && rng() < 0.55) {
        const target = view.currentBet + Math.round((pot + toCall) * 0.65);
        return (
          pickWagerAction(legalActions, target, noisy > 0.92) ??
          callAction ??
          allInAction ??
          legalActions[0]
        );
      }

      const looseThreshold = isPreflop
        ? facingRaise
          ? 0.28
          : 0.14
        : Math.max(0.15, potOdds - 0.14);

      if (noisy >= looseThreshold || (toCall <= bigBlind && rng() < 0.72)) {
        return callAction ?? allInAction ?? legalActions[0];
      }

      return foldAction ?? legalActions[0];
    }

    // -----------------------------------------------------------------------
    // MEDIUM: Solid preflop ranges, equity vs pot odds postflop
    // -----------------------------------------------------------------------
    if (difficulty === "medium") {
      const bluffRoll = rng();
      const posBoost = (position - 0.5) * 0.06;
      const effStrength = clamp(
        strength + posBoost + (rng() - 0.5) * 0.08,
        0,
        1
      );

      if (toCall === 0 && checkAction) {
        if (effStrength > 0.6) {
          const sizing =
            effStrength > 0.82 ? 0.95 : effStrength > 0.7 ? 0.65 : 0.45;
          const target = Math.round(pot * sizing);
          return (
            pickWagerAction(legalActions, target, effStrength > 0.85 && spr < 2.2) ??
            checkAction
          );
        }
        if ((hasDraw && bluffRoll < 0.22) || bluffRoll < 0.07) {
          const target = Math.round(pot * 0.55);
          return pickWagerAction(legalActions, target, false) ?? checkAction;
        }
        return checkAction;
      }

      // Facing a bet
      if (isPreflop) {
        const raiseThresh = facingRaise ? 0.64 : 0.46;
        const callThresh = facingRaise
          ? clamp(0.36 + (toCall / (bigBlind * 12)) * 0.14, 0.36, 0.58)
          : 0.28;

        if (effStrength >= raiseThresh && !isShortCallAllIn && rng() < 0.78) {
          const mult = facingRaise ? 2.6 : 3.0;
          const target = Math.round(view.currentBet * mult);
          return (
            pickWagerAction(legalActions, target, effStrength > 0.8) ??
            callAction ??
            allInAction ??
            legalActions[0]
          );
        }
        if (effStrength >= callThresh) {
          return callAction ?? allInAction ?? legalActions[0];
        }
        return foldAction ?? legalActions[0];
      }

      // Postflop facing a bet
      const impliedBonus = hasDraw ? 0.1 : 0;
      const raiseMargin = 0.24;

      if (effStrength > potOdds + raiseMargin && effStrength > 0.62 && !isShortCallAllIn) {
        const target =
          view.currentBet +
          Math.round((pot + toCall) * (effStrength > 0.84 ? 1.0 : 0.65));
        return (
          pickWagerAction(legalActions, target, effStrength > 0.86 || spr < 1.8) ??
          callAction ??
          allInAction ??
          legalActions[0]
        );
      }

      if (effStrength + impliedBonus >= potOdds + 0.02) {
        return callAction ?? allInAction ?? legalActions[0];
      }

      if (hasDraw && potOdds < 0.32 && bluffRoll < 0.14 && !isShortCallAllIn) {
        const target = view.currentBet + Math.round((pot + toCall) * 0.75);
        return (
          pickWagerAction(legalActions, target, false) ??
          callAction ??
          foldAction ??
          legalActions[0]
        );
      }

      return foldAction ?? legalActions[0];
    }

    // -----------------------------------------------------------------------
    // HARD: Position-aware, tight preflop, SPR/equity sizing, semi-bluffs
    // -----------------------------------------------------------------------
    const roll = rng();
    const posAdj = (position - 0.5) * (isPreflop ? 0.14 : 0.09);
    const jitter = (rng() - 0.5) * 0.04;
    const eff = clamp(strength + posAdj + jitter, 0, 1);

    if (toCall === 0 && checkAction) {
      if (eff > 0.56) {
        // Value sizing scaled by strength & SPR (occasionally slow-play nuts ~18% in position)
        if (eff > 0.9 && position > 0.6 && view.phase !== "river" && roll < 0.18) {
          return checkAction;
        }
        let potFrac = 0.5;
        if (eff > 0.84) potFrac = spr < 2 ? 2.0 : 1.05;
        else if (eff > 0.72) potFrac = 0.75;
        const target = Math.round(pot * potFrac);
        const allowJam = (eff > 0.82 && spr < 2.2) || (eff > 0.9 && spr < 3.5);
        return pickWagerAction(legalActions, target, allowJam) ?? checkAction;
      }

      // Calculated semi-bluff on flop/turn or occasional positional bluff
      const semiBluffRate = position > 0.5 ? 0.42 : 0.22;
      const pureBluffRate = position > 0.6 ? 0.14 : 0.06;
      if ((hasDraw && roll < semiBluffRate) || (opponents <= 2 && roll < pureBluffRate)) {
        const target = Math.round(pot * (view.phase === "river" ? 0.85 : 0.62));
        return pickWagerAction(legalActions, target, false) ?? checkAction;
      }

      return checkAction;
    }

    // Preflop facing a bet/blind
    if (isPreflop) {
      const pressureBB = toCall / bigBlind;
      const isHeavy3Bet = view.currentBet >= bigBlind * 4.5;

      const openOr3BetThresh = isHeavy3Bet
        ? 0.72
        : facingRaise
          ? 0.62
          : clamp(0.5 - posAdj, 0.36, 0.58);

      const callThresh = isHeavy3Bet
        ? clamp(0.54 + Math.min(pressureBB, 15) * 0.012, 0.54, 0.74)
        : facingRaise
          ? clamp(0.38 + Math.min(pressureBB, 10) * 0.015, 0.38, 0.58)
          : clamp(0.34 - posAdj * 0.6, 0.24, 0.42);

      // Value raise or occasional light 3-bet / squeeze in position
      const light3Bet =
        !isHeavy3Bet &&
        position > 0.65 &&
        eff > 0.46 &&
        roll < 0.12 &&
        me.chips > bigBlind * 18;

      if ((eff >= openOr3BetThresh || light3Bet) && !isShortCallAllIn) {
        const mult = isHeavy3Bet ? 2.4 : facingRaise ? 2.8 : 2.8 + (opponents > 3 ? 0.5 : 0);
        const target = Math.round(view.currentBet * mult);
        const allowJam =
          eff > 0.84 || (eff > 0.72 && me.chips <= bigBlind * 14);
        return (
          pickWagerAction(legalActions, target, allowJam) ??
          callAction ??
          allInAction ??
          legalActions[0]
        );
      }

      if (eff >= callThresh || (isShortCallAllIn && eff >= potOdds + 0.08)) {
        return callAction ?? allInAction ?? legalActions[0];
      }

      return foldAction ?? legalActions[0];
    }

    // Postflop facing a bet
    const implied = hasDraw && spr > 1.5 ? 0.12 : hasDraw ? 0.06 : 0;
    const betToPot = toCall / pot;
    const heavyBetPenalty = betToPot > 0.85 ? 0.05 : 0;

    // Raise for value
    if (
      eff > potOdds + 0.22 + heavyBetPenalty &&
      eff > 0.62 &&
      !isShortCallAllIn
    ) {
      const potFrac = eff > 0.86 ? 1.25 : 0.78;
      const target = view.currentBet + Math.round((pot + toCall) * potFrac);
      const allowJam =
        (eff > 0.84 && spr < 2.8) || (eff > 0.76 && spr < 1.3);
      return (
        pickWagerAction(legalActions, target, allowJam) ??
        callAction ??
        allInAction ??
        legalActions[0]
      );
    }

    // Semi-bluff check-raise / raise with strong draw
    if (
      hasDraw &&
      opponents <= 2 &&
      potOdds < 0.34 &&
      roll < 0.22 &&
      !isShortCallAllIn &&
      spr > 1.2
    ) {
      const target = view.currentBet + Math.round((pot + toCall) * 0.85);
      return (
        pickWagerAction(legalActions, target, false) ??
        callAction ??
        foldAction ??
        legalActions[0]
      );
    }

    // Call if equity + implied odds beat pot odds
    if (eff + implied >= potOdds + heavyBetPenalty + 0.01) {
      return callAction ?? allInAction ?? legalActions[0];
    }

    // Occasional thin bluff-catch in position vs small probe bet
    if (position > 0.6 && betToPot <= 0.35 && eff >= potOdds - 0.05 && roll < 0.25) {
      return callAction ?? allInAction ?? legalActions[0];
    }

    return foldAction ?? legalActions[0];
  },
};
