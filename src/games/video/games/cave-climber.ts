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

const W = 480;
const H = 680;

interface Platform {
  x: number;
  y: number;
  w: number;
  kind: "normal" | "moving" | "crumble" | "spring";
  vx: number;
  broken: boolean;
  fade: number;
}

interface Gem {
  x: number;
  y: number;
  taken: boolean;
}

interface State {
  status: VideoStatus;
  x: number;
  y: number;
  vx: number;
  vy: number;
  camera: number;
  platforms: Platform[];
  gems: Gem[];
  highest: number;
  score: number;
  gemCount: number;
  nextY: number;
  t: number;
  facing: number;
  particles: Particle[];
  popups: Popup[];
  squash: number;
}

function create(): State {
  const s: State = {
    status: "ready",
    x: W / 2,
    y: H - 120,
    vx: 0,
    vy: -760,
    camera: 0,
    platforms: [{ x: W / 2 - 60, y: H - 80, w: 120, kind: "normal", vx: 0, broken: false, fade: 1 }],
    gems: [],
    highest: 0,
    score: 0,
    gemCount: 0,
    nextY: H - 80,
    t: 0,
    facing: 1,
    particles: [],
    popups: [],
    squash: 0,
  };
  while (s.nextY > -H) addPlatform(s);
  return s;
}

