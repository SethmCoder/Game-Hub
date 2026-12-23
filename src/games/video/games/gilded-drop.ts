import {
  addPopup,
  burst,
  circle,
  clamp,
  dist,
  drawLabel,
  drawParticles,
  drawPopups,
  rand,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 720;
const H = 820;
const CHIP_R = 9;
const PEG_R = 6.5;
const LEFT = 78;
const RIGHT = 642;
const TOP = 118;
const CUP_Y = 692;
const FLOOR = 748;
const GRAVITY = 1480;
const TABLES = 3;

type Phase = "aim" | "flight" | "settle" | "clear";

interface Peg {
  x: number;
  y: number;
  gold: boolean;
  flash: number;
}

interface Bumper {
  x: number;
  y: number;
  r: number;
  spin: number;
  flash: number;
}

interface Gate {
  x: number;
  y: number;
  w: number;
  speed: number;
  phase: number;
}

interface Cup {
  x: number;
  w: number;
  value: number;
  jackpot: boolean;
  flash: number;
}

interface TableSpec {
  name: string;
  chips: number;
  target: number;
  goldEvery: number;
  bumpers: { x: number; y: number; r: number; spin: number }[];
  gates: { x: number; y: number; w: number; speed: number; phase: number }[];
  bell: { x: number; y: number };
  skip: number[];
}

interface State {
  status: VideoStatus;
  phase: Phase;
  table: number;
  tableScore: number;
  score: number;
  chips: number;
  chipsStart: number;
  target: number;
  hopperX: number;
  hopperDir: number;
  chipX: number;
  chipY: number;
  vx: number;
  vy: number;
  nudges: number;
  bellOpen: boolean;
  stuck: number;
  settle: number;
  clearTimer: number;
  banner: string;
  combo: number;
  drops: number;
  pegs: Peg[];
  bumpers: Bumper[];
  gates: Gate[];
  cups: Cup[];
  bell: { x: number; y: number; flash: number };
  trail: { x: number; y: number }[];
  particles: Particle[];
  popups: Popup[];
  shake: number;
  t: number;
  lastCup: number;
  lockBounces: number;
}

const SPECS: TableSpec[] = [
  {
    name: "Brass Lounge",
    chips: 8,
    target: 1680,
    goldEvery: 7,
    bumpers: [
      { x: 250, y: 340, r: 22, spin: 0 },
      { x: 470, y: 340, r: 22, spin: 0 },
    ],
    gates: [],
    bell: { x: 360, y: 250 },
    skip: [],
  },
  {
    name: "Card Room",
    chips: 8,
    target: 2140,
    goldEvery: 6,
    bumpers: [
      { x: 220, y: 300, r: 20, spin: 1.6 },
      { x: 500, y: 390, r: 20, spin: -1.4 },
      { x: 360, y: 470, r: 18, spin: 1.1 },
    ],
    gates: [{ x: 360, y: 560, w: 92, speed: 1.35, phase: 0 }],
    bell: { x: 300, y: 230 },
    skip: [4, 11, 19],
  },
  {
    name: "High Table",
    chips: 9,
    target: 2480,
    goldEvery: 5,
    bumpers: [
      { x: 250, y: 280, r: 18, spin: 2 },
      { x: 470, y: 280, r: 18, spin: -2 },
      { x: 360, y: 420, r: 20, spin: 1.5 },
    ],
    gates: [
      { x: 250, y: 530, w: 78, speed: 1.7, phase: 0.4 },
      { x: 470, y: 530, w: 78, speed: -1.55, phase: 1.2 },
    ],
    bell: { x: 420, y: 220 },
    skip: [2, 8, 14, 21, 27],
  },
];

const CUP_VALUES = [90, 180, 320, 0, 320, 180, 90];

function buildCups(): Cup[] {
  const span = RIGHT - LEFT;
  const w = span / CUP_VALUES.length;
  return CUP_VALUES.map((value, i) => ({
    x: LEFT + i * w,
    w,
    value,
    jackpot: i === 3,
    flash: 0,
  }));
}

function buildTable(table: number): Pick<State, "pegs" | "bumpers" | "gates" | "cups" | "bell"> {
  const spec = SPECS[table - 1];
  const pegs: Peg[] = [];
  let index = 0;
  for (let row = 0; row < 9; row++) {
    const cols = row % 2 === 0 ? 9 : 8;
    const y = 168 + row * 52;
    const spread = RIGHT - LEFT - 56;
    for (let col = 0; col < cols; col++) {
      const x = LEFT + 28 + (cols === 9 ? (col * spread) / 8 : 28 + (col * spread) / 8);
      const skip = spec.skip.includes(index);
      index += 1;
      if (skip) continue;
      if (dist(x, y, spec.bell.x, spec.bell.y) < 28) continue;
      if (spec.bumpers.some((b) => dist(x, y, b.x, b.y) < b.r + 16)) continue;
      pegs.push({ x, y, gold: index % spec.goldEvery === 0, flash: 0 });
    }
  }
  return {
    pegs,
    bumpers: spec.bumpers.map((b) => ({ ...b, flash: 0 })),
    gates: spec.gates.map((g) => ({ ...g })),
    cups: buildCups(),
    bell: { ...spec.bell, flash: 0 },
  };
}

function create(): State {
  const built = buildTable(1);
  return {
    status: "ready",
    phase: "aim",
    table: 1,
    tableScore: 0,
    score: 0,
    chips: SPECS[0].chips,
    chipsStart: SPECS[0].chips,
    target: SPECS[0].target,
    hopperX: W / 2,
    hopperDir: 1,
    chipX: W / 2,
    chipY: TOP,
    vx: 0,
    vy: 0,
    nudges: 2,
    bellOpen: false,
    stuck: 0,
    settle: 0,
    clearTimer: 0,
    banner: "",
    combo: 0,
    drops: 0,
    ...built,
    trail: [],
    particles: [],
    popups: [],
    shake: 0,
    t: 0,
    lastCup: -1,
    lockBounces: 0,
  };
}

function startTable(s: State, table: number) {
  const spec = SPECS[table - 1];
  const built = buildTable(table);
  s.table = table;
  s.tableScore = 0;
  s.chips = spec.chips;
  s.chipsStart = spec.chips;
  s.target = spec.target;
  s.phase = "aim";
  s.hopperX = W / 2;
  s.nudges = 2;
  s.bellOpen = false;
  s.combo = 0;
  s.banner = spec.name;
  s.clearTimer = 1.15;
  Object.assign(s, built);
}

function award(s: State, amount: number, x: number, y: number, label: string, color: string) {
  s.score += amount;
  s.tableScore += amount;
  addPopup(s.popups, x, y, label, color);
}

function collideCircle(s: State, cx: number, cy: number, r: number, boost: number) {
  const dx = s.chipX - cx;
  const dy = s.chipY - cy;
  const min = CHIP_R + r;
  const d = Math.hypot(dx, dy) || 0.0001;
  if (d >= min) return false;
  const nx = dx / d;
  const ny = dy / d;
  s.chipX = cx + nx * min;
  s.chipY = cy + ny * min;
  const vn = s.vx * nx + s.vy * ny;
  if (vn < 0) {
    s.vx -= 1.72 * vn * nx;
    s.vy -= 1.72 * vn * ny;
    s.vx += nx * boost;
    s.vy += ny * boost;
  }
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > 980) {
    s.vx *= 980 / speed;
    s.vy *= 980 / speed;
  }
  return true;
}

