import {
  burst,
  circle,
  clamp,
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

const W = 1000;
const H = 620;
const CELL = 50;
const COLS = 15;
const ROWS = 12;
const PANEL_X = COLS * CELL; // 750
const TOTAL_WAVES = 15;

type TowerKind = "archer" | "cannon" | "frost" | "tesla" | "sniper";
type EnemyKind = "sprout" | "runner" | "beetle" | "brute" | "wisp" | "boss";

interface TowerDef {
  kind: TowerKind;
  name: string;
  cost: number;
  range: number;
  damage: number;
  cooldown: number;
  color: string;
  description: string;
  splash?: number;
  slow?: number;
  chain?: number;
}

const TOWERS: TowerDef[] = [
  { kind: "archer", name: "Archer", cost: 70, range: 145, damage: 12, cooldown: 0.55, color: "#22c55e", description: "Quick arrows" },
  { kind: "cannon", name: "Cannon", cost: 120, range: 125, damage: 26, cooldown: 1.35, color: "#f97316", description: "Splash damage", splash: 58 },
  { kind: "frost", name: "Frost", cost: 90, range: 120, damage: 5, cooldown: 0.8, color: "#38bdf8", description: "Slows enemies", slow: 0.5 },
  { kind: "tesla", name: "Tesla", cost: 150, range: 115, damage: 16, cooldown: 1.05, color: "#a855f7", description: "Chains to 3", chain: 3 },
  { kind: "sniper", name: "Sniper", cost: 160, range: 290, damage: 70, cooldown: 2.1, color: "#eab308", description: "Long range" },
];

interface EnemyDef {
  hp: number;
  speed: number;
  reward: number;
  armor: number;
  color: string;
  radius: number;
}

const ENEMIES: Record<EnemyKind, EnemyDef> = {
  sprout: { hp: 34, speed: 48, reward: 6, armor: 0, color: "#84cc16", radius: 12 },
  runner: { hp: 24, speed: 88, reward: 7, armor: 0, color: "#facc15", radius: 10 },
  beetle: { hp: 70, speed: 42, reward: 10, armor: 4, color: "#7c3aed", radius: 14 },
  brute: { hp: 150, speed: 32, reward: 16, armor: 6, color: "#b45309", radius: 18 },
  wisp: { hp: 48, speed: 66, reward: 9, armor: 0, color: "#67e8f9", radius: 11 },
  boss: { hp: 1400, speed: 24, reward: 150, armor: 8, color: "#dc2626", radius: 28 },
};

const PATH: [number, number][] = [
  [-1, 2],
  [3, 2],
  [3, 8],
  [7, 8],
  [7, 3],
  [11, 3],
  [11, 9],
  [15, 9],
];

function cellCenter(c: number, r: number) {
  return { x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 };
}

const WAYPOINTS = PATH.map(([c, r]) => cellCenter(c, r));

function pathCells(): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < PATH.length - 1; i++) {
    const [c1, r1] = PATH[i];
    const [c2, r2] = PATH[i + 1];
    const steps = Math.max(Math.abs(c2 - c1), Math.abs(r2 - r1));
    for (let s = 0; s <= steps; s++) {
      const c = Math.round(c1 + ((c2 - c1) * s) / steps);
      const r = Math.round(r1 + ((r2 - r1) * s) / steps);
      set.add(`${c},${r}`);
    }
  }
  return set;
}

const PATH_CELLS = pathCells();

interface Tower {
  id: number;
  kind: TowerKind;
  col: number;
  row: number;
  x: number;
  y: number;
  level: number;
  cooldown: number;
  angle: number;
  recoil: number;
  invested: number;
  kills: number;
}

interface Enemy {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  waypoint: number;
  progress: number;
  slowTimer: number;
  slowFactor: number;
  alive: boolean;
  hitFlash: number;
  wobble: number;
}

interface Projectile {
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: number;
  speed: number;
  damage: number;
  kind: TowerKind;
  splash: number;
  slow: number;
  chain: number;
  life: number;
}

interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  color: string;
}

interface SpawnOrder {
  kind: EnemyKind;
  delay: number;
}

interface State {
  status: VideoStatus;
  towers: Tower[];
  enemies: Enemy[];
  projectiles: Projectile[];
  beams: Beam[];
  gold: number;
  lives: number;
  wave: number;
  waveActive: boolean;
  queue: SpawnOrder[];
  spawnTimer: number;
  intermission: number;
  selectedKind: TowerKind | null;
  selectedTower: number | null;
  hoverCol: number;
  hoverRow: number;
  score: number;
  kills: number;
  nextId: number;
  particles: Particle[];
  popups: Popup[];
  t: number;
  speedMode: number;
  decorations: { x: number; y: number; kind: number; size: number }[];
  message: string;
  messageTimer: number;
  shake: number;
}

function createDecorations() {
  const list: State["decorations"] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 90; i++) {
    const col = Math.floor(rnd() * COLS);
    const row = Math.floor(rnd() * ROWS);
    if (PATH_CELLS.has(`${col},${row}`)) continue;
    list.push({
      x: col * CELL + rnd() * CELL,
      y: row * CELL + rnd() * CELL,
      kind: Math.floor(rnd() * 4),
      size: 0.7 + rnd() * 0.6,
    });
  }
  return list;
}

function create(): State {
  return {
    status: "ready",
    towers: [],
    enemies: [],
    projectiles: [],
    beams: [],
    gold: 260,
    lives: 20,
    wave: 0,
    waveActive: false,
    queue: [],
    spawnTimer: 0,
    intermission: 8,
    selectedKind: "archer",
    selectedTower: null,
    hoverCol: -1,
    hoverRow: -1,
    score: 0,
    kills: 0,
    nextId: 1,
    particles: [],
    popups: [],
    t: 0,
    speedMode: 1,
    decorations: createDecorations(),
    message: "",
    messageTimer: 0,
    shake: 0,
  };
}

