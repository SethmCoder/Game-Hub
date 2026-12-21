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
  FONT,
  GOLD_LIGHT,
  H,
  SERIF,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  drawToast,
  formatTime,
  hitButton,
  paintParticles,
  panel,
  say,
  stepParticles,
  text,
  tickNotice,
  wrapText,
  type Button,
} from "./shared";

interface Clue {
  dir: "across" | "down";
  number: number;
  row: number;
  col: number;
  answer: string;
  clue: string;
}

interface Puzzle {
  title: string;
  grid: string[];
  clues: Record<string, string>;
}

const PUZZLES: Puzzle[] = [
  {
    title: "Kitchen and Stage",
    grid: ["#POST", "DANCE", "UNION", "ADOPT", "LANE#"],
    clues: {
      "A:POST": "Mail delivered to your door",
      "A:DANCE": "Move to music, as at a ball",
      "A:UNION": "Workers' organization, or a joining together",
      "A:ADOPT": "Take a pet home from a shelter",
      "A:LANE": "Narrow country road",
      "D:DUAL": "Having two parts",
      "D:PANDA": "Black-and-white bamboo eater",
      "D:ONION": "Layered vegetable that can make you cry",
      "D:SCOPE": "Range or extent of something",
      "D:TENT": "Camper's canvas shelter",
    },
  },
  {
    title: "Seaside Study",
    grid: ["CRAB#", "LOCAL", "ABUSE", "MOTIF", "#TEST"],
    clues: {
      "A:CRAB": "Sideways-walking creature with claws",
      "A:LOCAL": "From the neighborhood",
      "A:ABUSE": "Mistreatment",
      "A:MOTIF": "Recurring theme in art or music",
      "A:TEST": "Exam, or a trial run",
      "D:CLAM": "Shellfish that can be steamed",
      "D:ROBOT": "Machine that follows programmed instructions",
      "D:ACUTE": "Sharp or severe, as an angle or a pain",
      "D:BASIS": "Foundation for an argument",
      "D:LEFT": "Opposite of right",
    },
  },
  {
    title: "Dinner and Curtain Call",
    grid: ["#STEW", "STOVE", "TAKEN", "AGENT", "BENT#"],
    clues: {
      "A:STEW": "Slow-cooked dish of meat and vegetables",
      "A:STOVE": "Kitchen appliance with burners",
      "A:TAKEN": "Occupied, as a seat",
      "A:AGENT": "Representative who negotiates deals",
      "A:BENT": "Curved out of shape",
      "D:STAB": "Try, as in “take a ___ at it”",
      "D:STAGE": "Platform where actors perform",
      "D:TOKEN": "Arcade coin, or a small keepsake",
      "D:EVENT": "Happening or occasion",
      "D:WENT": "Traveled, in the past tense",
    },
  },
  {
    title: "Treasures",
    grid: ["#MET#", "PEARL", "ARGUE", "YIELD", "#TRY#"],
    clues: {
      "A:MET": "Encountered",
      "A:PEARL": "Gem formed inside an oyster",
      "A:ARGUE": "Disagree out loud",
      "A:YIELD": "Give way, as at a road sign",
      "A:TRY": "Make an attempt",
      "D:PAY": "Hand over money for a purchase",
      "D:MERIT": "Quality deserving praise",
      "D:EAGER": "Keen and enthusiastic",
      "D:TRULY": "Genuinely",
      "D:LED": "Guided the way",
    },
  },
  {
    title: "Bookshelf",
    grid: ["SANG#", "CLAIM", "ALIVE", "NOVEL", "#WENT"],
    clues: {
      "A:SANG": "Performed a song",
      "A:CLAIM": "Assert as true, or stake on land",
      "A:ALIVE": "Living and breathing",
      "A:NOVEL": "Book-length work of fiction",
      "A:WENT": "Left for somewhere",
      "D:SCAN": "Look over quickly",
      "D:ALLOW": "Permit",
      "D:NAIVE": "Innocent and inexperienced",
      "D:GIVEN": "Specified, as in “at any ___ moment”",
      "D:MELT": "Turn from solid to liquid",
    },
  },
  {
    title: "Garden Path",
    grid: ["#ARCH", "#WIRE", "HAVEN", "AREA#", "TERM#"],
    clues: {
      "A:ARCH": "Curved structure over a doorway",
      "A:WIRE": "Thin metal strand that carries current",
      "A:HAVEN": "Safe, peaceful place",
      "A:AREA": "Region or amount of surface",
      "A:TERM": "Word or expression, or a school period",
      "D:HAT": "Headwear with a brim",
      "D:AWARE": "Conscious of something",
      "D:RIVER": "Waterway flowing to the sea",
      "D:CREAM": "Rich topping for coffee or berries",
      "D:HEN": "Female chicken",
    },
  },
];

