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
  GOLD_LIGHT,
  H,
  MUTED,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  drawToast,
  formatTime,
  hexWithAlpha,
  hitButton,
  paintParticles,
  panel,
  say,
  stepParticles,
  text,
  tickNotice,
  type Button,
} from "./shared";

interface Puzzle {
  name: string;
  size: 5 | 10 | 15;
  rows: string[];
  colors: [string, string];
}

const PUZZLES: Puzzle[] = [
  {
    name: "Heart",
    size: 5,
    colors: ["#fb7185", "#be123c"],
    rows: [".#.#.", "#####", "#####", ".###.", "..#.."],
  },
  {
    name: "Cottage",
    size: 5,
    colors: ["#fbbf24", "#b45309"],
    rows: ["..#..", ".###.", "#####", ".#.#.", ".###."],
  },
  {
    name: "Pine",
    size: 5,
    colors: ["#4ade80", "#166534"],
    rows: ["..#..", ".###.", "#####", "..#..", ".###."],
  },
  {
    name: "Sailboat",
    size: 5,
    colors: ["#7dd3fc", "#0369a1"],
    rows: ["..#..", "..##.", "..#..", "#####", ".###."],
  },
  {
    name: "Key",
    size: 5,
    colors: ["#f0c975", "#a16207"],
    rows: [".###.", "#...#", ".###.", "..#..", "..##."],
  },
  {
    name: "Fish",
    size: 10,
    colors: ["#fb923c", "#c2410c"],
    rows: [
      "..........",
      "...####...",
      "..######.#",
      ".########.",
      "##########",
      "##########",
      ".########.",
      "..######.#",
      "...####...",
      "..........",
    ],
  },
  {
    name: "Mushroom",
    size: 10,
    colors: ["#f87171", "#991b1b"],
    rows: [
      "...####...",
      "..######..",
      ".##.##.##.",
      "##########",
      "#.#.##.#.#",
      "##########",
      "...#..#...",
      "...#..#...",
      "..######..",
      ".########.",
    ],
  },
  {
    name: "Cat",
    size: 10,
    colors: ["#c4b5fd", "#6d28d9"],
    rows: [
      "#........#",
      "##......##",
      "##########",
      "#.#....#.#",
      "#...##...#",
      "##########",
      ".#.####.#.",
      ".########.",
      "..######..",
      "...#..#...",
    ],
  },
  {
    name: "Rocket",
    size: 10,
    colors: ["#e2e8f0", "#64748b"],
    rows: [
      "....##....",
      "...####...",
      "...####...",
      "..######..",
      "..##..##..",
      "..######..",
      ".########.",
      "##.####.##",
      "#..####..#",
      "...#..#...",
    ],
  },
  {
    name: "Anchor",
    size: 10,
    colors: ["#67e8f9", "#0e7490"],
    rows: [
      "....##....",
      "...#..#...",
      "...#..#...",
      "....##....",
      "....##....",
      ".########.",
      "....##....",
      "#...##...#",
      "##..##..##",
      ".########.",
    ],
  },
  {
    name: "Heart",
    size: 15,
    colors: ["#fb7185", "#9f1239"],
    rows: [
      "...............",
      "...###...###...",
      "..#####.#####..",
      ".#############.",
      ".#############.",
      ".#############.",
      "..###########..",
      "...#########...",
      "....#######....",
      ".....#####.....",
      "......###......",
      ".......#.......",
      "...............",
      "...............",
      "...............",
    ],
  },
  {
    name: "Evergreen",
    size: 15,
    colors: ["#4ade80", "#14532d"],
    rows: [
      ".......#.......",
      "......###......",
      ".....#####.....",
      "....#######....",
      "...#########...",
      "....#######....",
      "...#########...",
      "..###########..",
      ".#############.",
      "....#######....",
      "..###########..",
      ".#############.",
      "###############",
      "......###......",
      ".....#####.....",
    ],
  },
  {
    name: "Butterfly",
    size: 15,
    colors: ["#f0abfc", "#a21caf"],
    rows: [
      "...............",
      ".##.........##.",
      "####.......####",
      "#####..#..#####",
      "######.#.######",
      ".#####.#.#####.",
      "..####.#.####..",
      "...###.#.###...",
      "..####.#.####..",
      ".#####.#.#####.",
      "######.#.######",
      "#####..#..#####",
      "####...#...####",
      ".##.........##.",
      "...............",
    ],
  },
  {
    name: "Castle",
    size: 15,
    colors: ["#cbd5e1", "#475569"],
    rows: [
      "#.#.#.....#.#.#",
      "#####.....#####",
      "#####.....#####",
      "#####.....#####",
      "###############",
      "#.#.#.#.#.#.#.#",
      "###############",
      "##...........##",
      "##....###....##",
      "##....###....##",
      "##....#.#....##",
      "##....#.#....##",
      "##....#.#....##",
      "###############",
      "###############",
    ],
  },
  {
    name: "Sailboat",
    size: 15,
    colors: ["#7dd3fc", "#1d4ed8"],
    rows: [
      ".......#.......",
      ".......##......",
      ".......###.....",
      ".......####....",
      ".......#####...",
      ".......######..",
      "...#...#######.",
      "..##...########",
      ".###...########",
      "####...########",
      "...............",
      "###############",
      ".#############.",
      "..###########..",
      "...#########...",
    ],
  },
  {
    name: "Duck",
    size: 15,
    colors: ["#fde047", "#ca8a04"],
    rows: [
      "...............",
      "......####.....",
      ".....######....",
      ".....#######...",
      ".....##.######.",
      ".....#########.",
      "......######...",
      "...#########...",
      "..###########..",
      ".#############.",
      ".#############.",
      "..###########..",
      "...#########...",
      "....##...##....",
      "...............",
    ],
  },
];

