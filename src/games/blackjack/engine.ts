import { createShoe, type Card, type Rank } from "@/lib/game-engine/cards";
import { createRng, nextSeed, randomSeed } from "@/lib/game-engine/rng";
import type {
  GameEngine,
  GameEvent,
  GameEventType,
  GameResult,
  SeatConfig,
  ValidationResult,
} from "@/lib/game-engine/types";
import {
  BLACKJACK_BET_PRESETS,
  BLACKJACK_MAX_HANDS,
  BLACKJACK_MIN_BET,
  BLACKJACK_NUM_DECKS,
  BLACKJACK_RESHUFFLE_THRESHOLD,
  BLACKJACK_SHOE_TOTAL,
  DEFAULT_BLACKJACK_CONFIG,
  type BlackjackAction,
  type BlackjackConfig,
  type BlackjackHand,
  type BlackjackHandEvaluation,
  type BlackjackHandView,
  type BlackjackSeatState,
  type BlackjackSeatView,
  type BlackjackState,
  type BlackjackView,
} from "./types";

export function cardPointValue(rank: Rank): number {
  if (rank === "A") return 11;
  if (rank === "K" || rank === "Q" || rank === "J" || rank === "10") return 10;
  return Number(rank);
}

export function hiLoValue(rank: Rank): number {
  if (rank === "2" || rank === "3" || rank === "4" || rank === "5" || rank === "6") {
    return 1;
  }
  if (rank === "7" || rank === "8" || rank === "9") {
    return 0;
  }
  return -1;
}

export function evaluateBlackjackHand(cards: Card[]): BlackjackHandEvaluation {
  let total = 0;
  let aces = 0;

  for (const card of cards) {
    if (card.rank === "A") {
      total += 11;
      aces += 1;
    } else {
      total += cardPointValue(card.rank);
    }
  }

  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }

  return {
    total,
    soft: aces > 0 && total <= 21,
    isBlackjack: cards.length === 2 && total === 21,
    isBust: total > 21,
  };
}

function createEvent(
  state: BlackjackState,
  type: GameEventType,
  opts: Partial<Omit<GameEvent, "id" | "type" | "timestamp">> = {}
): GameEvent {
  state.eventSeq += 1;
  return {
    id: `bj_r${state.roundNumber}_t${state.turnNumber}_${state.eventSeq}`,
    type,
    timestamp: state.eventSeq,
    ...opts,
  };
}

