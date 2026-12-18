import {
  cardLabel,
  createDeck,
  RANK_ORDER_ACE_HIGH,
  type Card,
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
import {
  DEFAULT_MAX_BATTLES,
  TOTAL_DECK_CARDS,
  WAR_FACE_DOWN_COUNT,
  type WarAction,
  type WarBattleRecord,
  type WarConfig,
  type WarPlayerView,
  type WarState,
  type WarView,
} from "./types";

function resolveMaxBattles(config?: Partial<WarConfig>): number {
  const raw = config?.maxBattles;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 1) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_BATTLES;
}

function buildResult(
  players: readonly SeatConfig[],
  deck0Count: number,
  deck1Count: number,
  battleNumber: number,
  reason: "empty" | "limit" | "double_empty"
): GameResult {
  const [p0, p1] = players;
  if (reason === "double_empty") {
    const half = TOTAL_DECK_CARDS / 2;
    return {
      winners: [],
      isDraw: true,
      scores: { [p0.id]: half, [p1.id]: half },
      summary: `Mutual exhaustion! Tied ${half}–${half} after ${battleNumber} battles.`,
      details: { battleNumber, reason },
    };
  }

  const scores: Record<string, number> = {
    [p0.id]: deck0Count,
    [p1.id]: deck1Count,
  };

  if (deck0Count === deck1Count) {
    return {
      winners: [],
      isDraw: true,
      scores,
      summary: `Deadlock! Tied ${deck0Count}–${deck1Count} after ${battleNumber} battles.`,
      details: { battleNumber, reason },
    };
  }

  const winner = deck0Count > deck1Count ? p0 : p1;
  const high = Math.max(deck0Count, deck1Count);
  const low = Math.min(deck0Count, deck1Count);
  const battleWord = battleNumber === 1 ? "battle" : "battles";

  const summary =
    reason === "empty"
      ? `${winner.name} captured all ${TOTAL_DECK_CARDS} cards in ${battleNumber} ${battleWord}!`
      : `${winner.name} wins ${high}–${low} after ${battleNumber} ${battleWord}!`;

  return {
    winners: [winner.id],
    isDraw: false,
    scores,
    summary,
    details: { battleNumber, reason },
  };
}

function warHeading(depth: number): string {
  if (depth <= 1) return "WAR!";
  if (depth === 2) return "DOUBLE WAR!";
  if (depth === 3) return "TRIPLE WAR!";
  return `${depth}× WAR!`;
}

function getActiveIds(state: WarState): string[] {
  if (state.phase === "finished" || state.result !== null) {
    return [];
  }
  return state.players
    .map((p) => p.id)
    .filter((id) => !state.committedPlayerIds.includes(id));
}

function validateWarAction(
  state: WarState,
  playerId: string,
  action: WarAction
): ValidationResult {
  if (state.phase === "finished" || state.result !== null) {
    return { valid: false, reason: "The game has already finished." };
  }
  if (!state.players.some((p) => p.id === playerId)) {
    return { valid: false, reason: "Player is not seated in this game." };
  }
  if (action.type !== "flip") {
    return { valid: false, reason: "Invalid action. Only 'flip' is allowed." };
  }
  if (state.committedPlayerIds.includes(playerId)) {
    return { valid: false, reason: "You have already flipped for this battle." };
  }
  return { valid: true };
}