/** 0 blank, 1 filled, 2 marked empty */
type Cell = 0 | 1 | 2;

interface Snapshot {
  cells: Cell[];
}

interface State {
  status: VideoStatus;
  puzzle: number;
  cells: Cell[];
  mode: "fill" | "mark";
  checkMistakes: boolean;
  history: Snapshot[];
  hints: number;
  mistakesSeen: number;
  time: number;
  cursorR: number;
  cursorC: number;
  cursorVisible: boolean;
  hoverR: number;
  hoverC: number;
  dragValue: Cell | null;
  dragLast: number;
  anim: number[];
  hintCell: number;
  hintTimer: number;
  winTimer: number;
  solved: number[];
  score: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
}

function puzzleOf(s: State): Puzzle {
  return PUZZLES[s.puzzle];
}

function solutionAt(p: Puzzle, r: number, c: number): boolean {
  return p.rows[r][c] === "#";
}

function lineClues(line: boolean[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const filled of line) {
    if (filled) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  if (run) out.push(run);
  return out.length ? out : [0];
}

function rowClues(p: Puzzle): number[][] {
  return p.rows.map((row) => lineClues([...row].map((ch) => ch === "#")));
}

function colClues(p: Puzzle): number[][] {
  const n = p.size;
  const out: number[][] = [];
  for (let c = 0; c < n; c++) {
    out.push(lineClues(p.rows.map((row) => row[c] === "#")));
  }
  return out;
}

function loadPuzzle(s: State, index: number): void {
  s.puzzle = ((index % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const n = PUZZLES[s.puzzle].size;
  s.cells = new Array<Cell>(n * n).fill(0);
  s.anim = new Array<number>(n * n).fill(0);
  s.history = [];
  s.hints = 0;
  s.time = 0;
  s.cursorR = 0;
  s.cursorC = 0;
  s.dragValue = null;
  s.hintCell = -1;
  s.hintTimer = 0;
  s.winTimer = 0;
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    puzzle: 0,
    cells: [],
    mode: "fill",
    checkMistakes: false,
    history: [],
    hints: 0,
    mistakesSeen: 0,
    time: 0,
    cursorR: 0,
    cursorC: 0,
    cursorVisible: false,
    hoverR: -1,
    hoverC: -1,
    dragValue: null,
    dragLast: -1,
    anim: [],
    hintCell: -1,
    hintTimer: 0,
    winTimer: 0,
    solved: [],
    score: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
  };
  loadPuzzle(s, Math.floor(Math.random() * PUZZLES.filter((p) => p.size === 5).length));
  return s;
}

interface Layout {
  n: number;
  cell: number;
  x: number;
  y: number;
  clue: number;
}

function layout(s: State): Layout {
  const n = puzzleOf(s).size;
  const cell = n === 5 ? 62 : n === 10 ? 38 : 27;
  const clue = n === 5 ? 110 : n === 10 ? 130 : 150;
  const grid = cell * n;
  const totalW = clue + grid;
  const x = 40 + clue + Math.max(0, (650 - totalW) / 2);
  const y = clue + Math.max(18, (H - 70 - clue - grid) / 2) + 30;
  return { n, cell, x, y: Math.min(y, H - 40 - grid), clue };
}

function cellAt(s: State, px: number, py: number): number {
  const L = layout(s);
  const c = Math.floor((px - L.x) / L.cell);
  const r = Math.floor((py - L.y) / L.cell);
  if (px < L.x || py < L.y || c < 0 || r < 0 || c >= L.n || r >= L.n) return -1;
  return r * L.n + c;
}

function pushHistory(s: State): void {
  s.history.push({ cells: [...s.cells] });
  if (s.history.length > 300) s.history.shift();
}

function isSolved(s: State): boolean {
  const p = puzzleOf(s);
  for (let r = 0; r < p.size; r++) {
    for (let c = 0; c < p.size; c++) {
      const filled = s.cells[r * p.size + c] === 1;
      if (filled !== solutionAt(p, r, c)) return false;
    }
  }
  return true;
}

function finishIfSolved(s: State): void {
  if (s.status !== "playing" || !isSolved(s)) return;
  s.status = "won";
  s.winTimer = 0;
  s.dragValue = null;
  if (!s.solved.includes(s.puzzle)) s.solved.push(s.puzzle);
  const p = puzzleOf(s);
  const base = p.size * p.size * 20;
  const timeBonus = Math.max(0, 1500 - Math.floor(s.time) * 5);
  const gained = Math.max(100, base + timeBonus - s.hints * 150 - s.history.length * 2);
  s.score += gained;
  const L = layout(s);
  for (let i = 0; i < 6; i++) {
    burst(
      s.particles,
      L.x + Math.random() * L.cell * L.n,
      L.y + Math.random() * L.cell * L.n,
      i % 2 ? p.colors[0] : GOLD_LIGHT,
      16,
      220
    );
  }
  say(s, `${p.name} revealed! +${gained}`, 3);
}

function setCell(s: State, index: number, value: Cell, record: boolean): boolean {
  if (index < 0 || s.cells[index] === value) return false;
  if (record) pushHistory(s);
  s.cells[index] = value;
  s.anim[index] = 1;
  if (s.checkMistakes && value === 1) {
    const n = puzzleOf(s).size;
    if (!solutionAt(puzzleOf(s), Math.floor(index / n), index % n)) s.mistakesSeen++;
  }
  return true;
}

function undo(s: State): void {
  if (s.status !== "playing") return;
  const prev = s.history.pop();
  if (!prev) {
    say(s, "Nothing to undo");
    return;
  }
  s.cells = [...prev.cells];
}

function giveHint(s: State): void {
  if (s.status !== "playing") return;
  const p = puzzleOf(s);
  const candidates: number[] = [];
  for (let i = 0; i < s.cells.length; i++) {
    const want = solutionAt(p, Math.floor(i / p.size), i % p.size);
    const cur = s.cells[i];
    if (want && cur !== 1) candidates.push(i);
    else if (!want && cur === 1) candidates.push(i);
  }
  if (!candidates.length) {
    const unknown = s.cells.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (!unknown.length) return;
    candidates.push(...unknown);
  }
  const wrongFirst = candidates.filter((i) => {
    const want = solutionAt(p, Math.floor(i / p.size), i % p.size);
    return (s.cells[i] === 1 && !want) || (s.cells[i] === 2 && want);
  });
  const pool = wrongFirst.length ? wrongFirst : candidates;
  const i = pool[Math.floor(Math.random() * pool.length)];
  pushHistory(s);
  const want = solutionAt(p, Math.floor(i / p.size), i % p.size);
  s.cells[i] = want ? 1 : 2;
  s.anim[i] = 1;
  s.hints++;
  s.hintCell = i;
  s.hintTimer = 1.6;
  say(s, want ? "Hint: this cell is filled" : "Hint: this cell stays empty");
  finishIfSolved(s);
}

function applyAt(s: State, index: number, value: Cell): void {
  if (setCell(s, index, value, true)) finishIfSolved(s);
}

function buttons(s: State): Button[] {
  const bx = 730;
  const bw = 236;
  const list: Button[] = [];
  const sizes: (5 | 10 | 15)[] = [5, 10, 15];
  sizes.forEach((size, i) => {
    list.push({
      id: `size-${size}`,
      label: `${size}×${size}`,
      x: bx + i * 80,
      y: 112,
      w: 74,
      h: 38,
      active: puzzleOf(s).size === size,
    });
  });
  const sameSize = PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.size === puzzleOf(s).size);
  sameSize.forEach((e, k) => {
    const col = k % 2;
    const row = Math.floor(k / 2);
    list.push({
      id: `puzzle-${e.i}`,
      label: `${s.solved.includes(e.i) ? "✓ " : ""}${e.p.name}`,
      x: bx + col * 121,
      y: 164 + row * 40,
      w: 115,
      h: 34,
      active: e.i === s.puzzle,
      disabled: s.status === "won" && e.i === s.puzzle,
    });
  });
  const done = s.status !== "playing";
  list.push(
    { id: "fill", label: "Fill", sub: "Space", x: bx, y: 330, w: 115, h: 46, active: s.mode === "fill", disabled: done },
    { id: "mark", label: "Mark ×", sub: "X", x: bx + 121, y: 330, w: 115, h: 46, active: s.mode === "mark", disabled: done },
    { id: "undo", label: "Undo", sub: "U", x: bx, y: 386, w: 115, h: 42, disabled: done || s.history.length === 0 },
    { id: "hint", label: "Hint", sub: "H", x: bx + 121, y: 386, w: 115, h: 42, disabled: done },
    {
      id: "check",
      label: s.checkMistakes ? "Mistakes: On" : "Mistakes: Off",
      sub: "C",
      x: bx,
      y: 438,
      w: bw,
      h: 42,
      active: s.checkMistakes,
      tone: s.checkMistakes ? "gold" : "plain",
    },
    { id: "clear", label: "Clear grid", x: bx, y: 490, w: 115, h: 40, disabled: done },
    {
      id: "next",
      label: s.status === "won" ? "Next puzzle" : "Skip",
      x: bx + 121,
      y: 490,
      w: 115,
      h: 40,
      tone: s.status === "won" ? "gold" : "plain",
    }
  );
  return list;
}

function chooseSize(s: State, size: number): void {
  const idx = PUZZLES.findIndex((p) => p.size === size && !s.solved.includes(PUZZLES.indexOf(p)));
  const fallback = PUZZLES.findIndex((p) => p.size === size);
  loadPuzzle(s, idx >= 0 ? idx : fallback);
}

function nextPuzzle(s: State): void {
  const size = puzzleOf(s).size;
  const options = PUZZLES.map((p, i) => ({ p, i })).filter((e) => e.p.size === size);
  const pos = options.findIndex((e) => e.i === s.puzzle);
  const next = options[(pos + 1) % options.length];
  loadPuzzle(s, next.i);
}

function handleButton(s: State, id: string): void {
  if (id.startsWith("size-")) {
    chooseSize(s, Number(id.slice(5)));
    return;
  }
  if (id.startsWith("puzzle-")) {
    loadPuzzle(s, Number(id.slice(7)));
    return;
  }
  if (id === "fill") s.mode = "fill";
  else if (id === "mark") s.mode = "mark";
  else if (id === "undo") undo(s);
  else if (id === "hint") giveHint(s);
  else if (id === "check") {
    s.checkMistakes = !s.checkMistakes;
    say(s, s.checkMistakes ? "Wrong filled cells will glow red" : "Mistake checking is off");
  } else if (id === "clear") {
    if (s.cells.some((v) => v !== 0)) {
      pushHistory(s);
      s.cells = s.cells.map(() => 0);
    }
  } else if (id === "next") {
    nextPuzzle(s);
  }
}

function beginDrag(s: State, index: number): void {
  const current = s.cells[index];
  const target: Cell = s.mode === "fill" ? 1 : 2;
  const value: Cell = current === target ? 0 : target;
  pushHistory(s);
  s.dragValue = value;
  s.dragLast = index;
  s.cells[index] = value;
  s.anim[index] = 1;
  if (s.checkMistakes && value === 1) {
    const n = puzzleOf(s).size;
    if (!solutionAt(puzzleOf(s), Math.floor(index / n), index % n)) s.mistakesSeen++;
  }
  const n = puzzleOf(s).size;
  s.cursorR = Math.floor(index / n);
  s.cursorC = index % n;
  finishIfSolved(s);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.hintTimer = Math.max(0, s.hintTimer - dt);
  for (let i = 0; i < s.anim.length; i++) s.anim[i] = Math.max(0, s.anim[i] - dt * 4);
  s.px = input.pointer.x;
  s.py = input.pointer.y;

  if (s.status === "won") {
    s.winTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id && (id.startsWith("size-") || id.startsWith("puzzle-"))) handleButton(s, id);
    }
    if (input.pressed("n") || input.pressed("enter")) nextPuzzle(s);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  const hover = cellAt(s, input.pointer.x, input.pointer.y);
  const n = puzzleOf(s).size;
  s.hoverR = hover >= 0 ? Math.floor(hover / n) : -1;
  s.hoverC = hover >= 0 ? hover % n : -1;

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id) {
      handleButton(s, id);
      return;
    }
    if (hover >= 0) {
      beginDrag(s, hover);
      return;
    }
  }

  if (input.pointer.down && s.dragValue !== null && hover >= 0 && hover !== s.dragLast) {
    // Paint along the line between the previous cell and this one.
    const r0 = Math.floor(s.dragLast / n);
    const c0 = s.dragLast % n;
    const r1 = Math.floor(hover / n);
    const c1 = hover % n;
    const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
    for (let k = 1; k <= steps; k++) {
      const r = Math.round(r0 + ((r1 - r0) * k) / steps);
      const c = Math.round(c0 + ((c1 - c0) * k) / steps);
      const idx = r * n + c;
      if (s.cells[idx] !== s.dragValue) {
        s.cells[idx] = s.dragValue;
        s.anim[idx] = 1;
      }
    }
    s.dragLast = hover;
    if (s.status === "playing") finishIfSolved(s);
    if (s.status !== "playing") return;
  }
  if (!input.pointer.down || input.pointer.released) s.dragValue = null;

  let moved = false;
  if (input.pressed("left")) {
    s.cursorC = Math.max(0, s.cursorC - 1);
    moved = true;
  }
  if (input.pressed("right")) {
    s.cursorC = Math.min(n - 1, s.cursorC + 1);
    moved = true;
  }
  if (input.pressed("up")) {
    s.cursorR = Math.max(0, s.cursorR - 1);
    moved = true;
  }
  if (input.pressed("down")) {
    s.cursorR = Math.min(n - 1, s.cursorR + 1);
    moved = true;
  }
  if (moved) s.cursorVisible = true;

  const cursor = s.cursorR * n + s.cursorC;
  if (input.pressed("space") || input.pressed("enter")) {
    s.cursorVisible = true;
    const target: Cell = s.mode === "fill" ? 1 : 2;
    applyAt(s, cursor, s.cells[cursor] === target ? 0 : target);
  }
  if (input.pressed("x")) {
    s.mode = s.mode === "mark" ? "fill" : "mark";
    say(s, s.mode === "mark" ? "Mark mode: clicks place ×" : "Fill mode: clicks shade cells", 1.2);
  }
  if (input.pressed("m")) {
    s.cursorVisible = true;
    applyAt(s, cursor, s.cells[cursor] === 2 ? 0 : 2);
  }
  if (input.pressed("f")) {
    s.cursorVisible = true;
    applyAt(s, cursor, s.cells[cursor] === 1 ? 0 : 1);
  }
  if (input.pressed("backspace") || input.pressed("delete")) {
    applyAt(s, cursor, 0);
  }
  if (input.pressed("u") || input.pressed("z")) undo(s);
  if (input.pressed("h")) giveHint(s);
  if (input.pressed("c")) handleButton(s, "check");
  if (input.pressed("1")) chooseSize(s, 5);
  if (input.pressed("2")) chooseSize(s, 10);
  if (input.pressed("3")) chooseSize(s, 15);
  if (input.pressed("n")) nextPuzzle(s);
}

