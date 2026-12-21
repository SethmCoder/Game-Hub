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
  chipSelectorLayout,
  drawBankrollPlate,
  drawBanner,
  drawButton,
  drawChipSelector,
  drawChipStack,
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
  type Rect,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_ROUNDS = 15;

export const WHEEL_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29,
  7, 28, 12, 35, 3, 26,
];

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export function rouletteColor(n: number): "red" | "black" | "green" {
  if (n === 0) return "green";
  return RED.has(n) ? "red" : "black";
}

interface BetDef {
  id: string;
  label: string;
  /** Profit odds: pays this many to 1. */
  odds: number;
  numbers: number[];
  rect: Rect;
  kind: "straight" | "split" | "outside";
}

const GRID_X = 470;
const GRID_Y = 150;
const ZERO_W = 52;
const CELL_W = 42;
const CELL_H = 58;
const COL_W = 54;

function numberRect(n: number): Rect {
  const col = Math.ceil(n / 3) - 1;
  const row = 3 - ((n - 1) % 3) - 1; // top row holds 3, 6, 9...
  // n % 3 === 0 -> top, n % 3 === 2 -> middle, n % 3 === 1 -> bottom
  const visualRow = n % 3 === 0 ? 0 : n % 3 === 2 ? 1 : 2;
  void row;
  return { x: GRID_X + ZERO_W + col * CELL_W, y: GRID_Y + visualRow * CELL_H, w: CELL_W, h: CELL_H };
}

