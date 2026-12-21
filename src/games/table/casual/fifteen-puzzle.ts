import {
  burst,
  clamp,
  roundRect,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  GOLD_LIGHT,
  H,
  MUTED,
  SERIF,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  drawToast,
  formatTime,
  hitButton,
  inside,
  paintParticles,
  panel,
  say,
  stepParticles,
  text,
  tickNotice,
  type Button,
  type Rect,
} from "./shared";

interface Tile {
  value: number;
  x: number;
  y: number;
  bump: number;
}

interface State {
  status: VideoStatus;
  size: number;
  tiles: Tile[];
  /** value at each board index; 0 is the empty space */
  board: number[];
  moves: number;
  time: number;
  score: number;
  history: number[][];
  endTimer: number;
  solvedFlash: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  lastMove: number;
  shuffles: number;
}

const BOARD_X = 110;
const BOARD_Y = 112;
const BOARD_SIZE = 470;

function create(): State {
  const s: State = {
    status: "ready",
    size: 4,
    tiles: [],
    board: [],
    moves: 0,
    time: 0,
    score: 0,
    history: [],
    endTimer: 0,
    solvedFlash: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    lastMove: -1,
    shuffles: 0,
  };
  newGame(s, 4);
  return s;
}

function goal(size: number): number[] {
  const arr: number[] = [];
  for (let i = 1; i < size * size; i++) arr.push(i);
  arr.push(0);
  return arr;
}

function isSolved(board: number[]): boolean {
  for (let i = 0; i < board.length - 1; i++) if (board[i] !== i + 1) return false;
  return board[board.length - 1] === 0;
}

/** Count inversions to verify the shuffle is solvable. */
export function isSolvable(board: number[], size: number): boolean {
  const tiles = board.filter((v) => v !== 0);
  let inversions = 0;
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) if (tiles[i] > tiles[j]) inversions++;
  }
  if (size % 2 === 1) return inversions % 2 === 0;
  const blankRowFromBottom = size - Math.floor(board.indexOf(0) / size);
  return blankRowFromBottom % 2 === 0 ? inversions % 2 === 1 : inversions % 2 === 0;
}

function neighbors(index: number, size: number): number[] {
  const r = Math.floor(index / size);
  const c = index % size;
  const out: number[] = [];
  if (r > 0) out.push(index - size);
  if (r < size - 1) out.push(index + size);
  if (c > 0) out.push(index - 1);
  if (c < size - 1) out.push(index + 1);
  return out;
}

function shuffledBoard(size: number): number[] {
  const board = goal(size);
  const steps = size === 3 ? 80 : 240;
  let blank = board.indexOf(0);
  let previous = -1;
  for (let i = 0; i < steps; i++) {
    const options = neighbors(blank, size).filter((n) => n !== previous);
    const pick = options[Math.floor(Math.random() * options.length)];
    board[blank] = board[pick];
    board[pick] = 0;
    previous = blank;
    blank = pick;
  }
  if (isSolved(board) || !isSolvable(board, size)) return shuffledBoard(size);
  // Avoid nearly solved starts.
  let correct = 0;
  board.forEach((v, i) => {
    if (v !== 0 && v === i + 1) correct++;
  });
  if (correct > (size * size - 1) * 0.6) return shuffledBoard(size);
  return board;
}

function cellSize(size: number): number {
  return BOARD_SIZE / size;
}

function syncTiles(s: State, instant: boolean): void {
  const cs = cellSize(s.size);
  if (instant || s.tiles.length !== s.board.length - 1) {
    s.tiles = [];
    s.board.forEach((v, i) => {
      if (v === 0) return;
      s.tiles.push({
        value: v,
        x: BOARD_X + (i % s.size) * cs,
        y: BOARD_Y + Math.floor(i / s.size) * cs,
        bump: 0,
      });
    });
    return;
  }
  for (const t of s.tiles) {
    const i = s.board.indexOf(t.value);
    const tx = BOARD_X + (i % s.size) * cs;
    const ty = BOARD_Y + Math.floor(i / s.size) * cs;
    if (Math.abs(tx - t.x) > 0.5 || Math.abs(ty - t.y) > 0.5) t.bump = 1;
  }
}

