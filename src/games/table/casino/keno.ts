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
  endedStatus,
  fitText,
  formatChips,
  inside,
  sessionOutcome,
  shuffle,
  text,
  type Rect,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_ROUNDS = 15;
const DRAW_COUNT = 20;
const MAX_PICKS = 10;
const BETS = [1, 2, 5, 10, 25, 50];

/**
 * Total chips returned for each chip wagered, including the stake.
 * Index is the number of matches. Missing entries return nothing.
 */
export const KENO_PAYTABLE: Record<number, Record<number, number>> = {
  1: { 1: 3 },
  2: { 2: 12 },
  3: { 2: 1, 3: 42 },
  4: { 2: 1, 3: 4, 4: 100 },
  5: { 3: 2, 4: 15, 5: 500 },
  6: { 3: 1, 4: 5, 5: 60, 6: 1500 },
  7: { 3: 1, 4: 2, 5: 15, 6: 300, 7: 5000 },
  8: { 4: 1, 5: 8, 6: 60, 7: 1000, 8: 10000 },
  9: { 4: 1, 5: 4, 6: 30, 7: 300, 8: 4000, 9: 10000 },
  10: { 0: 2, 5: 2, 6: 15, 7: 100, 8: 1000, 9: 5000, 10: 10000 },
};

export function kenoReturn(spots: number, matches: number, wager: number): number {
  const multiplier = KENO_PAYTABLE[spots]?.[matches] ?? 0;
  return multiplier * wager;
}

interface State {
  status: VideoStatus;
  bankroll: number;
  betIndex: number;
  picks: number[];
  drawn: number[];
  revealed: number;
  phase: "picking" | "drawing" | "result";
  drawT: number;
  rounds: number;
  lastMatches: number;
  lastReturn: number;
  lastSpots: number;
  lastWager: number;
  message: string;
  tone: "neutral" | "win" | "lose";
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  history: { spots: number; matches: number; returned: number }[];
  ballPop: number;
}

const BOARD_X = 34;
const BOARD_Y = 112;
const COLS = 10;
const CELL_W = 66;
const CELL_H = 52;
const GAP = 5;

function cellRect(n: number): Rect {
  const i = n - 1;
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  return { x: BOARD_X + col * (CELL_W + GAP), y: BOARD_Y + row * (CELL_H + GAP), w: CELL_W, h: CELL_H };
}

const BUTTONS: UiButton[] = [
  { id: "quick", label: "Quick pick", sub: "Q", x: 34, y: 590, w: 112, h: 54, tone: "blue" },
  { id: "clear", label: "Clear picks", sub: "C", x: 154, y: 590, w: 112, h: 54, tone: "dark" },
  { id: "betdown", label: "Bet −", x: 282, y: 590, w: 70, h: 54, tone: "dark" },
  { id: "betup", label: "Bet +", x: 446, y: 590, w: 70, h: 54, tone: "dark" },
  { id: "draw", label: "Draw", sub: "Space", x: 530, y: 584, w: 160, h: 64, tone: "green" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 26, w: 120, h: 44, tone: "red" },
];

