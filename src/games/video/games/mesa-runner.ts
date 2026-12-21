import {
  addPopup,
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
const H = 440;
const GROUND = 350;
const RUNNER_X = 130;

interface Obstacle {
  x: number;
  kind: "cactus" | "tall" | "bird";
  w: number;
  h: number;
  y: number;
  passed: boolean;
}

interface Coin {
  x: number;
  y: number;
  taken: boolean;
}

interface State {
  status: VideoStatus;
  t: number;
  distance: number;
  speed: number;
  y: number;
  vy: number;
  ducking: boolean;
  grounded: boolean;
  obstacles: Obstacle[];
  coins: Coin[];
  spawnIn: number;
  coinsCollected: number;
  score: number;
  particles: Particle[];
  popups: Popup[];
  jumpHeld: boolean;
  night: number;
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    distance: 0,
    speed: 300,
    y: GROUND,
    vy: 0,
    ducking: false,
    grounded: true,
    obstacles: [],
    coins: [],
    spawnIn: 1.1,
    coinsCollected: 0,
    score: 0,
    particles: [],
    popups: [],
    jumpHeld: false,
    night: 0,
  };
}

function runnerBox(s: State) {
  if (s.ducking && s.grounded) {
    return { x: RUNNER_X - 24, y: s.y - 28, w: 54, h: 28 };
  }
  return { x: RUNNER_X - 16, y: s.y - 52, w: 34, h: 52 };
}

function spawn(s: State) {
  const roll = Math.random();
  let obstacle: Obstacle;
  if (s.distance > 500 && roll < 0.28) {
    const high = Math.random() < 0.5;
    obstacle = {
      x: W + 40,
      kind: "bird",
      w: 42,
      h: 24,
      y: high ? GROUND - 72 : GROUND - 38,
      passed: false,
    };
  } else if (roll < 0.62) {
    obstacle = { x: W + 40, kind: "cactus", w: 26, h: 46, y: GROUND - 46, passed: false };
  } else {
    const count = s.distance > 900 && Math.random() < 0.4 ? 2 : 1;
    obstacle = {
      x: W + 40,
      kind: "tall",
      w: 22 + count * 18,
      h: 68,
      y: GROUND - 68,
      passed: false,
    };
  }
  s.obstacles.push(obstacle);

  if (Math.random() < 0.7) {
    const baseY = GROUND - rand(55, 115);
    const start = W + 120;
    for (let i = 0; i < 5; i++) {
      s.coins.push({
        x: start + i * 28,
        y: baseY - Math.sin((i / 4) * Math.PI) * 26,
        taken: false,
      });
    }
  }

  const gapSeconds = Math.max(0.72, 1.35 - s.speed / 900) + rand(0, 0.45);
  s.spawnIn = gapSeconds;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  if (s.status !== "playing") return;

  const jumpKey = input.down("space") || input.down("up") || input.down("w");
  const jumpPressed =
    input.pressed("space") || input.pressed("up") || input.pressed("w") || input.pointer.pressed;
  const duck = input.down("down") || input.down("s");

  s.ducking = duck && s.grounded;

  if (jumpPressed && s.grounded && !duck) {
    s.vy = -690;
    s.grounded = false;
    s.jumpHeld = true;
    burst(s.particles, RUNNER_X, GROUND, "#e7c89a", 6, 90);
  }
  if (!jumpKey) s.jumpHeld = false;

  const gravity = s.vy < 0 && s.jumpHeld ? 1500 : 2250;
  if (!s.grounded) {
    s.vy += gravity * dt;
    if ((input.down("down") || input.down("s")) && s.vy < 500) s.vy += 1800 * dt;
    s.y += s.vy * dt;
    if (s.y >= GROUND) {
      s.y = GROUND;
      s.vy = 0;
      s.grounded = true;
    }
  }

  s.speed = Math.min(620, 300 + s.distance * 0.035);
  const move = s.speed * dt;
  s.distance += move;

  s.spawnIn -= dt;
  if (s.spawnIn <= 0) spawn(s);

  for (const o of s.obstacles) {
    o.x -= move * (o.kind === "bird" ? 1.12 : 1);
    if (!o.passed && o.x + o.w < RUNNER_X - 20) {
      o.passed = true;
      s.score += 5;
    }
  }
  for (const c of s.coins) c.x -= move;

  const box = runnerBox(s);
  for (const o of s.obstacles) {
    const inset = 5;
    if (
      overlaps(
        box.x + inset,
        box.y + inset,
        box.w - inset * 2,
        box.h - inset,
        o.x + inset,
        o.y + inset,
        o.w - inset * 2,
        o.h - inset
      )
    ) {
      s.status = "over";
      burst(s.particles, RUNNER_X, s.y - 24, "#f97316", 24, 260);
      return;
    }
  }

  for (const c of s.coins) {
    if (c.taken) continue;
    if (Math.hypot(c.x - RUNNER_X, c.y - (box.y + box.h / 2)) < 26) {
      c.taken = true;
      s.coinsCollected += 1;
      s.score += 10;
      burst(s.particles, c.x, c.y, "#facc15", 8, 120);
      if (s.coinsCollected % 10 === 0) addPopup(s.popups, RUNNER_X, s.y - 80, "Coin streak!", "#fde68a");
    }
  }

  s.obstacles = s.obstacles.filter((o) => o.x + o.w > -20);
  s.coins = s.coins.filter((c) => !c.taken && c.x > -20);
  s.score = Math.max(s.score, Math.floor(s.distance / 12) + s.coinsCollected * 10);

  const cycle = (s.distance % 6000) / 6000;
  s.night = cycle > 0.5 ? Math.min(1, (cycle - 0.5) * 5) * (cycle < 0.9 ? 1 : Math.max(0, (1 - cycle) * 10)) : 0;

  if (s.grounded && Math.random() < 0.25) {
    s.particles.push({
      x: RUNNER_X - 18,
      y: GROUND - 2,
      vx: -rand(40, 110),
      vy: -rand(10, 40),
      life: 0.45,
      maxLife: 0.45,
      size: rand(2, 4),
      color: "rgba(214, 180, 132, 0.7)",
    });
  }
}

