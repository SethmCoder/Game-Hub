import {
  burst,
  circle,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
  rand,
  roundRect,
  segmentHitsCircle,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 800;
const H = 640;
const TOTAL_WAVES = 6;
const SHIP_R = 14;

type PowerKind = "shield" | "rapid" | "spread" | "repair";

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  rot: number;
  vr: number;
  shape: number[];
  size: "large" | "medium" | "small";
  alive: boolean;
  flash: number;
  fiery: boolean;
}

interface Bullet {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  alive: boolean;
}

interface PowerUp {
  x: number;
  y: number;
  vy: number;
  kind: PowerKind;
  life: number;
}

interface Star {
  x: number;
  y: number;
  z: number;
}

interface State {
  status: VideoStatus;
  t: number;
  x: number;
  y: number;
  lives: number;
  score: number;
  wave: number;
  toSpawn: number;
  spawnTimer: number;
  intermission: number;
  meteors: Meteor[];
  bullets: Bullet[];
  powerups: PowerUp[];
  fireCooldown: number;
  shield: number;
  rapid: number;
  spread: number;
  invulnerable: number;
  particles: Particle[];
  popups: Popup[];
  stars: Star[];
  shake: number;
  banner: string;
  bannerTimer: number;
  destroyed: number;
  tilt: number;
  thrust: number;
  engine: number;
}

function makeShape() {
  const points: number[] = [];
  const n = 9 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) points.push(rand(0.74, 1.12));
  return points;
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    x: W / 2,
    y: H - 110,
    lives: 4,
    score: 0,
    wave: 0,
    toSpawn: 0,
    spawnTimer: 0,
    intermission: 1.5,
    meteors: [],
    bullets: [],
    powerups: [],
    fireCooldown: 0,
    shield: 0,
    rapid: 0,
    spread: 0,
    invulnerable: 0,
    particles: [],
    popups: [],
    stars: Array.from({ length: 110 }, () => ({ x: rand(0, W), y: rand(0, H), z: rand(0.2, 1) })),
    shake: 0,
    banner: "",
    bannerTimer: 0,
    destroyed: 0,
    tilt: 0,
    thrust: 0,
    engine: 0,
  };
}

function meteorHp(size: Meteor["size"], wave: number) {
  const base = size === "large" ? 5 : size === "medium" ? 3 : 1;
  return base + (size === "small" ? 0 : Math.floor(wave / 3));
}

function spawnMeteor(s: State, size: Meteor["size"], x?: number, y?: number, vx?: number, vy?: number) {
  const r = size === "large" ? rand(34, 44) : size === "medium" ? rand(20, 27) : rand(10, 14);
  const fromSide = x === undefined && s.wave >= 3 && Math.random() < 0.22;
  let sx = x ?? rand(r, W - r);
  let sy = y ?? -r - 10;
  let dx = vx ?? rand(-40, 40);
  let dy = vy ?? rand(70, 120) + s.wave * 14;
  if (fromSide) {
    const left = Math.random() < 0.5;
    sx = left ? -r : W + r;
    sy = rand(20, H * 0.45);
    dx = (left ? 1 : -1) * rand(70, 120);
    dy = rand(50, 110) + s.wave * 8;
  }
  const hp = meteorHp(size, s.wave);
  s.meteors.push({
    x: sx,
    y: sy,
    vx: dx,
    vy: dy,
    r,
    hp,
    maxHp: hp,
    rot: rand(0, Math.PI * 2),
    vr: rand(-1.6, 1.6),
    shape: makeShape(),
    size,
    alive: true,
    flash: 0,
    fiery: s.wave >= 4 && Math.random() < 0.25,
  });
}

function startWave(s: State) {
  s.wave += 1;
  s.toSpawn = 5 + s.wave * 3;
  s.spawnTimer = 0.4;
  s.banner = s.wave === TOTAL_WAVES ? "Final wave!" : `Wave ${s.wave}`;
  s.bannerTimer = 1.8;
}

