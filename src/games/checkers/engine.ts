import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  BOARD_SIZE,
  DRAW_PLY_LIMIT,
  INITIAL_PIECES_PER_SIDE,
  type BoardCoord,
  type CheckerColor,
  type CheckerPiece,
  type CheckersAction,
  type CheckersBoard,
  type CheckersLastMove,
  type CheckersPlayerView,
  type CheckersState,
  type CheckersView,
  type SideStats,
} from "./types";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

const RED_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
];

const BLACK_DIRS: readonly [number, number][] = [
  [1, -1],
  [1, 1],
];

const KING_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export function oppositeColor(color: CheckerColor): CheckerColor {
  return color === "red" ? "black" : "red";
}

export function isInsideBoard(r: number, c: number): boolean {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function isDarkSquare(r: number, c: number): boolean {
  return (r + c) % 2 === 1;
}

export function coordToAlgebraic(coord: readonly [number, number]): string {
  const [r, c] = coord;
  return `${FILES[c]}${BOARD_SIZE - r}`;
}

function getMoveDirections(piece: CheckerPiece): readonly [number, number][] {
  if (piece.king) return KING_DIRS;
  return piece.color === "red" ? RED_DIRS : BLACK_DIRS;
}

function isPromotionRow(color: CheckerColor, row: number): boolean {
  return color === "red" ? row === 0 : row === BOARD_SIZE - 1;
}

function cloneBoard(board: CheckersBoard): CheckersBoard {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function createInitialBoard(): CheckersBoard {
  const board: CheckersBoard = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null)
  );

  let blackIdx = 0;
  for (let r = 0; r <= 2; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isDarkSquare(r, c)) {
        board[r][c] = {
          id: `b_${blackIdx++}`,
          color: "black",
          king: false,
        };
      }
    }
  }

  let redIdx = 0;
  for (let r = 5; r <= 7; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (isDarkSquare(r, c)) {
        board[r][c] = {
          id: `r_${redIdx++}`,
          color: "red",
          king: false,
        };
      }
    }
  }

  return board;
}

export function getJumpsForPiece(
  board: CheckersBoard,
  r: number,
  c: number
): CheckersAction[] {
  const piece = board[r]?.[c];
  if (!piece) return [];

  const enemy = oppositeColor(piece.color);
  const dirs = getMoveDirections(piece);
  const jumps: CheckersAction[] = [];

  for (const [dr, dc] of dirs) {
    const midR = r + dr;
    const midC = c + dc;
    const toR = r + dr * 2;
    const toC = c + dc * 2;

    if (!isInsideBoard(toR, toC)) continue;
    const midPiece = board[midR][midC];
    if (midPiece && midPiece.color === enemy && board[toR][toC] === null) {
      jumps.push({
        type: "move",
        from: [r, c],
        to: [toR, toC],
      });
    }
  }

  return jumps;
}

function getSimpleMovesForPiece(
  board: CheckersBoard,
  r: number,
  c: number
): CheckersAction[] {
  const piece = board[r]?.[c];
  if (!piece) return [];

  const dirs = getMoveDirections(piece);
  const moves: CheckersAction[] = [];

  for (const [dr, dc] of dirs) {
    const toR = r + dr;
    const toC = c + dc;
    if (isInsideBoard(toR, toC) && board[toR][toC] === null) {
      moves.push({
        type: "move",
        from: [r, c],
        to: [toR, toC],
      });
    }
  }

  return moves;
}

export function getLegalMovesForColor(
  board: CheckersBoard,
  color: CheckerColor,
  forcedPiece: BoardCoord | null
): { moves: CheckersAction[]; hasCapture: boolean } {
  if (forcedPiece !== null) {
    const [fr, fc] = forcedPiece;
    const piece = board[fr]?.[fc];
    if (!piece || piece.color !== color) {
      return { moves: [], hasCapture: false };
    }
    const jumps = getJumpsForPiece(board, fr, fc);
    return { moves: jumps, hasCapture: jumps.length > 0 };
  }

  const jumps: CheckersAction[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (piece && piece.color === color) {
        const pieceJumps = getJumpsForPiece(board, r, c);
        for (const jump of pieceJumps) {
          jumps.push(jump);
        }
      }
    }
  }

  if (jumps.length > 0) {
    return { moves: jumps, hasCapture: true };
  }

  const simpleMoves: CheckersAction[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (piece && piece.color === color) {
        const pieceMoves = getSimpleMovesForPiece(board, r, c);
        for (const move of pieceMoves) {
          simpleMoves.push(move);
        }
      }
    }
  }

  return { moves: simpleMoves, hasCapture: false };
}

