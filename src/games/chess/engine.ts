import { Chess, type PieceSymbol } from "chess.js";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  CAPTURE_SORT_ORDER,
  PIECE_MATERIAL_VALUE,
  PROMOTION_PIECES,
  type ChessAction,
  type ChessBoardSquare,
  type ChessColor,
  type ChessPieceType,
  type ChessState,
  type ChessView,
  type PromotionPiece,
} from "./types";

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

function positionKey(fen: string): string {
  const parts = fen.split(" ");
  return `${parts[0] ?? ""} ${parts[1] ?? "w"} ${parts[2] ?? "-"} ${parts[3] ?? "-"}`;
}

function turnColorFromFen(fen: string): ChessColor {
  const turn = fen.split(" ")[1];
  return turn === "b" ? "b" : "w";
}

function getActivePlayerId(state: ChessState): string | null {
  if (state.result !== null) return null;
  return turnColorFromFen(state.fen) === "w" ? state.whiteId : state.blackId;
}

function getPlayerName(players: SeatConfig[], playerId: string): string {
  return players.find((p) => p.id === playerId)?.name ?? "Player";
}

function isPromotionPiece(value: unknown): value is PromotionPiece {
  return (
    typeof value === "string" &&
    (PROMOTION_PIECES as readonly string[]).includes(value)
  );
}

function sortCaptured(pieces: string[]): string[] {
  return [...pieces].sort(
    (a, b) => (CAPTURE_SORT_ORDER[a] ?? 99) - (CAPTURE_SORT_ORDER[b] ?? 99)
  );
}

function findKingSquare(chess: Chess, color: ChessColor): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (cell && cell.type === "k" && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

function computeMaterial(chess: Chess): {
  white: number;
  black: number;
  advantage: number;
} {
  let white = 0;
  let black = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (!cell) continue;
      const val = PIECE_MATERIAL_VALUE[cell.type];
      if (cell.color === "w") white += val;
      else black += val;
    }
  }
  return { white, black, advantage: white - black };
}

function buildBoardMatrix(chess: Chess): (ChessBoardSquare | null)[][] {
  return chess.board().map((row) =>
    row.map((cell) =>
      cell
        ? {
            square: cell.square,
            type: cell.type as ChessPieceType,
            color: cell.color as ChessColor,
          }
        : null
    )
  );
}

function buildScores(
  whiteId: string,
  blackId: string,
  winnerId: string | null,
  isDraw: boolean
): Record<string, number> {
  if (isDraw) {
    return { [whiteId]: 0.5, [blackId]: 0.5 };
  }
  return {
    [whiteId]: winnerId === whiteId ? 1 : 0,
    [blackId]: winnerId === blackId ? 1 : 0,
  };
}

function evaluateStatusText(
  state: ChessState,
  turnColor: ChessColor,
  inCheck: boolean
): string {
  if (state.result) {
    return state.result.summary;
  }
  const activeId = turnColor === "w" ? state.whiteId : state.blackId;
  const activeName = getPlayerName(state.players, activeId);
  const colorLabel = turnColor === "w" ? "White" : "Black";
  if (inCheck) {
    return `${activeName} (${colorLabel}) is in check!`;
  }
  return `${colorLabel} to move — ${activeName}`;
}

