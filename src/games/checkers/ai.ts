import type { AIDifficulty, GameAI } from "@/lib/game-engine/types";
import {
  BOARD_SIZE,
  DRAW_PLY_LIMIT,
  type CheckersAction,
  type CheckersView,
} from "./types";

// Compact 64-square numeric encoding:
//  0 = empty, 1 = red man, 2 = red king, -1 = black man, -2 = black king
const EMPTY = 0;
const RED_MAN = 1;
const RED_KING = 2;
const BLACK_MAN = -1;
const BLACK_KING = -2;

// Bit-packed move: from (0..63) | to (0..63) << 6 | isCapture << 12 | isPromote << 13
const FLAG_CAPTURE = 1 << 12;
const FLAG_PROMOTE = 1 << 13;

const INF = 1_000_000;
const LOSS_SCORE = 100_000;
const HARD_NODE_CAP = 25_000;
const MAX_QUIESCENCE_DEPTH = 4;

const DEPTH_BY_DIFFICULTY: Record<AIDifficulty, number> = {
  easy: 2,
  medium: 4,
  hard: 7,
};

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

function packMove(
  from: number,
  to: number,
  isCapture: boolean,
  isPromote: boolean
): number {
  return (
    from |
    (to << 6) |
    (isCapture ? FLAG_CAPTURE : 0) |
    (isPromote ? FLAG_PROMOTE : 0)
  );
}

function getDirs(piece: number): readonly [number, number][] {
  if (piece === RED_KING || piece === BLACK_KING) return KING_DIRS;
  return piece === RED_MAN ? RED_DIRS : BLACK_DIRS;
}

function wouldPromote(piece: number, toRow: number): boolean {
  if (piece === RED_MAN) return toRow === 0;
  if (piece === BLACK_MAN) return toRow === BOARD_SIZE - 1;
  return false;
}

function encodeBoard(view: CheckersView): Int8Array {
  const board = new Int8Array(64);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = view.board[r][c];
      if (!piece) continue;
      const idx = (r << 3) | c;
      if (piece.color === "red") {
        board[idx] = piece.king ? RED_KING : RED_MAN;
      } else {
        board[idx] = piece.king ? BLACK_KING : BLACK_MAN;
      }
    }
  }
  return board;
}

function hasAnyJumpFrom(board: Int8Array, sq: number): boolean {
  const piece = board[sq];
  if (piece === EMPTY) return false;
  const side = piece > 0 ? 1 : -1;
  const r = sq >> 3;
  const c = sq & 7;
  const dirs = getDirs(piece);

  for (let i = 0; i < dirs.length; i++) {
    const dr = dirs[i][0];
    const dc = dirs[i][1];
    const toR = r + dr * 2;
    const toC = c + dc * 2;
    if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
    const mid = board[((r + dr) << 3) | (c + dc)];
    if (mid !== EMPTY && (mid > 0 ? 1 : -1) !== side) {
      if (board[(toR << 3) | toC] === EMPTY) {
        return true;
      }
    }
  }
  return false;
}