function cloneState(state: BlackjackState): BlackjackState {
  return {
    ...state,
    config: { ...state.config },
    players: state.players.map((p) => ({ ...p })),
    shoe: [...state.shoe],
    dealerCards: [...state.dealerCards],
    seats: state.seats.map((seat) => ({
      ...seat,
      hands: seat.hands.map((hand) => ({
        ...hand,
        cards: [...hand.cards],
      })),
    })),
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

function playerName(state: BlackjackState, playerId: string): string {
  return state.players.find((p) => p.id === playerId)?.name ?? "Player";
}

function reshuffleShoe(state: BlackjackState, events: GameEvent[]): void {
  state.shuffleCount += 1;
  const rng = createRng(nextSeed(state.seed, `shoe:${state.shuffleCount}`));
  state.shoe = createShoe(BLACKJACK_NUM_DECKS, rng);
  state.shoeTotal = BLACKJACK_SHOE_TOTAL;
  state.runningCount = 0;
  state.shuffledThisRound = true;
  events.push(
    createEvent(state, "shuffle", {
      message: "Six-deck shoe reshuffled.",
      payload: { shuffleCount: state.shuffleCount, shoeRemaining: state.shoe.length },
    })
  );
}

function drawCard(
  state: BlackjackState,
  events: GameEvent[],
  visible: boolean
): Card {
  if (state.shoe.length === 0) {
    reshuffleShoe(state, events);
  }
  const card = state.shoe.shift();
  if (!card) {
    throw new Error("Blackjack shoe unexpectedly empty after reshuffle.");
  }
  if (visible) {
    state.runningCount += hiLoValue(card.rank);
  }
  return card;
}

function makeHand(cards: Card[], bet: number, fromSplit: boolean): BlackjackHand {
  const ev = evaluateBlackjackHand(cards);
  const isNatural = !fromSplit && ev.isBlackjack;
  return {
    cards,
    bet,
    doubled: false,
    stood: isNatural || ev.total === 21 || ev.isBust,
    busted: ev.isBust,
    isBlackjack: isNatural,
    fromSplit,
    outcome: ev.isBust ? "bust" : null,
    payout: 0,
  };
}

function findNextPlayableTurn(
  seats: BlackjackSeatState[],
  startSeatIndex: number
): { seatIndex: number; handIndex: number } | null {
  for (let s = Math.max(0, startSeatIndex); s < seats.length; s += 1) {
    const seat = seats[s];
    if (seat.eliminated || !seat.hasBet || seat.hands.length === 0) continue;
    const startH = s === startSeatIndex ? seat.activeHandIndex : 0;
    for (let h = Math.max(0, startH); h < seat.hands.length; h += 1) {
      const hand = seat.hands[h];
      if (!hand.stood && !hand.busted) {
        return { seatIndex: s, handIndex: h };
      }
    }
  }
  return null;
}

function finishDealerAndResolve(state: BlackjackState, events: GameEvent[]): void {
  if (state.dealerHoleHidden && state.dealerCards.length >= 2) {
    state.dealerHoleHidden = false;
    state.runningCount += hiLoValue(state.dealerCards[1].rank);
    events.push(
      createEvent(state, "card_flip", {
        message: "Dealer reveals the hole card.",
      })
    );
  }

  const hasLiveHand = state.seats.some((seat) =>
    seat.hands.some((hand) => !hand.busted && !hand.isBlackjack)
  );

  let dealerEval = evaluateBlackjackHand(state.dealerCards);
  if (hasLiveHand) {
    while (dealerEval.total < 17) {
      const drawn = drawCard(state, events, true);
      state.dealerCards.push(drawn);
      dealerEval = evaluateBlackjackHand(state.dealerCards);
      events.push(
        createEvent(state, "card_draw", {
          message: `Dealer draws to ${dealerEval.total}.`,
        })
      );
    }
  }

  let anyPayout = false;
  let totalWins = 0;
  let totalBlackjacks = 0;
  let totalPushes = 0;

  for (const seat of state.seats) {
    for (const hand of seat.hands) {
      const ev = evaluateBlackjackHand(hand.cards);
      if (hand.busted || ev.isBust) {
        hand.busted = true;
        hand.outcome = "bust";
        hand.payout = 0;
      } else if (hand.isBlackjack) {
        if (dealerEval.isBlackjack) {
          hand.outcome = "push";
          hand.payout = hand.bet;
          totalPushes += 1;
        } else {
          hand.outcome = "blackjack";
          hand.payout = Math.floor(hand.bet * 2.5);
          totalBlackjacks += 1;
        }
      } else if (dealerEval.isBlackjack) {
        hand.outcome = "lose";
        hand.payout = 0;
      } else if (dealerEval.isBust) {
        hand.outcome = "win";
        hand.payout = hand.bet * 2;
        totalWins += 1;
      } else if (ev.total > dealerEval.total) {
        hand.outcome = "win";
        hand.payout = hand.bet * 2;
        totalWins += 1;
      } else if (ev.total === dealerEval.total) {
        hand.outcome = "push";
        hand.payout = hand.bet;
        totalPushes += 1;
      } else {
        hand.outcome = "lose";
        hand.payout = 0;
      }

      if (hand.payout > 0) {
        seat.chips += hand.payout;
        anyPayout = true;
      }
    }
  }

  if (anyPayout) {
    events.push(
      createEvent(state, "pot_award", {
        message: "Payouts settled.",
      })
    );
  }

  const dealerLabel = dealerEval.isBlackjack
    ? "Blackjack"
    : dealerEval.isBust
      ? `Bust (${dealerEval.total})`
      : `${dealerEval.total}`;

  if (state.seats.length === 1) {
    const seat = state.seats[0];
    const betSum = seat.hands.reduce((sum, h) => sum + h.bet, 0);
    const paySum = seat.hands.reduce((sum, h) => sum + h.payout, 0);
    const delta = paySum - betSum;
    if (totalBlackjacks > 0 && delta > 0) {
      state.statusText = `Blackjack! Dealer ${dealerLabel} — you won +$${delta}.`;
    } else if (delta > 0) {
      state.statusText = `Dealer ${dealerLabel} — you won +$${delta}.`;
    } else if (delta === 0) {
      state.statusText = `Dealer ${dealerLabel} — push, wager returned.`;
    } else {
      state.statusText = `Dealer ${dealerLabel} — house takes $${Math.abs(delta)}.`;
    }
  } else {
    const parts: string[] = [];
    if (totalBlackjacks > 0) parts.push(`${totalBlackjacks} blackjack${totalBlackjacks > 1 ? "s" : ""}`);
    if (totalWins > 0) parts.push(`${totalWins} win${totalWins > 1 ? "s" : ""}`);
    if (totalPushes > 0) parts.push(`${totalPushes} push${totalPushes > 1 ? "es" : ""}`);
    state.statusText =
      parts.length > 0
        ? `Dealer ${dealerLabel} — ${parts.join(", ")}.`
        : `Dealer ${dealerLabel} — house sweeps the table.`;
  }

  state.phase = "payout";
  state.activeSeatIndex = -1;
  events.push(
    createEvent(state, "round_end", {
      message: state.statusText,
      payload: { roundNumber: state.roundNumber, dealerTotal: dealerEval.total },
    })
  );
}

function advanceTurn(state: BlackjackState, events: GameEvent[]): void {
  const next = findNextPlayableTurn(state.seats, Math.max(0, state.activeSeatIndex));
  if (!next) {
    finishDealerAndResolve(state, events);
    return;
  }

  const changedSeat = state.activeSeatIndex !== next.seatIndex;
  state.activeSeatIndex = next.seatIndex;
  state.seats[next.seatIndex].activeHandIndex = next.handIndex;
  const seat = state.seats[next.seatIndex];
  const name = playerName(state, seat.playerId);
  const handSuffix =
    seat.hands.length > 1 ? ` (Hand ${next.handIndex + 1}/${seat.hands.length})` : "";
  state.statusText = `${name}'s turn${handSuffix}.`;

  if (changedSeat) {
    events.push(
      createEvent(state, "turn_change", {
        actorId: seat.playerId,
        message: state.statusText,
      })
    );
  }
}

function dealInitialRound(state: BlackjackState, events: GameEvent[]): void {
  if (state.shoe.length < BLACKJACK_RESHUFFLE_THRESHOLD) {
    reshuffleShoe(state, events);
  }

  const activeSeats = state.seats.filter((s) => !s.eliminated && s.hasBet);
  const dealtMap = new Map<string, Card[]>();
  for (const seat of activeSeats) {
    dealtMap.set(seat.playerId, []);
  }

  state.dealerCards = [];
  state.dealerHoleHidden = true;

  // Round-robin: first card to each player, then dealer upcard
  for (const seat of activeSeats) {
    dealtMap.get(seat.playerId)?.push(drawCard(state, events, true));
  }
  state.dealerCards.push(drawCard(state, events, true));

  // Second card to each player, then dealer hole card (hidden from running count)
  for (const seat of activeSeats) {
    dealtMap.get(seat.playerId)?.push(drawCard(state, events, true));
  }
  state.dealerCards.push(drawCard(state, events, false));

  for (const seat of activeSeats) {
    const cards = dealtMap.get(seat.playerId) ?? [];
    seat.hands = [makeHand(cards, seat.currentBet, false)];
    seat.activeHandIndex = 0;
  }

  state.phase = "playing";
  state.activeSeatIndex = -1;

  events.push(
    createEvent(state, "card_deal", {
      message: `Hand ${state.roundNumber} dealt.`,
      payload: { roundNumber: state.roundNumber },
    })
  );

  advanceTurn(state, events);
}

function computeResult(state: BlackjackState): GameResult {
  const scores: Record<string, number> = {};
  for (const seat of state.seats) {
    scores[seat.playerId] = seat.chips;
  }

  if (state.seats.length === 1) {
    const seat = state.seats[0];
    const delta = seat.chips - seat.startingChips;
    const isWin = delta > 0;
    const isDraw = delta === 0;
    const summary =
      seat.chips <= 0
        ? `Busted out after ${state.roundNumber} hand${state.roundNumber > 1 ? "s" : ""}.`
        : isWin
          ? `Finished up +$${delta.toLocaleString()} with $${seat.chips.toLocaleString()}.`
          : isDraw
            ? `Finished even at $${seat.chips.toLocaleString()}.`
            : `Finished down -$${Math.abs(delta).toLocaleString()} with $${seat.chips.toLocaleString()}.`;

    return {
      winners: isWin ? [seat.playerId] : [],
      isDraw,
      scores,
      summary,
      details: {
        roundsPlayed: state.roundNumber,
        startingChips: state.config.startingChips,
      },
    };
  }

  const maxChips = Math.max(...state.seats.map((s) => s.chips));
  const winners = state.seats
    .filter((s) => s.chips === maxChips)
    .map((s) => s.playerId);
  const isDraw = winners.length > 1;
  const winnerNames = winners.map((id) => playerName(state, id)).join(" & ");
  const summary = isDraw
    ? `Tie between ${winnerNames} at $${maxChips.toLocaleString()}!`
    : `${winnerNames} wins the table with $${maxChips.toLocaleString()}!`;

  return {
    winners,
    isDraw,
    scores,
    summary,
    details: {
      roundsPlayed: state.roundNumber,
      startingChips: state.config.startingChips,
    },
  };
}

function getActivePlayerIds(state: BlackjackState): string[] {
  if (state.phase === "finished") return [];

  if (state.phase === "betting") {
    return state.seats
      .filter((s) => !s.eliminated && !s.hasBet)
      .map((s) => s.playerId);
  }

  if (state.phase === "playing") {
    if (state.activeSeatIndex < 0 || state.activeSeatIndex >= state.seats.length) {
      return [];
    }
    return [state.seats[state.activeSeatIndex].playerId];
  }

  // In payout, let human players advance so AI never skips past the outcome display.
  // If all seats are AI, let the first seat advance so automated simulations complete.
  const humans = state.players.filter((p) => !p.isAI).map((p) => p.id);
  if (humans.length > 0) return humans;
  return state.players.length > 0 ? [state.players[0].id] : [];
}

function getLegalActions(state: BlackjackState, playerId: string): BlackjackAction[] {
  const activeIds = getActivePlayerIds(state);
  if (!activeIds.includes(playerId)) return [];

  if (state.phase === "betting") {
    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.eliminated || seat.hasBet || seat.chips <= 0) return [];

    const minBet = Math.min(BLACKJACK_MIN_BET, seat.chips);
    const amounts = new Set<number>();

    if (seat.chips <= BLACKJACK_MIN_BET) {
      amounts.add(seat.chips);
    } else {
      for (const preset of BLACKJACK_BET_PRESETS) {
        if (preset >= minBet && preset <= seat.chips) {
          amounts.add(preset);
        }
      }
      amounts.add(seat.chips);
    }

    return Array.from(amounts)
      .sort((a, b) => a - b)
      .map((amount) => ({ type: "bet", amount }));
  }

  if (state.phase === "playing") {
    const seat = state.seats[state.activeSeatIndex];
    if (!seat || seat.playerId !== playerId) return [];
    const hand = seat.hands[seat.activeHandIndex];
    if (!hand || hand.stood || hand.busted) return [];

    const actions: BlackjackAction[] = [{ type: "hit" }, { type: "stand" }];

    if (hand.cards.length === 2 && seat.chips >= hand.bet) {
      actions.push({ type: "double" });
      if (
        seat.hands.length < BLACKJACK_MAX_HANDS &&
        cardPointValue(hand.cards[0].rank) === cardPointValue(hand.cards[1].rank)
      ) {
        actions.push({ type: "split" });
      }
    }

    return actions;
  }

  if (state.phase === "payout") {
    return [{ type: "next_round" }];
  }

  return [];
}

function validateAction(
  state: BlackjackState,
  playerId: string,
  action: BlackjackAction
): ValidationResult {
  if (!action || typeof action.type !== "string") {
    return { valid: false, reason: "Invalid action payload." };
  }

  if (state.phase === "finished") {
    return { valid: false, reason: "The game has already finished." };
  }

  const activeIds = getActivePlayerIds(state);
  if (!activeIds.includes(playerId)) {
    return { valid: false, reason: "It is not your turn to act." };
  }

  if (action.type === "bet") {
    if (state.phase !== "betting") {
      return { valid: false, reason: "Bets can only be placed during the betting phase." };
    }
    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.eliminated || seat.hasBet) {
      return { valid: false, reason: "You have already placed a bet or have no chips." };
    }
    const rawAmount = action.amount;
    if (typeof rawAmount !== "number" || !Number.isFinite(rawAmount) || !Number.isInteger(rawAmount)) {
      return { valid: false, reason: "Bet amount must be a whole number." };
    }
    const minBet = Math.min(BLACKJACK_MIN_BET, seat.chips);
    if (rawAmount < minBet) {
      return { valid: false, reason: `Minimum bet is $${minBet}.` };
    }
    if (rawAmount > seat.chips) {
      return { valid: false, reason: "Bet exceeds your available chips." };
    }
    return { valid: true };
  }

  if (action.type === "next_round") {
    if (state.phase !== "payout") {
      return { valid: false, reason: "Cannot start the next round right now." };
    }
    return { valid: true };
  }

  if (
    action.type === "hit" ||
    action.type === "stand" ||
    action.type === "double" ||
    action.type === "split"
  ) {
    if (state.phase !== "playing") {
      return { valid: false, reason: "You can only play your hand during the playing phase." };
    }
    const legal = getLegalActions(state, playerId);
    if (!legal.some((a) => a.type === action.type)) {
      return { valid: false, reason: `Action "${action.type}" is not legal right now.` };
    }
    return { valid: true };
  }

  return { valid: false, reason: "Unknown action type." };
}