function drawCactus(ctx: CanvasRenderingContext2D, o: Obstacle) {
  ctx.save();
  ctx.fillStyle = "#2f855a";
  ctx.strokeStyle = "#1c5d3d";
  ctx.lineWidth = 2;
  const bodyX = o.x + o.w / 2 - 7;
  roundRect(ctx, bodyX, o.y, 14, o.h, 7);
  ctx.fill();
  ctx.stroke();

  const arms = o.kind === "tall" ? [0.25, 0.55] : [0.38];
  arms.forEach((f, i) => {
    const ay = o.y + o.h * f;
    const side = i % 2 === 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(bodyX + 7, ay + 10);
    ctx.lineTo(bodyX + 7 + side * 14, ay + 10);
    ctx.lineTo(bodyX + 7 + side * 14, ay - 6);
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#2f855a";
    ctx.stroke();
  });

  if (o.kind === "tall" && o.w > 45) {
    roundRect(ctx, o.x + o.w - 18, o.y + 18, 13, o.h - 18, 6);
    ctx.fillStyle = "#38a169";
    ctx.fill();
  }

  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(bodyX + 3, o.y + 5, 3, o.h - 10);
  ctx.restore();
}

function drawBird(ctx: CanvasRenderingContext2D, o: Obstacle, t: number) {
  const flap = Math.sin(t * 16) * 9;
  ctx.save();
  ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
  ctx.fillStyle = "#4c1d95";
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7c3aed";
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.quadraticCurveTo(-18, -18 - flap, -28, -4 - flap);
  ctx.quadraticCurveTo(-14, 2, -4, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.quadraticCurveTo(16, -16 - flap, 26, -3 - flap);
  ctx.quadraticCurveTo(14, 3, 4, 4);
  ctx.fill();
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.moveTo(-16, -2);
  ctx.lineTo(-25, 1);
  ctx.lineTo(-16, 4);
  ctx.fill();
  ctx.fillStyle = "#fff";
  circle(ctx, -10, -3, 2.6);
  ctx.fill();
  ctx.restore();
}

function drawRunner(ctx: CanvasRenderingContext2D, s: State) {
  const box = runnerBox(s);
  const run = s.grounded && s.status !== "over" ? Math.sin(s.t * 18) : 0;
  ctx.save();

  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(RUNNER_X, GROUND + 4, 24, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (s.ducking && s.grounded) {
    ctx.fillStyle = "#c2410c";
    roundRect(ctx, box.x, box.y + 4, box.w, box.h - 4, 12);
    ctx.fill();
    ctx.fillStyle = "#fdba74";
    circle(ctx, box.x + 10, box.y + 10, 10);
    ctx.fill();
    ctx.fillStyle = "#fb923c";
    ctx.beginPath();
    ctx.moveTo(box.x + 4, box.y + 4);
    ctx.lineTo(box.x + 1, box.y - 7);
    ctx.lineTo(box.x + 12, box.y + 2);
    ctx.fill();
    ctx.fillStyle = "#1f2937";
    circle(ctx, box.x + 6, box.y + 8, 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const top = s.y - 52;
  // tail
  ctx.strokeStyle = "#c2410c";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(RUNNER_X + 12, top + 32);
  ctx.quadraticCurveTo(RUNNER_X + 34, top + 30 + run * 3, RUNNER_X + 36, top + 14);
  ctx.stroke();
  ctx.strokeStyle = "#fff7ed";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(RUNNER_X + 34, top + 20);
  ctx.lineTo(RUNNER_X + 36, top + 14);
  ctx.stroke();

  // legs
  ctx.strokeStyle = "#7c2d12";
  ctx.lineWidth = 6;
  const swing = s.grounded ? run * 8 : 4;
  ctx.beginPath();
  ctx.moveTo(RUNNER_X - 6, s.y - 14);
  ctx.lineTo(RUNNER_X - 6 + swing, s.y);
  ctx.moveTo(RUNNER_X + 7, s.y - 14);
  ctx.lineTo(RUNNER_X + 7 - swing, s.y);
  ctx.stroke();

  // body
  const body = ctx.createLinearGradient(RUNNER_X - 16, top, RUNNER_X + 16, s.y);
  body.addColorStop(0, "#fb923c");
  body.addColorStop(1, "#c2410c");
  ctx.fillStyle = body;
  roundRect(ctx, RUNNER_X - 16, top + 16, 32, 30, 12);
  ctx.fill();
  ctx.fillStyle = "#ffedd5";
  roundRect(ctx, RUNNER_X - 8, top + 24, 15, 18, 7);
  ctx.fill();

  // scarf
  ctx.fillStyle = "#14b8a6";
  roundRect(ctx, RUNNER_X - 16, top + 15, 32, 7, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(RUNNER_X + 12, top + 19);
  ctx.lineTo(RUNNER_X + 28 + run * 4, top + 24);
  ctx.lineTo(RUNNER_X + 24 + run * 4, top + 30);
  ctx.lineTo(RUNNER_X + 12, top + 22);
  ctx.fill();

  // head
  ctx.fillStyle = "#fb923c";
  circle(ctx, RUNNER_X - 2, top + 10, 14);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(RUNNER_X - 12, top + 2);
  ctx.lineTo(RUNNER_X - 14, top - 12);
  ctx.lineTo(RUNNER_X - 3, top - 1);
  ctx.moveTo(RUNNER_X + 2, top - 1);
  ctx.lineTo(RUNNER_X + 8, top - 13);
  ctx.lineTo(RUNNER_X + 10, top + 2);
  ctx.fill();
  ctx.fillStyle = "#ffedd5";
  ctx.beginPath();
  ctx.ellipse(RUNNER_X - 12, top + 13, 8, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111827";
  circle(ctx, RUNNER_X - 18, top + 12, 2.2);
  ctx.fill();
  circle(ctx, RUNNER_X - 6, top + 6, 2.4);
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const night = s.night;
  const sky = verticalGradient(ctx, 0, GROUND, [
    [0, night > 0.5 ? "#0b1026" : "#38bdf8"],
    [0.55, night > 0.5 ? "#1e1b4b" : "#7dd3fc"],
    [1, night > 0.5 ? "#312e81" : "#fed7aa"],
  ]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (night > 0.15) {
    ctx.fillStyle = `rgba(255,255,255,${night * 0.8})`;
    for (let i = 0; i < 40; i++) {
      const x = (i * 97) % W;
      const y = (i * 53) % 220;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.fillStyle = `rgba(254, 249, 195, ${night})`;
    circle(ctx, 760, 80, 28);
    ctx.fill();
  } else {
    const sun = ctx.createRadialGradient(760, 85, 4, 760, 85, 70);
    sun.addColorStop(0, "rgba(255, 251, 235, 1)");
    sun.addColorStop(0.4, "rgba(253, 224, 71, 0.9)");
    sun.addColorStop(1, "rgba(253, 224, 71, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(680, 5, 160, 160);
  }

  // distant mesas
  const parallax = s.distance * 0.12;
  ctx.fillStyle = night > 0.5 ? "#312e5f" : "#c08457";
  for (let i = -1; i < 5; i++) {
    const x = i * 260 - (parallax % 260);
    ctx.beginPath();
    ctx.moveTo(x, GROUND);
    ctx.lineTo(x + 30, 230);
    ctx.lineTo(x + 120, 220);
    ctx.lineTo(x + 150, GROUND);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 130, GROUND);
    ctx.lineTo(x + 165, 270);
    ctx.lineTo(x + 225, 265);
    ctx.lineTo(x + 250, GROUND);
    ctx.fill();
  }

  ctx.fillStyle = night > 0.5 ? "rgba(30, 27, 75, 0.75)" : "rgba(180, 110, 70, 0.65)";
  const mid = s.distance * 0.3;
  for (let i = -1; i < 7; i++) {
    const x = i * 170 - (mid % 170);
    ctx.beginPath();
    ctx.ellipse(x + 80, GROUND + 10, 100, 42, 0, Math.PI, 0);
    ctx.fill();
  }

  // clouds
  ctx.fillStyle = night > 0.5 ? "rgba(148, 163, 184, 0.18)" : "rgba(255,255,255,0.82)";
  for (let i = 0; i < 4; i++) {
    const x = ((i * 270 - s.distance * 0.08) % (W + 200) + W + 200) % (W + 200) - 100;
    const y = 55 + (i % 2) * 45;
    circle(ctx, x, y, 18);
    ctx.fill();
    circle(ctx, x + 22, y - 8, 24);
    ctx.fill();
    circle(ctx, x + 48, y, 17);
    ctx.fill();
  }

  // ground
  ctx.fillStyle = verticalGradient(ctx, GROUND, H, [
    [0, night > 0.5 ? "#4c3b63" : "#d6a46a"],
    [1, night > 0.5 ? "#241b38" : "#9a6238"],
  ]);
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = night > 0.5 ? "#a78bfa" : "#f6d7a7";
  ctx.fillRect(0, GROUND, W, 4);

  ctx.strokeStyle = night > 0.5 ? "rgba(196,181,253,0.25)" : "rgba(120, 72, 36, 0.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    const x = ((i * 67 - s.distance) % (W + 60) + W + 60) % (W + 60) - 30;
    const y = GROUND + 18 + ((i * 29) % 60);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 18, y);
    ctx.stroke();
  }

  for (const c of s.coins) {
    const spin = Math.abs(Math.cos(s.t * 6 + c.x * 0.02));
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(Math.max(0.2, spin), 1);
    ctx.fillStyle = "#f59e0b";
    circle(ctx, 0, 0, 10);
    ctx.fill();
    ctx.fillStyle = "#fde047";
    circle(ctx, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#b45309";
    ctx.font = "800 10px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", 0, 1);
    ctx.restore();
  }

  for (const o of s.obstacles) {
    ctx.fillStyle = "rgba(0,0,0,0.15)";
    ctx.beginPath();
    ctx.ellipse(o.x + o.w / 2, GROUND + 3, o.w * 0.55, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (o.kind === "bird") drawBird(ctx, o, s.t);
    else drawCactus(ctx, o);
  }

  drawRunner(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (night > 0) {
    ctx.fillStyle = `rgba(10, 8, 40, ${night * 0.18})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export const mesaRunner: VideoDefinition<State> = {
  slug: "mesa-runner",
  width: W,
  height: H,
  hint: "Space, ↑, or tap to jump. Hold ↓ to duck under high birds. Hold jump for a higher leap.",
  touchButtons: [
    { label: "Jump", key: "space", hold: true },
    { label: "Duck", key: "down", hold: true },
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
      title: s.status === "over" ? "Tumbled!" : "Mesa Runner",
      stats: [
        { label: "Coins", value: String(s.coinsCollected) },
        { label: "Speed", value: `${Math.round(s.speed)}` },
      ],
      message: `${s.coinsCollected} coins`,
      summary: `Mesa Runner • ${s.score.toLocaleString()} pts • ${s.coinsCollected} coins`,
    };
  },
};
