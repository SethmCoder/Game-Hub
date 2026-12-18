import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import type {
  ConnectFourAction,
  ConnectFourState,
  ConnectFourView,
  DiscColor,
} from "./types";

export const ROWS = 6;
export const COLS = 7;

const TOTAL_CELLS = ROWS * COLS;
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal down-right
  [1, -1], // diagonal down-left
];

function createEmptyBoard(): number[][] {
  return Array.from({ length: ROWS }, () => Array<number>(COLS).fill(0));
}

function cloneBoard(board: readonly (readonly number[])[]): number[][] {
  return board.map((row) => [...row]);
}

function colorName(color: DiscColor): string {
  return color === 1 ? "Coral" : "Amber";
}

function seatColor(seat: 0 | 1): DiscColor {
  return seat === 0 ? 1 : 2;
}

/**
 * Scans the board for a 4-in-a-row line (horizontal, vertical, or diagonal).
 * Returns the 4 `[row, col]` coordinates of the first winning line found, or `[]` if none.
 */
export function findWinningLine(
  board: readonly (readonly number[])[]
): [number, number][] {
  const rowCount = board.length;
  for (let r = 0; r < rowCount; r++) {
    const row = board[r];
    if (!row) continue;
    const colCount = row.length;
    for (let c = 0; c < colCount; c++) {
      const cell = row[c];
      if (cell !== 1 && cell !== 2) continue;

      for (const [dr, dc] of DIRECTIONS) {
        const endR = r + dr * 3;
        const endC = c + dc * 3;
        if (endR < 0 || endR >= rowCount || endC < 0 || endC >= colCount) {
          continue;
        }
        if (
          board[r + dr]?.[c + dc] === cell &&
          board[r + dr * 2]?.[c + dc * 2] === cell &&
          board[endR]?.[endC] === cell
        ) {
          return [
            [r, c],
            [r + dr, c + dc],
            [r + dr * 2, c + dc * 2],
            [endR, endC],
          ];
        }
      }
    }
  }
  return [];
}

function findLowestEmptyRow(
  board: readonly (readonly number[])[],
  col: number
): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r]?.[col] === 0) {
      return r;
    }
  }
  return -1;
}

function validateDrop(
  state: ConnectFourState,
  playerId: string,
  action: ConnectFourAction
): ValidationResult {
  if (state.phase === "finished" || state.result !== null) {
    return { valid: false, reason: "The game has already finished." };
  }
  if (!state.players.some((p) => p.id === playerId)) {
    return { valid: false, reason: "Player is not seated in this game." };
  }
  const activePlayer = state.players[state.currentSeat];
  if (!activePlayer || activePlayer.id !== playerId) {
    return { valid: false, reason: "It is not your turn." };
  }
  if (action.type !== "drop") {
    return { valid: false, reason: "Invalid action. Only 'drop' is allowed." };
  }
  if (
    typeof action.col !== "number" ||
    !Number.isInteger(action.col) ||
    action.col < 0 ||
    action.col >= COLS
  ) {
    return {
      valid: false,
      reason: `Column must be an integer between 0 and ${COLS - 1}.`,
    };
  }
  if (findLowestEmptyRow(state.board, action.col) === -1) {
    return { valid: false, reason: `Column ${action.col + 1} is full.` };
  }
  return { valid: true };
}

export const engine: GameEngine<
  ConnectFourState,
  ConnectFourView,
  ConnectFourAction
> = {
  slug: "connect-four",

  createInitialState(players) {
    if (players.length !== 2) {
      throw new Error(
        `Connect Four requires exactly 2 players (received ${players.length}).`
      );
    }

    const seats: SeatConfig[] = players.map((p) => ({ ...p }));
    const statusText = `${seats[0].name}'s turn (Coral)`;

    const state: ConnectFourState = {
      players: seats,
      board: createEmptyBoard(),
      currentSeat: 0,
      lastMove: null,
      winningCells: [],
      moveCount: 0,
      phase: "playing",
      statusText,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${seats[0].name} (Coral) vs ${seats[1].name} (Amber) — Connect Four begins!`,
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
    const actions: ConnectFourAction[] = [];
    for (let col = 0; col < COLS; col++) {
      if (state.board[0]?.[col] === 0) {
        actions.push({ type: "drop", col });
      }
    }
    return actions;
  },

  validateAction(state, playerId, action) {
    return validateDrop(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validateDrop(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const { col } = action;
    const row = findLowestEmptyRow(state.board, col);
    const color = seatColor(state.currentSeat);
    const actor = state.players[state.currentSeat];
    const opponentSeat: 0 | 1 = state.currentSeat === 0 ? 1 : 0;
    const opponent = state.players[opponentSeat];

    const nextBoard = cloneBoard(state.board);
    nextBoard[row][col] = color;

    const nextMoveCount = state.moveCount + 1;
    const lastMove = { row, col, color };

    const events: GameEvent[] = [
      makeEvent("piece_drop", {
        actorId: actor.id,
        message: `${actor.name} dropped a ${colorName(color)} disc into column ${col + 1}.`,
        payload: { row, col, color, moveCount: nextMoveCount },
      }),
    ];

    const winningCells = findWinningLine(nextBoard);
    if (winningCells.length >= 4) {
      const result: GameResult = {
        winners: [actor.id],
        isDraw: false,
        scores: {
          [actor.id]: 1,
          [opponent.id]: 0,
        },
        summary: `${actor.name} connects four and wins!`,
        details: {
          winningCells: winningCells.map(([r, c]) => [r, c]),
          winningColor: color,
          moveCount: nextMoveCount,
        },
      };

      events.push(
        makeEvent("game_over", {
          actorId: actor.id,
          message: result.summary,
          payload: {
            winners: [actor.id],
            isDraw: false,
            winningCells: winningCells.map(([r, c]) => [r, c]),
            moveCount: nextMoveCount,
          },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          lastMove,
          winningCells,
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: result.summary,
          result,
        },
        events,
      };
    }

    if (nextMoveCount >= TOTAL_CELLS) {
      const [p0, p1] = state.players;
      const result: GameResult = {
        winners: [],
        isDraw: true,
        scores: {
          [p0.id]: 0,
          [p1.id]: 0,
        },
        summary: "Draw! All 42 slots are filled.",
        details: { moveCount: nextMoveCount },
      };

      events.push(
        makeEvent("game_over", {
          message: result.summary,
          payload: {
            winners: [],
            isDraw: true,
            moveCount: nextMoveCount,
          },
        })
      );

      return {
        state: {
          ...state,
          board: nextBoard,
          lastMove,
          winningCells: [],
          moveCount: nextMoveCount,
          phase: "finished",
          statusText: result.summary,
          result,
        },
        events,
      };
    }

    const nextColor = seatColor(opponentSeat);
    return {
      state: {
        ...state,
        board: nextBoard,
        currentSeat: opponentSeat,
        lastMove,
        winningCells: [],
        moveCount: nextMoveCount,
        phase: "playing",
        statusText: `${opponent.name}'s turn (${colorName(nextColor)})`,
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
      slug: "connect-four",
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
      winningCells: state.winningCells.map(([r, c]) => [r, c]),
      moveCount: state.moveCount,
      viewerId,
    };
  },

  getResult(state) {
    return state.result;
  },
};