function generateMoves(
  board: Int8Array,
  side: 1 | -1,
  forcedSq: number,
  capturesOnly = false
): number[] {
  const jumps: number[] = [];

  if (forcedSq !== -1) {
    const piece = board[forcedSq];
    if (piece === EMPTY || (piece > 0 ? 1 : -1) !== side) return jumps;
    const r = forcedSq >> 3;
    const c = forcedSq & 7;
    const dirs = getDirs(piece);
    for (let i = 0; i < dirs.length; i++) {
      const dr = dirs[i][0];
      const dc = dirs[i][1];
      const toR = r + dr * 2;
      const toC = c + dc * 2;
      if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
      const mid = board[((r + dr) << 3) | (c + dc)];
      if (mid !== EMPTY && (mid > 0 ? 1 : -1) !== side) {
        const to = (toR << 3) | toC;
        if (board[to] === EMPTY) {
          jumps.push(packMove(forcedSq, to, true, wouldPromote(piece, toR)));
        }
      }
    }
    return jumps;
  }

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (piece === EMPTY || (piece > 0 ? 1 : -1) !== side) continue;
    const r = sq >> 3;
    const c = sq & 7;
    const dirs = getDirs(piece);
    for (let i = 0; i < dirs.length; i++) {
      const dr = dirs[i][0];
      const dc = dirs[i][1];
      const toR = r + dr * 2;
      const toC = c + dc * 2;
      if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
      const mid = board[((r + dr) << 3) | (c + dc)];
      if (mid !== EMPTY && (mid > 0 ? 1 : -1) !== side) {
        const to = (toR << 3) | toC;
        if (board[to] === EMPTY) {
          jumps.push(packMove(sq, to, true, wouldPromote(piece, toR)));
        }
      }
    }
  }

  if (jumps.length > 0 || capturesOnly) {
    return jumps;
  }

  const quiets: number[] = [];
  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (piece === EMPTY || (piece > 0 ? 1 : -1) !== side) continue;
    const r = sq >> 3;
    const c = sq & 7;
    const dirs = getDirs(piece);
    for (let i = 0; i < dirs.length; i++) {
      const dr = dirs[i][0];
      const dc = dirs[i][1];
      const toR = r + dr;
      const toC = c + dc;
      if (toR < 0 || toR >= 8 || toC < 0 || toC >= 8) continue;
      const to = (toR << 3) | toC;
      if (board[to] === EMPTY) {
        quiets.push(packMove(sq, to, false, wouldPromote(piece, toR)));
      }
    }
  }

  return quiets;
}

function moveOrderScore(move: number, preferredMove: number): number {
  if (move === preferredMove) return 10_000;
  let score = 0;
  if ((move & FLAG_CAPTURE) !== 0) score += 500;
  if ((move & FLAG_PROMOTE) !== 0) score += 300;
  const to = (move >> 6) & 63;
  const toR = to >> 3;
  const toC = to & 7;
  if (toR >= 2 && toR <= 5 && toC >= 2 && toC <= 5) {
    score += 12;
  }
  return score;
}

function orderMoves(moves: number[], preferredMove = -1): void {
  if (moves.length <= 1) return;
  moves.sort(
    (a, b) => moveOrderScore(b, preferredMove) - moveOrderScore(a, preferredMove)
  );
}

// Static evaluation from `side`'s perspective (positive = favorable for `side`).
function evaluate(board: Int8Array, side: 1 | -1): number {
  let redScore = 0;
  let blackScore = 0;
  let redMobility = 0;
  let blackMobility = 0;
  let redCount = 0;
  let blackCount = 0;
  let redKings = 0;
  let blackKings = 0;

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (piece === EMPTY) continue;

    const r = sq >> 3;
    const c = sq & 7;
    const isRed = piece > 0;
    const isKing = piece === RED_KING || piece === BLACK_KING;
    const pSide = isRed ? 1 : -1;

    let value = isKing ? 175 : 100;

    // Center control bonus
    if (r >= 3 && r <= 4 && c >= 2 && c <= 5) {
      value += isKing ? 18 : 12;
    } else if (r >= 2 && r <= 5 && c >= 1 && c <= 6) {
      value += isKing ? 8 : 5;
    }

    if (isKing) {
      // Slightly discourage kings idling on the rim
      if (r === 0 || r === 7 || c === 0 || c === 7) {
        value -= 4;
      }
      if (isRed) redKings++;
      else blackKings++;
    } else {
      // Back-row guard bonus (protects against opponent promotions)
      if ((isRed && r === 7) || (!isRed && r === 0)) {
        const isCorner = (isRed && c === 0) || (!isRed && c === 7);
        value += isCorner ? 10 : 16;
      }

      // Advancement bonus for men
      const advancement = isRed ? 7 - r : r;
      value += advancement * 4;
      if (advancement === 6) {
        value += 6;
      }
    }

    // Mobility (available step or jump squares)
    const dirs = getDirs(piece);
    let mob = 0;
    for (let i = 0; i < dirs.length; i++) {
      const dr = dirs[i][0];
      const dc = dirs[i][1];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
      const neighbor = board[(nr << 3) | nc];
      if (neighbor === EMPTY) {
        mob++;
      } else if ((neighbor > 0 ? 1 : -1) !== pSide) {
        const jr = r + dr * 2;
        const jc = c + dc * 2;
        if (
          jr >= 0 &&
          jr < 8 &&
          jc >= 0 &&
          jc < 8 &&
          board[(jr << 3) | jc] === EMPTY
        ) {
          mob += 2;
        }
      }
    }

    if (isRed) {
      redScore += value;
      redMobility += mob;
      redCount++;
    } else {
      blackScore += value;
      blackMobility += mob;
      blackCount++;
    }
  }

  redScore += redMobility * 3;
  blackScore += blackMobility * 3;

  // In sparse king endgames, gently pull the stronger side's pieces closer
  // to opposing pieces so Hard AI converts advantages instead of shuffling.
  const totalPieces = redCount + blackCount;
  if (totalPieces <= 6 && redCount > 0 && blackCount > 0 && (redKings > 0 || blackKings > 0)) {
    const materialDiff = redScore - blackScore;
    if (Math.abs(materialDiff) >= 80) {
      const strongIsRed = materialDiff > 0;
      let distSum = 0;
      let pairs = 0;
      for (let s1 = 0; s1 < 64; s1++) {
        const p1 = board[s1];
        if (p1 === EMPTY || (p1 > 0) !== strongIsRed) continue;
        const r1 = s1 >> 3;
        const c1 = s1 & 7;
        for (let s2 = 0; s2 < 64; s2++) {
          const p2 = board[s2];
          if (p2 === EMPTY || (p2 > 0) === strongIsRed) continue;
          distSum += Math.abs(r1 - (s2 >> 3)) + Math.abs(c1 - (s2 & 7));
          pairs++;
        }
      }
      if (pairs > 0) {
        const avgDist = distSum / pairs;
        const proximityBonus = Math.round((14 - avgDist) * 2.5);
        if (strongIsRed) redScore += proximityBonus;
        else blackScore += proximityBonus;
      }
    }
  }

  return (redScore - blackScore) * side;
}

