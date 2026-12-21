import {
  burst,
  updateParticles,
  type FrameInput,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  START_BANKROLL,
  drawBanner,
  drawButton,
  drawEndCard,
  drawFelt,
  drawPanel,
  drawSparkles,
  drawTitle,
  easeOutCubic,
  endedStatus,
  fitText,
  formatChips,
  inside,
  sessionOutcome,
  text,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_SPINS = 30;
const REELS = 5;
const ROWS = 3;

type SymbolId = "cherry" | "lemon" | "orange" | "bell" | "bar" | "seven" | "diamond" | "wild";

interface SymbolDef {
  id: SymbolId;
  name: string;
  weight: number;
  /** Multipliers of the line bet for 3, 4 and 5 matching symbols. */
  pays: [number, number, number];
  color: string;
}

const SYMBOLS: SymbolDef[] = [
  { id: "cherry", name: "Cherry", weight: 24, pays: [4, 12, 40], color: "#ef4444" },
  { id: "lemon", name: "Lemon", weight: 20, pays: [5, 15, 50], color: "#facc15" },
  { id: "orange", name: "Orange", weight: 17, pays: [6, 20, 70], color: "#fb923c" },
  { id: "bell", name: "Bell", weight: 12, pays: [10, 35, 120], color: "#fbbf24" },
  { id: "bar", name: "BAR", weight: 9, pays: [15, 60, 200], color: "#e5e7eb" },
  { id: "seven", name: "Seven", weight: 6, pays: [25, 120, 500], color: "#f43f5e" },
  { id: "diamond", name: "Diamond", weight: 4, pays: [40, 200, 1000], color: "#38bdf8" },
  { id: "wild", name: "Wild", weight: 3, pays: [50, 250, 2000], color: "#c084fc" },
];

const SYMBOL_BY_ID = new Map(SYMBOLS.map((s) => [s.id, s]));

/** Rows used by each payline, one row index per reel. */
export const PAYLINES: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
];

const LINE_COLORS = ["#facc15", "#38bdf8", "#f472b6", "#4ade80", "#fb923c"];
const BETS = [5, 10, 25, 50, 100];

function buildStrip(reel: number): SymbolId[] {
  const strip: SymbolId[] = [];
  for (const sym of SYMBOLS) {
    const count = Math.max(1, Math.round(sym.weight / 2) + ((reel + sym.weight) % 2));
    for (let i = 0; i < count; i++) strip.push(sym.id);
  }
  // Spread identical symbols apart deterministically.
  const mixed: SymbolId[] = [];
  const buckets = SYMBOLS.map((sym) => strip.filter((id) => id === sym.id));
  let remaining = strip.length;
  let cursor = reel;
  while (remaining > 0) {
    const bucket = buckets[cursor % buckets.length];
    cursor++;
    const item = bucket.pop();
    if (item) {
      mixed.push(item);
      remaining--;
    }
  }
  return mixed;
}

const STRIPS = Array.from({ length: REELS }, (_, i) => buildStrip(i));

export interface LineWin {
  line: number;
  symbol: SymbolId;
  count: number;
  payout: number;
}