function gateOpen(gate: Gate, t: number): boolean {
  return Math.sin(t * gate.speed + gate.phase) > -0.15;
}

function stepChip(s: State, dt: number) {
  s.vy += GRAVITY * dt;
  s.vx *= 0.999;
  s.chipX += s.vx * dt;
  s.chipY += s.vy * dt;

  if (s.chipX < LEFT + CHIP_R) {
    s.chipX = LEFT + CHIP_R;
    s.vx = Math.abs(s.vx) * 0.62;
  } else if (s.chipX > RIGHT - CHIP_R) {
    s.chipX = RIGHT - CHIP_R;
    s.vx = -Math.abs(s.vx) * 0.62;
  }
  if (s.chipY < TOP - 8) {
    s.chipY = TOP - 8;
    s.vy = Math.abs(s.vy) * 0.4;
  }

  for (const peg of s.pegs) {
    if (!collideCircle(s, peg.x, peg.y, PEG_R, 18)) continue;
    peg.flash = 0.18;
    if (peg.gold) {
      peg.gold = false;
      award(s, 40, peg.x, peg.y - 12, "+40", "#fde68a");
      burst(s.particles, peg.x, peg.y, "#f6d58a", 8, 120);
    } else {
      burst(s.particles, peg.x, peg.y, "#d9ab4e", 3, 70);
    }
  }

  for (const bumper of s.bumpers) {
    const ox = bumper.spin ? Math.cos(s.t * bumper.spin) * 16 : 0;
    const oy = bumper.spin ? Math.sin(s.t * bumper.spin) * 10 : 0;
    if (!collideCircle(s, bumper.x + ox, bumper.y + oy, bumper.r, 160)) continue;
    bumper.flash = 0.2;
    award(s, 25, bumper.x, bumper.y - 18, "+25", "#fbcfe8");
    burst(s.particles, bumper.x + ox, bumper.y + oy, "#f9a8d4", 10, 160);
    s.shake = Math.max(s.shake, 0.12);
  }

  if (collideCircle(s, s.bell.x, s.bell.y, 13, 40)) {
    s.bell.flash = 0.35;
    if (!s.bellOpen) {
      s.bellOpen = true;
      award(s, 80, s.bell.x, s.bell.y - 16, "Bell!", "#fde68a");
      burst(s.particles, s.bell.x, s.bell.y, "#fff4cc", 16, 180);
      s.shake = 0.16;
    }
  }

  for (const gate of s.gates) {
    if (gateOpen(gate, s.t)) continue;
    const gx = gate.x - gate.w / 2;
    if (s.chipX + CHIP_R < gx || s.chipX - CHIP_R > gx + gate.w) continue;
    if (Math.abs(s.chipY - gate.y) > CHIP_R + 7) continue;
    s.chipY = s.chipY < gate.y ? gate.y - CHIP_R - 7 : gate.y + CHIP_R + 7;
    s.vy = -s.vy * 0.45;
    s.vx += (s.chipX < gate.x ? -1 : 1) * 40;
  }

  const speed = Math.hypot(s.vx, s.vy);
  if (speed < 16 && s.chipY < CUP_Y - 8) s.stuck += dt;
  else s.stuck = 0;
  if (s.stuck > 0.55) {
    s.vy += 120;
    s.vx += rand(-70, 70);
    s.stuck = 0;
  }

  s.trail.push({ x: s.chipX, y: s.chipY });
  if (s.trail.length > 10) s.trail.shift();

  if (s.chipY >= CUP_Y) land(s);
}

