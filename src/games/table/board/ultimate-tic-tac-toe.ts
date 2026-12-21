import {
  roundRect,
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawHeader,
  drawWoodPanel,
  text,
} from "./shared";

const W = 760;
const H = 860;
const PLAYER = 1;
const COMPUTER = 2;
const DRAWN = 3;

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const BOARD_X = 70;
const BOARD_Y = 120;
const BOARD_SIZE = 620;
const GAP = 18;
const SMALL = (BOARD_SIZE - GAP * 2) / 3;
const CELL = SMALL / 3;

interface Move {
  board: number;
  cell: number;
}

interface State {
  status: VideoStatus;
  cells: number[];
  small: number[];
  active: number;
  turn: number;
  aiTimer: number;
  last: Move | null;
  lastPlayer: Move | null;
  hover: Move | null;
  winner: number;
  winLine: number[] | null;
  moves: number;
  message: string;
  result: string;
}

function create(): State {
  return {
    status: "ready",
    cells: Array(81).fill(0),
    small: Array(9).fill(0),
    active: -1,
    turn: PLAYER,
    aiTimer: 0,
    last: null,
    lastPlayer: null,
    hover: null,
    winner: 0,
    winLine: null,
    moves: 0,
    message: "You are X and move first. Click any open square.",
    result: "",
  };
}

function idx(board: number, cell: number): number {
  return board * 9 + cell;
}

function lineWinner(values: number[], offset: number, stride = 1): { winner: number; line: number[] | null } {
  for (const line of LINES) {
    const a = values[offset + line[0] * stride];
    if (a !== PLAYER && a !== COMPUTER) continue;
    if (values[offset + line[1] * stride] === a && values[offset + line[2] * stride] === a) {
      return { winner: a, line };
    }
  }
  return { winner: 0, line: null };
}

function boardClosed(small: number[], board: number): boolean {
  return small[board] !== 0;
}

function refreshSmall(cells: number[], small: number[], board: number): void {
  if (small[board] !== 0) return;
  const { winner } = lineWinner(cells, board * 9);
  if (winner) {
    small[board] = winner;
    return;
  }
  let full = true;
  for (let c = 0; c < 9; c++) {
    if (cells[idx(board, c)] === 0) {
      full = false;
      break;
    }
  }
  if (full) small[board] = DRAWN;
}

function legalMoves(cells: number[], small: number[], active: number): Move[] {
  const moves: Move[] = [];
  const boards: number[] = [];
  if (active >= 0 && !boardClosed(small, active)) boards.push(active);
  else {
    for (let b = 0; b < 9; b++) if (!boardClosed(small, b)) boards.push(b);
  }
  for (const b of boards) {
    for (let c = 0; c < 9; c++) {
      if (cells[idx(b, c)] === 0) moves.push({ board: b, cell: c });
    }
  }
  return moves;
}

function isLegal(s: State, board: number, cell: number): boolean {
  if (board < 0 || board > 8 || cell < 0 || cell > 8) return false;
  if (s.cells[idx(board, cell)] !== 0) return false;
  if (boardClosed(s.small, board)) return false;
  if (s.active >= 0 && !boardClosed(s.small, s.active) && s.active !== board) return false;
  return true;
}

function applyMove(cells: number[], small: number[], move: Move, who: number): number {
  cells[idx(move.board, move.cell)] = who;
  refreshSmall(cells, small, move.board);
  return boardClosed(small, move.cell) ? -1 : move.cell;
}

function macroWinner(small: number[]): { winner: number; line: number[] | null } {
  return lineWinner(small, 0);
}

function smallScore(cells: number[], board: number, who: number): number {
  const opp = who === PLAYER ? COMPUTER : PLAYER;
  let score = 0;
  for (const line of LINES) {
    let mine = 0;
    let theirs = 0;
    for (const c of line) {
      const v = cells[idx(board, c)];
      if (v === who) mine++;
      else if (v === opp) theirs++;
    }
    if (theirs === 0) score += mine === 2 ? 12 : mine === 1 ? 2 : 0;
    if (mine === 0) score -= theirs === 2 ? 12 : theirs === 1 ? 2 : 0;
  }
  if (cells[idx(board, 4)] === who) score += 3;
  if (cells[idx(board, 4)] === opp) score -= 3;
  return score;
}

