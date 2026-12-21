import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  THEME,
  drawBackground,
  drawButton,
  drawEndBanner,
  drawHeader,
  drawStone,
  drawWoodPanel,
  inside,
  text,
  withAlpha,
  type ButtonSpec,
} from "./shared";

const W = 780;
const H = 880;
const N = 9;
const SIZE = N * N;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const KOMI = 6.5;

const BOARD_X = 120;
const BOARD_Y = 140;
const GAP = 64;

const PASS_BUTTON: ButtonSpec = { id: "pass", label: "Pass", x: 300, y: 786, w: 180, h: 48 };

interface Score {
  black: number;
  white: number;
  blackTerritory: number;
  whiteTerritory: number;
  territory: number[];
}

interface State {
  status: VideoStatus;
  board: number[];
  turn: number;
  aiTimer: number;
  koPoint: number;
  previous: string;
  history: Set<string>;
  passes: number;
  last: number;
  hover: number;
  blackCaptures: number;
  whiteCaptures: number;
  moves: number;
  winner: number;
  result: string;
  message: string;
  finalScore: Score | null;
  pointerX: number;
  pointerY: number;
  lastPassBy: number;
  capturedFlash: number[];
  flash: number;
}

function create(): State {
  return {
    status: "ready",
    board: Array(SIZE).fill(EMPTY),
    turn: BLACK,
    aiTimer: 0,
    koPoint: -1,
    previous: "",
    history: new Set<string>([Array(SIZE).fill(0).join("")]),
    passes: 0,
    last: -1,
    hover: -1,
    blackCaptures: 0,
    whiteCaptures: 0,
    moves: 0,
    winner: 0,
    result: "",
    message: "You play Black. Click an intersection to place a stone, or pass.",
    finalScore: null,
    pointerX: -1,
    pointerY: -1,
    lastPassBy: 0,
    capturedFlash: [],
    flash: 0,
  };
}

function opponent(c: number): number {
  return c === BLACK ? WHITE : BLACK;
}

function neighbors(i: number): number[] {
  const x = i % N;
  const y = Math.floor(i / N);
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < N - 1) out.push(i + 1);
  if (y > 0) out.push(i - N);
  if (y < N - 1) out.push(i + N);
  return out;
}