function land(s: State) {
  const cups = s.cups;
  let index = cups.findIndex((cup) => s.chipX >= cup.x && s.chipX < cup.x + cup.w);
  if (index < 0) index = s.chipX < cups[0].x ? 0 : cups.length - 1;
  const cup = cups[index];
  cup.flash = 0.4;
  s.chipX = cup.x + cup.w / 2;
  s.chipY = CUP_Y + 18;
  s.vx = 0;
  s.vy = 0;
  s.lastCup = index;

  if (cup.jackpot && !s.bellOpen) {
    s.lockBounces += 1;
    if (s.lockBounces < 3) {
      const side = s.chipX < W / 2 ? 1 : -1;
      s.chipY = CUP_Y - 16;
      s.vy = -280;
      s.vx = side * 220;
      addPopup(s.popups, cup.x + cup.w / 2, CUP_Y - 24, "Locked", "#fca5a5");
      return;
    }
    award(s, 40, s.chipX, CUP_Y - 28, "+40", "#f5f0e6");
    s.chips -= 1;
    s.drops += 1;
    s.combo = 0;
    s.phase = "settle";
    s.settle = 0.7;
    return;
  }

  let value = cup.jackpot ? 640 : cup.value;
  if (value >= 180) s.combo += 1;
  else s.combo = 0;
  const mult = s.combo >= 2 ? 2 : 1;
  value *= mult;
  award(s, value, s.chipX, CUP_Y - 28, mult > 1 ? `+${value}` : `+${value}`, cup.jackpot ? "#fde68a" : "#f5f0e6");
  burst(s.particles, s.chipX, CUP_Y, cup.jackpot ? "#fde68a" : "#d9ab4e", cup.jackpot ? 22 : 10, 180);
  if (cup.jackpot) s.shake = 0.28;
  s.chips -= 1;
  s.drops += 1;
  s.phase = "settle";
  s.settle = 0.7;
}