const N = 5;
const CELL = 78;
const GX = 92;
const GY = 132;

interface State {
  status: VideoStatus;
  puzzle: number;
  entries: string[];
  row: number;
  col: number;
  dir: "across" | "down";
  clues: Clue[];
  numbers: number[];
  checked: boolean;
  checks: number;
  reveals: number;
  time: number;
  score: number;
  solved: number[];
  cellAnim: number[];
  wrongFlash: number;
  endTimer: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  clueScrollHover: number;
  clueHits: ClueHit[];
}

function isBlack(grid: string[], r: number, c: number): boolean {
  return grid[r][c] === "#";
}

function buildClues(p: Puzzle): { clues: Clue[]; numbers: number[] } {
  const numbers = new Array<number>(N * N).fill(0);
  const clues: Clue[] = [];
  let num = 1;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (isBlack(p.grid, r, c)) continue;
      const startsAcross = (c === 0 || isBlack(p.grid, r, c - 1)) && c + 1 < N && !isBlack(p.grid, r, c + 1);
      const startsDown = (r === 0 || isBlack(p.grid, r - 1, c)) && r + 1 < N && !isBlack(p.grid, r + 1, c);
      if (!startsAcross && !startsDown) continue;
      numbers[r * N + c] = num;
      if (startsAcross) {
        let answer = "";
        for (let cc = c; cc < N && !isBlack(p.grid, r, cc); cc++) answer += p.grid[r][cc];
        clues.push({ dir: "across", number: num, row: r, col: c, answer, clue: p.clues[`A:${answer}`] ?? "" });
      }
      if (startsDown) {
        let answer = "";
        for (let rr = r; rr < N && !isBlack(p.grid, rr, c); rr++) answer += p.grid[rr][c];
        clues.push({ dir: "down", number: num, row: r, col: c, answer, clue: p.clues[`D:${answer}`] ?? "" });
      }
      num++;
    }
  }
  return { clues, numbers };
}

function firstOpen(grid: string[]): { row: number; col: number } {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!isBlack(grid, r, c)) return { row: r, col: c };
  return { row: 0, col: 0 };
}

