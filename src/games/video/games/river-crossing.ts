import {
  burst,
  circle,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const COLS = 13;
const ROWS = 13;
const CELL = 48;
const W = COLS * CELL;
const H = ROWS * CELL;

// row 0 homes, rows 1-5 river, row 6 median, rows 7-11 road, row 12 start
interface Mover {
  x: number;
  w: number;
  speed: number;
  color: string;
  kind: "car" | "truck" | "log" | "turtle";
}

interface Lane {
  row: number;
  movers: Mover[];
}

interface State {
  status: VideoStatus;
  col: number;
  row: number;
  x: number;
  lives: number;
  score: number;
  homes: boolean[];
  lanes: Lane[];
  timeLeft: number;
  level: number;
  t: number;
  hop: number;
  particles: Particle[];
  popups: Popup[];
  cooldown: number;
  reached: number;
}

const HOME_COLS = [1, 4, 6, 8, 11];

function makeLanes(level: number): Lane[] {
  const boost = 1 + (level - 1) * 0.16;
  const lanes: Lane[] = [];
  const river = [
    { row: 1, speed: 62, kind: "log" as const, w: 3, count: 3, color: "#92400e" },
    { row: 2, speed: -78, kind: "turtle" as const, w: 2, count: 4, color: "#15803d" },
    { row: 3, speed: 92, kind: "log" as const, w: 4, count: 2, color: "#a16207" },
    { row: 4, speed: -58, kind: "log" as const, w: 2, count: 4, color: "#78350f" },
    { row: 5, speed: 70, kind: "turtle" as const, w: 3, count: 3, color: "#166534" },
  ];
  const road = [
    { row: 7, speed: -95, kind: "car" as const, w: 1.5, count: 3, color: "#ef4444" },
    { row: 8, speed: 75, kind: "truck" as const, w: 2.4, count: 2, color: "#f8fafc" },
    { row: 9, speed: -125, kind: "car" as const, w: 1.5, count: 3, color: "#3b82f6" },
    { row: 10, speed: 105, kind: "car" as const, w: 1.5, count: 3, color: "#eab308" },
    { row: 11, speed: -70, kind: "truck" as const, w: 2.4, count: 2, color: "#a855f7" },
  ];
  for (const spec of [...river, ...road]) {
    const movers: Mover[] = [];
    const spacing = W / spec.count;
    for (let i = 0; i < spec.count; i++) {
      movers.push({
        x: i * spacing + (spec.row % 2) * 20,
        w: spec.w * CELL,
        speed: spec.speed * boost,
        color: spec.color,
        kind: spec.kind,
      });
    }
    lanes.push({ row: spec.row, movers });
  }
  return lanes;
}

function create(): State {
  return {
    status: "ready",
    col: 6,
    row: 12,
    x: 6 * CELL + CELL / 2,
    lives: 3,
    score: 0,
    homes: HOME_COLS.map(() => false),
    lanes: makeLanes(1),
    timeLeft: 40,
    level: 1,
    t: 0,
    hop: 0,
    particles: [],
    popups: [],
    cooldown: 0,
    reached: 0,
  };
}

function resetFrog(s: State) {
  s.col = 6;
  s.row = 12;
  s.x = s.col * CELL + CELL / 2;
  s.timeLeft = Math.max(24, 40 - (s.level - 1) * 3);
}

function loseLife(s: State, reason: string) {
  s.lives -= 1;
  burst(s.particles, s.x, s.row * CELL + CELL / 2, "#f87171", 18, 180);
  s.popups.push({ x: s.x, y: s.row * CELL, text: reason, color: "#fecaca", life: 0.9, maxLife: 0.9 });
  if (s.lives <= 0) {
    s.status = "over";
    return;
  }
  resetFrog(s);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.hop = Math.max(0, s.hop - dt * 5);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  for (const lane of s.lanes) {
    for (const m of lane.movers) {
      m.x += m.speed * dt * (s.status === "playing" ? 1 : 0.25);
      if (m.speed > 0 && m.x > W + 10) m.x = -m.w - 10;
      if (m.speed < 0 && m.x + m.w < -10) m.x = W + 10;
    }
  }

  if (s.status !== "playing") return;

  s.cooldown = Math.max(0, s.cooldown - dt);
  s.timeLeft -= dt;
  if (s.timeLeft <= 0) {
    loseLife(s, "Time!");
    return;
  }

  let dx = 0;
  let dy = 0;
  if (s.cooldown <= 0) {
    if (input.pressed("up") || input.pressed("w")) dy = -1;
    else if (input.pressed("down") || input.pressed("s")) dy = 1;
    else if (input.pressed("left") || input.pressed("a")) dx = -1;
    else if (input.pressed("right") || input.pressed("d")) dx = 1;
    else if (input.pointer.released) {
      const sx = input.pointer.x - input.pointer.startX;
      const sy = input.pointer.y - input.pointer.startY;
      if (Math.hypot(sx, sy) > 24) {
        if (Math.abs(sx) > Math.abs(sy)) dx = sx > 0 ? 1 : -1;
        else dy = sy > 0 ? 1 : -1;
      } else {
        dy = -1;
      }
    }
  }

  const lane = s.lanes.find((l) => l.row === s.row);
  const onRiver = s.row >= 1 && s.row <= 5;

  if (dx !== 0 || dy !== 0) {
    s.cooldown = 0.11;
    s.hop = 1;
    const nextCol = Math.max(0, Math.min(COLS - 1, Math.round((s.x - CELL / 2) / CELL) + dx));
    const nextRow = Math.max(0, Math.min(ROWS - 1, s.row + dy));
    if (dy < 0 && nextRow < s.row) s.score += 10;
    s.row = nextRow;
    if (!onRiver || dy !== 0 || dx !== 0) {
      if (dx !== 0 || !onRiver) s.x = nextCol * CELL + CELL / 2;
      else if (dy !== 0) s.x = Math.max(CELL / 2, Math.min(W - CELL / 2, s.x));
    }
    s.col = nextCol;
  }

  const currentLane = s.lanes.find((l) => l.row === s.row);
  if (s.row >= 7 && s.row <= 11 && currentLane) {
    const hit = currentLane.movers.some((m) => s.x > m.x + 4 && s.x < m.x + m.w - 4);
    if (hit) {
      loseLife(s, "Squashed!");
      return;
    }
  }

  if (s.row >= 1 && s.row <= 5 && currentLane) {
    const platform = currentLane.movers.find((m) => s.x > m.x + 2 && s.x < m.x + m.w - 2);
    if (!platform) {
      loseLife(s, "Splash!");
      return;
    }
    s.x += platform.speed * dt;
    if (s.x < 8 || s.x > W - 8) {
      loseLife(s, "Swept away!");
      return;
    }
  }
  void lane;

  if (s.row === 0) {
    const homeIndex = HOME_COLS.findIndex((c) => Math.abs(s.x - (c * CELL + CELL / 2)) < CELL * 0.55);
    if (homeIndex === -1 || s.homes[homeIndex]) {
      loseLife(s, "Blocked!");
      return;
    }
    s.homes[homeIndex] = true;
    s.reached += 1;
    s.score += 100 + Math.ceil(s.timeLeft) * 5;
    burst(s.particles, HOME_COLS[homeIndex] * CELL + CELL / 2, CELL / 2, "#86efac", 18, 160);
    if (s.homes.every(Boolean)) {
      s.level += 1;
      s.score += 500;
      s.homes = HOME_COLS.map(() => false);
      s.lanes = makeLanes(s.level);
      s.lives = Math.min(5, s.lives + 1);
      s.popups.push({ x: W / 2, y: H / 2, text: `Level ${s.level}`, color: "#fde68a", life: 1.4, maxLife: 1.4 });
    }
    resetFrog(s);
  }
}

function drawMover(ctx: CanvasRenderingContext2D, m: Mover, y: number, t: number) {
  const cy = y + CELL / 2;
  if (m.kind === "log") {
    const g = ctx.createLinearGradient(0, y + 8, 0, y + CELL - 8);
    g.addColorStop(0, "#d6a15f");
    g.addColorStop(0.5, m.color);
    g.addColorStop(1, "#5b3414");
    ctx.fillStyle = g;
    roundRect(ctx, m.x, y + 9, m.w, CELL - 18, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(60, 30, 10, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m.x + 14, cy - 5);
    ctx.lineTo(m.x + m.w - 14, cy - 5);
    ctx.moveTo(m.x + 20, cy + 6);
    ctx.lineTo(m.x + m.w - 22, cy + 6);
    ctx.stroke();
    ctx.strokeStyle = "#e7c18b";
    circle(ctx, m.x + 10, cy, 7);
    ctx.stroke();
    circle(ctx, m.x + m.w - 10, cy, 7);
    ctx.stroke();
    return;
  }
  if (m.kind === "turtle") {
    const count = Math.round(m.w / CELL);
    for (let i = 0; i < count; i++) {
      const x = m.x + i * CELL + CELL / 2;
      ctx.fillStyle = "#14532d";
      circle(ctx, x, cy, 18);
      ctx.fill();
      ctx.fillStyle = m.color;
      circle(ctx, x, cy, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(187, 247, 208, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 10, cy);
      ctx.lineTo(x + 10, cy);
      ctx.moveTo(x, cy - 10);
      ctx.lineTo(x, cy + 10);
      ctx.stroke();
      ctx.fillStyle = "#86efac";
      circle(ctx, x + (m.speed > 0 ? 17 : -17), cy + Math.sin(t * 5) * 2, 5);
      ctx.fill();
    }
    return;
  }

  const top = y + 8;
  const height = CELL - 16;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  roundRect(ctx, m.x + 3, top + 4, m.w, height, 8);
  ctx.fill();
  const g = ctx.createLinearGradient(0, top, 0, top + height);
  g.addColorStop(0, "#ffffff55");
  g.addColorStop(0.15, m.color);
  g.addColorStop(1, m.color);
  ctx.fillStyle = g;
  roundRect(ctx, m.x, top, m.w, height, 8);
  ctx.fill();

  ctx.fillStyle = "#1e293b";
  if (m.kind === "truck") {
    ctx.fillStyle = "#bae6fd";
    roundRect(ctx, m.speed > 0 ? m.x + m.w - 28 : m.x + 8, top + 5, 18, height - 10, 3);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillRect(m.speed > 0 ? m.x + 8 : m.x + 34, top + 6, m.w - 44, height - 12);
  } else {
    ctx.fillStyle = "#bae6fd";
    roundRect(ctx, m.x + m.w * 0.28, top + 5, m.w * 0.44, height - 10, 4);
    ctx.fill();
  }
  ctx.fillStyle = "#111827";
  for (const wx of [m.x + 10, m.x + m.w - 22]) {
    ctx.fillRect(wx, top - 2, 12, 4);
    ctx.fillRect(wx, top + height - 2, 12, 4);
  }
}

function drawFrog(ctx: CanvasRenderingContext2D, x: number, y: number, hop: number, scale = 1) {
  ctx.save();
  ctx.translate(x, y - hop * 8);
  ctx.scale(scale * (1 + hop * 0.08), scale * (1 - hop * 0.05));
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(0, 15, 16, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.ellipse(-13, 8, 7, 5, 0.4, 0, Math.PI * 2);
  ctx.ellipse(13, 8, 7, 5, -0.4, 0, Math.PI * 2);
  ctx.fill();
  const body = ctx.createRadialGradient(-4, -6, 2, 0, 0, 18);
  body.addColorStop(0, "#86efac");
  body.addColorStop(1, "#15803d");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 2, 16, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#bbf7d0";
  ctx.beginPath();
  ctx.ellipse(0, 7, 8, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const ex of [-8, 8]) {
    ctx.fillStyle = "#f0fdf4";
    circle(ctx, ex, -10, 6);
    ctx.fill();
    ctx.fillStyle = "#052e16";
    circle(ctx, ex, -11, 3);
    ctx.fill();
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  for (let row = 0; row < ROWS; row++) {
    const y = row * CELL;
    if (row === 0) ctx.fillStyle = "#14532d";
    else if (row <= 5) ctx.fillStyle = row % 2 ? "#1d4ed8" : "#2563eb";
    else if (row === 6 || row === 12) ctx.fillStyle = "#3f6212";
    else ctx.fillStyle = row % 2 ? "#27272a" : "#303036";
    ctx.fillRect(0, y, W, CELL);
  }

  // water shimmer
  ctx.strokeStyle = "rgba(191, 219, 254, 0.25)";
  ctx.lineWidth = 2;
  for (let row = 1; row <= 5; row++) {
    for (let i = 0; i < 6; i++) {
      const x = ((i * 120 + s.t * (row % 2 ? 30 : -24)) % (W + 80) + W + 80) % (W + 80) - 40;
      const y = row * CELL + 14 + ((i * 13) % 20);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 10, y - 4, x + 20, y);
      ctx.stroke();
    }
  }

  // road markings
  ctx.fillStyle = "rgba(250, 204, 21, 0.65)";
  for (let row = 8; row <= 11; row++) {
    for (let x = 0; x < W; x += 42) ctx.fillRect(x, row * CELL - 1, 22, 2);
  }

  // grass texture
  ctx.fillStyle = "rgba(190, 242, 100, 0.35)";
  for (const row of [6, 12]) {
    for (let i = 0; i < 30; i++) {
      const x = (i * 47 + row * 13) % W;
      ctx.fillRect(x, row * CELL + 8 + ((i * 17) % 30), 3, 6);
    }
  }

  // home bank
  ctx.fillStyle = "#166534";
  ctx.fillRect(0, 0, W, CELL);
  HOME_COLS.forEach((c, i) => {
    const x = c * CELL + CELL / 2;
    ctx.fillStyle = "#052e16";
    ctx.beginPath();
    ctx.ellipse(x, CELL / 2 + 4, 22, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f766e";
    ctx.beginPath();
    ctx.ellipse(x, CELL / 2 + 6, 17, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    if (s.homes[i]) drawFrog(ctx, x, CELL / 2 + 2, 0, 0.8);
    else {
      ctx.fillStyle = "rgba(134, 239, 172, 0.25)";
      circle(ctx, x, CELL / 2 + 4, 6 + Math.sin(s.t * 3 + i) * 2);
      ctx.fill();
    }
  });
  ctx.fillStyle = "#15803d";
  for (let c = 0; c < COLS; c++) {
    if (HOME_COLS.some((h) => Math.abs(h - c) <= 0)) continue;
    const near = HOME_COLS.some((h) => Math.abs(h - c) < 1);
    if (near) continue;
    ctx.beginPath();
    ctx.arc(c * CELL + CELL / 2, 8, 26, 0, Math.PI);
    ctx.fill();
  }

  for (const lane of s.lanes) {
    for (const m of lane.movers) drawMover(ctx, m, lane.row * CELL, s.t);
  }

  if (s.status !== "over" || Math.floor(s.t * 8) % 2 === 0) {
    drawFrog(ctx, s.x, s.row * CELL + CELL / 2, s.hop);
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  // timer bar
  const ratio = Math.max(0, s.timeLeft / Math.max(24, 40 - (s.level - 1) * 3));
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(W - 150, H - 12, 140, 6);
  ctx.fillStyle = ratio < 0.25 ? "#ef4444" : "#4ade80";
  ctx.fillRect(W - 150, H - 12, 140 * ratio, 6);
}

export const riverCrossing: VideoDefinition<State> = {
  slug: "river-crossing",
  width: W,
  height: H,
  hint: "Use arrow keys, WASD, or swipe to hop. Dodge traffic, ride logs and turtles, and fill all five homes.",
  touchButtons: [
    { label: "◀", key: "left" },
    { label: "▲", key: "up" },
    { label: "▼", key: "down" },
    { label: "▶", key: "right" },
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
      title: s.status === "over" ? "Out of lives" : "River Crossing",
      stats: [
        { label: "Lives", value: String(Math.max(0, s.lives)) },
        { label: "Level", value: String(s.level) },
        { label: "Homes", value: `${s.homes.filter(Boolean).length}/5` },
      ],
      summary: `River Crossing • ${s.score.toLocaleString()} pts • level ${s.level} • ${s.reached} crossings`,
    };
  },
};
