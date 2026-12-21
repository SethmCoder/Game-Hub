import {
  burst,
  circle,
  clamp,
  drawParticles,
  updateParticles,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 600;
const CX = W / 2;
const CY = H / 2;
const ROAD = 92;
const LAPS = 3;

interface Car {
  t: number;
  offset: number;
  speed: number;
  color: string;
  lap: number;
}

interface State {
  status: VideoStatus;
  t: number;
  progress: number;
  offset: number;
  speed: number;
  lap: number;
  rivals: Car[];
  time: number;
  score: number;
  particles: Particle[];
  hitCooldown: number;
  steer: number;
  finishedPlace: number;
  boost: number;
}

function trackPoint(t: number, offset: number) {
  const a = t * Math.PI * 2;
  const rx = 330 + Math.sin(a * 3) * 28;
  const ry = 205 + Math.cos(a * 2) * 22;
  const x = CX + Math.cos(a) * rx;
  const y = CY + Math.sin(a) * ry;
  const da = 0.001;
  const a2 = a + da;
  const x2 = CX + Math.cos(a2) * (330 + Math.sin(a2 * 3) * 28);
  const y2 = CY + Math.sin(a2) * (205 + Math.cos(a2 * 2) * 22);
  const tx = x2 - x;
  const ty = y2 - y;
  const len = Math.hypot(tx, ty) || 1;
  const nx = -ty / len;
  const ny = tx / len;
  return {
    x: x + nx * offset,
    y: y + ny * offset,
    angle: Math.atan2(ty, tx),
  };
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    progress: 0,
    offset: 0,
    speed: 0,
    lap: 1,
    rivals: [
      { t: 0.025, offset: -24, speed: 0.052, color: "#f43f5e", lap: 1 },
      { t: 0.045, offset: 22, speed: 0.049, color: "#a3e635", lap: 1 },
      { t: 0.065, offset: -5, speed: 0.055, color: "#fbbf24", lap: 1 },
    ],
    time: 0,
    score: 0,
    particles: [],
    hitCooldown: 0,
    steer: 0,
    finishedPlace: 0,
    boost: 0,
  };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  if (s.status !== "playing") return;
  s.time += dt;
  s.hitCooldown = Math.max(0, s.hitCooldown - dt);

  const accelerate = input.down("up") || input.down("w") || input.down("space") || input.pointer.down;
  const brake = input.down("down") || input.down("s");
  const maxSpeed = s.boost > 0 ? 0.088 : 0.072;
  if (accelerate) s.speed += 0.035 * dt;
  else s.speed -= 0.018 * dt;
  if (brake) s.speed -= 0.07 * dt;
  s.speed = clamp(s.speed, 0, maxSpeed);
  s.boost = Math.max(0, s.boost - dt);

  let steer = 0;
  if (input.down("left") || input.down("a")) steer -= 1;
  if (input.down("right") || input.down("d")) steer += 1;
  if (input.pointer.down && Math.abs(input.pointer.x - CX) > 80 && !input.down("left") && !input.down("right")) {
    // pointer steering relative to car side is awkward on a circuit; use horizontal pointer position
  }
  s.steer += (steer - s.steer) * Math.min(1, dt * 10);
  s.offset += s.steer * 115 * dt * (0.35 + s.speed / maxSpeed);

  if (Math.abs(s.offset) > ROAD / 2 - 10) {
    s.offset = clamp(s.offset, -ROAD / 2 + 8, ROAD / 2 - 8);
    s.speed *= 1 - dt * 2.8;
    if (Math.random() < 0.4) {
      const p = trackPoint(s.progress, s.offset);
      s.particles.push({
        x: p.x,
        y: p.y,
        vx: (Math.random() - 0.5) * 80,
        vy: (Math.random() - 0.5) * 80,
        life: 0.4,
        maxLife: 0.4,
        size: 3,
        color: "#d6d3d1",
      });
    }
  }

  const prev = s.progress;
  s.progress = (s.progress + s.speed * dt) % 1;
  if (s.progress < prev) {
    s.lap += 1;
    s.score += 300;
    if (s.lap > LAPS) {
      const ahead = s.rivals.filter((r) => r.lap > LAPS || (r.lap === LAPS && false)).length;
      const place = 1 + s.rivals.filter((r) => r.lap + r.t > LAPS + 0).length;
      void ahead;
      s.finishedPlace = place;
      s.score += Math.max(0, 1500 - Math.round(s.time * 12)) + (5 - place) * 250;
      s.status = "won";
      return;
    }
  }

  for (const r of s.rivals) {
    const before = r.t;
    r.t = (r.t + r.speed * dt * (1 + Math.sin(s.t + r.offset) * 0.04)) % 1;
    if (r.t < before) r.lap += 1;
    r.offset += Math.sin(s.t * 0.7 + r.lap + r.offset) * 8 * dt;

    const sameLapish = true;
    const dtProg = Math.abs(r.t - s.progress);
    const along = Math.min(dtProg, 1 - dtProg);
    if (sameLapish && along < 0.012 && Math.abs(r.offset - s.offset) < 24 && s.hitCooldown <= 0) {
      s.speed *= 0.55;
      s.hitCooldown = 0.8;
      const p = trackPoint(s.progress, s.offset);
      burst(s.particles, p.x, p.y, "#fef08a", 12, 140);
      s.offset += s.offset < r.offset ? -12 : 12;
    }
  }

  // boost pads
  const padSpots = [0.2, 0.55, 0.82];
  for (const spot of padSpots) {
    if (Math.abs(s.progress - spot) < 0.006 && Math.abs(s.offset) < 18 && s.boost <= 0) {
      s.boost = 1.4;
    }
  }

  s.score = Math.max(s.score, Math.floor((s.lap - 1 + s.progress) * 400));
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string, glow: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(-15, -8, 32, 20);
  ctx.fillStyle = "#111827";
  ctx.fillRect(-12, -12, 8, 4);
  ctx.fillRect(5, -12, 8, 4);
  ctx.fillRect(-12, 8, 8, 4);
  ctx.fillRect(5, 8, 8, 4);
  const g = ctx.createLinearGradient(-16, 0, 16, 0);
  g.addColorStop(0, color);
  g.addColorStop(1, "#ffffff");
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-16, -8);
  ctx.lineTo(10, -9);
  ctx.lineTo(17, -4);
  ctx.lineTo(17, 4);
  ctx.lineTo(10, 9);
  ctx.lineTo(-16, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = g;
  ctx.globalAlpha = 0.35;
  ctx.fillRect(-14, -7, 28, 3);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-3, -5, 9, 10);
  ctx.fillStyle = "#bae6fd";
  ctx.fillRect(0, -4, 5, 8);
  ctx.fillStyle = "#fef9c3";
  ctx.fillRect(15, -6, 2, 3);
  ctx.fillRect(15, 3, 2, 3);
  ctx.restore();
}