function loadPuzzle(s: State, index: number): void {
  s.puzzle = ((index % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const p = PUZZLES[s.puzzle];
  const built = buildClues(p);
  s.clues = built.clues;
  s.numbers = built.numbers;
  s.entries = new Array<string>(N * N).fill("");
  s.cellAnim = new Array<number>(N * N).fill(0);
  const start = firstOpen(p.grid);
  s.row = start.row;
  s.col = start.col;
  s.dir = "across";
  if (!clueForCell(s, s.row, s.col, "across")) s.dir = "down";
  s.checked = false;
  s.checks = 0;
  s.reveals = 0;
  s.time = 0;
  s.wrongFlash = 0;
  s.endTimer = 0;
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    puzzle: 0,
    entries: [],
    row: 0,
    col: 0,
    dir: "across",
    clues: [],
    numbers: [],
    checked: false,
    checks: 0,
    reveals: 0,
    time: 0,
    score: 0,
    solved: [],
    cellAnim: [],
    wrongFlash: 0,
    endTimer: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    clueScrollHover: -1,
    clueHits: [],
  };
  loadPuzzle(s, Math.floor(Math.random() * PUZZLES.length));
  return s;
}

function grid(s: State): string[] {
  return PUZZLES[s.puzzle].grid;
}

function cellsOfClue(s: State, clue: Clue): { r: number; c: number }[] {
  const cells: { r: number; c: number }[] = [];
  for (let i = 0; i < clue.answer.length; i++) {
    cells.push(clue.dir === "across" ? { r: clue.row, c: clue.col + i } : { r: clue.row + i, c: clue.col });
  }
  return cells;
}

function clueForCell(s: State, r: number, c: number, dir: "across" | "down"): Clue | undefined {
  return s.clues.find((clue) => clue.dir === dir && cellsOfClue(s, clue).some((cell) => cell.r === r && cell.c === c));
}

function activeClue(s: State): Clue | undefined {
  return clueForCell(s, s.row, s.col, s.dir) ?? clueForCell(s, s.row, s.col, s.dir === "across" ? "down" : "across");
}

function step(dir: "across" | "down", delta: number): { dr: number; dc: number } {
  return dir === "across" ? { dr: 0, dc: delta } : { dr: delta, dc: 0 };
}

function advance(s: State, delta: number): void {
  const g = grid(s);
  const { dr, dc } = step(s.dir, delta);
  const r = s.row + dr;
  const c = s.col + dc;
  if (r >= 0 && c >= 0 && r < N && c < N && !isBlack(g, r, c)) {
    s.row = r;
    s.col = c;
  }
}

function moveToNextEmpty(s: State): void {
  const clue = activeClue(s);
  if (!clue) {
    advance(s, 1);
    return;
  }
  const cells = cellsOfClue(s, clue);
  const idx = cells.findIndex((cell) => cell.r === s.row && cell.c === s.col);
  for (let i = idx + 1; i < cells.length; i++) {
    if (!s.entries[cells[i].r * N + cells[i].c]) {
      s.row = cells[i].r;
      s.col = cells[i].c;
      return;
    }
  }
  if (idx + 1 < cells.length) {
    s.row = cells[idx + 1].r;
    s.col = cells[idx + 1].c;
  }
}

function isComplete(s: State): boolean {
  const g = grid(s);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (isBlack(g, r, c)) continue;
      if (s.entries[r * N + c] !== g[r][c]) return false;
    }
  }
  return true;
}

function isFilled(s: State): boolean {
  const g = grid(s);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!isBlack(g, r, c) && !s.entries[r * N + c]) return false;
    }
  }
  return true;
}

function checkWin(s: State): void {
  if (s.status !== "playing" || !isComplete(s)) {
    if (s.status === "playing" && isFilled(s) && !isComplete(s)) {
      s.wrongFlash = 0.6;
      say(s, "The grid is full, but something is off. Try Check.", 2.2);
    }
    return;
  }
  s.status = "won";
  s.endTimer = 0;
  s.checked = false;
  if (!s.solved.includes(s.puzzle)) s.solved.push(s.puzzle);
  const points = Math.max(200, 2500 - Math.floor(s.time) * 6 - s.checks * 100 - s.reveals * 150);
  s.score += points;
  for (let i = 0; i < 8; i++) {
    burst(s.particles, GX + Math.random() * CELL * N, GY + Math.random() * CELL * N, i % 2 ? GOLD_LIGHT : "#f5f0e6", 14, 200);
  }
  say(s, `Crossword complete! +${points}`, 3);
}

function typeLetter(s: State, letter: string): void {
  const i = s.row * N + s.col;
  if (isBlack(grid(s), s.row, s.col)) return;
  s.entries[i] = letter.toUpperCase();
  s.cellAnim[i] = 1;
  moveToNextEmpty(s);
  checkWin(s);
}

function backspace(s: State): void {
  const i = s.row * N + s.col;
  if (s.entries[i]) {
    s.entries[i] = "";
    return;
  }
  const { dr, dc } = step(s.dir, -1);
  const r = s.row + dr;
  const c = s.col + dc;
  if (r >= 0 && c >= 0 && r < N && c < N && !isBlack(grid(s), r, c)) {
    s.row = r;
    s.col = c;
    s.entries[r * N + c] = "";
  }
}

