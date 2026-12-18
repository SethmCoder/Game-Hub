import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  MancalaAction,
  MancalaConfig,
  MancalaState,
  MancalaView,
} from "./types";

export const BOARD_PITS = 14;
export const STORE_0 = 6;
export const STORE_1 = 13;
export const SEAT_0_PITS: readonly number[] = [0, 1, 2, 3, 4, 5];
export const SEAT_1_PITS: readonly number[] = [7, 8, 9, 10, 11, 12];

export function ownStore(seat: 0 | 1): number {
  return seat === 0 ? STORE_0 : STORE_1;
}

export function oppStore(seat: 0 | 1): number {
  return seat === 0 ? STORE_1 : STORE_0;
}

export function isOwnPit(seat: 0 | 1, idx: number): boolean {
  return seat === 0 ? idx >= 0 && idx <= 5 : idx >= 7 && idx <= 12;
}

export function oppositePit(idx: number): number {
  return 12 - idx;
}

export function pitLabel(seat: 0 | 1, idx: number): string {
  const num = seat === 0 ? idx + 1 : idx - 6;
  return `Pit ${num}`;
}

export interface SowSimulation {
  nextPits: number[];
  stonesSown: number;
  endPit: number;
  extraTurn: boolean;
  captured: number;
  capturedFrom: number | null;
  touchedPits: number[];
  gameEnded: boolean;
}

/**
 * Pure deterministic Kalah sow simulation (including capture & end-of-game sweep).
 */
export function simulateSow(
  pits: readonly number[],
  seat: 0 | 1,
  pit: number
): SowSimulation {
  const nextPits = [...pits];
  const stonesSown = nextPits[pit];
  nextPits[pit] = 0;

  const myStore = ownStore(seat);
  const skipStore = oppStore(seat);
  const touchedPits: number[] = [];

  let cursor = pit;
  let remaining = stonesSown;
  while (remaining > 0) {
    cursor = (cursor + 1) % BOARD_PITS;
    if (cursor === skipStore) continue;
    nextPits[cursor] += 1;
    touchedPits.push(cursor);
    remaining -= 1;
  }

  const endPit = cursor;
  let extraTurn = endPit === myStore;
  let captured = 0;
  let capturedFrom: number | null = null;

  if (isOwnPit(seat, endPit) && nextPits[endPit] === 1) {
    const oppIdx = oppositePit(endPit);
    if (nextPits[oppIdx] > 0) {
      captured = nextPits[oppIdx] + 1;
      capturedFrom = oppIdx;
      nextPits[myStore] += captured;
      nextPits[endPit] = 0;
      nextPits[oppIdx] = 0;
    }
  }

  let sum0 = 0;
  for (let i = 0; i <= 5; i++) sum0 += nextPits[i];
  let sum1 = 0;
  for (let i = 7; i <= 12; i++) sum1 += nextPits[i];

  let gameEnded = false;
  if (sum0 === 0 || sum1 === 0) {
    gameEnded = true;
    extraTurn = false;
    if (sum0 > 0) {
      nextPits[STORE_0] += sum0;
      for (let i = 0; i <= 5; i++) nextPits[i] = 0;
    }
    if (sum1 > 0) {
      nextPits[STORE_1] += sum1;
      for (let i = 7; i <= 12; i++) nextPits[i] = 0;
    }
  }

  return {
    nextPits,
    stonesSown,
    endPit,
    extraTurn,
    captured,
    capturedFrom,
    touchedPits,
    gameEnded,
  };
}

function validateSow(
  state: MancalaState,
  playerId: string,
  action: MancalaAction
): ValidationResult {
  if (state.phase === "finished" || state.result !== null) {
    return { valid: false, reason: "The game has already finished." };
  }
  if (!state.players.some((p) => p.id === playerId)) {
    return { valid: false, reason: "Player is not seated in this game." };
  }
  const active = state.players[state.currentSeat];
  if (!active || active.id !== playerId) {
    return { valid: false, reason: "It is not your turn." };
  }
  if (!action || action.type !== "sow") {
    return { valid: false, reason: "Invalid action. Only 'sow' is allowed." };
  }
  if (
    typeof action.pit !== "number" ||
    !Number.isInteger(action.pit) ||
    !isOwnPit(state.currentSeat, action.pit)
  ) {
    return { valid: false, reason: "You must choose one of your own pits." };
  }
  if ((state.pits[action.pit] ?? 0) <= 0) {
    return { valid: false, reason: "That pit is empty." };
  }
  return { valid: true };
}

export const engine: GameEngine<
  MancalaState,
  MancalaView,
  MancalaAction,
  MancalaConfig
