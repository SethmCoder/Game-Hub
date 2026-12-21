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
const GRAVITY = 250;
const ROUNDS_TO_WIN = 2;
const MAX_HEALTH = 100;

interface Tank {
  x: number;
  y: number;
  angle: number;
  power: number;
  health: number;
  facing: 1 | -1;
  recoil: number;
  hitFlash: number;
  fall: number;
}

interface Shell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: "player" | "enemy";
  trail: { x: number; y: number }[];
  alive: boolean;
}

interface Crater {
  x: number;
  y: number;
  r: number;
  life: number;
}

interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
}

type Turn = "player" | "enemy" | "flight" | "resolve";

interface State {
  status: VideoStatus;
  t: number;
  terrain: number[];
  player: Tank;
  enemy: Tank;
  shell: Shell | null;
  turn: Turn;
  owner: "player" | "enemy";
  wind: number;
  windTarget: number;
  round: number;
  playerRounds: number;
  enemyRounds: number;
  shots: number;
  score: number;
  damageDealt: number;
  aiDelay: number;
  resolveTimer: number;
  particles: Particle[];
  popups: Popup[];
  craters: Crater[];
  clouds: Cloud[];
  shake: number;
  banner: string;
  bannerTimer: number;
  terrainSeed: number;
  lastPlayerShot: { angle: number; power: number } | null;
  message: string;
  roundEnding: boolean;
}

function generateTerrain(seed: number): number[] {
  const terrain = new Array<number>(W + 1);
  const base = 390;
  for (let x = 0; x <= W; x++) {
    const y =
      base +
      Math.sin(x * 0.008 + seed) * 48 +
      Math.sin(x * 0.021 + seed * 1.7) * 24 +
      Math.sin(x * 0.047 + seed * 0.4) * 9 -
      Math.exp(-Math.pow((x - W / 2) / 120, 2)) * 55;
    terrain[x] = clamp(y, 250, H - 70);
  }
  // Flatten pads under both tanks.
  flatten(terrain, 150, 48);
  flatten(terrain, W - 150, 48);
  return terrain;
}

function flatten(terrain: number[], center: number, radius: number) {
  const level = terrain[Math.round(center)];
  for (let x = Math.floor(center - radius * 1.8); x <= Math.ceil(center + radius * 1.8); x++) {
    if (x < 0 || x > W) continue;
    const d = Math.abs(x - center);
    const blend = d <= radius ? 1 : clamp(1 - (d - radius) / (radius * 0.8), 0, 1);
    const smooth = blend * blend * (3 - 2 * blend);
    terrain[x] = terrain[x] + (level - terrain[x]) * smooth;
  }
}

function groundAt(terrain: number[], x: number) {
  const i = clamp(Math.round(x), 0, W);
  return terrain[i];
}

function makeTank(x: number, terrain: number[], facing: 1 | -1, angle: number): Tank {
  return {
    x,
    y: groundAt(terrain, x),
    angle,
    power: 62,
    health: MAX_HEALTH,
    facing,
    recoil: 0,
    hitFlash: 0,
    fall: 0,
  };
}

function create(): State {
  const seed = rand(0, 10);
  const terrain = generateTerrain(seed);
  return {
    status: "ready",
    t: 0,
    terrain,
    player: makeTank(150, terrain, 1, 48),
    enemy: makeTank(W - 150, terrain, -1, 48),
    shell: null,
    turn: "player",
    owner: "player",
    wind: rand(-35, 35),
    windTarget: rand(-35, 35),
    round: 1,
    playerRounds: 0,
    enemyRounds: 0,
    shots: 0,
    score: 0,
    damageDealt: 0,
    aiDelay: 0,
    resolveTimer: 0,
    particles: [],
    popups: [],
    craters: [],
    clouds: Array.from({ length: 6 }, (_, i) => ({
      x: i * 180 + rand(0, 60),
      y: 50 + ((i * 37) % 90),
      scale: 0.7 + (i % 3) * 0.25,
      speed: 6 + i * 2,
    })),
    shake: 0,
    banner: "",
    bannerTimer: 0,
    terrainSeed: seed,
    lastPlayerShot: null,
    message: "Your turn",
    roundEnding: false,
  };
}