function toggleDir(s: State): void {
  const other = s.dir === "across" ? "down" : "across";
  if (clueForCell(s, s.row, s.col, other)) s.dir = other;
}

function selectClue(s: State, clue: Clue): void {
  s.dir = clue.dir;
  const cells = cellsOfClue(s, clue);
  const empty = cells.find((cell) => !s.entries[cell.r * N + cell.c]);
  const target = empty ?? cells[0];
  s.row = target.r;
  s.col = target.c;
}

function jumpClue(s: State, delta: number): void {
  const ordered = [...s.clues.filter((c) => c.dir === "across"), ...s.clues.filter((c) => c.dir === "down")];
  const current = activeClue(s);
  const idx = current ? ordered.indexOf(current) : 0;
  const next = ordered[(idx + delta + ordered.length) % ordered.length];
  selectClue(s, next);
}

function revealLetter(s: State): void {
  if (s.status !== "playing") return;
  const g = grid(s);
  const i = s.row * N + s.col;
  if (!isBlack(g, s.row, s.col) && s.entries[i] !== g[s.row][s.col]) {
    s.entries[i] = g[s.row][s.col];
    s.cellAnim[i] = 1;
    s.reveals++;
    moveToNextEmpty(s);
    checkWin(s);
    return;
  }
  for (let k = 0; k < N * N; k++) {
    const r = Math.floor(k / N);
    const c = k % N;
    if (!isBlack(g, r, c) && s.entries[k] !== g[r][c]) {
      s.entries[k] = g[r][c];
      s.cellAnim[k] = 1;
      s.reveals++;
      s.row = r;
      s.col = c;
      checkWin(s);
      return;
    }
  }
}

const CLUE_X = 560;
const CLUE_W = 410;

interface ClueHit {
  clue: Clue;
  x: number;
  y: number;
  w: number;
  h: number;
}

function clueLayout(ctx: CanvasRenderingContext2D | null, s: State): ClueHit[] {
  const hits: ClueHit[] = [];
  const colW = (CLUE_W - 16) / 2;
  (["across", "down"] as const).forEach((dir, column) => {
    let y = 160;
    const x = CLUE_X + column * (colW + 16);
    for (const clue of s.clues.filter((c) => c.dir === dir)) {
      let lines = 1;
      if (ctx) {
        ctx.font = `500 14px ${FONT}`;
        lines = wrapText(ctx, `${clue.number}. ${clue.clue}`, colW - 20).length;
      } else {
        lines = Math.ceil((clue.clue.length + 3) / 24);
      }
      const h = Math.max(40, lines * 18 + 18);
      hits.push({ clue, x, y, w: colW, h });
      y += h + 6;
    }
  });
  return hits;
}

function buttons(s: State): Button[] {
  const y = 548;
  const playing = s.status === "playing";
  const list: Button[] = [
    { id: "dir", label: s.dir === "across" ? "Across →" : "Down ↓", sub: "Tab", x: GX, y, w: 92, h: 44, disabled: !playing },
    { id: "check", label: s.checked ? "Hide check" : "Check", x: GX + 100, y, w: 92, h: 44, active: s.checked, disabled: !playing },
    { id: "reveal", label: "Reveal letter", x: GX + 200, y, w: 88, h: 44, disabled: !playing },
    { id: "clear", label: "Clear", x: GX + 296, y, w: 94, h: 44, disabled: !playing },
  ];
  PUZZLES.forEach((_, i) => {
    list.push({
      id: `puzzle-${i}`,
      label: `${s.solved.includes(i) ? "✓" : i + 1}`,
      x: CLUE_X + i * 46,
      y: 92,
      w: 40,
      h: 32,
      active: i === s.puzzle,
    });
  });
  list.push({
    id: "next",
    label: "Next puzzle",
    x: CLUE_X + CLUE_W - 120,
    y: 90,
    w: 120,
    h: 36,
    tone: s.status === "won" ? "gold" : "plain",
  });
  return list;
}