function computeCounts(board: CheckersBoard): Record<CheckerColor, SideStats> {
  let redRemaining = 0;
  let redKings = 0;
  let blackRemaining = 0;
  let blackKings = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.color === "red") {
        redRemaining++;
        if (piece.king) redKings++;
      } else {
        blackRemaining++;
        if (piece.king) blackKings++;
      }
    }
  }

  return {
    red: {
      remaining: redRemaining,
      kings: redKings,
      captured: INITIAL_PIECES_PER_SIDE - blackRemaining,
    },
    black: {
      remaining: blackRemaining,
      kings: blackKings,
      captured: INITIAL_PIECES_PER_SIDE - redRemaining,
    },
  };
}

function isValidCoord(value: unknown): value is BoardCoord {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    isInsideBoard(value[0], value[1])
  );
}

function colorLabel(color: CheckerColor): string {
  return color === "red" ? "Red" : "Black";
}

function findPlayerByColor(
  state: CheckersState,
  color: CheckerColor
): SeatConfig {
  const idx = color === "red" ? 0 : 1;
  return state.players[idx];
}

function buildScores(
  players: readonly SeatConfig[],
  counts: Record<CheckerColor, SideStats>
): Record<string, number> {
  const [redPlayer, blackPlayer] = players;
  return {
    [redPlayer.id]: counts.red.captured,
    [blackPlayer.id]: counts.black.captured,
  };
}

function validateMove(
  state: CheckersState,
  playerId: string,
  action: CheckersAction
): ValidationResult {
  if (state.phase === "finished" || state.result !== null) {
    return { valid: false, reason: "The game has already finished." };
  }
  if (playerId !== state.currentTurnId) {
    return { valid: false, reason: "It is not your turn." };
  }
  if (action.type !== "move") {
    return { valid: false, reason: "Invalid action type." };
  }
  if (!isValidCoord(action.from) || !isValidCoord(action.to)) {
    return { valid: false, reason: "Move coordinates are out of bounds." };
  }

  const [fromR, fromC] = action.from;
  const [toR, toC] = action.to;
  const piece = state.board[fromR][fromC];

  if (!piece || piece.color !== state.currentColor) {
    return { valid: false, reason: "Select one of your own checkers." };
  }

  if (state.forcedPiece !== null) {
    const [fr, fc] = state.forcedPiece;
    if (fromR !== fr || fromC !== fc) {
      return {
        valid: false,
        reason: "You must continue jumping with the same piece.",
      };
    }
  }

  const { moves, hasCapture } = getLegalMovesForColor(
    state.board,
    state.currentColor,
    state.forcedPiece
  );

  const isLegal = moves.some(
    (m) =>
      m.from[0] === fromR &&
      m.from[1] === fromC &&
      m.to[0] === toR &&
      m.to[1] === toC
  );

  if (!isLegal) {
    const dr = Math.abs(toR - fromR);
    const dc = Math.abs(toC - fromC);
    if (hasCapture && dr === 1 && dc === 1) {
      return { valid: false, reason: "A capture is mandatory." };
    }
    return { valid: false, reason: "That move is not legal." };
  }

  return { valid: true };
}

