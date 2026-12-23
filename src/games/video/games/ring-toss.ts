import {
  addPopup,
  burst,
  circle,
  clamp,
  dist,
  drawLabel,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 920;
const H = 640;
const RACKS = 3;
const GRAVITY = 980;

interface Peg {
  x: number;
  y: number;
  value: number;
  gold: boolean;
}

interface Ring {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  live: boolean;
}

interface Spec {
  name: string;
  rings: number;
  target: number;
  wind: number;
  pegs: Peg[];
}

interface State {
  status: VideoStatus;
  rack: number;
  score: number;
  rackScore: number;
  rings: number;
  target: number;
  wind: number;
  aim: number;
  power: number;
  charging: boolean;
  ring: Ring | null;
  pegs: Peg[];
  caught: boolean[];
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
  t: number;
}

const SPECS: Spec[] = [
  {
    name: "Front Booth",
    rings: 8,
    target: 120,
    wind: 18,
    pegs: [
      { x: 250, y: 210, value: 20, gold: false },
      { x: 360, y: 168, value: 30, gold: false },
      { x: 470, y: 150, value: 50, gold: true },
      { x: 580, y: 168, value: 30, gold: false },
      { x: 690, y: 210, value: 20, gold: false },
    ],
  },
  {
    name: "Side Alley",
    rings: 8,
    target: 180,
    wind: 42,
    pegs: [
      { x: 230, y: 196, value: 25, gold: false },
      { x: 330, y: 150, value: 40, gold: false },
      { x: 430, y: 188, value: 35, gold: false },
      { x: 530, y: 142, value: 60, gold: true },
      { x: 640, y: 186, value: 35, gold: false },
      { x: 730, y: 214, value: 25, gold: false },
    ],
  },
  {
    name: "Prize Row",
    rings: 9,
    target: 240,
    wind: 64,
    pegs: [
      { x: 220, y: 220, value: 30, gold: false },
      { x: 310, y: 160, value: 45, gold: false },
      { x: 400, y: 200, value: 40, gold: false },
      { x: 490, y: 138, value: 80, gold: true },
      { x: 580, y: 196, value: 40, gold: false },
      { x: 670, y: 158, value: 45, gold: false },
      { x: 750, y: 222, value: 30, gold: false },
    ],
  },
];

function loadRack(s: State, rack: number): void {
  const spec = SPECS[rack - 1];
  s.rack = rack;
  s.rackScore = 0;
  s.rings = spec.rings;
  s.target = spec.target;
  s.wind = spec.wind * (Math.random() < 0.5 ? -1 : 1);
  s.pegs = spec.pegs.map((p) => ({ ...p }));
  s.caught = spec.pegs.map(() => false);
  s.ring = null;
  s.charging = false;
  s.power = 0.42;
  s.banner = spec.name;
  s.bannerT = 1.4;
}

function create(): State {
  const s: State = {
    status: "ready",
    rack: 1,
    score: 0,
    rackScore: 0,
    rings: 0,
    target: 0,
    wind: 0,
    aim: 0,
    power: 0.42,
    charging: false,
    ring: null,
    pegs: [],
    caught: [],
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
    t: 0,
  };
  loadRack(s, 1);
  return s;
}

function throwRing(s: State): void {
  if (s.ring || s.rings <= 0) return;
  const power = 520 + s.power * 280;
  const angle = -1.18 + s.aim * 0.42;
  s.ring = {
    x: 120,
    y: 500,
    vx: Math.cos(angle) * power,
    vy: Math.sin(angle) * power,
    spin: 0,
    live: true,
  };
  s.rings -= 1;
  s.charging = false;
}

function settleMiss(s: State): void {
  s.ring = null;
  addPopup(s.popups, 160, 470, "Miss", "#fca5a5");
  if (s.rings <= 0) endRack(s);
}

function land(s: State, pegIndex: number): void {
  const peg = s.pegs[pegIndex];
  const gained = s.caught[pegIndex] ? Math.round(peg.value * 0.25) : peg.value;
  s.caught[pegIndex] = true;
  s.rackScore += gained;
  s.score += gained;
  burst(s.particles, peg.x, peg.y, peg.gold ? "#f6d58d" : "#f8fafc", 14, 160);
  addPopup(s.popups, peg.x, peg.y - 28, `+${gained}`, "#fde68a");
  s.ring = null;
  if (s.rackScore >= s.target) endRack(s);
  else if (s.rings <= 0) endRack(s);
}

function endRack(s: State): void {
  if (s.rackScore >= s.target) {
    if (s.rack >= RACKS) {
      s.status = "won";
      s.banner = "All racks cleared";
      s.bannerT = 99;
      return;
    }
    loadRack(s, s.rack + 1);
    s.banner = "Rack cleared";
    s.bannerT = 1.2;
    return;
  }
  s.status = "over";
  s.banner = "Short of the mark";
  s.bannerT = 99;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean; pointer: { x: number; y: number; down: boolean; released: boolean } }, dt: number): void {
  if (s.status !== "playing") return;
  s.t += dt;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  if (input.pointer.x > 0) {
    s.aim = clamp((input.pointer.x - 280) / 420, -1, 1);
  }
  if (input.down("left") || input.down("a")) s.aim = clamp(s.aim - dt * 1.4, -1, 1);
  if (input.down("right") || input.down("d")) s.aim = clamp(s.aim + dt * 1.4, -1, 1);

  if (!s.ring) {
    if (input.down("space") || input.pointer.down) {
      s.charging = true;
      s.power = clamp(s.power + dt * 0.85, 0.15, 1);
    }
    const releasedCharge = s.charging && !input.down("space") && !input.pointer.down;
    if (releasedCharge || input.pointer.released) {
      if (s.charging || input.pointer.released) throwRing(s);
    }
    if (input.pressed("enter")) throwRing(s);
  }

  const ring = s.ring;
  if (!ring) return;
  ring.vy += GRAVITY * dt;
  ring.vx += s.wind * dt;
  ring.x += ring.vx * dt;
  ring.y += ring.vy * dt;
  ring.spin += dt * 8;

  if (ring.vy > 40) {
    for (let i = 0; i < s.pegs.length; i++) {
      const peg = s.pegs[i];
      if (dist(ring.x, ring.y, peg.x, peg.y - 8) < 22) {
        land(s, i);
        return;
      }
    }
  }
  if (ring.y > H - 36 || ring.x > W + 40 || ring.x < -40) settleMiss(s);
}