function handleButton(s: State, id: string): void {
  if (id === "dir") toggleDir(s);
  else if (id === "check") {
    s.checked = !s.checked;
    if (s.checked) {
      s.checks++;
      const wrong = countWrong(s);
      say(s, wrong ? `${wrong} letter${wrong === 1 ? " is" : "s are"} incorrect` : "Every letter so far is correct");
    }
  } else if (id === "reveal") revealLetter(s);
  else if (id === "clear") {
    s.entries = s.entries.map(() => "");
    s.checked = false;
  } else if (id === "next") loadPuzzle(s, s.puzzle + 1);
  else if (id.startsWith("puzzle-")) loadPuzzle(s, Number(id.slice(7)));
}

function countWrong(s: State): number {
  const g = grid(s);
  let wrong = 0;
  for (let i = 0; i < N * N; i++) {
    const r = Math.floor(i / N);
    const c = i % N;
    if (!isBlack(g, r, c) && s.entries[i] && s.entries[i] !== g[r][c]) wrong++;
  }
  return wrong;
}

function cellFromPoint(x: number, y: number): { r: number; c: number } | null {
  const c = Math.floor((x - GX) / CELL);
  const r = Math.floor((y - GY) / CELL);
  if (x < GX || y < GY || r < 0 || c < 0 || r >= N || c >= N) return null;
  return { r, c };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.wrongFlash = Math.max(0, s.wrongFlash - dt);
  for (let i = 0; i < s.cellAnim.length; i++) s.cellAnim[i] = Math.max(0, s.cellAnim[i] - dt * 4);

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id && (id === "next" || id.startsWith("puzzle-"))) handleButton(s, id);
    }
    if (input.pressed("n")) loadPuzzle(s, s.puzzle + 1);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  if (input.pointer.pressed) {
    const x = input.pointer.x;
    const y = input.pointer.y;
    const id = hitButton(buttons(s), x, y);
    if (id) {
      handleButton(s, id);
      return;
    }
    const cell = cellFromPoint(x, y);
    if (cell && !isBlack(grid(s), cell.r, cell.c)) {
      if (cell.r === s.row && cell.c === s.col) toggleDir(s);
      else {
        s.row = cell.r;
        s.col = cell.c;
        if (!clueForCell(s, s.row, s.col, s.dir)) toggleDir(s);
      }
      return;
    }
    const hit = (s.clueHits.length ? s.clueHits : clueLayout(null, s)).find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    if (hit) {
      selectClue(s, hit.clue);
      return;
    }
  }

  const g = grid(s);
  const moveCursor = (dr: number, dc: number, dir: "across" | "down") => {
    let r = s.row + dr;
    let c = s.col + dc;
    while (r >= 0 && c >= 0 && r < N && c < N && isBlack(g, r, c)) {
      r += dr;
      c += dc;
    }
    if (r >= 0 && c >= 0 && r < N && c < N) {
      s.row = r;
      s.col = c;
    }
    if (clueForCell(s, s.row, s.col, dir)) s.dir = dir;
    else if (!clueForCell(s, s.row, s.col, s.dir)) toggleDir(s);
  };
  if (input.pressed("left")) {
    if (s.dir !== "across" && clueForCell(s, s.row, s.col, "across")) s.dir = "across";
    else moveCursor(0, -1, "across");
  }
  if (input.pressed("right")) {
    if (s.dir !== "across" && clueForCell(s, s.row, s.col, "across")) s.dir = "across";
    else moveCursor(0, 1, "across");
  }
  if (input.pressed("up")) {
    if (s.dir !== "down" && clueForCell(s, s.row, s.col, "down")) s.dir = "down";
    else moveCursor(-1, 0, "down");
  }
  if (input.pressed("down")) {
    if (s.dir !== "down" && clueForCell(s, s.row, s.col, "down")) s.dir = "down";
    else moveCursor(1, 0, "down");
  }
  if (input.pressed("tab") || input.pressed(" ")) jumpClue(s, input.down("shift") ? -1 : 1);
  if (input.pressed("space")) toggleDir(s);
  if (input.pressed("backspace")) backspace(s);
  if (input.pressed("delete")) s.entries[s.row * N + s.col] = "";
  if (input.pressed("enter")) jumpClue(s, 1);
  if (input.pressed("c") && false) handleButton(s, "check");

  for (let code = 97; code <= 122; code++) {
    const ch = String.fromCharCode(code);
    if (input.pressed(ch)) {
      typeLetter(s, ch);
      if (s.status !== "playing") return;
    }
  }
}