function buildWave(wave: number): SpawnOrder[] {
  const queue: SpawnOrder[] = [];
  const add = (kind: EnemyKind, count: number, gap: number) => {
    for (let i = 0; i < count; i++) queue.push({ kind, delay: gap });
  };
  add("sprout", 6 + wave * 2, 0.75);
  if (wave >= 2) add("runner", 3 + wave, 0.5);
  if (wave >= 4) add("beetle", 2 + Math.floor(wave * 0.8), 0.9);
  if (wave >= 6) add("wisp", 3 + wave, 0.55);
  if (wave >= 7) add("brute", 1 + Math.floor(wave / 3), 1.4);
  if (wave % 5 === 0) add("boss", wave >= 15 ? 2 : 1, 2.5);
  return queue;
}

function hpScale(wave: number) {
  return 1 + (wave - 1) * 0.22 + Math.max(0, wave - 8) * 0.12;
}

function towerStats(t: Tower) {
  const def = TOWERS.find((d) => d.kind === t.kind)!;
  const mult = 1 + (t.level - 1) * 0.55;
  return {
    def,
    range: def.range * (1 + (t.level - 1) * 0.1),
    damage: def.damage * mult,
    cooldown: def.cooldown * (1 - (t.level - 1) * 0.1),
  };
}

function upgradeCost(t: Tower) {
  const def = TOWERS.find((d) => d.kind === t.kind)!;
  return Math.round(def.cost * (0.75 + t.level * 0.45));
}

function notify(s: State, text: string) {
  s.message = text;
  s.messageTimer = 1.8;
}

function canBuild(s: State, col: number, row: number) {
  if (col < 0 || row < 0 || col >= COLS || row >= ROWS) return false;
  if (PATH_CELLS.has(`${col},${row}`)) return false;
  const c = cellCenter(col, row);
  const pondDx = (c.x - 650) / 78;
  const pondDy = (c.y - 118) / 54;
  if (pondDx * pondDx + pondDy * pondDy < 1) return false;
  return !s.towers.some((t) => t.col === col && t.row === row);
}

function startWave(s: State) {
  if (s.waveActive || s.wave >= TOTAL_WAVES) return;
  s.wave += 1;
  s.queue = buildWave(s.wave);
  s.waveActive = true;
  s.spawnTimer = 0.3;
  notify(s, s.wave % 5 === 0 ? `Wave ${s.wave}: boss incoming!` : `Wave ${s.wave}`);
}

const PANEL_BUTTONS = TOWERS.map((t, i) => ({
  kind: t.kind,
  x: PANEL_X + 16 + (i % 2) * 112,
  y: 92 + Math.floor(i / 2) * 78,
  w: 104,
  h: 68,
}));

const START_BUTTON = { x: PANEL_X + 16, y: H - 70, w: 218, h: 50 };
const SPEED_BUTTON = { x: PANEL_X + 16, y: H - 122, w: 104, h: 40 };
const UPGRADE_BUTTON = { x: PANEL_X + 16, y: 420, w: 104, h: 42 };
const SELL_BUTTON = { x: PANEL_X + 130, y: 420, w: 104, h: 42 };

function inside(px: number, py: number, r: { x: number; y: number; w: number; h: number }) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function handleClick(s: State, x: number, y: number) {
  if (x >= PANEL_X) {
    for (const b of PANEL_BUTTONS) {
      if (inside(x, y, b)) {
        s.selectedKind = b.kind;
        s.selectedTower = null;
        return;
      }
    }
    if (inside(x, y, START_BUTTON)) {
      startWave(s);
      return;
    }
    if (inside(x, y, SPEED_BUTTON)) {
      s.speedMode = s.speedMode === 1 ? 2 : 1;
      return;
    }
    const tower = s.towers.find((t) => t.id === s.selectedTower);
    if (tower && inside(x, y, UPGRADE_BUTTON)) {
      if (tower.level >= 3) {
        notify(s, "Tower is fully upgraded");
        return;
      }
      const cost = upgradeCost(tower);
      if (s.gold < cost) {
        notify(s, "Not enough gold");
        return;
      }
      s.gold -= cost;
      tower.invested += cost;
      tower.level += 1;
      burst(s.particles, tower.x, tower.y, "#fde047", 16, 120);
      return;
    }
    if (tower && inside(x, y, SELL_BUTTON)) {
      const refund = Math.round(tower.invested * 0.7);
      s.gold += refund;
      s.towers = s.towers.filter((t) => t.id !== tower.id);
      s.selectedTower = null;
      s.popups.push({ x: tower.x, y: tower.y - 20, text: `+${refund}`, color: "#fde047", life: 0.8, maxLife: 0.8 });
      return;
    }
    return;
  }

  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  const existing = s.towers.find((t) => t.col === col && t.row === row);
  if (existing) {
    s.selectedTower = existing.id;
    s.selectedKind = null;
    return;
  }
  if (!s.selectedKind) {
    s.selectedTower = null;
    return;
  }
  if (!canBuild(s, col, row)) {
    notify(s, PATH_CELLS.has(`${col},${row}`) ? "Can't build on the path" : "Can't build on the pond");
    return;
  }
  const def = TOWERS.find((d) => d.kind === s.selectedKind)!;
  if (s.gold < def.cost) {
    notify(s, "Not enough gold");
    return;
  }
  s.gold -= def.cost;
  const c = cellCenter(col, row);
  s.towers.push({
    id: s.nextId++,
    kind: def.kind,
    col,
    row,
    x: c.x,
    y: c.y,
    level: 1,
    cooldown: 0,
    angle: -Math.PI / 2,
    recoil: 0,
    invested: def.cost,
    kills: 0,
  });
  burst(s.particles, c.x, c.y, def.color, 10, 90);
}

function damageEnemy(s: State, e: Enemy, amount: number, tower: Tower | undefined) {
  const def = ENEMIES[e.kind];
  const dealt = Math.max(1, amount - def.armor);
  e.hp -= dealt;
  e.hitFlash = 0.08;
  if (e.hp <= 0 && e.alive) {
    e.alive = false;
    s.gold += def.reward;
    s.kills += 1;
    s.score += def.reward * 10;
    if (tower) tower.kills += 1;
    burst(s.particles, e.x, e.y, def.color, e.kind === "boss" ? 40 : 12, e.kind === "boss" ? 260 : 140);
    s.popups.push({ x: e.x, y: e.y - 16, text: `+${def.reward}`, color: "#fde68a", life: 0.7, maxLife: 0.7 });
    if (e.kind === "boss") s.shake = 0.4;
  }
}