function evaluate(cells: number[], small: number[], active: number, perspective: number): number {
  const opp = perspective === PLAYER ? COMPUTER : PLAYER;
  let score = 0;
  const weights = [3, 2, 3, 2, 4, 2, 3, 2, 3];
  for (let b = 0; b < 9; b++) {
    if (small[b] === perspective) score += 120 * weights[b];
    else if (small[b] === opp) score -= 120 * weights[b];
    else if (small[b] === 0) score += smallScore(cells, b, perspective) * 0.8;
  }
  for (const line of LINES) {
    let mine = 0;
    let theirs = 0;
    let drawn = 0;
    for (const b of line) {
      if (small[b] === perspective) mine++;
      else if (small[b] === opp) theirs++;
      else if (small[b] === DRAWN) drawn++;
    }
    if (drawn > 0) continue;
    if (theirs === 0) score += mine === 2 ? 260 : mine === 1 ? 30 : 0;
    if (mine === 0) score -= theirs === 2 ? 280 : theirs === 1 ? 30 : 0;
  }
  if (active >= 0 && small[active] === 0) {
    // Being sent to a board is fine; slight preference isn't needed.
    score += 0;
  } else if (active === -1) {
    score += perspective === COMPUTER ? 4 : -4;
  }
  return score;
}

interface SearchCtx {
  nodes: number;
  limit: number;
}

