import {
  burst,
  circle,
  drawParticles,
  updateParticles,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 700;
const H = 600;
const CX = W / 2;
const CY = H / 2;
const SEGMENTS = 16;

interface Wall {
  z: number;
  gap: number;
  gapSize: number;
  passed: boolean;
  hue: number;
}

interface State {
  status: VideoStatus;
  angle: number;
  walls: Wall[];
  spawn: number;
  score: number;
  passed: number;
  speed: number;
  t: number;
  lives: number;
  flash: number;
  particles: Particle[];
  rotation: number;
}

function create(): State {
  return {
    status: "ready",
    angle: 0,
    walls: [],
    spawn: 0.6,
    score: 0,
    passed: 0,
    speed: 0.55,
    t: 0,
    lives: 3,
    flash: 0,
    particles: [],
    rotation: 0,
  };
}

function angleDiff(a: number, b: number) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.flash = Math.max(0, s.flash - dt * 2);
  s.rotation += dt * 0.15;
  updateParticles(s.particles, dt);
  if (s.status !== "playing") {
    for (const w of s.walls) w.z -= dt * 0.15;
    return;
  }

  let turn = 0;
  if (input.down("left") || input.down("a")) turn -= 1;
  if (input.down("right") || input.down("d")) turn += 1;
  if (turn === 0 && input.pointer.down) {
    const pointerAngle = Math.atan2(input.pointer.y - CY, input.pointer.x - CX);
    const diff = angleDiff(pointerAngle, s.angle);
    s.angle += diff * Math.min(1, dt * 7);
  }
  s.angle += turn * 3.4 * dt;

  s.speed = Math.min(1.25, 0.55 + s.passed * 0.012);
  s.spawn -= dt;
  if (s.spawn <= 0) {
    s.walls.push({
      z: 1,
      gap: Math.floor(Math.random() * SEGMENTS),
      gapSize: s.passed > 25 ? 2 : 3,
      passed: false,
      hue: (s.passed * 23) % 360,
    });
    s.spawn = Math.max(0.48, 0.95 - s.passed * 0.008);
  }

  for (const wall of s.walls) {
    const prev = wall.z;
    wall.z -= s.speed * dt;
    if (!wall.passed && prev > 0.08 && wall.z <= 0.08) {
      wall.passed = true;
      const segAngle = (Math.PI * 2) / SEGMENTS;
      const relative = s.angle - s.rotation;
      const playerSeg = Math.floor((((relative % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / segAngle);
      let inside = false;
      for (let k = 0; k < wall.gapSize; k++) {
        if ((wall.gap + k) % SEGMENTS === playerSeg) inside = true;
      }
      // also accept if angle is near gap center, segment check is enough
      if (inside) {
        s.passed += 1;
        s.score += 20 + Math.floor(s.passed / 5) * 5;
        const px = CX + Math.cos(s.angle) * 250;
        const py = CY + Math.sin(s.angle) * 250;
        burst(s.particles, px, py, `hsl(${wall.hue}, 90%, 65%)`, 10, 120);
      } else {
        s.lives -= 1;
        s.flash = 1;
        const px = CX + Math.cos(s.angle) * 250;
        const py = CY + Math.sin(s.angle) * 250;
        burst(s.particles, px, py, "#f87171", 22, 220);
        if (s.lives <= 0) {
          s.status = "over";
          return;
        }
      }
    }
  }
  s.walls = s.walls.filter((w) => w.z > -0.05);
  s.score = Math.max(s.score, Math.floor(s.t * 5));
}

function radiusFor(z: number) {
  return 18 + (1 - z) * 330;
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const bg = ctx.createRadialGradient(CX, CY, 10, CX, CY, 420);
  bg.addColorStop(0, "#fdf4ff");
  bg.addColorStop(0.08, "#7e22ce");
  bg.addColorStop(0.45, "#1e1b4b");
  bg.addColorStop(1, "#03020a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // tunnel ribs
  for (let i = 12; i >= 0; i--) {
    const z = ((i / 12 + s.t * s.speed * 0.35) % 1);
    const r = radiusFor(z);
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.12 + (1 - z) * 0.25})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let k = 0; k <= SEGMENTS; k++) {
      const a = (k / SEGMENTS) * Math.PI * 2 + s.rotation;
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r * 0.86;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(196, 181, 253, 0.16)";
  for (let k = 0; k < SEGMENTS; k++) {
    const a = (k / SEGMENTS) * Math.PI * 2 + s.rotation;
    ctx.beginPath();
    ctx.moveTo(CX + Math.cos(a) * 18, CY + Math.sin(a) * 15);
    ctx.lineTo(CX + Math.cos(a) * 360, CY + Math.sin(a) * 310);
    ctx.stroke();
  }

  const walls = [...s.walls].sort((a, b) => b.z - a.z);
  const segAngle = (Math.PI * 2) / SEGMENTS;
  for (const wall of walls) {
    const rOuter = radiusFor(wall.z);
    const rInner = radiusFor(Math.min(1, wall.z + 0.035));
    for (let k = 0; k < SEGMENTS; k++) {
      let open = false;
      for (let g = 0; g < wall.gapSize; g++) if ((wall.gap + g) % SEGMENTS === k) open = true;
      const a1 = k * segAngle + s.rotation;
      const a2 = (k + 1) * segAngle + s.rotation;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a1) * rInner, CY + Math.sin(a1) * rInner * 0.86);
      ctx.lineTo(CX + Math.cos(a1) * rOuter, CY + Math.sin(a1) * rOuter * 0.86);
      ctx.lineTo(CX + Math.cos(a2) * rOuter, CY + Math.sin(a2) * rOuter * 0.86);
      ctx.lineTo(CX + Math.cos(a2) * rInner, CY + Math.sin(a2) * rInner * 0.86);
      ctx.closePath();
      if (open) {
        ctx.fillStyle = `hsla(${wall.hue + 140}, 90%, 60%, ${0.08 + (1 - wall.z) * 0.18})`;
      } else {
        const light = 35 + (1 - wall.z) * 25;
        ctx.fillStyle = `hsla(${wall.hue}, 85%, ${light}%, ${0.55 + (1 - wall.z) * 0.4})`;
      }
      ctx.fill();
      ctx.strokeStyle = open ? `hsla(${wall.hue + 140}, 100%, 75%, 0.8)` : "rgba(255,255,255,0.25)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // ship on rim
  const shipR = 265;
  const sx = CX + Math.cos(s.angle) * shipR;
  const sy = CY + Math.sin(s.angle) * shipR * 0.86;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(s.angle + Math.PI / 2);
  ctx.shadowColor = "#67e8f9";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#e0f2fe";
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(14, 12);
  ctx.lineTo(0, 6);
  ctx.lineTo(-14, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#06b6d4";
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 5);
  ctx.lineTo(-5, 5);
  ctx.fill();
  ctx.restore();

  // target marker showing current segment
  drawParticles(ctx, s.particles);

  if (s.flash > 0) {
    ctx.fillStyle = `rgba(239, 68, 68, ${s.flash * 0.3})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  circle(ctx, CX, CY, 10);
  ctx.fill();
}

export const starTunnel: VideoDefinition<State> = {
  slug: "star-tunnel",
  width: W,
  height: H,
  hint: "Steer around the tunnel with ← →, or drag the pointer around the ring. Line up with the glowing open gap in each wall.",
  touchButtons: [
    { label: "◀ Rotate", key: "left", hold: true },
    { label: "Rotate ▶", key: "right", hold: true },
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
      title: s.status === "over" ? "Hull breached" : "Star Tunnel",
      stats: [
        { label: "Gates", value: String(s.passed) },
        { label: "Shields", value: String(Math.max(0, s.lives)) },
      ],
      summary: `Star Tunnel • ${s.score.toLocaleString()} pts • ${s.passed} gates`,
    };
  },
};
