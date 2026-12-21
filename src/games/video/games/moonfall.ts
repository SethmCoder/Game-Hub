import {
  burst,
  circle,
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

const W = 800;
const H = 560;

interface Pad {
  x1: number;
  x2: number;
  y: number;
  multiplier: number;
}

interface State {
  status: VideoStatus;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  fuel: number;
  terrain: number[];
  pads: Pad[];
  level: number;
  score: number;
  lives: number;
  thrusting: boolean;
  particles: Particle[];
  popups: Popup[];
  t: number;
  message: string;
  resetTimer: number;
  landed: boolean;
}

function buildTerrain(level: number): { terrain: number[]; pads: Pad[] } {
  const terrain: number[] = [];
  const pads: Pad[] = [];
  const points = 40;
  let y = 420;
  const padSlotsList = [6 + Math.floor(Math.random() * 5), 20 + Math.floor(Math.random() * 5), 32 + Math.floor(Math.random() * 4)];
  const padSlots = new Set(padSlotsList);
  const onPad = (i: number) =>
    padSlotsList.some((start, index) => {
      const span = index === 2 ? 2 : index === 1 ? 3 : 4;
      return i >= start && i <= start + span;
    });
  for (let i = 0; i <= points; i++) {
    if (onPad(i)) {
      terrain.push(y);
      if (padSlots.has(i)) {
        const span = padSlotsList.indexOf(i) === 2 ? 2 : padSlotsList.indexOf(i) === 1 ? 3 : 4;
        const x1 = (i / points) * W;
        const x2 = ((i + span) / points) * W;
        const width = x2 - x1;
        pads.push({
          x1,
          x2,
          y,
          multiplier: width < 45 ? 5 : width < 70 ? 3 : 2,
        });
      }
      continue;
    }
    const roughness = 18 + level * 5;
    y = Math.max(300, Math.min(520, y + rand(-roughness, roughness)));
    terrain.push(y);
  }
  // flatten pad spans
  for (const pad of pads) {
    const i1 = Math.round((pad.x1 / W) * points);
    const i2 = Math.round((pad.x2 / W) * points);
    for (let k = i1; k <= i2 && k < terrain.length; k++) terrain[k] = pad.y;
  }
  return { terrain, pads };
}

function terrainHeight(terrain: number[], x: number): number {
  const points = terrain.length - 1;
  const fx = (x / W) * points;
  const i = Math.max(0, Math.min(points - 1, Math.floor(fx)));
  const t = fx - i;
  return terrain[i] + (terrain[i + 1] - terrain[i]) * t;
}

function create(): State {
  const { terrain, pads } = buildTerrain(1);
  return {
    status: "ready",
    x: W / 2,
    y: 70,
    vx: 25,
    vy: 0,
    angle: 0,
    fuel: 100,
    terrain,
    pads,
    level: 1,
    score: 0,
    lives: 3,
    thrusting: false,
    particles: [],
    popups: [],
    t: 0,
    message: "",
    resetTimer: 0,
    landed: false,
  };
}

function respawn(s: State, newLevel: boolean) {
  if (newLevel) {
    const built = buildTerrain(s.level);
    s.terrain = built.terrain;
    s.pads = built.pads;
    s.fuel = 100;
  }
  s.x = rand(120, W - 120);
  s.y = 60;
  s.vx = rand(-30, 30);
  s.vy = 0;
  s.angle = 0;
  s.landed = false;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  if (s.resetTimer > 0) {
    s.resetTimer -= dt;
    if (s.resetTimer <= 0 && s.status === "playing") respawn(s, s.landed);
    return;
  }
  if (s.status !== "playing") return;

  if (input.down("left") || input.down("a")) s.angle -= 2.4 * dt;
  if (input.down("right") || input.down("d")) s.angle += 2.4 * dt;
  s.angle = Math.max(-1.4, Math.min(1.4, s.angle));

  const thrust = (input.down("up") || input.down("w") || input.down("space") || input.pointer.down) && s.fuel > 0;
  s.thrusting = thrust;
  const gravity = 32 + s.level * 3;
  s.vy += gravity * dt;
  if (thrust) {
    const power = 92;
    s.vx += Math.sin(s.angle) * power * dt;
    s.vy -= Math.cos(s.angle) * power * dt;
    s.fuel = Math.max(0, s.fuel - 13 * dt);
    s.particles.push({
      x: s.x - Math.sin(s.angle) * 16,
      y: s.y + Math.cos(s.angle) * 16,
      vx: -Math.sin(s.angle) * 120 + rand(-25, 25),
      vy: Math.cos(s.angle) * 120 + rand(-25, 25),
      life: 0.3,
      maxLife: 0.3,
      size: rand(2, 4.5),
      color: Math.random() < 0.5 ? "#fbbf24" : "#fb923c",
    });
  }
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  if (s.x < 12) {
    s.x = 12;
    s.vx = Math.abs(s.vx) * 0.4;
  }
  if (s.x > W - 12) {
    s.x = W - 12;
    s.vx = -Math.abs(s.vx) * 0.4;
  }

  const ground = terrainHeight(s.terrain, s.x);
  if (s.y + 15 >= ground) {
    const pad = s.pads.find((p) => s.x - 10 >= p.x1 && s.x + 10 <= p.x2);
    const speed = Math.hypot(s.vx, s.vy);
    const safe = pad && speed < 48 && Math.abs(s.vx) < 28 && Math.abs(s.angle) < 0.22;
    if (safe && pad) {
      const points = Math.round((150 + s.fuel * 3) * pad.multiplier);
      s.score += points;
      s.popups.push({
        x: s.x,
        y: s.y - 45,
        text: `Landing ×${pad.multiplier}  +${points}`,
        color: "#86efac",
        life: 1.5,
        maxLife: 1.5,
      });
      s.level += 1;
      s.landed = true;
      s.message = "Safe landing";
      s.resetTimer = 1.6;
      s.y = ground - 15;
      s.vx = 0;
      s.vy = 0;
      burst(s.particles, s.x, ground, "#86efac", 18, 120);
    } else {
      s.lives -= 1;
      burst(s.particles, s.x, s.y, "#fb923c", 34, 280);
      s.message = !pad ? "Crashed on rough ground" : speed >= 48 ? "Landed too fast" : "Landed at an angle";
      s.popups.push({ x: s.x, y: s.y - 40, text: s.message, color: "#fecaca", life: 1.4, maxLife: 1.4 });
      s.landed = false;
      if (s.lives <= 0) {
        s.status = "over";
      } else {
        s.resetTimer = 1.4;
      }
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#02030a"],
    [1, "#111827"],
  ]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 90; i++) {
    const x = (i * 97.3) % W;
    const y = (i * 61.7) % (H * 0.7);
    const r = i % 9 === 0 ? 1.6 : 0.8;
    circle(ctx, x, y, r * (0.7 + 0.3 * Math.sin(s.t * 2 + i)));
    ctx.fill();
  }

  // planet
  const planet = ctx.createRadialGradient(690, 80, 5, 700, 90, 60);
  planet.addColorStop(0, "#93c5fd");
  planet.addColorStop(0.6, "#2563eb");
  planet.addColorStop(1, "#1e3a8a");
  ctx.fillStyle = planet;
  circle(ctx, 700, 90, 48);
  ctx.fill();
  ctx.fillStyle = "rgba(34, 197, 94, 0.55)";
  ctx.beginPath();
  ctx.ellipse(685, 78, 16, 9, 0.4, 0, Math.PI * 2);
  ctx.ellipse(715, 105, 12, 7, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // terrain
  const points = s.terrain.length - 1;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let i = 0; i <= points; i++) ctx.lineTo((i / points) * W, s.terrain[i]);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = verticalGradient(ctx, 280, H, [
    [0, "#9ca3af"],
    [0.2, "#6b7280"],
    [1, "#1f2937"],
  ]);
  ctx.fill();
  ctx.strokeStyle = "#d1d5db";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= points; i++) {
    const x = (i / points) * W;
    if (i === 0) ctx.moveTo(x, s.terrain[i]);
    else ctx.lineTo(x, s.terrain[i]);
  }
  ctx.stroke();

  // craters
  ctx.fillStyle = "rgba(31, 41, 55, 0.35)";
  for (let i = 0; i < 8; i++) {
    const x = 50 + i * 97;
    const y = terrainHeight(s.terrain, x) + 28 + (i % 3) * 12;
    ctx.beginPath();
    ctx.ellipse(x, y, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pad of s.pads) {
    ctx.save();
    ctx.shadowColor = "#4ade80";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(pad.x1, pad.y - 3, pad.x2 - pad.x1, 5);
    ctx.restore();
    for (let x = pad.x1 + 4; x < pad.x2; x += 12) {
      ctx.fillStyle = Math.floor(s.t * 3 + x) % 2 ? "#fef08a" : "#f59e0b";
      circle(ctx, x, pad.y + 8, 2.5);
      ctx.fill();
    }
    ctx.fillStyle = "#bbf7d0";
    ctx.font = "800 13px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.fillText(`×${pad.multiplier}`, (pad.x1 + pad.x2) / 2, pad.y + 26);
  }

  drawParticles(ctx, s.particles);

  if (s.resetTimer <= 0 || s.landed) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);

    // legs
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-8, 6);
    ctx.lineTo(-16, 15);
    ctx.moveTo(8, 6);
    ctx.lineTo(16, 15);
    ctx.moveTo(-20, 15);
    ctx.lineTo(-12, 15);
    ctx.moveTo(12, 15);
    ctx.lineTo(20, 15);
    ctx.stroke();

    const body = ctx.createLinearGradient(-12, -14, 12, 10);
    body.addColorStop(0, "#f8fafc");
    body.addColorStop(0.5, "#cbd5e1");
    body.addColorStop(1, "#64748b");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(12, -4);
    ctx.lineTo(11, 9);
    ctx.lineTo(-11, 9);
    ctx.lineTo(-12, -4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-11, 2, 22, 4);
    ctx.fillStyle = "#38bdf8";
    circle(ctx, 0, -5, 4.5);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-2, 9, 4, 5);
    ctx.restore();
  }

  // fuel gauge
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(16, 16, 150, 14);
  ctx.fillStyle = s.fuel < 25 ? "#ef4444" : "#38bdf8";
  ctx.fillRect(18, 18, 146 * (s.fuel / 100), 10);
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 12px ui-sans-serif, system-ui";
  ctx.textAlign = "left";
  ctx.fillText(`FUEL ${Math.ceil(s.fuel)}`, 174, 24);
  ctx.fillText(`V ${Math.round(s.vy)}   H ${Math.round(s.vx)}`, 16, 48);

  drawPopups(ctx, s.popups);
}

export const moonfall: VideoDefinition<State> = {
  slug: "moonfall",
  width: W,
  height: H,
  hint: "← → rotate the lander. Hold ↑, Space, or the pointer to thrust. Land gently and upright on a green pad.",
  touchButtons: [
    { label: "⟲", key: "left", hold: true },
    { label: "Thrust", key: "up", hold: true },
    { label: "⟳", key: "right", hold: true },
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
      title: s.status === "over" ? "Mission over" : "Moonfall",
      stats: [
        { label: "Lives", value: String(Math.max(0, s.lives)) },
        { label: "Level", value: String(s.level) },
        { label: "Fuel", value: `${Math.ceil(s.fuel)}%` },
      ],
      message: s.message,
      summary: `Moonfall • ${s.score.toLocaleString()} pts • reached level ${s.level}`,
    };
  },
};
