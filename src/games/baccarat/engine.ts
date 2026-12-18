import { createShoe, type Card } from "@/lib/game-engine/cards";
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
  BACCARAT_BET_PRESETS,
  BACCARAT_MIN_BET,
  BACCARAT_NUM_DECKS,
  BACCARAT_RESHUFFLE_THRESHOLD,
  BACCARAT_SHOE_TOTAL,
  BACCARAT_SIDES,
  DEFAULT_BACCARAT_CONFIG,
  type BaccaratAction,
  type BaccaratConfig,
  type BaccaratSeatState,
  type BaccaratSeatView,
  type BaccaratSide,
  type BaccaratState,
  type BaccaratView,
} from "./types";

export function baccaratCardValue(card: Card): number {
  if (card.rank === "A") return 1;
  if (
    card.rank === "10" ||
    card.rank === "J" ||
    card.rank === "Q" ||
    card.rank === "K"
  ) {
    return 0;
  }
  return Number(card.rank);
}

export function baccaratTotal(cards: readonly Card[]): number {
  let sum = 0;
  for (const card of cards) {
    sum += baccaratCardValue(card);
  }
  return sum % 10;
}

function isBaccaratSide(value: unknown): value is BaccaratSide {
  return value === "player" || value === "banker" || value === "tie";
}

function shouldBankerDraw(
  bankerInitialTotal: number,
  playerThirdValue: number | null
): boolean {
  if (playerThirdValue === null) {
    return bankerInitialTotal <= 5;
  }
  if (bankerInitialTotal <= 2) return true;
  if (bankerInitialTotal === 3) return playerThirdValue !== 8;
  if (bankerInitialTotal === 4) {
    return playerThirdValue >= 2 && playerThirdValue <= 7;
  }
  if (bankerInitialTotal === 5) {
    return playerThirdValue >= 4 && playerThirdValue <= 7;
  }
  if (bankerInitialTotal === 6) {
    return playerThirdValue === 6 || playerThirdValue === 7;
  }
  return false;
}

function createEvent(
  state: BaccaratState,
  type: GameEventType,
  opts: Partial<Omit<GameEvent, "id" | "type" | "timestamp">> = {}
): GameEvent {
  state.eventSeq += 1;
  return {
    id: `bac_r${state.roundNumber}_t${state.turnNumber}_${state.eventSeq}`,
    type,
    timestamp: state.eventSeq,
    ...opts,
  };
}

function cloneState(state: BaccaratState): BaccaratState {
  return {
    ...state,
    config: { ...state.config },
    players: state.players.map((p) => ({ ...p })),
    shoe: [...state.shoe],
    playerCards: [...state.playerCards],
    bankerCards: [...state.bankerCards],
    roadHistory: state.roadHistory.map((entry) => ({ ...entry })),
    seats: state.seats.map((seat) => ({ ...seat })),
    result: state.result
      ? {
          ...state.result,
          winners: [...state.result.winners],
          scores: { ...state.result.scores },
          details: state.result.details
            ? { ...state.result.details }
            : undefined,
        }
      : null,
  };
}

function playerName(state: BaccaratState, playerId: string): string {
  return state.players.find((p) => p.id === playerId)?.name ?? "Player";
}

function sideLabel(side: BaccaratSide): string {
  if (side === "player") return "Player";
  if (side === "banker") return "Banker";
  return "Tie";
}

function reshuffleShoe(state: BaccaratState, events: GameEvent[]): void {
  state.shuffleCount += 1;
  const rng = createRng(nextSeed(state.seed, `shoe:${state.shuffleCount}`));
  state.shoe = createShoe(BACCARAT_NUM_DECKS, rng);
  state.shoeTotal = BACCARAT_SHOE_TOTAL;
  state.shuffledThisRound = true;
  events.push(
    createEvent(state, "shuffle", {
      message: "Eight-deck shoe reshuffled.",
      payload: {
        shuffleCount: state.shuffleCount,
        shoeRemaining: state.shoe.length,
      },
    })
  );
}