function drawBooth(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#2a1830"],
    [0.55, "#1a1224"],
    [1, "#0c0a12"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#3b2418";
  ctx.fillRect(0, 548, W, 92);
  ctx.fillStyle = "#5a3822";
  ctx.fillRect(0, 548, W, 10);

  ctx.fillStyle = "rgba(246, 211, 107, 0.08)";
  for (let i = 0; i < 18; i++) {
    circle(ctx, 40 + i * 50, 36 + (i % 3) * 8, 3);
    ctx.fill();
  }

  for (let i = 0; i < s.pegs.length; i++) {
    const peg = s.pegs[i];
    ctx.fillStyle = "#6b4428";
    ctx.fillRect(peg.x - 5, peg.y, 10, 78);
    ctx.fillStyle = peg.gold ? "#f0c14b" : "#d6d3d1";
    roundRect(ctx, peg.x - 16, peg.y - 10, 32, 16, 6);
    ctx.fill();
    if (s.caught[i]) {
      ctx.strokeStyle = peg.gold ? "#fde68a" : "#f8fafc";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(peg.x, peg.y + 18, 16, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawLabel(ctx, String(peg.value), peg.x, peg.y + 92, 13, "#f5e6c8");
  }

  drawLabel(ctx, SPECS[s.rack - 1].name, 28, 36, 22, "#f6e7c1", "left");
  drawLabel(ctx, `Rack ${s.rack}/${RACKS}`, 28, 62, 14, "#c4b5a0", "left", 600);
  const windText = s.wind === 0 ? "Calm" : s.wind > 0 ? `Wind → ${Math.abs(Math.round(s.wind))}` : `Wind ← ${Math.abs(Math.round(s.wind))}`;
  drawLabel(ctx, windText, W - 28, 40, 16, "#fde68a", "right");

  ctx.fillStyle = "#1c120c";
  roundRect(ctx, 78, 468, 86, 70, 10);
  ctx.fill();
  ctx.strokeStyle = "#e2b85e";
  ctx.lineWidth = 2;
  ctx.stroke();
  drawLabel(ctx, String(s.rings), 121, 502, 22, "#fde68a");

  if (!s.ring) {
    const angle = -1.18 + s.aim * 0.42;
    ctx.strokeStyle = "rgba(253, 230, 138, 0.7)";
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(120, 500);
    ctx.lineTo(120 + Math.cos(angle) * (70 + s.power * 50), 500 + Math.sin(angle) * (70 + s.power * 50));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(120, 500, 18, 10, s.aim * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    roundRect(ctx, 40, 560, 180, 14, 7);
    ctx.fill();
    ctx.fillStyle = "#e2b85e";
    roundRect(ctx, 40, 560, 180 * s.power, 14, 7);
    ctx.fill();
  } else {
    ctx.save();
    ctx.translate(s.ring.x, s.ring.y);
    ctx.rotate(s.ring.spin);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(12, 10, 16, 0.72)";
    roundRect(ctx, W / 2 - 150, 78, 300, 40, 12);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 98, 18, "#fde68a");
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const ringToss: VideoDefinition<State> = {
  slug: "ring-toss",
  width: W,
  height: H,
  hint: "Aim with the pointer or arrow keys. Hold Space or the pointer to build power, then release to toss. Land rings on the pegs and reach each rack mark before the rings run out.",
  startLabel: "Click or press Space to take a ring",
  touchButtons: [
    { label: "←", key: "left", hold: true },
    { label: "Toss", key: "space", hold: true },
    { label: "→", key: "right", hold: true },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
  },
  update,
  draw: drawBooth,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Booth cleared" : s.status === "over" ? "Short of the mark" : "Ring Toss",
      message: finished ? s.banner : `${SPECS[s.rack - 1].name} · ${s.rackScore}/${s.target}`,
      stats: [
        { label: "Rack", value: `${s.rack}/${RACKS}` },
        { label: "Score", value: `${s.rackScore}/${s.target}` },
        { label: "Rings", value: String(s.rings) },
      ],
    };
  },
};
