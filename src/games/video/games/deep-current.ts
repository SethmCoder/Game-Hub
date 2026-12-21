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
const H = 560;
const SECTIONS = 4;
const SECTION_LENGTH = 2600;
const SUB_R = 17;

interface Obstacle {
  x: number;
  y: number;
  r: number;
  kind: "rock" | "mine" | "jelly" | "eel" | "urchin";
  phase: number;
  baseY: number;
  alive: boolean;
  vx: number;
}

interface Pickup {
  x: number;
  y: number;
  kind: "coin" | "pearl" | "oxygen" | "chest";
  taken: boolean;
  phase: number;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  speed: number;
}

interface SectionTheme {
  name: string;
  top: string;
  mid: string;
  bottom: string;
  rock: string;
  rockLight: string;
  gap: number;
  speed: number;
}

const THEMES: SectionTheme[] = [
  { name: "Sunlit Shelf", top: "#1d8fc1", mid: "#0e5f8f", bottom: "#073a5e", rock: "#3d5a4c", rockLight: "#6f8f6a", gap: 270, speed: 170 },
  { name: "Kelp Caverns", top: "#126b78", mid: "#0a4658", bottom: "#05293a", rock: "#2f4f45", rockLight: "#4f7d63", gap: 240, speed: 195 },
  { name: "Midnight Trench", top: "#172554", mid: "#111b3f", bottom: "#070b22", rock: "#34314f", rockLight: "#56527a", gap: 215, speed: 215 },
  { name: "Crystal Abyss", top: "#2e1065", mid: "#1e1b4b", bottom: "#0b0820", rock: "#3b2f5c", rockLight: "#7c6bb0", gap: 200, speed: 235 },
];

interface State {
  status: VideoStatus;
  t: number;
  distance: number;
  x: number;
  y: number;
  vy: number;
  hull: number;
  oxygen: number;
  score: number;
  treasure: number;
  section: number;
  obstacles: Obstacle[];
  pickups: Pickup[];
  bubbles: Bubble[];
  particles: Particle[];
  popups: Popup[];
  spawnIn: number;
  pickupIn: number;
  invulnerable: number;
  shake: number;
  banner: string;
  bannerTimer: number;
  propeller: number;
  transition: number;
  seed: number;
  pointerSteer: boolean;
  hits: number;
}

function caveCenter(distance: number, x: number, section: number) {
  const wx = distance + x;
  return (
    H / 2 +
    Math.sin(wx * 0.0042 + section) * 70 +
    Math.sin(wx * 0.011 + section * 2.1) * 32 +
    Math.sin(wx * 0.023 + 1.3) * 10
  );
}

function gapAt(distance: number, x: number, section: number) {
  const theme = THEMES[clamp(section, 0, SECTIONS - 1)];
  const wx = distance + x;
  const pinch = Math.sin(wx * 0.006 + section * 0.7) * 22;
  // Ease the opening at section boundaries.
  const local = (distance + x) % SECTION_LENGTH;
  const edge = Math.min(local, SECTION_LENGTH - local);
  const widen = edge < 250 ? (250 - edge) * 0.25 : 0;
  return theme.gap + pinch + widen;
}

function ceilingAt(s: State, x: number) {
  const section = sectionAt(s.distance + x);
  return caveCenter(s.distance, x, section) - gapAt(s.distance, x, section) / 2;
}

function floorAt(s: State, x: number) {
  const section = sectionAt(s.distance + x);
  return caveCenter(s.distance, x, section) + gapAt(s.distance, x, section) / 2;
}

function sectionAt(worldX: number) {
  return clamp(Math.floor(worldX / SECTION_LENGTH), 0, SECTIONS - 1);
}

