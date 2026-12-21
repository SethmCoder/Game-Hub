import {
  burst,
  circle,
  clamp,
  drawParticles,
  drawPopups,
  lerp,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 500;
const GX = 190;

interface Ring {
  x: number;
  y: number;
  taken: boolean;
}

interface State {
  status: VideoStatus;
  y: number;
  vy: number;
  distance: number;
  score: number;
  rings: Ring[];
  ringsTaken: number;
  t: number;
  spawn: number;
  particles: Particle[];
  popups: Popup[];
  tilt: number;
  trail: { x: number; y: number }[];
}

function terrain(x: number): number {
  return (
    390 +
    Math.sin(x * 0.006) * 48 +
    Math.sin(x * 0.017 + 1.3) * 24 +
    Math.sin(x * 0.041 + 0.4) * 8
  );
}

function ceiling(x: number): number {
  return 55 + Math.sin(x * 0.008 + 2) * 25 + Math.sin(x * 0.023) * 10;
}

function create(): State {
  return {
    status: "ready",
    y: 220,
    vy: 0,
    distance: 0,
    score: 0,
    rings: [],
    ringsTaken: 0,
    t: 0,
    spawn: 300,
    particles: [],
    popups: [],
    tilt: 0,
    trail: [],
  };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  if (s.status !== "playing") return;

  let targetVy = 40;
  if (input.pointer.down || input.pointer.y !== H / 2) {
    const diff = input.pointer.y - s.y;
    targetVy = clamp(diff * 4.2, -280, 280);
  }
  if (input.down("up") || input.down("w")) targetVy = -270;
  if (input.down("down") || input.down("s")) targetVy = 270;
  s.vy = lerp(s.vy, targetVy, Math.min(1, dt * 5));
  s.y += s.vy * dt;
  s.tilt = lerp(s.tilt, s.vy / 500, Math.min(1, dt * 8));

  const speed = Math.min(430, 240 + s.distance * 0.012);
  s.distance += speed * dt;
  s.score = Math.floor(s.distance / 15) + s.ringsTaken * 50;

  s.spawn -= speed * dt;
  if (s.spawn <= 0) {
    const worldX = s.distance + W + 40;
    const top = ceiling(worldX) + 55;
    const bottom = terrain(worldX) - 55;
    s.rings.push({ x: worldX, y: top + Math.random() * Math.max(10, bottom - top), taken: false });
    s.spawn = 260 + Math.random() * 180;
  }

  for (const ring of s.rings) {
    const screenX = ring.x - s.distance;
    if (!ring.taken && Math.abs(screenX - GX) < 18 && Math.abs(ring.y - s.y) < 36) {
      ring.taken = true;
      s.ringsTaken += 1;
      burst(s.particles, screenX, ring.y, "#fde047", 16, 170);
      s.popups.push({ x: screenX, y: ring.y - 40, text: "+50", color: "#fef08a", life: 0.8, maxLife: 0.8 });
    }
  }
  s.rings = s.rings.filter((r) => r.x - s.distance > -60);

  s.trail.push({ x: GX - 28, y: s.y });
  if (s.trail.length > 24) s.trail.shift();
  for (const p of s.trail) p.x -= speed * dt;

  const world = s.distance + GX;
  if (s.y + 10 > terrain(world) || s.y - 10 < ceiling(world)) {
    s.status = "over";
    burst(s.particles, GX, s.y, "#fb923c", 28, 260);
  }

  if (Math.random() < 0.3) {
    s.particles.push({
      x: GX - 30,
      y: s.y + 4,
      vx: -120,
      vy: randWind(),
      life: 0.6,
      maxLife: 0.6,
      size: 2,
      color: "rgba(255,255,255,0.6)",
    });
  }
}

function randWind() {
  return (Math.random() - 0.5) * 30;
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1e3a8a"],
    [0.35, "#f97316"],
    [0.7, "#fdba74"],
    [1, "#fde68a"],
  ]);
  ctx.fillRect(0, 0, W, H);

  const sun = ctx.createRadialGradient(650, 190, 5, 650, 190, 110);
  sun.addColorStop(0, "rgba(255, 251, 235, 1)");
  sun.addColorStop(0.3, "rgba(254, 215, 170, 0.85)");
  sun.addColorStop(1, "rgba(254, 215, 170, 0)");
  ctx.fillStyle = sun;
  ctx.fillRect(520, 60, 260, 260);

  // far mountains
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = layer === 0 ? "rgba(124, 58, 237, 0.28)" : "rgba(91, 33, 182, 0.35)";
    ctx.beginPath();
    ctx.moveTo(0, H);
    const factor = layer === 0 ? 0.08 : 0.2;
    for (let x = 0; x <= W; x += 12) {
      const wx = x + s.distance * factor;
      const y = 250 + layer * 45 + Math.sin(wx * 0.004 + layer) * 50 + Math.sin(wx * 0.011) * 20;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.fill();
  }

  // upper cliff
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, ceiling(x + s.distance));
  ctx.lineTo(W, 0);
  ctx.closePath();
  const cliff = verticalGradient(ctx, 0, 110, [
    [0, "#3f2a56"],
    [1, "#7c4a6b"],
  ]);
  ctx.fillStyle = cliff;
  ctx.fill();
  ctx.strokeStyle = "#f9a8d4";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = ceiling(x + s.distance);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // ground
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) ctx.lineTo(x, terrain(x + s.distance));
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = verticalGradient(ctx, 300, H, [
    [0, "#365314"],
    [0.15, "#4d3b2a"],
    [1, "#1c1410"],
  ]);
  ctx.fill();
  ctx.strokeStyle = "#a3e635";
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 6) {
    const y = terrain(x + s.distance);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // trees on ridges
  for (let i = 0; i < 30; i++) {
    const wx = Math.floor((s.distance + i * 47) / 47) * 47 + ((i * 13) % 20);
    const x = wx - s.distance;
    if (x < -20 || x > W + 20) continue;
    if (Math.sin(wx * 0.37) < 0.2) continue;
    const y = terrain(wx);
    ctx.fillStyle = "#14532d";
    ctx.beginPath();
    ctx.moveTo(x, y - 26);
    ctx.lineTo(x - 9, y + 2);
    ctx.lineTo(x + 9, y + 2);
    ctx.fill();
  }

  for (const ring of s.rings) {
    if (ring.taken) continue;
    const x = ring.x - s.distance;
    ctx.save();
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 16;
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(x, ring.y, 10 + Math.sin(s.t * 4) * 2, 36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#fef9c3";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  s.trail.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  // glider
  ctx.save();
  ctx.translate(GX, s.y);
  ctx.rotate(s.tilt * 0.6);
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  ctx.beginPath();
  ctx.ellipse(0, 18, 34, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const wing = ctx.createLinearGradient(-40, -8, 40, 4);
  wing.addColorStop(0, "#ef4444");
  wing.addColorStop(0.5, "#fbbf24");
  wing.addColorStop(1, "#ef4444");
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-46, 2);
  ctx.quadraticCurveTo(0, -18, 46, 2);
  ctx.quadraticCurveTo(0, -4, -46, 2);
  ctx.fill();
  ctx.strokeStyle = "#7f1d1d";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-18, -3);
  ctx.lineTo(0, 13);
  ctx.lineTo(18, -3);
  ctx.stroke();

  // pilot
  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  ctx.ellipse(0, 13, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fde68a";
  circle(ctx, 5, 10, 4);
  ctx.fill();
  ctx.restore();

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const ridgeGlider: VideoDefinition<State> = {
  slug: "ridge-glider",
  width: W,
  height: H,
  hint: "Move the pointer up and down, or hold ↑ and ↓, to steer the glider. Fly through golden rings and avoid the cliffs.",
  touchButtons: [
    { label: "Climb", key: "up", hold: true },
    { label: "Dive", key: "down", hold: true },
  ],
  create,
  begin(s) {
    if (s.status === "ready") {
      s.status = "playing";
    }
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "over" ? "Glider crashed" : "Ridge Glider",
      stats: [
        { label: "Rings", value: String(s.ringsTaken) },
        { label: "Distance", value: `${Math.floor(s.distance / 10)}m` },
      ],
      summary: `Ridge Glider • ${s.score.toLocaleString()} pts • ${s.ringsTaken} rings`,
    };
  },
};
