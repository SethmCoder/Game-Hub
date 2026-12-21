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
  drawButtons,
  drawTitle,
  drawToast,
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

interface Category {
  name: string;
  words: string[];
}

const CATEGORIES: Category[] = [
  {
    name: "Animals",
    words: ["ELEPHANT", "PENGUIN", "GIRAFFE", "DOLPHIN", "HEDGEHOG", "KANGAROO", "OCTOPUS", "FLAMINGO", "LEOPARD", "TORTOISE", "SQUIRREL", "PANTHER"],
  },
  {
    name: "Food",
    words: ["PANCAKE", "CINNAMON", "AVOCADO", "SPAGHETTI", "BLUEBERRY", "CHOCOLATE", "PINEAPPLE", "MUSHROOM", "DUMPLING", "CROISSANT", "PUMPKIN", "ALMOND"],
  },
  {
    name: "Places",
    words: ["HARBOR", "MOUNTAIN", "LIBRARY", "VOLCANO", "LIGHTHOUSE", "WATERFALL", "VILLAGE", "ORCHARD", "CANYON", "MEADOW", "GLACIER", "ISLAND"],
  },
  {
    name: "Music",
    words: ["TRUMPET", "MELODY", "ORCHESTRA", "SAXOPHONE", "RHYTHM", "VIOLIN", "HARMONY", "CLARINET", "SYMPHONY", "DRUMMER", "BALLAD", "ENCORE"],
  },
  {
    name: "Space",
    words: ["GALAXY", "ASTEROID", "NEBULA", "JUPITER", "TELESCOPE", "ECLIPSE", "COMET", "SATURN", "ORBIT", "METEOR", "CONSTELLATION", "PLANET"],
  },
  {
    name: "Around the House",
    words: ["BLANKET", "CURTAIN", "CUSHION", "LANTERN", "BOOKSHELF", "KETTLE", "WARDROBE", "DOORMAT", "CHANDELIER", "ARMCHAIR", "MIRROR", "PILLOW"],
  },
];

const MAX_WRONG = 6;
const ROUNDS = 5;
const KEY_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

type LetterState = "unused" | "hit" | "miss";

interface State {
  status: VideoStatus;
  category: number;
  queue: string[];
  word: string;
  guessed: string[];
  wrong: number;
  round: number;
  roundWins: number;
  roundLosses: number;
  score: number;
  streak: number;
  phase: "guessing" | "roundEnd";
  roundTimer: number;
  roundWon: boolean;
  keyFlash: Record<string, number>;
  letterAnim: number[];
  partAnim: number[];
  shake: number;
  endTimer: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  history: { word: string; won: boolean; category: string }[];
}

function newQueue(category: number): string[] {
  if (category < 0) {
    const all: string[] = [];
    for (const c of CATEGORIES) all.push(...shuffle(c.words).slice(0, 3));
    return shuffle(all);
  }
  return shuffle(CATEGORIES[category].words);
}

function categoryName(s: State): string {
  if (s.category >= 0) return CATEGORIES[s.category].name;
  for (const c of CATEGORIES) if (c.words.includes(s.word)) return c.name;
  return "Mixed";
}

function startRound(s: State): void {
  if (!s.queue.length) s.queue = newQueue(s.category);
  s.word = s.queue.shift() ?? "PARLOR";
  s.guessed = [];
  s.wrong = 0;
  s.phase = "guessing";
  s.roundTimer = 0;
  s.roundWon = false;
  s.letterAnim = new Array<number>(s.word.length).fill(0);
  s.partAnim = new Array<number>(MAX_WRONG).fill(0);
  s.keyFlash = {};
}

