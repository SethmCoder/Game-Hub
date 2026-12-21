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
  SERIF,
  W,
  drawBackground,
  drawButtons,
  drawTitle,
  drawToast,
  formatTime,
  hitButton,
  inside,
  paintParticles,
  panel,
  say,
  shuffle,
  stepParticles,
  text,
  tickNotice,
  type Button,
  type Rect,
} from "./shared";

interface Group {
  name: string;
  words: [string, string, string, string];
}

interface Puzzle {
  title: string;
  /** Ordered from easiest to hardest. */
  groups: [Group, Group, Group, Group];
}

const PUZZLES: Puzzle[] = [
  {
    title: "Parlor Warm-Up",
    groups: [
      { name: "Citrus fruits", words: ["LEMON", "LIME", "ORANGE", "GRAPEFRUIT"] },
      { name: "Chess pieces", words: ["ROOK", "BISHOP", "KNIGHT", "PAWN"] },
      { name: "Kinds of weather", words: ["DRIZZLE", "THUNDER", "SLEET", "BREEZE"] },
      { name: "___ board", words: ["CHALK", "DASH", "SURF", "SKATE"] },
    ],
  },
  {
    title: "Evening Edition",
    groups: [
      { name: "Shades of blue", words: ["AZURE", "COBALT", "NAVY", "TEAL"] },
      { name: "Kitchen tools", words: ["WHISK", "LADLE", "SPATULA", "GRATER"] },
      { name: "String instruments", words: ["VIOLIN", "CELLO", "HARP", "BANJO"] },
      { name: "___ light", words: ["MOON", "SPOT", "DAY", "FLASH"] },
    ],
  },
  {
    title: "Hidden Threads",
    groups: [
      { name: "Dog breeds", words: ["BEAGLE", "POODLE", "COLLIE", "PUG"] },
      { name: "Gemstones", words: ["RUBY", "OPAL", "JADE", "TOPAZ"] },
      { name: "Parts of a shoe", words: ["LACE", "SOLE", "TONGUE", "HEEL"] },
      { name: "Things you can cast", words: ["SPELL", "SHADOW", "VOTE", "NET"] },
    ],
  },
  {
    title: "Table Talk",
    groups: [
      { name: "Pasta shapes", words: ["PENNE", "FUSILLI", "RIGATONI", "ORZO"] },
      { name: "Constellations", words: ["ORION", "LYRA", "DRACO", "HYDRA"] },
      { name: "Card suits", words: ["HEARTS", "SPADES", "CLUBS", "DIAMONDS"] },
      { name: "___ fish", words: ["SWORD", "STAR", "JELLY", "CAT"] },
    ],
  },
  {
    title: "Winter Walk",
    groups: [
      { name: "Trees", words: ["MAPLE", "BIRCH", "CEDAR", "WILLOW"] },
      { name: "Spans of time", words: ["MINUTE", "DECADE", "CENTURY", "FORTNIGHT"] },
      { name: "Baking actions", words: ["KNEAD", "SIFT", "PROOF", "FOLD"] },
      { name: "Snow ___", words: ["FLAKE", "BALL", "MAN", "PLOW"] },
    ],
  },
  {
    title: "Double Meanings",
    groups: [
      { name: "Garden flowers", words: ["TULIP", "DAISY", "PEONY", "IRIS"] },
      { name: "Coffee drinks", words: ["LATTE", "MOCHA", "ESPRESSO", "CORTADO"] },
      { name: "Parts of a river", words: ["BANK", "MOUTH", "BED", "SOURCE"] },
      { name: "Can follow “fire”", words: ["FLY", "PLACE", "WORK", "WOOD"] },
    ],
  },
];

const LEVEL_COLORS = [
  { bg: "#e8c15a", bg2: "#c99a2e", text: "#2a1e05", name: "Straightforward" },
  { bg: "#7cc47f", bg2: "#3f9150", text: "#08240f", name: "Moderate" },
  { bg: "#6aa8e8", bg2: "#3268b5", text: "#061a36", name: "Tricky" },
  { bg: "#b48ae0", bg2: "#7a4bb0", text: "#1d0b33", name: "Devious" },
];

const MAX_MISTAKES = 4;

interface Tile {
  word: string;
  group: number;
  x: number;
  y: number;
  shake: number;
  pop: number;
}

interface SolvedGroup {
  group: number;
  y: number;
  targetY: number;
  appear: number;
}