function group(board: number[], start: number): { stones: number[]; liberties: Set<number> } {
  const color = board[start];
  const stones: number[] = [];
  const liberties = new Set<number>();
  const seen = new Set<number>([start]);
  const stack = [start];
  while (stack.length) {
    const cur = stack.pop()!;
    stones.push(cur);
    for (const n of neighbors(cur)) {
      if (board[n] === EMPTY) liberties.add(n);
      else if (board[n] === color && !seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return { stones, liberties };
}

interface PlayResult {
  board: number[];
  captured: number[];
}

/** Returns resulting board if legal, otherwise null. Checks suicide and simple ko / superko. */
function tryPlay(board: number[], point: number, color: number, koPoint: number, history?: Set<string>): PlayResult | null {
  if (point < 0 || point >= SIZE || board[point] !== EMPTY) return null;
  if (point === koPoint) return null;
  const next = board.slice();
  next[point] = color;
  const opp = opponent(color);
  const captured: number[] = [];
  const checked = new Set<number>();
  for (const n of neighbors(point)) {
    if (next[n] !== opp || checked.has(n)) continue;
    const g = group(next, n);
    for (const s of g.stones) checked.add(s);
    if (g.liberties.size === 0) {
      for (const s of g.stones) {
        next[s] = EMPTY;
        captured.push(s);
      }
    }
  }
  if (captured.length === 0 && group(next, point).liberties.size === 0) return null;
  if (history && history.has(next.join(""))) return null;
  return { board: next, captured };
}

function legalPoints(s: State, color: number): number[] {
  const list: number[] = [];
  for (let i = 0; i < SIZE; i++) {
    if (s.board[i] !== EMPTY) continue;
    if (tryPlay(s.board, i, color, s.koPoint, s.history)) list.push(i);
  }
  return list;
}

function scoreBoard(board: number[]): Score {
  let black = 0;
  let white = 0;
  const territory = Array<number>(SIZE).fill(0);
  const seen = Array<boolean>(SIZE).fill(false);
  for (let i = 0; i < SIZE; i++) {
    if (board[i] === BLACK) black++;
    if (board[i] === WHITE) white++;
  }
  let blackTerritory = 0;
  let whiteTerritory = 0;
  for (let i = 0; i < SIZE; i++) {
    if (board[i] !== EMPTY || seen[i]) continue;
    const region: number[] = [];
    const borders = new Set<number>();
    const stack = [i];
    seen[i] = true;
    while (stack.length) {
      const cur = stack.pop()!;
      region.push(cur);
      for (const n of neighbors(cur)) {
        if (board[n] === EMPTY) {
          if (!seen[n]) {
            seen[n] = true;
            stack.push(n);
          }
        } else borders.add(board[n]);
      }
    }
    if (borders.size === 1) {
      const owner = [...borders][0];
      for (const p of region) territory[p] = owner;
      if (owner === BLACK) blackTerritory += region.length;
      else whiteTerritory += region.length;
    }
  }
  return {
    black: black + blackTerritory,
    white: white + whiteTerritory + KOMI,
    blackTerritory,
    whiteTerritory,
    territory,
  };
}

function isEye(board: number[], point: number, color: number): boolean {
  if (board[point] !== EMPTY) return false;
  for (const n of neighbors(point)) if (board[n] !== color) return false;
  const x = point % N;
  const y = Math.floor(point / N);
  const diagonals: number[] = [];
  for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < N && ny < N) diagonals.push(board[ny * N + nx]);
  }
  const opp = opponent(color);
  const hostile = diagonals.filter((v) => v === opp).length;
  const onEdge = diagonals.length < 4;
  return onEdge ? hostile === 0 : hostile <= 1;
}

function libertiesOf(board: number[], point: number): number {
  return group(board, point).liberties.size;
}

function chooseAiMove(s: State): number {
  const legal = legalPoints(s, WHITE);
  if (legal.length === 0) return -1;

  let best = -1;
  let bestScore = -Infinity;
  const stones = s.board.filter((v) => v !== EMPTY).length;

  for (const p of legal) {
    const result = tryPlay(s.board, p, WHITE, s.koPoint, s.history);
    if (!result) continue;
    let score = Math.random() * 1.5;

    if (isEye(s.board, p, WHITE)) score -= 80;
    if (isEye(s.board, p, BLACK) && result.captured.length === 0) score -= 4;

    score += result.captured.length * 30;

    // Save own groups in atari.
    for (const n of neighbors(p)) {
      if (s.board[n] === WHITE && libertiesOf(s.board, n) === 1) {
        const g = group(s.board, n);
        const after = group(result.board, p).liberties.size;
        if (after > 1) score += 18 + g.stones.length * 6;
      }
      if (s.board[n] === BLACK) {
        const before = libertiesOf(s.board, n);
        if (before === 2) score += 6;
        if (result.board[n] === BLACK && libertiesOf(result.board, n) === 1) score += 9 + group(result.board, n).stones.length * 2;
      }
    }

    const ownLib = group(result.board, p).liberties.size;
    if (ownLib === 1 && result.captured.length === 0) score -= 25;
    score += Math.min(ownLib, 4) * 1.5;

    // Prefer contact and influence, avoid first-line early.
    const x = p % N;
    const y = Math.floor(p / N);
    const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
    if (stones < 30 && edge === 0) score -= 6;
    if (stones < 20 && edge === 1) score -= 1;
    if (edge === 2 || edge === 3) score += 2;

    let friendly = 0;
    let enemy = 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const v = s.board[ny * N + nx];
        const d = Math.abs(dx) + Math.abs(dy);
        if (v === WHITE) friendly += d <= 1 ? 2 : 0.6;
        if (v === BLACK) enemy += d <= 1 ? 2 : 0.8;
      }
    }
    score += Math.min(friendly, 5) * 0.8 + Math.min(enemy, 5) * 1.1;
    if (friendly === 0 && enemy === 0 && stones > 6) score -= 3;

    // Avoid fillingDame? Neutral points are fine late; filling own territory is bad.
    const beforeScore = scoreBoard(s.board);
    if (beforeScore.territory[p] === WHITE) score -= 30;

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  // Pass when remaining moves are poor, especially filling own eyes or territory.
  if (bestScore < -10) return -1;
  if (s.passes === 1 && bestScore < 2 && stones > 40) return -1;
  if (stones >= SIZE - 4 && bestScore < 5) return -1;
  return best;
}