export function evaluateLines(grid: SymbolId[][], totalBet: number): LineWin[] {
  const lineBet = totalBet / PAYLINES.length;
  const wins: LineWin[] = [];
  PAYLINES.forEach((line, lineIndex) => {
    const symbols = line.map((row, reel) => grid[reel][row]);
    let target: SymbolId | null = null;
    for (const sym of symbols) {
      if (sym !== "wild") {
        target = sym;
        break;
      }
    }
    if (target === null) target = "wild";
    let count = 0;
    for (const sym of symbols) {
      if (sym === target || sym === "wild") count++;
      else break;
    }
    // A run of wilds can pay better as wilds than as the substituted symbol.
    let wildCount = 0;
    for (const sym of symbols) {
      if (sym === "wild") wildCount++;
      else break;
    }
    let best: LineWin | null = null;
    if (count >= 3) {
      const def = SYMBOL_BY_ID.get(target)!;
      best = { line: lineIndex, symbol: target, count, payout: def.pays[count - 3] * lineBet };
    }
    if (wildCount >= 3) {
      const def = SYMBOL_BY_ID.get("wild")!;
      const payout = def.pays[wildCount - 3] * lineBet;
      if (!best || payout > best.payout) best = { line: lineIndex, symbol: "wild", count: wildCount, payout };
    }
    // Two cherries from the left pay 1× the line bet.
    if (!best && symbols[0] === "cherry" && (symbols[1] === "cherry" || symbols[1] === "wild")) {
      best = { line: lineIndex, symbol: "cherry", count: 2, payout: lineBet };
    }
    if (best && best.payout > 0) wins.push({ ...best, payout: Math.round(best.payout) });
  });
  return wins;
}

interface ReelState {
  position: number;
  start: number;
  target: number;
  stopAt: number;
  stopped: boolean;
}

interface State {
  status: VideoStatus;
  bankroll: number;
  betIndex: number;
  grid: SymbolId[][];
  reels: ReelState[];
  phase: "idle" | "spinning" | "result";
  spinT: number;
  wins: LineWin[];
  lastWin: number;
  lastBet: number;
  spins: number;
  message: string;
  tone: "neutral" | "win" | "lose";
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  winFlash: number;
  totalWon: number;
  showLines: boolean;
}

const REEL_X = 250;
const REEL_Y = 120;
const REEL_W = 112;
const REEL_GAP = 10;
const CELL_H = 112;
const REEL_H = CELL_H * ROWS;

const BUTTONS: UiButton[] = [
  { id: "down", label: "Bet −", x: 250, y: 584, w: 82, h: 54, tone: "dark" },
  { id: "up", label: "Bet +", x: 470, y: 584, w: 82, h: 54, tone: "dark" },
  { id: "max", label: "Max bet", x: 562, y: 584, w: 96, h: 54, tone: "dark" },
  { id: "lines", label: "Paylines", x: 668, y: 584, w: 100, h: 54, tone: "dark" },
  { id: "spin", label: "SPIN", sub: "Space", x: 780, y: 574, w: 170, h: 68, tone: "green" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 26, w: 120, h: 44, tone: "red" },
];

function currentBet(s: State): number {
  return BETS[s.betIndex];
}

function symbolAt(reel: number, index: number): SymbolId {
  const strip = STRIPS[reel];
  const len = strip.length;
  return strip[((index % len) + len) % len];
}

function gridFromReels(reels: ReelState[]): SymbolId[][] {
  return reels.map((reel, i) => {
    const base = Math.round(reel.position);
    return [0, 1, 2].map((row) => symbolAt(i, base + row));
  });
}

function create(): State {
  const reels: ReelState[] = STRIPS.map((strip, i) => {
    const position = (i * 7 + 3) % strip.length;
    return { position, start: position, target: position, stopAt: 0, stopped: true };
  });
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    betIndex: 1,
    grid: gridFromReels(reels),
    reels,
    phase: "idle",
    spinT: 0,
    wins: [],
    lastWin: 0,
    lastBet: 0,
    spins: 0,
    message: "Choose your bet and press Spin. Five paylines are always active.",
    tone: "neutral",
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    winFlash: 0,
    totalWon: 0,
    showLines: true,
  };
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  s.status = sessionOutcome(s.bankroll);
  s.endDetail = detail;
  s.message =
    s.status === "won"
      ? `You finished ahead with ${formatChips(s.bankroll)} chips.`
      : s.bankroll <= 0
        ? "You ran out of chips. Session over."
        : `Session finished with ${formatChips(s.bankroll)} chips.`;
}