function create(): State {
  const s: State = {
    status: "ready",
    t: 0,
    distance: 0,
    x: 190,
    y: H / 2,
    vy: 0,
    hull: 100,
    oxygen: 100,
    score: 0,
    treasure: 0,
    section: 0,
    obstacles: [],
    pickups: [],
    bubbles: Array.from({ length: 40 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1, 3.5), speed: rand(15, 45) })),
    particles: [],
    popups: [],
    spawnIn: 1.2,
    pickupIn: 0.6,
    invulnerable: 0,
    shake: 0,
    banner: "",
    bannerTimer: 0,
    propeller: 0,
    transition: 0,
    seed: rand(0, 100),
    pointerSteer: false,
    hits: 0,
  };
  s.y = caveCenter(0, s.x, 0);
  return s;
}

function spawnObstacle(s: State) {
  const x = W + 50;
  const top = ceilingAt(s, x);
  const bottom = floorAt(s, x);
  const section = sectionAt(s.distance + x);
  const roll = Math.random();
  let kind: Obstacle["kind"];
  if (roll < 0.3) kind = "rock";
  else if (roll < 0.52) kind = "mine";
  else if (roll < 0.74) kind = "jelly";
  else if (roll < 0.9 || section === 0) kind = "urchin";
  else kind = "eel";

  let y: number;
  let r: number;
  let vx = 0;
  if (kind === "rock") {
    r = rand(22, 38);
    y = Math.random() < 0.5 ? top + r * 0.55 : bottom - r * 0.55;
  } else if (kind === "urchin") {
    r = 18;
    y = Math.random() < 0.5 ? top + 14 : bottom - 14;
  } else if (kind === "mine") {
    r = 15;
    y = rand(top + 45, bottom - 45);
  } else if (kind === "jelly") {
    r = 18;
    y = rand(top + 50, bottom - 50);
  } else {
    r = 14;
    y = rand(top + 50, bottom - 50);
    vx = -rand(40, 90);
  }
  s.obstacles.push({ x, y, r, kind, phase: rand(0, 6), baseY: y, alive: true, vx });
}

function spawnPickup(s: State) {
  const x = W + 40;
  const top = ceilingAt(s, x);
  const bottom = floorAt(s, x);
  const roll = Math.random();
  if (roll < 0.16) {
    s.pickups.push({ x, y: rand(top + 40, bottom - 40), kind: "oxygen", taken: false, phase: rand(0, 6) });
    return;
  }
  if (roll < 0.26) {
    s.pickups.push({ x, y: rand(top + 40, bottom - 40), kind: Math.random() < 0.5 ? "chest" : "pearl", taken: false, phase: rand(0, 6) });
    return;
  }
  const base = rand(top + 45, bottom - 45);
  const count = 4 + Math.floor(rand(0, 3));
  for (let i = 0; i < count; i++) {
    const cx = x + i * 30;
    const y = clamp(base + Math.sin(i * 0.9) * 22, ceilingAt(s, cx) + 30, floorAt(s, cx) - 30);
    s.pickups.push({ x: cx, y, kind: "coin", taken: false, phase: i });
  }
}