function splitMeteor(s: State, m: Meteor) {
  if (m.size === "large") {
    for (let i = 0; i < 2; i++) {
      spawnMeteor(s, "medium", m.x, m.y, m.vx + (i === 0 ? -70 : 70) + rand(-20, 20), Math.max(60, m.vy * 0.9) + rand(-10, 30));
    }
  } else if (m.size === "medium") {
    const count = s.wave >= 4 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      spawnMeteor(s, "small", m.x, m.y, m.vx + rand(-110, 110), Math.max(70, m.vy) + rand(0, 50));
    }
  }
}

function destroyMeteor(s: State, m: Meteor) {
  if (!m.alive) return;
  m.alive = false;
  s.destroyed += 1;
  const points = m.size === "large" ? 50 : m.size === "medium" ? 80 : 100;
  s.score += points * (1 + Math.floor((s.wave - 1) / 2) * 0.25) | 0;
  const color = m.fiery ? "#fb923c" : "#a8a29e";
  burst(s.particles, m.x, m.y, color, m.size === "large" ? 26 : 14, m.size === "large" ? 230 : 150);
  burst(s.particles, m.x, m.y, "#fbbf24", 6, 120);
  if (m.size === "large") s.shake = Math.max(s.shake, 0.12);
  splitMeteor(s, m);

  const dropChance = m.size === "large" ? 0.32 : m.size === "medium" ? 0.12 : 0.04;
  if (Math.random() < dropChance) {
    const roll = Math.random();
    const kind: PowerKind = roll < 0.32 ? "shield" : roll < 0.62 ? "rapid" : roll < 0.86 ? "spread" : "repair";
    s.powerups.push({ x: m.x, y: m.y, vy: 85, kind, life: 12 });
  }
}

function fire(s: State) {
  const speed = 640;
  const offsets = s.spread > 0 ? [-0.22, 0, 0.22] : [0];
  for (const angle of offsets) {
    const xs = s.spread > 0 ? [0] : [-7, 7];
    for (const ox of xs) {
      s.bullets.push({
        x: s.x + ox,
        y: s.y - 20,
        px: s.x + ox,
        py: s.y - 20,
        vx: Math.sin(angle) * speed,
        vy: -Math.cos(angle) * speed,
        alive: true,
      });
    }
  }
  s.fireCooldown = s.rapid > 0 ? 0.075 : 0.17;
}