> = {
  slug: "mancala",

  createInitialState(players, config) {
    if (players.length !== 2) {
      throw new Error(
        `Mancala requires exactly 2 players (received ${players.length}).`
      );
    }

    const raw = Number(config?.stonesPerPit);
    const stonesPerPit =
      Number.isInteger(raw) && raw >= 1 && raw <= 10 ? raw : 4;

    const pits = Array<number>(BOARD_PITS).fill(stonesPerPit);
    pits[STORE_0] = 0;
    pits[STORE_1] = 0;

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const statusText = `${seats[0].name}'s turn`;

    const state: MancalaState = {
      players: seats,
      pits,
      stonesPerPit,
      currentSeat: 0,
      lastMove: null,
      moveCount: 0,
      phase: "playing",
      statusText,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} vs ${seats[1].name} — Mancala (${stonesPerPit} stones/pit) begins!`,
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished" || state.result !== null) {
      return [];
    }
    const active = state.players[state.currentSeat];
    return active ? [active.id] : [];
  },

  getLegalActions(state, playerId) {
    if (state.phase === "finished" || state.result !== null) {
      return [];
    }
    const active = state.players[state.currentSeat];
    if (!active || active.id !== playerId) {
      return [];
    }
    const indices = state.currentSeat === 0 ? SEAT_0_PITS : SEAT_1_PITS;
    const actions: MancalaAction[] = [];
    for (const pit of indices) {
      if ((state.pits[pit] ?? 0) > 0) {
        actions.push({ type: "sow", pit });
      }
    }
    return actions;
  },

  validateAction(state, playerId, action) {
    return validateSow(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validateSow(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const seat = state.currentSeat;
    const oppSeat: 0 | 1 = seat === 0 ? 1 : 0;
    const actor = state.players[seat];
    const opponent = state.players[oppSeat];
    const sim = simulateSow(state.pits, seat, action.pit);

    const nextMoveCount = state.moveCount + 1;
    const lastMove = {
      seat,
      pit: action.pit,
      stonesSown: sim.stonesSown,
      endPit: sim.endPit,
      extraTurn: sim.extraTurn,
      captured: sim.captured,
      capturedFrom: sim.capturedFrom,
      touchedPits: sim.touchedPits,
    };

    const events: GameEvent[] = [
      makeEvent("piece_move", {
        actorId: actor.id,
        message: `${actor.name} sowed ${sim.stonesSown} ${sim.stonesSown === 1 ? "stone" : "stones"} from ${pitLabel(seat, action.pit)}.`,
        payload: { pit: action.pit, stonesSown: sim.stonesSown, endPit: sim.endPit },
      }),
    ];

    if (sim.captured > 0) {
      events.push(
        makeEvent("piece_capture", {
          actorId: actor.id,
          targetId: opponent.id,
          message: `${actor.name} captured ${sim.captured} stones!`,
          payload: { captured: sim.captured, from: sim.capturedFrom },
        })
      );
    }

    if (sim.gameEnded) {
      const [p0, p1] = state.players;
      const s0 = sim.nextPits[STORE_0];
      const s1 = sim.nextPits[STORE_1];
      const isDraw = s0 === s1;
      const winners = isDraw ? [] : s0 > s1 ? [p0.id] : [p1.id];
      const winnerPlayer = s0 > s1 ? p0 : p1;
      const summary = isDraw
        ? `Draw! Tied ${s0}–${s1}.`
        : `${winnerPlayer.name} wins ${Math.max(s0, s1)}–${Math.min(s0, s1)}!`;

      const result: GameResult = {
        winners,
        isDraw,
        scores: {
          [p0.id]: s0,
          [p1.id]: s1,
        },
        summary,
        details: { store0: s0, store1: s1, moveCount: nextMoveCount },
      };

      events.push(
        makeEvent("game_over", {
          actorId: winners[0] ?? null,
          message: summary,
          payload: { winners, isDraw, store0: s0, store1: s1 },
        })
      );

      return {
        state: {
          ...state,
          pits: sim.nextPits,
          lastMove,
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: summary,
          result,
        },
        events,
      };
    }

    if (sim.extraTurn) {
      const msg = `${actor.name} landed in their store — Free turn!`;
      events.push(
        makeEvent("info", {
          actorId: actor.id,
          message: msg,
          payload: { extraTurn: true },
        })
      );
      return {
        state: {
          ...state,
          pits: sim.nextPits,
          currentSeat: seat,
          lastMove,
          moveCount: nextMoveCount,
          phase: "playing",
          statusText: msg,
          result: null,
        },
        events,
      };
    }

    return {
      state: {
        ...state,
        pits: sim.nextPits,
        currentSeat: oppSeat,
        lastMove,
        moveCount: nextMoveCount,
        phase: "playing",
        statusText: `${opponent.name}'s turn`,
        result: null,
      },
      events,
    };
  },

  sanitizeState(state, viewerId) {
    const [p0, p1] = state.players;
    const scores: Record<string, number> =
      p0 && p1
        ? { [p0.id]: state.pits[STORE_0], [p1.id]: state.pits[STORE_1] }
        : {};

    return {
      slug: "mancala",
      players: state.players.map((p) => ({ ...p })),
      currentPlayerIds:
        state.phase === "finished" || state.result !== null
          ? []
          : state.players[state.currentSeat]
            ? [state.players[state.currentSeat].id]
            : [],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.moveCount,
      result: state.result
        ? {
            ...state.result,
            winners: [...state.result.winners],
            scores: { ...state.result.scores },
          }
        : null,
      scores,
      pits: [...state.pits],
      stonesPerPit: state.stonesPerPit,
      currentSeat: state.currentSeat,
      lastMove: state.lastMove
        ? {
            ...state.lastMove,
            touchedPits: [...state.lastMove.touchedPits],
          }
        : null,
      moveCount: state.moveCount,
      viewerId,
    };
  },

  getResult(state) {
    return state.result;
  },
};
