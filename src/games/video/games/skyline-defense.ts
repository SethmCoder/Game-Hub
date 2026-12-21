import {
  burst,
  circle,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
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

const W = 960;
const H = 600;
const GROUND = 548;
const TOTAL_WAVES = 8;
const BLAST_RADIUS = 68;

interface City {
  x: number;
  alive: boolean;
  width: number;
  height: number;
  ruin: number;
  palette: number;
}

interface Battery {
  x: number;
  y: number;
  ammo: number;
  maxAmmo: number;
  alive: boolean;
  flash: number;
}

interface Missile {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  speed: number;
  progress: number;
  length: number;
  alive: boolean;
  split: boolean;
  splitAt: number;
  kind: "missile" | "splitter" | "fast";
  trail: { x: number; y: number }[];
}

interface Interceptor {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  speed: number;
  alive: boolean;
  battery: number;
}

interface Blast {
  x: number;
  y: number;
  age: number;
  duration: number;
  maxRadius: number;
  radius: number;
  hostile: boolean;
}

interface Spawn {
  time: number;
  tx: number;
  ty: number;
  kind: Missile["kind"];
  sx: number;
}

interface Building {
  x: number;
  w: number;
  h: number;
  windows: number;
  shade: number;
}

interface State {
  status: VideoStatus;
  t: number;
  wave: number;
  cities: City[];
  batteries: Battery[];
  missiles: Missile[];
  interceptors: Interceptor[];
  blasts: Blast[];
  queue: Spawn[];
  waveTime: number;
  intermission: number;
  score: number;
  destroyed: number;
  ammoFired: number;
  particles: Particle[];
  popups: Popup[];
  crossX: number;
  crossY: number;
  pointerSeen: boolean;
  shake: number;
  banner: string;
  bannerTimer: number;
  stars: { x: number; y: number; r: number; phase: number }[];
  skyline: Building[];
  flash: number;
  waveClearing: boolean;
}

const CITY_X = [170, 275, 380, 580, 685, 790];
const BATTERY_X = [62, 480, 898];

function makeSkyline(): Building[] {
  const list: Building[] = [];
  let x = 0;
  let seed = 19;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  while (x < W) {
    const w = 28 + rnd() * 46;
    const h = 35 + rnd() * 115;
    list.push({ x, w, h, windows: Math.floor(rnd() * 3), shade: rnd() });
    x += w + 2 + rnd() * 8;
  }
  return list;
}

function makeStars() {
  const stars = [];
  for (let i = 0; i < 90; i++) {
    stars.push({
      x: (i * 137.5) % W,
      y: (i * 71.3) % 390,
      r: 0.6 + ((i * 17) % 10) / 8,
      phase: i * 0.7,
    });
  }
  return stars;
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    wave: 0,
    cities: CITY_X.map((x, i) => ({
      x,
      alive: true,
      width: 72 + (i % 3) * 8,
      height: 42 + ((i * 13) % 24),
      ruin: 0,
      palette: i % 3,
    })),
    batteries: BATTERY_X.map((x) => ({
      x,
      y: GROUND - 18,
      ammo: 12,
      maxAmmo: 12,
      alive: true,
      flash: 0,
    })),
    missiles: [],
    interceptors: [],
    blasts: [],
    queue: [],
    waveTime: 0,
    intermission: 1.2,
    score: 0,
    destroyed: 0,
    ammoFired: 0,
    particles: [],
    popups: [],
    crossX: W / 2,
    crossY: 230,
    pointerSeen: false,
    shake: 0,
    banner: "",
    bannerTimer: 0,
    stars: makeStars(),
    skyline: makeSkyline(),
    flash: 0,
    waveClearing: false,
  };
}

function livingCities(s: State) {
  return s.cities.filter((c) => c.alive).length;
}

function ammoTotal(s: State) {
  return s.batteries.reduce((sum, b) => sum + (b.alive ? b.ammo : 0), 0);
}

function targetPoint(s: State): { x: number; y: number } {
  const targets: { x: number; y: number }[] = [];
  for (const c of s.cities) if (c.alive) targets.push({ x: c.x + rand(-18, 18), y: GROUND - c.height * 0.4 });
  for (const b of s.batteries) if (b.alive) targets.push({ x: b.x + rand(-8, 8), y: GROUND - 12 });
  if (targets.length === 0) return { x: rand(80, W - 80), y: GROUND };
  return targets[Math.floor(Math.random() * targets.length)];
}