function orderedMoves(cells: number[], small: number[], active: number, who: number): Move[] {
  const moves = legalMoves(cells, small, active);
  const scored = moves.map((m) => {
    const c = cells.slice();
    const sm = small.slice();
    const nextActive = applyMove(c, sm, m, who);
    let score = 0;
    const mw = macroWinner(sm);
    if (mw.winner === who) score += 100000;
    if (sm[m.board] === who && small[m.board] !== who) score += 500;
    if (m.cell === 4) score += 20;
    if (m.board === 4) score += 10;
    if (nextActive === -1) {
      const opp = who === PLAYER ? COMPUTER : PLAYER;
      const replies = legalMoves(c, sm, -1);
      if (replies.some((r) => {
        const c2 = c.slice();
        const s2 = sm.slice();
        applyMove(c2, s2, r, opp);
        return macroWinner(s2).winner === opp;
      })) score -= 2000;
      score -= 15;
    }
    score += Math.random() * 3;
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.m);
}

function negamax(
  cells: number[],
  small: number[],
  active: number,
  depth: number,
  alpha: number,
  beta: number,
  who: number,
  ctx: SearchCtx
): number {
  ctx.nodes++;
  const mw = macroWinner(small);
  if (mw.winner) return mw.winner === who ? 100000 + depth : -100000 - depth;
  const moves = legalMoves(cells, small, active);
  if (moves.length === 0) return 0;
  if (depth === 0 || ctx.nodes > ctx.limit) return evaluate(cells, small, active, who);

  const ordered = depth >= 2 ? orderedMoves(cells, small, active, who) : moves;
  let best = -Infinity;
  const opp = who === PLAYER ? COMPUTER : PLAYER;
  for (const m of ordered) {
    const c = cells.slice();
    const sm = small.slice();
    const nextActive = applyMove(c, sm, m, who);
    const value = -negamax(c, sm, nextActive, depth - 1, -beta, -alpha, opp, ctx);
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
    if (ctx.nodes > ctx.limit) break;
  }
  return best;
}

function chooseAiMove(s: State): Move | null {
  const moves = legalMoves(s.cells, s.small, s.active);
  if (moves.length === 0) return null;

  for (const m of moves) {
    const c = s.cells.slice();
    const sm = s.small.slice();
    applyMove(c, sm, m, COMPUTER);
    if (macroWinner(sm).winner === COMPUTER) return m;
  }
  const remaining = moves.length;
  const depth = remaining > 40 ? 3 : remaining > 18 ? 4 : 4;
  const ctx: SearchCtx = { nodes: 0, limit: 18000 };
  let bestMove = moves[0];
  let bestScore = -Infinity;
  const ordered = orderedMoves(s.cells, s.small, s.active, COMPUTER);
  for (const m of ordered) {
    const c = s.cells.slice();
    const sm = s.small.slice();
    const nextActive = applyMove(c, sm, m, COMPUTER);
    let score = -negamax(c, sm, nextActive, depth - 1, -Infinity, Infinity, PLAYER, ctx);
    if (macroWinner(sm).winner === COMPUTER) score = 1e6;
    // Avoid handing the player a free choice when a safer reply exists, unless it wins a board.
    score += Math.random() * 1.5;
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

function finishCheck(s: State): boolean {
  const mw = macroWinner(s.small);
  if (mw.winner) {
    s.winner = mw.winner;
    s.winLine = mw.line;
    if (mw.winner === PLAYER) {
      s.status = "won";
      s.result = "You won";
      s.message = "You claimed three small boards in a line.";
    } else {
      s.status = "over";
      s.result = "Computer wins";
      s.message = "The computer claimed three small boards in a line.";
    }
    return true;
  }
  if (legalMoves(s.cells, s.small, s.active).length === 0) {
    s.winner = DRAWN;
    s.status = "over";
    s.result = "Draw";
    s.message = "No moves remain and neither side has three boards in a line.";
    return true;
  }
  return false;
}

function play(s: State, move: Move, who: number): void {
  if (!isLegal(s, move.board, move.cell)) return;
  s.active = applyMove(s.cells, s.small, move, who);
  s.last = move;
  if (who === PLAYER) s.lastPlayer = move;
  s.moves++;
  if (finishCheck(s)) return;
  s.turn = who === PLAYER ? COMPUTER : PLAYER;
  if (s.turn === COMPUTER) {
    s.aiTimer = 0.55;
    s.message = "Computer is choosing a square…";
  } else {
    s.aiTimer = 0;
    if (s.active === -1) s.message = "You may play in any open small board. Highlighted squares are legal.";
    else s.message = `Play in the highlighted small board (${(s.active % 3) + 1}, ${Math.floor(s.active / 3) + 1}).`;
  }
}

function smallOrigin(board: number): { x: number; y: number } {
  const br = Math.floor(board / 3);
  const bc = board % 3;
  return {
    x: BOARD_X + bc * (SMALL + GAP),
    y: BOARD_Y + br * (SMALL + GAP),
  };
}

function cellCenter(board: number, cell: number): { x: number; y: number } {
  const o = smallOrigin(board);
  return {
    x: o.x + (cell % 3) * CELL + CELL / 2,
    y: o.y + Math.floor(cell / 3) * CELL + CELL / 2,
  };
}

function hitCell(x: number, y: number): Move | null {
  for (let b = 0; b < 9; b++) {
    const o = smallOrigin(b);
    if (x < o.x || y < o.y || x > o.x + SMALL || y > o.y + SMALL) continue;
    const cell = Math.min(2, Math.floor((y - o.y) / CELL)) * 3 + Math.min(2, Math.floor((x - o.x) / CELL));
    return { board: b, cell };
  }
  return null;
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  const p = input.pointer;
  s.hover = hitCell(p.x, p.y);

  if (s.turn === COMPUTER) {
    s.aiTimer -= dt;
    if (s.aiTimer <= 0) {
      const move = chooseAiMove(s);
      if (move && isLegal(s, move.board, move.cell)) play(s, move, COMPUTER);
      else if (!finishCheck(s)) {
        const fallback = legalMoves(s.cells, s.small, s.active)[0];
        if (fallback) play(s, fallback, COMPUTER);
        else finishCheck(s);
      }
    }
    return;
  }

  if (p.released) {
    const hit = hitCell(p.x, p.y);
    if (hit && isLegal(s, hit.board, hit.cell)) play(s, hit, PLAYER);
    else if (hit) s.message = "That square is not legal. Play in a highlighted square.";
  }
}

function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, who: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (who === PLAYER) {
    ctx.strokeStyle = "#f3d38a";
    ctx.shadowColor = "rgba(240, 201, 117, 0.45)";
    ctx.shadowBlur = 8;
    ctx.lineWidth = Math.max(3, size * 0.13);
    const d = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(x - d, y - d);
    ctx.lineTo(x + d, y + d);
    ctx.moveTo(x + d, y - d);
    ctx.lineTo(x - d, y + d);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#8fc0ea";
    ctx.shadowColor = "rgba(110, 168, 216, 0.4)";
    ctx.shadowBlur = 8;
    ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.beginPath();
    ctx.arc(x, y, size * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "over" || s.status === "won";
  const turn = finished ? "over" : s.turn === PLAYER ? "player" : "computer";
  const turnLabel = finished
    ? s.result || "Finished"
    : s.status === "ready"
      ? "Ready"
      : s.turn === PLAYER
        ? "Your turn · X"
        : "Computer · O";
  drawHeader(ctx, W, "Ultimate Tic-Tac-Toe", "Win three small boards in a row", turn, turnLabel);

  drawWoodPanel(ctx, BOARD_X - 28, BOARD_Y - 28, BOARD_SIZE + 56, BOARD_SIZE + 56, 22, "walnut");

  const legal = s.status === "playing" && s.turn === PLAYER ? legalMoves(s.cells, s.small, s.active) : [];
  const legalSet = new Set(legal.map((m) => idx(m.board, m.cell)));
  const playableBoards = new Set(legal.map((m) => m.board));

  for (let b = 0; b < 9; b++) {
    const o = smallOrigin(b);
    const activeHere = playableBoards.has(b) && s.turn === PLAYER && s.status === "playing";
    roundRect(ctx, o.x, o.y, SMALL, SMALL, 10);
    const bg = ctx.createLinearGradient(o.x, o.y, o.x + SMALL, o.y + SMALL);
    if (s.small[b] === PLAYER) {
      bg.addColorStop(0, "rgba(217, 171, 78, 0.30)");
      bg.addColorStop(1, "rgba(120, 82, 30, 0.30)");
    } else if (s.small[b] === COMPUTER) {
      bg.addColorStop(0, "rgba(80, 130, 180, 0.32)");
      bg.addColorStop(1, "rgba(30, 55, 85, 0.32)");
    } else if (s.small[b] === DRAWN) {
      bg.addColorStop(0, "rgba(90, 84, 76, 0.45)");
      bg.addColorStop(1, "rgba(45, 40, 35, 0.45)");
    } else {
      bg.addColorStop(0, "#e8d3ad");
      bg.addColorStop(1, "#cbae80");
    }
    ctx.fillStyle = bg;
    ctx.fill();

    if (activeHere) {
      const pulse = 0.45 + Math.sin(time * 4) * 0.15;
      roundRect(ctx, o.x - 3, o.y - 3, SMALL + 6, SMALL + 6, 12);
      ctx.strokeStyle = `rgba(255, 222, 140, ${pulse})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (s.turn === COMPUTER && s.status === "playing" && !boardClosed(s.small, b) && (s.active === -1 || s.active === b)) {
      roundRect(ctx, o.x - 2, o.y - 2, SMALL + 4, SMALL + 4, 12);
      ctx.strokeStyle = "rgba(143, 192, 234, 0.45)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.strokeStyle = "rgba(70, 42, 22, 0.55)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(o.x + i * CELL, o.y + 8);
      ctx.lineTo(o.x + i * CELL, o.y + SMALL - 8);
      ctx.moveTo(o.x + 8, o.y + i * CELL);
      ctx.lineTo(o.x + SMALL - 8, o.y + i * CELL);
    }
    ctx.stroke();

    const smallWin = s.small[b] === PLAYER || s.small[b] === COMPUTER ? lineWinner(s.cells, b * 9).line : null;
    if (smallWin) {
      const a = cellCenter(b, smallWin[0]);
      const c = cellCenter(b, smallWin[2]);
      ctx.strokeStyle = s.small[b] === PLAYER ? "rgba(180, 120, 30, 0.55)" : "rgba(40, 90, 140, 0.55)";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }

    for (let c = 0; c < 9; c++) {
      const center = cellCenter(b, c);
      const v = s.cells[idx(b, c)];
      const isLast = s.last && s.last.board === b && s.last.cell === c;
      if (isLast) {
        roundRect(ctx, center.x - CELL / 2 + 4, center.y - CELL / 2 + 4, CELL - 8, CELL - 8, 8);
        ctx.fillStyle = "rgba(255, 210, 110, 0.35)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 225, 150, 0.9)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (v === 0 && legalSet.has(idx(b, c))) {
        const hovered = s.hover && s.hover.board === b && s.hover.cell === c;
        ctx.beginPath();
        ctx.arc(center.x, center.y, hovered ? 9 : 5, 0, Math.PI * 2);
        ctx.fillStyle = hovered ? "rgba(120, 78, 20, 0.75)" : "rgba(110, 72, 28, 0.32)";
        ctx.fill();
        if (hovered) drawMark(ctx, center.x, center.y, CELL, PLAYER, 0.35);
      }
      if (v !== 0) drawMark(ctx, center.x, center.y, CELL, v, s.small[b] !== 0 ? 0.45 : 1);
    }

    if (s.small[b] === PLAYER || s.small[b] === COMPUTER) {
      drawMark(ctx, o.x + SMALL / 2, o.y + SMALL / 2, SMALL * 0.95, s.small[b], 0.9);
    } else if (s.small[b] === DRAWN) {
      text(ctx, "Drawn", o.x + SMALL / 2, o.y + SMALL / 2, 24, "rgba(245, 240, 230, 0.7)", "center", 800);
    }
  }

  if (s.winLine && (s.winner === PLAYER || s.winner === COMPUTER)) {
    const aBoard = s.winLine[0];
    const cBoard = s.winLine[2];
    const ao = smallOrigin(aBoard);
    const co = smallOrigin(cBoard);
    ctx.strokeStyle = s.winner === PLAYER ? "rgba(255, 220, 130, 0.95)" : "rgba(150, 205, 245, 0.95)";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(ao.x + SMALL / 2, ao.y + SMALL / 2);
    ctx.lineTo(co.x + SMALL / 2, co.y + SMALL / 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  let playerBoards = 0;
  let computerBoards = 0;
  for (const v of s.small) {
    if (v === PLAYER) playerBoards++;
    if (v === COMPUTER) computerBoards++;
  }
  text(ctx, `Your boards  ${playerBoards}`, 90, 782, 17, THEME.goldSoft, "left", 700);
  text(ctx, `Computer boards  ${computerBoards}`, W - 90, 782, 17, "#8fc0ea", "right", 700);
  text(ctx, s.message, W / 2, 814, 15, THEME.muted, "center", 600);

  if (finished) {
    drawEndBanner(ctx, W, 748 - 70 + 4, s.winner === DRAWN ? "Draw — neither side won" : s.winner === PLAYER ? "You won the match" : "Computer won the match", s.winner === PLAYER);
  }
}

function countBoards(s: State, who: number): number {
  return s.small.filter((v) => v === who).length;
}

export const ultimateTicTacToe: VideoDefinition<State> = {
  slug: "ultimate-tic-tac-toe",
  width: W,
  height: H,
  hint: "Click an open square. Your square sends the computer to the matching small board. Win three small boards in a line.",
  startLabel: "Click to start",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const mine = countBoards(s, PLAYER);
    const theirs = countBoards(s, COMPUTER);
    const finished = s.status === "won" || s.status === "over";
    return {
      score: mine * 100 + (s.status === "won" ? 500 : 0),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Ultimate Tic-Tac-Toe",
      message: finished ? s.message : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "You", value: `${mine} boards` },
        { label: "Computer", value: `${theirs} boards` },
        { label: "Moves", value: String(s.moves) },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? `You won Ultimate Tic-Tac-Toe with ${mine} small boards to the computer's ${theirs}.`
          : s.winner === COMPUTER
            ? `Computer won Ultimate Tic-Tac-Toe with ${theirs} small boards to your ${mine}.`
            : `Ultimate Tic-Tac-Toe ended in a draw, ${mine} small boards to ${theirs}.`
        : `Ultimate Tic-Tac-Toe in progress: you ${mine}, computer ${theirs}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