function muzzle(tank: Tank) {
  const rad = (tank.angle * Math.PI) / 180;
  const len = 34;
  return {
    x: tank.x + Math.cos(rad) * len * tank.facing,
    y: tank.y - 16 - Math.sin(rad) * len,
  };
}

function velocity(tank: Tank) {
  const rad = (tank.angle * Math.PI) / 180;
  const speed = tank.power * 7.4;
  return {
    vx: Math.cos(rad) * speed * tank.facing,
    vy: -Math.sin(rad) * speed,
  };
}

function fire(s: State, owner: "player" | "enemy") {
  const tank = owner === "player" ? s.player : s.enemy;
  if (tank.health <= 0) return;
  const m = muzzle(tank);
  const v = velocity(tank);
  s.shell = {
    x: m.x,
    y: m.y,
    vx: v.vx,
    vy: v.vy,
    owner,
    trail: [],
    alive: true,
  };
  s.owner = owner;
  s.turn = "flight";
  s.shots += 1;
  tank.recoil = 1;
  burst(s.particles, m.x, m.y, "#fde68a", 10, 120);
  if (owner === "player") s.lastPlayerShot = { angle: tank.angle, power: tank.power };
  s.message = owner === "player" ? "Shell away" : "Enemy fires";
}

function tankHit(tank: Tank, x: number, y: number) {
  return Math.abs(x - tank.x) < 25 && y > tank.y - 38 && y < tank.y + 6;
}

function carve(s: State, x: number, y: number, radius: number) {
  for (let i = Math.max(0, Math.floor(x - radius)); i <= Math.min(W, Math.ceil(x + radius)); i++) {
    const dx = i - x;
    const half = Math.sqrt(Math.max(0, radius * radius - dx * dx));
    const bottom = y + half;
    const top = y - half;
    if (s.terrain[i] >= top && s.terrain[i] <= bottom) {
      s.terrain[i] = Math.min(H - 42, bottom);
    } else if (s.terrain[i] > bottom && top < s.terrain[i]) {
      // Explosion entirely underground still scoops downward a little from the surface nearby.
    }
  }
  s.craters.push({ x, y, r: radius, life: 1 });
}

function damageTank(s: State, tank: Tank, x: number, y: number, isPlayer: boolean) {
  const cx = tank.x;
  const cy = tank.y - 14;
  const d = Math.hypot(cx - x, cy - y);
  const radius = 78;
  if (d > radius || tank.health <= 0) return 0;
  const direct = tankHit(tank, x, y) || d < 24;
  const amount = direct ? 48 : Math.round(42 * (1 - d / radius) + 6);
  tank.health = Math.max(0, tank.health - amount);
  tank.hitFlash = 0.4;
  s.popups.push({
    x: tank.x,
    y: tank.y - 58,
    text: `-${amount}`,
    color: isPlayer ? "#fca5a5" : "#fde68a",
    life: 1,
    maxLife: 1,
  });
  if (!isPlayer) {
    s.damageDealt += amount;
    s.score += amount * 10;
    if (direct) {
      s.score += 150;
      s.popups.push({ x: tank.x, y: tank.y - 80, text: "Direct hit!", color: "#fef08a", life: 1, maxLife: 1 });
    }
  }
  return amount;
}

function explode(s: State, x: number, y: number) {
  const radius = 42;
  carve(s, x, y, radius);
  burst(s.particles, x, y, "#fb923c", 30, 250);
  burst(s.particles, x, y, "#78716c", 18, 150);
  burst(s.particles, x, y, "#fde047", 10, 180);
  s.shake = 0.35;
  s.craters.push({ x, y, r: radius * 1.4, life: 0.6 });

  const playerDamage = damageTank(s, s.player, x, y, true);
  const enemyDamage = damageTank(s, s.enemy, x, y, false);
  if (playerDamage === 0 && enemyDamage === 0 && s.shell?.owner === "player") {
    s.popups.push({ x, y: y - 30, text: "Miss", color: "#e2e8f0", life: 0.7, maxLife: 0.7 });
  }
  s.shell = null;
  s.turn = "resolve";
  s.resolveTimer = 1.1;
}

