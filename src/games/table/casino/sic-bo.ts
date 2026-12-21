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
  drawBanner,
  drawButton,
  drawChipSelector,
  drawChipStack,
  drawDie,
  drawEndCard,
  drawFelt,
  drawPanel,
  drawSparkles,
  drawTitle,
  endedStatus,
  fitText,
  formatChips,
  inside,
  rollDie,
  sessionOutcome,
  text,
  type Rect,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_ROUNDS = 15;

interface SicBoBet {
  id: string;
  label: string;
  sub: string;
  rect: Rect;
  /** Returns profit odds for the roll, or -1 when the bet loses. */
  odds: (dice: number[]) => number;
  fill?: string;
}

function countOf(dice: number[], n: number): number {
  return dice.filter((d) => d === n).length;
}

function isTriple(dice: number[]): boolean {
  return dice[0] === dice[1] && dice[1] === dice[2];
}

export const TOTAL_ODDS: Record<number, number> = {
  4: 60,
  5: 30,
  6: 17,
  7: 12,
  8: 8,
  9: 6,
  10: 6,
  11: 6,
  12: 6,
  13: 8,
  14: 12,
  15: 17,
  16: 30,
  17: 60,
};

function buildBets(): SicBoBet[] {
  const bets: SicBoBet[] = [];
  const left = 40;
  const top = 112;
  const width = 760;

  // Small / big and any triple
  const third = width / 3;
  bets.push({
    id: "small",
    label: "SMALL",
    sub: "4–10  •  1:1  •  loses on triples",
    rect: { x: left, y: top, w: third, h: 64 },
    odds: (d) => {
      const t = d[0] + d[1] + d[2];
      return !isTriple(d) && t >= 4 && t <= 10 ? 1 : -1;
    },
    fill: "rgba(30, 64, 175, 0.55)",
  });
  bets.push({
    id: "anytriple",
    label: "ANY TRIPLE",
    sub: "30:1",
    rect: { x: left + third, y: top, w: third, h: 64 },
    odds: (d) => (isTriple(d) ? 30 : -1),
    fill: "rgba(21, 94, 55, 0.7)",
  });
  bets.push({
    id: "big",
    label: "BIG",
    sub: "11–17  •  1:1  •  loses on triples",
    rect: { x: left + third * 2, y: top, w: third, h: 64 },
    odds: (d) => {
      const t = d[0] + d[1] + d[2];
      return !isTriple(d) && t >= 11 && t <= 17 ? 1 : -1;
    },
    fill: "rgba(153, 27, 27, 0.55)",
  });

  // Specific triples
  const tw = width / 6;
  for (let n = 1; n <= 6; n++) {
    bets.push({
      id: `triple:${n}`,
      label: `${n} ${n} ${n}`,
      sub: "180:1",
      rect: { x: left + (n - 1) * tw, y: top + 70, w: tw, h: 58 },
      odds: (d) => (d.every((v) => v === n) ? 180 : -1),
    });
  }

  // Doubles
  for (let n = 1; n <= 6; n++) {
    bets.push({
      id: `double:${n}`,
      label: `${n} ${n}`,
      sub: "Double 10:1",
      rect: { x: left + (n - 1) * tw, y: top + 134, w: tw, h: 54 },
      odds: (d) => (countOf(d, n) >= 2 ? 10 : -1),
    });
  }

  // Totals
  const totals = Object.keys(TOTAL_ODDS).map(Number);
  const totalW = width / totals.length;
  totals.forEach((t, i) => {
    bets.push({
      id: `total:${t}`,
      label: String(t),
      sub: `${TOTAL_ODDS[t]}:1`,
      rect: { x: left + i * totalW, y: top + 194, w: totalW, h: 62 },
      odds: (d) => (d[0] + d[1] + d[2] === t ? TOTAL_ODDS[t] : -1),
    });
  });

  // Two-dice combinations
  const combos: [number, number][] = [];
  for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) combos.push([a, b]);
  const comboW = width / combos.length;
  combos.forEach(([a, b], i) => {
    bets.push({
      id: `combo:${a}-${b}`,
      label: `${a}·${b}`,
      sub: "6:1",
      rect: { x: left + i * comboW, y: top + 262, w: comboW, h: 56 },
      odds: (d) => (d.includes(a) && d.includes(b) ? 6 : -1),
    });
  });

  // Single numbers
  for (let n = 1; n <= 6; n++) {
    bets.push({
      id: `single:${n}`,
      label: String(n),
      sub: "1 / 2 / 3 : 1",
      rect: { x: left + (n - 1) * tw, y: top + 324, w: tw, h: 84 },
      odds: (d) => {
        const c = countOf(d, n);
        return c > 0 ? c : -1;
      },
    });
  }
  return bets;
}