function drawTrackPath(ctx: CanvasRenderingContext2D, offset: number) {
  ctx.beginPath();
  for (let i = 0; i <= 240; i++) {
    const p = trackPoint(i / 240, offset);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const bg = ctx.createRadialGradient(CX, CY, 40, CX, CY, 520);
  bg.addColorStop(0, "#10251c");
  bg.addColorStop(1, "#05070d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // grass grid
  ctx.strokeStyle = "rgba(52, 211, 153, 0.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // infield lights
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + s.t * 0.05;
    ctx.fillStyle = i % 2 ? "rgba(34, 211, 238, 0.18)" : "rgba(232, 121, 249, 0.16)";
    circle(ctx, CX + Math.cos(a) * 150, CY + Math.sin(a) * 80, 18);
    ctx.fill();
  }

  ctx.lineJoin = "round";
  drawTrackPath(ctx, 0);
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = ROAD + 18;
  ctx.stroke();

  drawTrackPath(ctx, 0);
  ctx.strokeStyle = "#2b3140";
  ctx.lineWidth = ROAD;
  ctx.stroke();

  ctx.save();
  ctx.shadowBlur = 10;
  drawTrackPath(ctx, -ROAD / 2);
  ctx.strokeStyle = "#22d3ee";
  ctx.shadowColor = "#22d3ee";
  ctx.lineWidth = 3;
  ctx.stroke();
  drawTrackPath(ctx, ROAD / 2);
  ctx.strokeStyle = "#e879f9";
  ctx.shadowColor = "#e879f9";
  ctx.stroke();
  ctx.restore();

  drawTrackPath(ctx, 0);
  ctx.setLineDash([16, 18]);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  // curbs
  for (let i = 0; i < 240; i += 4) {
    if (Math.floor(i / 4) % 2) continue;
    for (const side of [-1, 1]) {
      const p = trackPoint(i / 240, side * (ROAD / 2 + 5));
      ctx.fillStyle = side < 0 ? "#ef4444" : "#f8fafc";
      circle(ctx, p.x, p.y, 3.5);
      ctx.fill();
    }
  }

  // start line
  const s1 = trackPoint(0, -ROAD / 2);
  const s2 = trackPoint(0, ROAD / 2);
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 6;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(s1.x, s1.y);
  ctx.lineTo(s2.x, s2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const spot of [0.2, 0.55, 0.82]) {
    const p = trackPoint(spot, 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = "rgba(250, 204, 21, 0.75)";
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 12 - 5, -12);
      ctx.lineTo(k * 12 + 5, 0);
      ctx.lineTo(k * 12 - 5, 12);
      ctx.lineTo(k * 12 - 1, 0);
      ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx, s.particles);

  for (const r of s.rivals) {
    const p = trackPoint(r.t, r.offset);
    drawCar(ctx, p.x, p.y, p.angle, r.color, false);
  }
  const p = trackPoint(s.progress, s.offset);
  drawCar(ctx, p.x, p.y, p.angle, s.boost > 0 ? "#f0abfc" : "#38bdf8", true);

  // grandstand
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(CX - 90, CY - 28, 180, 56);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "800 16px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("NEON CIRCUIT", CX, CY - 8);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 12px ui-sans-serif, system-ui";
  ctx.fillText(`${LAPS} laps`, CX, CY + 13);
}

export const neonCircuit: VideoDefinition<State> = {
  slug: "neon-circuit",
  width: W,
  height: H,
  hint: "Hold ↑, W, Space, or the pointer to accelerate. Steer with ← →. Stay on the track, hit yellow boost arrows, and finish 3 laps.",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "Gas", key: "up", hold: true },
    { label: "Brake", key: "down", hold: true },
    { label: "▶", key: "right", hold: true },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const position =
      1 +
      s.rivals.filter((r) => r.lap - 1 + r.t > s.lap - 1 + s.progress).length;
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? `Finished P${s.finishedPlace || position}` : "Neon Circuit",
      stats: [
        { label: "Lap", value: `${Math.min(s.lap, LAPS)}/${LAPS}` },
        { label: "Place", value: `${s.status === "won" ? s.finishedPlace || position : position}/4` },
        { label: "Time", value: `${s.time.toFixed(1)}s` },
      ],
      message: `time ${s.time.toFixed(1)}s`,
      summary: `Neon Circuit • finished in ${s.time.toFixed(1)}s • ${s.score.toLocaleString()} pts`,
    };
  },
};