function findTarget(s: State, t: Tower, range: number): Enemy | null {
  let best: Enemy | null = null;
  let bestProgress = -1;
  for (const e of s.enemies) {
    if (!e.alive) continue;
    if (Math.hypot(e.x - t.x, e.y - t.y) > range + ENEMIES[e.kind].radius) continue;
    if (e.progress > bestProgress) {
      best = e;
      bestProgress = e.progress;
    }
  }
  return best;
}

function step(s: State, dt: number) {
  s.t += dt;
  s.messageTimer = Math.max(0, s.messageTimer - dt);
  s.shake = Math.max(0, s.shake - dt);

  if (!s.waveActive && s.wave < TOTAL_WAVES) {
    s.intermission -= dt;
    if (s.intermission <= 0) startWave(s);
  }

  if (s.waveActive) {
    s.spawnTimer -= dt;
    if (s.queue.length && s.spawnTimer <= 0) {
      const order = s.queue.shift()!;
      const def = ENEMIES[order.kind];
      const hp = Math.round(def.hp * hpScale(s.wave) * (order.kind === "boss" ? 1 + s.wave * 0.08 : 1));
      const start = WAYPOINTS[0];
      s.enemies.push({
        id: s.nextId++,
        kind: order.kind,
        hp,
        maxHp: hp,
        x: start.x,
        y: start.y,
        waypoint: 1,
        progress: 0,
        slowTimer: 0,
        slowFactor: 1,
        alive: true,
        hitFlash: 0,
        wobble: Math.random() * 6,
      });
      s.spawnTimer = order.delay;
    }
  }

  for (const e of s.enemies) {
    if (!e.alive) continue;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.slowTimer <= 0) e.slowFactor = 1;
    const def = ENEMIES[e.kind];
    let remaining = def.speed * e.slowFactor * dt * (1 + s.wave * 0.012);
    while (remaining > 0 && e.alive) {
      const target = WAYPOINTS[e.waypoint];
      if (!target) {
        e.alive = false;
        s.lives -= e.kind === "boss" ? 5 : e.kind === "brute" ? 2 : 1;
        s.shake = 0.25;
        burst(s.particles, e.x, e.y, "#f87171", 10, 100);
        if (s.lives <= 0) {
          s.lives = 0;
          s.status = "over";
        }
        break;
      }
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= remaining) {
        e.x = target.x;
        e.y = target.y;
        e.waypoint += 1;
        remaining -= d;
        e.progress += d;
      } else {
        e.x += (dx / d) * remaining;
        e.y += (dy / d) * remaining;
        e.progress += remaining;
        remaining = 0;
      }
    }
  }

  for (const t of s.towers) {
    t.cooldown -= dt;
    t.recoil = Math.max(0, t.recoil - dt * 5);
    const stats = towerStats(t);
    const target = findTarget(s, t, stats.range);
    if (target) {
      const desired = Math.atan2(target.y - t.y, target.x - t.x);
      let diff = desired - t.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      t.angle += diff * Math.min(1, dt * 12);

      if (t.cooldown <= 0) {
        t.cooldown = stats.cooldown;
        t.recoil = 1;
        if (t.kind === "tesla") {
          const hits: Enemy[] = [target];
          let current = target;
          for (let i = 1; i < (stats.def.chain ?? 1); i++) {
            const next = s.enemies
              .filter((e) => e.alive && !hits.includes(e) && Math.hypot(e.x - current.x, e.y - current.y) < 90)
              .sort(
                (a, b) =>
                  Math.hypot(a.x - current.x, a.y - current.y) - Math.hypot(b.x - current.x, b.y - current.y)
              )[0];
            if (!next) break;
            hits.push(next);
            current = next;
          }
          let px = t.x;
          let py = t.y - 12;
          hits.forEach((e, i) => {
            s.beams.push({ x1: px, y1: py, x2: e.x, y2: e.y, life: 0.16, color: "#d8b4fe" });
            px = e.x;
            py = e.y;
            damageEnemy(s, e, stats.damage * (1 - i * 0.2), t);
          });
        } else if (t.kind === "sniper") {
          s.beams.push({ x1: t.x, y1: t.y, x2: target.x, y2: target.y, life: 0.1, color: "#fef08a" });
          damageEnemy(s, target, stats.damage, t);
          burst(s.particles, target.x, target.y, "#fde047", 5, 80);
        } else {
          s.projectiles.push({
            x: t.x + Math.cos(t.angle) * 14,
            y: t.y + Math.sin(t.angle) * 14,
            tx: target.x,
            ty: target.y,
            targetId: target.id,
            speed: t.kind === "cannon" ? 330 : 520,
            damage: stats.damage,
            kind: t.kind,
            splash: stats.def.splash ?? 0,
            slow: stats.def.slow ?? 0,
            chain: 0,
            life: 2,
          });
          (s.projectiles[s.projectiles.length - 1] as Projectile & { towerId?: number }).towerId = t.id;
        }
      }
    }
  }

  for (const p of s.projectiles) {
    p.life -= dt;
    const target = s.enemies.find((e) => e.id === p.targetId && e.alive);
    if (target) {
      p.tx = target.x;
      p.ty = target.y;
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    const travel = p.speed * dt;
    const tower = s.towers.find((t) => t.id === (p as Projectile & { towerId?: number }).towerId);
    if (d <= travel || p.life <= 0) {
      p.life = 0;
      if (p.splash > 0) {
        burst(s.particles, p.tx, p.ty, "#fb923c", 16, 170);
        s.beams.push({ x1: p.tx, y1: p.ty, x2: p.tx, y2: p.ty, life: 0.25, color: "splash" });
        for (const e of s.enemies) {
          if (e.alive && Math.hypot(e.x - p.tx, e.y - p.ty) <= p.splash + ENEMIES[e.kind].radius) {
            damageEnemy(s, e, p.damage, tower);
          }
        }
      } else if (target) {
        damageEnemy(s, target, p.damage, tower);
        if (p.slow > 0) {
          target.slowFactor = p.slow;
          target.slowTimer = 1.6;
          burst(s.particles, target.x, target.y, "#bae6fd", 5, 60);
        } else {
          burst(s.particles, p.tx, p.ty, "#bbf7d0", 3, 60);
        }
      }
    } else {
      p.x += (dx / d) * travel;
      p.y += (dy / d) * travel;
    }
  }
  s.projectiles = s.projectiles.filter((p) => p.life > 0);
  s.enemies = s.enemies.filter((e) => e.alive);

  for (const b of s.beams) b.life -= dt;
  s.beams = s.beams.filter((b) => b.life > 0);

  if (s.waveActive && s.queue.length === 0 && s.enemies.length === 0) {
    s.waveActive = false;
    const bonus = 40 + s.wave * 8;
    s.gold += bonus;
    s.score += s.wave * 100;
    s.intermission = 12;
    notify(s, `Wave ${s.wave} cleared! +${bonus} gold`);
    if (s.wave >= TOTAL_WAVES && s.status === "playing") {
      s.status = "won";
      s.score += s.lives * 100;
    }
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  const px = input.pointer.x;
  const py = input.pointer.y;
  if (px < PANEL_X) {
    s.hoverCol = Math.floor(px / CELL);
    s.hoverRow = Math.floor(py / CELL);
  } else {
    s.hoverCol = -1;
    s.hoverRow = -1;
  }

  if (input.pointer.pressed && s.status === "playing") handleClick(s, px, py);

  if (s.status === "playing") {
    if (input.pressed("space") || input.pressed("enter")) startWave(s);
    const keys: [string, TowerKind][] = [
      ["1", "archer"],
      ["2", "cannon"],
      ["3", "frost"],
      ["4", "tesla"],
      ["5", "sniper"],
    ];
    for (const [key, kind] of keys) {
      if (input.pressed(key)) {
        s.selectedKind = kind;
        s.selectedTower = null;
      }
    }
    if (input.pressed("u") && s.selectedTower !== null) {
      const tower = s.towers.find((t) => t.id === s.selectedTower);
      if (tower) handleClick(s, UPGRADE_BUTTON.x + 2, UPGRADE_BUTTON.y + 2);
    }
    if (input.pressed("x") && s.selectedTower !== null) {
      const tower = s.towers.find((t) => t.id === s.selectedTower);
      if (tower) handleClick(s, SELL_BUTTON.x + 2, SELL_BUTTON.y + 2);
    }
    if (input.pressed("f")) {
      s.speedMode = s.speedMode === 1 ? 2 : 1;
    }
  }

  if (s.status !== "playing") {
    s.t += dt;
    return;
  }

  const loops = s.speedMode;
  for (let i = 0; i < loops; i++) {
    if (s.status === "playing") step(s, dt);
  }
}

function drawTowerIcon(ctx: CanvasRenderingContext2D, kind: TowerKind, x: number, y: number, level: number, angle: number, recoil: number, t: number, scale = 1) {
  const def = TOWERS.find((d) => d.kind === kind)!;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(3, 8, 21, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // stone base
  const base = ctx.createRadialGradient(-5, -6, 2, 0, 0, 22);
  base.addColorStop(0, "#e7e5e4");
  base.addColorStop(0.6, "#a8a29e");
  base.addColorStop(1, "#57534e");
  ctx.fillStyle = base;
  circle(ctx, 0, 2, 20);
  ctx.fill();
  ctx.strokeStyle = "#44403c";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  for (let i = 0; i < level; i++) {
    const a = -Math.PI / 2 + (i - (level - 1) / 2) * 0.45;
    ctx.fillStyle = "#facc15";
    circle(ctx, Math.cos(a) * 15, 2 + Math.sin(a) * 15, 2.6);
    ctx.fill();
  }

  if (kind === "archer") {
    ctx.fillStyle = "#166534";
    circle(ctx, 0, 0, 12);
    ctx.fill();
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(-recoil * 3, 0);
    ctx.fillStyle = "#92400e";
    ctx.fillRect(-4, -3, 20, 6);
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8, 0, 10, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, -10);
    ctx.lineTo(3 + recoil * 3, 0);
    ctx.lineTo(8, 10);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = def.color;
    circle(ctx, 0, -2, 5);
    ctx.fill();
  } else if (kind === "cannon") {
    ctx.fillStyle = "#7c2d12";
    circle(ctx, 0, 0, 13);
    ctx.fill();
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(-recoil * 5, 0);
    const barrel = ctx.createLinearGradient(0, -6, 0, 6);
    barrel.addColorStop(0, "#475569");
    barrel.addColorStop(0.5, "#cbd5e1");
    barrel.addColorStop(1, "#1e293b");
    ctx.fillStyle = barrel;
    roundRect(ctx, -2, -6, 25, 12, 3);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(19, -5, 4, 10);
    ctx.restore();
    ctx.fillStyle = def.color;
    circle(ctx, 0, 0, 7);
    ctx.fill();
  } else if (kind === "frost") {
    ctx.fillStyle = "#0c4a6e";
    circle(ctx, 0, 0, 12);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -6 - Math.sin(t * 3) * 2);
    ctx.rotate(t * 1.5);
    ctx.shadowColor = "#7dd3fc";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 13);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(3, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-3, 0);
    ctx.fill();
    ctx.restore();
  } else if (kind === "tesla") {
    ctx.fillStyle = "#4c1d95";
    roundRect(ctx, -8, -12, 16, 22, 4);
    ctx.fill();
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, -6 + i * 5, 10, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowColor = "#e9d5ff";
    ctx.shadowBlur = 14 + Math.sin(t * 10) * 4;
    const orb = ctx.createRadialGradient(-2, -18, 1, 0, -16, 8);
    orb.addColorStop(0, "#ffffff");
    orb.addColorStop(1, "#a855f7");
    ctx.fillStyle = orb;
    circle(ctx, 0, -16, 7 + level);
    ctx.fill();
  } else {
    ctx.fillStyle = "#713f12";
    circle(ctx, 0, 0, 12);
    ctx.fill();
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(-recoil * 6, 0);
    ctx.fillStyle = "#292524";
    roundRect(ctx, -8, -3, 34, 6, 2);
    ctx.fill();
    ctx.fillStyle = def.color;
    ctx.fillRect(2, -7, 9, 4);
    ctx.restore();
    ctx.fillStyle = "#fef08a";
    circle(ctx, 0, 0, 5);
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, t: number) {
  const def = ENEMIES[e.kind];
  const bob = Math.sin(t * 10 + e.wobble) * 1.8;
  ctx.save();
  ctx.translate(e.x, e.y + bob);

  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(2, def.radius * 0.75 - bob, def.radius, def.radius * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (e.slowTimer > 0) {
    ctx.strokeStyle = "rgba(125, 211, 252, 0.8)";
    ctx.lineWidth = 2;
    circle(ctx, 0, 0, def.radius + 4);
    ctx.stroke();
  }

  const flash = e.hitFlash > 0;
  if (e.kind === "sprout") {
    const g = ctx.createRadialGradient(-4, -5, 1, 0, 0, def.radius);
    g.addColorStop(0, flash ? "#fff" : "#bef264");
    g.addColorStop(1, flash ? "#fff" : "#4d7c0f");
    ctx.fillStyle = g;
    circle(ctx, 0, 2, def.radius);
    ctx.fill();
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.ellipse(-5, -def.radius, 6, 3, -0.6, 0, Math.PI * 2);
    ctx.ellipse(5, -def.radius, 6, 3, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a2e05";
    circle(ctx, -4, 1, 2);
    ctx.fill();
    circle(ctx, 4, 1, 2);
    ctx.fill();
  } else if (e.kind === "runner") {
    ctx.fillStyle = flash ? "#fff" : def.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, def.radius * 1.2, def.radius * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#a16207";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(-10, 12 + bob);
    ctx.moveTo(6, 6);
    ctx.lineTo(10, 12 - bob);
    ctx.stroke();
    ctx.fillStyle = "#422006";
    circle(ctx, 5, -2, 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.moveTo(-def.radius - 4, -6);
    ctx.lineTo(-def.radius - 14, -6);
    ctx.moveTo(-def.radius - 2, 0);
    ctx.lineTo(-def.radius - 12, 0);
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.stroke();
  } else if (e.kind === "beetle") {
    const g = ctx.createRadialGradient(-4, -5, 1, 0, 0, def.radius);
    g.addColorStop(0, flash ? "#fff" : "#c4b5fd");
    g.addColorStop(1, flash ? "#fff" : "#4c1d95");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, def.radius * 1.15, def.radius, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2e1065";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -def.radius);
    ctx.lineTo(0, def.radius);
    ctx.stroke();
    ctx.fillStyle = "#1e1b4b";
    circle(ctx, def.radius * 0.9, 0, 5);
    ctx.fill();
    ctx.strokeStyle = "#1e1b4b";
    ctx.beginPath();
    ctx.moveTo(def.radius, -3);
    ctx.lineTo(def.radius + 7, -8);
    ctx.moveTo(def.radius, 3);
    ctx.lineTo(def.radius + 7, 8);
    ctx.stroke();
  } else if (e.kind === "brute") {
    ctx.fillStyle = flash ? "#fff" : "#78350f";
    roundRect(ctx, -def.radius, -def.radius, def.radius * 2, def.radius * 2, 7);
    ctx.fill();
    ctx.fillStyle = flash ? "#fff" : "#a16207";
    roundRect(ctx, -def.radius + 3, -def.radius + 3, def.radius * 2 - 6, def.radius - 2, 5);
    ctx.fill();
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.moveTo(-def.radius, -def.radius + 4);
    ctx.lineTo(-def.radius - 8, -def.radius - 6);
    ctx.lineTo(-def.radius + 3, -def.radius);
    ctx.moveTo(def.radius, -def.radius + 4);
    ctx.lineTo(def.radius + 8, -def.radius - 6);
    ctx.lineTo(def.radius - 3, -def.radius);
    ctx.fill();
    ctx.fillStyle = "#fbbf24";
    circle(ctx, -6, 2, 3);
    ctx.fill();
    circle(ctx, 6, 2, 3);
    ctx.fill();
  } else if (e.kind === "wisp") {
    ctx.shadowColor = "#67e8f9";
    ctx.shadowBlur = 14;
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, def.radius + 3);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, flash ? "#ffffff" : "#a5f3fc");
    g.addColorStop(1, "rgba(34, 211, 238, 0)");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, def.radius + 4);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#155e75";
    circle(ctx, -3, -1, 1.8);
    ctx.fill();
    circle(ctx, 3, -1, 1.8);
    ctx.fill();
  } else {
    ctx.shadowColor = "#ef4444";
    ctx.shadowBlur = 16;
    const g = ctx.createRadialGradient(-8, -10, 2, 0, 0, def.radius);
    g.addColorStop(0, flash ? "#fff" : "#fca5a5");
    g.addColorStop(0.6, flash ? "#fff" : "#b91c1c");
    g.addColorStop(1, "#450a0a");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, def.radius);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fef3c7";
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.15) * def.radius, Math.sin(a - 0.15) * def.radius);
      ctx.lineTo(Math.cos(a) * (def.radius + 10), Math.sin(a) * (def.radius + 10));
      ctx.lineTo(Math.cos(a + 0.15) * def.radius, Math.sin(a + 0.15) * def.radius);
      ctx.fill();
    }
    ctx.fillStyle = "#fde047";
    circle(ctx, -9, -4, 4.5);
    ctx.fill();
    circle(ctx, 9, -4, 4.5);
    ctx.fill();
    ctx.fillStyle = "#111";
    circle(ctx, -9, -4, 2);
    ctx.fill();
    circle(ctx, 9, -4, 2);
    ctx.fill();
    ctx.strokeStyle = "#450a0a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 8, 9, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }
  ctx.restore();

  if (e.hp < e.maxHp) {
    const w = def.radius * 2.2;
    const y = e.y - def.radius - 10;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 6);
    const ratio = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
    ctx.fillRect(e.x - w / 2, y, w * ratio, 4);
  }
}