export const engine: GameEngine<CheckersState, CheckersView, CheckersAction> = {
  slug: "checkers",

  createInitialState(players) {
    if (players.length !== 2) {
      throw new Error(
        `Checkers requires exactly 2 players (received ${players.length}).`
      );
    }

    const seats: SeatConfig[] = [...players]
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .map((p) => ({ ...p }));

    const [redPlayer, blackPlayer] = seats;
    const playerColors: Record<string, CheckerColor> = {
      [redPlayer.id]: "red",
      [blackPlayer.id]: "black",
    };

    const board = createInitialBoard();
    const statusText = `${redPlayer.name}'s turn (Red)`;

    const state: CheckersState = {
      players: seats,
      playerColors,
      board,
      currentTurnId: redPlayer.id,
      currentColor: "red",
      forcedPiece: null,
      movesWithoutCaptureOrAdvance: 0,
      turnNumber: 1,
      plyCount: 0,
      phase: "playing",
      lastMove: null,
      capturedBy: { red: [], black: [] },
      chainCaptures: 0,
      statusText,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        actorId: redPlayer.id,
        message: `${redPlayer.name} (Red) vs ${blackPlayer.name} (Black) — Red moves first.`,
        payload: {
          redPlayerId: redPlayer.id,
          blackPlayerId: blackPlayer.id,
        },
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase === "finished" || state.result !== null) {
      return [];
    }
    return [state.currentTurnId];
  },

  getLegalActions(state, playerId) {
    if (
      state.phase === "finished" ||
      state.result !== null ||
      playerId !== state.currentTurnId
    ) {
      return [];
    }
    return getLegalMovesForColor(
      state.board,
      state.currentColor,
      state.forcedPiece
    ).moves;
  },

  validateAction(state, playerId, action) {
    return validateMove(state, playerId, action);
  },

  applyAction(state, playerId, action) {
    const check = validateMove(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const from: BoardCoord = [action.from[0], action.from[1]];
    const to: BoardCoord = [action.to[0], action.to[1]];
    const [fromR, fromC] = from;
    const [toR, toC] = to;

    const nextBoard = cloneBoard(state.board);
    const movingPiece = nextBoard[fromR][fromC]!;
    const color = movingPiece.color;
    const enemyColor = oppositeColor(color);
    const actor = findPlayerByColor(state, color);
    const opponent = findPlayerByColor(state, enemyColor);

    const isCapture = Math.abs(toR - fromR) === 2;
    const wasKing = movingPiece.king;

    let capturedCoord: BoardCoord | null = null;
    let capturedPiece: CheckerPiece | null = null;
    const nextCapturedBy: Record<CheckerColor, CheckerPiece[]> = {
      red: state.capturedBy.red.map((p) => ({ ...p })),
      black: state.capturedBy.black.map((p) => ({ ...p })),
    };

    nextBoard[fromR][fromC] = null;

    if (isCapture) {
      const midR = (fromR + toR) / 2;
      const midC = (fromC + toC) / 2;
      const target = nextBoard[midR][midC]!;
      capturedCoord = [midR, midC];
      capturedPiece = { ...target };
      nextBoard[midR][midC] = null;
      nextCapturedBy[color].push({ ...target });
    }

    const promoted = !wasKing && isPromotionRow(color, toR);
    if (promoted) {
      movingPiece.king = true;
    }
    nextBoard[toR][toC] = movingPiece;

    const nextMovesWithoutProgress =
      isCapture || !wasKing ? 0 : state.movesWithoutCaptureOrAdvance + 1;
    const nextPlyCount = state.plyCount + 1;

    const lastMove: CheckersLastMove = {
      from,
      to,
      color,
      captured: capturedCoord,
      capturedPiece,
      promoted,
    };

    const events: GameEvent[] = [];
    const fromAlg = coordToAlgebraic(from);
    const toAlg = coordToAlgebraic(to);

    if (isCapture && capturedPiece && capturedCoord) {
      events.push(
        makeEvent("piece_capture", {
          actorId: actor.id,
          targetId: opponent.id,
          message: `${actor.name} captured ${coordToAlgebraic(capturedCoord)} (${fromAlg} × ${toAlg}).`,
          payload: {
            pieceId: movingPiece.id,
            color,
            from,
            to,
            captured: capturedCoord,
            capturedPieceId: capturedPiece.id,
            capturedWasKing: capturedPiece.king,
          },
        })
      );
    } else {
      events.push(
        makeEvent("piece_move", {
          actorId: actor.id,
          message: `${actor.name} moved ${fromAlg} → ${toAlg}.`,
          payload: {
            pieceId: movingPiece.id,
            color,
            from,
            to,
          },
        })
      );
    }

    if (promoted) {
      events.push(
        makeEvent("piece_promote", {
          actorId: actor.id,
          message: `${actor.name}'s checker was crowned King on ${toAlg}!`,
          payload: {
            pieceId: movingPiece.id,
            color,
            square: to,
          },
        })
      );
    }

    // Standard American Checkers: crowning ends the turn; otherwise a piece
    // that just jumped must continue jumping if another jump is available.
    if (isCapture && !promoted) {
      const furtherJumps = getJumpsForPiece(nextBoard, toR, toC);
      if (furtherJumps.length > 0) {
        const nextChain = state.chainCaptures + 1;
        const nextState: CheckersState = {
          ...state,
          board: nextBoard,
          forcedPiece: [toR, toC],
          movesWithoutCaptureOrAdvance: nextMovesWithoutProgress,
          plyCount: nextPlyCount,
          phase: "multi_jump",
          lastMove,
          capturedBy: nextCapturedBy,
          chainCaptures: nextChain,
          statusText: `${actor.name} must continue jumping! (${colorLabel(color)})`,
        };
        return { state: nextState, events };
      }
    }

    const nextTurnNumber = state.turnNumber + 1;
    const counts = computeCounts(nextBoard);
    const opponentLegal = getLegalMovesForColor(nextBoard, enemyColor, null);
    const scores = buildScores(state.players, counts);

    let result: GameResult | null = null;
    if (counts[enemyColor].remaining === 0) {
      result = {
        winners: [actor.id],
        isDraw: false,
        scores,
        summary: `${actor.name} (${colorLabel(color)}) captured all opposing checkers!`,
        details: {
          reason: "eliminated",
          winnerColor: color,
          turns: nextTurnNumber - 1,
          plyCount: nextPlyCount,
        },
      };
    } else if (opponentLegal.moves.length === 0) {
      result = {
        winners: [actor.id],
        isDraw: false,
        scores,
        summary: `${actor.name} (${colorLabel(color)}) wins — ${opponent.name} has no legal moves!`,
        details: {
          reason: "no_moves",
          winnerColor: color,
          turns: nextTurnNumber - 1,
          plyCount: nextPlyCount,
        },
      };
    } else if (nextMovesWithoutProgress >= DRAW_PLY_LIMIT) {
      result = {
        winners: [],
        isDraw: true,
        scores,
        summary: `Draw — ${DRAW_PLY_LIMIT} moves without a capture or man advance.`,
        details: {
          reason: "draw_limit",
          turns: nextTurnNumber - 1,
          plyCount: nextPlyCount,
        },
      };
    }

    if (result !== null) {
      events.push(
        makeEvent("game_over", {
          actorId: result.winners[0] ?? null,
          message: result.summary,
          payload: {
            winners: result.winners,
            isDraw: result.isDraw,
            scores,
            details: result.details,
          },
        })
      );

      const finishedState: CheckersState = {
        ...state,
        board: nextBoard,
        currentTurnId: opponent.id,
        currentColor: enemyColor,
        forcedPiece: null,
        movesWithoutCaptureOrAdvance: nextMovesWithoutProgress,
        turnNumber: nextTurnNumber,
        plyCount: nextPlyCount,
        phase: "finished",
        lastMove,
        capturedBy: nextCapturedBy,
        chainCaptures: 0,
        statusText: result.summary,
        result,
      };
      return { state: finishedState, events };
    }

    const nextStatus = opponentLegal.hasCapture
      ? `${opponent.name}'s turn (${colorLabel(enemyColor)}) — capture required`
      : `${opponent.name}'s turn (${colorLabel(enemyColor)})`;

    const nextState: CheckersState = {
      ...state,
      board: nextBoard,
      currentTurnId: opponent.id,
      currentColor: enemyColor,
      forcedPiece: null,
      movesWithoutCaptureOrAdvance: nextMovesWithoutProgress,
      turnNumber: nextTurnNumber,
      plyCount: nextPlyCount,
      phase: "playing",
      lastMove,
      capturedBy: nextCapturedBy,
      chainCaptures: 0,
      statusText: nextStatus,
      result: null,
    };

    return { state: nextState, events };
  },

  sanitizeState(state, viewerId) {
    const counts = computeCounts(state.board);
    const hasMandatoryCapture =
      state.phase !== "finished" &&
      getLegalMovesForColor(state.board, state.currentColor, state.forcedPiece)
        .hasCapture;

    const players: CheckersPlayerView[] = state.players.map((p, idx) => {
      const color: CheckerColor = idx === 0 ? "red" : "black";
      const stats = counts[color];
      return {
        ...p,
        color,
        remaining: stats.remaining,
        kings: stats.kings,
        captured: stats.captured,
      };
    });

    const viewerColor =
      viewerId && viewerId in state.playerColors
        ? state.playerColors[viewerId]
        : null;

    const scores = state.result
      ? { ...state.result.scores }
      : buildScores(state.players, counts);

    return {
      slug: "checkers",
      players,
      currentPlayerIds:
        state.phase === "finished" || state.result !== null
          ? []
          : [state.currentTurnId],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores,
      board: cloneBoard(state.board),
      currentTurnId: state.currentTurnId,
      currentColor: state.currentColor,
      forcedPiece: state.forcedPiece ? [state.forcedPiece[0], state.forcedPiece[1]] : null,
      hasMandatoryCapture,
      movesWithoutCaptureOrAdvance: state.movesWithoutCaptureOrAdvance,
      drawPlyLimit: DRAW_PLY_LIMIT,
      lastMove: state.lastMove
        ? {
            ...state.lastMove,
            from: [state.lastMove.from[0], state.lastMove.from[1]],
            to: [state.lastMove.to[0], state.lastMove.to[1]],
            captured: state.lastMove.captured
              ? [state.lastMove.captured[0], state.lastMove.captured[1]]
              : null,
            capturedPiece: state.lastMove.capturedPiece
              ? { ...state.lastMove.capturedPiece }
              : null,
          }
        : null,
      chainCaptures: state.chainCaptures,
      viewerId,
      viewerColor,
      counts,
      capturedBy: {
        red: state.capturedBy.red.map((p) => ({ ...p })),
        black: state.capturedBy.black.map((p) => ({ ...p })),
      },
    };
  },

  getResult(state) {
    return state.result;
  },
};