function bet(s: State): number {
  return BETS[s.betIndex];
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    betIndex: 2,
    picks: [],
    drawn: [],
    revealed: 0,
    phase: "picking",
    drawT: 0,
    rounds: 0,
    lastMatches: 0,
    lastReturn: 0,
    lastSpots: 0,
    lastWager: 0,
    message: "Pick 1 to 10 numbers, choose a bet, then draw 20 balls.",
    tone: "neutral",
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    history: [],
    ballPop: 0,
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

function togglePick(s: State, n: number): void {
  if (s.phase === "drawing") return;
  if (s.phase === "result") {
    s.phase = "picking";
    s.drawn = [];
    s.revealed = 0;
  }
  const index = s.picks.indexOf(n);
  if (index >= 0) {
    s.picks.splice(index, 1);
    s.message = `Removed ${n}. ${s.picks.length} of ${MAX_PICKS} spots picked.`;
  } else {
    if (s.picks.length >= MAX_PICKS) {
      s.message = "You can pick at most 10 numbers. Click a picked number to remove it.";
      s.tone = "lose";
      return;
    }
    s.picks.push(n);
    s.picks.sort((a, b) => a - b);
    s.message = `Picked ${n}. ${s.picks.length} of ${MAX_PICKS} spots picked.`;
  }
  s.tone = "neutral";
}

function quickPick(s: State): void {
  if (s.phase === "drawing") return;
  const count = s.picks.length > 0 && s.phase !== "result" ? s.picks.length : s.picks.length || MAX_PICKS;
  const numbers = shuffle(Array.from({ length: 80 }, (_, i) => i + 1)).slice(0, Math.max(1, count));
  s.picks = numbers.sort((a, b) => a - b);
  s.drawn = [];
  s.revealed = 0;
  s.phase = "picking";
  s.message = `Quick pick chose ${s.picks.length} numbers.`;
  s.tone = "neutral";
}

function clearPicks(s: State): void {
  if (s.phase === "drawing") return;
  s.picks = [];
  s.drawn = [];
  s.revealed = 0;
  s.phase = "picking";
  s.message = "Picks cleared. Choose up to 10 numbers.";
  s.tone = "neutral";
}

function startDraw(s: State): void {
  if (s.phase === "drawing") return;
  if (s.picks.length === 0) {
    s.message = "Pick at least one number before drawing.";
    s.tone = "lose";
    return;
  }
  const wager = bet(s);
  if (s.bankroll < wager) {
    const affordable = [...BETS].reverse().find((b) => b <= s.bankroll);
    if (affordable === undefined) {
      finish(s, "Not enough chips left for the minimum bet.");
      return;
    }
    s.betIndex = BETS.indexOf(affordable);
    s.message = `Bet lowered to ${affordable}. Press Draw again.`;
    return;
  }
  s.bankroll -= wager;
  s.lastWager = wager;
  s.lastSpots = s.picks.length;
  s.drawn = shuffle(Array.from({ length: 80 }, (_, i) => i + 1)).slice(0, DRAW_COUNT);
  s.revealed = 0;
  s.drawT = 0;
  s.phase = "drawing";
  s.lastReturn = 0;
  s.message = "Drawing 20 numbers…";
  s.tone = "neutral";
}

function settle(s: State): void {
  const matches = s.drawn.filter((n) => s.picks.includes(n)).length;
  const returned = kenoReturn(s.lastSpots, matches, s.lastWager);
  s.bankroll += returned;
  s.lastMatches = matches;
  s.lastReturn = returned;
  s.rounds += 1;
  s.phase = "result";
  s.history.unshift({ spots: s.lastSpots, matches, returned });
  if (s.history.length > 6) s.history.length = 6;
  const net = returned - s.lastWager;
  if (returned > 0) {
    s.message = `${matches} of ${s.lastSpots} matched. Returned ${formatChips(returned)} chips (${net >= 0 ? "+" : ""}${formatChips(net)}).`;
    s.tone = net > 0 ? "win" : "neutral";
    if (net > 0) burst(s.particles, 390, 330, "#ffe08a", 36, 240);
  } else {
    s.message = `${matches} of ${s.lastSpots} matched. No payout this round.`;
    s.tone = "lose";
  }
  if (s.bankroll < BETS[0]) finish(s, "The bankroll reached 0 chips.");
  else if (s.rounds >= MAX_ROUNDS) finish(s, `All ${MAX_ROUNDS} rounds are complete.`);
}

function changeBet(s: State, delta: number): void {
  if (s.phase === "drawing") return;
  s.betIndex = Math.max(0, Math.min(BETS.length - 1, s.betIndex + delta));
  s.message = `Bet set to ${bet(s)} chips.`;
}

function click(s: State, x: number, y: number): void {
  if (s.status !== "playing") return;
  for (const b of BUTTONS) {
    if (!inside(b, x, y)) continue;
    if (b.id === "cash") {
      if (s.phase === "drawing") {
        s.message = "Wait for the draw to finish before cashing out.";
        return;
      }
      finish(s, "You cashed out.");
      return;
    }
    if (s.phase === "drawing") return;
    if (b.id === "quick") quickPick(s);
    else if (b.id === "clear") clearPicks(s);
    else if (b.id === "betdown") changeBet(s, -1);
    else if (b.id === "betup") changeBet(s, 1);
    else if (b.id === "draw") startDraw(s);
    return;
  }
  if (s.phase === "drawing") return;
  for (let n = 1; n <= 80; n++) {
    if (inside(cellRect(n), x, y)) {
      togglePick(s, n);
      return;
    }
  }
}

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  updateParticles(s.particles, dt);
  s.ballPop = Math.max(0, s.ballPop - dt * 4);
  if (s.status !== "playing") return;
  if (s.phase !== "drawing" && s.bankroll < BETS[0]) {
    finish(s, "The bankroll reached 0 chips.");
    return;
  }
  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);
  if (s.phase !== "drawing") {
    if (input.pressed("space") || input.pressed("enter")) startDraw(s);
    if (input.pressed("q")) quickPick(s);
    if (input.pressed("c")) clearPicks(s);
    if (input.pressed("x")) finish(s, "You cashed out.");
    if (input.pressed("up")) changeBet(s, 1);
    if (input.pressed("down")) changeBet(s, -1);
  } else {
    s.drawT += dt;
    const interval = 0.16;
    const target = Math.min(DRAW_COUNT, Math.floor(s.drawT / interval));
    if (target > s.revealed) {
      const newly = s.drawn.slice(s.revealed, target);
      s.revealed = target;
      s.ballPop = 1;
      if (newly.some((n) => s.picks.includes(n))) {
        const n = newly.find((v) => s.picks.includes(v))!;
        const r = cellRect(n);
        burst(s.particles, r.x + r.w / 2, r.y + r.h / 2, "#86efac", 10, 120);
      }
    }
    if (s.revealed >= DRAW_COUNT && s.drawT >= DRAW_COUNT * interval + 0.35) settle(s);
  }
}

