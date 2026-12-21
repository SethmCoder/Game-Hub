import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawEndBanner,
  drawHeader,
  drawStone,
  drawWoodPanel,
  text,
} from "./shared";

const W = 780;
const H = 880;
const N = 15;
const SIZE = N * N;
const EMPTY = 0;
const PLAYER = 1;
const COMPUTER = 2;
const CAPTURE_GOAL = 10;

const BOARD_X = 110;
const BOARD_Y = 132;
const GAP = 40;

const DIRS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

interface State {
  status: VideoStatus;
  board: number[];
  turn: number;
  aiTimer: number;
  last: number;
  hover: number;
  playerCaptures: number;
  computerCaptures: number;
  winner: number;
  result: string;
  message: string;
  winLine: number[];
  moves: number;
  capturedFlash: number[];
  flash: number;
  winReason: string;
}

function create(): State {
  return {
    status: "ready",
    board: Array(SIZE).fill(EMPTY),
    turn: PLAYER,
    aiTimer: 0,
    last: -1,
    hover: -1,
    playerCaptures: 0,
    computerCaptures: 0,
    winner: 0,
    result: "",
    message: "You play ivory. Place five in a row, or capture five pairs.",
    winLine: [],
    moves: 0,
    capturedFlash: [],
    flash: 0,
    winReason: "",
  };
}

function insideBoard(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < N && y < N;
}

function at(x: number, y: number): number {
  return y * N + x;
}

function opponent(c: number): number {
  return c === PLAYER ? COMPUTER : PLAYER;
}

