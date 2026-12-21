import {
  burst,
  drawParticles,
  drawPopups,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 520;
const H = 680;
const BLOCK_H = 34;
const BASE_Y = H - 90;

interface Block {
  x: number;
  w: number;
  level: number;
  hue: number;
}

interface Falling {
  x: number;
  y: number;
  w: number;
  vy: number;
  vx: number;
  rot: number;
  vr: number;
  hue: number;
}

interface State {
  status: VideoStatus;
  blocks: Block[];
  movingX: number;
  movingW: number;
  dir: number;
  speed: number;
  score: number;
  perfects: number;
  combo: number;
  camera: number;
  falling: Falling[];
  particles: Particle[];
  popups: Popup[];
  t: number;
  flash: number;
}

function create(): State {
  return {
    status: "ready",
    blocks: [{ x: W / 2 - 110, w: 220, level: 0, hue: 190 }],
    movingX: 20,
    movingW: 220,
    dir: 1,
    speed: 190,
    score: 0,
    perfects: 0,
    combo: 0,
    camera: 0,
    falling: [],
    particles: [],
    popups: [],
    t: 0,
    flash: 0,
  };
}

function blockY(level: number, camera: number) {
  return BASE_Y - level * BLOCK_H + camera;
}

function drop(s: State) {
  const top = s.blocks[s.blocks.length - 1];
  const left = Math.max(s.movingX, top.x);
  const right = Math.min(s.movingX + s.movingW, top.x + top.w);
  const overlap = right - left;
  const level = top.level + 1;
  const y = blockY(level, s.camera);
  const hue = (190 + level * 17) % 360;

  if (overlap <= 2) {
    s.falling.push({
      x: s.movingX,
      y,
      w: s.movingW,
      vy: -120,
      vx: s.dir * 120,
      rot: 0,
      vr: s.dir * 3,
      hue,
    });
    s.status = "over";
    burst(s.particles, s.movingX + s.movingW / 2, y, "#f87171", 24, 240);
    return;
  }

  const diff = Math.abs(s.movingX - top.x);
  let placedX = left;
  let placedW = overlap;
  if (diff <= 6) {
    placedX = top.x;
    placedW = top.w;
    s.combo += 1;
    s.perfects += 1;
    s.score += 20 + s.combo * 5;
    s.flash = 1;
    s.popups.push({
      x: W / 2,
      y: y - 18,
      text: s.combo > 1 ? `Perfect ×${s.combo}` : "Perfect!",
      color: "#fde68a",
      life: 0.9,
      maxLife: 0.9,
    });
    if (s.combo >= 3) placedW = Math.min(240, placedW + 8);
    burst(s.particles, placedX + placedW / 2, y, "#fef08a", 14, 150);
  } else {
    s.combo = 0;
    s.score += 10;
    if (s.movingX < top.x) {
      s.falling.push({ x: s.movingX, y, w: top.x - s.movingX, vy: 0, vx: -70, rot: 0, vr: -2.5, hue });
    }
    if (s.movingX + s.movingW > top.x + top.w) {
      const cutX = top.x + top.w;
      s.falling.push({
        x: cutX,
        y,
        w: s.movingX + s.movingW - cutX,
        vy: 0,
        vx: 70,
        rot: 0,
        vr: 2.5,
        hue,
      });
    }
    burst(s.particles, left, y + BLOCK_H / 2, `hsl(${hue}, 80%, 70%)`, 6, 90);
  }

  s.blocks.push({ x: placedX, w: placedW, level, hue });
  if (s.blocks.length > 40) s.blocks.shift();
  s.movingW = placedW;
  s.dir = level % 2 === 0 ? 1 : -1;
  s.movingX = s.dir > 0 ? -placedW : W;
  s.speed = Math.min(470, 190 + level * 9);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.flash = Math.max(0, s.flash - dt * 3);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  for (const f of s.falling) {
    f.vy += 900 * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.rot += f.vr * dt;
  }
  s.falling = s.falling.filter((f) => f.y < H + 100);

  const top = s.blocks[s.blocks.length - 1];
  const targetCamera = Math.max(0, (top.level - 8) * BLOCK_H);
  s.camera += (targetCamera - s.camera) * Math.min(1, dt * 6);

  if (s.status !== "playing") return;

  s.movingX += s.dir * s.speed * dt;
  if (s.movingX + s.movingW > W + s.movingW * 0.4 && s.dir > 0) s.dir = -1;
  if (s.movingX < -s.movingW * 0.4 && s.dir < 0) s.dir = 1;

  if (input.pressed("space") || input.pressed("up") || input.pressed("enter") || input.pointer.pressed) {
    drop(s);
  }
}

function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  hue: number,
  depth = true
) {
  const front = ctx.createLinearGradient(x, y, x, y + BLOCK_H);
  front.addColorStop(0, `hsl(${hue}, 85%, 66%)`);
  front.addColorStop(1, `hsl(${hue}, 75%, 42%)`);
  ctx.fillStyle = front;
  ctx.fillRect(x, y, w, BLOCK_H - 2);

  if (depth) {
    ctx.fillStyle = `hsl(${hue}, 80%, 78%)`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y - 8);
    ctx.lineTo(x + w + 10, y - 8);
    ctx.lineTo(x + w, y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `hsl(${hue}, 65%, 32%)`;
    ctx.beginPath();
    ctx.moveTo(x + w, y);
    ctx.lineTo(x + w + 10, y - 8);
    ctx.lineTo(x + w + 10, y + BLOCK_H - 10);
    ctx.lineTo(x + w, y + BLOCK_H - 2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(x + 4, y + 4, Math.max(0, w - 8), 3);
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, BLOCK_H - 3);
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const topLevel = s.blocks[s.blocks.length - 1].level;
  const shift = (topLevel * 12) % 360;
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, `hsl(${(220 + shift) % 360}, 55%, 16%)`],
    [0.6, `hsl(${(250 + shift) % 360}, 45%, 24%)`],
    [1, `hsl(${(280 + shift) % 360}, 40%, 14%)`],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  for (let i = 0; i < 50; i++) {
    const x = (i * 71) % W;
    const y = ((i * 97 + s.camera * 0.3) % H + H) % H;
    ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
  }

  // moon
  ctx.fillStyle = "rgba(254, 243, 199, 0.9)";
  ctx.beginPath();
  ctx.arc(410, 90, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `hsl(${(250 + shift) % 360}, 45%, 24%)`;
  ctx.beginPath();
  ctx.arc(424, 80, 30, 0, Math.PI * 2);
  ctx.fill();

  // skyline
  ctx.fillStyle = "rgba(15, 10, 35, 0.75)";
  for (let i = 0; i < 12; i++) {
    const bh = 60 + ((i * 53) % 120);
    ctx.fillRect(i * 46, H - bh, 40, bh);
  }
  ctx.fillStyle = "rgba(253, 224, 71, 0.35)";
  for (let i = 0; i < 12; i++) {
    const bh = 60 + ((i * 53) % 120);
    for (let y = H - bh + 12; y < H - 10; y += 18) {
      if ((i + y) % 3 !== 0) ctx.fillRect(i * 46 + 8 + ((y / 18) % 2) * 14, y, 6, 8);
    }
  }

  // pedestal
  const baseY = blockY(0, s.camera) + BLOCK_H;
  if (baseY < H + 40) {
    ctx.fillStyle = "#312e81";
    ctx.fillRect(W / 2 - 140, baseY, 290, H);
    ctx.fillStyle = "#4338ca";
    ctx.fillRect(W / 2 - 140, baseY, 290, 8);
  }

  for (const b of s.blocks) {
    const y = blockY(b.level, s.camera);
    if (y > H || y < -BLOCK_H) continue;
    drawBlock(ctx, b.x, y, b.w, b.hue);
  }

  for (const f of s.falling) {
    ctx.save();
    ctx.translate(f.x + f.w / 2, f.y + BLOCK_H / 2);
    ctx.rotate(f.rot);
    drawBlock(ctx, -f.w / 2, -BLOCK_H / 2, f.w, f.hue, false);
    ctx.restore();
  }

  if (s.status === "playing" || s.status === "ready") {
    const level = topLevel + 1;
    const y = blockY(level, s.camera);
    const hue = (190 + level * 17) % 360;
    ctx.globalAlpha = s.status === "ready" ? 0.85 : 1;
    drawBlock(ctx, s.movingX, y, s.movingW, hue);
    ctx.globalAlpha = 1;

    // crane cable
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(s.movingX + s.movingW / 2, 0);
    ctx.lineTo(s.movingX + s.movingW / 2, y - 8);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.flash > 0) {
    ctx.fillStyle = `rgba(253, 224, 71, ${s.flash * 0.12})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`Height ${topLevel}`, 16, 26);
}

export const towerStack: VideoDefinition<State> = {
  slug: "tower-stack",
  width: W,
  height: H,
  hint: "Tap, click, or press Space to drop the moving block. Line it up with the block below to keep the tower wide.",
  touchButtons: [{ label: "Drop", key: "space" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const height = s.blocks[s.blocks.length - 1].level;
    return {
      score: s.score,
      status: s.status,
      title: s.status === "over" ? "Tower toppled" : "Tower Stack",
      stats: [
        { label: "Height", value: String(height) },
        { label: "Perfect", value: String(s.perfects) },
      ],
      summary: `Tower Stack • height ${height} • ${s.score.toLocaleString()} pts • ${s.perfects} perfect drops`,
    };
  },
};
