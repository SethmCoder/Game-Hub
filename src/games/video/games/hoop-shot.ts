import {
  addPopup,
  burst,
  circle,
  clamp,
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
const GRAVITY = 1450;

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  live: boolean;
  scored: boolean;
}

interface Spec {
  name: string;
  shots: number;
  target: number;
  time: number;
  hoopX: number;
  hoopY: number;
  sway: number;
}

interface State {
  status: VideoStatus;
  rack: number;
  score: number;
  rackScore: number;
  shots: number;
  target: number;
  clock: number;
  aim: number;
  power: number;
  charging: boolean;
  ball: Ball | null;
  hoopX: number;
  hoopY: number;
  sway: number;
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
  t: number;
}

const SPECS: Spec[] = [
  { name: "Warm-up", shots: 6, target: 8, time: 42, hoopX: 700, hoopY: 250, sway: 0 },
  { name: "Side Court", shots: 7, target: 12, time: 46, hoopX: 690, hoopY: 230, sway: 46 },
  { name: "Final Rack", shots: 8, target: 16, time: 50, hoopX: 710, hoopY: 214, sway: 78 },
];

function loadRack(s: State, rack: number): void {
  const spec = SPECS[rack - 1];
  s.rack = rack;
  s.rackScore = 0;
  s.shots = spec.shots;
  s.target = spec.target;
  s.clock = spec.time;
  s.hoopX = spec.hoopX;
  s.hoopY = spec.hoopY;
  s.sway = spec.sway;
  s.ball = null;
  s.charging = false;
  s.power = 0.5;
  s.banner = spec.name;
  s.bannerT = 1.3;
}

function create(): State {
  const s: State = {
    status: "ready",
    rack: 1,
    score: 0,
    rackScore: 0,
    shots: 0,
    target: 0,
    clock: 0,
    aim: -0.72,
    power: 0.5,
    charging: false,
    ball: null,
    hoopX: 700,
    hoopY: 250,
    sway: 0,
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
    t: 0,
  };
  loadRack(s, 1);
  return s;
}

function shoot(s: State): void {
  if (s.ball || s.shots <= 0) return;
  const speed = 520 + s.power * 340;
  s.ball = {
    x: 150,
    y: 470,
    vx: Math.cos(s.aim) * speed,
    vy: Math.sin(s.aim) * speed,
    live: true,
    scored: false,
  };
  s.shots -= 1;
  s.charging = false;
}