interface State {
  status: VideoStatus;
  puzzle: number;
  tiles: Tile[];
  selected: string[];
  solved: SolvedGroup[];
  mistakes: number;
  guesses: string[];
  time: number;
  score: number;
  cursor: number;
  cursorVisible: boolean;
  solvedPuzzles: number[];
  endTimer: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  revealAll: boolean;
}

const GRID_X = 40;
const GRID_Y = 118;
const TILE_W = 160;
const TILE_H = 92;
const GAP = 12;
const ROW_H = TILE_H + GAP;

function loadPuzzle(s: State, index: number): void {
  s.puzzle = ((index % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
  const tiles: Tile[] = [];
  PUZZLES[s.puzzle].groups.forEach((g, gi) => {
    for (const word of g.words) tiles.push({ word, group: gi, x: 0, y: 0, shake: 0, pop: 0 });
  });
  s.tiles = shuffle(tiles);
  s.tiles.forEach((t, i) => {
    const pos = slotPosition(s.solved.length, i);
    t.x = pos.x;
    t.y = pos.y;
  });
  s.selected = [];
  s.solved = [];
  s.mistakes = 0;
  s.guesses = [];
  s.time = 0;
  s.cursor = 0;
  s.endTimer = 0;
  s.revealAll = false;
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    puzzle: 0,
    tiles: [],
    selected: [],
    solved: [],
    mistakes: 0,
    guesses: [],
    time: 0,
    score: 0,
    cursor: 0,
    cursorVisible: false,
    solvedPuzzles: [],
    endTimer: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    revealAll: false,
  };
  loadPuzzle(s, Math.floor(Math.random() * PUZZLES.length));
  return s;
}

function slotPosition(solvedCount: number, index: number): { x: number; y: number } {
  const col = index % 4;
  const row = Math.floor(index / 4);
  return {
    x: GRID_X + col * (TILE_W + GAP),
    y: GRID_Y + (solvedCount + row) * ROW_H,
  };
}

function solvedRect(row: number): Rect {
  return { x: GRID_X, y: GRID_Y + row * ROW_H, w: TILE_W * 4 + GAP * 3, h: TILE_H };
}

function tileRect(t: Tile): Rect {
  return { x: t.x, y: t.y, w: TILE_W, h: TILE_H };
}

function toggleWord(s: State, word: string): void {
  if (s.status !== "playing") return;
  const tile = s.tiles.find((t) => t.word === word);
  if (!tile) return;
  const idx = s.selected.indexOf(word);
  if (idx >= 0) s.selected.splice(idx, 1);
  else if (s.selected.length < 4) {
    s.selected.push(word);
    tile.pop = 1;
  } else {
    say(s, "You can select four words. Deselect one to change your guess.", 1.6);
  }
}

function submit(s: State): void {
  if (s.status !== "playing") return;
  if (s.selected.length !== 4) {
    say(s, "Select four words before submitting");
    return;
  }
  const key = [...s.selected].sort().join("|");
  if (s.guesses.includes(key)) {
    say(s, "You already tried that combination");
    shakeSelected(s);
    return;
  }
  s.guesses.push(key);
  const groups = PUZZLES[s.puzzle].groups;
  const counts = [0, 0, 0, 0];
  for (const word of s.selected) {
    const tile = s.tiles.find((t) => t.word === word);
    if (tile) counts[tile.group]++;
  }
  const match = counts.findIndex((c) => c === 4);
  if (match >= 0) {
    const row = s.solved.length;
    s.solved.push({ group: match, y: GRID_Y + row * ROW_H + 30, targetY: GRID_Y + row * ROW_H, appear: 0 });
    const rect = solvedRect(row);
    s.tiles = s.tiles.filter((t) => t.group !== match);
    s.selected = [];
    const points = 250 + (MAX_MISTAKES - s.mistakes) * 50 + match * 50;
    s.score += points;
    for (let i = 0; i < 4; i++) {
      burst(s.particles, rect.x + 90 + i * 170, rect.y + TILE_H / 2, LEVEL_COLORS[match].bg, 14, 180);
    }
    say(s, `${groups[match].name}! +${points}`, 1.8);
    reposition(s);
    if (s.solved.length === 4) {
      s.status = "won";
      s.endTimer = 0;
      const bonus = Math.max(0, 1000 - Math.floor(s.time) * 3) + (MAX_MISTAKES - s.mistakes) * 250;
      s.score += bonus;
      if (!s.solvedPuzzles.includes(s.puzzle)) s.solvedPuzzles.push(s.puzzle);
      say(s, `All groups found! Bonus +${bonus}`, 3);
    } else if (s.solved.length === 3) {
      // The final group is known once three are solved.
      const last = s.tiles[0]?.group ?? 0;
      windowlessAutoSolve(s, last);
    }
    return;
  }
  s.mistakes++;
  shakeSelected(s);
  if (counts.some((c) => c === 3)) say(s, "One away…", 1.8);
  else say(s, "Not a group", 1.5);
  if (s.mistakes >= MAX_MISTAKES) {
    s.status = "over";
    s.endTimer = 0;
    s.revealAll = true;
    const remaining = groups.map((_, i) => i).filter((i) => !s.solved.some((g) => g.group === i));
    for (const gi of remaining) {
      const row = s.solved.length;
      s.solved.push({ group: gi, y: GRID_Y + row * ROW_H + 30, targetY: GRID_Y + row * ROW_H, appear: -0.25 * (row - (4 - remaining.length)) });
    }
    s.tiles = [];
    s.selected = [];
    say(s, "Out of guesses. The remaining groups are revealed.", 3);
  }
}

function windowlessAutoSolve(s: State, group: number): void {
  const row = s.solved.length;
  s.solved.push({ group, y: GRID_Y + row * ROW_H + 30, targetY: GRID_Y + row * ROW_H, appear: -0.35 });
  s.tiles = s.tiles.filter((t) => t.group !== group);
  s.selected = [];
  s.score += 200;
  s.status = "won";
  s.endTimer = 0;
  const bonus = Math.max(0, 1000 - Math.floor(s.time) * 3) + (MAX_MISTAKES - s.mistakes) * 250;
  s.score += bonus;
  if (!s.solvedPuzzles.includes(s.puzzle)) s.solvedPuzzles.push(s.puzzle);
  const rect = solvedRect(row);
  burst(s.particles, rect.x + rect.w / 2, rect.y + rect.h / 2, LEVEL_COLORS[group].bg, 30, 220);
}

function shakeSelected(s: State): void {
  for (const t of s.tiles) if (s.selected.includes(t.word)) t.shake = 0.5;
}

function reposition(s: State): void {
  s.tiles.forEach((t, i) => {
    void i;
    void t;
  });
}

function buttons(s: State): Button[] {
  const x = 760;
  const w = 210;
  const playing = s.status === "playing";
  const list: Button[] = [
    { id: "submit", label: "Submit", sub: "Enter", x, y: 176, w, h: 50, tone: "gold", disabled: !playing || s.selected.length !== 4 },
    { id: "deselect", label: "Deselect all", sub: "Backspace", x, y: 236, w, h: 44, disabled: !playing || s.selected.length === 0 },
    { id: "shuffle", label: "Shuffle", sub: "S", x, y: 290, w, h: 44, disabled: !playing || s.tiles.length < 2 },
  ];
  PUZZLES.forEach((p, i) => {
    list.push({
      id: `puzzle-${i}`,
      label: `${s.solvedPuzzles.includes(i) ? "✓ " : ""}${i + 1}. ${p.title}`,
      x,
      y: 392 + i * 32,
      w,
      h: 28,
      active: i === s.puzzle,
    });
  });
  return list;
}

function handleButton(s: State, id: string): void {
  if (id === "submit") submit(s);
  else if (id === "deselect") s.selected = [];
  else if (id === "shuffle") {
    if (s.status !== "playing") return;
    s.tiles = shuffle(s.tiles);
    s.tiles.forEach((t) => (t.pop = 0.6));
  } else if (id.startsWith("puzzle-")) {
    loadPuzzle(s, Number(id.slice(7)));
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  for (const t of s.tiles) {
    t.shake = Math.max(0, t.shake - dt);
    t.pop = Math.max(0, t.pop - dt * 3);
  }
  for (const g of s.solved) {
    g.appear = Math.min(1, g.appear + dt * 2.5);
    g.y += (g.targetY - g.y) * Math.min(1, dt * 10);
  }
  s.tiles.forEach((t, i) => {
    const target = slotPosition(s.solved.length, i);
    t.x += (target.x - t.x) * Math.min(1, dt * 12);
    t.y += (target.y - t.y) * Math.min(1, dt * 12);
  });

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id?.startsWith("puzzle-")) handleButton(s, id);
    }
    if (input.pressed("n")) loadPuzzle(s, s.puzzle + 1);
    return;
  }
  if (s.status !== "playing") return;
  s.time += dt;

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id) {
      handleButton(s, id);
      return;
    }
    const tile = s.tiles.find((t) => inside(input.pointer.x, input.pointer.y, tileRect(t)));
    if (tile) {
      toggleWord(s, tile.word);
      s.cursor = s.tiles.indexOf(tile);
      return;
    }
  }

  if (s.tiles.length) {
    s.cursor = clamp(s.cursor, 0, s.tiles.length - 1);
    let moved = false;
    const col = s.cursor % 4;
    if (input.pressed("left") && col > 0) {
      s.cursor--;
      moved = true;
    }
    if (input.pressed("right") && col < 3 && s.cursor + 1 < s.tiles.length) {
      s.cursor++;
      moved = true;
    }
    if (input.pressed("up") && s.cursor - 4 >= 0) {
      s.cursor -= 4;
      moved = true;
    }
    if (input.pressed("down") && s.cursor + 4 < s.tiles.length) {
      s.cursor += 4;
      moved = true;
    }
    if (moved) s.cursorVisible = true;
    if (input.pressed("space")) {
      s.cursorVisible = true;
      toggleWord(s, s.tiles[s.cursor].word);
    }
  }
  if (input.pressed("enter")) submit(s);
  if (input.pressed("backspace") || input.pressed("escape")) s.selected = [];
  if (input.pressed("s")) handleButton(s, "shuffle");
  if (input.pressed("n")) loadPuzzle(s, s.puzzle + 1);
  for (let i = 1; i <= PUZZLES.length; i++) {
    if (input.pressed(String(i))) loadPuzzle(s, i - 1);
  }
}