function drawPath(ctx: CanvasRenderingContext2D) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const trace = () => {
    ctx.beginPath();
    WAYPOINTS.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  };
  trace();
  ctx.strokeStyle = "#6b4f2a";
  ctx.lineWidth = CELL * 0.92;
  ctx.stroke();
  trace();
  ctx.strokeStyle = "#a67c45";
  ctx.lineWidth = CELL * 0.78;
  ctx.stroke();
  trace();
  ctx.strokeStyle = "#c49a62";
  ctx.lineWidth = CELL * 0.5;
  ctx.stroke();

  // pebbles
  ctx.fillStyle = "rgba(92, 64, 32, 0.35)";
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = WAYPOINTS[i];
    const b = WAYPOINTS[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (let d = 10; d < len; d += 23) {
      const t = d / len;
      const x = a.x + (b.x - a.x) * t + Math.sin(d * 1.7 + i) * 12;
      const y = a.y + (b.y - a.y) * t + Math.cos(d * 1.3 + i) * 12;
      if (x < 0 || x > PANEL_X) continue;
      circle(ctx, x, y, 2.2);
      ctx.fill();
    }
  }

  // path edge stones
  trace();
  ctx.setLineDash([3, 16]);
  ctx.strokeStyle = "rgba(255, 236, 200, 0.35)";
  ctx.lineWidth = CELL * 0.84;
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawCastle(ctx: CanvasRenderingContext2D, t: number) {
  const end = WAYPOINTS[WAYPOINTS.length - 1];
  const x = PANEL_X - 34;
  const y = end.y;
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(x, y + 34, 38, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(x - 30, y - 28, 60, 60);
  ctx.fillStyle = "#94a3b8";
  ctx.fillRect(x - 38, y - 42, 20, 74);
  ctx.fillRect(x + 18, y - 42, 20, 74);
  ctx.fillStyle = "#64748b";
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(x - 38 + i * 8, y - 48, 5, 7);
    ctx.fillRect(x + 18 + i * 8, y - 48, 5, 7);
  }
  ctx.fillStyle = "#475569";
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 32);
  ctx.lineTo(x - 12, y + 8);
  ctx.arc(x, y + 8, 12, Math.PI, 0);
  ctx.lineTo(x + 12, y + 32);
  ctx.fill();
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 28, y - 48);
  ctx.lineTo(x + 28, y - 72);
  ctx.stroke();
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.moveTo(x + 28, y - 72);
  ctx.lineTo(x + 48 + Math.sin(t * 5) * 3, y - 66);
  ctx.lineTo(x + 28, y - 59);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillRect(x - 27 + col * 14 + (row % 2) * 6, y - 24 + row * 13, 8, 2);
    }
  }
}