const BETS = buildBets();
const BET_BY_ID = new Map(BETS.map((b) => [b.id, b]));

/** Total returned, including stake, for a winning bet. Losing bets return 0. */
export function sicBoReturn(id: string, stake: number, dice: number[]): number {
  const bet = BET_BY_ID.get(id);
  if (!bet) return 0;
  const odds = bet.odds(dice);
  if (odds < 0) return 0;
  return stake * (odds + 1);
}

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  bets: Record<string, number>;
  previous: Record<string, number>;
  undoStack: { id: string; amount: number }[];
  phase: "betting" | "rolling" | "result";
  rollT: number;
  dice: [number, number, number];
  nextDice: [number, number, number];
  rounds: number;
  history: [number, number, number][];
  message: string;
  tone: "neutral" | "win" | "lose";
  resultTimer: number;
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  lastNet: number;
  winning: Set<string>;
}

const CHIPS = chipSelectorLayout(32, 612, 46, 7);

const BUTTONS: UiButton[] = [
  { id: "roll", label: "Roll dice", sub: "Space", x: 840, y: 604, w: 130, h: 54, tone: "green" },
  { id: "undo", label: "Undo", sub: "U", x: 640, y: 604, w: 80, h: 54, tone: "dark" },
  { id: "clear", label: "Clear", sub: "C", x: 728, y: 604, w: 80, h: 54, tone: "dark" },
  { id: "repeat", label: "Repeat", sub: "R", x: 978, y: 604, w: 96, h: 54, tone: "dark" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 26, w: 120, h: 44, tone: "red" },
];

function onTable(s: State): number {
  return Object.values(s.bets).reduce((sum, v) => sum + v, 0);
}

function wealth(s: State): number {
  return s.bankroll + onTable(s);
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 10,
    bets: {},
    previous: {},
    undoStack: [],
    phase: "betting",
    rollT: 0,
    dice: [1, 3, 5],
    nextDice: [1, 3, 5],
    rounds: 0,
    history: [],
    message: "Choose a chip and click betting areas. Then roll the three dice.",
    tone: "neutral",
    resultTimer: 0,
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    lastNet: 0,
    winning: new Set(),
  };
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  if (s.phase !== "rolling") {
    s.bankroll += onTable(s);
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
}

function place(s: State, id: string): void {
  if (s.bankroll < s.chip) {
    s.message = "Not enough chips for that chip. Choose a smaller chip.";
    s.tone = "lose";
    return;
  }
  s.bankroll -= s.chip;
  s.bets[id] = (s.bets[id] ?? 0) + s.chip;
  s.undoStack.push({ id, amount: s.chip });
  const bet = BET_BY_ID.get(id)!;
  s.message = `${bet.label}: ${formatChips(s.bets[id])} chips • ${bet.sub}`;
  s.tone = "neutral";
  s.winning = new Set();
}

function undo(s: State): void {
  const last = s.undoStack.pop();
  if (!last) {
    s.message = "Nothing to undo.";
    return;
  }
  s.bets[last.id] -= last.amount;
  if (s.bets[last.id] <= 0) delete s.bets[last.id];
  s.bankroll += last.amount;
  s.message = "Last chip returned.";
}