function endGame(s: State): void {
  const score = scoreBoard(s.board);
  s.finalScore = score;
  if (score.black > score.white) {
    s.winner = BLACK;
    s.status = "won";
    s.result = "You won";
    s.message = `You won by ${(score.black - score.white).toFixed(1)} points.`;
  } else if (score.white > score.black) {
    s.winner = WHITE;
    s.status = "over";
    s.result = "Computer wins";
    s.message = `Computer won by ${(score.white - score.black).toFixed(1)} points.`;
  } else {
    s.winner = 3;
    s.status = "over";
    s.result = "Draw";
    s.message = "The scores are tied.";
  }
}

function doPass(s: State, color: number): void {
  s.passes++;
  s.lastPassBy = color;
  s.koPoint = -1;
  s.moves++;
  s.last = -1;
  if (s.passes >= 2) {
    endGame(s);
    return;
  }
  s.turn = opponent(color);
  if (s.turn === WHITE) {
    s.aiTimer = 0.55;
    s.message = "You passed. Computer is thinking…";
  } else {
    s.message = "Computer passed. Pass as well to end the game and count the score, or keep playing.";
  }
}

function doPlay(s: State, point: number, color: number): boolean {
  const result = tryPlay(s.board, point, color, s.koPoint, s.history);
  if (!result) return false;
  const before = s.board.join("");
  s.board = result.board;
  s.previous = before;
  s.history.add(s.board.join(""));
  // Simple ko: a single stone captured by a single stone that now has one liberty.
  s.koPoint = -1;
  if (result.captured.length === 1) {
    const g = group(s.board, point);
    if (g.stones.length === 1 && g.liberties.size === 1) s.koPoint = result.captured[0];
  }
  if (color === BLACK) s.blackCaptures += result.captured.length;
  else s.whiteCaptures += result.captured.length;
  s.capturedFlash = result.captured;
  s.flash = result.captured.length ? 0.8 : 0;
  s.last = point;
  s.passes = 0;
  s.lastPassBy = 0;
  s.moves++;
  s.turn = opponent(color);

  // Safety cap against endless games.
  if (s.moves >= 400) {
    endGame(s);
    return true;
  }

  const capText = result.captured.length ? ` Captured ${result.captured.length}.` : "";
  if (s.turn === WHITE) {
    s.aiTimer = 0.6;
    s.message = `Computer is thinking…${capText}`;
  } else {
    s.message = `Your turn.${capText}`;
  }
  return true;
}

function pointPos(i: number): { x: number; y: number } {
  return { x: BOARD_X + (i % N) * GAP, y: BOARD_Y + Math.floor(i / N) * GAP };
}