function settleTanks(s: State, dt: number) {
  for (const tank of [s.player, s.enemy]) {
    const ground = groundAt(s.terrain, tank.x);
    if (tank.y < ground - 1) {
      const before = tank.y;
      tank.fall += 900 * dt;
      tank.y = Math.min(ground, tank.y + tank.fall * dt);
      if (tank.y >= ground) {
        const drop = ground - before;
        tank.fall = 0;
        if (drop > 35 && tank.health > 0) {
          const dmg = Math.min(18, Math.round((drop - 35) * 0.25));
          tank.health = Math.max(0, tank.health - dmg);
          if (tank === s.enemy) s.score += dmg * 5;
        }
      }
    } else {
      tank.y = ground;
      tank.fall = 0;
    }
  }
}

function planEnemyShot(s: State) {
  const tank = s.enemy;
  const target = s.player;
  let bestAngle = 50;
  let bestPower = 60;
  let bestError = Infinity;
  const m = muzzle(tank);

  for (let angle = 22; angle <= 78; angle += 3) {
    for (let power = 30; power <= 100; power += 3) {
      const rad = (angle * Math.PI) / 180;
      const speed = power * 7.4;
      let x = tank.x + Math.cos(rad) * 34 * tank.facing;
      let y = tank.y - 16 - Math.sin(rad) * 34;
      let vx = Math.cos(rad) * speed * tank.facing;
      let vy = -Math.sin(rad) * speed;
      let closest = Math.hypot(x - target.x, y - (target.y - 14));
      const step = 1 / 30;
      for (let i = 0; i < 240; i++) {
        vx += s.wind * step;
        vy += GRAVITY * step;
        x += vx * step;
        y += vy * step;
        closest = Math.min(closest, Math.hypot(x - target.x, y - (target.y - 14)));
        if (x < -40 || x > W + 40 || y > H + 40) break;
        if (y >= groundAt(s.terrain, x) && i > 4) break;
        if (i > 3 && tankHit(s.enemy, x, y) && x > s.enemy.x - 40) break;
      }
      if (closest < bestError) {
        bestError = closest;
        bestAngle = angle;
        bestPower = power;
      }
    }
  }
  void m;

  const difficultyError = Math.max(2.5, 9 - s.round * 1.8 - s.enemyRounds * 1.5);
  tank.angle = clamp(bestAngle + rand(-difficultyError, difficultyError), 12, 85);
  tank.power = clamp(bestPower + rand(-difficultyError * 1.3, difficultyError * 1.3), 20, 100);
}

function nextRound(s: State) {
  s.round += 1;
  s.terrainSeed = rand(0, 10);
  s.terrain = generateTerrain(s.terrainSeed);
  s.player = makeTank(150 + rand(-20, 20), s.terrain, 1, s.player.angle);
  s.enemy = makeTank(W - 150 + rand(-20, 20), s.terrain, -1, 48);
  s.player.power = 62;
  s.wind = rand(-45, 45);
  s.shell = null;
  s.turn = s.round % 2 === 0 ? "enemy" : "player";
  s.aiDelay = 1.2;
  s.roundEnding = false;
  s.banner = `Round ${s.round}`;
  s.bannerTimer = 1.8;
  s.message = s.turn === "player" ? "Your turn" : "Enemy aims";
  s.craters = [];
}