function clear(s: State): void {
  const amount = onTable(s);
  s.bankroll += amount;
  s.bets = {};
  s.undoStack = [];
  s.message = amount ? `Cleared ${formatChips(amount)} chips.` : "No bets to clear.";
}

function repeat(s: State): void {
  const entries = Object.entries(s.previous);
  const cost = entries.reduce((sum, [, v]) => sum + v, 0);
  if (!entries.length) {
    s.message = "No previous bets to repeat.";
    return;
  }
  if (onTable(s) > 0) {
    s.message = "Clear current bets before repeating.";
    return;
  }
  if (cost > s.bankroll) {
    s.message = "Not enough chips to repeat the previous bets.";
    s.tone = "lose";
    return;
  }
  for (const [id, amount] of entries) {
    s.bets[id] = amount;
    s.undoStack.push({ id, amount });
  }
  s.bankroll -= cost;
  s.message = `Repeated ${formatChips(cost)} chips of bets.`;
  s.tone = "neutral";
}

function startRoll(s: State): void {
  if (s.phase === "rolling") return;
  if (onTable(s) <= 0) {
    s.message = "Place at least one bet before rolling.";
    s.tone = "lose";
    return;
  }
  s.previous = { ...s.bets };
  s.nextDice = [rollDie(), rollDie(), rollDie()];
  s.phase = "rolling";
  s.rollT = 0;
  s.winning = new Set();
  s.undoStack = [];
  s.message = "Shaking the dice…";
  s.tone = "neutral";
}

function settle(s: State): void {
  s.dice = [...s.nextDice];
  const dice = s.dice;
  const staked = onTable(s);
  let returned = 0;
  const winners: string[] = [];
  s.winning = new Set();
  for (const bet of BETS) {
    if (bet.odds(dice) >= 0) s.winning.add(bet.id);
  }
  for (const [id, amount] of Object.entries(s.bets)) {
    const payout = sicBoReturn(id, amount, dice);
    returned += payout;
    if (payout > 0) winners.push(BET_BY_ID.get(id)?.label ?? id);
  }
  s.bankroll += returned;
  s.bets = {};
  s.lastNet = returned - staked;
  s.rounds += 1;
  s.history.unshift([...dice]);
  if (s.history.length > 10) s.history.length = 10;
  s.phase = "result";
  s.resultTimer = 1.5;
  const total = dice[0] + dice[1] + dice[2];
  const kind = isTriple(dice) ? "triple" : total <= 10 ? "small" : "big";
  const wonText = winners.length ? ` Winning bets: ${winners.slice(0, 4).join(", ")}${winners.length > 4 ? "…" : ""}.` : "";
  s.message = `Dice ${dice.join(" - ")} • total ${total} (${kind}).${wonText} Net ${s.lastNet >= 0 ? "+" : ""}${formatChips(s.lastNet)}.`;
  s.tone = s.lastNet > 0 ? "win" : s.lastNet < 0 ? "lose" : "neutral";
  if (s.lastNet > 0) burst(s.particles, 950, 200, "#ffe08a", 30, 220);

  if (s.bankroll <= 0) finish(s, "The bankroll reached 0 chips.");
  else if (s.rounds >= MAX_ROUNDS) finish(s, `All ${MAX_ROUNDS} rolls are complete.`);
}

