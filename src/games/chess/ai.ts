import { Chess, type Move, type PieceSymbol } from "chess.js";
import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import { getStockfishMove } from "./stockfishWorker";
import type { ChessAction, ChessMoveAction, ChessView } from "./types";

const FALLBACK_DEPTH: Record<AIDifficulty, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
};

const MATE_SCORE = 100_000;
const INFINITY = 1_000_000;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

// Piece-square tables from White's perspective (index 0 = a8, index 63 = h1).
const PAWN_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST: readonly number[] = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST: readonly number[] = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_PST: readonly number[] = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST: readonly number[] = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_END_PST: readonly number[] = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

function getPstBonus(
  type: PieceSymbol,
  row: number,
  col: number,
  isWhite: boolean,
  isEndgame: boolean
): number {
  const idx = (isWhite ? row : 7 - row) * 8 + col;
  switch (type) {
    case "p":
      return PAWN_PST[idx];
    case "n":
      return KNIGHT_PST[idx];
    case "b":
      return BISHOP_PST[idx];
    case "r":
      return ROOK_PST[idx];
    case "q":
      return QUEEN_PST[idx];
    case "k":
      return isEndgame ? KING_END_PST[idx] : KING_MID_PST[idx];
  }
}

/**
 * Static evaluation from the perspective of the side to move (centipawns).
 */
function evaluatePosition(chess: Chess): number {
  const board = chess.board();
  let nonPawnMaterial = 0;
  let queensCount = 0;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (!cell || cell.type === "p" || cell.type === "k") continue;
      nonPawnMaterial += PIECE_VALUES[cell.type];
      if (cell.type === "q") queensCount += 1;
    }
  }

  const isEndgame = queensCount === 0 || nonPawnMaterial <= 2_600;
  let score = 0;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (!cell) continue;
      const isWhite = cell.color === "w";
      const val =
        PIECE_VALUES[cell.type] +
        getPstBonus(cell.type, r, c, isWhite, isEndgame);
      score += isWhite ? val : -val;
    }
  }

  return chess.turn() === "w" ? score : -score;
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    // MVV-LVA (Most Valuable Victim - Least Valuable Attacker)
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece] + 1_000;
  }
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion] + 900;
  }
  if (move.san.includes("+")) {
    score += 60;
  }
  if (move.san.includes("#")) {
    score += 50_000;
  }
  return score;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number
): number {
  if (chess.isCheckmate()) {
    return -MATE_SCORE + ply;
  }
  if (
    chess.isStalemate() ||
    chess.isInsufficientMaterial() ||
    chess.isDrawByFiftyMoves()
  ) {
    return 0;
  }
  if (depth <= 0) {
    return evaluatePosition(chess);
  }

  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    return chess.inCheck() ? -MATE_SCORE + ply : 0;
  }

  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));

  let best = -INFINITY;
  let currentAlpha = alpha;

  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -currentAlpha, ply + 1);
    chess.undo();

    if (score > best) {
      best = score;
    }
    if (score > currentAlpha) {
      currentAlpha = score;
    }
    if (currentAlpha >= beta) {
      break;
    }
  }

  return best;
}

function chooseMinimaxMove(
  fen: string,
  difficulty: AIDifficulty
): Move | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  const depth = FALLBACK_DEPTH[difficulty];

  const scored: { move: Move; score: number }[] = [];
  let alpha = -INFINITY;
  const beta = INFINITY;

  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, 1);
    chess.undo();
    scored.push({ move, score });

    // For easy mode keep alpha wide enough to collect near-best alternatives cleanly.
    if (difficulty !== "easy" && score > alpha) {
      alpha = score;
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const bestScore = scored[0].score;

  // Never throw away a forced mate; otherwise add subtle variety.
  if (bestScore >= MATE_SCORE - 100) {
    return scored[0].move;
  }

  const windowCp = difficulty === "easy" ? 75 : difficulty === "medium" ? 12 : 4;
  const pool = scored.filter((entry) => entry.score >= bestScore - windowCp);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return pick ? pick.move : scored[0].move;
}

function actionToUci(action: ChessMoveAction): string {
  return `${action.from}${action.to}${action.promotion ?? ""}`.toLowerCase();
}

export const ai: GameAI<ChessView, ChessAction> = {
  async chooseAction(
    view: ChessView,
    _playerId: string,
    difficulty: AIDifficulty,
    legalActions: ChessAction[]
  ): Promise<ChessAction> {
    if (legalActions.length === 0) {
      return { type: "resign" };
    }

    const moveActions = legalActions.filter(
      (action): action is ChessMoveAction => action.type === "move"
    );

    if (moveActions.length === 0) {
      return legalActions[0];
    }

    if (moveActions.length === 1) {
      return moveActions[0];
    }

    // 1. Prefer local single-threaded Stockfish WASM when running in a browser.
    if (typeof window !== "undefined" && typeof Worker !== "undefined") {
      try {
        const uci = await getStockfishMove(view.fen, difficulty);
        if (uci) {
          const normalized = uci.toLowerCase();
          const matched = moveActions.find(
            (action) => actionToUci(action) === normalized
          );
          if (matched) {
            return matched;
          }
        }
      } catch {
        // Fall through to pure-TypeScript minimax.
      }
    }

    // 2. Pure-TypeScript alpha-beta minimax + piece-square tables fallback.
    try {
      const chosen = chooseMinimaxMove(view.fen, difficulty);
      if (chosen) {
        const matched = moveActions.find(
          (action) =>
            action.from === chosen.from &&
            action.to === chosen.to &&
            (action.promotion ?? undefined) === (chosen.promotion ?? undefined)
        );
        if (matched) {
          return matched;
        }
      }
    } catch {
      // Defensive fallback below.
    }

    return moveActions[0];
  },
};