function buildBets(): BetDef[] {
  const bets: BetDef[] = [];
  bets.push({
    id: "straight:0",
    label: "0",
    odds: 35,
    numbers: [0],
    rect: { x: GRID_X, y: GRID_Y, w: ZERO_W, h: CELL_H * 3 },
    kind: "straight",
  });
  for (let n = 1; n <= 36; n++) {
    bets.push({
      id: `straight:${n}`,
      label: String(n),
      odds: 35,
      numbers: [n],
      rect: numberRect(n),
      kind: "straight",
    });
  }

  const columnLabels = ["1st column", "2nd column", "3rd column"];
  for (let c = 1; c <= 3; c++) {
    const numbers: number[] = [];
    for (let n = 1; n <= 36; n++) if ((n - 1) % 3 === c - 1) numbers.push(n);
    const visualRow = 3 - c; // column 3 is top row
    bets.push({
      id: `column:${c}`,
      label: columnLabels[c - 1],
      odds: 2,
      numbers,
      rect: { x: GRID_X + ZERO_W + 12 * CELL_W, y: GRID_Y + visualRow * CELL_H, w: COL_W, h: CELL_H },
      kind: "outside",
    });
  }

  const dozenY = GRID_Y + 3 * CELL_H + 8;
  const dozenW = (12 * CELL_W) / 3;
  ["1st 12", "2nd 12", "3rd 12"].forEach((label, i) => {
    const numbers: number[] = [];
    for (let n = i * 12 + 1; n <= i * 12 + 12; n++) numbers.push(n);
    bets.push({
      id: `dozen:${i + 1}`,
      label,
      odds: 2,
      numbers,
      rect: { x: GRID_X + ZERO_W + i * dozenW, y: dozenY, w: dozenW, h: 48 },
      kind: "outside",
    });
  });

  const outsideY = dozenY + 56;
  const outsideW = (12 * CELL_W) / 6;
  const outside: { id: string; label: string; numbers: number[] }[] = [
    { id: "low", label: "1–18", numbers: range(1, 18) },
    { id: "even", label: "EVEN", numbers: range(1, 36).filter((n) => n % 2 === 0) },
    { id: "red", label: "RED", numbers: range(1, 36).filter((n) => RED.has(n)) },
    { id: "black", label: "BLACK", numbers: range(1, 36).filter((n) => !RED.has(n)) },
    { id: "odd", label: "ODD", numbers: range(1, 36).filter((n) => n % 2 === 1) },
    { id: "high", label: "19–36", numbers: range(19, 36) },
  ];
  outside.forEach((o, i) => {
    bets.push({
      id: o.id,
      label: o.label,
      odds: 1,
      numbers: o.numbers,
      rect: { x: GRID_X + ZERO_W + i * outsideW, y: outsideY, w: outsideW, h: 52 },
      kind: "outside",
    });
  });

  // Splits: horizontally and vertically adjacent numbers, plus 0 with 1, 2 and 3.
  const pairs = new Set<string>();
  const addSplit = (a: number, b: number) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}-${hi}`;
    if (pairs.has(key)) return;
    pairs.add(key);
    const ra = lo === 0 ? { x: GRID_X, y: GRID_Y, w: ZERO_W, h: CELL_H * 3 } : numberRect(lo);
    const rb = numberRect(hi);
    const x = (ra.x + ra.w / 2 + rb.x + rb.w / 2) / 2;
    const y = lo === 0 ? rb.y + rb.h / 2 : (ra.y + ra.h / 2 + rb.y + rb.h / 2) / 2;
    bets.push({
      id: `split:${key}`,
      label: `Split ${lo}/${hi}`,
      odds: 17,
      numbers: [lo, hi],
      rect: { x: x - 11, y: y - 11, w: 22, h: 22 },
      kind: "split",
    });
  };
  for (let n = 1; n <= 36; n++) {
    if (n % 3 !== 0) addSplit(n, n + 1);
    if (n + 3 <= 36) addSplit(n, n + 3);
  }
  addSplit(0, 1);
  addSplit(0, 2);
  addSplit(0, 3);
  return bets;
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

const BETS = buildBets();
const BET_BY_ID = new Map(BETS.map((b) => [b.id, b]));

export function roulettePayout(betId: string, stake: number, result: number): number {
  const bet = BET_BY_ID.get(betId);
  if (!bet || stake <= 0) return 0;
  if (!bet.numbers.includes(result)) return 0;
  return stake * (bet.odds + 1);
}

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  bets: Record<string, number>;
  history: { id: string; amount: number }[];
  previous: Record<string, number>;
  splitMode: boolean;
  splitFirst: number | null;
  phase: "betting" | "spinning" | "result";
  spinT: number;
  spinDuration: number;
  result: number | null;
  wheelStart: number;
  wheelTarget: number;
  wheelAngle: number;
  ballStart: number;
  ballTarget: number;
  ballAngle: number;
  recent: number[];
  rounds: number;
  message: string;
  tone: "neutral" | "win" | "lose";
  resultTimer: number;
  lastNet: number;
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  hoverBet: string | null;
}

const CHIPS = chipSelectorLayout(36, 600, 48, 8);

const BUTTONS: UiButton[] = [
  { id: "spin", label: "Spin", sub: "Space", x: 720, y: 598, w: 112, h: 52, tone: "green" },
  { id: "split", label: "Split bets", x: 840, y: 598, w: 100, h: 52, tone: "dark" },
  { id: "undo", label: "Undo", sub: "U", x: 948, y: 598, w: 62, h: 52, tone: "dark" },
  { id: "clear", label: "Clear", sub: "C", x: 1016, y: 598, w: 62, h: 52, tone: "dark" },
  { id: "repeat", label: "Repeat", sub: "R", x: 382, y: 600, w: 86, h: 48, tone: "dark" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 28, w: 120, h: 44, tone: "red" },
];

const WHEEL_CX = 220;
const WHEEL_CY = 300;
const WHEEL_R = 168;

function totalOnTable(s: State): number {
  return Object.values(s.bets).reduce((a, b) => a + b, 0);
}

function wealth(s: State): number {
  return s.bankroll + totalOnTable(s);
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 10,
    bets: {},
    history: [],
    previous: {},
    splitMode: false,
    splitFirst: null,
    phase: "betting",
    spinT: 0,
    spinDuration: 3.6,
    result: null,
    wheelStart: 0,
    wheelTarget: 0,
    wheelAngle: 0,
    ballStart: 0,
    ballTarget: 0,
    ballAngle: 0,
    recent: [],
    rounds: 0,
    message: "Choose a chip, then click the layout to place bets.",
    tone: "neutral",
    resultTimer: 0,
    lastNet: 0,
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    hoverBet: null,
  };
}

function pocketAngle(index: number, wheelAngle: number): number {
  const step = (Math.PI * 2) / WHEEL_ORDER.length;
  return wheelAngle - Math.PI / 2 + index * step + step / 2;
}

function place(s: State, id: string): void {
  if (!BET_BY_ID.has(id)) return;
  if (s.bankroll < s.chip) {
    s.message = s.bankroll <= 0 ? "No chips left to bet." : `You need ${s.chip} chips for that chip. Choose a smaller chip.`;
    s.tone = "lose";
    return;
  }
  s.bankroll -= s.chip;
  s.bets[id] = (s.bets[id] ?? 0) + s.chip;
  s.history.push({ id, amount: s.chip });
  const bet = BET_BY_ID.get(id)!;
  s.message = `${bet.label}: ${formatChips(s.bets[id])} chips • pays ${bet.odds}:1`;
  s.tone = "neutral";
}

function undo(s: State): void {
  const last = s.history.pop();
  if (!last) {
    s.message = "Nothing to undo.";
    return;
  }
  s.bets[last.id] = (s.bets[last.id] ?? 0) - last.amount;
  if (s.bets[last.id] <= 0) delete s.bets[last.id];
  s.bankroll += last.amount;
  s.message = "Last chip returned to your bankroll.";
  s.tone = "neutral";
}

function clearBets(s: State): void {
  const amount = totalOnTable(s);
  s.bankroll += amount;
  s.bets = {};
  s.history = [];
  s.splitFirst = null;
  s.message = amount > 0 ? `Cleared ${formatChips(amount)} chips from the layout.` : "No bets to clear.";
  s.tone = "neutral";
}

function repeat(s: State): void {
  const entries = Object.entries(s.previous).filter(([, amount]) => amount > 0);
  const cost = entries.reduce((sum, [, amount]) => sum + amount, 0);
  if (entries.length === 0) {
    s.message = "No previous bets to repeat.";
    return;
  }
  if (totalOnTable(s) > 0) {
    s.message = "Clear the current bets before repeating the previous wager.";
    return;
  }
  if (cost > s.bankroll) {
    s.message = "Not enough chips to repeat the previous bets.";
    s.tone = "lose";
    return;
  }
  for (const [id, amount] of entries) {
    s.bets[id] = amount;
    s.bankroll -= amount;
    s.history.push({ id, amount });
  }
  s.message = `Repeated ${formatChips(cost)} chips of bets.`;
  s.tone = "neutral";
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  // Unresolved bets are returned when the player cashes out.
  if (s.phase !== "spinning") {
    s.bankroll += totalOnTable(s);
    s.bets = {};
  }
  const chips = wealth(s);
  s.status = sessionOutcome(chips);
  s.endDetail = detail;
  s.message =
    s.status === "won"
      ? `You finished ahead with ${formatChips(chips)} chips.`
      : chips <= 0
        ? "You ran out of chips. Session over."
        : `Session finished with ${formatChips(chips)} chips.`;
  s.tone = s.status === "won" ? "win" : "lose";
}

function startSpin(s: State): void {
  if (s.phase === "spinning") return;
  if (totalOnTable(s) <= 0) {
    s.message = "Place at least one bet before spinning.";
    s.tone = "lose";
    return;
  }
  s.previous = { ...s.bets };
  s.result = Math.floor(Math.random() * 37);
  s.phase = "spinning";
  s.spinT = 0;
  s.splitFirst = null;
  const index = WHEEL_ORDER.indexOf(s.result);
  const step = (Math.PI * 2) / WHEEL_ORDER.length;
  // Choose final wheel rotation, then place ball in the winning pocket.
  s.wheelStart = s.wheelAngle;
  s.wheelTarget = s.wheelAngle + Math.PI * 2 * 3 + Math.random() * Math.PI * 2;
  const finalPocket = pocketAngle(index, s.wheelTarget);
  s.ballStart = s.ballAngle;
  // Ball spins the opposite way for several turns and ends on the pocket center.
  let target = finalPocket;
  while (target > s.ballStart - Math.PI * 2 * 6) target -= Math.PI * 2;
  // Align exactly: target must equal finalPocket modulo 2π, which subtracting 2π preserves.
  void step;
  s.ballTarget = target;
  s.message = "No more bets. The wheel is spinning…";
  s.tone = "neutral";
}

function settle(s: State): void {
  const result = s.result ?? 0;
  const staked = totalOnTable(s);
  let returned = 0;
  const winners: string[] = [];
  for (const [id, amount] of Object.entries(s.bets)) {
    const payout = roulettePayout(id, amount, result);
    returned += payout;
    if (payout > 0) winners.push(BET_BY_ID.get(id)?.label ?? id);
  }
  s.bankroll += returned;
  s.bets = {};
  s.history = [];
  s.lastNet = returned - staked;
  s.rounds += 1;
  s.recent.unshift(result);
  if (s.recent.length > 14) s.recent.length = 14;
  s.phase = "result";
  s.resultTimer = 1.6;
  const color = rouletteColor(result);
  if (s.lastNet > 0) {
    s.message = `${result} ${color}! You won ${formatChips(s.lastNet)} chips. Returned ${formatChips(returned)}.`;
    s.tone = "win";
    burst(s.particles, WHEEL_CX, WHEEL_CY, "#ffe08a", 28, 220);
  } else if (s.lastNet === 0) {
    s.message = `${result} ${color}. Your bets returned ${formatChips(returned)} chips.`;
    s.tone = "neutral";
  } else {
    s.message = `${result} ${color}. ${winners.length ? "Partial return. " : ""}Net ${formatChips(s.lastNet)} chips.`;
    s.tone = "lose";
  }

  if (s.bankroll <= 0) {
    finish(s, "The bankroll reached 0 chips.");
  } else if (s.rounds >= MAX_ROUNDS) {
    finish(s, `All ${MAX_ROUNDS} spins are complete.`);
  }
}

function handleSplitClick(s: State, n: number): void {
  if (s.splitFirst === null) {
    s.splitFirst = n;
    s.message = `Split: ${n} selected. Click an adjacent number to bet on both.`;
    s.tone = "neutral";
    return;
  }
  if (s.splitFirst === n) {
    s.splitFirst = null;
    s.message = "Split selection cancelled.";
    return;
  }
  const lo = Math.min(s.splitFirst, n);
  const hi = Math.max(s.splitFirst, n);
  const id = `split:${lo}-${hi}`;
  if (!BET_BY_ID.has(id)) {
    s.splitFirst = n;
    s.message = `${lo} and ${hi} are not adjacent. ${n} is now selected for a split.`;
    s.tone = "lose";
    return;
  }
  place(s, id);
  s.splitFirst = null;
}

function click(s: State, x: number, y: number): void {
  if (endedStatus(s.status) || s.status !== "playing") return;

  for (const chip of CHIPS) {
    if (inside(chip.rect, x, y, 3)) {
      s.chip = chip.value;
      s.message = `Selected ${chip.value}-chip.`;
      s.tone = "neutral";
      return;
    }
  }

  for (const b of BUTTONS) {
    if (!inside(b, x, y)) continue;
    if (b.id === "cash") {
      if (s.phase === "spinning") {
        s.message = "Wait for the wheel to stop before cashing out.";
        return;
      }
      finish(s, "You cashed out.");
      return;
    }
    if (s.phase === "spinning") return;
    if (b.id === "spin") startSpin(s);
    else if (b.id === "undo") undo(s);
    else if (b.id === "clear") clearBets(s);
    else if (b.id === "repeat") repeat(s);
    else if (b.id === "split") {
      s.splitMode = !s.splitMode;
      s.splitFirst = null;
      s.message = s.splitMode
        ? "Split mode: click two adjacent numbers. A split pays 17:1."
        : "Straight mode: click a number to bet on it. A straight pays 35:1.";
      s.tone = "neutral";
    }
    return;
  }

  if (s.phase === "spinning") return;

  if (s.splitMode) {
    for (const bet of BETS) {
      if (bet.kind !== "straight") continue;
      if (inside(bet.rect, x, y)) {
        handleSplitClick(s, bet.numbers[0]);
        return;
      }
    }
  } else {
    // Split markers sit on borders; allow clicking them directly too.
    for (const bet of BETS) {
      if (bet.kind === "split" && (s.bets[bet.id] ?? 0) > 0 && inside(bet.rect, x, y)) {
        place(s, bet.id);
        return;
      }
    }
  }

  // Prefer outside and straight areas. In split mode, outside bets remain clickable.
  for (const bet of BETS) {
    if (bet.kind === "split") continue;
    if (s.splitMode && bet.kind === "straight") continue;
    if (inside(bet.rect, x, y)) {
      place(s, bet.id);
      return;
    }
  }
}

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  updateParticles(s.particles, dt);
  if (s.status !== "playing") return;
  if (s.phase !== "spinning" && wealth(s) < 1) {
    finish(s, "The bankroll reached 0 chips.");
    return;
  }

  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);

  if (s.phase !== "spinning") {
    if (input.pressed("space") || input.pressed("enter")) startSpin(s);
    if (input.pressed("u")) undo(s);
    if (input.pressed("c")) clearBets(s);
    if (input.pressed("r")) repeat(s);
    if (input.pressed("x")) finish(s, "You cashed out.");
    if (input.pressed("s")) {
      s.splitMode = !s.splitMode;
      s.splitFirst = null;
    }
    if (s.phase === "result") {
      s.resultTimer -= dt;
      if (s.resultTimer <= 0) s.phase = "betting";
    }
  }

  if (s.phase === "spinning") {
    s.spinT += dt;
    const t = easeOutCubic(s.spinT / s.spinDuration);
    s.wheelAngle = s.wheelStart + (s.wheelTarget - s.wheelStart) * t;
    const ballT = easeOutCubic(Math.min(1, s.spinT / (s.spinDuration * 0.96)));
    s.ballAngle = s.ballStart + (s.ballTarget - s.ballStart) * ballT;
    if (s.spinT >= s.spinDuration) {
      s.wheelAngle = s.wheelTarget;
      s.ballAngle = s.ballTarget;
      settle(s);
    }
  }
}

function drawWheel(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  const cx = WHEEL_CX;
  const cy = WHEEL_CY;
  drawPanel(ctx, { x: 28, y: 92, w: 384, h: 420 }, "rgba(45, 24, 10, 0.55)", "rgba(232,197,106,0.6)", 18);

  // wooden bowl
  const bowl = ctx.createRadialGradient(cx - 40, cy - 50, 20, cx, cy, WHEEL_R + 28);
  bowl.addColorStop(0, "#8a5a2b");
  bowl.addColorStop(0.7, "#5a3416");
  bowl.addColorStop(1, "#2b1708");
  ctx.fillStyle = bowl;
  ctx.beginPath();
  ctx.arc(cx, cy, WHEEL_R + 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, WHEEL_R + 12, 0, Math.PI * 2);
  ctx.strokeStyle = "#d8b45c";
  ctx.lineWidth = 8;
  ctx.stroke();

  const n = WHEEL_ORDER.length;
  const step = (Math.PI * 2) / n;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(s.wheelAngle);
  for (let i = 0; i < n; i++) {
    const num = WHEEL_ORDER[i];
    const a0 = -Math.PI / 2 + i * step;
    const a1 = a0 + step;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, WHEEL_R, a0, a1);
    ctx.closePath();
    const color = rouletteColor(num);
    ctx.fillStyle = color === "green" ? "#16834a" : color === "red" ? "#c4212b" : "#161616";
    if (s.phase !== "spinning" && s.result === num && s.rounds > 0) {
      ctx.fillStyle = color === "green" ? "#2bd17a" : color === "red" ? "#ff4b55" : "#4a4a4a";
    }
    ctx.fill();
    ctx.strokeStyle = "rgba(232,197,106,0.8)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.rotate(a0 + step / 2);
    ctx.translate(WHEEL_R - 17, 0);
    ctx.rotate(Math.PI / 2);
    text(ctx, String(num), 0, 0, 12, "#ffffff", "center", 800);
    ctx.restore();
  }
  // inner cone
  const cone = ctx.createRadialGradient(-18, -20, 4, 0, 0, WHEEL_R * 0.62);
  cone.addColorStop(0, "#f1d58b");
  cone.addColorStop(0.35, "#b88a35");
  cone.addColorStop(0.7, "#6d4718");
  cone.addColorStop(1, "#3a230c");
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.arc(0, 0, WHEEL_R * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 235, 170, 0.8)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * WHEEL_R * 0.55, Math.sin(a) * WHEEL_R * 0.55);
    ctx.stroke();
  }
  ctx.fillStyle = "#f7e3a1";
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ball track and ball
  const progress = s.phase === "spinning" ? Math.min(1, s.spinT / s.spinDuration) : 1;
  const outer = WHEEL_R + 4;
  const inner = WHEEL_R - 38;
  const drop = s.phase === "spinning" ? easeOutCubic(Math.max(0, (progress - 0.55) / 0.45)) : 1;
  const radius = s.phase === "spinning" || s.result !== null ? outer + (inner - outer) * drop : outer;
  const idleAngle = s.result === null && s.phase !== "spinning" ? time * 0.3 : s.ballAngle;
  const bx = cx + Math.cos(idleAngle) * radius;
  const by = cy + Math.sin(idleAngle) * radius;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 6;
  const ball = ctx.createRadialGradient(bx - 2, by - 3, 1, bx, by, 7);
  ball.addColorStop(0, "#ffffff");
  ball.addColorStop(1, "#b9bcc4");
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(bx, by, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // result plaque
  const plaque = { x: 92, y: 462, w: 256, h: 40 };
  drawPanel(ctx, plaque, "rgba(5, 16, 10, 0.85)", GOLD, 10);
  if (s.result === null || s.phase === "spinning") {
    text(ctx, s.phase === "spinning" ? "Spinning…" : "European wheel • 0–36", cx, plaque.y + 20, 15, CREAM, "center", 700);
  } else {
    const color = rouletteColor(s.result);
    ctx.fillStyle = color === "green" ? "#16834a" : color === "red" ? "#c4212b" : "#111";
    ctx.beginPath();
    ctx.arc(plaque.x + 26, plaque.y + 20, 14, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, String(s.result), plaque.x + 26, plaque.y + 21, 14, "#fff", "center", 800);
    text(
      ctx,
      `${s.result} • ${color.toUpperCase()}`,
      plaque.x + 145,
      plaque.y + 20,
      17,
      CREAM,
      "center",
      800
    );
  }
}

function drawLayout(ctx: CanvasRenderingContext2D, s: State): void {
  drawPanel(ctx, { x: GRID_X - 16, y: GRID_Y - 34, w: ZERO_W + 12 * CELL_W + COL_W + 32, h: 3 * CELL_H + 190 }, "rgba(3, 40, 22, 0.35)", "rgba(232,197,106,0.45)", 14);
  text(ctx, "BETTING LAYOUT", GRID_X + 280, GRID_Y - 18, 13, GOLD, "center", 800);

  for (const bet of BETS) {
    if (bet.kind === "split") continue;
    const r = bet.rect;
    let fill = "rgba(10, 70, 40, 0.75)";
    if (bet.kind === "straight") {
      const color = rouletteColor(bet.numbers[0]);
      fill = color === "green" ? "#147a43" : color === "red" ? "#b3202a" : "#171717";
    } else if (bet.id === "red") fill = "#b3202a";
    else if (bet.id === "black") fill = "#171717";

    const hovered = inside(r, s.pointerX, s.pointerY) && s.phase !== "spinning" && s.status === "playing";
    const winning = s.result !== null && s.phase !== "spinning" && bet.numbers.includes(s.result) && s.rounds > 0;
    ctx.fillStyle = fill;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (winning) {
      ctx.fillStyle = "rgba(255, 224, 120, 0.28)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    if (hovered) {
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    ctx.strokeStyle = winning ? "#fff0a8" : "rgba(236, 214, 150, 0.85)";
    ctx.lineWidth = winning ? 3 : 1.4;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    if (s.splitMode && bet.kind === "straight" && s.splitFirst === bet.numbers[0]) {
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 4;
      ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    }

    let label = bet.label;
    let size = 18;
    if (bet.id.startsWith("column:")) {
      label = "2 to 1";
      size = 13;
    }
    if (bet.kind === "outside" && !bet.id.startsWith("column:")) size = 16;
    if (bet.id === "red" || bet.id === "black") {
      ctx.fillStyle = bet.id === "red" ? "#ff6b6b" : "#e5e7eb";
      ctx.beginPath();
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      ctx.moveTo(cx, cy - 15);
      ctx.lineTo(cx + 24, cy);
      ctx.lineTo(cx, cy + 15);
      ctx.lineTo(cx - 24, cy);
      ctx.closePath();
      ctx.fill();
    } else {
      if (bet.id.startsWith("column:")) {
        ctx.save();
        ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
        ctx.rotate(-Math.PI / 2);
        text(ctx, label, 0, 0, size, CREAM, "center", 800);
        ctx.restore();
      } else {
        text(ctx, label, r.x + r.w / 2, r.y + r.h / 2, size, "#ffffff", "center", 800);
      }
    }
  }

  // split chips
  for (const bet of BETS) {
    const amount = s.bets[bet.id] ?? 0;
    if (amount <= 0) continue;
    const cx = bet.rect.x + bet.rect.w / 2;
    const cy = bet.rect.y + bet.rect.h / 2;
    if (bet.kind === "split") drawChipStack(ctx, cx, cy - 4, amount, 10);
    else drawChipStack(ctx, cx, cy - (bet.kind === "straight" ? 8 : 6), amount, bet.kind === "straight" ? 12 : 13);
  }

  if (s.splitMode) {
    for (const bet of BETS) {
      if (bet.kind !== "split") continue;
      if ((s.bets[bet.id] ?? 0) > 0) continue;
      ctx.fillStyle = "rgba(125, 211, 252, 0.35)";
      ctx.beginPath();
      ctx.arc(bet.rect.x + bet.rect.w / 2, bet.rect.y + bet.rect.h / 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRecent(ctx: CanvasRenderingContext2D, s: State): void {
  const x = 440;
  const y = 92;
  text(ctx, "RECENT", x, y + 14, 11, GOLD, "left", 800);
  if (s.recent.length === 0) {
    text(ctx, "No spins yet", x + 62, y + 14, 12, "rgba(247,240,220,0.6)", "left", 600);
    return;
  }
  s.recent.forEach((n, i) => {
    const cx = x + 72 + i * 30;
    const color = rouletteColor(n);
    ctx.fillStyle = color === "green" ? "#16834a" : color === "red" ? "#c4212b" : "#151515";
    ctx.beginPath();
    ctx.arc(cx, y + 14, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = i === 0 ? "#fff1b0" : "rgba(232,197,106,0.6)";
    ctx.lineWidth = i === 0 ? 2.5 : 1;
    ctx.stroke();
    text(ctx, String(n), cx, y + 15, 11, "#fff", "center", 800);
  });
}

function drawPaytable(ctx: CanvasRenderingContext2D): void {
  const r = { x: 28, y: 520, w: 384, h: 68 };
  drawPanel(ctx, r, "rgba(5, 20, 12, 0.72)", "rgba(232,197,106,0.55)", 10);
  text(ctx, "PAYOUTS", r.x + 12, r.y + 15, 11, GOLD, "left", 800);
  text(ctx, "Straight 35:1   •   Split 17:1", r.x + 12, r.y + 35, 13, CREAM, "left", 700);
  text(ctx, "Dozens & columns 2:1   •   Even-money 1:1", r.x + 12, r.y + 54, 13, CREAM, "left", 700);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Roulette", "European single-zero wheel  •  virtual chips only", W);
  drawRecent(ctx, s);
  drawWheel(ctx, s, time);
  drawLayout(ctx, s);
  drawPaytable(ctx);

  const current = BUTTONS.find((b) => b.id === "cash")!;
  drawButton(ctx, { ...current, enabled: s.status === "playing" && s.phase !== "spinning" }, inside(current, s.pointerX, s.pointerY));

  drawBankrollPlate(ctx, 382, 530, 690, s.bankroll, totalOnTable(s), `Spin ${Math.min(s.rounds + (s.phase === "spinning" ? 1 : 0), MAX_ROUNDS)} / ${MAX_ROUNDS}`);

  text(ctx, "CHIP", 28, 594, 10, GOLD, "left", 800);
  drawChipSelector(ctx, CHIPS, s.chip, s.pointerX, s.pointerY, s.bankroll);

  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    let enabled = s.status === "playing" && s.phase !== "spinning";
    if (b.id === "spin") enabled = enabled && totalOnTable(s) > 0;
    const button: UiButton = {
      ...b,
      enabled,
      active: b.id === "split" && s.splitMode,
      label: b.id === "split" ? (s.splitMode ? "Split: on" : "Split bets") : b.label,
    };
    drawButton(ctx, button, inside(b, s.pointerX, s.pointerY));
  }

  drawBanner(ctx, s.message, 470, 478, 602, s.tone, 40);
  drawSparkles(ctx, s.particles);

  const betCount = Object.keys(s.bets).length;
  if (betCount > 0 && s.phase !== "spinning") {
    fitText(ctx, `${betCount} active bet${betCount === 1 ? "" : "s"} • ${formatChips(totalOnTable(s))} chips wagered`, 780, 516, 560, 12, "rgba(247,240,220,0.75)");
  }

  drawEndCard(
    ctx,
    W,
    H,
    s.status,
    wealth(s),
    `${s.endDetail} Win the session by finishing with more than 1,000 chips.`
  );
}

export const roulette: VideoDefinition<State> = {
  slug: "roulette",
  width: W,
  height: H,
  hint: "Pick a chip and click numbers or outside bets. Press Spin. Cash out anytime, or play 15 spins. Finish above 1,000 chips to win.",
  startLabel: "Click to take a seat",
  touchButtons: [
    { label: "Spin", key: "space" },
    { label: "Undo", key: "u" },
    { label: "Clear", key: "c" },
    { label: "Repeat", key: "r" },
    { label: "Split", key: "s" },
    { label: "Cash out", key: "x" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const chips = Math.round(wealth(s));
    return {
      score: chips,
      status: s.status,
      title: s.status === "won" ? "Roulette session won" : s.status === "over" ? "Roulette session over" : "Roulette",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "On table", value: formatChips(totalOnTable(s)) },
        { label: "Spins", value: `${s.rounds}/${MAX_ROUNDS}` },
        { label: "Last", value: s.result === null ? "—" : String(s.result) },
      ],
      message: s.message,
      summary: `Roulette • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.rounds} spins`,
    };
  },
};