function clueSolved(s: State, clue: Clue): boolean {
  return cellsOfClue(s, clue).every((cell, i) => s.entries[cell.r * N + cell.c] === clue.answer[i]);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time);
  const p = PUZZLES[s.puzzle];
  drawTitle(ctx, "Mini Crossword", `${p.title} • 5×5`);
  const g = p.grid;
  const active = activeClue(s);
  const activeCells = active ? cellsOfClue(s, active) : [];
  const won = s.status === "won";

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, GX - 12, GY - 12, CELL * N + 24, CELL * N + 24, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(217,171,78,0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = GX + c * CELL;
      const y = GY + r * CELL;
      const i = r * N + c;
      if (isBlack(g, r, c)) {
        const bg = ctx.createLinearGradient(x, y, x + CELL, y + CELL);
        bg.addColorStop(0, "#2a2430");
        bg.addColorStop(1, "#15121a");
        ctx.fillStyle = bg;
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = "rgba(217,171,78,0.18)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
        continue;
      }
      const selected = r === s.row && c === s.col && !won;
      const inWord = activeCells.some((cell) => cell.r === r && cell.c === c) && !won;
      const letter = s.entries[i];
      const wrong = s.checked && letter && letter !== g[r][c];
      if (won) {
        const t = clamp(s.endTimer * 1.5 - (r + c) * 0.08, 0, 1);
        ctx.fillStyle = `rgb(${Math.round(246 - 20 * t)}, ${Math.round(238 - 30 * t)}, ${Math.round(220 - 90 * t)})`;
      } else if (selected) {
        ctx.fillStyle = "#f0c975";
      } else if (inWord) {
        ctx.fillStyle = "#e9d7ad";
      } else {
        ctx.fillStyle = (r + c) % 2 ? "#f3ecdf" : "#f8f3e9";
      }
      if (wrong) ctx.fillStyle = "#f6c1bd";
      if (s.wrongFlash > 0 && letter && letter !== g[r][c]) ctx.fillStyle = "#f3b5b0";
      ctx.fillRect(x, y, CELL, CELL);
      ctx.strokeStyle = "rgba(60,45,25,0.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);

      if (s.numbers[i]) {
        text(ctx, String(s.numbers[i]), x + 6, y + 11, 12, selected ? "#4a340c" : "#6b5530", "left", 800);
      }
      if (letter) {
        const pop = 1 + s.cellAnim[i] * 0.25;
        ctx.save();
        ctx.translate(x + CELL / 2, y + CELL / 2 + 5);
        ctx.scale(pop, pop);
        text(ctx, letter, 0, 0, 40, wrong ? "#991b1b" : "#1d1812", "center", 700, SERIF);
        ctx.restore();
      }
      if (wrong) {
        ctx.fillStyle = "#b91c1c";
        ctx.beginPath();
        ctx.moveTo(x + CELL - 14, y + 2);
        ctx.lineTo(x + CELL - 2, y + 2);
        ctx.lineTo(x + CELL - 2, y + 14);
        ctx.fill();
      }
      if (selected) {
        ctx.strokeStyle = "#8a5f16";
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3);
      }
    }
  }

  // Active clue bar
  if (active) {
    panel(ctx, { x: GX - 12, y: GY + CELL * N + 22, w: CELL * N + 24, h: 0 }, 10);
  }

  paintParticles(ctx, s.particles);
  drawButtons(ctx, buttons(s), s.px, s.py);

  // Clue panel
  panel(ctx, { x: CLUE_X - 18, y: 80, w: CLUE_W + 36, h: 520 }, 16);
  text(ctx, "PUZZLE", CLUE_X, 78, 11, GOLD_LIGHT, "left", 800);
  const colW = (CLUE_W - 16) / 2;
  text(ctx, "ACROSS", CLUE_X, 142, 13, GOLD_LIGHT, "left", 800);
  text(ctx, "DOWN", CLUE_X + colW + 16, 142, 13, GOLD_LIGHT, "left", 800);

  s.clueHits = clueLayout(ctx, s);
  for (const hit of s.clueHits) {
    const isActive = active === hit.clue;
    const solved = clueSolved(s, hit.clue);
    const hover = s.px >= hit.x && s.px <= hit.x + hit.w && s.py >= hit.y && s.py <= hit.y + hit.h;
    ctx.fillStyle = isActive ? "rgba(217,171,78,0.26)" : hover ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.03)";
    roundRect(ctx, hit.x, hit.y, hit.w, hit.h, 8);
    ctx.fill();
    if (isActive) {
      ctx.strokeStyle = GOLD_LIGHT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = GOLD_LIGHT;
      ctx.fillRect(hit.x, hit.y + 6, 3, hit.h - 12);
    }
    ctx.font = `500 14px ${FONT}`;
    const lines = wrapText(ctx, `${hit.clue.number}. ${hit.clue.clue}`, hit.w - 20);
    lines.forEach((line, li) => {
      text(
        ctx,
        line,
        hit.x + 12,
        hit.y + 18 + li * 18,
        14,
        solved ? "rgba(245,240,230,0.45)" : isActive ? "#fff4d6" : CREAM,
        "left",
        isActive ? 700 : 500
      );
    });
    if (solved) {
      text(ctx, "✓", hit.x + hit.w - 10, hit.y + hit.h - 11, 12, "#86efac", "right", 800);
    }
  }

  if (active && !won) {
    const label = `${active.number} ${active.dir === "across" ? "Across" : "Down"}`;
    ctx.fillStyle = "rgba(12,13,19,0.85)";
    roundRect(ctx, CLUE_X - 18, 548, CLUE_W + 36, 42, 10);
    ctx.fill();
    text(ctx, label, CLUE_X, 569, 13, GOLD_LIGHT, "left", 800);
    ctx.font = `600 14px ${FONT}`;
    const clueText = active.clue.length > 42 ? `${active.clue.slice(0, 41)}…` : active.clue;
    text(ctx, clueText, CLUE_X + 92, 569, 14, CREAM, "left", 600);
  }

  if (won && s.endTimer > 0.4) {
    drawBanner(ctx, "Crossword solved", `${p.title} • ${formatTime(s.time)} • ${s.reveals} revealed`, 22, 430);
  }
  drawToast(ctx, s.notice, s.noticeTimer, GX + (CELL * N) / 2, 112);
}