function lineThrough(board: number[], point: number, color: number): number[] {
  const x0 = point % N;
  const y0 = Math.floor(point / N);
  for (const [dx, dy] of DIRS) {
    const line = [point];
    for (const sign of [1, -1]) {
      let x = x0 + dx * sign;
      let y = y0 + dy * sign;
      while (insideBoard(x, y) && board[at(x, y)] === color) {
        if (sign === 1) line.push(at(x, y));
        else line.unshift(at(x, y));
        x += dx * sign;
        y += dy * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return [];
}

/** Captures pairs flanked by the stone just placed. Returns captured indices. */
function capturePairs(board: number[], point: number, color: number): number[] {
  const opp = opponent(color);
  const x0 = point % N;
  const y0 = Math.floor(point / N);
  const captured: number[] = [];
  for (const [dx, dy] of DIRS) {
    for (const sign of [1, -1]) {
      const sx = dx * sign;
      const sy = dy * sign;
      const x1 = x0 + sx;
      const y1 = y0 + sy;
      const x2 = x0 + sx * 2;
      const y2 = y0 + sy * 2;
      const x3 = x0 + sx * 3;
      const y3 = y0 + sy * 3;
      if (!insideBoard(x3, y3)) continue;
      if (board[at(x1, y1)] === opp && board[at(x2, y2)] === opp && board[at(x3, y3)] === color) {
        captured.push(at(x1, y1), at(x2, y2));
      }
    }
  }
  for (const c of captured) board[c] = EMPTY;
  return captured;
}

interface Outcome {
  captured: number[];
  line: number[];
}

function applyMove(board: number[], point: number, color: number): Outcome {
  board[point] = color;
  const line = lineThrough(board, point, color);
  const captured = capturePairs(board, point, color);
  return { captured, line };
}

function finishIfWon(s: State, color: number, outcome: Outcome): boolean {
  const captures = color === PLAYER ? s.playerCaptures : s.computerCaptures;
  if (outcome.line.length >= 5) {
    s.winLine = outcome.line;
    s.winReason = "five in a row";
  } else if (captures >= CAPTURE_GOAL) {
    s.winReason = "capturing five pairs";
  } else if (s.board.every((v) => v !== EMPTY)) {
    s.winner = 3;
    s.status = "over";
    s.result = "Draw";
    s.message = "The board is full and neither side won.";
    return true;
  } else {
    return false;
  }
  s.winner = color;
  if (color === PLAYER) {
    s.status = "won";
    s.result = "You won";
    s.message = `You won by ${s.winReason}.`;
  } else {
    s.status = "over";
    s.result = "Computer wins";
    s.message = `Computer won by ${s.winReason}.`;
  }
  return true;
}

function play(s: State, point: number, color: number): void {
  if (s.board[point] !== EMPTY) return;
  const outcome = applyMove(s.board, point, color);
  if (color === PLAYER) s.playerCaptures += outcome.captured.length;
  else s.computerCaptures += outcome.captured.length;
  s.capturedFlash = outcome.captured;
  s.flash = outcome.captured.length ? 0.9 : 0;
  s.last = point;
  s.moves++;
  if (finishIfWon(s, color, outcome)) return;
  s.turn = opponent(color);
  const cap = outcome.captured.length ? ` Captured ${outcome.captured.length / 2} ${outcome.captured.length === 2 ? "pair" : "pairs"}.` : "";
  if (s.turn === COMPUTER) {
    s.aiTimer = 0.55;
    s.message = `Computer is thinking…${cap}`;
  } else {
    s.message = `Your turn.${cap}`;
  }
}

function patternScore(length: number, openEnds: number): number {
  if (length >= 5) return 1000000;
  if (length === 4) return openEnds === 2 ? 100000 : openEnds === 1 ? 12000 : 0;
  if (length === 3) return openEnds === 2 ? 5000 : openEnds === 1 ? 500 : 0;
  if (length === 2) return openEnds === 2 ? 300 : openEnds === 1 ? 60 : 0;
  if (length === 1) return openEnds === 2 ? 15 : 4;
  return 0;
}

function evaluatePlacement(board: number[], point: number, color: number): number {
  const x0 = point % N;
  const y0 = Math.floor(point / N);
  let score = 0;
  for (const [dx, dy] of DIRS) {
    let length = 1;
    let openEnds = 0;
    for (const sign of [1, -1]) {
      let x = x0 + dx * sign;
      let y = y0 + dy * sign;
      while (insideBoard(x, y) && board[at(x, y)] === color) {
        length++;
        x += dx * sign;
        y += dy * sign;
      }
      if (insideBoard(x, y) && board[at(x, y)] === EMPTY) openEnds++;
    }
    score += patternScore(length, openEnds);

    // Broken lines: count stones with one gap, e.g. XX_X
    let span = 0;
    let gaps = 0;
    for (let k = -4; k <= 4; k++) {
      const x = x0 + dx * k;
      const y = y0 + dy * k;
      if (!insideBoard(x, y)) continue;
      const v = k === 0 ? color : board[at(x, y)];
      if (v === color) span++;
      else if (v === EMPTY) gaps++;
    }
    if (span >= 4 && gaps > 0) score += 150;
  }
  return score;
}

function capturesIfPlaced(board: number[], point: number, color: number): number {
  const opp = opponent(color);
  const x0 = point % N;
  const y0 = Math.floor(point / N);
  let n = 0;
  for (const [dx, dy] of DIRS) {
    for (const sign of [1, -1]) {
      const sx = dx * sign;
      const sy = dy * sign;
      const x3 = x0 + sx * 3;
      const y3 = y0 + sy * 3;
      if (!insideBoard(x3, y3)) continue;
      if (board[at(x0 + sx, y0 + sy)] === opp && board[at(x0 + sx * 2, y0 + sy * 2)] === opp && board[at(x3, y3)] === color) n += 2;
    }
  }
  return n;
}

/** Count own pairs that the opponent could capture on its next move. */
function vulnerablePairs(board: number[], color: number): number {
  const opp = opponent(color);
  let danger = 0;
  const seen = new Set<string>();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[at(x, y)] !== opp) continue;
      for (const [dx, dy] of DIRS) {
        for (const sign of [1, -1]) {
          const sx = dx * sign;
          const sy = dy * sign;
          const pts = [1, 2, 3].map((k) => [x + sx * k, y + sy * k]);
          if (!pts.every(([px, py]) => insideBoard(px, py))) continue;
          const a = board[at(pts[0][0], pts[0][1])];
          const b = board[at(pts[1][0], pts[1][1])];
          const c = board[at(pts[2][0], pts[2][1])];
          if (a === color && b === color && c === EMPTY) {
            const key = [at(pts[0][0], pts[0][1]), at(pts[1][0], pts[1][1])].sort((m, n) => m - n).join("-");
            if (!seen.has(key)) {
              seen.add(key);
              danger++;
            }
          }
        }
      }
    }
  }
  return danger;
}

function candidateMoves(board: number[]): number[] {
  const list: number[] = [];
  let any = false;
  const near = Array<boolean>(SIZE).fill(false);
  for (let i = 0; i < SIZE; i++) {
    if (board[i] === EMPTY) continue;
    any = true;
    const x = i % N;
    const y = Math.floor(i / N);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (insideBoard(nx, ny) && board[at(nx, ny)] === EMPTY) near[at(nx, ny)] = true;
      }
    }
  }
  if (!any) return [at(Math.floor(N / 2), Math.floor(N / 2))];
  for (let i = 0; i < SIZE; i++) if (near[i]) list.push(i);
  if (list.length === 0) {
    for (let i = 0; i < SIZE; i++) if (board[i] === EMPTY) list.push(i);
  }
  return list;
}