function startSpin(s: State): void {
  if (s.phase === "spinning") return;
  const bet = currentBet(s);
  if (s.bankroll < bet) {
    const affordable = [...BETS].reverse().find((b) => b <= s.bankroll);
    if (affordable === undefined) {
      finish(s, "Not enough chips left for the minimum bet.");
      return;
    }
    s.betIndex = BETS.indexOf(affordable);
    s.message = `Bet lowered to ${affordable} to fit your bankroll. Press Spin again.`;
    s.tone = "lose";
    return;
  }
  s.bankroll -= bet;
  s.lastBet = bet;
  s.wins = [];
  s.lastWin = 0;
  s.phase = "spinning";
  s.spinT = 0;
  s.reels.forEach((reel, i) => {
    const len = STRIPS[i].length;
    const landing = Math.floor(Math.random() * len);
    reel.start = reel.position;
    const current = ((Math.round(reel.position) % len) + len) % len;
    let distance = (landing - current + len) % len;
    distance += len * (3 + i);
    reel.target = Math.round(reel.position) + distance;
    reel.stopAt = 1.15 + i * 0.42;
    reel.stopped = false;
  });
  s.message = "Reels spinning…";
  s.tone = "neutral";
}

function settle(s: State): void {
  s.grid = gridFromReels(s.reels);
  s.wins = evaluateLines(s.grid, s.lastBet);
  const win = s.wins.reduce((sum, w) => sum + w.payout, 0);
  s.lastWin = win;
  s.bankroll += win;
  s.totalWon += win;
  s.spins += 1;
  s.phase = "result";
  s.winFlash = win > 0 ? 2.5 : 0;
  if (win > 0) {
    const lines = s.wins.map((w) => `line ${w.line + 1}`).join(", ");
    s.message = `Win ${formatChips(win)} chips on ${lines}!`;
    s.tone = "win";
    burst(s.particles, 560, 280, "#ffe08a", win >= s.lastBet * 5 ? 50 : 24, 260);
  } else {
    s.message = "No winning line this spin. Try again!";
    s.tone = "lose";
  }
  if (s.bankroll < BETS[0]) finish(s, "Not enough chips left for the minimum bet of 5.");
  else if (s.spins >= MAX_SPINS) finish(s, `All ${MAX_SPINS} spins are complete.`);
}

function changeBet(s: State, delta: number): void {
  if (s.phase === "spinning") return;
  s.betIndex = Math.max(0, Math.min(BETS.length - 1, s.betIndex + delta));
  s.message = `Total bet: ${currentBet(s)} chips • ${currentBet(s) / PAYLINES.length} per line.`;
  s.tone = "neutral";
}