interface SearchContext {
  nodes: number;
  nodeCap: number;
  aborted: boolean;
}

function negamax(
  board: Int8Array,
  depth: number,
  alpha: number,
  beta: number,
  side: 1 | -1,
  forcedSq: number,
  noProgressPlies: number,
  qDepth: number,
  ctx: SearchContext
): number {
  ctx.nodes++;
  if (ctx.nodes >= ctx.nodeCap) {
    ctx.aborted = true;
    return evaluate(board, side);
  }

  if (noProgressPlies >= DRAW_PLY_LIMIT && forcedSq === -1) {
    // Check if the side to move has any legal move first (block wins before draw).
    const probe = generateMoves(board, side, -1);
    if (probe.length === 0) {
      return -LOSS_SCORE - depth;
    }
    return 0;
  }

  const inChain = forcedSq !== -1;

  if (depth <= 0 && !inChain) {
    // Brief capture-only quiescence so mandatory jump sequences don't suffer horizon effects.
    if (qDepth < MAX_QUIESCENCE_DEPTH) {
      const captures = generateMoves(board, side, -1, true);
      if (captures.length > 0) {
        orderMoves(captures);
        let best = -INF;
        for (let i = 0; i < captures.length; i++) {
          const move = captures[i];
          const from = move & 63;
          const to = (move >> 6) & 63;
          const isPromote = (move & FLAG_PROMOTE) !== 0;
          const mid = (from + to) >> 1;

          const movedPiece = board[from];
          const capturedPiece = board[mid];

          board[from] = EMPTY;
          board[mid] = EMPTY;
          board[to] = isPromote ? (side === 1 ? RED_KING : BLACK_KING) : movedPiece;

          const continues = !isPromote && hasAnyJumpFrom(board, to);
          const score = continues
            ? negamax(board, 0, alpha, beta, side, to, 0, qDepth, ctx)
            : -negamax(board, 0, -beta, -alpha, (side === 1 ? -1 : 1), -1, 0, qDepth + 1, ctx);

          board[from] = movedPiece;
          board[mid] = capturedPiece;
          board[to] = EMPTY;

          if (ctx.aborted) return best === -INF ? evaluate(board, side) : best;
          if (score > best) best = score;
          if (score > alpha) alpha = score;
          if (alpha >= beta) break;
        }
        return best;
      }
    }
    return evaluate(board, side);
  }

  const moves = generateMoves(board, side, forcedSq);
  if (moves.length === 0) {
    return -LOSS_SCORE - depth;
  }

  orderMoves(moves);

  let best = -INF;
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const from = move & 63;
    const to = (move >> 6) & 63;
    const isCapture = (move & FLAG_CAPTURE) !== 0;
    const isPromote = (move & FLAG_PROMOTE) !== 0;

    const movedPiece = board[from];
    const wasKing = movedPiece === RED_KING || movedPiece === BLACK_KING;
    let mid = -1;
    let capturedPiece = EMPTY;

    board[from] = EMPTY;
    if (isCapture) {
      mid = (from + to) >> 1;
      capturedPiece = board[mid];
      board[mid] = EMPTY;
    }
    board[to] = isPromote ? (side === 1 ? RED_KING : BLACK_KING) : movedPiece;

    const nextNoProgress = isCapture || !wasKing ? 0 : noProgressPlies + 1;
    const continuesChain = isCapture && !isPromote && hasAnyJumpFrom(board, to);

    let score: number;
    if (continuesChain) {
      // Extend search depth while completing a mandatory multi-jump chain.
      score = negamax(
        board,
        depth,
        alpha,
        beta,
        side,
        to,
        nextNoProgress,
        qDepth,
        ctx
      );
    } else {
      score = -negamax(
        board,
        depth - 1,
        -beta,
        -alpha,
        side === 1 ? -1 : 1,
        -1,
        nextNoProgress,
        qDepth,
        ctx
      );
    }

    board[from] = movedPiece;
    if (mid !== -1) board[mid] = capturedPiece;
    board[to] = EMPTY;

    if (ctx.aborted) {
      return best === -INF ? evaluate(board, side) : best;
    }

    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  return best;
}

