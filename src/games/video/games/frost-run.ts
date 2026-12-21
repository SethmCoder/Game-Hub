import {
  burst,
  circle,
  clamp,
  drawParticles,
  drawPopups,
  rand,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 600;
const H = 760;
const SKIER_Y = 190;

interface Obstacle {
  x: number;
  y: number;
  kind: "tree" | "rock" | "snowman";
  size: number;
}

interface Gate {
  y: number;
  x: number;
  width: number;
  passed: boolean;
  missed: boolean;
}

interface State {
  status: VideoStatus;
  x: number;
  vx: number;
  distance: number;
  speed: number;
  obstacles: Obstacle[];
  gates: Gate[];
  spawn: number;
  gateSpawn: number;
  score: number;
  gatesPassed: number;
  lives: number;
  invulnerable: number;
  t: number;
  particles: Particle[];
  popups: Popup[];
  tracks: { x: number; y: number }[];
  lean: number;
  crash: number;
}

function create(): State {
  return {
    status: "ready",
    x: W / 2,
    vx: 0,
    distance: 0,
    speed: 260,
    obstacles: [],
    gates: [],
    spawn: 200,
    gateSpawn: 500,
    score: 0,
    gatesPassed: 0,
    lives: 3,
    invulnerable: 0,
    t: 0,
    particles: [],
    popups: [],
    tracks: [],
    lean: 0,
    crash: 0,
  };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.crash = Math.max(0, s.crash - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  const scroll = s.status === "playing" ? s.speed * dt : 20 * dt;
  for (const o of s.obstacles) o.y -= scroll;
  for (const g of s.gates) g.y -= scroll;
  for (const tr of s.tracks) tr.y -= scroll;
  for (const p of s.particles) {
    if (p.color.includes("snow")) p.y -= scroll;
  }

  if (s.status !== "playing") return;

  s.invulnerable = Math.max(0, s.invulnerable - dt);
  let steer = 0;
  if (input.down("left") || input.down("a")) steer -= 1;
  if (input.down("right") || input.down("d")) steer += 1;
  if (steer === 0 && input.pointer.down) {
    const diff = input.pointer.x - s.x;
    steer = clamp(diff / 70, -1, 1);
  }
  s.vx += (steer * 390 - s.vx) * Math.min(1, dt * 7);
  s.x = clamp(s.x + s.vx * dt, 40, W - 40);
  s.lean += (steer - s.lean) * Math.min(1, dt * 8);

  s.speed = Math.min(560, 260 + s.distance * 0.012);
  s.distance += s.speed * dt;

  s.tracks.push({ x: s.x - 7, y: SKIER_Y + 18 }, { x: s.x + 7, y: SKIER_Y + 18 });
  if (s.tracks.length > 260) s.tracks.splice(0, s.tracks.length - 260);

  if (Math.random() < 0.5) {
    s.particles.push({
      x: s.x + rand(-8, 8),
      y: SKIER_Y + 20,
      vx: -s.vx * 0.3 + rand(-30, 30),
      vy: rand(20, 70),
      life: 0.5,
      maxLife: 0.5,
      size: rand(1.5, 3.5),
      color: "rgba(255,255,255,0.9) snow",
    });
  }

  s.spawn -= s.speed * dt;
  if (s.spawn <= 0) {
    const count = s.distance > 4000 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      s.obstacles.push({
        x: rand(55, W - 55),
        y: H + 50 + i * 90,
        kind: roll < 0.62 ? "tree" : roll < 0.88 ? "rock" : "snowman",
        size: rand(0.85, 1.2),
      });
    }
    s.spawn = rand(120, 230) * Math.max(0.65, 1 - s.distance / 30000);
  }

  s.gateSpawn -= s.speed * dt;
  if (s.gateSpawn <= 0) {
    s.gates.push({ y: H + 40, x: rand(130, W - 130), width: 120, passed: false, missed: false });
    s.gateSpawn = rand(650, 950);
  }

  for (const o of s.obstacles) {
    if (o.y > SKIER_Y + 40 || o.y < SKIER_Y - 40) continue;
    const radius = o.kind === "tree" ? 17 * o.size : o.kind === "rock" ? 20 * o.size : 16;
    if (Math.abs(o.x - s.x) < radius + 8 && Math.abs(o.y - SKIER_Y) < radius + 10 && s.invulnerable <= 0) {
      s.lives -= 1;
      s.invulnerable = 1.6;
      s.crash = 0.6;
      s.speed *= 0.55;
      burst(s.particles, s.x, SKIER_Y, "#ffffff", 26, 230);
      o.y = -500;
      if (s.lives <= 0) {
        s.status = "over";
        return;
      }
    }
  }

  for (const g of s.gates) {
    if (g.passed || g.missed || g.y > SKIER_Y) continue;
    if (Math.abs(s.x - g.x) < g.width / 2) {
      g.passed = true;
      s.gatesPassed += 1;
      s.score += 100;
      s.popups.push({ x: g.x, y: SKIER_Y - 40, text: "Gate +100", color: "#1d4ed8", life: 0.8, maxLife: 0.8 });
      burst(s.particles, s.x, SKIER_Y, "#60a5fa", 12, 130);
    } else {
      g.missed = true;
    }
  }

  s.obstacles = s.obstacles.filter((o) => o.y > -80);
  s.gates = s.gates.filter((g) => g.y > -40);
  s.score = Math.max(s.score, Math.floor(s.distance / 10) + s.gatesPassed * 100);
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.fillStyle = "rgba(30, 58, 138, 0.13)";
  ctx.beginPath();
  ctx.ellipse(x + 14, y + 10, 26 * size, 9 * size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#78350f";
  ctx.fillRect(x - 4, y - 2, 8, 14);
  const layers = [
    { y: -8, w: 25, h: 30 },
    { y: -27, w: 20, h: 28 },
    { y: -44, w: 14, h: 25 },
  ];
  for (const l of layers) {
    ctx.fillStyle = "#166534";
    ctx.beginPath();
    ctx.moveTo(x, y + (l.y - l.h) * size);
    ctx.lineTo(x - l.w * size, y + l.y * size);
    ctx.lineTo(x + l.w * size, y + l.y * size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.moveTo(x, y + (l.y - l.h) * size);
    ctx.lineTo(x - l.w * size * 0.55, y + (l.y - l.h * 0.45) * size);
    ctx.quadraticCurveTo(x, y + (l.y - l.h * 0.62) * size, x + l.w * size * 0.55, y + (l.y - l.h * 0.45) * size);
    ctx.closePath();
    ctx.fill();
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#f8fbff"],
    [1, "#dbeafe"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // snow texture
  ctx.fillStyle = "rgba(147, 197, 253, 0.18)";
  for (let i = 0; i < 70; i++) {
    const x = (i * 73) % W;
    const y = ((i * 131 - s.distance) % H + H) % H;
    ctx.beginPath();
    ctx.ellipse(x, y, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // slope edges
  const edge = ctx.createLinearGradient(0, 0, 50, 0);
  edge.addColorStop(0, "#1e3a5f");
  edge.addColorStop(1, "rgba(30, 58, 95, 0)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 50, H);
  const edgeR = ctx.createLinearGradient(W, 0, W - 50, 0);
  edgeR.addColorStop(0, "#1e3a5f");
  edgeR.addColorStop(1, "rgba(30, 58, 95, 0)");
  ctx.fillStyle = edgeR;
  ctx.fillRect(W - 50, 0, 50, H);

  // ski tracks
  ctx.strokeStyle = "rgba(96, 165, 250, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < s.tracks.length; i += 2) {
    const a = s.tracks[i];
    const b = s.tracks[i + 1];
    if (!b) break;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x, a.y + 5);
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + 5);
  }
  ctx.stroke();

  for (const g of s.gates) {
    for (const side of [-1, 1]) {
      const x = g.x + (side * g.width) / 2;
      ctx.fillStyle = "rgba(30, 58, 138, 0.15)";
      ctx.beginPath();
      ctx.ellipse(x + 5, g.y + 4, 8, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#475569";
      ctx.fillRect(x - 2, g.y - 48, 4, 50);
      ctx.fillStyle = side < 0 ? "#dc2626" : "#2563eb";
      ctx.beginPath();
      ctx.moveTo(x + 2, g.y - 48);
      ctx.lineTo(x + 2 + side * -26, g.y - 40);
      ctx.lineTo(x + 2, g.y - 30);
      ctx.fill();
    }
    if (g.passed) {
      ctx.strokeStyle = "rgba(34, 197, 94, 0.5)";
    } else {
      ctx.strokeStyle = "rgba(37, 99, 235, 0.18)";
    }
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(g.x - g.width / 2, g.y);
    ctx.lineTo(g.x + g.width / 2, g.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const sorted = [...s.obstacles].sort((a, b) => a.y - b.y);
  for (const o of sorted) {
    if (o.kind === "tree") {
      drawTree(ctx, o.x, o.y, o.size);
    } else if (o.kind === "rock") {
      ctx.fillStyle = "rgba(30, 58, 138, 0.13)";
      ctx.beginPath();
      ctx.ellipse(o.x + 10, o.y + 10, 25 * o.size, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.moveTo(o.x - 22 * o.size, o.y + 8);
      ctx.lineTo(o.x - 14 * o.size, o.y - 14 * o.size);
      ctx.lineTo(o.x + 4, o.y - 22 * o.size);
      ctx.lineTo(o.x + 22 * o.size, o.y - 6);
      ctx.lineTo(o.x + 18 * o.size, o.y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(o.x - 14 * o.size, o.y - 14 * o.size);
      ctx.lineTo(o.x + 4, o.y - 22 * o.size);
      ctx.lineTo(o.x + 14 * o.size, o.y - 12 * o.size);
      ctx.lineTo(o.x, o.y - 10 * o.size);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#cbd5e1";
      circle(ctx, o.x, o.y, 15);
      ctx.fill();
      ctx.stroke();
      circle(ctx, o.x, o.y - 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#111827";
      circle(ctx, o.x - 4, o.y - 24, 1.8);
      ctx.fill();
      circle(ctx, o.x + 4, o.y - 24, 1.8);
      ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.moveTo(o.x, o.y - 21);
      ctx.lineTo(o.x + 10, o.y - 19);
      ctx.lineTo(o.x, o.y - 17);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(o.x - 10, o.y - 36, 20, 5);
      ctx.fillRect(o.x - 6, o.y - 48, 12, 13);
    }
  }

  // skier
  if (!(s.invulnerable > 0 && Math.floor(s.t * 12) % 2 === 0) || s.status === "over") {
    ctx.save();
    ctx.translate(s.x, SKIER_Y);
    ctx.rotate(s.lean * 0.25 + (s.crash > 0 ? Math.sin(s.t * 30) * 0.3 : 0));

    ctx.fillStyle = "rgba(30, 58, 138, 0.16)";
    ctx.beginPath();
    ctx.ellipse(8, 22, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1e293b";
    ctx.save();
    ctx.rotate(-s.lean * 0.2);
    ctx.fillRect(-13, -8, 5, 42);
    ctx.fillRect(8, -8, 5, 42);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-13, -10, 5, 6);
    ctx.fillRect(8, -10, 5, 6);
    ctx.restore();

    // poles
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, -2);
    ctx.lineTo(-24, 28);
    ctx.moveTo(15, -2);
    ctx.lineTo(24, 28);
    ctx.stroke();

    const suit = ctx.createLinearGradient(-12, -12, 12, 16);
    suit.addColorStop(0, "#fb7185");
    suit.addColorStop(1, "#be123c");
    ctx.fillStyle = suit;
    ctx.beginPath();
    ctx.roundRect(-12, -12, 24, 28, 8);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(-12, 0, 24, 4);

    ctx.fillStyle = "#fde68a";
    circle(ctx, 0, -19, 10);
    ctx.fill();
    ctx.fillStyle = "#0ea5e9";
    ctx.beginPath();
    ctx.arc(0, -20, 11, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-8, -21, 16, 5);
    ctx.fillStyle = "#67e8f9";
    ctx.fillRect(-6, -20, 12, 3);
    ctx.restore();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  // falling snow
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (let i = 0; i < 35; i++) {
    const x = (i * 89 + Math.sin(s.t + i) * 20) % W;
    const y = (i * 53 + s.t * (30 + (i % 5) * 8)) % H;
    circle(ctx, x, y, 1.5 + (i % 3) * 0.6);
    ctx.fill();
  }
}

export const frostRun: VideoDefinition<State> = {
  slug: "frost-run",
  width: W,
  height: H,
  hint: "Steer with ← →, A D, or the pointer. Dodge trees, rocks, and snowmen, and ski through the gates for bonus points.",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "▶", key: "right", hold: true },
  ],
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
      title: s.status === "over" ? "Wiped out" : "Frost Run",
      stats: [
        { label: "Lives", value: String(Math.max(0, s.lives)) },
        { label: "Gates", value: String(s.gatesPassed) },
        { label: "Distance", value: `${Math.floor(s.distance / 10)}m` },
      ],
      summary: `Frost Run • ${s.score.toLocaleString()} pts • ${s.gatesPassed} gates`,
    };
  },
};
