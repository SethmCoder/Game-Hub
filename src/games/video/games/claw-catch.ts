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

const W = 860;
const H = 680;
const ROUNDS = 3;
const FLOOR = 560;
const CHUTE_X = 92;

interface Prize {
  x: number;
  y: number;
  r: number;
  value: number;
  color: string;
  held: boolean;
  gone: boolean;
}

interface Spec {
  name: string;
  attempts: number;
  target: number;
  prizes: { x: number; y: number; r: number; value: number; color: string }[];
}

interface State {
  status: VideoStatus;
  round: number;
  score: number;
  roundScore: number;
  target: number;
  attempts: number;
  clawX: number;
  clawY: number;
  phase: "aim" | "drop" | "close" | "lift" | "carry" | "release";
  open: number;
  grip: Prize | null;
  prizes: Prize[];
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
}

const SPECS: Spec[] = [
  {
    name: "Candy Case",
    attempts: 6,
    target: 140,
    prizes: [
      { x: 220, y: 500, r: 22, value: 20, color: "#f472b6" },
      { x: 310, y: 512, r: 18, value: 15, color: "#60a5fa" },
      { x: 400, y: 496, r: 26, value: 30, color: "#fbbf24" },
      { x: 500, y: 510, r: 20, value: 25, color: "#34d399" },
      { x: 590, y: 498, r: 24, value: 35, color: "#fb7185" },
      { x: 680, y: 514, r: 16, value: 40, color: "#c084fc" },
    ],
  },
  {
    name: "Toy Shelf",
    attempts: 6,
    target: 190,
    prizes: [
      { x: 200, y: 508, r: 18, value: 20, color: "#38bdf8" },
      { x: 280, y: 492, r: 28, value: 25, color: "#f59e0b" },
      { x: 370, y: 516, r: 16, value: 45, color: "#e879f9" },
      { x: 460, y: 500, r: 22, value: 30, color: "#4ade80" },
      { x: 545, y: 490, r: 26, value: 35, color: "#f87171" },
      { x: 640, y: 512, r: 18, value: 40, color: "#a78bfa" },
      { x: 720, y: 498, r: 20, value: 50, color: "#fde68a" },
    ],
  },
  {
    name: "Prize Vault",
    attempts: 7,
    target: 250,
    prizes: [
      { x: 210, y: 500, r: 20, value: 25, color: "#67e8f9" },
      { x: 290, y: 514, r: 16, value: 40, color: "#fda4af" },
      { x: 365, y: 488, r: 30, value: 30, color: "#fbbf24" },
      { x: 455, y: 510, r: 18, value: 55, color: "#c4b5fd" },
      { x: 535, y: 496, r: 24, value: 35, color: "#86efac" },
      { x: 620, y: 508, r: 20, value: 45, color: "#fdba74" },
      { x: 705, y: 492, r: 22, value: 60, color: "#f0abfc" },
    ],
  },
];

function loadRound(s: State, round: number): void {
  const spec = SPECS[round - 1];
  s.round = round;
  s.roundScore = 0;
  s.target = spec.target;
  s.attempts = spec.attempts;
  s.prizes = spec.prizes.map((p) => ({ ...p, held: false, gone: false }));
  s.clawX = 420;
  s.clawY = 120;
  s.phase = "aim";
  s.open = 1;
  s.grip = null;
  s.banner = spec.name;
  s.bannerT = 1.3;
}

function create(): State {
  const s: State = {
    status: "ready",
    round: 1,
    score: 0,
    roundScore: 0,
    target: 0,
    attempts: 0,
    clawX: 420,
    clawY: 120,
    phase: "aim",
    open: 1,
    grip: null,
    prizes: [],
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
  };
  loadRound(s, 1);
  return s;
}

function finishRound(s: State): void {
  if (s.roundScore >= s.target) {
    if (s.round >= ROUNDS) {
      s.status = "won";
      s.banner = "Case cleared";
      s.bannerT = 99;
      return;
    }
    loadRound(s, s.round + 1);
    return;
  }
  if (s.attempts <= 0) {
    s.status = "over";
    s.banner = "Out of tries";
    s.bannerT = 99;
  }
}