function resolveTurn(s: State) {
  const playerDead = s.player.health <= 0;
  const enemyDead = s.enemy.health <= 0;
  if (playerDead || enemyDead) {
    if (enemyDead && !playerDead) {
      s.playerRounds += 1;
      s.score += 500 + s.player.health * 5;
      s.banner = "Round won!";
    } else if (playerDead && !enemyDead) {
      s.enemyRounds += 1;
      s.banner = "Round lost";
    } else {
      s.banner = "Both tanks destroyed";
      s.playerRounds += 1;
      s.enemyRounds += 1;
    }
    s.bannerTimer = 2;
    burst(
      s.particles,
      enemyDead ? s.enemy.x : s.player.x,
      (enemyDead ? s.enemy.y : s.player.y) - 14,
      "#f97316",
      40,
      280
    );

    if (s.playerRounds >= ROUNDS_TO_WIN || s.enemyRounds >= ROUNDS_TO_WIN) {
      if (s.playerRounds >= ROUNDS_TO_WIN && s.playerRounds > s.enemyRounds) {
        s.status = "won";
        s.score += 1000;
      } else if (s.enemyRounds >= ROUNDS_TO_WIN && s.enemyRounds > s.playerRounds) {
        s.status = "over";
      } else {
        // A tie at the limit continues with another round.
        s.resolveTimer = 2;
        s.roundEnding = true;
        s.turn = "resolve";
        return;
      }
      s.turn = "resolve";
      return;
    }
    s.roundEnding = true;
    s.resolveTimer = 2.2;
    return;
  }

  if (s.owner === "player") {
    s.turn = "enemy";
    s.aiDelay = 0.9 + rand(0, 0.5);
    s.message = "Enemy aims";
  } else {
    s.turn = "player";
    s.message = "Your turn";
    s.wind = clamp(s.wind + rand(-18, 18), -55, 55);
  }
}

const BUTTONS = {
  angleDown: { x: 18, y: H - 58, w: 70, h: 42, label: "Angle −" },
  angleUp: { x: 94, y: H - 58, w: 70, h: 42, label: "Angle +" },
  powerDown: { x: 184, y: H - 58, w: 74, h: 42, label: "Power −" },
  powerUp: { x: 264, y: H - 58, w: 74, h: 42, label: "Power +" },
  fire: { x: W - 150, y: H - 62, w: 132, h: 48, label: "FIRE" },
};