function hitShip(s: State) {
  if (s.invulnerable > 0 || s.status !== "playing") return;
  if (s.shield > 0) {
    s.shield = 0;
    s.invulnerable = 1;
    burst(s.particles, s.x, s.y, "#67e8f9", 26, 220);
    s.popups.push({ x: s.x, y: s.y - 40, text: "Shield absorbed!", color: "#a5f3fc", life: 0.9, maxLife: 0.9 });
    s.shake = 0.2;
    return;
  }
  s.lives -= 1;
  s.invulnerable = 2.2;
  s.shake = 0.45;
  s.rapid = 0;
  s.spread = 0;
  burst(s.particles, s.x, s.y, "#f97316", 36, 280);
  burst(s.particles, s.x, s.y, "#fde68a", 16, 200);
  if (s.lives <= 0) {
    s.lives = 0;
    s.status = "over";
    s.banner = "Ship destroyed";
    s.bannerTimer = 3;
  } else {
    s.popups.push({ x: s.x, y: s.y - 40, text: "Ship hit!", color: "#fca5a5", life: 0.9, maxLife: 0.9 });
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.shake = Math.max(0, s.shake - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  s.engine += dt;
  for (const star of s.stars) {
    star.y += star.z * (s.status === "playing" ? 70 : 20) * dt;
    if (star.y > H) {
      star.y = 0;
      star.x = rand(0, W);
    }
  }

  if (s.status !== "playing") {
    for (const m of s.meteors) m.rot += m.vr * dt;
    return;
  }

  s.invulnerable = Math.max(0, s.invulnerable - dt);
  s.rapid = Math.max(0, s.rapid - dt);
  s.spread = Math.max(0, s.spread - dt);
  s.fireCooldown -= dt;

  let mx = 0;
  let my = 0;
  if (input.down("left") || input.down("a")) mx -= 1;
  if (input.down("right") || input.down("d")) mx += 1;
  if (input.down("up") || input.down("w")) my -= 1;
  if (input.down("down") || input.down("s")) my += 1;

  const speed = 330;
  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my);
    s.x += (mx / len) * speed * dt;
    s.y += (my / len) * speed * dt;
    s.thrust = my < 0 ? 1 : 0.4;
  } else if (input.pointer.down && !input.pointer.startedGame) {
    const dx = input.pointer.x - s.x;
    const dy = input.pointer.y - 34 - s.y;
    const d = Math.hypot(dx, dy);
    if (d > 3) {
      const step = Math.min(d, speed * 1.35 * dt);
      s.x += (dx / d) * step;
      s.y += (dy / d) * step;
      mx = dx / d;
    }
    s.thrust = 0.7;
  } else {
    s.thrust = 0.2;
  }
  s.tilt += (mx * 0.35 - s.tilt) * Math.min(1, dt * 10);
  s.x = clamp(s.x, 22, W - 22);
  s.y = clamp(s.y, 70, H - 30);

  const wantsFire = input.down("space") || input.down("enter") || input.down("f") || (input.pointer.down && !input.pointer.startedGame);
  if (wantsFire && s.fireCooldown <= 0) fire(s);
  // Gentle automatic fire keeps touch play workable even without holding.
  if (!wantsFire && s.fireCooldown <= -0.12) fire(s);

  if (s.intermission > 0) {
    s.intermission -= dt;
    if (s.intermission <= 0 && s.wave < TOTAL_WAVES) startWave(s);
  } else if (s.toSpawn > 0) {
    s.spawnTimer -= dt;
    if (s.spawnTimer <= 0) {
      const roll = Math.random();
      const size: Meteor["size"] = roll < 0.28 + s.wave * 0.03 ? "large" : roll < 0.7 ? "medium" : "small";
      spawnMeteor(s, size);
      s.toSpawn -= 1;
      s.spawnTimer = Math.max(0.45, 1.2 - s.wave * 0.1) + rand(0, 0.35);
    }
  }

  for (const b of s.bullets) {
    b.px = b.x;
    b.py = b.y;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -20 || b.x < -20 || b.x > W + 20) b.alive = false;
  }

  for (const m of s.meteors) {
    if (!m.alive) continue;
    m.x += m.vx * dt * (m.fiery ? 1.25 : 1);
    m.y += m.vy * dt * (m.fiery ? 1.25 : 1);
    m.rot += m.vr * dt;
    m.flash = Math.max(0, m.flash - dt);
    if (m.x < m.r && m.vx < 0) m.vx *= -1;
    if (m.x > W - m.r && m.vx > 0) m.vx *= -1;
    if (m.fiery && Math.random() < 0.5) {
      s.particles.push({
        x: m.x + rand(-m.r * 0.4, m.r * 0.4),
        y: m.y - m.r * 0.5,
        vx: rand(-20, 20),
        vy: -rand(40, 100),
        life: 0.35,
        maxLife: 0.35,
        size: rand(2, 5),
        color: Math.random() < 0.5 ? "#fb923c" : "#fde047",
      });
    }

    for (const b of s.bullets) {
      if (!b.alive || !m.alive) continue;
      if (segmentHitsCircle(b.px, b.py, b.x, b.y, m.x, m.y, m.r)) {
        b.alive = false;
        m.hp -= 1;
        m.flash = 0.08;
        burst(s.particles, b.x, b.y, "#bae6fd", 3, 70);
        if (m.hp <= 0) destroyMeteor(s, m);
      }
    }

    if (!m.alive) continue;
    if (Math.hypot(m.x - s.x, m.y - s.y) < m.r * 0.85 + SHIP_R) {
      if (s.invulnerable <= 0) {
        const shielded = s.shield > 0;
        hitShip(s);
        if (shielded || m.size !== "large") {
          m.alive = false;
          burst(s.particles, m.x, m.y, "#a8a29e", 18, 180);
          splitMeteor(s, m);
        } else {
          // A large meteor that strikes the ship breaks apart instead of lingering.
          m.alive = false;
          burst(s.particles, m.x, m.y, "#a8a29e", 20, 190);
          splitMeteor(s, m);
        }
      }
    }
    if (m.y - m.r > H + 20 || m.y + m.r < -160 || m.x < -200 || m.x > W + 200) {
      m.alive = false;
      if (m.size === "large") s.score = Math.max(0, s.score - 10);
    }
  }

  s.bullets = s.bullets.filter((b) => b.alive);
  s.meteors = s.meteors.filter((m) => m.alive);

  for (const p of s.powerups) {
    p.y += p.vy * dt;
    p.x += Math.sin(s.t * 3 + p.life) * 30 * dt;
    p.life -= dt;
    if (Math.hypot(p.x - s.x, p.y - s.y) < 30) {
      p.life = 0;
      let text = "";
      let color = "#fff";
      if (p.kind === "shield") {
        s.shield = 1;
        text = "Shield!";
        color = "#67e8f9";
      } else if (p.kind === "rapid") {
        s.rapid = 8;
        text = "Rapid fire!";
        color = "#fde047";
      } else if (p.kind === "spread") {
        s.spread = 8;
        text = "Spread shot!";
        color = "#f0abfc";
      } else {
        s.lives = Math.min(5, s.lives + 1);
        text = "Extra life!";
        color = "#86efac";
      }
      s.score += 50;
      s.popups.push({ x: p.x, y: p.y - 20, text, color, life: 1, maxLife: 1 });
      burst(s.particles, p.x, p.y, color, 16, 140);
    }
  }
  s.powerups = s.powerups.filter((p) => p.life > 0 && p.y < H + 30);

  if (
    s.status === "playing" &&
    s.wave > 0 &&
    s.intermission <= 0 &&
    s.toSpawn === 0 &&
    s.meteors.length === 0
  ) {
    const bonus = 200 * s.wave + s.lives * 100;
    s.score += bonus;
    s.popups.push({ x: W / 2, y: H / 2, text: `Wave clear +${bonus}`, color: "#a7f3d0", life: 1.3, maxLife: 1.3 });
    if (s.wave >= TOTAL_WAVES) {
      s.status = "won";
      s.score += s.lives * 500;
      s.banner = "Meteor storm survived!";
      s.bannerTimer = 3;
    } else {
      s.intermission = 2.6;
      s.banner = `Wave ${s.wave} cleared`;
      s.bannerTimer = 2;
    }
  }
}