function drawPanelButton(
  ctx: CanvasRenderingContext2D,
  r: { x: number; y: number; w: number; h: number },
  label: string,
  active: boolean,
  enabled = true,
  sub?: string
) {
  ctx.fillStyle = !enabled ? "rgba(255,255,255,0.04)" : active ? "rgba(217, 171, 78, 0.28)" : "rgba(255,255,255,0.08)";
  roundRect(ctx, r.x, r.y, r.w, r.h, 10);
  ctx.fill();
  ctx.strokeStyle = active ? "#f0c975" : "rgba(255,255,255,0.16)";
  ctx.lineWidth = active ? 2 : 1;
  ctx.stroke();
  ctx.fillStyle = enabled ? "#f5f0e6" : "rgba(255,255,255,0.35)";
  ctx.font = "800 14px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 - (sub ? 8 : 0));
  if (sub) {
    ctx.font = "600 11px ui-sans-serif, system-ui";
    ctx.fillStyle = enabled ? "#d9ab4e" : "rgba(255,255,255,0.3)";
    ctx.fillText(sub, r.x + r.w / 2, r.y + r.h / 2 + 10);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 12);

  // grass
  const grass = ctx.createLinearGradient(0, 0, PANEL_X, H);
  grass.addColorStop(0, "#4d9a3a");
  grass.addColorStop(0.5, "#3f8a32");
  grass.addColorStop(1, "#34752b");
  ctx.fillStyle = grass;
  ctx.fillRect(0, 0, PANEL_X, H);

  // checker variation
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if ((r + c) % 2 === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.025)";
        ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
      }
    }
  }

  // grass blades and flowers
  for (const d of s.decorations) {
    if (d.kind === 0) {
      ctx.strokeStyle = "rgba(190, 242, 100, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y + 4);
      ctx.lineTo(d.x - 3, d.y - 4 * d.size);
      ctx.moveTo(d.x + 2, d.y + 4);
      ctx.lineTo(d.x + 4, d.y - 5 * d.size);
      ctx.stroke();
    } else if (d.kind === 1) {
      const colors = ["#f9a8d4", "#fde047", "#c4b5fd", "#ffffff"];
      ctx.fillStyle = colors[Math.floor(d.x + d.y) % colors.length];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        circle(ctx, d.x + Math.cos(a) * 3, d.y + Math.sin(a) * 3, 2.4 * d.size);
        ctx.fill();
      }
      ctx.fillStyle = "#f59e0b";
      circle(ctx, d.x, d.y, 1.8);
      ctx.fill();
    } else if (d.kind === 2) {
      ctx.fillStyle = "rgba(22, 101, 52, 0.55)";
      circle(ctx, d.x, d.y, 6 * d.size);
      ctx.fill();
      ctx.fillStyle = "rgba(74, 222, 128, 0.35)";
      circle(ctx, d.x - 2, d.y - 2, 3 * d.size);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(120, 113, 108, 0.5)";
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, 5 * d.size, 3.5 * d.size, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // pond
  const pond = ctx.createRadialGradient(650, 120, 5, 650, 120, 62);
  pond.addColorStop(0, "#7dd3fc");
  pond.addColorStop(0.7, "#0284c7");
  pond.addColorStop(1, "#075985");
  ctx.fillStyle = pond;
  ctx.beginPath();
  ctx.ellipse(650, 118, 62, 38, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(640 + Math.sin(s.t) * 3, 112, 22, 5, 0, 0, Math.PI);
  ctx.stroke();
  ctx.fillStyle = "#22c55e";
  ctx.beginPath();
  ctx.ellipse(672, 126, 9, 5, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f9a8d4";
  circle(ctx, 672, 124, 2.5);
  ctx.fill();

  drawPath(ctx);

  // entrance sign
  ctx.fillStyle = "#78350f";
  ctx.fillRect(4, WAYPOINTS[0].y - 44, 6, 26);
  ctx.fillStyle = "#b45309";
  roundRect(ctx, 0, WAYPOINTS[0].y - 62, 58, 22, 4);
  ctx.fill();
  ctx.fillStyle = "#fef3c7";
  ctx.font = "800 10px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("INVADERS", 29, WAYPOINTS[0].y - 51);

  drawCastle(ctx, s.t);

  // placement preview
  if (s.status === "playing" && s.selectedKind && s.hoverCol >= 0 && s.hoverCol < COLS && s.hoverRow >= 0 && s.hoverRow < ROWS) {
    const def = TOWERS.find((d) => d.kind === s.selectedKind)!;
    const ok = canBuild(s, s.hoverCol, s.hoverRow) && s.gold >= def.cost;
    const c = cellCenter(s.hoverCol, s.hoverRow);
    ctx.fillStyle = ok ? "rgba(74, 222, 128, 0.12)" : "rgba(248, 113, 113, 0.12)";
    circle(ctx, c.x, c.y, def.range);
    ctx.fill();
    ctx.strokeStyle = ok ? "rgba(74, 222, 128, 0.65)" : "rgba(248, 113, 113, 0.7)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    circle(ctx, c.x, c.y, def.range);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ok ? "rgba(74, 222, 128, 0.35)" : "rgba(248, 113, 113, 0.4)";
    ctx.fillRect(s.hoverCol * CELL + 2, s.hoverRow * CELL + 2, CELL - 4, CELL - 4);
    ctx.globalAlpha = 0.7;
    drawTowerIcon(ctx, def.kind, c.x, c.y, 1, -Math.PI / 2, 0, s.t);
    ctx.globalAlpha = 1;
  }

  const selected = s.towers.find((t) => t.id === s.selectedTower);
  if (selected) {
    const stats = towerStats(selected);
    ctx.fillStyle = "rgba(250, 204, 21, 0.1)";
    circle(ctx, selected.x, selected.y, stats.range);
    ctx.fill();
    ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
    ctx.lineWidth = 2;
    circle(ctx, selected.x, selected.y, stats.range);
    ctx.stroke();
    ctx.strokeStyle = "#fde047";
    ctx.strokeRect(selected.col * CELL + 1, selected.row * CELL + 1, CELL - 2, CELL - 2);
  }

  for (const tower of s.towers) {
    drawTowerIcon(ctx, tower.kind, tower.x, tower.y, tower.level, tower.angle, tower.recoil, s.t);
  }

  for (const e of [...s.enemies].sort((a, b) => a.y - b.y)) drawEnemy(ctx, e, s.t);

  for (const p of s.projectiles) {
    if (p.kind === "cannon") {
      ctx.fillStyle = "#1f2937";
      circle(ctx, p.x, p.y, 5);
      ctx.fill();
      ctx.fillStyle = "rgba(251, 146, 60, 0.5)";
      circle(ctx, p.x, p.y, 8);
      ctx.fill();
    } else if (p.kind === "frost") {
      ctx.shadowColor = "#7dd3fc";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#e0f2fe";
      circle(ctx, p.x, p.y, 4.5);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      const angle = Math.atan2(p.ty - p.y, p.tx - p.x);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.fillStyle = "#e5e7eb";
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(4, -3);
      ctx.lineTo(4, 3);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(-12, -3);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-12, 3);
      ctx.fill();
      ctx.restore();
    }
  }

  for (const b of s.beams) {
    if (b.color === "splash") {
      const r = 58 * (1 - b.life / 0.25) + 8;
      ctx.strokeStyle = `rgba(251, 146, 60, ${b.life / 0.25})`;
      ctx.lineWidth = 4;
      circle(ctx, b.x1, b.y1, r);
      ctx.stroke();
      ctx.fillStyle = `rgba(253, 186, 116, ${(b.life / 0.25) * 0.25})`;
      circle(ctx, b.x1, b.y1, r);
      ctx.fill();
      continue;
    }
    ctx.save();
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 10;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = b.color === "#d8b4fe" ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    if (b.color === "#d8b4fe") {
      const mx = (b.x1 + b.x2) / 2 + (Math.random() - 0.5) * 14;
      const my = (b.y1 + b.y2) / 2 + (Math.random() - 0.5) * 14;
      ctx.lineTo(mx, my);
    }
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.restore();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  // side panel
  const panel = ctx.createLinearGradient(PANEL_X, 0, W, H);
  panel.addColorStop(0, "#1b1f2a");
  panel.addColorStop(1, "#0d1017");
  ctx.fillStyle = panel;
  ctx.fillRect(PANEL_X, 0, W - PANEL_X, H);
  ctx.fillStyle = "#d9ab4e";
  ctx.fillRect(PANEL_X, 0, 3, H);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f0c975";
  ctx.font = "800 12px ui-sans-serif, system-ui";
  ctx.fillText("GARDEN DEFENSE", PANEL_X + 16, 22);

  ctx.font = "700 14px ui-sans-serif, system-ui";
  ctx.fillStyle = "#fde047";
  ctx.fillText(`Gold ${s.gold}`, PANEL_X + 16, 48);
  ctx.fillStyle = "#fda4af";
  ctx.fillText(`Lives ${s.lives}`, PANEL_X + 105, 48);
  ctx.fillStyle = "#bae6fd";
  ctx.textAlign = "right";
  ctx.fillText(`Wave ${s.wave}/${TOTAL_WAVES}`, W - 16, 48);

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "700 11px ui-sans-serif, system-ui";
  ctx.textAlign = "left";
  ctx.fillText("TOWERS  •  keys 1–5", PANEL_X + 16, 76);

  for (const b of PANEL_BUTTONS) {
    const def = TOWERS.find((d) => d.kind === b.kind)!;
    const active = s.selectedKind === b.kind;
    const affordable = s.gold >= def.cost;
    ctx.fillStyle = active ? "rgba(217, 171, 78, 0.22)" : "rgba(255,255,255,0.06)";
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fill();
    ctx.strokeStyle = active ? "#f0c975" : affordable ? "rgba(255,255,255,0.18)" : "rgba(248,113,113,0.3)";
    ctx.lineWidth = active ? 2 : 1;
    ctx.stroke();
    drawTowerIcon(ctx, def.kind, b.x + 25, b.y + 32, 1, -Math.PI / 2.6, 0, s.t, 0.72);
    ctx.textAlign = "left";
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "800 13px ui-sans-serif, system-ui";
    ctx.fillText(def.name, b.x + 47, b.y + 20);
    ctx.fillStyle = affordable ? "#fde047" : "#fca5a5";
    ctx.font = "700 12px ui-sans-serif, system-ui";
    ctx.fillText(`${def.cost}g`, b.x + 47, b.y + 38);
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "500 10px ui-sans-serif, system-ui";
    ctx.fillText(def.description, b.x + 8, b.y + 58);
  }

  // selection details
  const infoY = 335;
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  roundRect(ctx, PANEL_X + 16, infoY, 218, 140, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.stroke();

  if (selected) {
    const stats = towerStats(selected);
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "800 14px ui-sans-serif, system-ui";
    ctx.textAlign = "left";
    ctx.fillText(`${stats.def.name}  •  Level ${selected.level}`, PANEL_X + 28, infoY + 22);
    ctx.font = "500 12px ui-sans-serif, system-ui";
    ctx.fillStyle = "#c8c1b4";
    ctx.fillText(`Damage ${Math.round(stats.damage)}   Range ${Math.round(stats.range)}`, PANEL_X + 28, infoY + 46);
    ctx.fillText(`Kills ${selected.kills}`, PANEL_X + 28, infoY + 66);
    const cost = upgradeCost(selected);
    drawPanelButton(ctx, UPGRADE_BUTTON, selected.level >= 3 ? "Max level" : "Upgrade", false, selected.level < 3 && s.gold >= cost, selected.level >= 3 ? undefined : `${cost}g  (U)`);
    drawPanelButton(ctx, SELL_BUTTON, "Sell", false, true, `+${Math.round(selected.invested * 0.7)}g`);
  } else if (s.selectedKind) {
    const def = TOWERS.find((d) => d.kind === s.selectedKind)!;
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "800 14px ui-sans-serif, system-ui";
    ctx.textAlign = "left";
    ctx.fillText(`Placing ${def.name}`, PANEL_X + 28, infoY + 22);
    ctx.font = "500 12px ui-sans-serif, system-ui";
    ctx.fillStyle = "#c8c1b4";
    ctx.fillText(`Damage ${def.damage}   Range ${def.range}`, PANEL_X + 28, infoY + 46);
    ctx.fillText(def.description, PANEL_X + 28, infoY + 66);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText("Click grass beside the path", PANEL_X + 28, infoY + 94);
    ctx.fillText("to build. Click a tower to", PANEL_X + 28, infoY + 110);
    ctx.fillText("upgrade or sell it.", PANEL_X + 28, infoY + 126);
  }

  drawPanelButton(ctx, SPEED_BUTTON, `Speed ×${s.speedMode}`, s.speedMode === 2);
  drawPanelButton(
    ctx,
    { x: PANEL_X + 130, y: H - 122, w: 104, h: 40 },
    s.waveActive ? "Wave active" : `Next in ${Math.max(0, Math.ceil(s.intermission))}s`,
    false,
    false
  );

  const canStart = !s.waveActive && s.wave < TOTAL_WAVES;
  ctx.fillStyle = canStart ? "#d9ab4e" : "rgba(255,255,255,0.08)";
  roundRect(ctx, START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h, 12);
  ctx.fill();
  ctx.fillStyle = canStart ? "#14110b" : "rgba(255,255,255,0.4)";
  ctx.font = "800 16px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.fillText(
    s.wave >= TOTAL_WAVES ? "Final wave" : s.waveActive ? `Wave ${s.wave} in progress` : `Start wave ${s.wave + 1}`,
    START_BUTTON.x + START_BUTTON.w / 2,
    START_BUTTON.y + START_BUTTON.h / 2
  );

  if (s.messageTimer > 0) {
    ctx.globalAlpha = Math.min(1, s.messageTimer * 2);
    ctx.fillStyle = "rgba(10, 12, 18, 0.82)";
    roundRect(ctx, PANEL_X / 2 - 150, 14, 300, 38, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(217, 171, 78, 0.5)";
    ctx.stroke();
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "800 15px ui-sans-serif, system-ui";
    ctx.textAlign = "center";
    ctx.fillText(s.message, PANEL_X / 2, 33);
    ctx.globalAlpha = 1;
  }
}

export const gardenDefense: VideoDefinition<State> = {
  slug: "garden-defense",
  width: W,
  height: H,
  hint: "Choose a tower, then click grass beside the path to build it. Click a placed tower to upgrade or sell it. Survive 15 waves.",
  startLabel: "Click or press Space to start",
  touchButtons: [],
  mobileView: { width: PANEL_X, height: H },
  mobileButtons: [
    { label: "Archer 70g", key: "1" },
    { label: "Cannon 120g", key: "2" },
    { label: "Frost 90g", key: "3" },
    { label: "Tesla 150g", key: "4" },
    { label: "Sniper 160g", key: "5" },
    { label: "Start wave", key: "space" },
    { label: "Upgrade", key: "u" },
    { label: "Sell", key: "x" },
    { label: "Speed", key: "f" },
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
      title: s.status === "over" ? "The garden was overrun" : "Garden Defense",
      stats: [
        { label: "Gold", value: String(s.gold) },
        { label: "Lives", value: String(s.lives) },
        { label: "Wave", value: `${s.wave}/${TOTAL_WAVES}` },
      ],
      message: `${s.kills} defeated`,
      summary: `Garden Defense • ${s.status === "won" ? "all 15 waves cleared" : `reached wave ${s.wave}`} • ${s.score.toLocaleString()} pts • ${s.kills} defeated`,
    };
  },
};