function inside(x: number, y: number, r: { x: number; y: number; w: number; h: number }) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.shake = Math.max(0, s.shake - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  for (const tank of [s.player, s.enemy]) {
    tank.recoil = Math.max(0, tank.recoil - dt * 4);
    tank.hitFlash = Math.max(0, tank.hitFlash - dt);
  }
  for (const c of s.craters) c.life -= dt;
  s.craters = s.craters.filter((c) => c.life > 0);
  for (const c of s.clouds) {
    c.x += (c.speed + s.wind * 0.15) * dt;
    if (c.x > W + 100) c.x = -120;
    if (c.x < -140) c.x = W + 80;
  }

  if (s.status !== "playing") return;

  settleTanks(s, dt);

  if (s.turn === "player" && s.player.health > 0) {
    const rate = 38 * dt;
    let angleDelta = 0;
    let powerDelta = 0;
    if (input.down("left") || input.down("a")) angleDelta += rate;
    if (input.down("right") || input.down("d")) angleDelta -= rate;
    if (input.down("up") || input.down("w")) powerDelta += 30 * dt;
    if (input.down("down") || input.down("s")) powerDelta -= 30 * dt;

    const p = input.pointer;
    if (p.down && !p.startedGame) {
      if (inside(p.x, p.y, BUTTONS.angleDown)) angleDelta -= rate;
      if (inside(p.x, p.y, BUTTONS.angleUp)) angleDelta += rate;
      if (inside(p.x, p.y, BUTTONS.powerDown)) powerDelta -= 30 * dt;
      if (inside(p.x, p.y, BUTTONS.powerUp)) powerDelta += 30 * dt;
    }
    s.player.angle = clamp(s.player.angle + angleDelta, 5, 88);
    s.player.power = clamp(s.player.power + powerDelta, 15, 100);

    const fireClick = p.pressed && !p.startedGame && inside(p.x, p.y, BUTTONS.fire);
    if (fireClick || input.pressed("space") || input.pressed("enter") || input.pressed("f")) {
      fire(s, "player");
    }
  }

  if (s.turn === "enemy") {
    if (s.aiDelay > 0.75 && s.enemy.angle === 48 && s.aiDelay > 0) {
      // Plan once at the beginning of the aiming delay.
    }
    if (!enemyPlanned(s)) {
      planEnemyShot(s);
      markEnemyPlanned(s);
    }
    s.aiDelay -= dt;
    if (s.aiDelay <= 0) {
      clearEnemyPlanned(s);
      fire(s, "enemy");
    }
  }

  if (s.turn === "flight" && s.shell) {
    const shell = s.shell;
    const steps = 3;
    const h = dt / steps;
    for (let i = 0; i < steps && shell.alive; i++) {
      shell.vx += s.wind * h;
      shell.vy += GRAVITY * h;
      const nx = shell.x + shell.vx * h;
      const ny = shell.y + shell.vy * h;
      shell.trail.push({ x: shell.x, y: shell.y });
      if (shell.trail.length > 40) shell.trail.shift();

      const target = shell.owner === "player" ? s.enemy : s.player;
      const self = shell.owner === "player" ? s.player : s.enemy;
      const travelled = Math.hypot(nx - muzzle(self).x, ny - muzzle(self).y);
      if (target.health > 0 && tankHit(target, nx, ny)) {
        shell.alive = false;
        explode(s, nx, ny);
        break;
      }
      if (travelled > 45 && tankHit(self, nx, ny)) {
        shell.alive = false;
        explode(s, nx, ny);
        break;
      }
      if (nx < -30 || nx > W + 30 || ny > H + 20) {
        shell.alive = false;
        s.shell = null;
        s.turn = "resolve";
        s.resolveTimer = 0.7;
        s.popups.push({ x: clamp(nx, 40, W - 40), y: 80, text: "Out of bounds", color: "#e2e8f0", life: 0.8, maxLife: 0.8 });
        break;
      }
      if (ny >= groundAt(s.terrain, nx)) {
        shell.alive = false;
        explode(s, nx, Math.min(ny, groundAt(s.terrain, nx)));
        break;
      }
      shell.x = nx;
      shell.y = ny;
    }
  }

  if (s.turn === "resolve") {
    s.resolveTimer -= dt;
    const settled = Math.abs(s.player.y - groundAt(s.terrain, s.player.x)) < 1 && Math.abs(s.enemy.y - groundAt(s.terrain, s.enemy.x)) < 1;
    if (s.resolveTimer <= 0 && (settled || s.resolveTimer < -2)) {
      if (s.roundEnding) {
        if (s.status === "playing") nextRound(s);
      } else {
        resolveTurn(s);
      }
    }
  }
}

const planned = new WeakSet<State>();
function enemyPlanned(s: State) {
  return planned.has(s);
}
function markEnemyPlanned(s: State) {
  planned.add(s);
}
function clearEnemyPlanned(s: State) {
  planned.delete(s);
}