function newGame(s: State, size: number): void {
  s.size = size;
  s.board = shuffledBoard(size);
  s.moves = 0;
  s.time = 0;
  s.history = [];
  s.endTimer = 0;
  s.solvedFlash = 0;
  s.lastMove = -1;
  s.shuffles++;
  syncTiles(s, true);
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

/** Slide the tile at index into the empty space, including tiles between them in a line. */
function slideFrom(s: State, index: number, countMove = true): boolean {
  if (s.status !== "playing") return false;
  const size = s.size;
  const blank = s.board.indexOf(0);
  if (index < 0 || index >= s.board.length || s.board[index] === 0) return false;
  const br = Math.floor(blank / size);
  const bc = blank % size;
  const r = Math.floor(index / size);
  const c = index % size;
  if (r !== br && c !== bc) {
    const tile = s.tiles.find((t) => t.value === s.board[index]);
    if (tile) tile.bump = 0.6;
    return false;
  }
  if (countMove) {
    s.history.push([...s.board]);
    if (s.history.length > 500) s.history.shift();
  }
  const stepDir = r === br ? Math.sign(c - bc) : Math.sign(r - br) * size;
  let pos = blank;
  while (pos !== index) {
    const next = pos + stepDir;
    s.board[pos] = s.board[next];
    pos = next;
  }
  s.board[index] = 0;
  const distance = r === br ? Math.abs(c - bc) : Math.abs(r - br);
  if (countMove) s.moves += distance;
  s.lastMove = s.board[blank];
  syncTiles(s, false);
  if (countMove && isSolved(s.board)) {
    s.status = "won";
    s.endTimer = 0;
    s.solvedFlash = 1;
    const par = size === 3 ? 30 : 120;
    const points = Math.max(300, (size === 3 ? 2000 : 5000) - Math.max(0, s.moves - par) * 10 - Math.floor(s.time) * 4);
    s.score += points;
    for (let i = 0; i < 10; i++) {
      burst(s.particles, BOARD_X + Math.random() * BOARD_SIZE, BOARD_Y + Math.random() * BOARD_SIZE, i % 2 ? GOLD_LIGHT : "#f5f0e6", 14, 220);
    }
    say(s, `Puzzle solved! +${points}`, 3);
  }
  return true;
}

/** Arrow key moves a tile in the arrow's direction into the empty space. */
function slideDirection(s: State, dir: "left" | "right" | "up" | "down"): void {
  const size = s.size;
  const blank = s.board.indexOf(0);
  const br = Math.floor(blank / size);
  const bc = blank % size;
  let index = -1;
  if (dir === "left" && bc < size - 1) index = blank + 1;
  if (dir === "right" && bc > 0) index = blank - 1;
  if (dir === "up" && br < size - 1) index = blank + size;
  if (dir === "down" && br > 0) index = blank - size;
  if (index >= 0) slideFrom(s, index);
}

function undo(s: State): void {
  if (s.status !== "playing") return;
  const prev = s.history.pop();
  if (!prev) {
    say(s, "Nothing to undo");
    return;
  }
  s.board = prev;
  s.moves = Math.max(0, s.moves - 1);
  syncTiles(s, false);
}

function buttons(s: State): Button[] {
  const x = 690;
  return [
    { id: "size-3", label: "3×3", sub: "Easy • 1–8", x, y: 150, w: 130, h: 54, active: s.size === 3 },
    { id: "size-4", label: "4×4", sub: "Classic • 1–15", x: x + 142, y: 150, w: 130, h: 54, active: s.size === 4 },
    { id: "shuffle", label: "New shuffle", sub: "N", x, y: 222, w: 272, h: 46, tone: "gold" },
    { id: "undo", label: "Undo", sub: "U", x, y: 280, w: 130, h: 44, disabled: s.status !== "playing" || s.history.length === 0 },
    { id: "hint", label: "Nudge", sub: "H", x: x + 142, y: 280, w: 130, h: 44, disabled: s.status !== "playing" },
  ];
}

/** Suggest a move: slide a tile that reduces distance to its goal, if possible. */
function nudge(s: State): void {
  if (s.status !== "playing") return;
  const size = s.size;
  const blank = s.board.indexOf(0);
  const options = neighbors(blank, size);
  const distance = (board: number[]) => {
    let d = 0;
    board.forEach((v, i) => {
      if (v === 0) return;
      const gr = Math.floor((v - 1) / size);
      const gc = (v - 1) % size;
      d += Math.abs(gr - Math.floor(i / size)) + Math.abs(gc - (i % size));
    });
    return d;
  };
  let best = options[0];
  let bestD = Infinity;
  for (const o of options) {
    const copy = [...s.board];
    copy[blank] = copy[o];
    copy[o] = 0;
    const d = distance(copy) + Math.random() * 0.5;
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  const tile = s.tiles.find((t) => t.value === s.board[best]);
  if (tile) tile.bump = 1.5;
  say(s, `Try sliding tile ${s.board[best]}`, 1.5);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.solvedFlash = Math.max(0, s.solvedFlash - dt * 0.6);
  const cs = cellSize(s.size);
  for (const t of s.tiles) {
    const i = s.board.indexOf(t.value);
    const tx = BOARD_X + (i % s.size) * cs;
    const ty = BOARD_Y + Math.floor(i / s.size) * cs;
    const k = Math.min(1, dt * 18);
    t.x += (tx - t.x) * k;
    t.y += (ty - t.y) * k;
    if (Math.abs(tx - t.x) < 0.3) t.x = tx;
    if (Math.abs(ty - t.y) < 0.3) t.y = ty;
    t.bump = Math.max(0, t.bump - dt * 2);
  }

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id === "size-3") newGame(s, 3);
      else if (id === "size-4") newGame(s, 4);
      else if (id === "shuffle") newGame(s, s.size);
    }
    if (input.pressed("n")) newGame(s, s.size);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id === "size-3") newGame(s, 3);
    else if (id === "size-4") newGame(s, 4);
    else if (id === "shuffle") newGame(s, s.size);
    else if (id === "undo") undo(s);
    else if (id === "hint") nudge(s);
    else if (
      inside(input.pointer.x, input.pointer.y, { x: BOARD_X, y: BOARD_Y, w: BOARD_SIZE, h: BOARD_SIZE })
    ) {
      const c = Math.floor((input.pointer.x - BOARD_X) / cs);
      const r = Math.floor((input.pointer.y - BOARD_Y) / cs);
      slideFrom(s, r * s.size + c);
    }
    if (s.status !== "playing") return;
  }

  if (input.pressed("left") || input.pressed("a")) slideDirection(s, "left");
  if (input.pressed("right") || input.pressed("d")) slideDirection(s, "right");
  if (input.pressed("up") || input.pressed("w")) slideDirection(s, "up");
  if (input.pressed("down") || input.pressed("s")) slideDirection(s, "down");
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (input.pressed("n")) newGame(s, s.size);
  if (input.pressed("h")) nudge(s);
  if (input.pressed("3")) newGame(s, 3);
  if (input.pressed("4")) newGame(s, 4);
}