function pointAt(x: number, y: number): number {
  const gx = Math.round((x - BOARD_X) / GAP);
  const gy = Math.round((y - BOARD_Y) / GAP);
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return -1;
  const p = pointPos(gy * N + gx);
  if (Math.hypot(p.x - x, p.y - y) > GAP * 0.48) return -1;
  return gy * N + gx;
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  if (s.status !== "playing") return;
  s.flash = Math.max(0, s.flash - dt);
  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;
  s.hover = pointAt(p.x, p.y);

  if (s.turn === WHITE) {
    s.aiTimer -= dt;
    if (s.aiTimer > 0) return;
    const move = chooseAiMove(s);
    if (move < 0 || !doPlay(s, move, WHITE)) doPass(s, WHITE);
    return;
  }

  if (input.pressed("space") || (p.released && inside(PASS_BUTTON, p.x, p.y))) {
    doPass(s, BLACK);
    return;
  }

  if (!p.released) return;
  const point = pointAt(p.x, p.y);
  if (point < 0) return;
  if (s.board[point] !== EMPTY) {
    s.message = "That intersection is occupied.";
    return;
  }
  if (!doPlay(s, point, BLACK)) {
    if (point === s.koPoint) s.message = "Ko: you cannot immediately recapture that stone.";
    else if (s.history.has("") ) s.message = "That move is illegal.";
    else s.message = "That move is illegal: it would be suicide or repeat an earlier position.";
  }
}