function startWave(s: State) {
  s.wave += 1;
  s.waveTime = 0;
  s.waveClearing = false;
  const ammo = s.wave <= 4 ? 12 : 11;
  for (const b of s.batteries) {
    b.alive = true;
    b.ammo = ammo;
    b.maxAmmo = ammo;
  }

  const count = 6 + s.wave * 2;
  const duration = Math.max(7, 15 - s.wave * 0.8);
  s.queue = [];
  for (let i = 0; i < count; i++) {
    const target = targetPoint(s);
    const roll = Math.random();
    let kind: Missile["kind"] = "missile";
    if (s.wave >= 3 && roll < 0.16 + s.wave * 0.02) kind = "splitter";
    else if (s.wave >= 5 && roll < 0.4) kind = "fast";
    s.queue.push({
      time: 0.6 + (i / count) * duration + rand(0, 0.5),
      tx: target.x,
      ty: target.y,
      kind,
      sx: rand(30, W - 30),
    });
  }
  s.queue.sort((a, b) => a.time - b.time);
  s.banner = s.wave === TOTAL_WAVES ? "Final wave" : `Wave ${s.wave}`;
  s.bannerTimer = 2;
}

function spawnMissile(s: State, sx: number, sy: number, tx: number, ty: number, kind: Missile["kind"]) {
  const speedBase = kind === "fast" ? 92 : 58;
  const speed = speedBase + s.wave * 7 + rand(-5, 8);
  s.missiles.push({
    x: sx,
    y: sy,
    sx,
    sy,
    tx,
    ty,
    speed,
    progress: 0,
    length: Math.max(1, Math.hypot(tx - sx, ty - sy)),
    alive: true,
    split: kind === "splitter",
    splitAt: rand(0.32, 0.5),
    kind,
    trail: [],
  });
}

function addBlast(s: State, x: number, y: number, maxRadius: number, hostile: boolean, duration = 1.15) {
  s.blasts.push({ x, y, age: 0, duration, maxRadius, radius: 0, hostile });
}