function resolveClash(
  state: WarState,
  events: GameEvent[]
): WarState {
  const [p0, p1] = state.players;
  const deck0: Card[] = [...state.decks[0]];
  const deck1: Card[] = [...state.decks[1]];
  const pot: Card[] = [...state.warPot];
  const wasWar = state.phase === "war";
  const nextBattleNumber = state.battleNumber + 1;

  // Handle running out of cards (either during a war or defensively in a normal clash)
  if (deck0.length === 0 || deck1.length === 0) {
    if (deck0.length === 0 && deck1.length === 0) {
      const potSize = pot.length;
      const result = buildResult(state.players, 0, 0, nextBattleNumber, "double_empty");
      const lastBattle: WarBattleRecord = {
        p0Card: null,
        p1Card: null,
        p0FaceDownCount: 0,
        p1FaceDownCount: 0,
        potSize,
        winnerId: null,
        wasWar,
        warDepth: state.warDepth,
        battleNumber: nextBattleNumber,
      };
      events.push(
        makeEvent("game_over", {
          message: result.summary,
          payload: { isDraw: true, battleNumber: nextBattleNumber },
        })
      );
      return {
        ...state,
        decks: [[], []],
        warPot: [],
        phase: "finished",
        committedPlayerIds: [],
        battleNumber: nextBattleNumber,
        warDepth: 0,
        lastBattle,
        statusText: result.summary,
        result,
      };
    }

    const winnerIdx: 0 | 1 = deck0.length === 0 ? 1 : 0;
    const loserIdx: 0 | 1 = winnerIdx === 0 ? 1 : 0;
    const winner = state.players[winnerIdx];
    const loser = state.players[loserIdx];
    const potSize = pot.length;
    const shuffledPot = shuffleArray(
      pot,
      createRng(nextSeed(state.seed, `pot:${nextBattleNumber}`))
    );
    if (winnerIdx === 0) {
      deck0.push(...shuffledPot);
    } else {
      deck1.push(...shuffledPot);
    }

    const result = buildResult(
      state.players,
      deck0.length,
      deck1.length,
      nextBattleNumber,
      "empty"
    );
    const lastBattle: WarBattleRecord = {
      p0Card: null,
      p1Card: null,
      p0FaceDownCount: 0,
      p1FaceDownCount: 0,
      potSize,
      winnerId: winner.id,
      wasWar,
      warDepth: state.warDepth,
      battleNumber: nextBattleNumber,
    };

    if (potSize > 0) {
      events.push(
        makeEvent("pot_award", {
          actorId: winner.id,
          message: `${loser.name} is out of cards — ${winner.name} claims the ${potSize}-card pot!`,
          payload: { winnerId: winner.id, potSize, battleNumber: nextBattleNumber },
        })
      );
    }
    events.push(
      makeEvent("game_over", {
        actorId: winner.id,
        message: result.summary,
        payload: { winners: result.winners, battleNumber: nextBattleNumber },
      })
    );

    return {
      ...state,
      decks: [deck0, deck1],
      warPot: [],
      phase: "finished",
      committedPlayerIds: [],
      battleNumber: nextBattleNumber,
      warDepth: 0,
      lastBattle,
      statusText: result.summary,
      result,
    };
  }

  // Draw face-down war stakes (keeping at least 1 card for the face-up flip)
  let p0FaceDownCount = 0;
  let p1FaceDownCount = 0;
  if (wasWar) {
    p0FaceDownCount = Math.min(WAR_FACE_DOWN_COUNT, deck0.length - 1);
    p1FaceDownCount = Math.min(WAR_FACE_DOWN_COUNT, deck1.length - 1);
    if (p0FaceDownCount > 0) {
      pot.push(...deck0.splice(0, p0FaceDownCount));
    }
    if (p1FaceDownCount > 0) {
      pot.push(...deck1.splice(0, p1FaceDownCount));
    }
  }

  // Flip top card face up
  const p0Card = deck0.shift()!;
  const p1Card = deck1.shift()!;
  pot.push(p0Card, p1Card);

  const potSize = pot.length;
  const val0 = RANK_ORDER_ACE_HIGH[p0Card.rank];
  const val1 = RANK_ORDER_ACE_HIGH[p1Card.rank];

  events.push(
    makeEvent("card_flip", {
      message: `${p0.name} flipped ${cardLabel(p0Card)} vs ${p1.name}'s ${cardLabel(p1Card)}.`,
      payload: {
        p0Card,
        p1Card,
        p0FaceDownCount,
        p1FaceDownCount,
        potSize,
        wasWar,
        battleNumber: nextBattleNumber,
      },
    })
  );

  // Tie -> trigger (or escalate) WAR
  if (val0 === val1) {
    const nextWarDepth = state.warDepth + 1;
    const nextWarsFought = wasWar ? state.warsFought : state.warsFought + 1;
    const heading = warHeading(nextWarDepth);
    const statusText = `${heading} Both flipped ${p0Card.rank} — ${potSize} cards in the pot!`;

    const lastBattle: WarBattleRecord = {
      p0Card,
      p1Card,
      p0FaceDownCount,
      p1FaceDownCount,
      potSize,
      winnerId: null,
      wasWar,
      warDepth: nextWarDepth,
      battleNumber: nextBattleNumber,
    };

    events.push(
      makeEvent("check", {
        message: statusText,
        payload: {
          rank: p0Card.rank,
          warDepth: nextWarDepth,
          potSize,
          battleNumber: nextBattleNumber,
        },
      })
    );

    return {
      ...state,
      decks: [deck0, deck1],
      warPot: pot,
      phase: "war",
      committedPlayerIds: [],
      battleNumber: nextBattleNumber,
      warDepth: nextWarDepth,
      warsFought: nextWarsFought,
      lastBattle,
      statusText,
    };
  }

  // Winner takes the pot (deterministically shuffled to prevent infinite cycles)
  const winnerIdx: 0 | 1 = val0 > val1 ? 0 : 1;
  const winner = state.players[winnerIdx];
  const winnerCard = winnerIdx === 0 ? p0Card : p1Card;
  const loserCard = winnerIdx === 0 ? p1Card : p0Card;

  const shuffledPot = shuffleArray(
    pot,
    createRng(nextSeed(state.seed, `pot:${nextBattleNumber}`))
  );
  if (winnerIdx === 0) {
    deck0.push(...shuffledPot);
  } else {
    deck1.push(...shuffledPot);
  }

  const lastBattle: WarBattleRecord = {
    p0Card,
    p1Card,
    p0FaceDownCount,
    p1FaceDownCount,
    potSize,
    winnerId: winner.id,
    wasWar,
    warDepth: state.warDepth,
    battleNumber: nextBattleNumber,
  };

  const awardMessage = wasWar
    ? `${winner.name} wins the WAR (${cardLabel(winnerCard)} beats ${cardLabel(loserCard)}) and claims ${potSize} cards!`
    : `${winner.name} wins with ${cardLabel(winnerCard)} over ${cardLabel(loserCard)} (+${potSize} cards).`;

  events.push(
    makeEvent("pot_award", {
      actorId: winner.id,
      message: awardMessage,
      payload: {
        winnerId: winner.id,
        potSize,
        wasWar,
        battleNumber: nextBattleNumber,
      },
    })
  );

  const outOfCards = deck0.length === 0 || deck1.length === 0;
  const reachedLimit = nextBattleNumber >= state.maxBattles;

  if (outOfCards || reachedLimit) {
    const result = buildResult(
      state.players,
      deck0.length,
      deck1.length,
      nextBattleNumber,
      outOfCards ? "empty" : "limit"
    );
    events.push(
      makeEvent("game_over", {
        actorId: result.winners[0] ?? null,
        message: result.summary,
        payload: {
          winners: result.winners,
          isDraw: result.isDraw,
          battleNumber: nextBattleNumber,
        },
      })
    );
    return {
      ...state,
      decks: [deck0, deck1],
      warPot: [],
      phase: "finished",
      committedPlayerIds: [],
      battleNumber: nextBattleNumber,
      warDepth: 0,
      lastBattle,
      statusText: result.summary,
      result,
    };
  }

  return {
    ...state,
    decks: [deck0, deck1],
    warPot: [],
    phase: "ready",
    committedPlayerIds: [],
    battleNumber: nextBattleNumber,
    warDepth: 0,
    lastBattle,
    statusText: awardMessage,
  };
}