function winsImmediately(board: number[], point: number, color: number, captures: number): boolean {
  const copy = board.slice();
  const out = applyMove(copy, point, color);
  return out.line.length >= 5 || captures + out.captured.length >= CAPTURE_GOAL;
}

function chooseAiMove(s: State): number {
  const board = s.board;
  const candidates = candidateMoves(board);
  if (candidates.length === 0) return -1;

  for (const p of candidates) if (winsImmediately(board, p, COMPUTER, s.computerCaptures)) return p;
  const blocks = candidates.filter((p) => winsImmediately(board, p, PLAYER, s.playerCaptures));

  let best = candidates[0];
  let bestScore = -Infinity;
  const pool = blocks.length > 0 ? blocks : candidates;
  const myDangerBefore = vulnerablePairs(board, COMPUTER);

  for (const p of pool) {
    const copy = board.slice();
    const attack = evaluatePlacement(copy, p, COMPUTER);
    const defense = evaluatePlacement(copy, p, PLAYER);
    const outcome = applyMove(copy, p, COMPUTER);
    let score = attack + defense * 0.95;
    score += outcome.captured.length * 900;
    if (s.computerCaptures + outcome.captured.length >= CAPTURE_GOAL - 2) score += outcome.captured.length * 1500;
    if (s.playerCaptures >= CAPTURE_GOAL - 4) {
      // reduce opponent capture threats
    }
    const dangerAfter = vulnerablePairs(copy, COMPUTER);
    score -= dangerAfter * 700;
    score += (myDangerBefore - dangerAfter) * 100;
    const oppThreat = vulnerablePairs(copy, PLAYER);
    score += oppThreat * 250;

    // Opponent reply: penalize if opponent can win next.
    if (blocks.length === 0) {
      for (const q of candidateMoves(copy)) {
        if (winsImmediately(copy, q, PLAYER, s.playerCaptures)) {
          score -= 500000;
          break;
        }
      }
    }

    const x = p % N;
    const y = Math.floor(p / N);
    score -= (Math.abs(x - 7) + Math.abs(y - 7)) * 2;
    score += Math.random() * 8;
    if (blocks.includes(p)) score += 200000;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

function pointPos(i: number): { x: number; y: number } {
  return { x: BOARD_X + (i % N) * GAP, y: BOARD_Y + Math.floor(i / N) * GAP };
}

function pointAt(x: number, y: number): number {
  const gx = Math.round((x - BOARD_X) / GAP);
  const gy = Math.round((y - BOARD_Y) / GAP);
  if (!insideBoard(gx, gy)) return -1;
  const p = pointPos(at(gx, gy));
  if (Math.hypot(p.x - x, p.y - y) > GAP * 0.5) return -1;
  return at(gx, gy);
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.flash = Math.max(0, s.flash - dt);
  s.hover = pointAt(input.pointer.x, input.pointer.y);

  if (s.turn === COMPUTER) {
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    let move = chooseAiMove(s);
    if (move < 0 || s.board[move] !== EMPTY) {
      move = s.board.findIndex((v) => v === EMPTY);
    }
    if (move >= 0) play(s, move, COMPUTER);
    else finishIfWon(s, COMPUTER, { captured: [], line: [] });
    return;
  }

  if (!input.pointer.released) return;
  const point = pointAt(input.pointer.x, input.pointer.y);
  if (point < 0) return;
  if (s.board[point] !== EMPTY) {
    s.message = "That intersection is occupied.";
    return;
  }
  play(s, point, PLAYER);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Pente",
    "15 × 15 · Five in a row or capture five pairs",
    finished ? "over" : s.turn === PLAYER ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === PLAYER ? "Your turn" : "Computer's turn"
  );

  const span = (N - 1) * GAP;
  drawWoodPanel(ctx, BOARD_X - 46, BOARD_Y - 46, span + 92, span + 92, 22, "maple");

  ctx.strokeStyle = "rgba(50, 30, 12, 0.8)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    ctx.moveTo(BOARD_X, BOARD_Y + i * GAP);
    ctx.lineTo(BOARD_X + span, BOARD_Y + i * GAP);
    ctx.moveTo(BOARD_X + i * GAP, BOARD_Y);
    ctx.lineTo(BOARD_X + i * GAP, BOARD_Y + span);
  }
  ctx.stroke();

  for (const [x, y] of [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]]) {
    const p = pointPos(at(x, y));
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(50, 30, 12, 0.85)";
    ctx.fill();
  }

  if (s.flash > 0) {
    for (const i of s.capturedFlash) {
      const p = pointPos(i);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 107, 95, ${Math.min(1, s.flash * 1.2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  if (s.winLine.length >= 2) {
    const a = pointPos(s.winLine[0]);
    const b = pointPos(s.winLine[s.winLine.length - 1]);
    ctx.strokeStyle = s.winner === PLAYER ? "rgba(255, 214, 120, 0.85)" : "rgba(140, 195, 240, 0.85)";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  if (s.status === "playing" && s.turn === PLAYER && s.hover >= 0 && s.board[s.hover] === EMPTY) {
    const p = pointPos(s.hover);
    ctx.save();
    ctx.globalAlpha = 0.45 + Math.sin(time * 5) * 0.08;
    drawStone(ctx, p.x, p.y, GAP * 0.42, true);
    ctx.restore();
    const caps = capturesIfPlaced(s.board, s.hover, PLAYER);
    if (caps > 0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, GAP * 0.52, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(120, 210, 130, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  const winSet = new Set(s.winLine);
  for (let i = 0; i < SIZE; i++) {
    if (s.board[i] === EMPTY) continue;
    const p = pointPos(i);
    drawStone(ctx, p.x, p.y, GAP * 0.43, s.board[i] === PLAYER, s.board[i] === PLAYER ? undefined : "#365f88");
    if (i === s.last) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, GAP * 0.17, 0, Math.PI * 2);
      ctx.fillStyle = s.board[i] === PLAYER ? "#a33b32" : "#f0c975";
      ctx.fill();
    }
    if (winSet.has(i)) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, GAP * 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff1c4";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // Capture trackers
  const ty = 768;
  const drawTracker = (x: number, label: string, captured: number, light: boolean) => {
    text(ctx, label, x, ty, 15, light ? THEME.goldSoft : "#8fc0ea", "left", 750);
    for (let i = 0; i < 5; i++) {
      const cx = x + 12 + i * 32;
      const filled = captured >= (i + 1) * 2;
      ctx.beginPath();
      ctx.arc(cx, ty + 28, 11, 0, Math.PI * 2);
      if (filled) {
        ctx.fillStyle = light ? "#e9dcc2" : "#3f6f9c";
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.25)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx + 8, ty + 28, 11, 0, Math.PI * 2);
      if (filled) {
        ctx.fillStyle = light ? "#cdbf9f" : "#2e5278";
        ctx.fill();
      }
      ctx.strokeStyle = filled ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    text(ctx, `${captured}/${CAPTURE_GOAL}`, x + 190, ty + 28, 14, THEME.muted, "left", 650);
  };
  drawTracker(100, "Your captures", s.playerCaptures, true);
  drawTracker(440, "Computer captures", s.computerCaptures, false);
  text(ctx, s.message, W / 2, 846, 15, THEME.muted, "center", 600);

  if (finished) {
    drawEndBanner(
      ctx,
      W,
      704,
      s.winner === 3 ? "Draw — the board is full" : s.winner === PLAYER ? `You won by ${s.winReason}` : `Computer won by ${s.winReason}`,
      s.winner === PLAYER
    );
  }
}

export const pente: VideoDefinition<State> = {
  slug: "pente",
  width: W,
  height: H,
  hint: "Click an intersection to place a stone. Make five in a row, or capture five pairs by flanking exactly two enemy stones. A green ring marks a capturing move.",
  startLabel: "Click to start",
  touchButtons: [],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.playerCaptures * 30 + (s.status === "won" ? 500 : 0) + s.moves,
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Pente",
      message: finished ? s.message : s.turn === PLAYER ? "Your turn" : "Computer's turn",
      stats: [
        { label: "Your captures", value: `${s.playerCaptures}/${CAPTURE_GOAL}` },
        { label: "CPU captures", value: `${s.computerCaptures}/${CAPTURE_GOAL}` },
        { label: "Moves", value: String(s.moves) },
      ],
      summary: finished
        ? s.winner === PLAYER
          ? `You won Pente by ${s.winReason}. Captures: you ${s.playerCaptures}, computer ${s.computerCaptures}.`
          : s.winner === COMPUTER
            ? `Computer won Pente by ${s.winReason}. Captures: computer ${s.computerCaptures}, you ${s.playerCaptures}.`
            : "Pente ended in a draw because the board filled."
        : `Pente in progress. Captured stones: you ${s.playerCaptures}, computer ${s.computerCaptures}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
