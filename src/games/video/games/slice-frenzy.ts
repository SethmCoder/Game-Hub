import {
  burst,
  circle,
  drawParticles,
  drawPopups,
  rand,
  segmentHitsCircle,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 560;

type FruitKind = "melon" | "orange" | "apple" | "berry" | "lemon" | "bomb";

interface Fruit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: FruitKind;
  r: number;
  rot: number;
  vr: number;
  sliced: boolean;
}

interface Half {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: FruitKind;
  r: number;
  rot: number;
  vr: number;
  side: number;
  life: number;
}

interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

const FRUIT_STYLE: Record<Exclude<FruitKind, "bomb">, { skin: string; flesh: string; juice: string }> = {
  melon: { skin: "#15803d", flesh: "#fb7185", juice: "#f43f5e" },
  orange: { skin: "#f97316", flesh: "#fdba74", juice: "#fb923c" },
  apple: { skin: "#dc2626", flesh: "#fef3c7", juice: "#fca5a5" },
  berry: { skin: "#6d28d9", flesh: "#c4b5fd", juice: "#a78bfa" },
  lemon: { skin: "#eab308", flesh: "#fef9c3", juice: "#fde047" },
};

interface State {
  status: VideoStatus;
  fruits: Fruit[];
  halves: Half[];
  trail: TrailPoint[];
  spawn: number;
  score: number;
  lives: number;
  combo: number;
  comboTimer: number;
  sliced: number;
  t: number;
  timeLeft: number;
  particles: Particle[];
  popups: Popup[];
}

function create(): State {
  return {
    status: "ready",
    fruits: [],
    halves: [],
    trail: [],
    spawn: 0.6,
    score: 0,
    lives: 3,
    combo: 0,
    comboTimer: 0,
    sliced: 0,
    t: 0,
    timeLeft: 90,
    particles: [],
    popups: [],
  };
}

function launch(s: State) {
  const count = 1 + Math.floor(Math.random() * (s.t > 20 ? 3 : 2));
  const kinds: FruitKind[] = ["melon", "orange", "apple", "berry", "lemon"];
  for (let i = 0; i < count; i++) {
    const bomb = Math.random() < Math.min(0.2, 0.07 + s.t * 0.002);
    const x = rand(120, W - 120);
    s.fruits.push({
      x,
      y: H + 30,
      vx: (W / 2 - x) * rand(0.15, 0.45) + rand(-40, 40),
      vy: -rand(720, 900),
      kind: bomb ? "bomb" : kinds[Math.floor(Math.random() * kinds.length)],
      r: bomb ? 27 : rand(25, 34),
      rot: rand(0, Math.PI * 2),
      vr: rand(-3, 3),
      sliced: false,
    });
  }
}