export const engine: GameEngine<WarState, WarView, WarAction, WarConfig> = {
  slug: "war",

  createInitialState(players, config, seed) {
    if (players.length !== 2) {
      throw new Error(`War requires exactly 2 players (received ${players.length}).`);
    }

    const resolvedSeed = seed ?? randomSeed();
    const maxBattles = resolveMaxBattles(config);
    const rng = createRng(nextSeed(resolvedSeed, "deal"));
    const shuffled = shuffleArray(createDeck(), rng);
    const half = TOTAL_DECK_CARDS / 2;
    const deck0 = shuffled.slice(0, half);
    const deck1 = shuffled.slice(half, TOTAL_DECK_CARDS);

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const statusText = "Both decks split 26–26. Flip your top card to battle!";

    const state: WarState = {
      players: seats,
      decks: [deck0, deck1],
      warPot: [],
      phase: "ready",
      committedPlayerIds: [],
      battleNumber: 0,
      maxBattles,
      warDepth: 0,
      warsFought: 0,
      lastBattle: null,
      statusText,
      result: null,
      seed: resolvedSeed,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} vs ${seats[1].name} — War begins!`,
        payload: { maxBattles },
      }),
      makeEvent("shuffle", {
        message: "Shuffling a 52-card deck.",
      }),
      makeEvent("card_deal", {
        message: "Dealt 26 cards to each player.",
        payload: { cardsPerPlayer: half },
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    return getActiveIds(state);
  },

  getLegalActions(state, playerId) {
    if (getActiveIds(state).includes(playerId)) {
      return [{ type: "flip" }];
    }
    return [];
  },

  validateAction(state, playerId, action) {
    return validateWarAction(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validateWarAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const nextCommitted = [...state.committedPlayerIds, playerId];
    const events: GameEvent[] = [];

    if (nextCommitted.length < 2) {
      const actor = state.players.find((p) => p.id === playerId)!;
      const waiting = state.players.find((p) => p.id !== playerId)!;
      const statusText =
        state.phase === "war"
          ? `${actor.name} is ready for WAR — waiting on ${waiting.name}.`
          : `${actor.name} is ready — waiting on ${waiting.name} to flip.`;

      events.push(
        makeEvent("info", {
          actorId: playerId,
          message: `${actor.name} committed a flip.`,
          payload: { playerId },
        })
      );

      return {
        state: {
          ...state,
          committedPlayerIds: nextCommitted,
          statusText,
        },
        events,
      };
    }

    const nextState = resolveClash(state, events);
    return { state: nextState, events };
  },

  sanitizeState(state, viewerId) {
    const [p0, p1] = state.players;
    const players: WarPlayerView[] = state.players.map((p, idx) => ({
      ...p,
      deckCount: state.decks[idx].length,
      hasCommitted: state.committedPlayerIds.includes(p.id),
      seatSlot: (idx === 0 ? 0 : 1) as 0 | 1,
    }));

    const scores = state.result
      ? { ...state.result.scores }
      : {
          [p0.id]: state.decks[0].length,
          [p1.id]: state.decks[1].length,
        };

    return {
      slug: "war",
      players,
      currentPlayerIds: getActiveIds(state),
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.battleNumber,
      result: state.result,
      scores,
      viewerId,
      battleNumber: state.battleNumber,
      maxBattles: state.maxBattles,
      warPotCount: state.warPot.length,
      warDepth: state.warDepth,
      warsFought: state.warsFought,
      committedPlayerIds: [...state.committedPlayerIds],
      lastBattle: state.lastBattle ? { ...state.lastBattle } : null,
    };
  },

  getResult(state) {
    return state.result;
  },
};