function setCategory(s: State, category: number): void {
  s.category = category;
  s.queue = newQueue(category);
  s.round = 1;
  s.roundWins = 0;
  s.roundLosses = 0;
  s.streak = 0;
  s.history = [];
  s.score = 0;
  s.endTimer = 0;
  startRound(s);
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

function create(): State {
  const s: State = {
    status: "ready",
    category: -1,
    queue: [],
    word: "",
    guessed: [],
    wrong: 0,
    round: 1,
    roundWins: 0,
    roundLosses: 0,
    score: 0,
    streak: 0,
    phase: "guessing",
    roundTimer: 0,
    roundWon: false,
    keyFlash: {},
    letterAnim: [],
    partAnim: [],
    shake: 0,
    endTimer: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    history: [],
  };
  setCategory(s, -1);
  return s;
}

function wordSolved(s: State): boolean {
  return [...s.word].every((ch) => s.guessed.includes(ch));
}

function finishRound(s: State, won: boolean): void {
  s.phase = "roundEnd";
  s.roundTimer = 0;
  s.roundWon = won;
  s.history.push({ word: s.word, won, category: categoryName(s) });
  if (won) {
    s.roundWins++;
    s.streak++;
    const unique = new Set(s.word).size;
    const points = 100 + unique * 25 + (MAX_WRONG - s.wrong) * 60 + s.streak * 40 + s.word.length * 10;
    s.score += points;
    for (let i = 0; i < s.word.length; i++) s.letterAnim[i] = 1 + i * 0.08;
    burst(s.particles, WORD_CX, 250, GOLD_LIGHT, 36, 240);
    say(s, `Solved! +${points}`, 2.2);
  } else {
    s.roundLosses++;
    s.streak = 0;
    s.shake = 0.5;
    for (let i = 0; i < s.word.length; i++) if (!s.guessed.includes(s.word[i])) s.letterAnim[i] = 1;
    say(s, `The word was ${s.word}`, 2.6);
  }
}

function nextRound(s: State): void {
  if (s.round >= ROUNDS) {
    s.status = s.roundWins > s.roundLosses ? "won" : "over";
    s.endTimer = 0;
    if (s.status === "won") s.score += s.roundWins * 150;
    return;
  }
  s.round++;
  startRound(s);
}

function guess(s: State, letter: string): void {
  if (s.status !== "playing") return;
  const L = letter.toUpperCase();
  if (!/^[A-Z]$/.test(L)) return;
  if (s.phase === "roundEnd") {
    if (s.roundTimer > 0.6) nextRound(s);
    return;
  }
  if (s.guessed.includes(L)) {
    say(s, `${L} was already guessed`, 1);
    return;
  }
  s.guessed.push(L);
  s.keyFlash[L] = 1;
  if (s.word.includes(L)) {
    [...s.word].forEach((ch, i) => {
      if (ch === L) s.letterAnim[i] = 1;
    });
    for (let i = 0; i < s.word.length; i++) {
      if (s.word[i] === L) {
        const pos = letterPosition(s, i);
        burst(s.particles, pos.x, pos.y, GOLD_LIGHT, 8, 110);
      }
    }
    if (wordSolved(s)) finishRound(s, true);
  } else {
    s.partAnim[s.wrong] = 0.001;
    s.wrong++;
    s.shake = 0.3;
    if (s.wrong >= MAX_WRONG) finishRound(s, false);
  }
}

function letterState(s: State, letter: string): LetterState {
  if (!s.guessed.includes(letter)) return "unused";
  return s.word.includes(letter) ? "hit" : "miss";
}

const WORD_Y = 290;
const WORD_CX = 525;

function letterLayout(s: State): { width: number; gap: number; startX: number } {
  const len = Math.max(1, s.word.length);
  const gap = len > 10 ? 6 : 8;
  const width = Math.min(48, (360 - gap * (len - 1)) / len);
  const total = width * len + gap * (len - 1);
  return { width, gap, startX: WORD_CX - total / 2 };
}

function letterPosition(s: State, i: number): { x: number; y: number } {
  const L = letterLayout(s);
  return { x: L.startX + i * (L.width + L.gap) + L.width / 2, y: WORD_Y - 20 };
}

function keyRects(): { letter: string; rect: Rect }[] {
  const out: { letter: string; rect: Rect }[] = [];
  const kw = 50;
  const kh = 48;
  const gap = 7;
  KEY_ROWS.forEach((row, r) => {
    const total = row.length * kw + (row.length - 1) * gap;
    const startX = 365 - total / 2;
    for (let i = 0; i < row.length; i++) {
      out.push({ letter: row[i], rect: { x: startX + i * (kw + gap), y: 432 + r * (kh + gap), w: kw, h: kh } });
    }
  });
  return out;
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  const names = ["Mixed", ...CATEGORIES.map((c) => c.name)];
  names.forEach((name, i) => {
    const category = i - 1;
    const col = i % 2;
    const row = Math.floor(i / 2);
    list.push({
      id: `cat-${category}`,
      label: name,
      x: 742 + col * 118,
      y: 126 + row * 40,
      w: 112,
      h: 34,
      active: s.category === category,
    });
  });
  list.push({
    id: "next",
    label: s.phase === "roundEnd" ? (s.round >= ROUNDS ? "See results" : "Next word") : "Next word",
    sub: "Enter",
    x: 742,
    y: 520,
    w: 230,
    h: 46,
    tone: "gold",
    disabled: s.status !== "playing" || s.phase !== "roundEnd",
  });
  return list;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.shake = Math.max(0, s.shake - dt);
  for (let i = 0; i < s.letterAnim.length; i++) s.letterAnim[i] = Math.max(0, s.letterAnim[i] - dt * 2.2);
  for (let i = 0; i < s.partAnim.length; i++) if (s.partAnim[i] > 0) s.partAnim[i] = Math.min(1, s.partAnim[i] + dt * 3);
  for (const k of Object.keys(s.keyFlash)) s.keyFlash[k] = Math.max(0, s.keyFlash[k] - dt * 2);

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id?.startsWith("cat-")) setCategory(s, Number(id.slice(4)));
    }
    return;
  }
  if (s.status !== "playing") return;

  if (s.phase === "roundEnd") {
    s.roundTimer += dt;
    if (s.roundTimer > 3.2) {
      nextRound(s);
      return;
    }
  }

  if (input.pointer.pressed) {
    const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
    if (id?.startsWith("cat-")) {
      setCategory(s, Number(id.slice(4)));
      say(s, `Category: ${id === "cat--1" ? "Mixed" : CATEGORIES[Number(id.slice(4))].name}. New set of rounds.`, 1.8);
      return;
    }
    if (id === "next") {
      nextRound(s);
      return;
    }
    if (s.phase === "roundEnd" && s.roundTimer > 0.6 && input.pointer.x < 720) {
      nextRound(s);
      return;
    }
    const key = keyRects().find((k) => inside(input.pointer.x, input.pointer.y, k.rect));
    if (key) {
      guess(s, key.letter);
      return;
    }
  }

  if (input.pressed("enter") && s.phase === "roundEnd" && s.roundTimer > 0.4) {
    nextRound(s);
    return;
  }
  for (let code = 97; code <= 122; code++) {
    const ch = String.fromCharCode(code);
    if (input.pressed(ch)) guess(s, ch);
  }
  for (let i = 1; i <= CATEGORIES.length + 1; i++) {
    if (input.pressed(String(i))) {
      setCategory(s, i - 2);
      return;
    }
  }
}