function drawMeteor(ctx: CanvasRenderingContext2D, m: Meteor) {
  ctx.save();
  ctx.translate(m.x, m.y);
  if (m.fiery) {
    const tail = ctx.createLinearGradient(0, -m.r * 3, 0, 0);
    tail.addColorStop(0, "rgba(249, 115, 22, 0)");
    tail.addColorStop(1, "rgba(251, 146, 60, 0.7)");
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(-m.r * 0.7, 0);
    ctx.quadraticCurveTo(0, -m.r * 3.4, m.r * 0.7, 0);
    ctx.fill();
  }
  ctx.rotate(m.rot);
  ctx.beginPath();
  m.shape.forEach((f, i) => {
    const a = (i / m.shape.length) * Math.PI * 2;
    const x = Math.cos(a) * m.r * f;
    const y = Math.sin(a) * m.r * f;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  const g = ctx.createRadialGradient(-m.r * 0.35, -m.r * 0.4, m.r * 0.1, 0, 0, m.r * 1.1);
  if (m.flash > 0) {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, "#e7e5e4");
  } else if (m.fiery) {
    g.addColorStop(0, "#fed7aa");
    g.addColorStop(0.5, "#9a3412");
    g.addColorStop(1, "#431407");
  } else {
    g.addColorStop(0, "#d6d3d1");
    g.addColorStop(0.45, "#78716c");
    g.addColorStop(1, "#292524");
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = m.fiery ? "rgba(253, 186, 116, 0.7)" : "rgba(28, 25, 23, 0.8)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "rgba(0,0,0,0.25)";
  const craters = m.size === "small" ? 1 : 3;
  for (let i = 0; i < craters; i++) {
    const a = i * 2.2 + 0.4;
    const d = m.r * 0.4;
    circle(ctx, Math.cos(a) * d, Math.sin(a) * d, m.r * (0.14 + (i % 2) * 0.06));
    ctx.fill();
  }
  ctx.restore();

  if (m.hp < m.maxHp && m.size !== "small") {
    const w = m.r * 1.5;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(m.x - w / 2, m.y - m.r - 12, w, 5);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(m.x - w / 2, m.y - m.r - 12, w * clamp(m.hp / m.maxHp, 0, 1), 5);
  }
}

function drawShip(ctx: CanvasRenderingContext2D, s: State) {
  if (s.status === "over") return;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.tilt);
  if (s.invulnerable > 0 && s.shield <= 0 && Math.floor(s.t * 14) % 2 === 0) ctx.globalAlpha = 0.35;

  // engine flame
  const flame = 14 + s.thrust * 18 + Math.sin(s.engine * 40) * 4;
  const fg = ctx.createLinearGradient(0, 14, 0, 14 + flame);
  fg.addColorStop(0, "rgba(254, 240, 138, 0.95)");
  fg.addColorStop(0.5, "rgba(249, 115, 22, 0.75)");
  fg.addColorStop(1, "rgba(239, 68, 68, 0)");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-7, 14);
  ctx.lineTo(0, 14 + flame);
  ctx.lineTo(7, 14);
  ctx.fill();

  // wings
  const wing = ctx.createLinearGradient(-26, 0, 26, 0);
  wing.addColorStop(0, "#1d4ed8");
  wing.addColorStop(0.5, "#60a5fa");
  wing.addColorStop(1, "#1d4ed8");
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(27, 16);
  ctx.lineTo(18, 18);
  ctx.lineTo(0, 10);
  ctx.lineTo(-18, 18);
  ctx.lineTo(-27, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(-26, 12, 5, 7);
  ctx.fillRect(21, 12, 5, 7);

  // body
  const body = ctx.createLinearGradient(-10, 0, 10, 0);
  body.addColorStop(0, "#94a3b8");
  body.addColorStop(0.45, "#f8fafc");
  body.addColorStop(1, "#64748b");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.quadraticCurveTo(12, -8, 10, 16);
  ctx.lineTo(-10, 16);
  ctx.quadraticCurveTo(-12, -8, 0, -28);
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.stroke();

  // cockpit
  const glass = ctx.createLinearGradient(0, -14, 0, 2);
  glass.addColorStop(0, "#bae6fd");
  glass.addColorStop(1, "#0369a1");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -6, 4.5, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // cannons
  ctx.fillStyle = "#475569";
  ctx.fillRect(-10, -18, 3, 12);
  ctx.fillRect(7, -18, 3, 12);
  ctx.restore();

  if (s.shield > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(103, 232, 249, ${0.65 + Math.sin(s.t * 6) * 0.2})`;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 12;
    circle(ctx, s.x, s.y - 2, 34);
    ctx.stroke();
    ctx.fillStyle = "rgba(34, 211, 238, 0.1)";
    ctx.fill();
    ctx.restore();
  }
}

const POWER_STYLE: Record<PowerKind, { color: string; label: string }> = {
  shield: { color: "#22d3ee", label: "S" },
  rapid: { color: "#facc15", label: "R" },
  spread: { color: "#e879f9", label: "W" },
  repair: { color: "#4ade80", label: "+" },
};

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 12);

  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#020617"],
    [0.5, "#0f1235"],
    [1, "#1e1b4b"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // nebula
  const nebula = ctx.createRadialGradient(W * 0.75, H * 0.3, 10, W * 0.75, H * 0.3, 330);
  nebula.addColorStop(0, "rgba(168, 85, 247, 0.22)");
  nebula.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, W, H);
  const nebula2 = ctx.createRadialGradient(W * 0.15, H * 0.7, 10, W * 0.15, H * 0.7, 280);
  nebula2.addColorStop(0, "rgba(14, 165, 233, 0.18)");
  nebula2.addColorStop(1, "rgba(14, 165, 233, 0)");
  ctx.fillStyle = nebula2;
  ctx.fillRect(0, 0, W, H);

  for (const star of s.stars) {
    ctx.fillStyle = `rgba(226, 232, 240, ${0.25 + star.z * 0.7})`;
    ctx.fillRect(star.x, star.y, star.z * 2.2, star.z * 2.2 + star.z * 2);
  }

  // distant planet
  const planet = ctx.createRadialGradient(110, 120, 10, 130, 140, 80);
  planet.addColorStop(0, "#fdba74");
  planet.addColorStop(0.7, "#c2410c");
  planet.addColorStop(1, "#431407");
  ctx.fillStyle = planet;
  circle(ctx, 125, 135, 62);
  ctx.fill();
  ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(125, 135, 96, 18, -0.3, 0, Math.PI * 2);
  ctx.stroke();

  for (const p of s.powerups) {
    const style = POWER_STYLE[p.kind];
    if (p.life < 3 && Math.floor(p.life * 8) % 2 === 0) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.shadowColor = style.color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    circle(ctx, 0, 0, 15 + Math.sin(s.t * 5) * 1.5);
    ctx.fill();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawLabel(ctx, style.label, 0, 1, 17, style.color, "center", 900);
    ctx.restore();
  }

  for (const m of s.meteors) drawMeteor(ctx, m);

  for (const b of s.bullets) {
    ctx.strokeStyle = s.rapid > 0 ? "#fde047" : "#7dd3fc";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * 0.025, b.y - b.vy * 0.025);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  drawShip(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  // HUD strip
  ctx.fillStyle = "rgba(2, 6, 23, 0.62)";
  roundRect(ctx, 12, 10, 250, 40, 10);
  ctx.fill();
  drawLabel(ctx, `Wave ${Math.max(1, s.wave)}/${TOTAL_WAVES}`, 26, 30, 15, "#e0f2fe", "left");
  for (let i = 0; i < Math.max(3, s.lives); i++) {
    const lx = 150 + i * 24;
    ctx.fillStyle = i < s.lives ? "#93c5fd" : "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(lx, 20);
    ctx.lineTo(lx + 8, 38);
    ctx.lineTo(lx - 8, 38);
    ctx.closePath();
    ctx.fill();
  }

  const effects: string[] = [];
  if (s.shield > 0) effects.push("Shield");
  if (s.rapid > 0) effects.push(`Rapid ${Math.ceil(s.rapid)}s`);
  if (s.spread > 0) effects.push(`Spread ${Math.ceil(s.spread)}s`);
  ctx.fillStyle = "rgba(2, 6, 23, 0.62)";
  roundRect(ctx, W - 252, 10, 240, 40, 10);
  ctx.fill();
  drawLabel(ctx, effects.length ? effects.join("  •  ") : "Power-ups: S  R  W  +", W - 132, 30, 14, effects.length ? "#fde68a" : "rgba(226,232,240,0.6)");

  if (s.bannerTimer > 0 && s.banner) {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.5);
    ctx.fillStyle = "rgba(2, 6, 23, 0.76)";
    roundRect(ctx, W / 2 - 190, 150, 380, 58, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(147, 197, 253, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawLabel(ctx, s.banner, W / 2, 179, 28, "#f8fafc");
    ctx.globalAlpha = 1;
  }
}

export const meteorStorm: VideoDefinition<State> = {
  slug: "meteor-storm",
  width: W,
  height: H,
  hint: "Move with the arrow keys or WASD, or drag on the screen. Hold Space to fire quickly; the ship also fires on its own. Shoot meteors, collect power-ups, and survive six waves.",
  startLabel: "Click or press Space to launch",
  touchButtons: [
    { label: "←", key: "left", hold: true },
    { label: "↑", key: "up", hold: true },
    { label: "↓", key: "down", hold: true },
    { label: "→", key: "right", hold: true },
    { label: "Fire", key: "space", hold: true },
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
      title: s.status === "over" ? "Ship destroyed" : s.status === "won" ? "Storm survived" : "Meteor Storm",
      stats: [
        { label: "Wave", value: `${Math.max(1, s.wave)}/${TOTAL_WAVES}` },
        { label: "Lives", value: String(s.lives) },
        { label: "Destroyed", value: String(s.destroyed) },
      ],
      message: `${s.destroyed} meteors destroyed • ${s.lives} lives left`,
      summary: `Meteor Storm • ${s.status === "won" ? "all 6 waves survived" : `lost on wave ${Math.max(1, s.wave)}`} • ${s.score.toLocaleString()} pts • ${s.destroyed} destroyed`,
    };
  },
};
