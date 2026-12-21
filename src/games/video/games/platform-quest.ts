import {
  burst,
  circle,
  drawParticles,
  drawPopups,
  overlaps,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 520;
const TILE = 40;
const ROWS = 13;

// # ground, = platform, C coin, E enemy, F flag, ^ spikes, P player start, M moving? 
const LEVELS: string[][] = [
  [
    "............................................................",
    "............................................................",
    "............................................................",
    "..............................C.C...........................",
    "............................======..............C.C.C.......",
    "..............C.C..............................=======......",
    ".............=====..........E...............................",
    "......................................................F.....",
    ".......C.............C.C...........^^..........E.....===....",
    "......===...........=====.........====.......=====..........",
    "P..............E........................E...................",
    "####################..#############..#######################",
    "####################..#############..#######################",
  ],
  [
    "............................................................",
    ".................................................C.C.C......",
    "................................................======......",
    ".................C.C........................................",
    "................=====.............C...C.....................",
    ".................................=======..........E.........",
    ".......C................................................F...",
    "......===.......E...........^^.................E.......===..",
    "...............====........====..............=====..........",
    "...C........................................................",
    "P.###..........C..........E........C.C..........^^..........",
    "######...#########...##########..########...################",
    "######...#########...##########..########...################",
  ],
  [
    "............................................................",
    "............................................................",
    ".....................................C.C.C..................",
    ".................C..................=======.................",
    "................===.........................................",
    "...........................E....................C.C.........",
    "..........C..............=====.................=====...F....",
    ".........===..........................................====..",
    "................^^.............C.C.........E................",
    "....E..........====...........=====......=====.....^^.......",
    "P..===.................E.........................====.......",
    "#########..##########..#########...#######..################",
    "#########..##########..#########...#######..################",
  ],
];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Enemy {
  x: number;
  y: number;
  vx: number;
  minX: number;
  maxX: number;
  alive: boolean;
}

interface Coin {
  x: number;
  y: number;
  taken: boolean;
}

interface State {
  status: VideoStatus;
  level: number;
  solids: Rect[];
  spikes: Rect[];
  enemies: Enemy[];
  coins: Coin[];
  flag: { x: number; y: number };
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  facing: number;
  camera: number;
  lives: number;
  score: number;
  coinCount: number;
  invulnerable: number;
  t: number;
  particles: Particle[];
  popups: Popup[];
  levelWidth: number;
  jumpHeld: boolean;
  transition: number;
  spawnX: number;
  spawnY: number;
}

function loadLevel(s: State, level: number) {
  const map = LEVELS[level];
  s.level = level;
  s.solids = [];
  s.spikes = [];
  s.enemies = [];
  s.coins = [];
  s.levelWidth = map[0].length * TILE;
  s.flag = { x: s.levelWidth - 80, y: 0 };

  for (let r = 0; r < map.length; r++) {
    const row = map[r];
    let c = 0;
    while (c < row.length) {
      const ch = row[c];
      const x = c * TILE;
      const y = r * TILE;
      if (ch === "#" || ch === "=") {
        let end = c;
        while (end < row.length && row[end] === ch) end++;
        s.solids.push({ x, y, w: (end - c) * TILE, h: TILE });
        c = end;
        continue;
      }
      if (ch === "^") s.spikes.push({ x: x + 4, y: y + 18, w: TILE - 8, h: TILE - 18 });
      if (ch === "C") s.coins.push({ x: x + TILE / 2, y: y + TILE / 2, taken: false });
      if (ch === "E") {
        s.enemies.push({ x, y: y + 8, vx: 55, minX: x - 90, maxX: x + 110, alive: true });
      }
      if (ch === "F") s.flag = { x: x + TILE / 2, y };
      if (ch === "P") {
        s.spawnX = x;
        s.spawnY = y;
      }
      c++;
    }
  }
  s.x = s.spawnX;
  s.y = s.spawnY;
  s.vx = 0;
  s.vy = 0;
  s.camera = 0;
}

function create(): State {
  const s: State = {
    status: "ready",
    level: 0,
    solids: [],
    spikes: [],
    enemies: [],
    coins: [],
    flag: { x: 0, y: 0 },
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    grounded: false,
    facing: 1,
    camera: 0,
    lives: 3,
    score: 0,
    coinCount: 0,
    invulnerable: 0,
    t: 0,
    particles: [],
    popups: [],
    levelWidth: 0,
    jumpHeld: false,
    transition: 0,
    spawnX: 0,
    spawnY: 0,
  };
  loadLevel(s, 0);
  return s;
}

function hurt(s: State) {
  if (s.invulnerable > 0) return;
  s.lives -= 1;
  burst(s.particles, s.x + 14, s.y + 18, "#f87171", 18, 200);
  if (s.lives <= 0) {
    s.status = "over";
    return;
  }
  s.x = s.spawnX;
  s.y = s.spawnY;
  s.vx = 0;
  s.vy = 0;
  s.invulnerable = 1.2;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  if (s.transition > 0) {
    s.transition -= dt;
    if (s.transition <= 0) {
      if (s.level + 1 >= LEVELS.length) {
        s.status = "won";
      } else {
        loadLevel(s, s.level + 1);
      }
    }
    return;
  }
  if (s.status !== "playing") return;
  s.invulnerable = Math.max(0, s.invulnerable - dt);

  let move = 0;
  if (input.down("left") || input.down("a")) move -= 1;
  if (input.down("right") || input.down("d")) move += 1;
  const target = move * 250;
  s.vx += (target - s.vx) * Math.min(1, dt * (s.grounded ? 12 : 6));
  if (move !== 0) s.facing = move;

  const jumpDown = input.down("space") || input.down("up") || input.down("w");
  const jumpPressed = input.pressed("space") || input.pressed("up") || input.pressed("w");
  if (jumpPressed && s.grounded) {
    s.vy = -610;
    s.grounded = false;
    s.jumpHeld = true;
  }
  if (!jumpDown) {
    s.jumpHeld = false;
    if (s.vy < -220) s.vy = -220;
  }

  s.vy += (s.vy < 0 && s.jumpHeld ? 1450 : 1900) * dt;
  s.vy = Math.min(s.vy, 900);

  // horizontal
  s.x += s.vx * dt;
  const pw = 28;
  const ph = 36;
  for (const b of s.solids) {
    if (overlaps(s.x, s.y, pw, ph, b.x, b.y, b.w, b.h)) {
      if (s.vx > 0) s.x = b.x - pw;
      else if (s.vx < 0) s.x = b.x + b.w;
      s.vx = 0;
    }
  }
  s.x = Math.max(0, Math.min(s.levelWidth - pw, s.x));

  // vertical
  s.y += s.vy * dt;
  s.grounded = false;
  for (const b of s.solids) {
    if (overlaps(s.x, s.y, pw, ph, b.x, b.y, b.w, b.h)) {
      if (s.vy > 0) {
        s.y = b.y - ph;
        s.grounded = true;
      } else if (s.vy < 0) {
        s.y = b.y + b.h;
      }
      s.vy = 0;
    }
  }

  if (s.y > ROWS * TILE + 40) {
    s.invulnerable = 0;
    hurt(s);
    return;
  }

  for (const spike of s.spikes) {
    if (overlaps(s.x + 3, s.y + 3, pw - 6, ph - 3, spike.x, spike.y, spike.w, spike.h)) {
      hurt(s);
      return;
    }
  }

  for (const e of s.enemies) {
    if (!e.alive) continue;
    e.x += e.vx * dt;
    if (e.x < e.minX) {
      e.x = e.minX;
      e.vx = Math.abs(e.vx);
    }
    if (e.x > e.maxX) {
      e.x = e.maxX;
      e.vx = -Math.abs(e.vx);
    }
    // keep enemy on ground if it walks off? clamp to platform by reversing near edges handled by range
    if (overlaps(s.x, s.y, pw, ph, e.x, e.y, 32, 32)) {
      if (s.vy > 0 && s.y + ph - e.y < 18) {
        e.alive = false;
        s.vy = -420;
        s.score += 100;
        burst(s.particles, e.x + 16, e.y + 16, "#c084fc", 14, 160);
        s.popups.push({ x: e.x + 16, y: e.y - 10, text: "+100", color: "#e9d5ff", life: 0.7, maxLife: 0.7 });
      } else {
        hurt(s);
        return;
      }
    }
  }

  for (const c of s.coins) {
    if (c.taken) continue;
    if (Math.hypot(c.x - (s.x + pw / 2), c.y - (s.y + ph / 2)) < 26) {
      c.taken = true;
      s.coinCount += 1;
      s.score += 25;
      burst(s.particles, c.x, c.y, "#facc15", 8, 110);
    }
  }

  if (Math.abs(s.x + pw / 2 - s.flag.x) < 24 && s.y + ph > s.flag.y) {
    s.score += 500 + s.lives * 100;
    s.transition = 1.3;
    s.popups.push({
      x: s.flag.x,
      y: s.flag.y - 20,
      text: s.level + 1 >= LEVELS.length ? "Quest complete!" : "Level clear!",
      color: "#fde68a",
      life: 1.2,
      maxLife: 1.2,
    });
    burst(s.particles, s.flag.x, s.flag.y + 20, "#fbbf24", 24, 200);
  }

  const targetCam = Math.max(0, Math.min(s.levelWidth - W, s.x - W * 0.38));
  s.camera += (targetCam - s.camera) * Math.min(1, dt * 8);
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const palettes = [
    [["#38bdf8", 0], ["#bae6fd", 0.7], ["#dcfce7", 1]],
    [["#fb923c", 0], ["#fdba74", 0.6], ["#fef3c7", 1]],
    [["#1e1b4b", 0], ["#4338ca", 0.6], ["#a5b4fc", 1]],
  ] as const;
  const pal = palettes[s.level % palettes.length];
  ctx.fillStyle = verticalGradient(
    ctx,
    0,
    H,
    pal.map(([color, offset]) => [offset, color] as [number, string])
  );
  ctx.fillRect(0, 0, W, H);

  // sun or moon
  ctx.fillStyle = s.level === 2 ? "#fef9c3" : "rgba(255, 251, 235, 0.95)";
  circle(ctx, 760, 80, 36);
  ctx.fill();

  // hills
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = s.level === 2 ? `rgba(99, 102, 241, ${0.25 + layer * 0.15})` : `rgba(34, 197, 94, ${0.22 + layer * 0.18})`;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 10) {
      const wx = x + s.camera * (0.2 + layer * 0.25);
      ctx.lineTo(x, 330 + layer * 40 + Math.sin(wx * 0.008 + layer) * 45);
    }
    ctx.lineTo(W, H);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 6; i++) {
    const x = ((i * 210 - s.camera * 0.12) % (W + 200) + W + 200) % (W + 200) - 100;
    const y = 50 + (i % 3) * 38;
    circle(ctx, x, y, 20);
    ctx.fill();
    circle(ctx, x + 25, y - 12, 27);
    ctx.fill();
    circle(ctx, x + 54, y, 19);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(-Math.round(s.camera), 0);

  for (const b of s.solids) {
    if (b.x + b.w < s.camera - 10 || b.x > s.camera + W + 10) continue;
    const isGround = b.h >= TILE && b.y >= (ROWS - 2) * TILE;
    if (isGround || b.y >= 10 * TILE) {
      ctx.fillStyle = s.level === 2 ? "#312e81" : "#92400e";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = s.level === 2 ? "#818cf8" : "#4ade80";
      ctx.fillRect(b.x, b.y, b.w, 10);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      for (let x = b.x; x < b.x + b.w; x += TILE) {
        ctx.fillRect(x, b.y, 1, b.h);
        ctx.fillRect(x + 8, b.y + 20, 12, 4);
      }
    } else {
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      g.addColorStop(0, s.level === 1 ? "#fbbf24" : "#a16207");
      g.addColorStop(1, s.level === 1 ? "#b45309" : "#713f12");
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(b.x, b.y, b.w, 5);
      ctx.strokeStyle = "rgba(0,0,0,0.25)";
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
      for (let x = b.x + TILE; x < b.x + b.w; x += TILE) {
        ctx.beginPath();
        ctx.moveTo(x, b.y);
        ctx.lineTo(x, b.y + b.h);
        ctx.stroke();
      }
    }
  }

  for (const spike of s.spikes) {
    ctx.fillStyle = "#e2e8f0";
    const count = 3;
    for (let i = 0; i < count; i++) {
      const x = spike.x + (i * spike.w) / count;
      ctx.beginPath();
      ctx.moveTo(x, spike.y + spike.h);
      ctx.lineTo(x + spike.w / count / 2, spike.y);
      ctx.lineTo(x + spike.w / count, spike.y + spike.h);
      ctx.fill();
    }
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(spike.x, spike.y + spike.h - 3, spike.w, 3);
  }

  for (const c of s.coins) {
    if (c.taken) continue;
    const sx = Math.max(0.25, Math.abs(Math.cos(s.t * 5 + c.x)));
    ctx.save();
    ctx.translate(c.x, c.y + Math.sin(s.t * 4 + c.x) * 3);
    ctx.scale(sx, 1);
    ctx.fillStyle = "#d97706";
    circle(ctx, 0, 0, 11);
    ctx.fill();
    ctx.fillStyle = "#facc15";
    circle(ctx, 0, 0, 8);
    ctx.fill();
    ctx.restore();
  }

  // flag
  ctx.fillStyle = "#e5e7eb";
  ctx.fillRect(s.flag.x - 2, s.flag.y - 70, 5, 70 + TILE);
  ctx.fillStyle = "#22c55e";
  ctx.beginPath();
  ctx.moveTo(s.flag.x + 3, s.flag.y - 68);
  ctx.lineTo(s.flag.x + 48, s.flag.y - 52);
  ctx.lineTo(s.flag.x + 3, s.flag.y - 36);
  ctx.fill();
  ctx.fillStyle = "#facc15";
  circle(ctx, s.flag.x, s.flag.y - 72, 5);
  ctx.fill();

  for (const e of s.enemies) {
    if (!e.alive) continue;
    const bob = Math.sin(s.t * 8 + e.x) * 2;
    ctx.fillStyle = "#581c87";
    ctx.beginPath();
    ctx.ellipse(e.x + 16, e.y + 30, 17, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(e.x + 10, e.y + 8 + bob, 2, e.x + 16, e.y + 16, 18);
    g.addColorStop(0, "#e9d5ff");
    g.addColorStop(1, "#7e22ce");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(e.x + 16, e.y + 17 + bob, 16, Math.PI, 0);
    ctx.lineTo(e.x + 32, e.y + 31);
    ctx.lineTo(e.x, e.y + 31);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    circle(ctx, e.x + 10, e.y + 15 + bob, 4);
    ctx.fill();
    circle(ctx, e.x + 22, e.y + 15 + bob, 4);
    ctx.fill();
    ctx.fillStyle = "#1e1b4b";
    circle(ctx, e.x + 10 + (e.vx > 0 ? 1.5 : -1.5), e.y + 15 + bob, 2);
    ctx.fill();
    circle(ctx, e.x + 22 + (e.vx > 0 ? 1.5 : -1.5), e.y + 15 + bob, 2);
    ctx.fill();
  }

  // player
  if (!(s.invulnerable > 0 && Math.floor(s.t * 14) % 2 === 0)) {
    const px = s.x;
    const py = s.y;
    const walk = s.grounded && Math.abs(s.vx) > 20 ? Math.sin(s.t * 16) * 4 : 0;
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(px + 14, py + 37, 14, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(px + 5, py + 27, 7, 9 + walk);
    ctx.fillRect(px + 16, py + 27, 7, 9 - walk);

    ctx.fillStyle = "#2563eb";
    ctx.fillRect(px + 4, py + 15, 20, 15);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(px + 4, py + 13, 20, 5);
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(px + 12, py + 18, 4, 4);

    ctx.fillStyle = "#fecaca";
    circle(ctx, px + 14, py + 8, 9);
    ctx.fill();
    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.arc(px + 14, py + 6, 10, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(px + 14 + (s.facing > 0 ? 0 : -12), py + 3, 12, 4);
    ctx.fillStyle = "#111827";
    circle(ctx, px + 14 + s.facing * 4, py + 8, 1.8);
    ctx.fill();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  if (s.transition > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.45, (1.3 - s.transition) * 0.8)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export const platformQuest: VideoDefinition<State> = {
  slug: "platform-quest",
  width: W,
  height: H,
  hint: "Move with ← → or A D. Jump with Space, ↑, or W. Stomp enemies, collect coins, avoid spikes, and reach the flag on all 3 levels.",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "Jump", key: "space", hold: true },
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
      title: s.status === "over" ? "Out of lives" : "Platform Quest",
      stats: [
        { label: "Level", value: `${s.level + 1}/${LEVELS.length}` },
        { label: "Lives", value: String(Math.max(0, s.lives)) },
        { label: "Coins", value: String(s.coinCount) },
      ],
      message: `${s.coinCount} coins`,
      summary: `Platform Quest • ${s.score.toLocaleString()} pts • ${s.coinCount} coins • level ${s.level + 1}`,
    };
  },
};