function tileRect(t: Tile, cs: number): Rect {
  const pad = cs * 0.04;
  return { x: t.x + pad, y: t.y + pad, w: cs - pad * 2, h: cs - pad * 2 };
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#d9ab4e");
  drawTitle(ctx, "Fifteen Puzzle", s.size === 3 ? "3×3 easy mode • order 1–8" : "4×4 classic • order 1–15");

  // frame
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  const frame = ctx.createLinearGradient(BOARD_X, BOARD_Y, BOARD_X + BOARD_SIZE, BOARD_Y + BOARD_SIZE);
  frame.addColorStop(0, "#5b3d22");
  frame.addColorStop(0.5, "#3a2614");
  frame.addColorStop(1, "#24170c");
  ctx.fillStyle = frame;
  roundRect(ctx, BOARD_X - 18, BOARD_Y - 18, BOARD_SIZE + 36, BOARD_SIZE + 36, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(240,201,117,0.55)";
  ctx.lineWidth = 2;
  roundRect(ctx, BOARD_X - 18, BOARD_Y - 18, BOARD_SIZE + 36, BOARD_SIZE + 36, 18);
  ctx.stroke();
  ctx.strokeStyle = "rgba(240,201,117,0.18)";
  ctx.lineWidth = 1;
  roundRect(ctx, BOARD_X - 10, BOARD_Y - 10, BOARD_SIZE + 20, BOARD_SIZE + 20, 12);
  ctx.stroke();

  const cs = cellSize(s.size);
  ctx.fillStyle = "#140d07";
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_SIZE, BOARD_SIZE);

  // empty slot markers showing goal numbers faintly
  for (let i = 0; i < s.size * s.size; i++) {
    const x = BOARD_X + (i % s.size) * cs;
    const y = BOARD_Y + Math.floor(i / s.size) * cs;
    ctx.strokeStyle = "rgba(217,171,78,0.08)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 4, y + 4, cs - 8, cs - 8);
  }
  const blank = s.board.indexOf(0);
  if (s.status !== "won") {
    const bx = BOARD_X + (blank % s.size) * cs;
    const by = BOARD_Y + Math.floor(blank / s.size) * cs;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    roundRect(ctx, bx + cs * 0.04, by + cs * 0.04, cs * 0.92, cs * 0.92, cs * 0.1);
    ctx.fill();
    const goalValue = blank + 1;
    if (goalValue < s.size * s.size) {
      text(ctx, String(goalValue), bx + cs / 2, by + cs / 2, cs * 0.3, "rgba(217,171,78,0.12)", "center", 700, SERIF);
    }
  }

  const won = s.status === "won";
  for (const t of s.tiles) {
    const r = tileRect(t, cs);
    const index = s.board.indexOf(t.value);
    const correct = t.value === index + 1;
    const hover = inside(s.px, s.py, r) && s.status === "playing";
    const movable = (() => {
      const br = Math.floor(blank / s.size);
      const bc = blank % s.size;
      return Math.floor(index / s.size) === br || index % s.size === bc;
    })();
    const shake = t.bump > 0 && !movable ? Math.sin(t.bump * 50) * 3 * t.bump : 0;
    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    roundRect(ctx, r.x + 2, r.y + 5, r.w, r.h, cs * 0.1);
    ctx.fill();

    const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    if (won) {
      const glow = 0.5 + 0.5 * Math.sin(time * 4 + t.value * 0.4);
      g.addColorStop(0, `rgb(${230 + glow * 20}, ${190 + glow * 30}, ${100 + glow * 30})`);
      g.addColorStop(1, "#a8742a");
    } else if (correct) {
      g.addColorStop(0, "#f1d79a");
      g.addColorStop(0.55, "#d4aa58");
      g.addColorStop(1, "#9c7028");
    } else {
      g.addColorStop(0, hover && movable ? "#efe3c8" : "#e6d8ba");
      g.addColorStop(0.55, hover && movable ? "#dccaa2" : "#cdb98f");
      g.addColorStop(1, "#a8916a");
    }
    ctx.fillStyle = g;
    roundRect(ctx, r.x, r.y, r.w, r.h, cs * 0.1);
    ctx.fill();

    // bevel
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r.x + cs * 0.1, r.y + r.h - cs * 0.1);
    ctx.lineTo(r.x + cs * 0.1, r.y + cs * 0.1);
    ctx.lineTo(r.x + r.w - cs * 0.1, r.y + cs * 0.1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(60,35,10,0.45)";
    ctx.beginPath();
    ctx.moveTo(r.x + r.w - cs * 0.1, r.y + cs * 0.1);
    ctx.lineTo(r.x + r.w - cs * 0.1, r.y + r.h - cs * 0.1);
    ctx.lineTo(r.x + cs * 0.1, r.y + r.h - cs * 0.1);
    ctx.stroke();

    ctx.strokeStyle = correct || won ? "rgba(255,240,200,0.8)" : "rgba(90,60,25,0.6)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, r.x + cs * 0.06, r.y + cs * 0.06, r.w - cs * 0.12, r.h - cs * 0.12, cs * 0.07);
    ctx.stroke();

    if (t.bump > 1) {
      ctx.strokeStyle = `rgba(125,211,252,${clamp(t.bump - 0.5, 0, 1)})`;
      ctx.lineWidth = 4;
      roundRect(ctx, r.x, r.y, r.w, r.h, cs * 0.1);
      ctx.stroke();
    }
    if (hover && movable && !won) {
      ctx.strokeStyle = GOLD_LIGHT;
      ctx.lineWidth = 3;
      roundRect(ctx, r.x, r.y, r.w, r.h, cs * 0.1);
      ctx.stroke();
    }

    const fontSize = cs * 0.42;
    text(ctx, String(t.value), r.x + r.w / 2 + 1.5, r.y + r.h / 2 + 3, fontSize, "rgba(255,255,255,0.35)", "center", 700, SERIF);
    text(ctx, String(t.value), r.x + r.w / 2, r.y + r.h / 2 + 1, fontSize, correct || won ? "#2b1a05" : "#3a2a16", "center", 700, SERIF);
    ctx.restore();
  }

  paintParticles(ctx, s.particles);

  panel(ctx, { x: 666, y: 100, w: 318, h: 496 }, 16);
  text(ctx, "MODE", 690, 128, 11, GOLD_LIGHT, "left", 800);
  drawButtons(ctx, buttons(s), s.px, s.py);

  const stats: [string, string][] = [
    ["Moves", String(s.moves)],
    ["Time", formatTime(s.time)],
    ["In place", `${s.board.filter((v, i) => v !== 0 && v === i + 1).length} / ${s.size * s.size - 1}`],
  ];
  stats.forEach(([label, value], i) => {
    const y = 362 + i * 40;
    text(ctx, label, 690, y, 14, MUTED, "left", 600);
    text(ctx, value, 962, y, 20, CREAM, "right", 700, SERIF);
  });

  text(ctx, "Click a tile in line with the gap", 690, 492, 13, "rgba(245,240,230,0.7)", "left", 500);
  text(ctx, "to slide it. Arrow keys slide the", 690, 512, 13, "rgba(245,240,230,0.7)", "left", 500);
  text(ctx, "neighboring tile into the gap.", 690, 532, 13, "rgba(245,240,230,0.7)", "left", 500);
  text(ctx, "Gold tiles are in their home spot.", 690, 562, 13, GOLD_LIGHT, "left", 600);

  if (won && s.endTimer > 0.5) {
    drawBanner(ctx, "Puzzle solved", `${s.moves} moves • ${formatTime(s.time)}`, 16, 400);
  }
  drawToast(ctx, s.notice, s.noticeTimer, BOARD_X + BOARD_SIZE / 2, H - 18);
  void GOLD;
}

export const fifteenPuzzle: VideoDefinition<State> = {
  slug: "fifteen-puzzle",
  width: W,
  height: H,
  hint: "Slide tiles into the empty space until they read 1 to 15 in order. Click a tile in the same row or column as the gap, or use the arrow keys. A 3×3 easy mode is available.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
    { label: "Undo", key: "u" },
    { label: "Shuffle", key: "n" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Puzzle solved" : "Fifteen Puzzle",
      stats: [
        { label: "Moves", value: String(s.moves) },
        { label: "Time", value: formatTime(s.time) },
        { label: "Size", value: `${s.size}×${s.size}` },
        {
          label: "In place",
          value: `${s.board.filter((v, i) => v !== 0 && v === i + 1).length}/${s.size * s.size - 1}`,
        },
      ],
      message: s.status === "won" ? `Solved in ${s.moves} moves` : "Slide tiles into order",
      summary: `Fifteen Puzzle • ${s.size}×${s.size} • ${s.status === "won" ? "solved" : "unfinished"} • ${s.moves} moves • ${formatTime(s.time)} • ${s.score.toLocaleString()} pts`,
    };
  },
};