function click(s: State, x: number, y: number): void {
  if (s.status !== "playing") return;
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
      if (s.phase === "rolling") {
        s.message = "Wait for the dice to stop before cashing out.";
        return;
      }
      finish(s, "You cashed out.");
      return;
    }
    if (s.phase === "rolling") return;
    if (b.id === "roll") startRoll(s);
    else if (b.id === "undo") undo(s);
    else if (b.id === "clear") clear(s);
    else if (b.id === "repeat") repeat(s);
    return;
  }
  if (s.phase === "rolling") return;
  for (const bet of BETS) {
    if (inside(bet.rect, x, y)) {
      if (s.phase === "result") s.phase = "betting";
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
  if (s.phase !== "rolling" && wealth(s) < 1) {
    finish(s, "The bankroll reached 0 chips.");
    return;
  }
  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);
  if (s.phase !== "rolling") {
    if (input.pressed("space") || input.pressed("enter")) startRoll(s);
    if (input.pressed("u")) undo(s);
    if (input.pressed("c")) clear(s);
    if (input.pressed("r")) repeat(s);
    if (input.pressed("x")) finish(s, "You cashed out.");
    if (s.phase === "result") {
      s.resultTimer -= dt;
      if (s.resultTimer <= 0) s.phase = "betting";
    }
  } else {
    s.rollT += dt;
    if (s.rollT < 1.4) {
      if (Math.floor(s.rollT * 15) !== Math.floor((s.rollT - dt) * 15)) {
        s.dice = [rollDie(), rollDie(), rollDie()];
      }
    } else {
      settle(s);
    }
  }
}

function drawMiniDie(ctx: CanvasRenderingContext2D, x: number, y: number, value: number, size: number): void {
  drawDie(ctx, x, y, size, value);
}

function drawLayout(ctx: CanvasRenderingContext2D, s: State): void {
  drawPanel(ctx, { x: 28, y: 96, w: 784, h: 436 }, "rgba(2, 34, 18, 0.35)", "rgba(232,197,106,0.55)", 14);
  for (const bet of BETS) {
    const r = bet.rect;
    const hover = inside(r, s.pointerX, s.pointerY) && s.phase !== "rolling" && s.status === "playing";
    const win = s.phase !== "rolling" && s.winning.has(bet.id) && s.rounds > 0;
    ctx.fillStyle = bet.fill ?? "rgba(8, 62, 36, 0.72)";
    ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    if (win) {
      ctx.fillStyle = "rgba(250, 204, 21, 0.3)";
      ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    }
    if (hover) {
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    }
    ctx.strokeStyle = win ? "#fff1a8" : "rgba(236, 214, 150, 0.8)";
    ctx.lineWidth = win ? 3 : 1.3;
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);

    const amount = s.bets[bet.id] ?? 0;
    if (bet.id.startsWith("triple:")) {
      const n = Number(bet.id.split(":")[1]);
      for (let i = 0; i < 3; i++) drawMiniDie(ctx, r.x + r.w / 2 + (i - 1) * 24, r.y + 22, n, 20);
      text(ctx, bet.sub, r.x + r.w / 2, r.y + 46, 12, "#ffe7a0", "center", 800);
    } else if (bet.id.startsWith("double:")) {
      const n = Number(bet.id.split(":")[1]);
      drawMiniDie(ctx, r.x + 24, r.y + 22, n, 22);
      drawMiniDie(ctx, r.x + 50, r.y + 22, n, 22);
      text(ctx, "10:1", r.x + r.w - 22, r.y + 22, 13, "#ffe7a0", "center", 800);
      text(ctx, "DOUBLE", r.x + r.w / 2, r.y + 44, 9, GOLD, "center", 700);
    } else if (bet.id.startsWith("combo:")) {
      const [a, b] = bet.id.split(":")[1].split("-").map(Number);
      drawMiniDie(ctx, r.x + r.w / 2 - 11, r.y + 20, a, 18);
      drawMiniDie(ctx, r.x + r.w / 2 + 11, r.y + 20, b, 18);
      text(ctx, "6:1", r.x + r.w / 2, r.y + 44, 11, "#ffe7a0", "center", 800);
    } else if (bet.id.startsWith("single:")) {
      const n = Number(bet.id.split(":")[1]);
      drawMiniDie(ctx, r.x + r.w / 2, r.y + 30, n, 38);
      text(ctx, "SINGLE", r.x + r.w / 2, r.y + 60, 10, GOLD, "center", 800);
      text(ctx, bet.sub, r.x + r.w / 2, r.y + 74, 11, "#ffe7a0", "center", 700);
    } else if (bet.id.startsWith("total:")) {
      text(ctx, bet.label, r.x + r.w / 2, r.y + 24, 22, "#ffffff", "center", 800);
      text(ctx, bet.sub, r.x + r.w / 2, r.y + 48, 12, "#ffe7a0", "center", 800);
    } else {
      text(ctx, bet.label, r.x + r.w / 2, r.y + 24, 22, "#ffffff", "center", 800, "Georgia, 'Times New Roman', serif");
      fitText(ctx, bet.sub, r.x + r.w / 2, r.y + 48, r.w - 12, 12, "#ffe7a0", "center", 700);
    }

    if (amount > 0) {
      let cx = r.x + 18;
      let cy = r.y + 17;
      let radius = 10;
      if (bet.id.startsWith("single:")) {
        cx = r.x + r.w - 20;
        cy = r.y + 22;
        radius = 12;
      } else if (bet.id === "small" || bet.id === "big" || bet.id === "anytriple") {
        cx = r.x + r.w - 24;
        cy = r.y + 20;
        radius = 12;
      } else if (bet.id.startsWith("combo:")) {
        cx = r.x + r.w / 2;
        cy = r.y + 13;
        radius = 8;
      } else if (bet.id.startsWith("total:")) {
        cx = r.x + r.w / 2;
        cy = r.y + 13;
        radius = 8;
      } else if (bet.id.startsWith("double:")) {
        cx = r.x + r.w - 17;
        cy = r.y + r.h - 14;
        radius = 9;
      } else if (bet.id.startsWith("triple:")) {
        cx = r.x + 16;
        cy = r.y + r.h - 13;
        radius = 9;
      }
      drawChipStack(ctx, cx, cy, amount, radius);
    }
  }

}