function lineSatisfied(current: Cell[], clue: number[]): boolean {
  const filled = lineClues(current.map((v) => v === 1));
  return filled.length === clue.length && filled.every((v, i) => v === clue[i]);
}

function drawX(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  const pad = size * 0.3;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.07);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + pad, y + pad);
  ctx.lineTo(x + size - pad, y + size - pad);
  ctx.moveTo(x + size - pad, y + pad);
  ctx.lineTo(x + pad, y + size - pad);
  ctx.stroke();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time);
  const p = puzzleOf(s);
  const L = layout(s);
  const n = L.n;
  const won = s.status === "won";
  drawTitle(ctx, "Nonogram", `${p.size}×${p.size} • ${p.name}`);

  // Board backing
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  roundRect(ctx, L.x - L.clue - 12, L.y - L.clue - 12, L.clue + n * L.cell + 24, L.clue + n * L.cell + 24, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(217,171,78,0.3)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const reveal = won ? clamp(s.winTimer / 1.1, 0, 1) : 0;
  const rows = rowClues(p);
  const cols = colClues(p);

  // Clues
  const clueSize = n === 5 ? 20 : n === 10 ? 15 : 12;
  for (let r = 0; r < n; r++) {
    const current = s.cells.slice(r * n, r * n + n);
    const ok = lineSatisfied(current, rows[r]);
    const hovered = s.hoverR === r || (s.cursorVisible && s.cursorR === r);
    if (hovered && !won) {
      ctx.fillStyle = "rgba(240,201,117,0.08)";
      ctx.fillRect(L.x - L.clue, L.y + r * L.cell, L.clue + n * L.cell, L.cell);
    }
    const clue = rows[r];
    const gap = Math.min(L.cell * 0.8, (L.clue - 12) / Math.max(1, clue.length));
    clue.forEach((v, i) => {
      const x = L.x - 12 - (clue.length - 1 - i) * gap;
      text(ctx, String(v), x, L.y + r * L.cell + L.cell / 2, clueSize, ok ? "rgba(240,201,117,0.4)" : won ? GOLD_LIGHT : CREAM, "right", ok ? 600 : 800);
    });
  }
  for (let c = 0; c < n; c++) {
    const current: Cell[] = [];
    for (let r = 0; r < n; r++) current.push(s.cells[r * n + c]);
    const ok = lineSatisfied(current, cols[c]);
    const hovered = s.hoverC === c || (s.cursorVisible && s.cursorC === c);
    if (hovered && !won) {
      ctx.fillStyle = "rgba(240,201,117,0.06)";
      ctx.fillRect(L.x + c * L.cell, L.y - L.clue, L.cell, L.clue);
    }
    const clue = cols[c];
    const gap = Math.min(clueSize + 5, (L.clue - 12) / Math.max(1, clue.length));
    clue.forEach((v, i) => {
      const y = L.y - 10 - (clue.length - 1 - i) * gap;
      text(ctx, String(v), L.x + c * L.cell + L.cell / 2, y, clueSize, ok ? "rgba(240,201,117,0.4)" : won ? GOLD_LIGHT : CREAM, "center", ok ? 600 : 800);
    });
  }

  // Cells
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      const x = L.x + c * L.cell;
      const y = L.y + r * L.cell;
      const v = s.cells[i];
      const solution = solutionAt(p, r, c);
      ctx.fillStyle = (r + c) % 2 === 0 ? "#eee6d6" : "#e4dac6";
      ctx.fillRect(x, y, L.cell, L.cell);

      if (v === 1) {
        const pop = 1 + s.anim[i] * 0.12;
        const size = (L.cell - 2) * Math.min(1, pop);
        const off = (L.cell - size) / 2;
        let fill: string | CanvasGradient;
        if (won) {
          const delay = (r + c) / (2 * n);
          const t = clamp((reveal * 1.6 - delay) , 0, 1);
          const g = ctx.createLinearGradient(x, y, x + L.cell, y + L.cell);
          g.addColorStop(0, mix("#2b2723", p.colors[0], t));
          g.addColorStop(1, mix("#171411", p.colors[1], t));
          fill = g;
        } else {
          const g = ctx.createLinearGradient(x, y, x, y + L.cell);
          g.addColorStop(0, "#3a332b");
          g.addColorStop(1, "#1c1916");
          fill = g;
        }
        ctx.fillStyle = fill;
        ctx.fillRect(x + off, y + off, size, size);
        if (!won) {
          ctx.fillStyle = "rgba(240,201,117,0.18)";
          ctx.fillRect(x + off + 2, y + off + 2, size - 4, Math.max(1, size * 0.12));
        }
        if (s.checkMistakes && !solution && !won) {
          ctx.fillStyle = "rgba(239,68,68,0.55)";
          ctx.fillRect(x + 1, y + 1, L.cell - 2, L.cell - 2);
          drawX(ctx, x, y, L.cell, "#fee2e2");
        }
      } else if (v === 2 && !won) {
        drawX(ctx, x, y, L.cell, s.checkMistakes && solution ? "#dc2626" : "#8a7b66");
      } else if (won && solution) {
        ctx.fillStyle = p.colors[1];
        ctx.fillRect(x + 1, y + 1, L.cell - 2, L.cell - 2);
      }

      if (s.hintCell === i && s.hintTimer > 0) {
        ctx.strokeStyle = `rgba(125,211,252,${clamp(s.hintTimer, 0, 1)})`;
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 2, y + 2, L.cell - 4, L.cell - 4);
      }
    }
  }

  // Grid lines, heavier every 5
  for (let i = 0; i <= n; i++) {
    const major = i % 5 === 0;
    ctx.strokeStyle = major ? "rgba(120, 83, 32, 0.9)" : "rgba(120, 83, 32, 0.35)";
    ctx.lineWidth = major ? 2.4 : 1;
    ctx.beginPath();
    ctx.moveTo(L.x + i * L.cell, L.y);
    ctx.lineTo(L.x + i * L.cell, L.y + n * L.cell);
    ctx.moveTo(L.x, L.y + i * L.cell);
    ctx.lineTo(L.x + n * L.cell, L.y + i * L.cell);
    ctx.stroke();
  }

  if (s.cursorVisible && !won && s.status === "playing") {
    const pulse = 0.65 + Math.sin(time * 6) * 0.25;
    ctx.strokeStyle = `rgba(217,171,78,${pulse})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(L.x + s.cursorC * L.cell + 1.5, L.y + s.cursorR * L.cell + 1.5, L.cell - 3, L.cell - 3);
  }
  if (s.hoverR >= 0 && !won && s.status === "playing" && !s.cursorVisible) {
    ctx.strokeStyle = "rgba(217,171,78,0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(L.x + s.hoverC * L.cell + 1, L.y + s.hoverR * L.cell + 1, L.cell - 2, L.cell - 2);
  }

  paintParticles(ctx, s.particles);

  // Side panel
  panel(ctx, { x: 716, y: 92, w: 264, h: 508 }, 16);
  text(ctx, "PUZZLES", 730, 104, 11, GOLD_LIGHT, "left", 800);
  text(ctx, "TOOLS", 730, 316, 11, GOLD_LIGHT, "left", 800);
  drawButtons(ctx, buttons(s), s.px, s.py);

  const filled = s.cells.filter((v) => v === 1).length;
  let needed = 0;
  for (const row of p.rows) for (const ch of row) if (ch === "#") needed++;
  text(ctx, `Filled ${filled} of ${needed}`, 730, 548, 13, MUTED, "left", 600);
  text(ctx, `Time ${formatTime(s.time)}`, 966, 548, 13, MUTED, "right", 600);
  text(ctx, s.mode === "fill" ? "Click shades • Mark mode places ×" : "Mark mode places × on empty cells", 848, 576, 12, "rgba(245,240,230,0.6)", "center", 500);

  if (won) {
    // Miniature revealed picture beside banner
    const picX = L.x + n * L.cell / 2;
    drawBanner(ctx, `${p.name} revealed`, `Solved in ${formatTime(s.time)} • ${s.hints} hint${s.hints === 1 ? "" : "s"}`, 18, 460);
    // picture frame bottom? overlay banner at top is okay if it doesn't cover grid; grid starts lower.
    void picX;
    const previewSize = 92;
    const px0 = 36;
    const py0 = H - previewSize - 30;
    if (s.winTimer > 0.4) {
      ctx.globalAlpha = clamp((s.winTimer - 0.4) * 2, 0, 1);
      ctx.fillStyle = "rgba(12,13,19,0.92)";
      roundRect(ctx, px0 - 10, py0 - 28, previewSize + 20, previewSize + 40, 12);
      ctx.fill();
      ctx.strokeStyle = hexWithAlpha(p.colors[0], 0.8);
      ctx.stroke();
      const cs = previewSize / n;
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!solutionAt(p, r, c)) continue;
          const g = ctx.createLinearGradient(px0, py0, px0 + previewSize, py0 + previewSize);
          g.addColorStop(0, p.colors[0]);
          g.addColorStop(1, p.colors[1]);
          ctx.fillStyle = g;
          ctx.fillRect(px0 + c * cs, py0 + r * cs, cs + 0.4, cs + 0.4);
        }
      }
      text(ctx, "PICTURE", px0 + previewSize / 2, py0 - 14, 10, GOLD_LIGHT, "center", 800);
      ctx.globalAlpha = 1;
    }
  }

  drawToast(ctx, s.notice, s.noticeTimer, 380, H - 28);
}

function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => {
    const va = (pa >> shift) & 255;
    const vb = (pb >> shift) & 255;
    return Math.round(va + (vb - va) * t);
  };
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export const nonogram: VideoDefinition<State> = {
  slug: "nonogram",
  width: W,
  height: H,
  hint: "Shade cells so each row and column matches its clues. Click to fill, switch to Mark × for empty cells. Arrows move, Space fills, X toggles mark mode.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "Fill cell", key: "f" },
    { label: "Mark ×", key: "m" },
    { label: "Toggle mode", key: "x" },
    { label: "Undo", key: "u" },
    { label: "Hint", key: "h" },
    { label: "Check", key: "c" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const p = puzzleOf(s);
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? `${p.name} revealed` : "Nonogram",
      stats: [
        { label: "Puzzle", value: `${p.size}×${p.size}` },
        { label: "Time", value: formatTime(s.time) },
        { label: "Hints", value: String(s.hints) },
        { label: "Solved", value: `${s.solved.length}/${PUZZLES.length}` },
      ],
      message:
        s.status === "won"
          ? `${p.name} picture complete`
          : s.checkMistakes
            ? "Mistake checking on"
            : s.mode === "mark"
              ? "Mark mode"
              : "Fill mode",
      summary: `Nonogram • ${p.size}×${p.size} ${p.name} ${s.status === "won" ? "solved" : "unfinished"} • ${formatTime(s.time)} • ${s.hints} hints • ${s.score.toLocaleString()} pts`,
    };
  },
};