function endRack(s: State): void {
  if (s.rackScore >= s.target) {
    if (s.rack >= RACKS) {
      s.status = "won";
      s.banner = "Racks cleared";
      s.bannerT = 99;
      return;
    }
    loadRack(s, s.rack + 1);
    return;
  }
  s.status = "over";
  s.banner = s.clock <= 0 ? "Time ran out" : "Short of the mark";
  s.bannerT = 99;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean; pointer: { x: number; y: number; down: boolean; released: boolean } }, dt: number): void {
  if (s.status !== "playing") return;
  s.t += dt;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.clock -= dt;
  if (s.clock <= 0 && !s.ball) {
    endRack(s);
    return;
  }

  const hoopX = s.hoopX + Math.sin(s.t * 1.3) * s.sway;
  if (!s.ball) {
    if (input.pointer.x > 0) {
      const dx = input.pointer.x - 150;
      const dy = input.pointer.y - 470;
      s.aim = clamp(Math.atan2(dy, dx), -1.35, -0.18);
    }
    if (input.down("up") || input.down("w")) s.aim = clamp(s.aim - dt * 0.9, -1.35, -0.18);
    if (input.down("down") || input.down("s")) s.aim = clamp(s.aim + dt * 0.9, -1.35, -0.18);
    if (input.down("space") || input.pointer.down) {
      s.charging = true;
      s.power = 0.28 + (Math.sin(s.t * 3.2) * 0.5 + 0.5) * 0.72;
    }
    if (s.charging && !input.down("space") && !input.pointer.down) shoot(s);
  }

  const ball = s.ball;
  if (!ball) return;
  ball.vy += GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  const boardX = hoopX + 28;
  if (ball.x + 12 > boardX && ball.x - 12 < boardX + 10 && ball.y > s.hoopY - 70 && ball.y < s.hoopY + 16 && ball.vx > 0) {
    ball.vx *= -0.62;
    ball.x = boardX - 12;
  }

  if (!ball.scored && ball.vy > 0 && Math.abs(ball.x - hoopX) < 16 && ball.y > s.hoopY && ball.y < s.hoopY + 18) {
    ball.scored = true;
    const swish = Math.abs(ball.x - hoopX) < 8;
    const gained = swish ? 3 : 2;
    s.rackScore += gained;
    s.score += gained * 100;
    burst(s.particles, hoopX, s.hoopY + 10, "#fde68a", 16, 170);
    addPopup(s.popups, hoopX, s.hoopY - 24, swish ? "Swish +3" : "Bucket +2", "#fde68a");
  }

  if (ball.y > 560) {
    ball.vy *= -0.55;
    ball.y = 560;
    ball.vx *= 0.86;
    if (Math.abs(ball.vy) < 80) {
      if (!ball.scored) addPopup(s.popups, ball.x, 520, "Miss", "#fca5a5");
      s.ball = null;
      if (s.rackScore >= s.target || s.shots <= 0 || s.clock <= 0) endRack(s);
    }
  }
  if (ball.x > W + 30 || ball.x < -30) {
    s.ball = null;
    if (s.rackScore >= s.target || s.shots <= 0 || s.clock <= 0) endRack(s);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1e293b"],
    [0.6, "#172033"],
    [1, "#0f1724"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#9a6232";
  ctx.fillRect(0, 572, W, 68);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(150, 572, 70, Math.PI, 0);
  ctx.stroke();

  const hoopX = s.hoopX + Math.sin(time * 1.3) * s.sway;
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(hoopX + 26, s.hoopY - 78, 10, 96);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(hoopX + 8, s.hoopY - 78, 70, 48);
  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 3;
  ctx.strokeRect(hoopX + 22, s.hoopY - 62, 28, 22);
  ctx.strokeStyle = "#fb923c";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(hoopX, s.hoopY, 22, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(248,250,252,0.7)";
  ctx.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(hoopX + i * 7, s.hoopY + 4);
    ctx.lineTo(hoopX + i * 4, s.hoopY + 28);
    ctx.stroke();
  }

  if (!s.ball) {
    ctx.strokeStyle = "rgba(253,230,138,0.75)";
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(150, 470);
    ctx.lineTo(150 + Math.cos(s.aim) * (80 + s.power * 40), 470 + Math.sin(s.aim) * (80 + s.power * 40));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const ball = s.ball ?? { x: 150, y: 470 };
  ctx.fillStyle = "#ea580c";
  circle(ctx, ball.x, ball.y, 13);
  ctx.fill();
  ctx.strokeStyle = "#7c2d12";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ball.x - 13, ball.y);
  ctx.lineTo(ball.x + 13, ball.y);
  ctx.stroke();

  drawLabel(ctx, SPECS[s.rack - 1].name, 28, 36, 22, "#f8fafc", "left");
  drawLabel(ctx, `${Math.ceil(Math.max(0, s.clock))}s`, W - 28, 36, 20, "#fde68a", "right");

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, 28, 58, 160, 12, 6);
  ctx.fill();
  ctx.fillStyle = "#f0c975";
  roundRect(ctx, 28, 58, 160 * s.power, 12, 6);
  ctx.fill();

  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(8,12,20,0.75)";
    roundRect(ctx, W / 2 - 140, 70, 280, 36, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 88, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const hoopShot: VideoDefinition<State> = {
  slug: "hoop-shot",
  width: W,
  height: H,
  hint: "Aim with the pointer or up and down. Hold Space to set power, then release to shoot. A clean swish scores 3 and a rim bucket scores 2. Reach each rack mark before shots or time run out.",
  startLabel: "Click or press Space to take the ball",
  touchButtons: [
    { label: "Aim ↑", key: "up", hold: true },
    { label: "Shoot", key: "space", hold: true },
    { label: "Aim ↓", key: "down", hold: true },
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
      title: s.status === "won" ? "Racks cleared" : s.status === "over" ? "Short of the mark" : "Hoop Shot",
      message: s.bannerT > 0 ? s.banner : `${s.rackScore}/${s.target}`,
      stats: [
        { label: "Rack", value: `${s.rack}/${RACKS}` },
        { label: "Points", value: `${s.rackScore}/${s.target}` },
        { label: "Shots", value: String(s.shots) },
        { label: "Time", value: `${Math.ceil(Math.max(0, s.clock))}s` },
      ],
    };
  },
};
