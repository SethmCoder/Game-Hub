import {
  roundRect,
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
  type ButtonSpec,
} from "./shared";

const W = 760;
const H = 880;
const SLOTS = 4;
const COLORS = 6;
const MAX_GUESSES = 10;

const PEG_COLORS = ["#d9534f", "#e3b341", "#4fae62", "#3f86d6", "#9b6bd3", "#e58a3a"];
const PEG_NAMES = ["Red", "Yellow", "Green", "Blue", "Purple", "Orange"];

interface Guess {
  code: number[];
  black: number;
  white: number;
}

interface State {
  status: VideoStatus;
  secret: number[];
  guesses: Guess[];
  current: number[];
  selectedSlot: number;
  selectedColor: number;
  hover: string;
  message: string;
  result: string;
  solved: boolean;
  reveal: number;
  codesPlayed: number;
  pointerX: number;
  pointerY: number;
  flash: number;
}

const ROW_X = 170;
const ROW_TOP = 122;
const ROW_H = 52;
const PEG_GAP = 58;

const PALETTE_Y = 730;
function paletteRect(i: number) {
  return { x: 128 + i * 86, y: PALETTE_Y, w: 64, h: 64 };
}

const BUTTONS: ButtonSpec[] = [
  { id: "submit", label: "Submit guess", x: 150, y: 812, w: 170, h: 44 },
  { id: "clear", label: "Clear", x: 336, y: 812, w: 110, h: 44 },
  { id: "new", label: "New code", x: 462, y: 812, w: 150, h: 44 },
];

function randomSecret(): number[] {
  return Array.from({ length: SLOTS }, () => Math.floor(Math.random() * COLORS));
}

function create(): State {
  return {
    status: "ready",
    secret: randomSecret(),
    guesses: [],
    current: [-1, -1, -1, -1],
    selectedSlot: 0,
    selectedColor: 0,
    hover: "",
    message: "Pick colors and fill four pegs, then submit your guess.",
    result: "",
    solved: false,
    reveal: 0,
    codesPlayed: 1,
    pointerX: -1,
    pointerY: -1,
    flash: 0,
  };
}

export function scoreGuess(secret: number[], guess: number[]): { black: number; white: number } {
  let black = 0;
  const secretCounts = Array(COLORS).fill(0);
  const guessCounts = Array(COLORS).fill(0);
  for (let i = 0; i < SLOTS; i++) {
    if (secret[i] === guess[i]) black++;
    else {
      secretCounts[secret[i]]++;
      guessCounts[guess[i]]++;
    }
  }
  let white = 0;
  for (let c = 0; c < COLORS; c++) white += Math.min(secretCounts[c], guessCounts[c]);
  return { black, white };
}

function newCode(s: State): void {
  const played = s.codesPlayed + 1;
  Object.assign(s, create());
  s.status = "playing";
  s.codesPlayed = played;
  s.message = "The computer chose a new secret code. Make your first guess.";
}

function submit(s: State): void {
  if (s.current.some((c) => c < 0)) {
    s.message = "Fill all four pegs before submitting.";
    s.flash = 0.4;
    return;
  }
  const code = s.current.slice();
  const { black, white } = scoreGuess(s.secret, code);
  s.guesses.push({ code, black, white });
  s.current = [-1, -1, -1, -1];
  s.selectedSlot = 0;
  if (black === SLOTS) {
    s.solved = true;
    s.status = "won";
    s.result = "You won";
    s.reveal = 1;
    s.message = `You cracked the code in ${s.guesses.length} ${s.guesses.length === 1 ? "guess" : "guesses"}.`;
    return;
  }
  if (s.guesses.length >= MAX_GUESSES) {
    s.status = "over";
    s.result = "Computer wins";
    s.reveal = 1;
    s.message = `Out of guesses. The computer kept its code secret: ${s.secret.map((c) => PEG_NAMES[c]).join(", ")}.`;
    return;
  }
  s.message = `${black} black (right color and place), ${white} white (right color, wrong place). ${MAX_GUESSES - s.guesses.length} guesses left.`;
}

function placeColor(s: State, color: number): void {
  let slot = s.selectedSlot;
  if (slot < 0 || slot >= SLOTS) slot = s.current.findIndex((c) => c < 0);
  if (slot < 0) slot = 0;
  s.current[slot] = color;
  s.selectedColor = color;
  const nextEmpty = s.current.findIndex((c, i) => c < 0 && i > slot);
  if (nextEmpty >= 0) s.selectedSlot = nextEmpty;
  else {
    const anyEmpty = s.current.findIndex((c) => c < 0);
    s.selectedSlot = anyEmpty >= 0 ? anyEmpty : Math.min(SLOTS - 1, slot + 1);
  }
}