function updateBettingStatus(state: BlackjackState): void {
  const waiting = state.seats.filter((s) => !s.eliminated && !s.hasBet);
  if (waiting.length === 0) return;
  if (waiting.length === 1) {
    state.statusText = `Waiting for ${playerName(state, waiting[0].playerId)} to place a bet.`;
  } else {
    state.statusText = `Place your bets — Hand ${state.roundNumber} of ${state.maxRounds}.`;
  }
}

export const engine: GameEngine<
  BlackjackState,
  BlackjackView,
  BlackjackAction,
  BlackjackConfig
> = {
  slug: "blackjack",

  createInitialState(players: SeatConfig[], config?: Partial<BlackjackConfig>, seed?: string) {
    const seated = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .slice(0, 4);

    const rounds = Math.max(
      1,
      Math.floor(Number(config?.rounds ?? DEFAULT_BLACKJACK_CONFIG.rounds) || DEFAULT_BLACKJACK_CONFIG.rounds)
    );
    const startingChips = Math.max(
      BLACKJACK_MIN_BET,
      Math.floor(
        Number(config?.startingChips ?? DEFAULT_BLACKJACK_CONFIG.startingChips) ||
          DEFAULT_BLACKJACK_CONFIG.startingChips
      )
    );

    const resolvedConfig: BlackjackConfig = { rounds, startingChips };
    const baseSeed = seed ?? randomSeed();
    const initialShoe = createShoe(
      BLACKJACK_NUM_DECKS,
      createRng(nextSeed(baseSeed, "shoe:0"))
    );

    const seats: BlackjackSeatState[] = seated.map((p) => ({
      playerId: p.id,
      chips: startingChips,
      startingChips,
      hands: [],
      activeHandIndex: 0,
      hasBet: false,
      currentBet: 0,
      lastBet: Math.min(25, startingChips),
      eliminated: false,
    }));

    const state: BlackjackState = {
      slug: "blackjack",
      players: seated,
      config: resolvedConfig,
      phase: "betting",
      seed: baseSeed,
      shuffleCount: 0,
      shuffledThisRound: true,
      shoe: initialShoe,
      shoeTotal: BLACKJACK_SHOE_TOTAL,
      runningCount: 0,
      dealerCards: [],
      dealerHoleHidden: true,
      seats,
      activeSeatIndex: -1,
      roundNumber: 1,
      maxRounds: rounds,
      turnNumber: 1,
      eventSeq: 0,
      statusText: `Place your bets — Hand 1 of ${rounds}.`,
      result: null,
    };

    const events: GameEvent[] = [
      createEvent(state, "game_start", {
        message: `Blackjack session started (${rounds} hands, $${startingChips} bankroll).`,
      }),
      createEvent(state, "shuffle", {
        message: "Fresh six-deck shoe ready.",
      }),
    ];

    updateBettingStatus(state);
    return { state, events };
  },

  getActivePlayerIds,
  getLegalActions,
  validateAction,

  applyAction(state: BlackjackState, playerId: string, action: BlackjackAction) {
    const check = validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const next = cloneState(state);
    const events: GameEvent[] = [];
    next.turnNumber += 1;

    if (action.type === "bet") {
      const seat = next.seats.find((s) => s.playerId === playerId);
      if (!seat) {
        throw new Error("Seat not found.");
      }

      const amount = action.amount;
      seat.chips -= amount;
      seat.hasBet = true;
      seat.currentBet = amount;
      seat.lastBet = amount;
      next.shuffledThisRound = false;

      events.push(
        createEvent(next, "chip_bet", {
          actorId: playerId,
          message: `${playerName(next, playerId)} bets $${amount}.`,
          payload: { amount },
        })
      );

      const allBet = next.seats
        .filter((s) => !s.eliminated)
        .every((s) => s.hasBet);

      if (allBet) {
        dealInitialRound(next, events);
      } else {
        updateBettingStatus(next);
      }

      return { state: next, events };
    }

    if (action.type === "next_round") {
      const anyAlive = next.seats.some((s) => s.chips > 0);
      if (next.roundNumber < next.maxRounds && anyAlive) {
        next.roundNumber += 1;
        next.phase = "betting";
        next.dealerCards = [];
        next.dealerHoleHidden = true;
        next.activeSeatIndex = -1;
        next.shuffledThisRound = false;

        for (const seat of next.seats) {
          seat.hands = [];
          seat.activeHandIndex = 0;
          seat.hasBet = false;
          seat.currentBet = 0;
          seat.eliminated = seat.chips <= 0;
        }

        if (next.shoe.length < BLACKJACK_RESHUFFLE_THRESHOLD) {
          reshuffleShoe(next, events);
        }

        updateBettingStatus(next);
        events.push(
          createEvent(next, "info", {
            message: `Hand ${next.roundNumber} of ${next.maxRounds} — place your bets.`,
            payload: { roundNumber: next.roundNumber },
          })
        );
      } else {
        next.phase = "finished";
        next.activeSeatIndex = -1;
        next.result = computeResult(next);
        next.statusText = next.result.summary;
        events.push(
          createEvent(next, "game_over", {
            message: next.result.summary,
          })
        );
      }

      return { state: next, events };
    }

    const seat = next.seats[next.activeSeatIndex];
    const hand = seat?.hands[seat.activeHandIndex];
    if (!seat || !hand) {
      throw new Error("No active hand to play.");
    }
    const name = playerName(next, playerId);

    if (action.type === "hit") {
      const drawn = drawCard(next, events, true);
      hand.cards.push(drawn);
      const ev = evaluateBlackjackHand(hand.cards);
      events.push(
        createEvent(next, "card_draw", {
          actorId: playerId,
          message: `${name} hits (${ev.total}).`,
        })
      );
      if (ev.isBust) {
        hand.busted = true;
        hand.stood = true;
        hand.outcome = "bust";
      } else if (ev.total === 21) {
        hand.stood = true;
      }

      if (hand.stood) {
        advanceTurn(next, events);
      } else {
        const handSuffix =
          seat.hands.length > 1
            ? ` (Hand ${seat.activeHandIndex + 1}/${seat.hands.length})`
            : "";
        next.statusText = `${name}'s turn${handSuffix} — ${ev.soft ? "Soft " : ""}${ev.total}.`;
      }

      return { state: next, events };
    }

    if (action.type === "stand") {
      hand.stood = true;
      const ev = evaluateBlackjackHand(hand.cards);
      events.push(
        createEvent(next, "info", {
          actorId: playerId,
          message: `${name} stands on ${ev.total}.`,
        })
      );
      advanceTurn(next, events);
      return { state: next, events };
    }

    if (action.type === "double") {
      seat.chips -= hand.bet;
      hand.bet *= 2;
      hand.doubled = true;
      events.push(
        createEvent(next, "chip_bet", {
          actorId: playerId,
          message: `${name} doubles down to $${hand.bet}.`,
          payload: { amount: hand.bet },
        })
      );

      const drawn = drawCard(next, events, true);
      hand.cards.push(drawn);
      const ev = evaluateBlackjackHand(hand.cards);
      hand.busted = ev.isBust;
      hand.stood = true;
      if (ev.isBust) {
        hand.outcome = "bust";
      }

      events.push(
        createEvent(next, "card_draw", {
          actorId: playerId,
          message: `${name} draws one card (${ev.total}).`,
        })
      );

      advanceTurn(next, events);
      return { state: next, events };
    }

    // Split
    const [firstCard, secondCard] = hand.cards;
    seat.chips -= hand.bet;
    events.push(
      createEvent(next, "chip_bet", {
        actorId: playerId,
        message: `${name} splits for $${hand.bet}.`,
        payload: { amount: hand.bet },
      })
    );

    const drawOne = drawCard(next, events, true);
    const drawTwo = drawCard(next, events, true);
    const leftHand = makeHand([firstCard, drawOne], hand.bet, true);
    const rightHand = makeHand([secondCard, drawTwo], hand.bet, true);

    seat.hands.splice(seat.activeHandIndex, 1, leftHand, rightHand);
    events.push(
      createEvent(next, "card_deal", {
        actorId: playerId,
        message: `${name} receives split cards.`,
      })
    );

    advanceTurn(next, events);
    return { state: next, events };
  },

  sanitizeState(state: BlackjackState): BlackjackView {
    const hideHole = state.dealerHoleHidden && state.dealerCards.length >= 2;
    const dealerCards: (Card | null)[] = hideHole
      ? [state.dealerCards[0], null]
      : [...state.dealerCards];

    let dealerTotal = 0;
    let dealerSoft = false;
    let dealerIsBlackjack = false;
    let dealerIsBust = false;

    if (hideHole) {
      const upEval = evaluateBlackjackHand([state.dealerCards[0]]);
      dealerTotal = upEval.total;
      dealerSoft = upEval.soft;
    } else if (state.dealerCards.length > 0) {
      const fullEval = evaluateBlackjackHand(state.dealerCards);
      dealerTotal = fullEval.total;
      dealerSoft = fullEval.soft;
      dealerIsBlackjack = fullEval.isBlackjack;
      dealerIsBust = fullEval.isBust;
    }

    const activeIds = getActivePlayerIds(state);
    const playerById = new Map<string, SeatConfig>(
      state.players.map((p) => [p.id, p])
    );

    const seats: BlackjackSeatView[] = state.seats.map((seat) => {
      const player = playerById.get(seat.playerId) ?? {
        id: seat.playerId,
        name: "Player",
        seatIndex: 0,
        avatarColor: "#3b82f6",
        isAI: false,
      };

      const hands: BlackjackHandView[] = seat.hands.map((hand) => {
        const ev = evaluateBlackjackHand(hand.cards);
        return {
          ...hand,
          cards: [...hand.cards],
          total: ev.total,
          soft: ev.soft,
        };
      });

      const totalBet =
        hands.length > 0
          ? hands.reduce((sum, h) => sum + h.bet, 0)
          : seat.currentBet;
      const totalPayout = hands.reduce((sum, h) => sum + h.payout, 0);
      const netRoundDelta =
        state.phase === "payout" || state.phase === "finished"
          ? totalPayout - totalBet
          : 0;

      return {
        player: { ...player },
        playerId: seat.playerId,
        chips: seat.chips,
        startingChips: seat.startingChips,
        hands,
        activeHandIndex: seat.activeHandIndex,
        hasBet: seat.hasBet,
        currentBet: seat.currentBet,
        lastBet: seat.lastBet,
        eliminated: seat.eliminated,
        isActive: activeIds.includes(seat.playerId),
        totalBet,
        totalPayout,
        netRoundDelta,
      };
    });

    const decksRemaining = Math.max(0.5, state.shoe.length / 52);
    const trueCount = Math.round((state.runningCount / decksRemaining) * 10) / 10;

    const scores: Record<string, number> = {};
    for (const seat of state.seats) {
      scores[seat.playerId] = seat.chips;
    }

    return {
      slug: "blackjack",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds: activeIds,
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result
        ? {
            ...state.result,
            winners: [...state.result.winners],
            scores: { ...state.result.scores },
          }
        : null,
      scores,
      dealerCards,
      dealerHoleHidden: hideHole,
      dealerTotal,
      dealerSoft,
      dealerIsBlackjack,
      dealerIsBust,
      seats,
      activeSeatIndex: state.activeSeatIndex,
      roundNumber: state.roundNumber,
      maxRounds: state.maxRounds,
      shoeRemaining: state.shoe.length,
      shoeTotal: state.shoeTotal,
      runningCount: state.runningCount,
      trueCount,
      minBet: BLACKJACK_MIN_BET,
      betPresets: BLACKJACK_BET_PRESETS,
      shuffleCount: state.shuffleCount,
      shuffledThisRound: state.shuffledThisRound,
      startingChips: state.config.startingChips,
    };
  },

  getResult(state: BlackjackState): GameResult | null {
    if (state.phase !== "finished") return null;
    return state.result ?? computeResult(state);
  },
};
