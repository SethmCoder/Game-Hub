import {
  burst,
  circle,
  drawParticles,
  drawPopups,
  overlaps,
  rand,
  roundRect,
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
const PX = 170;

interface Gate {
  x: number;
  gapY: number;
  gapH: number;
  w: number;
  passed: boolean;
  kind: "tower" | "laser";
}

interface Coin {
  x: number;
  y: number;
}

interface State {
  status: VideoStatus;
  y: number;
  vy: number;
  t: number;
  distance: number;
  gates: Gate[];
  coins: Coin[];
  spawn: number;
  lives: number;
  invulnerable: number;
  coinsCollected: number;
  score: number;
  particles: Particle[];
  popups: Popup[];
  thrusting: boolean;
}

function create(): State {
  return {
    status: "ready",
    y: H / 2,
    vy: 0,
    t: 0,
    distance: 0,
    gates: [],
    coins: [],
    spawn: 0.8,
    lives: 3,
    invulnerable: 0,
    coinsCollected: 0,
    score: 0,
    particles: [],
    popups: [],
    thrusting: false,
  };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  if (s.status !== "playing") return;

  s.thrusting = input.down("space") || input.down("up") || input.down("w") || input.pointer.down;
  s.vy += (s.thrusting ? -1450 : 1050) * dt;
  s.vy = Math.max(-430, Math.min(470, s.vy));
  s.y += s.vy * dt;

  if (s.thrusting && Math.random() < 0.8) {
    s.particles.push({
      x: PX - 16,
      y: s.y + 16,
      vx: rand(-90, -30),
      vy: rand(120, 240),
      life: 0.35,
      maxLife: 0.35,
      size: rand(3, 6),
      color: Math.random() < 0.5 ? "#fb923c" : "#fde047",
    });
  }

  const speed = Math.min(430, 250 + s.distance * 0.025);
  s.distance += speed * dt;
  s.invulnerable = Math.max(0, s.invulnerable - dt);

  s.spawn -= dt;
  if (s.spawn <= 0) {
    const gapH = Math.max(150, 205 - s.distance / 180);
    const gapY = rand(gapH / 2 + 30, H - gapH / 2 - 30);
    s.gates.push({
      x: W + 50,
      gapY,
      gapH,
      w: 54,
      passed: false,
      kind: Math.random() < 0.3 && s.distance > 1200 ? "laser" : "tower",
    });
    for (let i = 0; i < 4; i++) {
      s.coins.push({ x: W + 140 + i * 34, y: gapY + Math.sin(i) * 18 });
    }
    s.spawn = Math.max(1.05, 1.7 - s.distance / 9000);
  }

  for (const g of s.gates) g.x -= speed * dt;
  for (const c of s.coins) c.x -= speed * dt;

  const player = { x: PX - 18, y: s.y - 15, w: 38, h: 30 };
  let hit = s.y < 14 || s.y > H - 14;

  for (const g of s.gates) {
    const topH = g.gapY - g.gapH / 2;
    const bottomY = g.gapY + g.gapH / 2;
    if (
      overlaps(player.x, player.y, player.w, player.h, g.x, 0, g.w, topH) ||
      overlaps(player.x, player.y, player.w, player.h, g.x, bottomY, g.w, H - bottomY)
    ) {
      hit = true;
    }
    if (!g.passed && g.x + g.w < PX) {
      g.passed = true;
      s.score += 15;
    }
  }

  if (hit && s.invulnerable <= 0) {
    s.lives -= 1;
    s.invulnerable = 1.4;
    burst(s.particles, PX, s.y, "#f87171", 20, 220);
    s.y = H / 2;
    s.vy = 0;
    s.gates = s.gates.filter((g) => g.x > PX + 180 || g.x + g.w < PX - 40);
    if (s.lives <= 0) {
      s.status = "over";
      return;
    }
  }

  for (const c of s.coins) {
    if (Math.hypot(c.x - PX, c.y - s.y) < 26) {
      c.x = -100;
      s.coinsCollected += 1;
      s.score += 10;
      burst(s.particles, c.x === -100 ? PX : c.x, c.y, "#facc15", 6, 100);
    }
  }

  s.gates = s.gates.filter((g) => g.x + g.w > -10);
  s.coins = s.coins.filter((c) => c.x > -10);
  s.score = Math.max(s.score, Math.floor(s.distance / 20) + s.coinsCollected * 10);
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#09051d"],
    [0.55, "#24104a"],
    [1, "#0f172a"],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + layer * 0.2})`;
    const speed = 12 + layer * 28;
    for (let i = 0; i < 45; i++) {
      const x = ((i * 83 + layer * 31 - s.distance * speed * 0.002) % W + W) % W;
      const y = (i * 47 + layer * 19) % H;
      ctx.fillRect(x, y, 1 + layer * 0.6, 1 + layer * 0.6);
    }
  }

  // distant skyline
  ctx.fillStyle = "rgba(76, 29, 149, 0.45)";
  for (let i = 0; i < 18; i++) {
    const x = ((i * 64 - s.distance * 0.15) % (W + 80) + W + 80) % (W + 80) - 40;
    const h = 50 + ((i * 37) % 90);
    ctx.fillRect(x, H - h, 48, h);
    ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
    for (let wy = H - h + 10; wy < H - 8; wy += 16) ctx.fillRect(x + 10, wy, 5, 6);
    ctx.fillStyle = "rgba(76, 29, 149, 0.45)";
  }

  for (const g of s.gates) {
    const topH = g.gapY - g.gapH / 2;
    const bottomY = g.gapY + g.gapH / 2;
    const laser = g.kind === "laser";
    const grad = ctx.createLinearGradient(g.x, 0, g.x + g.w, 0);
    if (laser) {
      grad.addColorStop(0, "#7f1d1d");
      grad.addColorStop(0.5, "#fb7185");
      grad.addColorStop(1, "#7f1d1d");
    } else {
      grad.addColorStop(0, "#1e293b");
      grad.addColorStop(0.4, "#64748b");
      grad.addColorStop(1, "#0f172a");
    }
    ctx.fillStyle = grad;
    roundRect(ctx, g.x, -4, g.w, topH + 4, 8);
    ctx.fill();
    roundRect(ctx, g.x, bottomY, g.w, H - bottomY + 4, 8);
    ctx.fill();

    ctx.shadowColor = laser ? "#fb7185" : "#22d3ee";
    ctx.shadowBlur = 14;
    ctx.fillStyle = laser ? "#fecdd3" : "#67e8f9";
    ctx.fillRect(g.x - 3, topH - 8, g.w + 6, 8);
    ctx.fillRect(g.x - 3, bottomY, g.w + 6, 8);
    ctx.shadowBlur = 0;

    if (laser) {
      ctx.strokeStyle = "rgba(251, 113, 133, 0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(g.x + g.w / 2, topH);
      ctx.lineTo(g.x + g.w / 2, bottomY);
      ctx.stroke();
    }
  }

  for (const c of s.coins) {
    ctx.fillStyle = "#fbbf24";
    circle(ctx, c.x, c.y, 9);
    ctx.fill();
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 2;
    circle(ctx, c.x, c.y, 5);
    ctx.stroke();
  }

  drawParticles(ctx, s.particles);

  if (!(s.invulnerable > 0 && Math.floor(s.t * 12) % 2 === 0)) {
    ctx.save();
    ctx.translate(PX, s.y);
    ctx.rotate(Math.max(-0.35, Math.min(0.4, s.vy / 1100)));

    // jetpack
    ctx.fillStyle = "#94a3b8";
    roundRect(ctx, -24, -14, 13, 28, 5);
    ctx.fill();
    ctx.fillStyle = "#ef4444";
    roundRect(ctx, -22, -10, 4, 18, 2);
    ctx.fill();

    const suit = ctx.createLinearGradient(-14, -16, 18, 16);
    suit.addColorStop(0, "#e0f2fe");
    suit.addColorStop(1, "#38bdf8");
    ctx.fillStyle = suit;
    roundRect(ctx, -13, -15, 31, 30, 12);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    roundRect(ctx, 2, -10, 17, 13, 6);
    ctx.fill();
    ctx.fillStyle = "#67e8f9";
    roundRect(ctx, 5, -8, 11, 7, 3);
    ctx.fill();

    ctx.fillStyle = "#f97316";
    roundRect(ctx, -10, 9, 22, 6, 3);
    ctx.fill();
    ctx.restore();
  }

  // ceiling and floor glow
  ctx.fillStyle = "rgba(34, 211, 238, 0.8)";
  ctx.fillRect(0, 0, W, 3);
  ctx.fillRect(0, H - 3, W, 3);
  drawPopups(ctx, s.popups);
}

export const jetstream: VideoDefinition<State> = {
  slug: "jetstream",
  width: W,
  height: H,
  hint: "Hold Space, ↑, or the pointer to rise. Release to descend. Fly through the openings and collect coins.",
  touchButtons: [{ label: "Thrust", key: "space", hold: true }],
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
      title: s.status === "over" ? "Jetpack down" : "Jetstream",
      stats: [
        { label: "Lives", value: "♥".repeat(Math.max(0, s.lives)) || "0" },
        { label: "Coins", value: String(s.coinsCollected) },
      ],
      summary: `Jetstream • ${s.score.toLocaleString()} pts • ${s.coinsCollected} coins`,
    };
  },
};