function drawGallows(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  const ox = s.shake > 0 ? Math.sin(s.shake * 50) * 4 * s.shake : 0;
  ctx.save();
  ctx.translate(ox, 0);
  const baseX = 170;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // wooden frame
  const wood = ctx.createLinearGradient(baseX - 80, 0, baseX + 160, 0);
  wood.addColorStop(0, "#6b4a26");
  wood.addColorStop(0.5, "#a5793f");
  wood.addColorStop(1, "#5a3c1d");
  ctx.strokeStyle = wood;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(baseX - 70, 390);
  ctx.lineTo(baseX + 90, 390);
  ctx.moveTo(baseX - 20, 390);
  ctx.lineTo(baseX - 20, 80);
  ctx.lineTo(baseX + 120, 80);
  ctx.lineTo(baseX + 120, 112);
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(baseX - 20, 140);
  ctx.lineTo(baseX + 40, 80);
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,25,10,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(baseX - 22, 380);
  ctx.lineTo(baseX - 22, 90);
  ctx.stroke();

  // rope
  ctx.strokeStyle = "#d8c49a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(baseX + 120, 110);
  ctx.lineTo(baseX + 120, 140);
  ctx.stroke();

  const lost = s.phase === "roundEnd" && !s.roundWon;
  const sway = lost ? Math.sin(time * 2.2) * 0.06 : Math.sin(time * 1.3) * 0.015;
  const hx = baseX + 120;
  const hy = 140;
  ctx.translate(hx, hy);
  ctx.rotate(sway);
  ctx.translate(-hx, -hy);

  ctx.strokeStyle = lost ? "#f1d7d0" : "#f5f0e6";
  ctx.fillStyle = lost ? "rgba(241,215,208,0.12)" : "rgba(245,240,230,0.1)";
  ctx.lineWidth = 5;
  const part = (i: number) => (i < s.wrong ? clamp(s.partAnim[i] || 1, 0, 1) : 0);

  const head = part(0);
  if (head > 0) {
    ctx.save();
    ctx.globalAlpha = head;
    const r = 26 * (0.6 + 0.4 * head);
    ctx.beginPath();
    ctx.arc(hx, hy + 28, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // face
    ctx.fillStyle = ctx.strokeStyle;
    if (lost) {
      ctx.lineWidth = 2.5;
      for (const ex of [-9, 9]) {
        ctx.beginPath();
        ctx.moveTo(hx + ex - 4, hy + 20);
        ctx.lineTo(hx + ex + 4, hy + 28);
        ctx.moveTo(hx + ex + 4, hy + 20);
        ctx.lineTo(hx + ex - 4, hy + 28);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(hx, hy + 46, 7, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(hx - 9, hy + 24, 2.6, 0, Math.PI * 2);
      ctx.arc(hx + 9, hy + 24, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (s.phase === "roundEnd" && s.roundWon) ctx.arc(hx, hy + 30, 9, 0.15 * Math.PI, 0.85 * Math.PI);
      else {
        ctx.moveTo(hx - 7, hy + 38);
        ctx.lineTo(hx + 7, hy + 38);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const limb = (i: number, x1: number, y1: number, x2: number, y2: number) => {
    const a = part(i);
    if (a <= 0) return;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  ctx.lineWidth = 5;
  limb(1, hx, hy + 54, hx, hy + 150);
  limb(2, hx, hy + 78, hx - 38, hy + 118);
  limb(3, hx, hy + 78, hx + 38, hy + 118);
  limb(4, hx, hy + 150, hx - 32, hy + 205);
  limb(5, hx, hy + 150, hx + 32, hy + 205);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#e0a15a");
  drawTitle(ctx, "Hangman", `Category: ${categoryName(s)} • Round ${Math.min(s.round, ROUNDS)} of ${ROUNDS}`);

  drawGallows(ctx, s, time);

  // Wrong guess pips
  for (let i = 0; i < MAX_WRONG; i++) {
    ctx.fillStyle = i < s.wrong ? "#f87171" : "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(455 + i * 26, 150, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, `${MAX_WRONG - s.wrong} wrong guesses left`, 525, 180, 13, MUTED, "center", 600);

  // Word
  const L = letterLayout(s);
  const revealAll = s.phase === "roundEnd" && !s.roundWon;
  for (let i = 0; i < s.word.length; i++) {
    const x = L.startX + i * (L.width + L.gap);
    const ch = s.word[i];
    const shown = s.guessed.includes(ch) || revealAll || s.status === "won" || s.status === "over";
    const missed = revealAll && !s.guessed.includes(ch);
    ctx.fillStyle = shown ? (missed ? "rgba(248,113,113,0.16)" : "rgba(217,171,78,0.14)") : "rgba(255,255,255,0.04)";
    roundRect(ctx, x, WORD_Y - 62, L.width, 62, 8);
    ctx.fill();
    ctx.strokeStyle = shown ? (missed ? "#f87171" : GOLD) : "rgba(217,171,78,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 3, WORD_Y);
    ctx.lineTo(x + L.width - 3, WORD_Y);
    ctx.stroke();
    if (shown) {
      const a = s.letterAnim[i] ?? 0;
      const bounce = Math.sin(clamp(a, 0, 1) * Math.PI) * 10;
      ctx.save();
      ctx.translate(x + L.width / 2, WORD_Y - 32 - bounce);
      const sc = 1 + Math.sin(clamp(a, 0, 1) * Math.PI) * 0.2;
      ctx.scale(sc, sc);
      text(ctx, ch, 0, 0, Math.min(40, L.width * 0.78), missed ? "#fca5a5" : CREAM, "center", 700, SERIF);
      ctx.restore();
    }
  }

  // Keyboard
  for (const { letter, rect } of keyRects()) {
    const st = letterState(s, letter);
    const hover = inside(s.px, s.py, rect) && st === "unused" && s.status === "playing" && s.phase === "guessing";
    const flash = s.keyFlash[letter] ?? 0;
    ctx.save();
    if (flash > 0) {
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.scale(1 + flash * 0.08, 1 + flash * 0.08);
      ctx.translate(-(rect.x + rect.w / 2), -(rect.y + rect.h / 2));
    }
    let fill: string | CanvasGradient;
    let color = CREAM;
    if (st === "hit") {
      const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
      g.addColorStop(0, "#e8c273");
      g.addColorStop(1, "#b98a35");
      fill = g;
      color = "#17120a";
    } else if (st === "miss") {
      fill = "rgba(255,255,255,0.03)";
      color = "rgba(255,255,255,0.22)";
    } else {
      const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
      g.addColorStop(0, hover ? "#403a48" : "#2e2a36");
      g.addColorStop(1, hover ? "#2c2834" : "#1f1c26");
      fill = g;
    }
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    roundRect(ctx, rect.x, rect.y + 3, rect.w, rect.h, 9);
    ctx.fill();
    ctx.fillStyle = fill;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 9);
    ctx.fill();
    ctx.strokeStyle = st === "hit" ? "#f0c975" : hover ? "rgba(240,201,117,0.8)" : st === "miss" ? "rgba(255,255,255,0.06)" : "rgba(217,171,78,0.3)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, letter, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1, 20, color, "center", 800);
    if (st === "miss") {
      ctx.strokeStyle = "rgba(248,113,113,0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rect.x + 14, rect.y + rect.h - 12);
      ctx.lineTo(rect.x + rect.w - 14, rect.y + 12);
      ctx.stroke();
    }
    ctx.restore();
  }

  paintParticles(ctx, s.particles);

  // Side panel
  panel(ctx, { x: 726, y: 90, w: 260, h: 500 }, 16);
  text(ctx, "CATEGORY", 742, 110, 11, GOLD_LIGHT, "left", 800);
  drawButtons(ctx, buttons(s), s.px, s.py);

  text(ctx, "ROUNDS", 742, 304, 11, GOLD_LIGHT, "left", 800);
  for (let i = 0; i < ROUNDS; i++) {
    const x = 742 + i * 46;
    const h = s.history[i];
    ctx.fillStyle = h ? (h.won ? "rgba(74,222,128,0.22)" : "rgba(248,113,113,0.2)") : i === s.round - 1 ? "rgba(217,171,78,0.22)" : "rgba(255,255,255,0.05)";
    roundRect(ctx, x, 318, 40, 40, 8);
    ctx.fill();
    ctx.strokeStyle = h ? (h.won ? "#86efac" : "#fca5a5") : i === s.round - 1 ? GOLD_LIGHT : "rgba(255,255,255,0.1)";
    ctx.stroke();
    text(ctx, h ? (h.won ? "✓" : "✕") : String(i + 1), x + 20, 338, 16, h ? (h.won ? "#86efac" : "#fca5a5") : CREAM, "center", 800);
  }
  text(ctx, `Solved ${s.roundWins} • Missed ${s.roundLosses}`, 742, 380, 14, CREAM, "left", 600);
  text(ctx, `Streak ${s.streak}`, 742, 404, 14, MUTED, "left", 600);

  const last = s.history.slice(-2);
  last.forEach((h, i) => {
    text(ctx, `${h.won ? "Solved" : "Missed"}: ${h.word}`, 742, 440 + i * 24, 13, h.won ? "#bbf7d0" : "#fecaca", "left", 600);
  });
  text(ctx, "Changing category starts a new set.", 742, 496, 11, "rgba(245,240,230,0.45)", "left", 500);

  if (s.phase === "roundEnd" && s.status === "playing") {
    const msg = s.roundWon ? "Word solved" : `Answer: ${s.word}`;
    ctx.fillStyle = "rgba(12,13,19,0.88)";
    roundRect(ctx, 375, 322, 300, 44, 12);
    ctx.fill();
    ctx.strokeStyle = s.roundWon ? "rgba(134,239,172,0.6)" : "rgba(252,165,165,0.6)";
    ctx.stroke();
    text(ctx, `${msg} • next in ${Math.max(0, Math.ceil(3.2 - s.roundTimer))}s`, 525, 344, 15, s.roundWon ? "#bbf7d0" : "#fecaca", "center", 700);
  }

  if (s.status === "won") {
    text(ctx, `You won the set • solved ${s.roundWins} of ${ROUNDS} words`, 525, 395, 20, GOLD_LIGHT, "center", 600, SERIF);
  } else if (s.status === "over") {
    text(ctx, `The set is over • solved ${s.roundWins} of ${ROUNDS} words`, 525, 395, 20, "#fca5a5", "center", 600, SERIF);
  }
  drawToast(ctx, s.notice, s.noticeTimer, 180, 430);
}

export const hangman: VideoDefinition<State> = {
  slug: "hangman",
  usesLetterP: true,
  width: W,
  height: H,
  hint: "Guess the hidden word one letter at a time with the on-screen keyboard or your keyboard. Six wrong guesses finish the drawing. Solve more words than you miss across five rounds.",
  startLabel: "Click or press Space to start",
  touchButtons: [{ label: "Next word", key: "enter" }],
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
      title: s.status === "over" ? "The set is over" : s.status === "won" ? "You won the set" : "Hangman",
      stats: [
        { label: "Round", value: `${Math.min(s.round, ROUNDS)}/${ROUNDS}` },
        { label: "Wrong", value: `${s.wrong}/${MAX_WRONG}` },
        { label: "Solved", value: String(s.roundWins) },
        { label: "Category", value: s.category < 0 ? "Mixed" : CATEGORIES[s.category].name },
      ],
      message:
        s.status === "won" || s.status === "over"
          ? `Solved ${s.roundWins} of ${ROUNDS}`
          : s.phase === "roundEnd"
            ? s.roundWon
              ? "Word solved"
              : `Answer: ${s.word}`
            : `${MAX_WRONG - s.wrong} wrong guesses left`,
      summary: `Hangman • ${s.category < 0 ? "Mixed" : CATEGORIES[s.category].name} • solved ${s.roundWins} of ${ROUNDS} • ${s.score.toLocaleString()} pts`,
    };
  },
};