function drawBoard(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawPanel(
    ctx,
    { x: BOARD_X - 14, y: BOARD_Y - 34, w: COLS * (CELL_W + GAP) - GAP + 28, h: 8 * (CELL_H + GAP) - GAP + 48 },
    "rgba(3, 32, 18, 0.5)",
    "rgba(232,197,106,0.6)",
    14
  );
  text(ctx, `YOUR CARD  •  ${s.picks.length}/${MAX_PICKS} PICKED`, BOARD_X, BOARD_Y - 17, 13, GOLD, "left", 800);
  const revealed = new Set(s.drawn.slice(0, s.revealed));
  for (let n = 1; n <= 80; n++) {
    const r = cellRect(n);
    const picked = s.picks.includes(n);
    const drawn = revealed.has(n);
    const hit = picked && drawn;
    const hover = inside(r, s.pointerX, s.pointerY) && s.phase !== "drawing" && s.status === "playing";

    let fill = "rgba(255,255,255,0.07)";
    if (picked) fill = "#b8860b";
    if (drawn && !picked) fill = "#1e4f8a";
    if (hit) fill = "#16a34a";
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, fill);
    g.addColorStop(1, fill);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    if (hit) {
      ctx.fillStyle = `rgba(255, 240, 160, ${0.12 + Math.sin(time * 6) * 0.08})`;
      ctx.fill();
    }
    if (hover) {
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fill();
    }
    ctx.strokeStyle = hit ? "#fef08a" : picked ? "#ffe7a0" : drawn ? "#93c5fd" : "rgba(232,197,106,0.4)";
    ctx.lineWidth = hit || picked ? 2.5 : 1;
    ctx.stroke();
    text(ctx, String(n), r.x + r.w / 2, r.y + r.h / 2 + 1, 21, picked || drawn ? "#ffffff" : CREAM, "center", 800);
    if (hit) {
      text(ctx, "✓", r.x + r.w - 10, r.y + 10, 11, "#fef08a", "center", 900);
    }
    if (drawn && s.drawn[s.revealed - 1] === n && s.phase === "drawing") {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(r.x - 3 - s.ballPop * 4, r.y - 3 - s.ballPop * 4, r.w + 6 + s.ballPop * 8, r.h + 6 + s.ballPop * 8, 10);
      ctx.stroke();
    }
  }
}