function chooseBattery(s: State, x: number): number {
  let best = -1;
  let bestDist = Infinity;
  s.batteries.forEach((b, i) => {
    if (!b.alive || b.ammo <= 0) return;
    const d = Math.abs(b.x - x) + (b.ammo < 2 ? 40 : 0);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

function fireAt(s: State, x: number, y: number) {
  if (y > GROUND - 30) y = GROUND - 30;
  if (y < 18) y = 18;
  x = clamp(x, 10, W - 10);
  const index = chooseBattery(s, x);
  if (index < 0) {
    s.popups.push({ x, y: y + 20, text: "No ammo", color: "#fca5a5", life: 0.7, maxLife: 0.7 });
    return;
  }
  const b = s.batteries[index];
  b.ammo -= 1;
  b.flash = 0.15;
  s.ammoFired += 1;
  const sx = b.x;
  const sy = b.y - 20;
  s.interceptors.push({
    x: sx,
    y: sy,
    sx,
    sy,
    tx: x,
    ty: y,
    speed: 520,
    alive: true,
    battery: index,
  });
  burst(s.particles, sx, sy, "#fde68a", 6, 80);
}

function destroyMissile(s: State, m: Missile, byPlayer: boolean) {
  if (!m.alive) return;
  m.alive = false;
  if (byPlayer) {
    s.destroyed += 1;
    const points = (m.kind === "splitter" ? 40 : m.kind === "fast" ? 35 : 25) * (1 + Math.floor((s.wave - 1) / 3) * 0.5);
    const pts = Math.round(points);
    s.score += pts;
    s.popups.push({ x: m.x, y: m.y - 12, text: `+${pts}`, color: "#fde68a", life: 0.7, maxLife: 0.7 });
    burst(s.particles, m.x, m.y, m.kind === "fast" ? "#f0abfc" : "#fb923c", 14, 170);
    addBlast(s, m.x, m.y, 30, false, 0.55);
  }
}

function impact(s: State, m: Missile) {
  m.alive = false;
  addBlast(s, m.x, m.y, 44, true, 0.9);
  burst(s.particles, m.x, m.y, "#f97316", 24, 220);
  s.shake = Math.max(s.shake, 0.35);

  for (const c of s.cities) {
    if (!c.alive) continue;
    if (Math.abs(m.x - c.x) < c.width / 2 + 12 && m.y > GROUND - c.height - 24) {
      c.alive = false;
      c.ruin = 1;
      s.shake = 0.55;
      s.flash = 0.35;
      burst(s.particles, c.x, GROUND - c.height / 2, "#f87171", 36, 260);
      s.popups.push({ x: c.x, y: GROUND - c.height - 30, text: "City lost!", color: "#fca5a5", life: 1.1, maxLife: 1.1 });
    }
  }
  for (const b of s.batteries) {
    if (!b.alive) continue;
    if (Math.abs(m.x - b.x) < 34 && m.y > GROUND - 60) {
      b.alive = false;
      b.ammo = 0;
      burst(s.particles, b.x, b.y, "#94a3b8", 26, 200);
      s.popups.push({ x: b.x, y: b.y - 48, text: "Battery lost", color: "#cbd5e1", life: 1, maxLife: 1 });
    }
  }
  if (livingCities(s) === 0 && s.status === "playing") {
    s.status = "over";
    s.banner = "The skyline has fallen";
    s.bannerTimer = 3;
  }
}

function finishWave(s: State) {
  if (s.waveClearing) return;
  s.waveClearing = true;
  const cities = livingCities(s);
  const ammo = ammoTotal(s);
  const bonus = cities * 100 + ammo * 5 + s.wave * 50;
  s.score += bonus;
  s.popups.push({
    x: W / 2,
    y: 180,
    text: `Wave bonus +${bonus}`,
    color: "#a7f3d0",
    life: 1.4,
    maxLife: 1.4,
  });
  if (s.wave >= TOTAL_WAVES) {
    s.status = "won";
    s.score += cities * 250;
    s.banner = "Skyline secured";
    s.bannerTimer = 3;
    return;
  }
  s.intermission = 3;
  s.banner = `Wave ${s.wave} cleared`;
  s.bannerTimer = 2.2;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.shake = Math.max(0, s.shake - dt);
  s.flash = Math.max(0, s.flash - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  for (const b of s.batteries) b.flash = Math.max(0, b.flash - dt);
  for (const c of s.cities) if (!c.alive) c.ruin = Math.min(1, c.ruin + dt);

  const p = input.pointer;
  if (p.moved || p.down) {
    s.pointerSeen = true;
    if (!(s.status === "ready")) {
      // Keep the crosshair following the pointer during play.
    }
  }

  if (s.status !== "playing") {
    for (const blast of s.blasts) {
      blast.age += dt;
      const phase = blast.age / blast.duration;
      blast.radius = blast.maxRadius * Math.sin(Math.min(1, phase) * Math.PI);
    }
    s.blasts = s.blasts.filter((b) => b.age < b.duration);
    return;
  }

  const speed = 420 * dt;
  if (input.down("left") || input.down("a")) s.crossX -= speed;
  if (input.down("right") || input.down("d")) s.crossX += speed;
  if (input.down("up") || input.down("w")) s.crossY -= speed;
  if (input.down("down") || input.down("s")) s.crossY += speed;

  const keyAim =
    input.down("left") || input.down("right") || input.down("up") || input.down("down") ||
    input.down("a") || input.down("d") || input.down("w") || input.down("s");
  if (!keyAim && (p.moved || p.pressed)) {
    s.crossX = p.x;
    s.crossY = p.y;
  }
  s.crossX = clamp(s.crossX, 8, W - 8);
  s.crossY = clamp(s.crossY, 8, GROUND - 26);

  if (p.pressed && !p.startedGame) {
    s.crossX = clamp(p.x, 8, W - 8);
    s.crossY = clamp(p.y, 8, GROUND - 26);
    fireAt(s, s.crossX, s.crossY);
  } else if (input.pressed("space") || input.pressed("enter") || input.pressed("f")) {
    fireAt(s, s.crossX, s.crossY);
  }

  if (s.intermission > 0) {
    s.intermission -= dt;
    if (s.intermission <= 0 && s.wave < TOTAL_WAVES) startWave(s);
  } else if (s.wave > 0) {
    s.waveTime += dt;
    while (s.queue.length && s.queue[0].time <= s.waveTime) {
      const order = s.queue.shift()!;
      spawnMissile(s, order.sx, -8, order.tx, order.ty, order.kind);
    }
  }

  const spawnedSplits: { x: number; y: number }[] = [];
  for (const m of s.missiles) {
    if (!m.alive) continue;
    m.progress += (m.speed * dt) / m.length;
    m.x = m.sx + (m.tx - m.sx) * m.progress;
    m.y = m.sy + (m.ty - m.sy) * m.progress;
    m.trail.push({ x: m.x, y: m.y });
    if (m.trail.length > 26) m.trail.shift();

    if (m.split && m.progress >= m.splitAt) {
      m.split = false;
      spawnedSplits.push({ x: m.x, y: m.y });
      const remaining = targetPoint(s);
      m.tx = remaining.x;
      m.ty = remaining.y;
      m.sx = m.x;
      m.sy = m.y;
      m.length = Math.max(1, Math.hypot(m.tx - m.sx, m.ty - m.sy));
      m.progress = 0;
    }

    if (m.progress >= 1) {
      m.x = m.tx;
      m.y = m.ty;
      impact(s, m);
    }
  }
  for (const point of spawnedSplits) {
    const branches = s.wave >= 6 ? 2 : 1;
    for (let i = 0; i < branches; i++) {
      const target = targetPoint(s);
      spawnMissile(s, point.x, point.y, target.x, target.y, "missile");
    }
    burst(s.particles, point.x, point.y, "#fbbf24", 10, 120);
  }

  for (const shot of s.interceptors) {
    if (!shot.alive) continue;
    const dx = shot.tx - shot.x;
    const dy = shot.ty - shot.y;
    const d = Math.hypot(dx, dy);
    const step = shot.speed * dt;
    if (d <= step) {
      shot.x = shot.tx;
      shot.y = shot.ty;
      shot.alive = false;
      addBlast(s, shot.x, shot.y, BLAST_RADIUS, false);
      burst(s.particles, shot.x, shot.y, "#7dd3fc", 12, 130);
    } else {
      shot.x += (dx / d) * step;
      shot.y += (dy / d) * step;
    }
  }
  s.interceptors = s.interceptors.filter((shot) => shot.alive);

  for (const blast of s.blasts) {
    blast.age += dt;
    const phase = blast.age / blast.duration;
    blast.radius = Math.max(0, blast.maxRadius * Math.sin(Math.min(1, phase) * Math.PI));
    if (blast.hostile) continue;
    for (const m of s.missiles) {
      if (m.alive && Math.hypot(m.x - blast.x, m.y - blast.y) <= blast.radius + 4) {
        destroyMissile(s, m, true);
      }
    }
  }
  s.blasts = s.blasts.filter((b) => b.age < b.duration);
  s.missiles = s.missiles.filter((m) => m.alive);

  if (s.status !== "playing") return;

  if (
    s.wave > 0 &&
    !s.waveClearing &&
    s.intermission <= 0 &&
    s.queue.length === 0 &&
    s.missiles.length === 0 &&
    s.interceptors.length === 0
  ) {
    finishWave(s);
  }
}

function drawCity(ctx: CanvasRenderingContext2D, c: City, t: number) {
  const base = GROUND;
  ctx.save();
  ctx.translate(c.x, base);
  if (!c.alive) {
    ctx.fillStyle = "#292524";
    ctx.beginPath();
    ctx.moveTo(-c.width / 2, 0);
    ctx.lineTo(-c.width / 2 + 8, -12 - c.ruin * 4);
    ctx.lineTo(-10, -6);
    ctx.lineTo(4, -16);
    ctx.lineTo(18, -5);
    ctx.lineTo(c.width / 2 - 6, -11);
    ctx.lineTo(c.width / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(249, 115, 22, ${0.35 + Math.sin(t * 8 + c.x) * 0.15})`;
    circle(ctx, -8, -8, 5);
    ctx.fill();
    circle(ctx, 12, -6, 4);
    ctx.fill();
    ctx.restore();
    return;
  }

  const palettes = [
    ["#60a5fa", "#1d4ed8", "#bfdbfe"],
    ["#c084fc", "#6d28d9", "#e9d5ff"],
    ["#2dd4bf", "#0f766e", "#ccfbf1"],
  ];
  const [light, dark, windowColor] = palettes[c.palette];
  const blocks = [
    { x: -c.width / 2, w: c.width * 0.3, h: c.height * 0.7 },
    { x: -c.width * 0.18, w: c.width * 0.34, h: c.height },
    { x: c.width * 0.16, w: c.width * 0.34, h: c.height * 0.82 },
  ];
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(4, 3, c.width * 0.58, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const b of blocks) {
    const g = ctx.createLinearGradient(b.x, 0, b.x + b.w, 0);
    g.addColorStop(0, dark);
    g.addColorStop(0.45, light);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.fillRect(b.x, -b.h, b.w, b.h);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(b.x, -b.h, b.w, 3);
    for (let wy = -b.h + 8; wy < -6; wy += 9) {
      for (let wx = b.x + 4; wx < b.x + b.w - 4; wx += 8) {
        const lit = Math.sin(wx * 0.7 + wy * 1.3 + c.x + Math.floor(t * 0.5)) > -0.2;
        ctx.fillStyle = lit ? windowColor : "rgba(15, 23, 42, 0.65)";
        ctx.fillRect(wx, wy, 4, 5);
      }
    }
  }
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(-c.width * 0.02, -c.height - 12, 2, 12);
  ctx.fillStyle = `rgba(248, 113, 113, ${0.6 + Math.sin(t * 5) * 0.3})`;
  circle(ctx, -c.width * 0.02 + 1, -c.height - 13, 2.5);
  ctx.fill();
  ctx.restore();
}

function drawBattery(ctx: CanvasRenderingContext2D, b: Battery, t: number) {
  ctx.save();
  ctx.translate(b.x, GROUND);
  if (!b.alive) {
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(-18, -10);
    ctx.lineTo(0, -5);
    ctx.lineTo(14, -12);
    ctx.lineTo(26, 0);
    ctx.fill();
    ctx.fillStyle = "rgba(100,116,139,0.8)";
    ctx.fillRect(-6, -22, 4, 14);
    ctx.restore();
    return;
  }
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const base = ctx.createLinearGradient(0, -22, 0, 0);
  base.addColorStop(0, "#94a3b8");
  base.addColorStop(1, "#334155");
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.moveTo(-30, 0);
  ctx.lineTo(-22, -18);
  ctx.lineTo(22, -18);
  ctx.lineTo(30, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = b.flash > 0 ? "#fef9c3" : "#475569";
  roundRect(ctx, -5, -46, 10, 30, 4);
  ctx.fill();
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-5, -46, 10, 4);
  ctx.fillStyle = "#e2e8f0";
  circle(ctx, 0, -20, 8);
  ctx.fill();
  ctx.fillStyle = "#0ea5e9";
  circle(ctx, 0, -20, 4 + (b.flash > 0 ? 2 : 0));
  ctx.fill();

  for (let i = 0; i < b.maxAmmo; i++) {
    const ax = -((b.maxAmmo - 1) * 5) / 2 + i * 5;
    ctx.fillStyle = i < b.ammo ? "#facc15" : "rgba(255,255,255,0.15)";
    ctx.fillRect(ax - 1.5, 7, 3, 8);
  }
  if (b.ammo === 0) {
    ctx.fillStyle = `rgba(252, 165, 165, ${0.6 + Math.sin(t * 6) * 0.3})`;
    ctx.font = "800 10px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.fillText("EMPTY", 0, -54);
  }
  ctx.restore();
}

function drawCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, active: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = active ? "#67e8f9" : "rgba(103, 232, 249, 0.45)";
  ctx.lineWidth = 2;
  const r = 13 + Math.sin(t * 5) * 1.5;
  circle(ctx, 0, 0, r);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r - 7, 0);
  ctx.lineTo(-5, 0);
  ctx.moveTo(5, 0);
  ctx.lineTo(r + 7, 0);
  ctx.moveTo(0, -r - 7);
  ctx.lineTo(0, -5);
  ctx.moveTo(0, 5);
  ctx.lineTo(0, r + 7);
  ctx.stroke();
  ctx.fillStyle = "#ecfeff";
  circle(ctx, 0, 0, 2);
  ctx.fill();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = "rgba(103, 232, 249, 0.18)";
  ctx.lineWidth = 1;
  circle(ctx, 0, 0, BLAST_RADIUS);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 14, (Math.random() - 0.5) * s.shake * 10);

  ctx.fillStyle = verticalGradient(ctx, 0, GROUND, [
    [0, "#050816"],
    [0.45, "#111b3d"],
    [0.8, "#2b2254"],
    [1, "#51305f"],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (const star of s.stars) {
    ctx.fillStyle = `rgba(226, 232, 240, ${0.35 + 0.45 * Math.abs(Math.sin(s.t * 1.4 + star.phase))})`;
    circle(ctx, star.x, star.y, star.r);
    ctx.fill();
  }

  const moon = ctx.createRadialGradient(790, 78, 4, 790, 78, 90);
  moon.addColorStop(0, "rgba(254, 249, 195, 1)");
  moon.addColorStop(0.28, "rgba(253, 230, 138, 0.8)");
  moon.addColorStop(1, "rgba(253, 230, 138, 0)");
  ctx.fillStyle = moon;
  ctx.fillRect(690, 0, 200, 180);
  ctx.fillStyle = "#fef3c7";
  circle(ctx, 790, 78, 28);
  ctx.fill();
  ctx.fillStyle = "rgba(180, 160, 120, 0.35)";
  circle(ctx, 781, 70, 6);
  ctx.fill();
  circle(ctx, 800, 86, 4);
  ctx.fill();

  // aurora
  ctx.save();
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = i === 1 ? "#a78bfa" : "#2dd4bf";
    ctx.lineWidth = 18;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 20) {
      const y = 120 + i * 38 + Math.sin(x * 0.012 + s.t * 0.6 + i) * 22;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // distant skyline
  for (const b of s.skyline) {
    const top = GROUND - 28 - b.h;
    ctx.fillStyle = `rgba(${22 + b.shade * 18}, ${24 + b.shade * 16}, ${52 + b.shade * 30}, 0.95)`;
    ctx.fillRect(b.x, top, b.w, GROUND - top);
    ctx.fillStyle = "rgba(125, 211, 252, 0.16)";
    for (let y = top + 8; y < GROUND - 40; y += 12) {
      for (let x = b.x + 5; x < b.x + b.w - 4; x += 9) {
        if (((x * 3 + y * 7 + b.windows * 11) | 0) % 5 < 2) ctx.fillRect(x, y, 3, 5);
      }
    }
  }

  // ground
  const ground = ctx.createLinearGradient(0, GROUND - 8, 0, H);
  ground.addColorStop(0, "#1f2937");
  ground.addColorStop(0.15, "#111827");
  ground.addColorStop(1, "#030712");
  ctx.fillStyle = ground;
  ctx.fillRect(0, GROUND - 6, W, H - GROUND + 6);
  ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
  ctx.fillRect(0, GROUND - 6, W, 2);

  for (const c of s.cities) drawCity(ctx, c, s.t);
  for (const b of s.batteries) drawBattery(ctx, b, s.t);

  // missile trails and warheads
  for (const m of s.missiles) {
    const color = m.kind === "fast" ? "#f0abfc" : m.kind === "splitter" ? "#fbbf24" : "#fb7185";
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(251, 113, 133, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m.sx, m.sy);
    ctx.lineTo(m.x, m.y);
    ctx.stroke();
    for (let i = 1; i < m.trail.length; i++) {
      const a = i / m.trail.length;
      ctx.strokeStyle = color;
      ctx.globalAlpha = a * 0.75;
      ctx.lineWidth = 1 + a * 3;
      ctx.beginPath();
      ctx.moveTo(m.trail[i - 1].x, m.trail[i - 1].y);
      ctx.lineTo(m.trail[i].x, m.trail[i].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#fff7ed";
    circle(ctx, m.x, m.y, m.kind === "splitter" ? 5 : 3.5);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (m.kind === "splitter" && m.split) {
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 1.5;
      circle(ctx, m.x, m.y, 8 + Math.sin(time * 8) * 1.5);
      ctx.stroke();
    }
  }

  for (const shot of s.interceptors) {
    const g = ctx.createLinearGradient(shot.sx, shot.sy, shot.x, shot.y);
    g.addColorStop(0, "rgba(56, 189, 248, 0)");
    g.addColorStop(1, "rgba(186, 230, 253, 0.95)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(shot.sx, shot.sy);
    ctx.lineTo(shot.x, shot.y);
    ctx.stroke();
    ctx.shadowColor = "#38bdf8";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffffff";
    circle(ctx, shot.x, shot.y, 3.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = "rgba(125, 211, 252, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(shot.tx - 7, shot.ty - 7);
    ctx.lineTo(shot.tx + 7, shot.ty + 7);
    ctx.moveTo(shot.tx + 7, shot.ty - 7);
    ctx.lineTo(shot.tx - 7, shot.ty + 7);
    ctx.stroke();
  }

  for (const blast of s.blasts) {
    if (blast.radius <= 0) continue;
    const alpha = clamp(1 - blast.age / blast.duration, 0, 1);
    const g = ctx.createRadialGradient(blast.x, blast.y, 1, blast.x, blast.y, blast.radius);
    if (blast.hostile) {
      g.addColorStop(0, `rgba(255, 247, 237, ${0.95 * alpha + 0.05})`);
      g.addColorStop(0.35, `rgba(251, 146, 60, ${0.8 * alpha})`);
      g.addColorStop(0.75, `rgba(220, 38, 38, ${0.45 * alpha})`);
      g.addColorStop(1, "rgba(127, 29, 29, 0)");
    } else {
      g.addColorStop(0, `rgba(255, 255, 255, ${0.95 * alpha + 0.05})`);
      g.addColorStop(0.3, `rgba(165, 243, 252, ${0.85 * alpha})`);
      g.addColorStop(0.65, `rgba(56, 189, 248, ${0.55 * alpha})`);
      g.addColorStop(1, "rgba(37, 99, 235, 0)");
    }
    ctx.fillStyle = g;
    circle(ctx, blast.x, blast.y, blast.radius);
    ctx.fill();
    ctx.strokeStyle = blast.hostile ? `rgba(254, 215, 170, ${alpha * 0.8})` : `rgba(224, 242, 254, ${alpha * 0.85})`;
    ctx.lineWidth = 2;
    circle(ctx, blast.x, blast.y, blast.radius);
    ctx.stroke();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.status === "playing" || s.status === "paused") {
    drawCrosshair(ctx, s.crossX, s.crossY, s.t, ammoTotal(s) > 0);
  }

  if (s.flash > 0) {
    ctx.fillStyle = `rgba(248, 113, 113, ${s.flash * 0.6})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  // top status strip
  ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
  roundRect(ctx, 14, 12, 280, 34, 10);
  ctx.fill();
  drawLabel(ctx, `Wave ${Math.max(1, s.wave)} / ${TOTAL_WAVES}`, 30, 29, 15, "#e0f2fe", "left");
  drawLabel(ctx, `Cities ${livingCities(s)}/${s.cities.length}`, 150, 29, 15, livingCities(s) <= 2 ? "#fca5a5" : "#a7f3d0", "left");

  ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
  roundRect(ctx, W - 214, 12, 200, 34, 10);
  ctx.fill();
  drawLabel(ctx, `Interceptors ${ammoTotal(s)}`, W - 198, 29, 15, ammoTotal(s) === 0 ? "#fca5a5" : "#fde68a", "left");

  if (s.bannerTimer > 0 && s.banner) {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.5);
    ctx.fillStyle = "rgba(8, 12, 30, 0.72)";
    roundRect(ctx, W / 2 - 170, 92, 340, 54, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(103, 232, 249, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawLabel(ctx, s.banner, W / 2, 119, 26, "#f0f9ff");
    ctx.globalAlpha = 1;
  }

  if (s.status === "playing" && s.intermission > 0 && s.wave > 0 && s.wave < TOTAL_WAVES && !s.bannerTimer) {
    drawLabel(ctx, `Next wave in ${Math.ceil(s.intermission)}`, W / 2, 120, 18, "#bae6fd");
  }
}

export const skylineDefense: VideoDefinition<State> = {
  slug: "skyline-defense",
  width: W,
  height: H,
  hint: "Click or tap the sky to launch an interceptor that explodes at that point. Catch incoming missiles inside the blast before they reach the cities. Arrow keys move the crosshair and Space fires.",
  startLabel: "Click or press Space to defend",
  touchButtons: [{ label: "Fire", key: "space" }],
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
      title: s.status === "over" ? "The skyline has fallen" : s.status === "won" ? "Skyline secured" : "Skyline Defense",
      stats: [
        { label: "Wave", value: `${Math.max(1, Math.min(s.wave, TOTAL_WAVES))}/${TOTAL_WAVES}` },
        { label: "Cities", value: `${livingCities(s)}/${s.cities.length}` },
        { label: "Ammo", value: String(ammoTotal(s)) },
      ],
      message: `${s.destroyed} missiles intercepted • ${livingCities(s)} cities standing`,
      summary: `Skyline Defense • ${s.status === "won" ? "survived all 8 waves" : `fell on wave ${Math.max(1, s.wave)}`} • ${s.score.toLocaleString()} pts • ${s.destroyed} intercepted`,
    };
  },
};