export const engine: GameEngine<ChessState, ChessView, ChessAction> = {
  slug: "chess",

  createInitialState(players: SeatConfig[]) {
    if (players.length !== 2) {
      throw new Error(`Chess requires exactly 2 players, received ${players.length}.`);
    }

    const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const white = ordered[0];
    const black = ordered[1];
    const chess = new Chess();
    const fen = chess.fen();

    const state: ChessState = {
      fen,
      players: ordered,
      whiteId: white.id,
      blackId: black.id,
      historySan: [],
      positionCounts: { [positionKey(fen)]: 1 },
      lastMove: null,
      capturedByWhite: [],
      capturedByBlack: [],
      turnNumber: 1,
      resignedBy: null,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `${white.name} (White) vs ${black.name} (Black)`,
        payload: { whiteId: white.id, blackId: black.id },
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state: ChessState): string[] {
    const activeId = getActivePlayerId(state);
    return activeId ? [activeId] : [];
  },

  getLegalActions(state: ChessState, playerId: string): ChessAction[] {
    if (state.result !== null) return [];
    const activeId = getActivePlayerId(state);
    if (!activeId || activeId !== playerId) return [];

    const chess = new Chess(state.fen);
    const verboseMoves = chess.moves({ verbose: true });

    const actions: ChessAction[] = verboseMoves.map((move) => {
      if (move.promotion) {
        return {
          type: "move",
          from: move.from,
          to: move.to,
          promotion: move.promotion as PromotionPiece,
        };
      }
      return {
        type: "move",
        from: move.from,
        to: move.to,
      };
    });

    actions.push({ type: "resign" });
    return actions;
  },

  validateAction(
    state: ChessState,
    playerId: string,
    action: ChessAction
  ): ValidationResult {
    if (state.result !== null) {
      return { valid: false, reason: "The game has already ended." };
    }

    if (playerId !== state.whiteId && playerId !== state.blackId) {
      return { valid: false, reason: "You are not seated in this game." };
    }

    const activeId = getActivePlayerId(state);
    if (activeId !== playerId) {
      return { valid: false, reason: "It is not your turn." };
    }

    if (action.type === "resign") {
      return { valid: true };
    }

    if (action.type !== "move") {
      return { valid: false, reason: "Unknown action type." };
    }

    if (typeof action.from !== "string" || typeof action.to !== "string") {
      return { valid: false, reason: "Move requires 'from' and 'to' squares." };
    }

    if (action.promotion !== undefined && !isPromotionPiece(action.promotion)) {
      return {
        valid: false,
        reason: "Promotion piece must be 'q', 'r', 'b', or 'n'.",
      };
    }

    const chess = new Chess(state.fen);
    const candidates = chess
      .moves({ verbose: true })
      .filter((m) => m.from === action.from && m.to === action.to);

    if (candidates.length === 0) {
      return { valid: false, reason: "Illegal chess move." };
    }

    const requiresPromotion = candidates.some((m) => Boolean(m.promotion));
    if (requiresPromotion && !action.promotion) {
      return { valid: false, reason: "Please choose a promotion piece." };
    }
    if (!requiresPromotion && action.promotion !== undefined) {
      return { valid: false, reason: "This move does not promote a pawn." };
    }

    const exact = candidates.some(
      (m) => (m.promotion ?? undefined) === (action.promotion ?? undefined)
    );
    if (!exact) {
      return { valid: false, reason: "Illegal promotion choice." };
    }

    return { valid: true };
  },

  applyAction(state: ChessState, playerId: string, action: ChessAction) {
    const validation = engine.validateAction(state, playerId, action);
    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    const events: GameEvent[] = [];

    if (action.type === "resign") {
      const winnerId =
        playerId === state.whiteId ? state.blackId : state.whiteId;
      const loserName = getPlayerName(state.players, playerId);
      const winnerName = getPlayerName(state.players, winnerId);
      const result: GameResult = {
        winners: [winnerId],
        isDraw: false,
        scores: buildScores(state.whiteId, state.blackId, winnerId, false),
        summary: `${loserName} resigned. ${winnerName} wins!`,
        details: {
          reason: "resignation",
          resignedBy: playerId,
          plies: state.historySan.length,
        },
      };

      events.push(
        makeEvent("game_over", {
          actorId: winnerId,
          targetId: playerId,
          message: result.summary,
          payload: { reason: "resignation", winnerId, resignedBy: playerId },
        })
      );

      return {
        state: {
          ...state,
          turnNumber: state.turnNumber + 1,
          resignedBy: playerId,
          result,
        },
        events,
      };
    }

    const chess = new Chess(state.fen);
    const moved = chess.move(
      action.promotion
        ? { from: action.from, to: action.to, promotion: action.promotion }
        : { from: action.from, to: action.to }
    );

    const nextFen = chess.fen();
    const key = positionKey(nextFen);
    const nextRepetitionCount = (state.positionCounts[key] ?? 0) + 1;
    const nextPositionCounts: Record<string, number> = {
      ...state.positionCounts,
      [key]: nextRepetitionCount,
    };

    let capturedByWhite = state.capturedByWhite;
    let capturedByBlack = state.capturedByBlack;
    if (moved.captured) {
      if (moved.color === "w") {
        capturedByWhite = sortCaptured([...capturedByWhite, moved.captured]);
      } else {
        capturedByBlack = sortCaptured([...capturedByBlack, moved.captured]);
      }
    }

    const moverName = getPlayerName(state.players, playerId);
    const opponentId =
      playerId === state.whiteId ? state.blackId : state.whiteId;

    if (moved.captured) {
      events.push(
        makeEvent("piece_capture", {
          actorId: playerId,
          targetId: opponentId,
          message: `${moverName} captured a ${PIECE_NAMES[moved.captured]} (${moved.san})`,
          payload: {
            from: moved.from,
            to: moved.to,
            san: moved.san,
            piece: moved.piece,
            captured: moved.captured,
            color: moved.color,
          },
        })
      );
    } else {
      events.push(
        makeEvent("piece_move", {
          actorId: playerId,
          message: `${moverName} played ${moved.san}`,
          payload: {
            from: moved.from,
            to: moved.to,
            san: moved.san,
            piece: moved.piece,
            color: moved.color,
          },
        })
      );
    }

    if (moved.promotion) {
      events.push(
        makeEvent("piece_promote", {
          actorId: playerId,
          message: `${moverName} promoted a pawn to a ${PIECE_NAMES[moved.promotion]}`,
          payload: {
            from: moved.from,
            to: moved.to,
            san: moved.san,
            promotion: moved.promotion,
            color: moved.color,
          },
        })
      );
    }

    const nextHistorySan = [...state.historySan, moved.san];
    const material = computeMaterial(chess);
    let nextResult: GameResult | null = null;

    if (chess.isCheckmate()) {
      nextResult = {
        winners: [playerId],
        isDraw: false,
        scores: buildScores(state.whiteId, state.blackId, playerId, false),
        summary: `${moverName} wins by checkmate (${moved.san})!`,
        details: {
          reason: "checkmate",
          plies: nextHistorySan.length,
          materialAdvantage: material.advantage,
        },
      };
    } else if (chess.isStalemate()) {
      nextResult = {
        winners: [],
        isDraw: true,
        scores: buildScores(state.whiteId, state.blackId, null, true),
        summary: "Draw by stalemate.",
        details: { reason: "stalemate", plies: nextHistorySan.length },
      };
    } else if (chess.isInsufficientMaterial()) {
      nextResult = {
        winners: [],
        isDraw: true,
        scores: buildScores(state.whiteId, state.blackId, null, true),
        summary: "Draw by insufficient material.",
        details: {
          reason: "insufficient_material",
          plies: nextHistorySan.length,
        },
      };
    } else if (nextRepetitionCount >= 3) {
      nextResult = {
        winners: [],
        isDraw: true,
        scores: buildScores(state.whiteId, state.blackId, null, true),
        summary: "Draw by threefold repetition.",
        details: {
          reason: "threefold_repetition",
          plies: nextHistorySan.length,
        },
      };
    } else if (chess.isDrawByFiftyMoves()) {
      nextResult = {
        winners: [],
        isDraw: true,
        scores: buildScores(state.whiteId, state.blackId, null, true),
        summary: "Draw by the 50-move rule.",
        details: { reason: "fifty_move_rule", plies: nextHistorySan.length },
      };
    } else if (chess.isDraw()) {
      nextResult = {
        winners: [],
        isDraw: true,
        scores: buildScores(state.whiteId, state.blackId, null, true),
        summary: "Game drawn.",
        details: { reason: "draw", plies: nextHistorySan.length },
      };
    }

    if (!nextResult && chess.inCheck()) {
      const checkedColor = chess.turn() as ChessColor;
      const checkSquare = findKingSquare(chess, checkedColor);
      events.push(
        makeEvent("check", {
          actorId: playerId,
          targetId: opponentId,
          message: `Check! ${getPlayerName(state.players, opponentId)} must respond.`,
          payload: { square: checkSquare, color: checkedColor, san: moved.san },
        })
      );
    }

    if (nextResult) {
      events.push(
        makeEvent("game_over", {
          actorId: nextResult.winners[0] ?? null,
          message: nextResult.summary,
          payload: {
            winners: nextResult.winners,
            isDraw: nextResult.isDraw,
            reason: nextResult.details?.reason,
          },
        })
      );
    }

    const nextState: ChessState = {
      ...state,
      fen: nextFen,
      historySan: nextHistorySan,
      positionCounts: nextPositionCounts,
      lastMove: { from: moved.from, to: moved.to, san: moved.san },
      capturedByWhite,
      capturedByBlack,
      turnNumber: state.turnNumber + 1,
      result: nextResult,
    };

    return { state: nextState, events };
  },

  sanitizeState(state: ChessState): ChessView {
    const chess = new Chess(state.fen);
    const turnColor = chess.turn() as ChessColor;
    const inCheck = chess.inCheck();
    const checkSquare = inCheck ? findKingSquare(chess, turnColor) : null;
    const material = computeMaterial(chess);
    const activeId = getActivePlayerId(state);

    return {
      slug: "chess",
      players: state.players,
      currentPlayerIds: activeId ? [activeId] : [],
      statusText: evaluateStatusText(state, turnColor, inCheck),
      phase: state.result ? "finished" : "playing",
      turnNumber: state.turnNumber,
      result: state.result,
      scores: state.result
        ? state.result.scores
        : {
            [state.whiteId]: material.white,
            [state.blackId]: material.black,
          },
      board: buildBoardMatrix(chess),
      fen: state.fen,
      turnColor,
      inCheck,
      checkSquare,
      lastMove: state.lastMove,
      historySan: state.historySan,
      capturedByWhite: state.capturedByWhite,
      capturedByBlack: state.capturedByBlack,
      materialAdvantage: material.advantage,
      whiteId: state.whiteId,
      blackId: state.blackId,
      resignedBy: state.resignedBy,
    };
  },

  getResult(state: ChessState): GameResult | null {
    return state.result;
  },
};