function drawCard(state: BaccaratState, events: GameEvent[]): Card {
  if (state.shoe.length === 0) {
    reshuffleShoe(state, events);
  }
  const card = state.shoe.shift();
  if (!card) {
    throw new Error("Baccarat shoe unexpectedly empty after reshuffle.");
  }
  return card;
}

function updateBettingStatus(state: BaccaratState): void {
  const waiting = state.seats.filter((s) => !s.eliminated && !s.hasBet);
  if (waiting.length === 0) return;
  if (waiting.length === 1) {
    state.statusText = `Waiting for ${playerName(state, waiting[0].playerId)} to place a wager.`;
  } else {
    state.statusText = `Place your wagers — Coup ${state.roundNumber} of ${state.maxRounds}.`;
  }
}

function computePayout(
  betSide: BaccaratSide,
  amount: number,
  winner: BaccaratSide
): number {
  if (betSide === "player" && winner === "player") {
    return amount * 2;
  }
  if (betSide === "banker" && winner === "banker") {
    return amount + Math.floor(amount * 0.95);
  }
  if (betSide === "tie" && winner === "tie") {
    return amount * 9;
  }
  if ((betSide === "player" || betSide === "banker") && winner === "tie") {
    return amount;
  }
  return 0;
}

function dealAndResolveCoup(state: BaccaratState, events: GameEvent[]): void {
  if (state.shoe.length < BACCARAT_RESHUFFLE_THRESHOLD) {
    reshuffleShoe(state, events);
  }

  // Alternating initial deal: Player 1, Banker 1, Player 2, Banker 2
  const p1 = drawCard(state, events);
  const b1 = drawCard(state, events);
  const p2 = drawCard(state, events);
  const b2 = drawCard(state, events);

  state.playerCards = [p1, p2];
  state.bankerCards = [b1, b2];
  state.playerDrewThird = false;
  state.bankerDrewThird = false;

  let pTotal = baccaratTotal(state.playerCards);
  let bTotal = baccaratTotal(state.bankerCards);

  events.push(
    createEvent(state, "card_deal", {
      message: `Coup ${state.roundNumber} dealt — Player ${pTotal}, Banker ${bTotal}.`,
      payload: {
        roundNumber: state.roundNumber,
        playerTotal: pTotal,
        bankerTotal: bTotal,
      },
    })
  );

  const isNatural = pTotal >= 8 || bTotal >= 8;
  state.isNatural = isNatural;

  if (!isNatural) {
    let playerThirdValue: number | null = null;
    if (pTotal <= 5) {
      const p3 = drawCard(state, events);
      state.playerCards.push(p3);
      state.playerDrewThird = true;
      playerThirdValue = baccaratCardValue(p3);
      pTotal = baccaratTotal(state.playerCards);
      events.push(
        createEvent(state, "card_draw", {
          message: `Player draws a third card (${pTotal}).`,
          payload: { side: "player", total: pTotal },
        })
      );
    }

    if (shouldBankerDraw(bTotal, playerThirdValue)) {
      const b3 = drawCard(state, events);
      state.bankerCards.push(b3);
      state.bankerDrewThird = true;
      bTotal = baccaratTotal(state.bankerCards);
      events.push(
        createEvent(state, "card_draw", {
          message: `Banker draws a third card (${bTotal}).`,
          payload: { side: "banker", total: bTotal },
        })
      );
    }
  }

  const winner: BaccaratSide =
    pTotal > bTotal ? "player" : bTotal > pTotal ? "banker" : "tie";
  state.winner = winner;

  state.roadHistory.push({
    round: state.roundNumber,
    winner,
    playerTotal: pTotal,
    bankerTotal: bTotal,
    isNatural,
  });

  let anyPayout = false;
  for (const seat of state.seats) {
    if (!seat.hasBet || !seat.betSide || seat.betAmount <= 0) {
      seat.payout = 0;
      seat.netDelta = 0;
      seat.outcome = null;
      continue;
    }

    const payout = computePayout(seat.betSide, seat.betAmount, winner);
    seat.payout = payout;
    seat.netDelta = payout - seat.betAmount;
    seat.chips += payout;

    if (seat.betSide === winner) {
      seat.outcome = "win";
    } else if (winner === "tie") {
      seat.outcome = "push";
    } else {
      seat.outcome = "lose";
    }

    if (payout > 0) {
      anyPayout = true;
    }
  }

  if (anyPayout) {
    events.push(
      createEvent(state, "pot_award", {
        message: "Payouts settled.",
        payload: { winner },
      })
    );
  }

  const naturalSuffix = isNatural ? " (Natural)" : "";
  const headline =
    winner === "player"
      ? `Player wins ${pTotal}–${bTotal}${naturalSuffix}.`
      : winner === "banker"
        ? `Banker wins ${bTotal}–${pTotal}${naturalSuffix}.`
        : `Tie at ${pTotal}–${bTotal}${naturalSuffix} — Player & Banker push.`;

  state.statusText = headline;
  state.phase = "payout";

  events.push(
    createEvent(state, "round_end", {
      message: headline,
      payload: {
        roundNumber: state.roundNumber,
        winner,
        playerTotal: pTotal,
        bankerTotal: bTotal,
        isNatural,
      },
    })
  );
}