function addPlatform(s: State) {
  const height = s.highest;
  const gap = Math.min(105, 62 + height / 180);
  s.nextY -= rand(gap * 0.75, gap);
  const roll = Math.random();
  let kind: Platform["kind"] = "normal";
  if (height > 600 && roll < 0.16) kind = "crumble";
  else if (height > 300 && roll < 0.38) kind = "moving";
  else if (roll > 0.93) kind = "spring";
  const w = kind === "spring" ? 58 : rand(64, 92);
  const p: Platform = {
    x: rand(10, W - w - 10),
    y: s.nextY,
    w,
    kind,
    vx: kind === "moving" ? rand(45, 90) * (Math.random() < 0.5 ? -1 : 1) : 0,
    broken: false,
    fade: 1,
  };
  s.platforms.push(p);
  if (Math.random() < 0.22 && kind !== "crumble") {
    s.gems.push({ x: p.x + p.w / 2, y: p.y - 30, taken: false });
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.squash = Math.max(0, s.squash - dt * 5);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  for (const p of s.platforms) {
    if (p.kind === "moving") {
      p.x += p.vx * dt;
      if (p.x < 5 || p.x + p.w > W - 5) p.vx *= -1;
    }
    if (p.broken) p.fade -= dt * 2;
  }

  if (s.status !== "playing") return;

  let dir = 0;
  if (input.down("left") || input.down("a")) dir -= 1;
  if (input.down("right") || input.down("d")) dir += 1;
  if (dir === 0 && input.pointer.down) {
    const diff = input.pointer.x - s.x;
    if (Math.abs(diff) > 8) dir = Math.sign(diff) * Math.min(1, Math.abs(diff) / 60);
  }
  s.vx += (dir * 330 - s.vx) * Math.min(1, dt * 10);
  if (Math.abs(s.vx) > 10) s.facing = s.vx > 0 ? 1 : -1;
  s.x += s.vx * dt;
  if (s.x < -16) s.x = W + 16;
  if (s.x > W + 16) s.x = -16;

  const prevY = s.y;
  s.vy += 1500 * dt;
  s.y += s.vy * dt;

  if (s.vy > 0) {
    for (const p of s.platforms) {
      if (p.broken) continue;
      const feetPrev = prevY + 18;
      const feet = s.y + 18;
      if (feetPrev <= p.y + 4 && feet >= p.y && s.x + 13 > p.x && s.x - 13 < p.x + p.w) {
        if (p.kind === "crumble") {
          p.broken = true;
          s.vy = -700;
          burst(s.particles, p.x + p.w / 2, p.y, "#a16207", 12, 130);
        } else if (p.kind === "spring") {
          s.vy = -1180;
          s.squash = 1;
          burst(s.particles, s.x, p.y, "#f472b6", 12, 140);
        } else {
          s.vy = -760;
          s.squash = 1;
        }
        s.y = p.y - 18;
        break;
      }
    }
  }

  const screenY = s.y - s.camera;
  if (screenY < H * 0.42) {
    s.camera -= H * 0.42 - screenY;
  }
  const climbed = Math.max(0, Math.floor(-s.camera / 5));
  s.highest = Math.max(s.highest, climbed);

  for (const g of s.gems) {
    if (!g.taken && Math.hypot(g.x - s.x, g.y - s.y) < 28) {
      g.taken = true;
      s.gemCount += 1;
      burst(s.particles, g.x, g.y, "#67e8f9", 12, 140);
    }
  }

  while (s.nextY > s.camera - 100) addPlatform(s);
  s.platforms = s.platforms.filter((p) => p.y < s.camera + H + 60 && p.fade > 0);
  s.gems = s.gems.filter((g) => !g.taken && g.y < s.camera + H + 60);

  s.score = s.highest + s.gemCount * 50;

  if (s.y - s.camera > H + 40) {
    s.status = "over";
    burst(s.particles, s.x, H - 10, "#86efac", 16, 160);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const depth = Math.min(1, s.highest / 5000);
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, depth > 0.5 ? "#0f172a" : "#082f49"],
    [1, depth > 0.5 ? "#1e1b4b" : "#134e4a"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // cave walls
  for (const side of [0, 1]) {
    ctx.fillStyle = "#1c1917";
    ctx.beginPath();
    if (side === 0) {
      ctx.moveTo(0, 0);
      for (let y = 0; y <= H; y += 20) {
        const wy = y + s.camera;
        ctx.lineTo(18 + Math.sin(wy * 0.03) * 10 + Math.sin(wy * 0.11) * 5, y);
      }
      ctx.lineTo(0, H);
    } else {
      ctx.moveTo(W, 0);
      for (let y = 0; y <= H; y += 20) {
        const wy = y + s.camera;
        ctx.lineTo(W - 18 - Math.sin(wy * 0.027 + 1) * 10 - Math.sin(wy * 0.09) * 5, y);
      }
      ctx.lineTo(W, H);
    }
    ctx.fill();
  }

  // crystals on walls
  for (let i = 0; i < 16; i++) {
    const wy = i * 97;
    const y = ((wy - s.camera) % (H + 100) + H + 100) % (H + 100) - 50;
    const left = i % 2 === 0;
    const x = left ? 16 : W - 16;
    ctx.fillStyle = i % 3 === 0 ? "rgba(232, 121, 249, 0.55)" : "rgba(45, 212, 191, 0.5)";
    ctx.beginPath();
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x + (left ? 12 : -12), y);
    ctx.lineTo(x, y + 14);
    ctx.lineTo(x + (left ? 3 : -3), y);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, -s.camera);

  for (const p of s.platforms) {
    ctx.globalAlpha = Math.max(0, p.fade);
    const colors: Record<Platform["kind"], [string, string]> = {
      normal: ["#4ade80", "#166534"],
      moving: ["#60a5fa", "#1d4ed8"],
      crumble: ["#d6a15f", "#78350f"],
      spring: ["#f9a8d4", "#be185d"],
    };
    const [top, bottom] = colors[p.kind];
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(p.x + 3, p.y + 5, p.w, 14);
    const g = ctx.createLinearGradient(0, p.y, 0, p.y + 16);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, 16, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(p.x + 6, p.y + 3, p.w - 12, 3);

    if (p.kind === "crumble") {
      ctx.strokeStyle = "rgba(69, 26, 3, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + p.w * 0.3, p.y);
      ctx.lineTo(p.x + p.w * 0.4, p.y + 8);
      ctx.lineTo(p.x + p.w * 0.34, p.y + 16);
      ctx.moveTo(p.x + p.w * 0.65, p.y);
      ctx.lineTo(p.x + p.w * 0.58, p.y + 9);
      ctx.lineTo(p.x + p.w * 0.68, p.y + 16);
      ctx.stroke();
    }
    if (p.kind === "spring") {
      ctx.strokeStyle = "#fce7f3";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const x = p.x + 14 + (i * (p.w - 28)) / 6;
        const y = p.y - (i % 2 === 0 ? 2 : 10);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (p.kind === "moving") {
      ctx.fillStyle = "#dbeafe";
      ctx.font = "800 10px ui-sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.vx > 0 ? "››" : "‹‹", p.x + p.w / 2, p.y + 11);
    }
    ctx.globalAlpha = 1;
  }

  for (const gem of s.gems) {
    const bob = Math.sin(s.t * 4 + gem.x) * 3;
    ctx.save();
    ctx.translate(gem.x, gem.y + bob);
    ctx.rotate(Math.PI / 4);
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#67e8f9";
    ctx.fillRect(-8, -8, 16, 16);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(-5, -5, 5, 5);
    ctx.restore();
  }

  // climber
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.scale(s.facing * (1 + s.squash * 0.15), 1 - s.squash * 0.15);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(0, 19, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.ellipse(0, 4, 15, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fef3c7";
  ctx.beginPath();
  ctx.ellipse(2, 8, 8, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // helmet lamp
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(0, -5, 14, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-15, -6, 30, 4);
  ctx.fillStyle = "#fef08a";
  ctx.shadowColor = "#fde047";
  ctx.shadowBlur = 14;
  circle(ctx, 9, -8, 4);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#fff";
  circle(ctx, 6, 1, 4);
  ctx.fill();
  ctx.fillStyle = "#111";
  circle(ctx, 7.5, 1, 2);
  ctx.fill();

  ctx.fillStyle = "#92400e";
  ctx.fillRect(-10, 15, 7, 5);
  ctx.fillRect(3, 15, 7, 5);
  ctx.restore();

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  // light cone
  const lx = s.x;
  const ly = s.y - s.camera - 8;
  const cone = ctx.createRadialGradient(lx, ly, 5, lx, ly, 150);
  cone.addColorStop(0, "rgba(253, 224, 71, 0.13)");
  cone.addColorStop(1, "rgba(253, 224, 71, 0)");
  ctx.fillStyle = cone;
  ctx.fillRect(0, 0, W, H);
}

export const caveClimber: VideoDefinition<State> = {
  slug: "cave-climber",
  width: W,
  height: H,
  hint: "The climber bounces automatically. Steer with ← →, A D, or by holding the pointer on either side. Climb as high as you can and collect gems.",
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
      title: s.status === "over" ? "Fell down" : "Cave Climber",
      stats: [
        { label: "Height", value: `${s.highest}m` },
        { label: "Gems", value: String(s.gemCount) },
      ],
      summary: `Cave Climber • ${s.highest}m • ${s.gemCount} gems • ${s.score.toLocaleString()} pts`,
    };
  },
};