function finishDropCheck(s: State) {
  if (s.tableScore >= s.target) {
    const leftover = s.chips * 70;
    if (leftover > 0) award(s, leftover, W / 2, 360, `Spare chips +${leftover}`, "#fde68a");
    if (s.table >= TABLES) {
      s.status = "won";
      s.banner = "Tables cleared";
      return;
    }
    s.phase = "clear";
    s.clearTimer = 1.35;
    s.banner = `${SPECS[s.table - 1].name} cleared`;
    return;
  }
  if (s.chips <= 0) {
    s.status = "over";
    s.banner = "Short of the mark";
    return;
  }
  s.phase = "aim";
  s.nudges = 2;
  s.bellOpen = false;
  s.trail = [];
}

function dropChip(s: State) {
  if (s.phase !== "aim" || s.chips <= 0 || s.clearTimer > 0) return;
  s.phase = "flight";
  s.chipX = s.hopperX;
  s.chipY = TOP;
  s.vx = rand(-36, 36);
  s.vy = 40;
  s.nudges = 2;
  s.bellOpen = false;
  s.stuck = 0;
  s.lockBounces = 0;
  s.trail = [];
}

function nudge(s: State, dir: number) {
  if (s.phase !== "flight" || s.nudges <= 0) return;
  s.nudges -= 1;
  s.vx += dir * 150;
  burst(s.particles, s.chipX, s.chipY, "#f6d58a", 5, 90);
}