function click(s: State, x: number, y: number): void {
  if (s.status !== "playing") return;
  for (const b of BUTTONS) {
    if (!inside(b, x, y)) continue;
    if (b.id === "cash") {
      if (s.phase === "spinning") {
        s.message = "Wait for the reels to stop before cashing out.";
        return;
      }
      finish(s, "You cashed out.");
      return;
    }
    if (b.id === "lines") {
      s.showLines = !s.showLines;
      return;
    }
    if (s.phase === "spinning") return;
    if (b.id === "spin") startSpin(s);
    else if (b.id === "down") changeBet(s, -1);
    else if (b.id === "up") changeBet(s, 1);
    else if (b.id === "max") {
      let index = 0;
      BETS.forEach((bet, i) => {
        if (bet <= s.bankroll) index = i;
      });
      s.betIndex = index;
      s.message = `Total bet: ${currentBet(s)} chips.`;
    }
    return;
  }
  // Clicking the reels also spins.
  if (
    s.phase !== "spinning" &&
    x >= REEL_X &&
    x <= REEL_X + REELS * REEL_W + (REELS - 1) * REEL_GAP &&
    y >= REEL_Y &&
    y <= REEL_Y + REEL_H
  ) {
    startSpin(s);
  }
}

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  updateParticles(s.particles, dt);
  s.winFlash = Math.max(0, s.winFlash - dt);
  if (s.status !== "playing") return;
  if (s.phase !== "spinning" && s.bankroll < BETS[0]) {
    finish(s, "Not enough chips left for the minimum bet of 5.");
    return;
  }
  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);
  if (s.phase !== "spinning") {
    if (input.pressed("space") || input.pressed("enter")) startSpin(s);
    if (input.pressed("x")) finish(s, "You cashed out.");
    if (input.pressed("up") || input.pressed("=") || input.pressed("+")) changeBet(s, 1);
    if (input.pressed("down") || input.pressed("-")) changeBet(s, -1);
    if (input.pressed("l")) s.showLines = !s.showLines;
  }

  if (s.phase === "spinning") {
    s.spinT += dt;
    let allStopped = true;
    for (const reel of s.reels) {
      if (reel.stopped) continue;
      const t = s.spinT / reel.stopAt;
      if (t >= 1) {
        reel.position = reel.target;
        reel.stopped = true;
      } else {
        allStopped = false;
        // Fast constant spin that eases into the stop near the end.
        const eased = t < 0.7 ? (t / 0.7) * 0.82 : 0.82 + easeOutCubic((t - 0.7) / 0.3) * 0.18;
        reel.position = reel.start + (reel.target - reel.start) * eased;
      }
    }
    s.grid = s.reels.map((reel, i) => {
      const base = Math.floor(reel.position);
      return [0, 1, 2].map((row) => symbolAt(i, base + row));
    });
    if (allStopped && s.reels.every((r) => r.stopped)) settle(s);
  }
}