function searchRoot(
  board: Int8Array,
  moves: number[],
  depth: number,
  side: 1 | -1,
  noProgressPlies: number,
  ctx: SearchContext
): { bestMove: number; scores: number[]; completed: boolean } {
  const scores: number[] = new Array(moves.length).fill(-INF);
  let alpha = -INF;
  const beta = INF;
  let bestMove = moves[0];
  let bestScore = -INF;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const from = move & 63;
    const to = (move >> 6) & 63;
    const isCapture = (move & FLAG_CAPTURE) !== 0;
    const isPromote = (move & FLAG_PROMOTE) !== 0;

    const movedPiece = board[from];
    const wasKing = movedPiece === RED_KING || movedPiece === BLACK_KING;
    let mid = -1;
    let capturedPiece = EMPTY;

    board[from] = EMPTY;
    if (isCapture) {
      mid = (from + to) >> 1;
      capturedPiece = board[mid];
      board[mid] = EMPTY;
    }
    board[to] = isPromote ? (side === 1 ? RED_KING : BLACK_KING) : movedPiece;

    const nextNoProgress = isCapture || !wasKing ? 0 : noProgressPlies + 1;
    const continuesChain = isCapture && !isPromote && hasAnyJumpFrom(board, to);

    const score = continuesChain
      ? negamax(board, depth, alpha, beta, side, to, nextNoProgress, 0, ctx)
      : -negamax(
          board,
          depth - 1,
          -beta,
          -alpha,
          side === 1 ? -1 : 1,
          -1,
          nextNoProgress,
          0,
          ctx
        );

    board[from] = movedPiece;
    if (mid !== -1) board[mid] = capturedPiece;
    board[to] = EMPTY;

    if (ctx.aborted) {
      return { bestMove, scores, completed: false };
    }

    scores[i] = score;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) {
      alpha = score;
    }
  }

  return { bestMove, scores, completed: true };
}

function matchLegalAction(
  packedMove: number,
  legalActions: CheckersAction[]
): CheckersAction {
  const from = packedMove & 63;
  const to = (packedMove >> 6) & 63;
  const fromR = from >> 3;
  const fromC = from & 7;
  const toR = to >> 3;
  const toC = to & 7;

  const exact = legalActions.find(
    (action) =>
      action.from[0] === fromR &&
      action.from[1] === fromC &&
      action.to[0] === toR &&
      action.to[1] === toC
  );

  return exact ?? legalActions[0];
}