function sliceFruit(s: State, f: Fruit, angle: number) {
  f.sliced = true;
  if (f.kind === "bomb") {
    s.lives -= 1;
    burst(s.particles, f.x, f.y, "#f97316", 36, 340);
    burst(s.particles, f.x, f.y, "#1f2937", 18, 220);
    s.popups.push({ x: f.x, y: f.y - 30, text: "Bomb!", color: "#fca5a5", life: 0.9, maxLife: 0.9 });
    s.combo = 0;
    if (s.lives <= 0) s.status = "over";
    return;
  }
  s.sliced += 1;
  s.combo += 1;
  s.comboTimer = 0.45;
  const bonus = s.combo >= 3 ? s.combo * 5 : 0;
  s.score += 10 + bonus;
  const style = FRUIT_STYLE[f.kind];
  burst(s.particles, f.x, f.y, style.juice, 16, 220);
  const nx = -Math.sin(angle) * 90;
  const ny = Math.cos(angle) * 90;
  for (const side of [-1, 1]) {
    s.halves.push({
      x: f.x,
      y: f.y,
      vx: f.vx + nx * side,
      vy: f.vy * 0.5 + ny * side,
      kind: f.kind,
      r: f.r,
      rot: angle,
      vr: side * 4,
      side,
      life: 1.4,
    });
  }
  if (s.combo === 3 || (s.combo > 3 && s.combo % 2 === 1)) {
    s.popups.push({
      x: f.x,
      y: f.y - 36,
      text: `${s.combo} fruit combo!`,
      color: "#fde68a",
      life: 0.9,
      maxLife: 0.9,
    });
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  for (const p of s.trail) p.life -= dt;
  s.trail = s.trail.filter((p) => p.life > 0);

  for (const h of s.halves) {
    h.vy += 900 * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.rot += h.vr * dt;
    h.life -= dt;
  }
  s.halves = s.halves.filter((h) => h.life > 0 && h.y < H + 80);

  if (s.status !== "playing") return;

  s.timeLeft -= dt;
  if (s.timeLeft <= 0) {
    s.timeLeft = 0;
    s.status = "won";
    return;
  }

  s.comboTimer -= dt;
  if (s.comboTimer <= 0) s.combo = 0;

  s.spawn -= dt;
  if (s.spawn <= 0) {
    launch(s);
    s.spawn = Math.max(0.55, 1.25 - s.t * 0.008) + rand(0, 0.35);
  }

  for (const stroke of input.pointer.strokes) {
    s.trail.push({ x: stroke.x2, y: stroke.y2, life: 0.18 });
    const len = Math.hypot(stroke.x2 - stroke.x1, stroke.y2 - stroke.y1);
    if (len < 2) continue;
    const angle = Math.atan2(stroke.y2 - stroke.y1, stroke.x2 - stroke.x1);
    for (const f of s.fruits) {
      if (f.sliced) continue;
      if (segmentHitsCircle(stroke.x1, stroke.y1, stroke.x2, stroke.y2, f.x, f.y, f.r)) {
        sliceFruit(s, f, angle);
      }
    }
  }

  for (const f of s.fruits) {
    f.vy += 900 * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.rot += f.vr * dt;
    if (!f.sliced && f.kind !== "bomb" && f.y > H + 40 && f.vy > 0) {
      f.sliced = true;
      s.score = Math.max(0, s.score - 5);
      s.combo = 0;
      s.popups.push({ x: clampX(f.x), y: H - 40, text: "Missed −5", color: "#fecaca", life: 0.7, maxLife: 0.7 });
    }
  }
  s.fruits = s.fruits.filter((f) => !f.sliced && f.y < H + 60);
}

function clampX(x: number) {
  return Math.max(50, Math.min(W - 50, x));
}

function drawFruit(ctx: CanvasRenderingContext2D, kind: FruitKind, r: number, t: number) {
  if (kind === "bomb") {
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r);
    g.addColorStop(0, "#64748b");
    g.addColorStop(0.5, "#1e293b");
    g.addColorStop(1, "#020617");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, r);
    ctx.fill();
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(r * 0.35, -r * 0.8);
    ctx.quadraticCurveTo(r * 0.8, -r * 1.3, r * 0.9, -r * 1.05);
    ctx.stroke();
    ctx.fillStyle = Math.floor(t * 12) % 2 ? "#fde047" : "#fb923c";
    circle(ctx, r * 0.9, -r * 1.05, 5 + Math.sin(t * 20) * 1.5);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.font = `800 ${Math.round(r * 0.7)}px ui-sans-serif, system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", 0, 1);
    return;
  }
  const style = FRUIT_STYLE[kind];
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 2, 0, 0, r);
  g.addColorStop(0, "rgba(255,255,255,0.85)");
  g.addColorStop(0.25, style.skin);
  g.addColorStop(1, style.skin);
  ctx.fillStyle = g;
  if (kind === "lemon") {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.12, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    circle(ctx, 0, 0, r);
    ctx.fill();
  }
  if (kind === "melon") {
    ctx.strokeStyle = "#14532d";
    ctx.lineWidth = 4;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(i * r * 0.32, 0, r * 0.12, r * 0.92, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (kind === "apple" || kind === "berry") {
    ctx.fillStyle = "#166534";
    ctx.beginPath();
    ctx.ellipse(r * 0.25, -r * 0.95, r * 0.3, r * 0.14, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.85);
    ctx.lineTo(r * 0.08, -r * 1.15);
    ctx.stroke();
  }
  if (kind === "berry") {
    ctx.fillStyle = "rgba(46, 16, 101, 0.45)";
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      circle(ctx, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, 3);
      ctx.fill();
    }
  }
}

function drawHalf(ctx: CanvasRenderingContext2D, h: Half) {
  if (h.kind === "bomb") return;
  const style = FRUIT_STYLE[h.kind];
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(h.rot);
  ctx.globalAlpha = Math.min(1, h.life * 1.5);
  ctx.beginPath();
  if (h.side > 0) ctx.arc(0, 0, h.r, 0, Math.PI);
  else ctx.arc(0, 0, h.r, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = style.flesh;
  ctx.fill();
  ctx.strokeStyle = style.skin;
  ctx.lineWidth = 5;
  ctx.stroke();
  if (h.kind === "melon") {
    ctx.fillStyle = "#1f2937";
    for (let i = -2; i <= 2; i++) {
      circle(ctx, i * h.r * 0.28, h.side * h.r * 0.4, 2.4);
      ctx.fill();
    }
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#3b1d12"],
    [0.55, "#6b3a22"],
    [1, "#2a160d"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // wooden planks
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 3;
  for (let y = 0; y < H; y += 70) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + 8);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255, 220, 180, 0.05)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const y = (i * 37) % H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.3, y + 10, W * 0.6, y - 10, W, y + 4);
    ctx.stroke();
  }

  const glow = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, 480);
  glow.addColorStop(0, "rgba(251, 191, 36, 0.12)");
  glow.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  for (const h of s.halves) drawHalf(ctx, h);

  for (const f of s.fruits) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(f.x + 6, f.y + 8, f.r, f.r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    drawFruit(ctx, f.kind, f.r, s.t);
    ctx.restore();
  }

  drawParticles(ctx, s.particles);

  if (s.trail.length > 1) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1];
      const b = s.trail[i];
      const alpha = Math.max(0, b.life / 0.18);
      ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * 0.35})`;
      ctx.lineWidth = 14 * alpha;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.lineWidth = 4 * alpha;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPopups(ctx, s.popups);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(W / 2 - 80, 12, 160, 30);
  ctx.fillStyle = s.timeLeft < 10 ? "#fca5a5" : "#fef3c7";
  ctx.font = "800 18px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${Math.ceil(s.timeLeft)}s`, W / 2, 27);
}

export const sliceFrenzy: VideoDefinition<State> = {
  slug: "slice-frenzy",
  width: W,
  height: H,
  hint: "Drag across the screen, or swipe on touch, to slice fruit. Avoid bombs, which cost a life. Missed fruit costs 5 points. Survive 90 seconds.",
  touchButtons: [],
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
      title: s.status === "over" ? "Out of lives" : s.status === "won" ? "Time!" : "Slice Frenzy",
      stats: [
        { label: "Lives", value: String(Math.max(0, s.lives)) },
        { label: "Sliced", value: String(s.sliced) },
        { label: "Time", value: `${Math.ceil(s.timeLeft)}s` },
      ],
      message: `${s.sliced} sliced`,
      summary: `Slice Frenzy • ${s.score.toLocaleString()} pts • ${s.sliced} fruit sliced`,
    };
  },
};