function drawTile(ctx: CanvasRenderingContext2D, t: Tile, selected: boolean, hover: boolean, cursor: boolean, time: number): void {
  const shakeX = t.shake > 0 ? Math.sin(t.shake * 60) * 6 * t.shake : 0;
  const scale = 1 + t.pop * 0.06 - (selected ? 0.02 : 0);
  const cx = t.x + TILE_W / 2 + shakeX;
  const cy = t.y + TILE_H / 2 + (selected ? -3 : 0);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  if (selected) {
    const g = ctx.createLinearGradient(0, -TILE_H / 2, 0, TILE_H / 2);
    g.addColorStop(0, "#f3d48a");
    g.addColorStop(1, "#c9973b");
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0, -TILE_H / 2, 0, TILE_H / 2);
    g.addColorStop(0, hover ? "#3a3440" : "#2c2833");
    g.addColorStop(1, hover ? "#2a2530" : "#1e1b25");
    ctx.fillStyle = g;
  }
  roundRect(ctx, -TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 12);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = selected ? "#fff1c2" : hover ? "rgba(240,201,117,0.75)" : "rgba(217,171,78,0.28)";
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.stroke();
  if (cursor) {
    ctx.strokeStyle = `rgba(125,211,252,${0.6 + Math.sin(time * 6) * 0.3})`;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -TILE_W / 2 + 4, -TILE_H / 2 + 4, TILE_W - 8, TILE_H - 8, 9);
    ctx.stroke();
  }
  const size = t.word.length > 8 ? 17 : t.word.length > 6 ? 19 : 22;
  text(ctx, t.word, 0, 1, size, selected ? "#1d1506" : CREAM, "center", 800);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#b48ae0");
  const puzzle = PUZZLES[s.puzzle];
  drawTitle(ctx, "Word Groups", `${puzzle.title} • Find four groups of four`);

  // Mistakes
  text(ctx, "Mistakes remaining", GRID_X, 94, 13, MUTED, "left", 600);
  for (let i = 0; i < MAX_MISTAKES; i++) {
    const left = i < MAX_MISTAKES - s.mistakes;
    ctx.fillStyle = left ? GOLD_LIGHT : "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(GRID_X + 160 + i * 24, 94, 8, 0, Math.PI * 2);
    ctx.fill();
    if (!left) {
      ctx.strokeStyle = "rgba(248,113,113,0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(GRID_X + 156 + i * 24, 90);
      ctx.lineTo(GRID_X + 164 + i * 24, 98);
      ctx.moveTo(GRID_X + 164 + i * 24, 90);
      ctx.lineTo(GRID_X + 156 + i * 24, 98);
      ctx.stroke();
    }
  }

  // Solved groups
  s.solved.forEach((g) => {
    const level = LEVEL_COLORS[g.group];
    const group = puzzle.groups[g.group];
    const rect = solvedRect(0);
    const a = clamp(g.appear, 0, 1);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const scaleY = 0.6 + 0.4 * a;
    ctx.translate(rect.x + rect.w / 2, g.y + TILE_H / 2);
    ctx.scale(1, scaleY);
    ctx.translate(-(rect.x + rect.w / 2), -(g.y + TILE_H / 2));
    const grad = ctx.createLinearGradient(rect.x, g.y, rect.x + rect.w, g.y + TILE_H);
    grad.addColorStop(0, level.bg);
    grad.addColorStop(1, level.bg2);
    ctx.fillStyle = grad;
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    roundRect(ctx, rect.x, g.y, rect.w, TILE_H, 12);
    ctx.fill();
    ctx.shadowColor = "transparent";
    text(ctx, group.name.toUpperCase(), rect.x + rect.w / 2, g.y + 30, 17, level.text, "center", 800);
    text(ctx, group.words.join("   •   "), rect.x + rect.w / 2, g.y + 62, 18, level.text, "center", 700);
    text(ctx, level.name, rect.x + rect.w - 14, g.y + 14, 10, level.text, "right", 700);
    ctx.restore();
  });

  s.tiles.forEach((t, i) => {
    const hover = inside(s.px, s.py, tileRect(t)) && s.status === "playing";
    drawTile(ctx, t, s.selected.includes(t.word), hover, s.cursorVisible && s.cursor === i && s.status === "playing", time);
  });

  paintParticles(ctx, s.particles);

  panel(ctx, { x: 740, y: 100, w: 240, h: 500 }, 16);
  text(ctx, "SELECTION", 760, 124, 11, GOLD_LIGHT, "left", 800);
  text(ctx, `${s.selected.length} / 4 words`, 760, 150, 20, CREAM, "left", 700, SERIF);
  drawButtons(ctx, buttons(s), s.px, s.py);
  text(ctx, "PUZZLES", 760, 374, 11, GOLD_LIGHT, "left", 800);

  // Difficulty legend
  LEVEL_COLORS.forEach((level, i) => {
    // legend omitted to keep panel uncluttered
    void level;
    void i;
  });

  if (s.status === "won" && s.endTimer > 0.5) {
    text(ctx, `All four groups found • ${MAX_MISTAKES - s.mistakes} mistakes to spare • ${formatTime(s.time)}`, GRID_X + (TILE_W * 4 + GAP * 3) / 2, H - 26, 16, GOLD_LIGHT, "center", 700, SERIF);
  } else if (s.status === "over" && s.endTimer > 0.5) {
    text(ctx, `Out of guesses • you found ${countPlayerGroups(s)} of 4 groups`, GRID_X + (TILE_W * 4 + GAP * 3) / 2, H - 26, 16, "#fca5a5", "center", 700, SERIF);
  }
  drawToast(ctx, s.notice, s.noticeTimer, GRID_X + (TILE_W * 4 + GAP * 3) / 2, H - 26);
}