export const ai: GameAI<CheckersView, CheckersAction> = {
  chooseAction(view, playerId, difficulty, legalActions) {
    if (legalActions.length <= 1) {
      return legalActions[0];
    }

    const player = view.players.find((p) => p.id === playerId);
    const color = player ? player.color : view.currentColor;
    const side: 1 | -1 = color === "red" ? 1 : -1;
    const board = encodeBoard(view);
    const forcedSq = view.forcedPiece
      ? (view.forcedPiece[0] << 3) | view.forcedPiece[1]
      : -1;

    const moves = generateMoves(board, side, forcedSq);
    if (moves.length === 0) {
      return legalActions[0];
    }

    orderMoves(moves);

    const targetDepth = DEPTH_BY_DIFFICULTY[difficulty];
    const noProgressPlies = view.movesWithoutCaptureOrAdvance;

    if (difficulty === "easy") {
      // Evaluate every root move with an open window so slight noise picks natural ties.
      const ctx: SearchContext = { nodes: 0, nodeCap: HARD_NODE_CAP, aborted: false };
      let bestMove = moves[0];
      let bestNoisy = -INF;

      for (let i = 0; i < moves.length; i++) {
        const move = moves[i];
        const from = move & 63;
        const to = (move >> 6) & 63;
        const isCapture = (move & FLAG_CAPTURE) !== 0;
        const isPromote = (move & FLAG_PROMOTE) !== 0;
        const movedPiece = board[from];
        const wasKing = movedPiece === RED_KING || movedPiece === BLACK_KING;
        let mid = -1;
        let capturedPiece = EMPTY;

        board[from] = EMPTY;
        if (isCapture) {
          mid = (from + to) >> 1;
          capturedPiece = board[mid];
          board[mid] = EMPTY;
        }
        board[to] = isPromote ? (side === 1 ? RED_KING : BLACK_KING) : movedPiece;

        const nextNoProgress = isCapture || !wasKing ? 0 : noProgressPlies + 1;
        const continuesChain =
          isCapture && !isPromote && hasAnyJumpFrom(board, to);

        const score = continuesChain
          ? negamax(board, targetDepth, -INF, INF, side, to, nextNoProgress, 0, ctx)
          : -negamax(
              board,
              targetDepth - 1,
              -INF,
              INF,
              side === 1 ? -1 : 1,
              -1,
              nextNoProgress,
              0,
              ctx
            );

        board[from] = movedPiece;
        if (mid !== -1) board[mid] = capturedPiece;
        board[to] = EMPTY;

        const noise = (Math.random() - 0.5) * 36;
        const noisyScore = score + noise;
        if (noisyScore > bestNoisy) {
          bestNoisy = noisyScore;
          bestMove = move;
        }
      }

      return matchLegalAction(bestMove, legalActions);
    }

    if (difficulty === "medium") {
      const ctx: SearchContext = { nodes: 0, nodeCap: HARD_NODE_CAP, aborted: false };
      const res = searchRoot(board, moves, targetDepth, side, noProgressPlies, ctx);
      return matchLegalAction(res.bestMove, legalActions);
    }

    // Hard: iterative deepening up to depth 7 within a 25,000-node budget.
    const ctx: SearchContext = {
      nodes: 0,
      nodeCap: HARD_NODE_CAP,
      aborted: false,
    };
    let bestMove = moves[0];

    for (let depth = 1; depth <= targetDepth; depth++) {
      orderMoves(moves, bestMove);
      const res = searchRoot(board, moves, depth, side, noProgressPlies, ctx);
      if (res.completed) {
        bestMove = res.bestMove;
      } else {
        break;
      }
      // If we already spent more than half the budget, don't start an incomplete ply.
      if (ctx.nodes > HARD_NODE_CAP * 0.72 && depth >= 4) {
        break;
      }
    }

    return matchLegalAction(bestMove, legalActions);
  },
};