export const miniCrossword: VideoDefinition<State> = {
  slug: "mini-crossword",
  usesLetterP: true,
  width: W,
  height: H,
  hint: "Fill the 5×5 grid from the across and down clues. Click a cell to select it, click it again to switch direction, and type letters. Arrows move, Tab changes clue.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
    { label: "Switch direction", key: "space" },
    { label: "Delete", key: "backspace" },
    { label: "Next clue", key: "tab" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    let filled = 0;
    let total = 0;
    const g = grid(s);
    for (let i = 0; i < N * N; i++) {
      if (isBlack(g, Math.floor(i / N), i % N)) continue;
      total++;
      if (s.entries[i]) filled++;
    }
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Crossword solved" : "Mini Crossword",
      stats: [
        { label: "Filled", value: `${filled}/${total}` },
        { label: "Time", value: formatTime(s.time) },
        { label: "Puzzle", value: `${s.puzzle + 1}/${PUZZLES.length}` },
        { label: "Direction", value: s.dir === "across" ? "Across" : "Down" },
      ],
      message: s.status === "won" ? PUZZLES[s.puzzle].title : activeClue(s)?.clue ?? "",
      summary: `Mini Crossword • ${PUZZLES[s.puzzle].title} • ${s.status === "won" ? "solved" : `${filled}/${total} filled`} • ${formatTime(s.time)} • ${s.score.toLocaleString()} pts`,
    };
  },
};