function damage(s: State, amount: number, label: string) {
  if (s.invulnerable > 0 || s.status !== "playing") return;
  s.hull = Math.max(0, s.hull - amount);
  s.invulnerable = 1.3;
  s.shake = 0.35;
  s.hits += 1;
  burst(s.particles, s.x, s.y, "#f97316", 22, 200);
  s.popups.push({ x: s.x, y: s.y - 36, text: `${label} -${amount}`, color: "#fca5a5", life: 0.9, maxLife: 0.9 });
  if (s.hull <= 0) {
    s.status = "over";
    s.banner = "Hull breached";
    s.bannerTimer = 3;
    burst(s.particles, s.x, s.y, "#fbbf24", 40, 280);
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.shake = Math.max(0, s.shake - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  s.propeller += dt * 30;
  for (const b of s.bubbles) {
    b.y -= b.speed * dt;
    b.x += Math.sin(s.t + b.y * 0.05) * 8 * dt - (s.status === "playing" ? 20 * dt : 0);
    if (b.y < -10) {
      b.y = H + 10;
      b.x = rand(0, W);
    }
    if (b.x < -10) b.x = W + 10;
  }

  if (s.status !== "playing") return;

  s.invulnerable = Math.max(0, s.invulnerable - dt);
  const theme = THEMES[s.section];
  let speed = theme.speed;
  if (input.down("right") || input.down("d")) speed *= 1.25;
  if (input.down("left") || input.down("a")) speed *= 0.78;

  let steer = 0;
  if (input.down("up") || input.down("w")) steer -= 1;
  if (input.down("down") || input.down("s")) steer += 1;

  const p = input.pointer;
  if (p.down && !p.startedGame && steer === 0) {
    const diff = p.y - s.y;
    if (Math.abs(diff) > 6) steer = clamp(diff / 50, -1, 1);
    const dx = p.x - s.x;
    s.x += clamp(dx, -120, 120) * dt * 1.5;
  }
  if (input.down("left") || input.down("a")) s.x -= 90 * dt;
  if (input.down("right") || input.down("d")) s.x += 70 * dt;
  s.x = clamp(s.x, 90, 360);

  const targetVy = steer * 250;
  s.vy += (targetVy - s.vy) * Math.min(1, dt * 7);
  s.y += s.vy * dt;

  const move = speed * dt;
  s.distance += move;
  s.score += move * 0.02;

  const newSection = sectionAt(s.distance);
  if (newSection !== s.section) {
    s.section = newSection;
    s.banner = `Section ${newSection + 1}: ${THEMES[newSection].name}`;
    s.bannerTimer = 2.4;
    s.score += 300;
    s.oxygen = Math.min(100, s.oxygen + 20);
  }

  // oxygen drains
  s.oxygen -= dt * (1.25 + s.section * 0.25);
  if (s.oxygen <= 0) {
    s.oxygen = 0;
    s.status = "over";
    s.banner = "Out of oxygen";
    s.bannerTimer = 3;
    return;
  }

  const top = ceilingAt(s, s.x);
  const bottom = floorAt(s, s.x);
  if (s.y - SUB_R < top + 2) {
    s.y = top + 2 + SUB_R;
    s.vy = Math.max(0, s.vy);
    damage(s, 8, "Cave wall");
  }
  if (s.y + SUB_R > bottom - 2) {
    s.y = bottom - 2 - SUB_R;
    s.vy = Math.min(0, s.vy);
    damage(s, 8, "Cave wall");
  }

  s.spawnIn -= dt;
  if (s.spawnIn <= 0) {
    spawnObstacle(s);
    if (s.section >= 2 && Math.random() < 0.15) spawnObstacle(s);
    s.spawnIn = Math.max(0.7, 1.45 - s.section * 0.14) + rand(0, 0.55);
  }
  s.pickupIn -= dt;
  if (s.pickupIn <= 0) {
    spawnPickup(s);
    s.pickupIn = rand(0.9, 1.7);
  }

  for (const o of s.obstacles) {
    o.x -= move - o.vx * dt;
    if (o.kind === "jelly") o.y = o.baseY + Math.sin(s.t * 1.6 + o.phase) * 28;
    if (o.kind === "eel") o.y = o.baseY + Math.sin(s.t * 3 + o.phase) * 16;
    if (o.kind === "rock" || o.kind === "urchin") {
      // Attached obstacles follow the cave wall as it scrolls.
      const cTop = ceilingAt(s, o.x);
      const cBottom = floorAt(s, o.x);
      if (o.baseY < caveCenter(s.distance, o.x, sectionAt(s.distance + o.x))) {
        o.y = o.kind === "rock" ? cTop + o.r * 0.55 : cTop + 14;
      } else {
        o.y = o.kind === "rock" ? cBottom - o.r * 0.55 : cBottom - 14;
      }
    } else {
      o.y = clamp(o.y, ceilingAt(s, o.x) + o.r + 4, floorAt(s, o.x) - o.r - 4);
      if (o.kind === "mine") o.baseY = o.y;
    }
    if (!o.alive) continue;
    const hitRadius = o.kind === "eel" ? o.r + 12 : o.r;
    const dx = o.kind === "eel" ? Math.max(0, Math.abs(o.x - s.x) - 22) : Math.abs(o.x - s.x);
    if (Math.hypot(dx, o.y - s.y) < hitRadius + SUB_R - 3) {
      if (o.kind === "mine") {
        o.alive = false;
        burst(s.particles, o.x, o.y, "#fb923c", 30, 260);
        damage(s, 22, "Mine");
      } else if (o.kind === "jelly") damage(s, 8, "Jellyfish");
      else if (o.kind === "eel") damage(s, 10, "Eel");
      else if (o.kind === "urchin") damage(s, 8, "Urchin");
      else damage(s, 12, "Rock");
    }
  }
  s.obstacles = s.obstacles.filter((o) => o.alive && o.x > -80);

  for (const item of s.pickups) {
    item.x -= move;
    if (item.taken) continue;
    if (Math.hypot(item.x - s.x, item.y - s.y) < SUB_R + 14) {
      item.taken = true;
      s.treasure += item.kind === "oxygen" ? 0 : 1;
      let points = 25;
      let color = "#fde68a";
      let text = "+25";
      if (item.kind === "pearl") {
        points = 150;
        color = "#f5d0fe";
        text = "Pearl +150";
      } else if (item.kind === "chest") {
        points = 300;
        color = "#fcd34d";
        text = "Chest +300";
      } else if (item.kind === "oxygen") {
        points = 40;
        s.oxygen = Math.min(100, s.oxygen + 28);
        color = "#a5f3fc";
        text = "Oxygen +28";
      }
      s.score += points;
      s.popups.push({ x: item.x, y: item.y - 18, text, color, life: 0.8, maxLife: 0.8 });
      burst(s.particles, item.x, item.y, color, 10, 100);
    }
  }
  s.pickups = s.pickups.filter((item) => !item.taken && item.x > -40);

  if (Math.random() < 0.35) {
    s.particles.push({
      x: s.x - 34,
      y: s.y + rand(-4, 4),
      vx: -rand(30, 70),
      vy: -rand(20, 50),
      life: rand(0.6, 1.2),
      maxLife: 1.2,
      size: rand(1.5, 3.5),
      color: "rgba(191, 239, 255, 0.7)",
      gravity: -20,
    });
  }

  if (s.distance >= SECTION_LENGTH * SECTIONS && s.status === "playing") {
    s.status = "won";
    s.score += Math.round(s.hull * 10 + s.oxygen * 5) + 1000;
    s.banner = "You reached the sunken harbor!";
    s.bannerTimer = 3;
  }
  s.score = Math.floor(s.score);
}

function drawCave(ctx: CanvasRenderingContext2D, s: State) {
  const theme = THEMES[s.section];
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= W; x += 8) {
    const jag = Math.sin((s.distance + x) * 0.08) * 5 + Math.sin((s.distance + x) * 0.21) * 3;
    ctx.lineTo(x, ceilingAt(s, x) + jag);
  }
  ctx.lineTo(W, 0);
  ctx.closePath();
  const topRock = ctx.createLinearGradient(0, 0, 0, 260);
  topRock.addColorStop(0, "#05070d");
  topRock.addColorStop(1, theme.rock);
  ctx.fillStyle = topRock;
  ctx.fill();
  ctx.strokeStyle = theme.rockLight;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) {
    const jag = Math.sin((s.distance + x) * 0.07 + 2) * 5 + Math.cos((s.distance + x) * 0.19) * 3;
    ctx.lineTo(x, floorAt(s, x) + jag);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  const bottomRock = ctx.createLinearGradient(0, 300, 0, H);
  bottomRock.addColorStop(0, theme.rock);
  bottomRock.addColorStop(1, "#05070d");
  ctx.fillStyle = bottomRock;
  ctx.fill();
  ctx.strokeStyle = theme.rockLight;
  ctx.lineWidth = 4;
  ctx.stroke();

  // stalactites and stalagmites
  for (let i = 0; i < 24; i++) {
    const wx = Math.floor((s.distance + i * 47) / 47) * 47;
    const x = wx - s.distance;
    if (x < -20 || x > W + 20) continue;
    const len = 10 + ((wx * 7) % 23);
    ctx.fillStyle = theme.rock;
    ctx.beginPath();
    ctx.moveTo(x - 8, ceilingAt(s, x) - 2);
    ctx.lineTo(x, ceilingAt(s, x) + len);
    ctx.lineTo(x + 8, ceilingAt(s, x) - 2);
    ctx.fill();
    const x2 = x + 23;
    ctx.beginPath();
    ctx.moveTo(x2 - 9, floorAt(s, x2) + 2);
    ctx.lineTo(x2, floorAt(s, x2) - len * 0.8);
    ctx.lineTo(x2 + 9, floorAt(s, x2) + 2);
    ctx.fill();
  }

  // rock texture speckles
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i < 50; i++) {
    const x = ((i * 131 - s.distance * 1) % (W + 40) + W + 40) % (W + 40) - 20;
    const y = i % 2 === 0 ? ((i * 37) % 90) + 8 : H - 8 - ((i * 29) % 80);
    circle(ctx, x, y, 2 + (i % 3));
    ctx.fill();
  }
}

function drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle, t: number, s: State) {
  ctx.save();
  ctx.translate(o.x, o.y);
  if (o.kind === "rock") {
    const g = ctx.createRadialGradient(-o.r * 0.3, -o.r * 0.4, 2, 0, 0, o.r);
    g.addColorStop(0, THEMES[s.section].rockLight);
    g.addColorStop(1, "#111827");
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const rr = o.r * (0.82 + ((i * 37 + Math.floor(o.phase * 10)) % 5) / 22);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr * 0.9;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(74, 222, 128, 0.25)";
    ctx.beginPath();
    ctx.ellipse(-o.r * 0.2, -o.r * 0.45, o.r * 0.45, o.r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (o.kind === "urchin") {
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.sin(t + o.phase) * 0.05;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
      ctx.lineTo(Math.cos(a) * (o.r + 6), Math.sin(a) * (o.r + 6));
      ctx.stroke();
    }
    ctx.fillStyle = "#4c1d95";
    circle(ctx, 0, 0, 11);
    ctx.fill();
    ctx.fillStyle = "#a78bfa";
    circle(ctx, -3, -3, 3);
    ctx.fill();
  } else if (o.kind === "mine") {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -o.r);
    ctx.lineTo(Math.sin(t + o.phase) * 6, ceilingAt(s, o.x));
    ctx.stroke();
    ctx.strokeStyle = "#1f2937";
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * o.r * 0.7, Math.sin(a) * o.r * 0.7);
      ctx.lineTo(Math.cos(a) * (o.r + 7), Math.sin(a) * (o.r + 7));
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(-5, -6, 1, 0, 0, o.r);
    g.addColorStop(0, "#64748b");
    g.addColorStop(1, "#0f172a");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, o.r);
    ctx.fill();
    ctx.fillStyle = `rgba(248, 113, 113, ${0.55 + Math.sin(t * 6 + o.phase) * 0.4})`;
    circle(ctx, 0, 0, 4);
    ctx.fill();
  } else if (o.kind === "jelly") {
    ctx.shadowColor = "#f0abfc";
    ctx.shadowBlur = 14;
    const g = ctx.createRadialGradient(0, -6, 2, 0, -2, o.r + 4);
    g.addColorStop(0, "rgba(253, 232, 255, 0.95)");
    g.addColorStop(0.6, "rgba(232, 121, 249, 0.7)");
    g.addColorStop(1, "rgba(162, 28, 175, 0.35)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, o.r, Math.PI, 0);
    ctx.quadraticCurveTo(o.r * 0.5, 8, 0, 4 + Math.sin(t * 4 + o.phase) * 2);
    ctx.quadraticCurveTo(-o.r * 0.5, 8, -o.r, 0);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(245, 208, 254, 0.65)";
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 6, 4);
      for (let k = 1; k <= 4; k++) {
        ctx.lineTo(i * 6 + Math.sin(t * 4 + k + i + o.phase) * 4, 4 + k * 7);
      }
      ctx.stroke();
    }
  } else {
    const wiggle = Math.sin(t * 8 + o.phase);
    ctx.strokeStyle = "#065f46";
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, wiggle * 5);
    ctx.quadraticCurveTo(-10, -wiggle * 10, 8, wiggle * 4);
    ctx.quadraticCurveTo(20, wiggle * 8, 30, 0);
    ctx.stroke();
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = "#064e3b";
    circle(ctx, 30, -2, 8);
    ctx.fill();
    ctx.fillStyle = "#fef08a";
    circle(ctx, 33, -4, 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPickup(ctx: CanvasRenderingContext2D, item: Pickup, t: number) {
  const y = item.y + Math.sin(t * 3 + item.phase) * 3;
  ctx.save();
  ctx.translate(item.x, y);
  if (item.kind === "coin") {
    const spin = Math.max(0.18, Math.abs(Math.cos(t * 4 + item.phase)));
    ctx.scale(spin, 1);
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#b45309";
    circle(ctx, 0, 0, 9);
    ctx.fill();
    ctx.fillStyle = "#fcd34d";
    circle(ctx, 0, 0, 6.5);
    ctx.fill();
    ctx.fillStyle = "#92400e";
    ctx.fillRect(-1.5, -4, 3, 8);
  } else if (item.kind === "pearl") {
    ctx.shadowColor = "#f5d0fe";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#6b7280";
    ctx.beginPath();
    ctx.ellipse(0, 6, 14, 6, 0, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -2, 14, 7, 0, Math.PI, 0);
    ctx.fill();
    const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, 8);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(1, "#e9d5ff");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, 7);
    ctx.fill();
  } else if (item.kind === "chest") {
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#78350f";
    roundRect(ctx, -14, -6, 28, 18, 3);
    ctx.fill();
    ctx.fillStyle = "#92400e";
    ctx.beginPath();
    ctx.moveTo(-14, -6);
    ctx.quadraticCurveTo(0, -20, 14, -6);
    ctx.fill();
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(-14, -3, 28, 3);
    ctx.fillRect(-3, -4, 6, 8);
  } else {
    ctx.shadowColor = "#67e8f9";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#e0f2fe";
    roundRect(ctx, -7, -13, 14, 26, 6);
    ctx.fill();
    ctx.fillStyle = "#0891b2";
    ctx.fillRect(-7, -3, 14, 7);
    ctx.fillStyle = "#475569";
    ctx.fillRect(-4, -17, 8, 5);
    drawLabel(ctx, "O₂", 0, 0.5, 8, "#ffffff");
  }
  ctx.restore();
}