function drawSymbol(ctx: CanvasRenderingContext2D, id: SymbolId, cx: number, cy: number, size: number): void {
  const def = SYMBOL_BY_ID.get(id)!;
  ctx.save();
  ctx.translate(cx, cy);
  const r = size / 2;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;

  if (id === "cherry") {
    ctx.strokeStyle = "#3f7d20";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, r * 0.25);
    ctx.quadraticCurveTo(-r * 0.1, -r * 0.7, r * 0.15, -r * 0.75);
    ctx.quadraticCurveTo(r * 0.25, -r * 0.2, r * 0.38, r * 0.2);
    ctx.stroke();
    ctx.fillStyle = "#3f9b35";
    ctx.beginPath();
    ctx.ellipse(r * 0.38, -r * 0.62, r * 0.28, r * 0.13, -0.4, 0, Math.PI * 2);
    ctx.fill();
    for (const [x, y] of [
      [-r * 0.36, r * 0.38],
      [r * 0.38, r * 0.34],
    ]) {
      const g = ctx.createRadialGradient(x - r * 0.12, y - r * 0.12, 2, x, y, r * 0.36);
      g.addColorStop(0, "#ff8a8a");
      g.addColorStop(0.4, "#e11d2e");
      g.addColorStop(1, "#7f0b18");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === "lemon") {
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 3, 0, 0, r);
    g.addColorStop(0, "#fff7a8");
    g.addColorStop(0.6, "#facc15");
    g.addColorStop(1, "#ca8a04");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.85, r * 0.58, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#eab308";
    ctx.beginPath();
    ctx.ellipse(-r * 0.82, -r * 0.32, r * 0.12, r * 0.08, -0.35, 0, Math.PI * 2);
    ctx.ellipse(r * 0.82, r * 0.32, r * 0.12, r * 0.08, -0.35, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "orange") {
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 3, 0, 0, r * 0.8);
    g.addColorStop(0, "#fed7aa");
    g.addColorStop(0.5, "#fb923c");
    g.addColorStop(1, "#c2410c");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f9b35";
    ctx.beginPath();
    ctx.ellipse(r * 0.18, -r * 0.68, r * 0.26, r * 0.11, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(154, 52, 18, 0.35)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.4, r * 0.08 + Math.sin(a) * r * 0.4, 1.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (id === "bell") {
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#fff1a8");
    g.addColorStop(0.5, "#f5b51b");
    g.addColorStop(1, "#a16207");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, r * 0.45);
    ctx.quadraticCurveTo(-r * 0.55, r * 0.2, -r * 0.5, -r * 0.15);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.75, 0, -r * 0.78);
    ctx.quadraticCurveTo(r * 0.45, -r * 0.75, r * 0.5, -r * 0.15);
    ctx.quadraticCurveTo(r * 0.55, r * 0.2, r * 0.75, r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-r * 0.82, r * 0.42, r * 1.64, r * 0.16);
    ctx.fillStyle = "#854d0e";
    ctx.beginPath();
    ctx.arc(0, r * 0.7, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "bar") {
    for (let i = 0; i < 1; i++) {
      const y = -r * 0.3;
      const g = ctx.createLinearGradient(0, y, 0, y + r * 0.6);
      g.addColorStop(0, "#3b3b44");
      g.addColorStop(1, "#111116");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-r * 0.9, y, r * 1.8, r * 0.6, 8);
      ctx.fill();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.shadowColor = "transparent";
      text(ctx, "BAR", 0, y + r * 0.31, r * 0.46, "#f8fafc", "center", 900, "Georgia, 'Times New Roman', serif");
    }
    ctx.fillStyle = def.color;
  } else if (id === "seven") {
    ctx.lineJoin = "round";
    ctx.font = `900 ${size * 1.05}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#fde68a";
    ctx.strokeText("7", 0, 4);
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, "#fb7185");
    g.addColorStop(1, "#9f1239");
    ctx.fillStyle = g;
    ctx.fillText("7", 0, 4);
  } else if (id === "diamond") {
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#e0f2fe");
    g.addColorStop(0.45, "#38bdf8");
    g.addColorStop(1, "#075985");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.55);
    ctx.lineTo(r * 0.45, -r * 0.55);
    ctx.lineTo(r * 0.85, -r * 0.15);
    ctx.lineTo(0, r * 0.8);
    ctx.lineTo(-r * 0.85, -r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.15);
    ctx.lineTo(r * 0.85, -r * 0.15);
    ctx.moveTo(-r * 0.45, -r * 0.55);
    ctx.lineTo(-r * 0.2, -r * 0.15);
    ctx.lineTo(0, r * 0.8);
    ctx.moveTo(r * 0.45, -r * 0.55);
    ctx.lineTo(r * 0.2, -r * 0.15);
    ctx.lineTo(0, r * 0.8);
    ctx.stroke();
  } else if (id === "wild") {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
    g.addColorStop(0, "#fdf4ff");
    g.addColorStop(0.5, "#c084fc");
    g.addColorStop(1, "#6b21a8");
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r * 0.95 : r * 0.45;
      ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, "WILD", 0, 3, r * 0.34, "#3b0764", "center", 900);
  }
  ctx.restore();
}

function drawReels(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  const frameW = REELS * REEL_W + (REELS - 1) * REEL_GAP;
  // cabinet
  const cab = { x: REEL_X - 34, y: REEL_Y - 42, w: frameW + 68, h: REEL_H + 84 };
  const wood = ctx.createLinearGradient(cab.x, cab.y, cab.x + cab.w, cab.y + cab.h);
  wood.addColorStop(0, "#6b1d2a");
  wood.addColorStop(0.5, "#3d0d18");
  wood.addColorStop(1, "#5a1724");
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.roundRect(cab.x, cab.y, cab.w, cab.h, 22);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  ctx.stroke();
  text(ctx, "★  GOLDEN PARLOR  ★", cab.x + cab.w / 2, cab.y + 22, 18, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");

  const winningCells = new Set<string>();
  if (s.phase !== "spinning") {
    for (const win of s.wins) {
      for (let reel = 0; reel < win.count; reel++) winningCells.add(`${reel},${PAYLINES[win.line][reel]}`);
    }
  }

  for (let i = 0; i < REELS; i++) {
    const x = REEL_X + i * (REEL_W + REEL_GAP);
    const reel = s.reels[i];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, REEL_Y, REEL_W, REEL_H);
    ctx.clip();
    const bg = ctx.createLinearGradient(x, 0, x + REEL_W, 0);
    bg.addColorStop(0, "#d8d2c4");
    bg.addColorStop(0.15, "#fffdf6");
    bg.addColorStop(0.85, "#fffdf6");
    bg.addColorStop(1, "#cfc8b8");
    ctx.fillStyle = bg;
    ctx.fillRect(x, REEL_Y, REEL_W, REEL_H);

    const base = Math.floor(reel.position);
    const frac = reel.position - base;
    for (let row = -1; row <= ROWS; row++) {
      const id = symbolAt(i, base + row);
      const cy = REEL_Y + (row + 0.5 - frac) * CELL_H;
      const key = `${i},${row}`;
      if (winningCells.has(key) && frac === 0) {
        const pulse = 0.25 + Math.sin(time * 10) * 0.12;
        ctx.fillStyle = `rgba(250, 204, 21, ${pulse})`;
        ctx.fillRect(x + 3, cy - CELL_H / 2 + 3, REEL_W - 6, CELL_H - 6);
      }
      const moving = !reel.stopped && s.phase === "spinning";
      ctx.save();
      if (moving) ctx.globalAlpha = 0.82;
      drawSymbol(ctx, id, x + REEL_W / 2, cy, 74);
      ctx.restore();
    }
    // separators
    ctx.strokeStyle = "rgba(120, 100, 60, 0.18)";
    ctx.lineWidth = 1;
    for (let row = 1; row < ROWS; row++) {
      if (!reel.stopped && s.phase === "spinning") break;
      ctx.beginPath();
      ctx.moveTo(x, REEL_Y + row * CELL_H);
      ctx.lineTo(x + REEL_W, REEL_Y + row * CELL_H);
      ctx.stroke();
    }
    const shade = ctx.createLinearGradient(0, REEL_Y, 0, REEL_Y + REEL_H);
    shade.addColorStop(0, "rgba(0,0,0,0.35)");
    shade.addColorStop(0.18, "rgba(0,0,0,0)");
    shade.addColorStop(0.82, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = shade;
    ctx.fillRect(x, REEL_Y, REEL_W, REEL_H);
    ctx.restore();
    ctx.strokeStyle = reel.stopped ? "rgba(232,197,106,0.8)" : "#fff1b0";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, REEL_Y, REEL_W, REEL_H);
  }

  if (s.showLines && s.phase !== "spinning") {
    const linesToDraw = s.wins.length > 0 ? s.wins.map((w) => w.line) : [];
    for (const line of linesToDraw) {
      ctx.strokeStyle = LINE_COLORS[line];
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      PAYLINES[line].forEach((row, reel) => {
        const px = REEL_X + reel * (REEL_W + REEL_GAP) + REEL_W / 2;
        const py = REEL_Y + (row + 0.5) * CELL_H;
        if (reel === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // payline markers on both sides
  PAYLINES.forEach((line, index) => {
    const active = s.wins.some((w) => w.line === index);
    for (const side of [0, 1]) {
      const row = side === 0 ? line[0] : line[REELS - 1];
      const px = side === 0 ? REEL_X - 18 : REEL_X + frameW + 18;
      const offset = (index - 2) * 0;
      const py = REEL_Y + (row + 0.5) * CELL_H + (index === 3 ? -22 : index === 4 ? 22 : index === 1 ? 0 : index === 2 ? 0 : 0) + offset;
      // stagger markers that share a row
      const stagger = [0, -26, -26, 22, 22][index];
      void py;
      ctx.fillStyle = active ? LINE_COLORS[index] : "rgba(232,197,106,0.35)";
      ctx.beginPath();
      ctx.arc(px, REEL_Y + (row + 0.5) * CELL_H + stagger, 10, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, String(index + 1), px, REEL_Y + (row + 0.5) * CELL_H + stagger + 1, 11, active ? "#1b1408" : CREAM, "center", 800);
    }
  });
}

function drawPaytable(ctx: CanvasRenderingContext2D, s: State): void {
  const box = { x: 26, y: 92, w: 190, h: 470 };
  drawPanel(ctx, box, "rgba(20, 6, 10, 0.78)", GOLD, 14);
  text(ctx, "PAYTABLE", box.x + box.w / 2, box.y + 24, 17, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  text(ctx, "× line bet", box.x + box.w / 2, box.y + 44, 11, "rgba(247,240,220,0.7)", "center", 600);
  text(ctx, "3", box.x + 105, box.y + 64, 11, GOLD, "center", 800);
  text(ctx, "4", box.x + 141, box.y + 64, 11, GOLD, "center", 800);
  text(ctx, "5", box.x + 177, box.y + 64, 11, GOLD, "center", 800);
  const ordered = [...SYMBOLS].reverse();
  ordered.forEach((sym, i) => {
    const y = box.y + 96 + i * 44;
    const hit = s.wins.some((w) => w.symbol === sym.id);
    if (hit && s.phase !== "spinning") {
      ctx.fillStyle = "rgba(250, 204, 21, 0.18)";
      ctx.fillRect(box.x + 6, y - 20, box.w - 12, 40);
    }
    drawSymbol(ctx, sym.id, box.x + 29, y - 5, 27);
    fitText(ctx, sym.name, box.x + 29, y + 19, 46, 9, "rgba(247,240,220,0.8)", "center", 700);
    sym.pays.forEach((p, j) => text(ctx, String(p), box.x + 105 + j * 36, y - 3, 13, CREAM, "center", 700));
  });
  text(ctx, "2 Cherries pay 1×", box.x + box.w / 2, box.y + box.h - 38, 12, "#fca5a5", "center", 700);
  text(ctx, "Wild substitutes", box.x + box.w / 2, box.y + box.h - 18, 12, "#d8b4fe", "center", 700);
}

function drawLineGuide(ctx: CanvasRenderingContext2D): void {
  const box = { x: 884, y: 92, w: 190, h: 300 };
  drawPanel(ctx, box, "rgba(20, 6, 10, 0.78)", GOLD, 14);
  text(ctx, "5 PAYLINES", box.x + box.w / 2, box.y + 24, 17, GOLD, "center", 800, "Georgia, 'Times New Roman', serif");
  text(ctx, "Wins pay left to right", box.x + box.w / 2, box.y + 44, 11, "rgba(247,240,220,0.7)", "center", 600);
  PAYLINES.forEach((line, index) => {
    const y = box.y + 72 + index * 44;
    text(ctx, String(index + 1), box.x + 18, y + 12, 13, LINE_COLORS[index], "center", 900);
    for (let reel = 0; reel < REELS; reel++) {
      for (let row = 0; row < ROWS; row++) {
        const cx = box.x + 38 + reel * 28;
        const cy = y + row * 12;
        ctx.fillStyle = line[reel] === row ? LINE_COLORS[index] : "rgba(255,255,255,0.12)";
        ctx.fillRect(cx, cy, 22, 9);
      }
    }
  });

  const info = { x: 884, y: 404, w: 190, h: 158 };
  drawPanel(ctx, info, "rgba(20, 6, 10, 0.78)", "rgba(232,197,106,0.6)", 14);
  text(ctx, "SESSION", info.x + info.w / 2, info.y + 22, 14, GOLD, "center", 800);
  text(ctx, "Start: 1,000 chips", info.x + 16, info.y + 52, 13, CREAM, "left", 600);
  text(ctx, `Limit: ${MAX_SPINS} spins`, info.x + 16, info.y + 76, 13, CREAM, "left", 600);
  text(ctx, "Cash out any time", info.x + 16, info.y + 100, 13, CREAM, "left", 600);
  text(ctx, "Win: finish above 1,000", info.x + 16, info.y + 124, 13, CREAM, "left", 600);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Slots", "Five reels  •  five paylines", 760);

  drawPanel(ctx, { x: 690, y: 24, w: 250, h: 48 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 10);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 704, 40, 15, "#ffe7a0", "left", 800);
  text(ctx, `Spin ${s.spins}/${MAX_SPINS}  •  Won ${formatChips(s.totalWon)}`, 704, 59, 12, CREAM, "left", 600);
  const cash = BUTTONS.find((b) => b.id === "cash")!;
  drawButton(ctx, { ...cash, enabled: s.status === "playing" && s.phase !== "spinning" }, inside(cash, s.pointerX, s.pointerY));

  drawPaytable(ctx, s);
  drawLineGuide(ctx);
  drawReels(ctx, s, time);

  const winBox = { x: 250, y: 530, w: 600, h: 38 };
  if (s.lastWin > 0 && s.phase !== "spinning") {
    const glow = 0.75 + Math.sin(time * 8) * 0.2;
    ctx.save();
    ctx.globalAlpha = glow;
    drawBanner(ctx, `WIN  ${formatChips(s.lastWin)}  CHIPS`, winBox.x, winBox.y, winBox.w, "win", winBox.h);
    ctx.restore();
  } else {
    drawBanner(ctx, s.message, winBox.x, winBox.y, winBox.w, s.tone, winBox.h);
  }

  // bet display
  drawPanel(ctx, { x: 338, y: 584, w: 126, h: 54 }, "rgba(5, 18, 10, 0.85)", GOLD, 10);
  text(ctx, "TOTAL BET", 401, 600, 10, GOLD, "center", 800);
  text(ctx, `${currentBet(s)}`, 401, 621, 22, "#ffe7a0", "center", 800);

  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    let enabled = s.status === "playing";
    if (b.id !== "lines" && s.phase === "spinning") enabled = false;
    if (b.id === "spin" && s.bankroll < currentBet(s)) enabled = false;
    drawButton(
      ctx,
      { ...b, enabled, active: b.id === "lines" && s.showLines, label: b.id === "spin" && s.phase === "spinning" ? "SPINNING" : b.label },
      inside(b, s.pointerX, s.pointerY)
    );
  }

  text(ctx, `${currentBet(s) / PAYLINES.length} per line × 5 lines`, 401, 650, 11, "rgba(247,240,220,0.7)", "center", 600);
  drawSparkles(ctx, s.particles);
  drawEndCard(ctx, W, H, s.status, s.bankroll, `${s.endDetail} Win the session by finishing with more than 1,000 chips.`);
}

export const slots: VideoDefinition<State> = {
  slug: "slots",
  width: W,
  height: H,
  hint: "Set your bet and press Spin. Matching symbols from the left on 5 paylines pay. Play 30 spins or cash out; finish above 1,000 chips to win.",
  startLabel: "Click to play the slots",
  touchButtons: [
    { label: "Spin", key: "space" },
    { label: "Bet +", key: "up" },
    { label: "Bet −", key: "down" },
    { label: "Paylines", key: "l" },
    { label: "Cash out", key: "x" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const chips = Math.round(s.bankroll);
    return {
      score: chips,
      status: s.status,
      title: s.status === "won" ? "Slots session won" : s.status === "over" ? "Slots session over" : "Slots",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "Bet", value: String(currentBet(s)) },
        { label: "Last win", value: formatChips(s.lastWin) },
        { label: "Spins", value: `${s.spins}/${MAX_SPINS}` },
      ],
      message: s.message,
      summary: `Slots • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.spins} spins`,
    };
  },
};