function drawDiceCup(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  const box = { x: 828, y: 96, w: 244, h: 250 };
  drawPanel(ctx, box, "rgba(48, 22, 8, 0.55)", GOLD, 16);
  text(ctx, "THREE DICE", box.x + box.w / 2, box.y + 22, 14, GOLD, "center", 800);
  const rolling = s.phase === "rolling";

  // cup
  ctx.fillStyle = "rgba(90, 20, 28, 0.85)";
  ctx.beginPath();
  ctx.ellipse(box.x + box.w / 2, box.y + 178, 100, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();

  s.dice.forEach((value, i) => {
    const baseX = box.x + 62 + i * 60;
    const jump = rolling ? Math.abs(Math.sin(s.rollT * 12 + i * 1.7)) * 34 : 0;
    const shake = rolling ? Math.sin(time * 45 + i) * 6 : 0;
    const rot = rolling ? s.rollT * (9 + i * 2) * (i % 2 ? -1 : 1) : (i - 1) * 0.12;
    drawDie(ctx, baseX + shake, box.y + 112, 54, value, rot, jump);
  });

  const total = s.dice[0] + s.dice[1] + s.dice[2];
  drawPanel(ctx, { x: box.x + 42, y: box.y + 198, w: box.w - 84, h: 38 }, "rgba(5, 18, 10, 0.88)", GOLD, 9);
  text(
    ctx,
    rolling ? "Rolling…" : `Total ${total}${isTriple(s.dice) ? " • Triple" : total <= 10 ? " • Small" : " • Big"}`,
    box.x + box.w / 2,
    box.y + 217,
    16,
    CREAM,
    "center",
    800
  );

  const hist = { x: 828, y: 358, w: 244, h: 174 };
  drawPanel(ctx, hist, "rgba(3, 28, 15, 0.65)", "rgba(232,197,106,0.55)", 14);
  text(ctx, "RECENT ROLLS", hist.x + 14, hist.y + 20, 12, GOLD, "left", 800);
  if (s.history.length === 0) text(ctx, "No rolls yet", hist.x + hist.w / 2, hist.y + 90, 13, "rgba(247,240,220,0.6)");
  s.history.forEach((roll, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = hist.x + 16 + col * 116;
    const y = hist.y + 48 + row * 25;
    const totalRoll = roll[0] + roll[1] + roll[2];
    roll.forEach((v, j) => drawMiniDie(ctx, x + 9 + j * 20, y, v, 16));
    text(ctx, `= ${totalRoll}`, x + 76, y + 1, 12, isTriple(roll) ? "#fca5a5" : CREAM, "left", 700);
  });
}

function drawRules(ctx: CanvasRenderingContext2D): void {
  const box = { x: 358, y: 604, w: 270, h: 54 };
  drawPanel(ctx, box, "rgba(3, 28, 15, 0.65)", "rgba(232,197,106,0.45)", 10);
  fitText(ctx, "Singles pay 1:1, 2:1 or 3:1 by matches", box.x + box.w / 2, box.y + 18, box.w - 12, 11, CREAM);
  fitText(ctx, "Combinations need both numbers", box.x + box.w / 2, box.y + 37, box.w - 12, 11, CREAM);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Sic Bo", "Three dice  •  totals, triples, doubles and combinations", 760);

  drawPanel(ctx, { x: 690, y: 24, w: 250, h: 48 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 10);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 704, 40, 15, "#ffe7a0", "left", 800);
  text(ctx, `On table ${formatChips(onTable(s))}  •  Roll ${Math.min(s.rounds + (s.phase === "rolling" ? 1 : 0), MAX_ROUNDS)}/${MAX_ROUNDS}`, 704, 59, 12, CREAM, "left", 600);
  const cash = BUTTONS.find((b) => b.id === "cash")!;
  drawButton(ctx, { ...cash, enabled: s.status === "playing" && s.phase !== "rolling" }, inside(cash, s.pointerX, s.pointerY));

  drawLayout(ctx, s);
  drawDiceCup(ctx, s, time);
  drawBanner(ctx, s.message, 28, 542, 1044, s.tone, 44);
  drawRules(ctx);

  text(ctx, "CHIP", 32, 602, 10, GOLD, "left", 800);
  drawChipSelector(ctx, CHIPS, s.chip, s.pointerX, s.pointerY, s.bankroll);
  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    let enabled = s.status === "playing" && s.phase !== "rolling";
    if (b.id === "roll") enabled = enabled && onTable(s) > 0;
    drawButton(ctx, { ...b, enabled }, inside(b, s.pointerX, s.pointerY));
  }

  drawSparkles(ctx, s.particles);
  drawEndCard(ctx, W, H, s.status, wealth(s), `${s.endDetail} Win the session by finishing with more than 1,000 chips.`);
}

export const sicBo: VideoDefinition<State> = {
  slug: "sic-bo",
  width: W,
  height: H,
  hint: "Pick a chip, click bets on the Sic Bo layout, and roll three dice. Play 15 rolls or cash out; finish above 1,000 chips to win.",
  startLabel: "Click to join the Sic Bo table",
  touchButtons: [
    { label: "Roll", key: "space" },
    { label: "Undo", key: "u" },
    { label: "Clear", key: "c" },
    { label: "Repeat", key: "r" },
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
      title: s.status === "won" ? "Sic Bo session won" : s.status === "over" ? "Sic Bo session over" : "Sic Bo",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "On table", value: formatChips(onTable(s)) },
        { label: "Rolls", value: `${s.rounds}/${MAX_ROUNDS}` },
        { label: "Last", value: s.rounds ? s.dice.join("-") : "—" },
      ],
      message: s.message,
      summary: `Sic Bo • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.rounds} rolls`,
    };
  },
};