function slotRect(row: number, slot: number) {
  return { x: ROW_X + slot * PEG_GAP - 22, y: ROW_TOP + row * ROW_H + ROW_H / 2 - 22, w: 44, h: 44 };
}

function begin(s: State): void {
  if (s.status === "ready") s.status = "playing";
}

function update(s: State, input: FrameInput, dt: number): void {
  s.flash = Math.max(0, s.flash - dt);
  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;
  if (s.status !== "playing") {
    if (s.status === "won" || s.status === "over") {
      if (p.released && inside(BUTTONS[2], p.x, p.y)) newCode(s);
      if (input.pressed("n")) newCode(s);
    }
    return;
  }

  for (let c = 0; c < COLORS; c++) {
    if (input.pressed(String(c + 1))) placeColor(s, c);
  }
  if (input.pressed("enter") || input.pressed("space")) submit(s);
  if (input.pressed("backspace")) {
    const last = [...s.current].map((v, i) => (v >= 0 ? i : -1)).filter((i) => i >= 0).pop();
    if (last !== undefined) {
      s.current[last] = -1;
      s.selectedSlot = last;
    }
  }
  if (input.pressed("n")) {
    newCode(s);
    return;
  }

  if (!p.released) return;

  for (const b of BUTTONS) {
    if (!inside(b, p.x, p.y)) continue;
    if (b.id === "submit") submit(s);
    if (b.id === "clear") {
      s.current = [-1, -1, -1, -1];
      s.selectedSlot = 0;
      s.message = "Guess cleared. Choose four colors.";
    }
    if (b.id === "new") newCode(s);
    return;
  }

  for (let c = 0; c < COLORS; c++) {
    const r = paletteRect(c);
    if (inside({ x: r.x, y: r.y, w: r.w, h: r.h }, p.x, p.y)) {
      placeColor(s, c);
      return;
    }
  }

  const row = s.guesses.length;
  for (let slot = 0; slot < SLOTS; slot++) {
    if (inside(slotRect(row, slot), p.x, p.y)) {
      if (s.current[slot] >= 0 && s.selectedSlot === slot) {
        s.current[slot] = -1;
      }
      s.selectedSlot = slot;
      return;
    }
  }
}

function drawPeg(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: number): void {
  if (color < 0) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(30, 18, 10, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - r * 0.2, y - r * 0.25, r * 0.45, Math.PI * 1.1, Math.PI * 1.7);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.stroke();
    return;
  }
  drawStone(ctx, x, y, r, true, PEG_COLORS[color]);
}

