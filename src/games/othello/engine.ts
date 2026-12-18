import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  DiscColor,
  OthelloAction,
  OthelloState,
  OthelloView,
} from "./types";

export const BOARD_SIZE = 8;

const FILES = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function seatColor(seat: 0 | 1): DiscColor {
  return seat === 0 ? 1 : 2;
}

export function opponentColor(color: DiscColor): DiscColor {
  return color === 1 ? 2 : 1;
}

export function colorName(color: DiscColor): string {
  return color === 1 ? "Black" : "White";
}

export function coordLabel(row: number, col: number): string {
  return `${FILES[col] ?? "?"}${row + 1}`;
}

export function cloneBoard(board: readonly (readonly number[])[]): number[][] {
  return board.map((row) => [...row]);
}

function createInitialBoard(): number[][] {
  const board = Array.from({ length: BOARD_SIZE }, () =>
    Array<number>(BOARD_SIZE).fill(0)
  );
  board[3][3] = 2;
  board[3][4] = 1;
  board[4][3] = 1;
  board[4][4] = 2;
  return board;
}

/**
 * Returns all opponent coordinates flanked if `color` plays at `(row, col)`.
 * Returns `[]` if out of bounds, occupied, or no discs are flanked.
 */
export function getFlips(
  board: readonly (readonly number[])[],
  row: number,
  col: number,
  color: DiscColor
): [number, number][] {
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) {
    return [];
  }
  if (board[row]?.[col] !== 0) {
    return [];
  }

  const opp = opponentColor(color);
  const flips: [number, number][] = [];

  for (const [dr, dc] of DIRECTIONS) {
    const line: [number, number][] = [];
    let r = row + dr;
    let c = col + dc;

    while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
      const cell = board[r]?.[c];
      if (cell === opp) {
        line.push([r, c]);
        r += dr;
        c += dc;
      } else if (cell === color) {
        if (line.length > 0) {
          for (const pos of line) {
            flips.push(pos);
          }
        }
        break;
      } else {
        break;
      }
    }
  }

  return flips;
}

export function getValidMoves(
  board: readonly (readonly number[])[],
  color: DiscColor
): [number, number][] {
  const moves: [number, number][] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r]?.[c] === 0 && getFlips(board, r, c, color).length > 0) {
        moves.push([r, c]);
      }
    }
  }
  return moves;
}

export function countDiscs(
  board: readonly (readonly number[])[]
): [number, number] {
  let black = 0;
  let white = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (row[c] === 1) black++;
      else if (row[c] === 2) white++;
    }
  }
  return [black, white];
}

function validatePlace(
  state: OthelloState,
  playerId: string,
  action: OthelloAction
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
    return { valid: false, reason: "Coordinates must be integers from 0 to 7." };
  }
  if (state.board[action.row]?.[action.col] !== 0) {
    return { valid: false, reason: "That square is already occupied." };
  }
  const color = seatColor(state.currentSeat);
  if (getFlips(state.board, action.row, action.col, color).length === 0) {
    return {
      valid: false,
      reason: "Move must flank at least one opponent disc.",
    };
  }
  return { valid: true };
}

export const engine: GameEngine<OthelloState, OthelloView, OthelloAction> = {
  slug: "othello",

  createInitialState(players) {
    if (players.length !== 2) {
      throw new Error(
        `Othello requires exactly 2 players (received ${players.length}).`
      );
    }

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const statusText = `${seats[0].name}'s turn (Black)`;

    const state: OthelloState = {
      players: seats,
      board: createInitialBoard(),
      currentSeat: 0,
      lastMove: null,
      lastFlipped: [],
      passMessage: null,
      moveCount: 0,
      phase: "playing",
      statusText,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} (Black) vs ${seats[1].name} (White) — Othello begins!`,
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
    const color = seatColor(state.currentSeat);
    return getValidMoves(state.board, color).map(([row, col]) => ({
      type: "place" as const,
      row,
      col,
    }));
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

    const flips = getFlips(state.board, row, col, color);
    const nextBoard = cloneBoard(state.board);
    nextBoard[row][col] = color;
    for (const [fr, fc] of flips) {
      nextBoard[fr][fc] = color;
    }

    const nextMoveCount = state.moveCount + 1;
    const lastMove = { row, col, color };
    const events: GameEvent[] = [
      makeEvent(flips.length >= 3 ? "piece_capture" : "piece_drop", {
        actorId: actor.id,
        message: `${actor.name} played ${coordLabel(row, col)}, flipping ${flips.length} ${flips.length === 1 ? "disc" : "discs"}.`,
        payload: { row, col, color, flippedCount: flips.length },
      }),
    ];

    const [black, white] = countDiscs(nextBoard);
    const oppHasMove = getValidMoves(nextBoard, oppColor).length > 0;
    const actorHasMove = oppHasMove
      ? true
      : getValidMoves(nextBoard, color).length > 0;

    if (!oppHasMove && !actorHasMove) {
      const [p0, p1] = state.players;
      const isDraw = black === white;
      const winners = isDraw ? [] : black > white ? [p0.id] : [p1.id];
      const winnerPlayer = black > white ? p0 : p1;
      const summary = isDraw
        ? `Draw! Tied ${black}–${white}.`
        : `${winnerPlayer.name} wins ${Math.max(black, white)}–${Math.min(black, white)}!`;

      const result: GameResult = {
        winners,
        isDraw,
        scores: {
          [p0.id]: black,
          [p1.id]: white,
        },
        summary,
        details: { black, white, moveCount: nextMoveCount },
      };

      events.push(
        makeEvent("game_over", {
          actorId: winners[0] ?? null,
          message: summary,
          payload: { winners, isDraw, black, white },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          lastMove,
          lastFlipped: flips,
          passMessage: null,
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: summary,
          result,
        },
        events,
      };
    }

    if (!oppHasMove) {
      const passMessage = `${colorName(oppColor)} has no legal moves — ${colorName(color)} plays again!`;
      events.push(
        makeEvent("info", {
          actorId: actor.id,
          targetId: opponent.id,
          message: passMessage,
          payload: { passedSeat: oppSeat },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          currentSeat: state.currentSeat,
          lastMove,
          lastFlipped: flips,
          passMessage,
          moveCount: nextMoveCount,
          phase: "playing",
          statusText: passMessage,
          result: null,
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
        lastFlipped: flips,
        passMessage: null,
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
    const counts = countDiscs(state.board);
    const scores: Record<string, number> =
      p0 && p1 ? { [p0.id]: counts[0], [p1.id]: counts[1] } : {};

    return {
      slug: "othello",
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
      lastFlipped: state.lastFlipped.map(([r, c]) => [r, c]),
      passMessage: state.passMessage,
      moveCount: state.moveCount,
      counts,
      viewerId,
    };
  },

  getResult(state) {
    return state.result;
  },
};
