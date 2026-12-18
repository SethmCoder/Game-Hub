import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  GomokuAction,
  GomokuState,
  GomokuView,
  StoneColor,
} from "./types";

export const BOARD_SIZE = 15;
export const WIN_LENGTH = 5;
export const TOTAL_CELLS = BOARD_SIZE * BOARD_SIZE;

export const FILES = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
] as const;

export const STAR_POINTS: readonly (readonly [number, number])[] = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

const AXES: readonly (readonly [number, number])[] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal down-right
  [1, -1], // diagonal down-left
];

export function seatColor(seat: 0 | 1): StoneColor {
  return seat === 0 ? 1 : 2;
}

export function colorName(color: StoneColor): string {
  return color === 1 ? "Black" : "White";
}

export function coordLabel(row: number, col: number): string {
  return `${FILES[col] ?? "?"}${BOARD_SIZE - row}`;
}

export function cloneBoard(board: readonly (readonly number[])[]): number[][] {
  return board.map((row) => [...row]);
}

function createEmptyBoard(): number[][] {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array<number>(BOARD_SIZE).fill(0)
  );
}

/**
 * Checks the four axes through `(row, col)` for 5 or more consecutive stones of `color`.
 * Returns the full winning line coordinates if found, else `[]`.
 */
export function findWinningLineFrom(
  board: readonly (readonly number[])[],
  row: number,
  col: number,
  color: StoneColor
): [number, number][] {
  if (board[row]?.[col] !== color) return [];

  for (const [dr, dc] of AXES) {
    const line: [number, number][] = [[row, col]];

    // Backward
    let r = row - dr;
    let c = col - dc;
    while (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      board[r]?.[c] === color
    ) {
      line.unshift([r, c]);
      r -= dr;
      c -= dc;
    }

    // Forward
    r = row + dr;
    c = col + dc;
    while (
      r >= 0 &&
      r < BOARD_SIZE &&
      c >= 0 &&
      c < BOARD_SIZE &&
      board[r]?.[c] === color
    ) {
      line.push([r, c]);
      r += dr;
      c += dc;
    }

    if (line.length >= WIN_LENGTH) {
      return line;
    }
  }

  return [];
}

function validatePlace(
  state: GomokuState,
  playerId: string,
  action: GomokuAction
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
  if (!action || action.type !== "place") {
    return { valid: false, reason: "Invalid action. Only 'place' is allowed." };
  }
  if (
    typeof action.row !== "number" ||
    typeof action.col !== "number" ||
    !Number.isInteger(action.row) ||
    !Number.isInteger(action.col) ||
    action.row < 0 ||
    action.row >= BOARD_SIZE ||
    action.col < 0 ||
    action.col >= BOARD_SIZE
  ) {
    return {
      valid: false,
      reason: `Coordinates must be integers from 0 to ${BOARD_SIZE - 1}.`,
    };
  }
  if (state.board[action.row]?.[action.col] !== 0) {
    return { valid: false, reason: "That intersection is already occupied." };
  }
  return { valid: true };
}

export const engine: GameEngine<GomokuState, GomokuView, GomokuAction> = {
  slug: "gomoku",

  createInitialState(players) {
    if (players.length !== 2) {
      throw new Error(
        `Gomoku requires exactly 2 players (received ${players.length}).`
      );
    }

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const statusText = `${seats[0].name}'s turn (Black)`;

    const state: GomokuState = {
      players: seats,
      board: createEmptyBoard(),
      currentSeat: 0,
      lastMove: null,
      winningLine: [],
      moveCount: 0,
      phase: "playing",
      statusText,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} (Black) vs ${seats[1].name} (White) — Gomoku begins!`,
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
    const actions: GomokuAction[] = [];
    for (let row = 0; row < BOARD_SIZE; row++) {
      const line = state.board[row];
      if (!line) continue;
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (line[col] === 0) {
          actions.push({ type: "place", row, col });
        }
      }
    }
    return actions;
  },

  validateAction(state, playerId, action) {
    return validatePlace(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validatePlace(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const { row, col } = action;
    const color = seatColor(state.currentSeat);
    const oppSeat: 0 | 1 = state.currentSeat === 0 ? 1 : 0;
    const oppColor = seatColor(oppSeat);
    const actor = state.players[state.currentSeat];
    const opponent = state.players[oppSeat];

    const nextBoard = cloneBoard(state.board);
    nextBoard[row][col] = color;

    const nextMoveCount = state.moveCount + 1;
    const lastMove = { row, col, color };

    const events: GameEvent[] = [
      makeEvent("piece_drop", {
        actorId: actor.id,
        message: `${actor.name} placed a ${colorName(color)} stone at ${coordLabel(row, col)}.`,
        payload: { row, col, color, moveCount: nextMoveCount },
      }),
    ];

    const winningLine = findWinningLineFrom(nextBoard, row, col, color);
    if (winningLine.length >= WIN_LENGTH) {
      const summary = `${actor.name} makes five in a row and wins!`;
      const result: GameResult = {
        winners: [actor.id],
        isDraw: false,
        scores: {
          [actor.id]: 1,
          [opponent.id]: 0,
        },
        summary,
        details: {
          winningLine: winningLine.map(([r, c]) => [r, c]),
          winningColor: color,
          moveCount: nextMoveCount,
        },
      };

      events.push(
        makeEvent("game_over", {
          actorId: actor.id,
          message: summary,
          payload: { winners: [actor.id], isDraw: false, winningLine },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          lastMove,
          winningLine,
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: summary,
          result,
        },
        events,
      };
    }

    if (nextMoveCount >= TOTAL_CELLS) {
      const [p0, p1] = state.players;
      const summary = "Draw! The board is completely full.";
      const result: GameResult = {
        winners: [],
        isDraw: true,
        scores: {
          [p0.id]: 0,
          [p1.id]: 0,
        },
        summary,
        details: { moveCount: nextMoveCount },
      };

      events.push(
        makeEvent("game_over", {
          message: summary,
          payload: { winners: [], isDraw: true },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          lastMove,
          winningLine: [],
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: summary,
          result,
        },
        events,
      };
    }

    return {
      state: {
        ...state,
        board: nextBoard,
        currentSeat: oppSeat,
        lastMove,
        winningLine: [],
        moveCount: nextMoveCount,
        phase: "playing",
        statusText: `${opponent.name}'s turn (${colorName(oppColor)})`,
        result: null,
      },
      events,
    };
  },

  sanitizeState(state, viewerId) {
    const [p0, p1] = state.players;
    const scores: Record<string, number> = state.result
      ? { ...state.result.scores }
      : p0 && p1
        ? { [p0.id]: 0, [p1.id]: 0 }
        : {};

    return {
      slug: "gomoku",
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
      board: cloneBoard(state.board),
      currentSeat: state.currentSeat,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      winningLine: state.winningLine.map(([r, c]) => [r, c]),
      moveCount: state.moveCount,
      viewerId,
    };
  },

  getResult(state) {
    return state.result;
  },
};