function drawFeedback(ctx: CanvasRenderingContext2D, x: number, y: number, black: number, white: number): void {
  const positions = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];
  for (let i = 0; i < 4; i++) {
    const px = x + positions[i][0] * 20;
    const py = y + positions[i][1] * 20;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    if (i < black) {
      ctx.fillStyle = "#151311";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
    } else if (i < black + white) {
      ctx.fillStyle = "#f4efe4";
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
    }
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, W, H);
  const finished = s.status === "won" || s.status === "over";
  drawHeader(
    ctx,
    W,
    "Mastermind",
    "Break the computer's secret code of four pegs",
    finished ? "over" : "player",
    finished ? s.result : s.status === "ready" ? "Ready" : `Guess ${Math.min(MAX_GUESSES, s.guesses.length + 1)} of ${MAX_GUESSES}`
  );

  drawWoodPanel(ctx, 110, 96, 540, 590, 22, "walnut");

  // Secret row
  roundRect(ctx, 150, 108, 460, 0, 0);
  const secretY = 666;
  roundRect(ctx, 150, secretY - 24, 460, 48, 12);
  ctx.fillStyle = "rgba(10, 8, 6, 0.45)";
  ctx.fill();
  text(ctx, "Secret", 190, secretY, 14, THEME.muted, "center", 700);
  for (let i = 0; i < SLOTS; i++) {
    const x = 280 + i * 58;
    if (s.reveal > 0) drawPeg(ctx, x, secretY, 17, s.secret[i]);
    else {
      drawStone(ctx, x, secretY, 17, false, "#5a4634");
      text(ctx, "?", x, secretY + 1, 16, "rgba(240, 201, 117, 0.8)", "center", 800);
    }
  }

  for (let row = 0; row < MAX_GUESSES; row++) {
    const y = ROW_TOP + row * ROW_H + ROW_H / 2;
    const isCurrent = row === s.guesses.length && !finished;
    roundRect(ctx, 140, y - ROW_H / 2 + 3, 480, ROW_H - 6, 10);
    ctx.fillStyle = isCurrent ? "rgba(240, 201, 117, 0.13)" : row % 2 === 0 ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.08)";
    ctx.fill();
    if (isCurrent) {
      ctx.strokeStyle = s.flash > 0 ? "rgba(217, 107, 95, 0.9)" : "rgba(240, 201, 117, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    text(ctx, String(row + 1), 160, y, 14, isCurrent ? THEME.goldSoft : THEME.dim, "center", 700);

    const guess = s.guesses[row];
    for (let slot = 0; slot < SLOTS; slot++) {
      const x = ROW_X + slot * PEG_GAP + 20;
      if (guess) drawPeg(ctx, x, y, 17, guess.code[slot]);
      else if (isCurrent) {
        drawPeg(ctx, x, y, 17, s.current[slot]);
        if (s.selectedSlot === slot) {
          ctx.beginPath();
          ctx.arc(x, y, 22 + Math.sin(time * 5) * 1, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255, 226, 150, 0.95)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      } else {
        drawPeg(ctx, x, y, 17, -1);
      }
    }

    ctx.strokeStyle = "rgba(240, 201, 117, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(455, y - 18);
    ctx.lineTo(455, y + 18);
    ctx.stroke();
    if (guess) drawFeedback(ctx, 500, y - 10, guess.black, guess.white);
    else drawFeedback(ctx, 500, y - 10, 0, 0);
    if (guess && row === s.guesses.length - 1) {
      roundRect(ctx, 140, y - ROW_H / 2 + 3, 480, ROW_H - 6, 10);
      ctx.strokeStyle = "rgba(255, 220, 140, 0.7)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // Palette
  for (let c = 0; c < COLORS; c++) {
    const r = paletteRect(c);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2 - 4;
    const hover = inside(r, s.pointerX, s.pointerY);
    if (s.selectedColor === c || hover) {
      ctx.beginPath();
      ctx.arc(cx, cy, 29, 0, Math.PI * 2);
      ctx.strokeStyle = s.selectedColor === c ? "rgba(255, 226, 150, 0.9)" : "rgba(255,255,255,0.3)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    drawPeg(ctx, cx, cy, 22, c);
    text(ctx, String(c + 1), cx, r.y + r.h + 4, 12, THEME.dim, "center", 700);
  }

  for (const b of BUTTONS) {
    const disabled = finished && b.id !== "new";
    drawButton(
      ctx,
      {
        ...b,
        label: finished && b.id === "new" ? "New code" : b.label,
        disabled,
        active: b.id === "submit" && !finished && s.current.every((c) => c >= 0),
      },
      inside(b, s.pointerX, s.pointerY)
    );
  }

  // Feedback legend
  ctx.beginPath();
  ctx.arc(640, 150, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#151311";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.stroke();
  text(ctx, "Exact", 652, 150, 11, THEME.dim, "left", 600);
  ctx.beginPath();
  ctx.arc(640, 174, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#f4efe4";
  ctx.fill();
  text(ctx, "Color", 652, 174, 11, THEME.dim, "left", 600);

  if (finished) {
    drawEndBanner(
      ctx,
      W,
      604,
      s.solved ? "You broke the code and won" : "Computer wins — the code stayed hidden",
      s.solved
    );
  }
}

export const mastermind: VideoDefinition<State> = {
  slug: "mastermind",
  width: W,
  height: H,
  hint: "Choose colors for four pegs and submit. Black pins mean right color and position; white pins mean right color in the wrong position. You have 10 guesses.",
  startLabel: "Click to start",
  touchButtons: [
    { label: "Submit", key: "enter" },
    { label: "New code", key: "n" },
  ],
  create,
  begin,
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    const last = s.guesses[s.guesses.length - 1];
    return {
      score: s.solved ? Math.max(100, (MAX_GUESSES - s.guesses.length + 1) * 100) : (last?.black ?? 0) * 20 + (last?.white ?? 0) * 5,
      status: s.status,
      title: s.status === "won" ? "You won!" : s.status === "over" ? "Computer wins" : "Mastermind",
      message: s.message,
      stats: [
        { label: "Guesses", value: `${s.guesses.length}/${MAX_GUESSES}` },
        { label: "Black", value: String(last?.black ?? 0) },
        { label: "White", value: String(last?.white ?? 0) },
      ],
      summary: finished
        ? s.solved
          ? `You won Mastermind by solving the computer's code in ${s.guesses.length} ${s.guesses.length === 1 ? "guess" : "guesses"}.`
          : `Computer won Mastermind. Its code was ${s.secret.map((c) => PEG_NAMES[c]).join(", ")}.`
        : `Mastermind in progress: ${s.guesses.length} of ${MAX_GUESSES} guesses used.`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