function computeResult(state: BaccaratState): GameResult {
  const scores: Record<string, number> = {};
  for (const seat of state.seats) {
    scores[seat.playerId] = seat.chips;
  }

  const maxChips = Math.max(...state.seats.map((s) => s.chips));

  if (state.seats.length === 1) {
    const seat = state.seats[0];
    const delta = seat.chips - seat.startingChips;
    const isWin = delta > 0;
    const isDraw = delta === 0;
    const coupWord = state.roundNumber === 1 ? "coup" : "coups";
    const summary =
      seat.chips <= 0
        ? `Busted out after ${state.roundNumber} ${coupWord}.`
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

  const winners = state.seats
    .filter((s) => s.chips === maxChips)
    .map((s) => s.playerId);
  const isDraw = winners.length > 1;
  const winnerNames = winners.map((id) => playerName(state, id)).join(" & ");
  const summary = isDraw
    ? `Tie between ${winnerNames} at $${maxChips.toLocaleString()}!`
    : `${winnerNames} wins the salon with $${maxChips.toLocaleString()}!`;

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

function getActivePlayerIds(state: BaccaratState): string[] {
  if (state.phase === "finished") return [];

  if (state.phase === "betting") {
    return state.seats
      .filter((s) => !s.eliminated && !s.hasBet)
      .map((s) => s.playerId);
  }

  // In payout, let human players advance so AI never skips past the outcome display.
  // If all seats are AI, let the first seat advance so automated simulations complete.
  const humans = state.players.filter((p) => !p.isAI).map((p) => p.id);
  if (humans.length > 0) return humans;
  return state.players.length > 0 ? [state.players[0].id] : [];
}

function getLegalActions(
  state: BaccaratState,
  playerId: string
): BaccaratAction[] {
  const activeIds = getActivePlayerIds(state);
  if (!activeIds.includes(playerId)) return [];

  if (state.phase === "betting") {
    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.eliminated || seat.hasBet || seat.chips <= 0) return [];

    const minBet = Math.min(BACCARAT_MIN_BET, seat.chips);
    const amounts = new Set<number>();

    if (seat.chips <= BACCARAT_MIN_BET) {
      amounts.add(seat.chips);
    } else {
      for (const preset of BACCARAT_BET_PRESETS) {
        if (preset >= minBet && preset <= seat.chips) {
          amounts.add(preset);
        }
      }
      amounts.add(seat.chips);
    }

    const sortedAmounts = Array.from(amounts).sort((a, b) => a - b);
    const actions: BaccaratAction[] = [];
    for (const side of BACCARAT_SIDES) {
      for (const amount of sortedAmounts) {
        actions.push({ type: "bet", side, amount });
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
  state: BaccaratState,
  playerId: string,
  action: BaccaratAction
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
      return {
        valid: false,
        reason: "Wagers can only be placed during the betting phase.",
      };
    }

    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.eliminated || seat.hasBet || seat.chips <= 0) {
      return {
        valid: false,
        reason: "You have already placed a wager or have no chips.",
      };
    }

    if (!isBaccaratSide(action.side)) {
      return {
        valid: false,
        reason: "Wager side must be player, banker, or tie.",
      };
    }

    const rawAmount = action.amount;
    if (
      typeof rawAmount !== "number" ||
      !Number.isFinite(rawAmount) ||
      !Number.isInteger(rawAmount)
    ) {
      return { valid: false, reason: "Bet amount must be a whole number." };
    }

    const minBet = Math.min(BACCARAT_MIN_BET, seat.chips);
    if (rawAmount < 1 || rawAmount < minBet) {
      return { valid: false, reason: `Minimum bet is $${minBet}.` };
    }
    if (rawAmount > seat.chips) {
      return { valid: false, reason: "Bet exceeds your available chips." };
    }

    return { valid: true };
  }

  if (action.type === "next_round") {
    if (state.phase !== "payout") {
      return {
        valid: false,
        reason: "Cannot start the next coup right now.",
      };
    }
    return { valid: true };
  }

  return { valid: false, reason: "Unknown action type." };
}

export const engine: GameEngine<
  BaccaratState,
  BaccaratView,
  BaccaratAction,
  BaccaratConfig
> = {
  slug: "baccarat",

  createInitialState(
    players: SeatConfig[],
    config?: Partial<BaccaratConfig>,
    seed?: string
  ) {
    const seated = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .slice(0, 4);

    const rounds = Math.max(
      1,
      Math.floor(
        Number(config?.rounds ?? DEFAULT_BACCARAT_CONFIG.rounds) ||
          DEFAULT_BACCARAT_CONFIG.rounds
      )
    );
    const startingChips = Math.max(
      1,
      Math.floor(
        Number(config?.startingChips ?? DEFAULT_BACCARAT_CONFIG.startingChips) ||
          DEFAULT_BACCARAT_CONFIG.startingChips
      )
    );

    const resolvedConfig: BaccaratConfig = { rounds, startingChips };
    const baseSeed = seed ?? randomSeed();
    const initialShoe = createShoe(
      BACCARAT_NUM_DECKS,
      createRng(nextSeed(baseSeed, "shoe:0"))
    );

    const defaultWager = Math.min(
      50,
      Math.max(Math.min(BACCARAT_MIN_BET, startingChips), startingChips)
    );

    const seats: BaccaratSeatState[] = seated.map((p) => ({
      playerId: p.id,
      chips: startingChips,
      startingChips,
      hasBet: false,
      betSide: null,
      betAmount: 0,
      payout: 0,
      netDelta: 0,
      outcome: null,
      lastSide: "banker",
      lastBet: defaultWager,
      eliminated: false,
    }));

    const state: BaccaratState = {
      slug: "baccarat",
      players: seated,
      config: resolvedConfig,
      phase: "betting",
      seed: baseSeed,
      shuffleCount: 0,
      shuffledThisRound: true,
      shoe: initialShoe,
      shoeTotal: BACCARAT_SHOE_TOTAL,
      playerCards: [],
      bankerCards: [],
      winner: null,
      isNatural: false,
      playerDrewThird: false,
      bankerDrewThird: false,
      roadHistory: [],
      seats,
      roundNumber: 1,
      maxRounds: rounds,
      turnNumber: 1,
      eventSeq: 0,
      statusText: `Place your wagers — Coup 1 of ${rounds}.`,
      result: null,
    };

    const events: GameEvent[] = [
      createEvent(state, "game_start", {
        message: `Baccarat session started (${rounds} coups, $${startingChips.toLocaleString()} bankroll).`,
      }),
      createEvent(state, "shuffle", {
        message: "Fresh eight-deck shoe ready.",
        payload: { shoeRemaining: initialShoe.length },
      }),
    ];

    updateBettingStatus(state);
    return { state, events };
  },

  getActivePlayerIds,
  getLegalActions,
  validateAction,

  applyAction(
    state: BaccaratState,
    playerId: string,
    action: BaccaratAction
  ) {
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

      const { side, amount } = action;
      seat.chips -= amount;
      seat.hasBet = true;
      seat.betSide = side;
      seat.betAmount = amount;
      seat.payout = 0;
      seat.netDelta = 0;
      seat.outcome = null;
      seat.lastSide = side;
      seat.lastBet = amount;
      next.shuffledThisRound = false;

      events.push(
        createEvent(next, "chip_bet", {
          actorId: playerId,
          message: `${playerName(next, playerId)} bets $${amount.toLocaleString()} on ${sideLabel(side)}.`,
          payload: { side, amount },
        })
      );

      const allBet = next.seats
        .filter((s) => !s.eliminated)
        .every((s) => s.hasBet);

      if (allBet) {
        dealAndResolveCoup(next, events);
      } else {
        updateBettingStatus(next);
      }

      return { state: next, events };
    }

    // next_round
    const anyAlive = next.seats.some((s) => s.chips > 0);
    if (next.roundNumber < next.maxRounds && anyAlive) {
      next.roundNumber += 1;
      next.phase = "betting";
      next.playerCards = [];
      next.bankerCards = [];
      next.winner = null;
      next.isNatural = false;
      next.playerDrewThird = false;
      next.bankerDrewThird = false;
      next.shuffledThisRound = false;

      for (const seat of next.seats) {
        seat.hasBet = false;
        seat.betSide = null;
        seat.betAmount = 0;
        seat.payout = 0;
        seat.netDelta = 0;
        seat.outcome = null;
        seat.eliminated = seat.chips <= 0;
      }

      if (next.shoe.length < BACCARAT_RESHUFFLE_THRESHOLD) {
        reshuffleShoe(next, events);
      }

      updateBettingStatus(next);
      events.push(
        createEvent(next, "info", {
          message: `Coup ${next.roundNumber} of ${next.maxRounds} — place your wagers.`,
          payload: { roundNumber: next.roundNumber },
        })
      );
    } else {
      next.phase = "finished";
      next.result = computeResult(next);
      next.statusText = next.result.summary;
      events.push(
        createEvent(next, "game_over", {
          message: next.result.summary,
        })
      );
    }

    return { state: next, events };
  },

  sanitizeState(state: BaccaratState): BaccaratView {
    const activeIds = getActivePlayerIds(state);
    const playerById = new Map<string, SeatConfig>(
      state.players.map((p) => [p.id, p])
    );

    const seats: BaccaratSeatView[] = state.seats.map((seat) => {
      const player = playerById.get(seat.playerId) ?? {
        id: seat.playerId,
        name: "Player",
        seatIndex: 0,
        avatarColor: "#d9ab4e",
        isAI: false,
      };

      return {
        ...seat,
        player: { ...player },
        isActive: activeIds.includes(seat.playerId),
      };
    });

    const scores: Record<string, number> = {};
    for (const seat of state.seats) {
      scores[seat.playerId] = seat.chips;
    }

    return {
      slug: "baccarat",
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
            details: state.result.details
              ? { ...state.result.details }
              : undefined,
          }
        : null,
      scores,
      playerCards: [...state.playerCards],
      bankerCards: [...state.bankerCards],
      playerTotal: baccaratTotal(state.playerCards),
      bankerTotal: baccaratTotal(state.bankerCards),
      winner: state.winner,
      isNatural: state.isNatural,
      playerDrewThird: state.playerDrewThird,
      bankerDrewThird: state.bankerDrewThird,
      roadHistory: state.roadHistory.map((entry) => ({ ...entry })),
      seats,
      roundNumber: state.roundNumber,
      maxRounds: state.maxRounds,
      shoeRemaining: state.shoe.length,
      shoeTotal: state.shoeTotal,
      minBet: BACCARAT_MIN_BET,
      betPresets: BACCARAT_BET_PRESETS,
      shuffleCount: state.shuffleCount,
      shuffledThisRound: state.shuffledThisRound,
      startingChips: state.config.startingChips,
    };
  },

  getResult(state: BaccaratState): GameResult | null {
    if (state.phase !== "finished") return null;
    return state.result ?? computeResult(state);
  },
};
