import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import { ANSWER_WORDS } from "../../word-guess/words";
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
  hitButton,
  shuffle,
  text,
  type Button,
} from "./shared";

const SIZE = 4;
const CELL = 78;
const OX = 120;
const OY = 150;
const TIME = 90;
const TARGET = 40;

const EXTRA = [
  "THE", "AND", "FOR", "ARE", "BUT", "NOT", "YOU", "ALL", "CAN", "HER", "WAS", "ONE", "OUR", "OUT", "DAY", "GET", "HAS", "HIM", "HIS", "HOW",
  "MAN", "NEW", "NOW", "OLD", "SEE", "TWO", "WAY", "WHO", "BOY", "DID", "ITS", "LET", "PUT", "SAY", "SHE", "TOO", "USE", "CAT", "DOG", "SUN",
  "RUN", "TOP", "RED", "BIG", "HAT", "MAP", "PEN", "CUP", "BOX", "KEY", "TEA", "EGG", "ICE", "OWL", "FOX", "BEE", "ANT", "ARM", "EAR", "EYE",
  "THAT", "WITH", "HAVE", "THIS", "WILL", "YOUR", "FROM", "THEY", "BEEN", "CALL", "COME", "EACH", "FIND", "GIVE", "HAND", "HIGH", "KEEP", "LAST",
  "MADE", "MOST", "NEAR", "ONLY", "OVER", "PART", "SAME", "SHOW", "TAKE", "TELL", "THAN", "THEM", "THEN", "TIME", "VERY", "WHEN", "WORD", "WORK",
  "YEAR", "BOOK", "CARD", "GAME", "GOLD", "HOME", "KING", "LAMP", "MOON", "PLAY", "RAIN", "SHIP", "STAR", "TREE", "WIND", "FIRE", "FISH", "BIRD",
  "CAKE", "DOOR", "FROG", "GOAT", "HILL", "JUMP", "KITE", "LAKE", "MILK", "NEST", "PARK", "ROAD", "SAND", "TOWN", "WAVE", "YARD", "BLUE", "DARK",
  "EAST", "FARM", "GIFT", "HOPE", "IDEA", "JOIN", "KIND", "LIFE", "MIND", "NOTE", "OPEN", "PAGE", "QUIZ", "RACE", "SONG", "TALK", "UNIT", "VAST",
  "ABOUT", "AFTER", "AGAIN", "BEACH", "BREAD", "CHAIR", "DREAM", "EARTH", "FRUIT", "GREEN", "HOUSE", "LIGHT", "MUSIC", "NIGHT", "OCEAN", "PLANT",
  "QUEEN", "RIVER", "STONE", "TABLE", "WATER", "WORLD", "SMILE", "TRAIN", "CLOUD", "HEART", "HORSE", "LEMON", "MONEY", "PAPER", "RADIO", "SUGAR",
];

const DICT = new Set([...EXTRA, ...ANSWER_WORDS]);
const LETTERS = "EEEEEEEEEEEEAAAAAAAAAIIIIIIIIOOOOOOOUUUNNNNRRRRRTTTTTTLLLLSSSSDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ";

interface State {
  status: VideoStatus;
  grid: string[][];
  path: { x: number; y: number }[];
  typed: string;
  found: string[];
  score: number;
  time: number;
  message: string;
  pointerX: number;
  pointerY: number;
  tracing: boolean;
}

function makeGrid(): string[][] {
  return Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]));
}

function create(): State {
  return {
    status: "ready",
    grid: makeGrid(),
    path: [],
    typed: "",
    found: [],
    score: 0,
    time: TIME,
    message: "Trace a word, or type it and press Enter.",
    pointerX: -1,
    pointerY: -1,
    tracing: false,
  };
}

function wordScore(word: string): number {
  if (word.length <= 4) return 1;
  if (word.length === 5) return 2;
  if (word.length === 6) return 3;
  return 5;
}

function pathWord(s: State): string {
  return s.path.map((p) => s.grid[p.y][p.x]).join("");
}

function adjacent(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1;
}

function cellAt(x: number, y: number): { x: number; y: number } | null {
  const cx = Math.floor((x - OX) / CELL);
  const cy = Math.floor((y - OY) / CELL);
  if (cx < 0 || cy < 0 || cx >= SIZE || cy >= SIZE) return null;
  return { x: cx, y: cy };
}

function submit(s: State, word: string): void {
  const clean = word.toUpperCase();
  if (clean.length < 3) {
    s.message = "Words need at least three letters.";
    return;
  }
  if (s.found.includes(clean)) {
    s.message = "Already found.";
    return;
  }
  if (!DICT.has(clean)) {
    s.message = `${clean} is not in the word list.`;
    return;
  }
  if (!canTrace(s.grid, clean)) {
    s.message = `${clean} is not on this grid.`;
    return;
  }
  const gained = wordScore(clean);
  s.found.push(clean);
  s.score += gained;
  s.message = `${clean} · +${gained}`;
  if (s.score >= TARGET) {
    s.status = "won";
    s.message = "Score mark reached.";
  }
}