function drawBalls(ctx: CanvasRenderingContext2D, s: State): void {
  const x = 742;
  const y = 112;
  drawPanel(ctx, { x, y: y - 34, w: 330, h: 190 }, "rgba(3, 32, 18, 0.55)", "rgba(232,197,106,0.6)", 14);
  text(ctx, `DRAWN BALLS  ${s.revealed}/${DRAW_COUNT}`, x + 14, y - 17, 13, GOLD, "left", 800);
  for (let i = 0; i < DRAW_COUNT; i++) {
    const col = i % 10;
    const row = Math.floor(i / 10);
    const cx = x + 27 + col * 31;
    const cy = y + 30 + row * 62;
    if (i < s.revealed) {
      const n = s.drawn[i];
      const hit = s.picks.includes(n);
      const latest = i === s.revealed - 1 && s.phase === "drawing";
      const radius = 14 + (latest ? s.ballPop * 4 : 0);
      const g = ctx.createRadialGradient(cx - 5, cy - 6, 2, cx, cy, radius);
      if (hit) {
        g.addColorStop(0, "#dcfce7");
        g.addColorStop(0.5, "#22c55e");
        g.addColorStop(1, "#14532d");
      } else {
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.55, "#e7e5e4");
        g.addColorStop(1, "#a8a29e");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hit ? "#fef08a" : GOLD;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text(ctx, String(n), cx, cy + 1, 13, hit ? "#ffffff" : "#1c1917", "center", 800);
    } else {
      ctx.strokeStyle = "rgba(232,197,106,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // hopper
  const hx = x + 165;
  const hy = y + 128;
  ctx.fillStyle = "rgba(232,197,106,0.12)";
  ctx.beginPath();
  ctx.ellipse(hx, hy, 120, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  if (s.phase === "drawing") {
    for (let i = 0; i < 5; i++) {
      const a = s.drawT * 5 + i * 1.3;
      const bx = hx + Math.cos(a) * (30 + i * 14);
      const by = hy - 4 + Math.sin(a * 1.7) * 7;
      ctx.fillStyle = i % 2 ? "#f5f5f4" : "#fde68a";
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPaytable(ctx: CanvasRenderingContext2D, s: State): void {
  const box = { x: 742, y: 282, w: 330, h: 270 };
  drawPanel(ctx, box, "rgba(3, 32, 18, 0.62)", "rgba(232,197,106,0.6)", 14);
  const spots = s.phase === "drawing" || s.phase === "result" ? s.lastSpots || s.picks.length : s.picks.length;
  text(ctx, spots > 0 ? `PAYTABLE • ${spots} SPOT${spots === 1 ? "" : "S"}` : "PAYTABLE", box.x + 16, box.y + 22, 14, GOLD, "left", 800);
  text(ctx, `Return per ${bet(s)}-chip bet`, box.x + box.w - 16, box.y + 22, 11, "rgba(247,240,220,0.7)", "right", 600);

  if (spots === 0) {
    text(ctx, "Pick numbers to see their payouts.", box.x + box.w / 2, box.y + 120, 14, CREAM, "center", 600);
    return;
  }
  const table = KENO_PAYTABLE[spots];
  const rows = Object.keys(table)
    .map(Number)
    .sort((a, b) => b - a);
  text(ctx, "Matches", box.x + 30, box.y + 50, 12, GOLD, "left", 700);
  text(ctx, "Pays", box.x + 140, box.y + 50, 12, GOLD, "left", 700);
  text(ctx, "You receive", box.x + 220, box.y + 50, 12, GOLD, "left", 700);
  const currentMatches = s.drawn.slice(0, s.revealed).filter((n) => s.picks.includes(n)).length;
  rows.forEach((matches, i) => {
    const y = box.y + 76 + i * 27;
    const active = (s.phase === "result" || s.phase === "drawing") && currentMatches === matches;
    if (active) {
      ctx.fillStyle = "rgba(34, 197, 94, 0.28)";
      ctx.beginPath();
      ctx.roundRect(box.x + 10, y - 12, box.w - 20, 24, 6);
      ctx.fill();
    }
    text(ctx, `${matches}${matches === 0 ? " (catch 0)" : ""}`, box.x + 30, y, 14, CREAM, "left", 700);
    text(ctx, `${table[matches]}×`, box.x + 140, y, 14, "#ffe7a0", "left", 800);
    text(ctx, formatChips(table[matches] * bet(s)), box.x + 220, y, 14, CREAM, "left", 700);
  });
  if (rows.length < 6) {
    fitText(ctx, "Other match counts return 0.", box.x + box.w / 2, box.y + box.h - 20, box.w - 30, 12, "rgba(247,240,220,0.6)");
  }
}

function drawHistory(ctx: CanvasRenderingContext2D, s: State): void {
  if (s.history.length === 0) return;
  const label = s.history
    .slice(0, 5)
    .map((h) => `${h.matches}/${h.spots} → ${formatChips(h.returned)}`)
    .join("   ");
  void label;
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Keno", "Pick up to 10 numbers  •  20 are drawn", 760);

  drawPanel(ctx, { x: 690, y: 24, w: 250, h: 48 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 10);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 704, 40, 15, "#ffe7a0", "left", 800);
  text(ctx, `Round ${Math.min(s.rounds + (s.phase === "drawing" ? 1 : 0), MAX_ROUNDS)}/${MAX_ROUNDS}  •  Bet ${bet(s)}`, 704, 59, 12, CREAM, "left", 600);
  const cash = BUTTONS.find((b) => b.id === "cash")!;
  drawButton(ctx, { ...cash, enabled: s.status === "playing" && s.phase !== "drawing" }, inside(cash, s.pointerX, s.pointerY));

  // legend
  const legendY = 95;
  const items: [string, string][] = [
    ["#b8860b", "Picked"],
    ["#1e4f8a", "Drawn"],
    ["#16a34a", "Hit"],
  ];
  items.forEach(([color, label], i) => {
    const x = 300 + i * 82;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, legendY - 8, 16, 16, 4);
    ctx.fill();
    text(ctx, label, x + 22, legendY, 12, CREAM, "left", 600);
  });

  drawBoard(ctx, s, time);
  drawBalls(ctx, s);
  drawPaytable(ctx, s);
  drawHistory(ctx, s);
  drawBanner(ctx, s.message, 742, 560, 330, s.tone, 40);

  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    let enabled = s.status === "playing" && s.phase !== "drawing";
    if (b.id === "draw") enabled = enabled && s.picks.length > 0;
    drawButton(ctx, { ...b, enabled }, inside(b, s.pointerX, s.pointerY));
  }
  drawPanel(ctx, { x: 356, y: 590, w: 86, h: 54 }, "rgba(5, 18, 10, 0.85)", GOLD, 10);
  text(ctx, "BET", 399, 606, 10, GOLD, "center", 800);
  text(ctx, String(bet(s)), 399, 627, 21, "#ffe7a0", "center", 800);

  if (s.phase === "result" || s.phase === "drawing") {
    const matches = s.drawn.slice(0, s.revealed).filter((n) => s.picks.includes(n)).length;
    text(ctx, `Hits: ${matches}`, 650, BOARD_Y - 17, 13, "#86efac", "right", 800);
  }

  drawSparkles(ctx, s.particles);
  drawEndCard(ctx, W, H, s.status, s.bankroll, `${s.endDetail} Win the session by finishing with more than 1,000 chips.`);
}

export const keno: VideoDefinition<State> = {
  slug: "keno",
  width: W,
  height: H,
  hint: "Click up to 10 numbers, set a bet, and draw. Match drawn numbers to win. Play 15 rounds or cash out; finish above 1,000 chips to win.",
  startLabel: "Click to open the keno card",
  touchButtons: [
    { label: "Draw", key: "space" },
    { label: "Quick pick", key: "q" },
    { label: "Clear", key: "c" },
    { label: "Bet +", key: "up" },
    { label: "Bet −", key: "down" },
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
      title: s.status === "won" ? "Keno session won" : s.status === "over" ? "Keno session over" : "Keno",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "Bet", value: String(bet(s)) },
        { label: "Picked", value: `${s.picks.length}/${MAX_PICKS}` },
        { label: "Rounds", value: `${s.rounds}/${MAX_ROUNDS}` },
      ],
      message: s.message,
      summary: `Keno • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.rounds} rounds`,
    };
  },
};