function drawSub(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(clamp(s.vy / 900, -0.25, 0.25));
  if (s.invulnerable > 0 && Math.floor(s.t * 16) % 2 === 0) ctx.globalAlpha = 0.4;

  // headlight beam
  const beam = ctx.createLinearGradient(20, 0, 260, 0);
  beam.addColorStop(0, "rgba(254, 249, 195, 0.35)");
  beam.addColorStop(1, "rgba(254, 249, 195, 0)");
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(28, -4);
  ctx.lineTo(270, -60);
  ctx.lineTo(270, 60);
  ctx.lineTo(28, 4);
  ctx.closePath();
  ctx.fill();

  // propeller
  ctx.fillStyle = "#94a3b8";
  const blade = Math.sin(s.propeller) * 10;
  ctx.beginPath();
  ctx.ellipse(-36, 0, 3, Math.abs(blade) + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#475569";
  ctx.fillRect(-36, -3, 8, 6);

  // tail fins
  ctx.fillStyle = "#c2410c";
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.lineTo(-38, -16);
  ctx.lineTo(-30, 0);
  ctx.lineTo(-38, 16);
  ctx.closePath();
  ctx.fill();

  const hull = ctx.createLinearGradient(0, -18, 0, 18);
  hull.addColorStop(0, "#fde047");
  hull.addColorStop(0.45, "#f59e0b");
  hull.addColorStop(1, "#b45309");
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.ellipse(0, 0, 34, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#78350f";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // conning tower and periscope
  ctx.fillStyle = "#ea580c";
  roundRect(ctx, -10, -27, 20, 13, 4);
  ctx.fill();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(2, -26);
  ctx.lineTo(2, -36);
  ctx.lineTo(9, -36);
  ctx.stroke();

  // portholes
  for (const px of [-14, 2, 18]) {
    ctx.fillStyle = "#0c4a6e";
    circle(ctx, px, 0, 6);
    ctx.fill();
    ctx.fillStyle = "#7dd3fc";
    circle(ctx, px, 0, 4.3);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    circle(ctx, px - 1.5, -1.5, 1.4);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(-2, -10, 22, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#fef9c3";
  circle(ctx, 31, 0, 4);
  ctx.fill();
  ctx.restore();
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, value: number, color: string) {
  drawLabel(ctx, label, x, y + 7, 12, "#e0f2fe", "left", 700);
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, x + 58, y, w, 14, 7);
  ctx.fill();
  const ratio = clamp(value / 100, 0, 1);
  ctx.fillStyle = ratio < 0.3 ? "#ef4444" : color;
  roundRect(ctx, x + 58, y, Math.max(4, w * ratio), 14, 7);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = 1;
  roundRect(ctx, x + 58, y, w, 14, 7);
  ctx.stroke();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 10);
  const theme = THEMES[s.section];
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, theme.top],
    [0.5, theme.mid],
    [1, theme.bottom],
  ]);
  ctx.fillRect(0, 0, W, H);

  // light rays
  ctx.save();
  ctx.globalAlpha = s.section === 0 ? 0.12 : 0.05;
  ctx.fillStyle = "#e0f2fe";
  for (let i = 0; i < 5; i++) {
    const x = ((i * 230 - s.distance * 0.15) % (W + 300) + W + 300) % (W + 300) - 150;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 50, 0);
    ctx.lineTo(x + 150, H);
    ctx.lineTo(x + 40, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // background kelp and distant fish silhouettes
  ctx.strokeStyle = "rgba(16, 185, 129, 0.18)";
  ctx.lineWidth = 6;
  for (let i = 0; i < 10; i++) {
    const x = ((i * 113 - s.distance * 0.4) % (W + 60) + W + 60) % (W + 60) - 30;
    const base = floorAt(s, x);
    ctx.beginPath();
    ctx.moveTo(x, base);
    for (let k = 1; k <= 6; k++) ctx.lineTo(x + Math.sin(s.t * 1.5 + k + i) * 8, base - k * 16);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(2, 20, 40, 0.25)";
  for (let i = 0; i < 6; i++) {
    const x = ((i * 197 - s.distance * 0.25 - s.t * 20) % (W + 80) + W + 80) % (W + 80) - 40;
    const y = 120 + ((i * 71) % 300);
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 10, y);
    ctx.lineTo(x + 22, y - 7);
    ctx.lineTo(x + 22, y + 7);
    ctx.fill();
  }

  for (const b of s.bubbles) {
    ctx.strokeStyle = "rgba(191, 239, 255, 0.45)";
    ctx.lineWidth = 1;
    circle(ctx, b.x, b.y, b.r);
    ctx.stroke();
  }

  drawCave(ctx, s);

  for (const item of s.pickups) drawPickup(ctx, item, s.t);
  for (const o of s.obstacles) drawObstacle(ctx, o, s.t, s);
  drawSub(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.section >= 2) {
    const dark = ctx.createRadialGradient(s.x + 40, s.y, 60, s.x + 40, s.y, 520);
    dark.addColorStop(0, "rgba(0,0,0,0)");
    dark.addColorStop(1, s.section === 3 ? "rgba(0,0,10,0.55)" : "rgba(0,0,10,0.38)");
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  // HUD
  ctx.fillStyle = "rgba(2, 12, 27, 0.66)";
  roundRect(ctx, 12, 10, 410, 58, 12);
  ctx.fill();
  drawBar(ctx, 24, 18, 130, "Hull", s.hull, "#4ade80");
  drawBar(ctx, 224, 18, 130, "Oxygen", s.oxygen, "#38bdf8");
  drawLabel(ctx, `Section ${s.section + 1}/${SECTIONS} · ${theme.name}`, 24, 54, 13, "#bae6fd", "left", 700);

  const total = SECTION_LENGTH * SECTIONS;
  ctx.fillStyle = "rgba(2, 12, 27, 0.66)";
  roundRect(ctx, W - 282, 10, 270, 58, 12);
  ctx.fill();
  drawLabel(ctx, `Treasure ${s.treasure}`, W - 268, 26, 14, "#fde68a", "left");
  drawLabel(ctx, `${Math.min(100, Math.floor((s.distance / total) * 100))}% of voyage`, W - 26, 26, 13, "#e0f2fe", "right", 700);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, W - 268, 44, 242, 8, 4);
  ctx.fill();
  for (let i = 1; i < SECTIONS; i++) {
    ctx.fillStyle = "rgba(2, 12, 27, 0.8)";
    ctx.fillRect(W - 268 + (242 * i) / SECTIONS, 44, 2, 8);
  }
  ctx.fillStyle = "#fbbf24";
  roundRect(ctx, W - 268, 44, Math.max(4, 242 * clamp(s.distance / total, 0, 1)), 8, 4);
  ctx.fill();

  if (s.bannerTimer > 0 && s.banner) {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.5);
    ctx.fillStyle = "rgba(2, 12, 27, 0.8)";
    roundRect(ctx, W / 2 - 230, 100, 460, 54, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(125, 211, 252, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawLabel(ctx, s.banner, W / 2, 127, 23, "#f0f9ff");
    ctx.globalAlpha = 1;
  }
}

export const deepCurrent: VideoDefinition<State> = {
  slug: "deep-current",
  width: W,
  height: H,
  hint: "Steer the submarine with ↑ ↓ or W S, or hold the pointer and move it to guide the sub. Collect coins, pearls, chests, and oxygen tanks. Avoid cave walls, rocks, mines, urchins, jellyfish, and eels.",
  startLabel: "Click or press Space to dive",
  touchButtons: [
    { label: "Rise", key: "up", hold: true },
    { label: "Dive", key: "down", hold: true },
    { label: "Slow", key: "left", hold: true },
    { label: "Boost", key: "right", hold: true },
  ],
  create,
  begin(s) {
    if (s.status === "ready") {
      s.status = "playing";
      s.banner = `Section 1: ${THEMES[0].name}`;
      s.bannerTimer = 2.2;
    }
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "over" ? s.banner || "Dive ended" : s.status === "won" ? "Voyage complete" : "Deep Current",
      stats: [
        { label: "Section", value: `${s.section + 1}/${SECTIONS}` },
        { label: "Hull", value: `${Math.ceil(s.hull)}%` },
        { label: "Oxygen", value: `${Math.ceil(s.oxygen)}%` },
        { label: "Treasure", value: String(s.treasure) },
      ],
      message: `${s.treasure} treasures • ${s.hits} collisions`,
      summary: `Deep Current • ${s.status === "won" ? "completed all 4 sections" : `ended in section ${s.section + 1}`} • ${s.score.toLocaleString()} pts • ${s.treasure} treasures`,
    };
  },
};