function countPlayerGroups(s: State): number {
  const groups = PUZZLES[s.puzzle].groups;
  let count = 0;
  for (const guess of s.guesses) {
    const words = guess.split("|");
    if (groups.some((g) => g.words.every((w) => words.includes(w)))) count++;
  }
  return count;
}

export const wordGroups: VideoDefinition<State> = {
  slug: "word-groups",
  width: W,
  height: H,
  hint: "Find four groups of four connected words. Select four words and submit. You can make up to four mistakes.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "Submit", key: "enter" },
    { label: "Deselect", key: "backspace" },
    { label: "Shuffle", key: "s" },
    { label: "Next puzzle", key: "n" },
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
      title: s.status === "over" ? "Out of guesses" : s.status === "won" ? "Groups solved" : "Word Groups",
      stats: [
        { label: "Groups", value: `${s.status === "over" ? countPlayerGroups(s) : Math.min(4, s.solved.length)}/4` },
        { label: "Mistakes", value: `${s.mistakes}/${MAX_MISTAKES}` },
        { label: "Time", value: formatTime(s.time) },
        { label: "Puzzle", value: `${s.puzzle + 1}/${PUZZLES.length}` },
      ],
      message: s.status === "over" ? "Remaining groups revealed" : `${s.selected.length} selected`,
      summary: `Word Groups • ${PUZZLES[s.puzzle].title} • ${s.status === "won" ? "solved" : s.status === "over" ? "out of guesses" : "in progress"} • ${s.mistakes} mistakes • ${s.score.toLocaleString()} pts`,
    };
  },
};