const COLS = "ABCDEFGHJ";

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Go",
    `9 × 9 · You are Black · White komi ${KOMI}`,
    finished ? "over" : s.turn === BLACK ? "player" : "computer",
    finished ? s.result : s.status === "ready" ? "Ready" : s.turn === BLACK ? "Your turn · Black" : "Computer · White"
  );

  const span = (N - 1) * GAP;
  drawWoodPanel(ctx, BOARD_X - 62, BOARD_Y - 62, span + 124, span + 124, 22, "maple");

  ctx.strokeStyle = "rgba(48, 28, 12, 0.85)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    ctx.moveTo(BOARD_X, BOARD_Y + i * GAP);
    ctx.lineTo(BOARD_X + span, BOARD_Y + i * GAP);
    ctx.moveTo(BOARD_X + i * GAP, BOARD_Y);
    ctx.lineTo(BOARD_X + i * GAP, BOARD_Y + span);
  }
  ctx.stroke();

  for (const [x, y] of [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]]) {
    const p = pointPos(y * N + x);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(48, 28, 12, 0.9)";
    ctx.fill();
  }

  for (let i = 0; i < N; i++) {
    text(ctx, COLS[i], BOARD_X + i * GAP, BOARD_Y - 36, 13, "rgba(60, 35, 15, 0.75)", "center", 700);
    text(ctx, String(N - i), BOARD_X - 36, BOARD_Y + i * GAP, 13, "rgba(60, 35, 15, 0.75)", "center", 700);
  }

  if (finished && s.finalScore) {
    for (let i = 0; i < SIZE; i++) {
      const owner = s.finalScore.territory[i];
      if (!owner || s.board[i] !== EMPTY) continue;
      const p = pointPos(i);
      ctx.fillStyle = owner === BLACK ? "rgba(20, 18, 16, 0.8)" : "rgba(250, 246, 238, 0.85)";
      ctx.fillRect(p.x - 7, p.y - 7, 14, 14);
    }
  }

  if (s.flash > 0) {
    for (const i of s.capturedFlash) {
      const p = pointPos(i);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 107, 95, ${s.flash})`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  if (s.status === "playing" && s.turn === BLACK && s.hover >= 0 && s.board[s.hover] === EMPTY) {
    const legal = !!tryPlay(s.board, s.hover, BLACK, s.koPoint, s.history);
    const p = pointPos(s.hover);
    ctx.save();
    ctx.globalAlpha = legal ? 0.5 : 0.25;
    drawStone(ctx, p.x, p.y, GAP * 0.44, false);
    ctx.restore();
    if (!legal) {
      ctx.strokeStyle = "rgba(217, 107, 95, 0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x - 10, p.y - 10);
      ctx.lineTo(p.x + 10, p.y + 10);
      ctx.moveTo(p.x + 10, p.y - 10);
      ctx.lineTo(p.x - 10, p.y + 10);
      ctx.stroke();
    }
  }

  for (let i = 0; i < SIZE; i++) {
    if (s.board[i] === EMPTY) continue;
    const p = pointPos(i);
    drawStone(ctx, p.x, p.y, GAP * 0.45, s.board[i] === WHITE);
    if (i === s.last) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, GAP * 0.16, 0, Math.PI * 2);
      ctx.strokeStyle = s.board[i] === WHITE ? "#2a2622" : "#f0c975";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  if (s.koPoint >= 0 && s.board[s.koPoint] === EMPTY) {
    const p = pointPos(s.koPoint);
    ctx.beginPath();
    ctx.rect(p.x - 6, p.y - 6, 12, 12);
    ctx.strokeStyle = "rgba(217, 107, 95, 0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const estimate = s.finalScore ?? scoreBoard(s.board);
  const infoY = 738;
  drawStone(ctx, 120, infoY, 13, false);
  text(ctx, `You · captures ${s.blackCaptures}`, 142, infoY, 15, THEME.ivory, "left", 650);
  text(ctx, finished ? `Area ${estimate.black}` : "Black stones", 142, infoY + 24, 14, THEME.muted, "left", 600);
  drawStone(ctx, W - 330, infoY, 13, true);
  text(ctx, `Computer · captures ${s.whiteCaptures}`, W - 308, infoY, 15, THEME.ivory, "left", 650);
  text(ctx, finished ? `Area ${estimate.white.toFixed(1)} incl. komi` : "White stones · komi 6.5", W - 308, infoY + 24, 14, THEME.muted, "left", 600);

  drawButton(
    ctx,
    { ...PASS_BUTTON, disabled: !(s.status === "playing" && s.turn === BLACK), active: false },
    inside(PASS_BUTTON, s.pointerX, s.pointerY)
  );
  text(ctx, s.passes === 1 && !finished ? `${s.lastPassBy === BLACK ? "You" : "Computer"} passed · ${s.message}` : s.message, W / 2, 858, 14, THEME.muted, "center", 600);
  void time;
  void withAlpha;

  if (finished && s.finalScore) {
    drawEndBanner(
      ctx,
      W,
      690,
      s.winner === 3
        ? "Draw"
        : `${s.winner === BLACK ? "You won" : "Computer won"} · Black ${s.finalScore.black} – White ${s.finalScore.white.toFixed(1)}`,
      s.winner === BLACK
    );
  }
}

export const go: VideoDefinition<State> = {
  slug: "go",
  width: W,
  height: H,
  hint: "Place black stones on intersections to surround territory and capture white groups with no liberties. Pass when you have no useful move; two passes end the game.",
  startLabel: "Click to start",
  touchButtons: [{ label: "Pass", key: "space" }],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    const score = s.finalScore ?? scoreBoard(s.board);
    return {
      score: Math.round(score.black * 10 + s.blackCaptures * 10 + (s.status === "won" ? 300 : 0)),
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? s.result : "Go",
      message: finished ? s.message : s.turn === BLACK ? "Your turn" : "Computer's turn",
      stats: [
        { label: "Captures", value: `${s.blackCaptures}–${s.whiteCaptures}` },
        {
          label: "Black",
          value: finished ? String(score.black) : `${s.board.filter((v) => v === BLACK).length} stones`,
        },
        {
          label: "White",
          value: finished ? score.white.toFixed(1) : `${s.board.filter((v) => v === WHITE).length} stones`,
        },
      ],
      summary: finished
        ? s.winner === BLACK
          ? `You won Go, Black ${score.black} to White ${score.white.toFixed(1)} including ${KOMI} komi.`
          : s.winner === WHITE
            ? `Computer won Go, White ${score.white.toFixed(1)} including ${KOMI} komi to Black ${score.black}.`
            : `Go ended in a draw at ${score.black} points each.`
        : `Go in progress. Stones on the board: Black ${s.board.filter((v) => v === BLACK).length}, White ${s.board.filter((v) => v === WHITE).length}.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