function update(s: State, input: { down: (key: string) => boolean; pressed: (key: string) => boolean; pointer: { x: number; down: boolean; released: boolean; startedGame?: boolean } }, dt: number) {
  s.t += dt;
  s.shake = Math.max(0, s.shake - dt);
  s.clearTimer = Math.max(0, s.clearTimer - dt);
  for (const peg of s.pegs) peg.flash = Math.max(0, peg.flash - dt);
  for (const bumper of s.bumpers) bumper.flash = Math.max(0, bumper.flash - dt);
  for (const cup of s.cups) cup.flash = Math.max(0, cup.flash - dt);
  s.bell.flash = Math.max(0, s.bell.flash - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  if (s.status !== "playing") {
    if (s.status === "ready") s.hopperX = W / 2 + Math.sin(s.t * 1.3) * 90;
    return;
  }

  if (s.phase === "clear") {
    if (s.clearTimer <= 0) startTable(s, s.table + 1);
    return;
  }

  if (s.phase === "settle") {
    s.settle -= dt;
    if (s.settle <= 0) finishDropCheck(s);
    return;
  }

  const left = input.pressed("left") || input.pressed("a");
  const right = input.pressed("right") || input.pressed("d");

  if (s.phase === "aim") {
    if (input.pointer.down && !input.pointer.startedGame) {
      s.hopperX = clamp(input.pointer.x, LEFT + 24, RIGHT - 24);
    } else {
      const steer = (input.down("right") || input.down("d") ? 1 : 0) - (input.down("left") || input.down("a") ? 1 : 0);
      if (steer !== 0) s.hopperX = clamp(s.hopperX + steer * 280 * dt, LEFT + 24, RIGHT - 24);
      else {
        s.hopperX += s.hopperDir * 120 * dt;
        if (s.hopperX > RIGHT - 36) s.hopperDir = -1;
        if (s.hopperX < LEFT + 36) s.hopperDir = 1;
      }
    }
    if (input.pressed("space") || input.pressed("enter") || (input.pointer.released && !input.pointer.startedGame)) {
      dropChip(s);
    }
    return;
  }

  if (left) nudge(s, -1);
  if (right) nudge(s, 1);

  const steps = 3;
  for (let i = 0; i < steps; i++) {
    if (s.phase !== "flight") break;
    stepChip(s, dt / steps);
  }
}

function drawChip(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r);
  g.addColorStop(0, "#fff6d8");
  g.addColorStop(0.45, "#e2b85e");
  g.addColorStop(1, "#8a5a1e");
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = "#fff1c2";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#5c3b12";
  circle(ctx, x, y, r * 0.38);
  ctx.fill();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  const shakeX = s.shake > 0 ? Math.sin(time * 60) * s.shake * 10 : 0;
  const shakeY = s.shake > 0 ? Math.cos(time * 52) * s.shake * 8 : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#2a1a10"],
    [0.45, "#1a120c"],
    [1, "#0c0908"],
  ]);
  ctx.fillRect(-8, -8, W + 16, H + 16);

  ctx.fillStyle = "#3a2416";
  roundRect(ctx, 28, 28, W - 56, H - 48, 22);
  ctx.fill();
  ctx.fillStyle = "#24160f";
  roundRect(ctx, 48, 86, RIGHT - LEFT + 28, FLOOR - 70, 16);
  ctx.fill();

  ctx.fillStyle = verticalGradient(ctx, 96, FLOOR, [
    [0, "#f3e6c8"],
    [0.55, "#e7d3a6"],
    [1, "#d7bc86"],
  ]);
  roundRect(ctx, LEFT - 10, 104, RIGHT - LEFT + 20, FLOOR - 96, 12);
  ctx.fill();

  ctx.strokeStyle = "#8a5a2b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(LEFT, TOP - 6);
  ctx.lineTo(LEFT, CUP_Y);
  ctx.moveTo(RIGHT, TOP - 6);
  ctx.lineTo(RIGHT, CUP_Y);
  ctx.stroke();

  for (const peg of s.pegs) {
    ctx.fillStyle = peg.flash > 0 ? "#fff7d6" : peg.gold ? "#f5c451" : "#c4a46a";
    circle(ctx, peg.x, peg.y, PEG_R + (peg.gold ? 1.2 : 0));
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    circle(ctx, peg.x - 1.6, peg.y - 1.8, 1.8);
    ctx.fill();
  }

  for (const bumper of s.bumpers) {
    const ox = bumper.spin ? Math.cos(s.t * bumper.spin) * 16 : 0;
    const oy = bumper.spin ? Math.sin(s.t * bumper.spin) * 10 : 0;
    ctx.fillStyle = bumper.flash > 0 ? "#ffe4f1" : "#9d174d";
    circle(ctx, bumper.x + ox, bumper.y + oy, bumper.r);
    ctx.fill();
    ctx.strokeStyle = "#f9a8d4";
    ctx.lineWidth = 3;
    ctx.stroke();
    drawLabel(ctx, "♣", bumper.x + ox, bumper.y + oy + 1, 14, "#fde68a");
  }

  ctx.save();
  ctx.translate(s.bell.x, s.bell.y);
  ctx.fillStyle = s.bell.flash > 0 || s.bellOpen ? "#fde68a" : "#d9ab4e";
  ctx.beginPath();
  ctx.moveTo(-10, 4);
  ctx.quadraticCurveTo(-12, -10, 0, -12);
  ctx.quadraticCurveTo(12, -10, 10, 4);
  ctx.lineTo(13, 8);
  ctx.lineTo(-13, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#7c4a12";
  circle(ctx, 0, 10, 2.4);
  ctx.fill();
  ctx.restore();

  for (const gate of s.gates) {
    const open = gateOpen(gate, s.t);
    ctx.fillStyle = open ? "rgba(120, 80, 40, 0.25)" : "#7c2d12";
    roundRect(ctx, gate.x - gate.w / 2, gate.y - 6, gate.w, 12, 4);
    ctx.fill();
    if (!open) drawLabel(ctx, "GATE", gate.x, gate.y, 9, "#fde68a");
  }

  for (const cup of s.cups) {
    const locked = cup.jackpot && !s.bellOpen && s.phase === "flight";
    ctx.fillStyle = cup.flash > 0 ? "#fde68a" : cup.jackpot ? (s.bellOpen ? "#7f1d1d" : "#3f1d1d") : "#6b3f22";
    roundRect(ctx, cup.x + 4, CUP_Y, cup.w - 8, 46, 8);
    ctx.fill();
    ctx.fillStyle = cup.jackpot ? "#3b0d0d" : "#2a1810";
    roundRect(ctx, cup.x + 10, CUP_Y + 8, cup.w - 20, 28, 6);
    ctx.fill();
    drawLabel(
      ctx,
      cup.jackpot ? (s.bellOpen ? "640" : "LOCK") : String(cup.value),
      cup.x + cup.w / 2,
      CUP_Y + 22,
      13,
      cup.jackpot ? "#fde68a" : "#f5e6c8"
    );
    if (locked) {
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 2;
      ctx.strokeRect(cup.x + 8, CUP_Y + 4, cup.w - 16, 36);
    }
  }

  if (s.phase === "aim" || s.status === "ready") {
    ctx.strokeStyle = "rgba(124, 74, 18, 0.55)";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(s.hopperX, TOP + 8);
    ctx.lineTo(s.hopperX, TOP + 46);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#8a5a2b";
    roundRect(ctx, s.hopperX - 22, TOP - 28, 44, 18, 6);
    ctx.fill();
    drawChip(ctx, s.hopperX, TOP - 8, CHIP_R);
  }

  if (s.phase === "flight" || s.phase === "settle") {
    for (let i = 0; i < s.trail.length; i++) {
      const p = s.trail[i];
      ctx.globalAlpha = (i + 1) / s.trail.length / 2;
      ctx.fillStyle = "#f6d58a";
      circle(ctx, p.x, p.y, 4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawChip(ctx, s.chipX, s.chipY, CHIP_R);
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  ctx.fillStyle = "rgba(18, 12, 8, 0.82)";
  roundRect(ctx, 40, 36, W - 80, 40, 12);
  ctx.fill();
  drawLabel(ctx, SPECS[s.table - 1].name, 58, 56, 15, "#f6d58a", "left");
  drawLabel(ctx, `Table ${s.table}/${TABLES}`, 230, 56, 14, "#f5f0e6", "left");
  drawLabel(ctx, `${s.tableScore}/${s.target}`, 360, 56, 14, s.tableScore >= s.target ? "#86efac" : "#f5f0e6", "left");
  drawLabel(ctx, `Chips ${s.chips}`, 500, 56, 14, "#f5f0e6", "left");
  drawLabel(ctx, s.phase === "flight" ? `Nudge ${s.nudges}` : "Drop", 620, 56, 14, "#fde68a", "left");

  if (s.combo > 1 && s.phase !== "aim") drawLabel(ctx, "Combo ×2", W / 2, 96, 15, "#fde68a");

  if ((s.status === "playing" && s.clearTimer > 0) || s.status === "won" || s.status === "over") {
    ctx.fillStyle = "rgba(12, 8, 6, 0.55)";
    roundRect(ctx, W / 2 - 190, 300, 380, 78, 16);
    ctx.fill();
    drawLabel(ctx, s.banner || SPECS[s.table - 1].name, W / 2, 328, 26, "#fde68a");
    drawLabel(
      ctx,
      s.status === "over" ? `${s.tableScore} of ${s.target}` : "Steer, drop, and nudge the chip",
      W / 2,
      356,
      14,
      "#f5f0e6",
      "center",
      600
    );
  }

  ctx.restore();
}

export const gildedDrop: VideoDefinition<State> = {
  slug: "gilded-drop",
  width: W,
  height: H,
  hint: "Move the hopper with the arrow keys or pointer, then press Space or release to drop a brass chip. While it falls, press Left or Right to nudge it twice. Ring the bell to open the jackpot cup. Clear three tables by reaching each target before the chips run out.",
  startLabel: "Click or press Space to take the hopper",
  touchButtons: [
    { label: "←", key: "left", hold: true },
    { label: "Drop", key: "space" },
    { label: "→", key: "right", hold: true },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
    startTable(s, 1);
  },
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Tables cleared" : s.status === "over" ? "Short of the mark" : "Gilded Drop",
      message: finished
        ? s.status === "won"
          ? `All ${TABLES} tables cleared`
          : `${SPECS[s.table - 1].name} · ${s.tableScore}/${s.target}`
        : `${SPECS[s.table - 1].name} · ${s.tableScore}/${s.target}`,
      stats: [
        { label: "Table", value: `${s.table}/${TABLES}` },
        { label: "Chips", value: String(s.chips) },
        { label: "Mark", value: `${s.tableScore}/${s.target}` },
      ],
      summary:
        s.status === "won"
          ? `Gilded Drop • tables cleared • ${s.score.toLocaleString()} pts`
          : s.status === "over"
            ? `Gilded Drop • short on ${SPECS[s.table - 1].name} • ${s.score.toLocaleString()} pts`
            : `Gilded Drop • ${SPECS[s.table - 1].name} • ${s.tableScore}/${s.target}`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