function drawTank(ctx: CanvasRenderingContext2D, tank: Tank, color: string, dark: string, t: number) {
  if (tank.health <= 0) {
    ctx.save();
    ctx.translate(tank.x, tank.y);
    ctx.fillStyle = "#292524";
    ctx.beginPath();
    ctx.ellipse(0, -6, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(249, 115, 22, ${0.45 + Math.sin(t * 9) * 0.2})`;
    circle(ctx, -4, -14, 7);
    ctx.fill();
    ctx.fillStyle = "rgba(71, 85, 105, 0.65)";
    circle(ctx, 4, -28 - ((t * 12) % 18), 8 + ((t * 12) % 18) * 0.3);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  const slopeX = tank.x;
  ctx.translate(slopeX, tank.y);
  ctx.scale(tank.facing, 1);

  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.ellipse(2, 2, 30, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // barrel
  ctx.save();
  ctx.translate(-tank.recoil * 5, -17);
  ctx.rotate((-tank.angle * Math.PI) / 180);
  const barrel = ctx.createLinearGradient(0, -4, 0, 4);
  barrel.addColorStop(0, "#e2e8f0");
  barrel.addColorStop(0.5, dark);
  barrel.addColorStop(1, "#1e293b");
  ctx.fillStyle = barrel;
  roundRect(ctx, 4, -4, 34, 8, 3);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(34, -5, 5, 10);
  ctx.restore();

  // tracks
  ctx.fillStyle = "#1f2937";
  roundRect(ctx, -27, -13, 54, 14, 7);
  ctx.fill();
  ctx.fillStyle = "#475569";
  for (let i = 0; i < 6; i++) {
    circle(ctx, -20 + i * 8, -6, 3.5);
    ctx.fill();
  }

  // hull
  const hull = ctx.createLinearGradient(0, -28, 0, -10);
  hull.addColorStop(0, tank.hitFlash > 0 ? "#ffffff" : color);
  hull.addColorStop(1, tank.hitFlash > 0 ? "#fecaca" : dark);
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(-24, -12);
  ctx.lineTo(-18, -25);
  ctx.lineTo(18, -25);
  ctx.lineTo(25, -12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // turret
  ctx.fillStyle = tank.hitFlash > 0 ? "#ffffff" : color;
  roundRect(ctx, -12, -34, 24, 13, 5);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(-8, -32, 12, 3);

  ctx.restore();

  // health bar, unmirrored
  const bw = 54;
  const by = tank.y - 54;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  roundRect(ctx, tank.x - bw / 2 - 2, by - 2, bw + 4, 10, 4);
  ctx.fill();
  const ratio = clamp(tank.health / MAX_HEALTH, 0, 1);
  ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
  roundRect(ctx, tank.x - bw / 2, by, Math.max(2, bw * ratio), 6, 3);
  ctx.fill();
  drawLabel(ctx, `${Math.ceil(tank.health)}`, tank.x, by - 10, 11, "#f8fafc");
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number; label: string },
  enabled: boolean,
  accent = false
) {
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  if (accent) {
    g.addColorStop(0, enabled ? "#fb923c" : "#7c2d12");
    g.addColorStop(1, enabled ? "#c2410c" : "#431407");
  } else {
    g.addColorStop(0, enabled ? "rgba(51, 65, 85, 0.95)" : "rgba(30, 41, 59, 0.7)");
    g.addColorStop(1, enabled ? "rgba(15, 23, 42, 0.95)" : "rgba(15, 23, 42, 0.7)");
  }
  ctx.fillStyle = g;
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.fill();
  ctx.strokeStyle = enabled ? (accent ? "#fed7aa" : "rgba(226, 232, 240, 0.45)") : "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawLabel(ctx, r.label, r.x + r.w / 2, r.y + r.h / 2, accent ? 18 : 14, enabled ? "#f8fafc" : "rgba(248,250,252,0.4)");
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 8);

  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1e3a8a"],
    [0.4, "#60a5fa"],
    [0.72, "#fcd9a5"],
    [1, "#f59e0b"],
  ]);
  ctx.fillRect(0, 0, W, H);

  const sun = ctx.createRadialGradient(760, 95, 5, 760, 95, 110);
  sun.addColorStop(0, "rgba(255, 251, 235, 1)");
  sun.addColorStop(0.3, "rgba(254, 240, 138, 0.85)");
  sun.addColorStop(1, "rgba(254, 240, 138, 0)");
  ctx.fillStyle = sun;
  ctx.fillRect(640, 0, 240, 220);

  for (const c of s.clouds) {
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);
    circle(ctx, 0, 0, 20);
    ctx.fill();
    circle(ctx, 24, -10, 26);
    ctx.fill();
    circle(ctx, 52, 0, 19);
    ctx.fill();
    ctx.fillRect(0, 0, 52, 20);
    ctx.restore();
  }

  // distant mountains
  ctx.fillStyle = "rgba(99, 102, 241, 0.35)";
  ctx.beginPath();
  ctx.moveTo(0, 400);
  for (let x = 0; x <= W; x += 40) {
    ctx.lineTo(x, 300 + Math.sin(x * 0.01 + 1) * 35 + Math.sin(x * 0.027) * 18);
  }
  ctx.lineTo(W, 460);
  ctx.lineTo(0, 460);
  ctx.fill();
  ctx.fillStyle = "rgba(67, 56, 120, 0.4)";
  ctx.beginPath();
  ctx.moveTo(0, 430);
  for (let x = 0; x <= W; x += 30) {
    ctx.lineTo(x, 350 + Math.sin(x * 0.014 + 3) * 28 + Math.cos(x * 0.04) * 10);
  }
  ctx.lineTo(W, 480);
  ctx.lineTo(0, 480);
  ctx.fill();

  // terrain
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 2) ctx.lineTo(x, s.terrain[x]);
  ctx.lineTo(W, H);
  ctx.closePath();
  const soil = ctx.createLinearGradient(0, 240, 0, H);
  soil.addColorStop(0, "#8b5e34");
  soil.addColorStop(0.25, "#6b4423");
  soil.addColorStop(1, "#2d1b10");
  ctx.fillStyle = soil;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  for (let i = 0; i < 70; i++) {
    const x = (i * 83) % W;
    const y = 330 + ((i * 47) % 220);
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + (i % 3), 2.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(253, 230, 138, 0.08)";
  ctx.lineWidth = 2;
  for (let y = 430; y < H; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, y + Math.sin(x * 0.03 + y) * 3);
    ctx.stroke();
  }
  ctx.restore();

  // grass cap
  ctx.strokeStyle = "#4d7c0f";
  ctx.lineWidth = 9;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) {
    if (x === 0) ctx.moveTo(x, s.terrain[x] + 3);
    else ctx.lineTo(x, s.terrain[x] + 3);
  }
  ctx.stroke();
  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) {
    if (x === 0) ctx.moveTo(x, s.terrain[x] + 1);
    else ctx.lineTo(x, s.terrain[x] + 1);
  }
  ctx.stroke();

  // scorch marks
  for (const c of s.craters) {
    ctx.fillStyle = `rgba(30, 20, 15, ${0.25 * clamp(c.life, 0, 1)})`;
    circle(ctx, c.x, c.y, c.r);
    ctx.fill();
  }

  drawTank(ctx, s.player, "#4ade80", "#15803d", s.t);
  drawTank(ctx, s.enemy, "#f87171", "#b91c1c", s.t);

  drawLabel(ctx, "YOU", s.player.x, s.player.y - 76, 11, "#bbf7d0");
  drawLabel(ctx, "RIVAL", s.enemy.x, s.enemy.y - 76, 11, "#fecaca");

  if (s.shell) {
    const shell = s.shell;
    for (let i = 1; i < shell.trail.length; i++) {
      const a = i / shell.trail.length;
      ctx.strokeStyle = `rgba(255, 255, 255, ${a * 0.45})`;
      ctx.lineWidth = 1 + a * 2;
      ctx.beginPath();
      ctx.moveTo(shell.trail[i - 1].x, shell.trail[i - 1].y);
      ctx.lineTo(shell.trail[i].x, shell.trail[i].y);
      ctx.stroke();
    }
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#1c1917";
    circle(ctx, shell.x, shell.y, 5);
    ctx.fill();
    ctx.fillStyle = "#fde68a";
    circle(ctx, shell.x - 1.5, shell.y - 1.5, 1.8);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  // wind indicator
  ctx.fillStyle = "rgba(15, 23, 42, 0.62)";
  roundRect(ctx, W / 2 - 130, 12, 260, 58, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  ctx.stroke();
  drawLabel(ctx, `Round ${s.round}  •  You ${s.playerRounds} – ${s.enemyRounds} Rival`, W / 2, 28, 13, "#e2e8f0");
  const windDir = s.wind >= 0 ? 1 : -1;
  const windLen = Math.min(70, Math.abs(s.wind) * 1.3);
  const ax = W / 2;
  const ay = 52;
  ctx.strokeStyle = "#bae6fd";
  ctx.fillStyle = "#bae6fd";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ax - (windDir * windLen) / 2, ay);
  ctx.lineTo(ax + (windDir * windLen) / 2, ay);
  ctx.stroke();
  if (Math.abs(s.wind) > 1) {
    const tip = ax + (windDir * windLen) / 2;
    ctx.beginPath();
    ctx.moveTo(tip + windDir * 7, ay);
    ctx.lineTo(tip - windDir * 3, ay - 6);
    ctx.lineTo(tip - windDir * 3, ay + 6);
    ctx.fill();
  }
  drawLabel(ctx, `Wind ${Math.abs(Math.round(s.wind))} ${s.wind >= 0 ? "→" : "←"}`, W / 2 - 88, ay, 12, "#e0f2fe");

  // aiming readout
  const canAct = s.status === "playing" && s.turn === "player";
  ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
  roundRect(ctx, 12, 12, 210, 76, 12);
  ctx.fill();
  drawLabel(ctx, canAct ? "Your turn" : s.turn === "enemy" ? "Rival is aiming" : s.message, 26, 30, 14, canAct ? "#bbf7d0" : "#fde68a", "left");
  drawLabel(ctx, `Angle ${Math.round(s.player.angle)}°`, 26, 52, 14, "#f8fafc", "left");
  drawLabel(ctx, `Power ${Math.round(s.player.power)}`, 126, 52, 14, "#f8fafc", "left");
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  roundRect(ctx, 26, 66, 180, 8, 4);
  ctx.fill();
  ctx.fillStyle = "#fb923c";
  roundRect(ctx, 26, 66, 180 * (s.player.power / 100), 8, 4);
  ctx.fill();

  ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
  roundRect(ctx, W - 202, 12, 190, 54, 12);
  ctx.fill();
  drawLabel(ctx, `Rival angle ${Math.round(s.enemy.angle)}°`, W - 188, 30, 13, "#fecaca", "left");
  drawLabel(ctx, `Rival power ${Math.round(s.enemy.power)}`, W - 188, 50, 13, "#fecaca", "left");

  // control bar
  ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
  ctx.fillRect(0, H - 74, W, 74);
  drawButton(ctx, BUTTONS.angleDown, canAct);
  drawButton(ctx, BUTTONS.angleUp, canAct);
  drawButton(ctx, BUTTONS.powerDown, canAct);
  drawButton(ctx, BUTTONS.powerUp, canAct);
  drawButton(ctx, BUTTONS.fire, canAct, true);
  drawLabel(ctx, "← → angle   ↑ ↓ power   Space fires", 560, H - 37, 14, "rgba(241,245,249,0.85)");

  if (s.bannerTimer > 0 && s.banner) {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.5);
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    roundRect(ctx, W / 2 - 170, 150, 340, 60, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(251, 146, 60, 0.6)";
    ctx.lineWidth = 2;
    ctx.stroke();
    drawLabel(ctx, s.banner, W / 2, 180, 28, "#fff7ed");
    ctx.globalAlpha = 1;
  }
}

export const artilleryDuel: VideoDefinition<State> = {
  slug: "artillery-duel",
  width: W,
  height: H,
  hint: "Adjust your angle with ← → and power with ↑ ↓, watch the wind, then press Space or FIRE. Explosions reshape the hills. Win two rounds by destroying the rival tank.",
  startLabel: "Click or press Space to begin the duel",
  touchButtons: [
    { label: "Angle +", key: "left", hold: true },
    { label: "Angle −", key: "right", hold: true },
    { label: "Power +", key: "up", hold: true },
    { label: "Power −", key: "down", hold: true },
    { label: "Fire", key: "space" },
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
      title: s.status === "over" ? "Your tank was destroyed" : s.status === "won" ? "Duel won" : "Artillery Duel",
      stats: [
        { label: "Rounds", value: `${s.playerRounds}–${s.enemyRounds}` },
        { label: "Health", value: String(Math.ceil(s.player.health)) },
        { label: "Wind", value: `${s.wind >= 0 ? "→" : "←"} ${Math.abs(Math.round(s.wind))}` },
      ],
      message: `Round ${s.round} • ${s.shots} shots • ${s.damageDealt} damage dealt`,
      summary: `Artillery Duel • ${s.status === "won" ? "victory" : "defeat"} ${s.playerRounds}–${s.enemyRounds} • ${s.score.toLocaleString()} pts`,
    };
  },
};