function nearestPrize(s: State): Prize | null {
  let best: Prize | null = null;
  let bestD = 999;
  for (const prize of s.prizes) {
    if (prize.gone || prize.held) continue;
    const d = dist(s.clawX, s.clawY + 18, prize.x, prize.y);
    if (d < bestD) {
      bestD = d;
      best = prize;
    }
  }
  return bestD < 46 ? best : null;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean; pointer: { x: number; y: number; released: boolean } }, dt: number): void {
  if (s.status !== "playing") return;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  if (s.phase === "aim") {
    if (input.pointer.x > 40) s.clawX = clamp(input.pointer.x, 150, W - 70);
    if (input.down("left") || input.down("a")) s.clawX -= 220 * dt;
    if (input.down("right") || input.down("d")) s.clawX += 220 * dt;
    s.clawX = clamp(s.clawX, 150, W - 70);
    if (input.pressed("space") || input.pointer.released) {
      s.phase = "drop";
      s.attempts -= 1;
    }
  } else if (s.phase === "drop") {
    s.clawY += 260 * dt;
    s.open = 1;
    const hit = nearestPrize(s);
    if (s.clawY >= FLOOR - 36 || (hit && s.clawY + 18 >= hit.y - hit.r)) {
      s.phase = "close";
    }
  } else if (s.phase === "close") {
    s.open = Math.max(0, s.open - dt * 3.2);
    if (s.open <= 0) {
      const hit = nearestPrize(s);
      if (hit && Math.abs(hit.x - s.clawX) < hit.r + 8) {
        const chance = clamp(1 - Math.abs(hit.x - s.clawX) / (hit.r + 10), 0.25, 0.96);
        if (Math.random() < chance) {
          hit.held = true;
          s.grip = hit;
        }
      }
      s.phase = "lift";
    }
  } else if (s.phase === "lift") {
    s.clawY -= 240 * dt;
    if (s.grip) {
      s.grip.x = s.clawX;
      s.grip.y = s.clawY + 34;
    } else if (Math.random() < dt * 0.4) {
      s.open = Math.min(1, s.open + dt);
    }
    if (s.clawY <= 120) {
      s.clawY = 120;
      s.phase = s.grip ? "carry" : "aim";
      if (!s.grip) {
        addPopup(s.popups, s.clawX, 150, "Slipped", "#fca5a5");
        finishRound(s);
      }
    }
  } else if (s.phase === "carry") {
    s.clawX -= 260 * dt;
    if (s.grip) {
      s.grip.x = s.clawX;
      s.grip.y = s.clawY + 34;
    }
    if (input.down("right") || input.down("d")) s.clawX += 80 * dt;
    if (s.clawX <= CHUTE_X + 20 || input.pressed("space")) s.phase = "release";
  } else if (s.phase === "release") {
    s.open = Math.min(1, s.open + dt * 4);
    if (s.grip) {
      s.grip.y += 320 * dt;
      if (s.grip.y > 210 && s.clawX < 150) {
        const prize = s.grip;
        prize.gone = true;
        prize.held = false;
        s.roundScore += prize.value;
        s.score += prize.value;
        burst(s.particles, CHUTE_X, 200, prize.color, 16, 180);
        addPopup(s.popups, CHUTE_X + 30, 180, `+${prize.value}`, "#fde68a");
        s.grip = null;
      } else if (s.grip.y > FLOOR - s.grip.r) {
        s.grip.held = false;
        s.grip.y = FLOOR - s.grip.r;
        s.grip = null;
        addPopup(s.popups, s.clawX, 200, "Dropped", "#fca5a5");
      }
    }
    if (!s.grip && s.open >= 1) {
      s.phase = "aim";
      s.clawX = 420;
      finishRound(s);
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1b2438"],
    [1, "#0b1018"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#243044";
  roundRect(ctx, 36, 70, W - 72, 560, 18);
  ctx.fill();
  ctx.strokeStyle = "#d9ab4e";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = "rgba(125, 211, 252, 0.08)";
  ctx.fillRect(56, 90, W - 112, 500);

  ctx.fillStyle = "#111827";
  roundRect(ctx, 58, 150, 78, 390, 12);
  ctx.fill();
  ctx.fillStyle = "#f0c975";
  ctx.fillRect(70, 168, 54, 10);
  drawLabel(ctx, "Chute", 97, 200, 13, "#fde68a");

  ctx.fillStyle = "#3f2a1c";
  ctx.fillRect(56, FLOOR, W - 112, 50);

  for (const prize of s.prizes) {
    if (prize.gone) continue;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(prize.x, prize.y + prize.r * 0.7, prize.r * 0.8, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(prize.x - 6, prize.y - 6, 3, prize.x, prize.y, prize.r);
    g.addColorStop(0, "#fff7ed");
    g.addColorStop(0.35, prize.color);
    g.addColorStop(1, "#1f130c");
    ctx.fillStyle = g;
    circle(ctx, prize.x, prize.y, prize.r);
    ctx.fill();
    drawLabel(ctx, String(prize.value), prize.x, prize.y, 12, "#1c1208");
  }

  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(s.clawX, 88);
  ctx.lineTo(s.clawX, s.clawY);
  ctx.stroke();
  ctx.fillStyle = "#94a3b8";
  roundRect(ctx, s.clawX - 16, s.clawY - 10, 32, 16, 4);
  ctx.fill();
  const spread = 10 + s.open * 16;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s.clawX, s.clawY + 6);
  ctx.lineTo(s.clawX - spread, s.clawY + 28);
  ctx.moveTo(s.clawX, s.clawY + 6);
  ctx.lineTo(s.clawX + spread, s.clawY + 28);
  ctx.stroke();

  drawLabel(ctx, SPECS[s.round - 1].name, 56, 42, 22, "#f6e7c1", "left");
  drawLabel(ctx, `Round ${s.round}/${ROUNDS}`, W - 40, 42, 16, "#c4b5a0", "right");

  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(8, 12, 20, 0.75)";
    roundRect(ctx, W / 2 - 140, 96, 280, 36, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 114, 16, "#fde68a");
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  void rand;
}

export const clawCatch: VideoDefinition<State> = {
  slug: "claw-catch",
  width: W,
  height: H,
  hint: "Move the claw with the pointer or arrow keys. Press Space to drop. A centered grab holds the prize. Carry it to the left chute, or press Space to release.",
  startLabel: "Click or press Space to take the claw",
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
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Case cleared" : s.status === "over" ? "Out of tries" : "Claw Catch",
      message: s.status === "playing" ? `${SPECS[s.round - 1].name} · ${s.roundScore}/${s.target}` : s.banner,
      stats: [
        { label: "Round", value: `${s.round}/${ROUNDS}` },
        { label: "Score", value: `${s.roundScore}/${s.target}` },
        { label: "Tries", value: String(s.attempts) },
      ],
    };
  },
};