function canTrace(grid: string[][], word: string): boolean {
  const seen = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
  const walk = (x: number, y: number, i: number): boolean => {
    if (grid[y][x] !== word[i]) return false;
    if (i === word.length - 1) return true;
    seen[y][x] = true;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || seen[ny][nx]) continue;
        if (walk(nx, ny, i + 1)) return true;
      }
    }
    seen[y][x] = false;
    return false;
  };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (walk(x, y, 0)) return true;
  return false;
}

const BUTTONS: Button[] = [
  { id: "submit", label: "Submit", x: 560, y: 470, w: 140, h: 42, tone: "gold" },
  { id: "clear", label: "Clear", x: 716, y: 470, w: 120, h: 42 },
];

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  s.time -= dt;
  if (s.time <= 0) {
    s.time = 0;
    s.status = s.score >= TARGET ? "won" : "over";
    s.message = s.status === "won" ? "Score mark reached." : "Time ran out before the mark.";
    return;
  }

  for (let code = 65; code <= 90; code++) {
    const key = String.fromCharCode(code).toLowerCase();
    if (input.pressed(key)) s.typed += key.toUpperCase();
  }
  if (input.pressed("backspace")) s.typed = s.typed.slice(0, -1);
  if (input.pressed("enter") && s.typed) {
    submit(s, s.typed);
    s.typed = "";
  }

  const cell = cellAt(s.pointerX, s.pointerY);
  if (input.pointer.down && cell) {
    s.tracing = true;
    const last = s.path[s.path.length - 1];
    if (!last) s.path = [cell];
    else if ((last.x !== cell.x || last.y !== cell.y) && adjacent(last, cell) && !s.path.some((p) => p.x === cell.x && p.y === cell.y)) {
      s.path.push(cell);
    }
  }
  if (input.pointer.released && s.tracing) {
    s.tracing = false;
    if (s.path.length) submit(s, pathWord(s));
    s.path = [];
  }
  if (input.pointer.released) {
    const hit = hitButton(BUTTONS, s.pointerX, s.pointerY);
    if (hit === "submit" && s.typed) {
      submit(s, s.typed);
      s.typed = "";
    }
    if (hit === "clear") {
      s.typed = "";
      s.path = [];
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, 0, "#93c5fd");
  drawTitle(ctx, "Word Hunt", "Trace adjacent letters, including diagonals");
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const px = OX + x * CELL;
      const py = OY + y * CELL;
      const on = s.path.some((p) => p.x === x && p.y === y);
      ctx.fillStyle = on ? "#f0c975" : "#f8fafc";
      ctx.beginPath();
      ctx.roundRect(px + 6, py + 6, CELL - 12, CELL - 12, 12);
      ctx.fill();
      text(ctx, s.grid[y][x], px + CELL / 2, py + CELL / 2, 28, "#1c1917", "center", 800);
    }
  }
  text(ctx, s.typed || pathWord(s) || "—", 700, 180, 28, GOLD_LIGHT);
  text(ctx, `Time ${Math.ceil(s.time)}s`, 700, 230, 18, CREAM);
  text(ctx, `Score ${s.score}/${TARGET}`, 700, 262, 18, CREAM);
  s.found.slice(-8).forEach((word, i) => text(ctx, word, 560, 310 + i * 20, 14, MUTED, "left"));
  drawButtons(ctx, BUTTONS, s.pointerX, s.pointerY);
  text(ctx, s.message, 700, 540, 14, CREAM);
  if (s.status === "ready") drawBanner(ctx, "Word Hunt", "Find words of three or more letters. Reach 40 points before time runs out.", 250);
  else if (s.status === "won") drawBanner(ctx, "Mark reached", s.message, 250, 420, GOLD_LIGHT);
  else if (s.status === "over") drawBanner(ctx, "Time up", s.message, 250, 420, "#fca5a5");
  else if (s.status === "paused") drawBanner(ctx, "Paused", "Resume to continue.", 250);
}

export const wordHunt: VideoDefinition<State> = {
  slug: "word-hunt",
  width: W,
  height: H,
  hint: "Drag across neighboring letters, including diagonals, to trace a word. You can also type a word and press Enter. Words need three letters and must appear on the grid. Reach 40 points before time runs out. Escape pauses.",
  startLabel: "Click to start Word Hunt",
  touchButtons: [
    { label: "Submit", key: "enter" },
    { label: "Clear", key: "backspace" },
  ],
  usesLetterP: true,
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score * 10,
      status: s.status,
      title: s.status === "won" ? "Mark reached" : s.status === "over" ? "Time up" : "Word Hunt",
      message: s.message,
      stats: [
        { label: "Score", value: `${s.score}/${TARGET}` },
        { label: "Words", value: String(s.found.length) },
        { label: "Time", value: `${Math.ceil(s.time)}s` },
      ],
    };
  },
};

void shuffle;
