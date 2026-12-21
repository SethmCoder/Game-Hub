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
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 960;
const H = 640;
const TILE = 32;
const COLS = 30;
const ROWS = 20;
const FLOORS = 4;
const MAX_HP = 10;

const WALL = 0;
const FLOOR = 1;
const DOOR = 2;
const STAIRS = 3;
const SPIKE = 4;
const LAVA = 5;
const RELIC = 6;

type Tile = number;

interface Enemy {
  x: number;
  y: number;
  px: number;
  py: number;
  moveT: number;
  hp: number;
  maxHp: number;
  kind: "slime" | "bat" | "skeleton" | "wraith" | "guardian";
  timer: number;
  flash: number;
  alive: boolean;
  dir: number;
  charge: number;
}

interface Item {
  x: number;
  y: number;
  kind: "key" | "coin" | "gem" | "potion";
  taken: boolean;
}

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface State {
  status: VideoStatus;
  t: number;
  floor: number;
  map: Tile[];
  seen: boolean[];
  rooms: Room[];
  px: number;
  py: number;
  fromX: number;
  fromY: number;
  moveT: number;
  facingX: number;
  facingY: number;
  hp: number;
  keys: number;
  treasure: number;
  score: number;
  kills: number;
  enemies: Enemy[];
  items: Item[];
  particles: Particle[];
  popups: Popup[];
  attackTimer: number;
  attackFlash: number;
  hurtTimer: number;
  moveCooldown: number;
  heldDir: string;
  heldTime: number;
  banner: string;
  bannerTimer: number;
  shake: number;
  bossDefeated: boolean;
  steps: number;
  swingDir: { x: number; y: number };
}

const FLOOR_NAMES = ["Mossy Crypt", "Flooded Vault", "Ember Halls", "Relic Sanctum"];
const FLOOR_THEMES = [
  { wall: "#596750", wallTop: "#8a9a78", floor: "#53604b", floorAlt: "#5d6a54", accent: "#86efac" },
  { wall: "#3b5673", wallTop: "#6386aa", floor: "#34506c", floorAlt: "#3b5876", accent: "#7dd3fc" },
  { wall: "#70483c", wallTop: "#a56d59", floor: "#5a3a30", floorAlt: "#654236", accent: "#fdba74" },
  { wall: "#55457f", wallTop: "#806db5", floor: "#46386b", floorAlt: "#4e4076", accent: "#f0abfc" },
];

function idx(x: number, y: number) {
  return y * COLS + x;
}

function inBounds(x: number, y: number) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

function carveRoom(map: Tile[], room: Room) {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (inBounds(x, y)) map[idx(x, y)] = FLOOR;
    }
  }
}

function carveH(map: Tile[], x1: number, x2: number, y: number) {
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
    if (!inBounds(x, y)) continue;
    map[idx(x, y)] = FLOOR;
    if (inBounds(x, y + 1) && Math.random() < 0.35) map[idx(x, y + 1)] = FLOOR;
  }
}

function carveV(map: Tile[], y1: number, y2: number, x: number) {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
    if (!inBounds(x, y)) continue;
    map[idx(x, y)] = FLOOR;
    if (inBounds(x + 1, y) && Math.random() < 0.35) map[idx(x + 1, y)] = FLOOR;
  }
}

function center(room: Room) {
  return { x: Math.floor(room.x + room.w / 2), y: Math.floor(room.y + room.h / 2) };
}

function randomFloorIn(map: Tile[], room: Room, avoid: Set<string>) {
  for (let tries = 0; tries < 40; tries++) {
    const x = room.x + Math.floor(Math.random() * room.w);
    const y = room.y + Math.floor(Math.random() * room.h);
    if (map[idx(x, y)] === FLOOR && !avoid.has(`${x},${y}`)) {
      avoid.add(`${x},${y}`);
      return { x, y };
    }
  }
  const c = center(room);
  avoid.add(`${c.x},${c.y}`);
  return c;
}

function enemyStats(kind: Enemy["kind"], floor: number) {
  switch (kind) {
    case "slime":
      return { hp: 2, speed: 0.75 };
    case "bat":
      return { hp: 1 + (floor > 2 ? 1 : 0), speed: 0.42 };
    case "skeleton":
      return { hp: 3 + Math.floor(floor / 2), speed: 0.55 };
    case "wraith":
      return { hp: 3, speed: 0.38 };
    case "guardian":
      return { hp: 18, speed: 0.6 };
  }
}

function makeEnemy(kind: Enemy["kind"], x: number, y: number, floor: number): Enemy {
  const stats = enemyStats(kind, floor);
  return {
    x,
    y,
    px: x,
    py: y,
    moveT: 1,
    hp: stats.hp,
    maxHp: stats.hp,
    kind,
    timer: rand(0.3, 1),
    flash: 0,
    alive: true,
    dir: 1,
    charge: 0,
  };
}

function buildFloor(s: State, floor: number) {
  const map = new Array<Tile>(COLS * ROWS).fill(WALL);
  const rooms: Room[] = [];

  // A chain of rooms from the entrance on the left to the exit on the right,
  // with side chambers for treasure.
  const chain: Room[] = [
    { x: 1, y: 8, w: 5, h: 4 },
    { x: 7, y: 2 + Math.floor(rand(0, 3)), w: 5, h: 4 },
    { x: 8, y: 13 + Math.floor(rand(0, 2)), w: 5, h: 4 },
    { x: 14, y: 7 + Math.floor(rand(0, 3)), w: 6, h: 5 },
    { x: 21, y: 2 + Math.floor(rand(0, 2)), w: 6, h: 4 },
    { x: 23, y: 12, w: 6, h: 6 },
  ];
  if (floor === FLOORS) {
    chain[5] = { x: 21, y: 9, w: 8, h: 9 };
  }
  for (const r of chain) {
    carveRoom(map, r);
    rooms.push(r);
  }

  const link = (a: Room, b: Room) => {
    const ca = center(a);
    const cb = center(b);
    if (Math.random() < 0.5) {
      carveH(map, ca.x, cb.x, ca.y);
      carveV(map, ca.y, cb.y, cb.x);
    } else {
      carveV(map, ca.y, cb.y, ca.x);
      carveH(map, ca.x, cb.x, cb.y);
    }
  };
  link(chain[0], chain[1]);
  link(chain[0], chain[2]);
  link(chain[1], chain[3]);
  link(chain[2], chain[3]);
  link(chain[3], chain[4]);

  // The final room is sealed behind a wall ring with exactly one locked entrance,
  // so the key and every other room stay reachable before the door is opened.
  const finalRoom = chain[5];
  const keyRoom = chain[4];
  for (let y = finalRoom.y - 1; y <= finalRoom.y + finalRoom.h; y++) {
    for (let x = finalRoom.x - 1; x <= finalRoom.x + finalRoom.w; x++) {
      if (!inBounds(x, y)) continue;
      const inside = x >= finalRoom.x && x < finalRoom.x + finalRoom.w && y >= finalRoom.y && y < finalRoom.y + finalRoom.h;
      if (!inside) map[idx(x, y)] = WALL;
    }
  }
  const doorY = finalRoom.y + Math.floor(finalRoom.h / 2);
  const doorX = finalRoom.x - 1;
  map[idx(doorX, doorY)] = DOOR;
  // Corridor from the central room to the locked door, kept one tile wide.
  const hub = center(chain[3]);
  const approachX = doorX - 1;
  for (let y = Math.min(hub.y, doorY); y <= Math.max(hub.y, doorY); y++) {
    if (map[idx(approachX, y)] !== DOOR) map[idx(approachX, y)] = FLOOR;
  }
  for (let x = Math.min(hub.x, approachX); x <= Math.max(hub.x, approachX); x++) {
    map[idx(x, doorY)] = x === doorX ? DOOR : FLOOR;
  }
  // Keep the approach connected to the hub vertically if the horizontal run sits on the door row.
  for (let y = Math.min(hub.y, doorY); y <= Math.max(hub.y, doorY); y++) {
    map[idx(hub.x, y)] = FLOOR;
  }
  map[idx(doorX, doorY)] = DOOR;
  // Restore the final room interior in case the moat touched it.
  carveRoom(map, finalRoom);

  // Reconnect the key room to the central room after the wall ring is placed.
  // Route upward first, then across the top, staying clear of the final room.
  const keyCenter = center(keyRoom);
  const keyLinkY = Math.min(keyCenter.y, keyRoom.y + 1);
  for (let y = Math.min(hub.y, keyLinkY); y <= Math.max(hub.y, keyLinkY); y++) {
    if (y < finalRoom.y - 1 || hub.x < finalRoom.x - 2) map[idx(hub.x, y)] = FLOOR;
  }
  for (let x = Math.min(hub.x, keyCenter.x); x <= Math.max(hub.x, keyCenter.x); x++) {
    map[idx(x, keyLinkY)] = FLOOR;
  }
  for (let y = Math.min(keyLinkY, keyCenter.y); y <= Math.max(keyLinkY, keyCenter.y); y++) {
    map[idx(keyCenter.x, y)] = FLOOR;
  }
  map[idx(doorX, doorY)] = DOOR;

  const avoid = new Set<string>();
  const start = center(chain[0]);
  avoid.add(`${start.x},${start.y}`);

  const items: Item[] = [];
  const keySpot = randomFloorIn(map, keyRoom, avoid);
  items.push({ ...keySpot, kind: "key", taken: false });

  const exit = randomFloorIn(map, finalRoom, avoid);
  if (floor < FLOORS) map[idx(exit.x, exit.y)] = STAIRS;
  else map[idx(exit.x, exit.y)] = RELIC;

  // Treasure and potions
  const treasureRooms = [chain[1], chain[2], chain[3], chain[4]];
  for (const room of treasureRooms) {
    const count = 1 + Math.floor(rand(0, 2));
    for (let i = 0; i < count; i++) {
      const spot = randomFloorIn(map, room, avoid);
      items.push({ ...spot, kind: Math.random() < 0.3 ? "gem" : "coin", taken: false });
    }
  }
  const potionSpot = randomFloorIn(map, chain[2], avoid);
  items.push({ ...potionSpot, kind: "potion", taken: false });
  if (floor >= 3) {
    const extra = randomFloorIn(map, chain[1], avoid);
    items.push({ ...extra, kind: "potion", taken: false });
  }

  // Hazards
  const hazardRooms = floor === 1 ? [chain[3]] : [chain[1], chain[3]];
  for (const room of hazardRooms) {
    const count = 2 + floor;
    for (let i = 0; i < count; i++) {
      const spot = randomFloorIn(map, room, avoid);
      map[idx(spot.x, spot.y)] = floor >= 3 && i % 2 === 0 ? LAVA : SPIKE;
    }
  }
  if (floor >= 2) {
    for (let i = 0; i < 3 + floor; i++) {
      const spot = randomFloorIn(map, chain[3], avoid);
      if (map[idx(spot.x, spot.y)] === FLOOR) map[idx(spot.x, spot.y)] = floor === 3 ? LAVA : SPIKE;
    }
  }

  const enemies: Enemy[] = [];
  const kinds: Enemy["kind"][] =
    floor === 1
      ? ["slime", "slime", "bat"]
      : floor === 2
        ? ["slime", "bat", "skeleton", "bat"]
        : floor === 3
          ? ["skeleton", "wraith", "bat", "slime", "skeleton"]
          : ["wraith", "skeleton", "wraith", "bat"];
  const enemyRooms = [chain[1], chain[2], chain[3], chain[4], chain[3]];
  kinds.forEach((kind, i) => {
    const spot = randomFloorIn(map, enemyRooms[i % enemyRooms.length], avoid);
    enemies.push(makeEnemy(kind, spot.x, spot.y, floor));
  });
  if (floor === FLOORS) {
    const bossSpot = { x: center(finalRoom).x - 1, y: center(finalRoom).y };
    if (bossSpot.x === exit.x && bossSpot.y === exit.y) bossSpot.x += 2;
    map[idx(bossSpot.x, bossSpot.y)] = FLOOR;
    enemies.push(makeEnemy("guardian", bossSpot.x, bossSpot.y, floor));
  }

  s.map = map;
  s.rooms = rooms;
  s.seen = new Array<boolean>(COLS * ROWS).fill(false);
  s.items = items;
  s.enemies = enemies;
  s.px = start.x;
  s.py = start.y;
  s.fromX = start.x;
  s.fromY = start.y;
  s.moveT = 1;
  s.keys = 0;
  s.bossDefeated = floor !== FLOORS;
  s.floor = floor;
  reveal(s);
}

function create(): State {
  const s: State = {
    status: "ready",
    t: 0,
    floor: 1,
    map: [],
    seen: [],
    rooms: [],
    px: 0,
    py: 0,
    fromX: 0,
    fromY: 0,
    moveT: 1,
    facingX: 1,
    facingY: 0,
    hp: MAX_HP,
    keys: 0,
    treasure: 0,
    score: 0,
    kills: 0,
    enemies: [],
    items: [],
    particles: [],
    popups: [],
    attackTimer: 0,
    attackFlash: 0,
    hurtTimer: 0,
    moveCooldown: 0,
    heldDir: "",
    heldTime: 0,
    banner: "",
    bannerTimer: 0,
    shake: 0,
    bossDefeated: true,
    steps: 0,
    swingDir: { x: 1, y: 0 },
  };
  buildFloor(s, 1);
  return s;
}

function reveal(s: State) {
  const radius = 8;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (Math.hypot(x - s.px, y - s.py) <= radius) s.seen[idx(x, y)] = true;
    }
  }
}

function tileAt(s: State, x: number, y: number): Tile {
  if (!inBounds(x, y)) return WALL;
  return s.map[idx(x, y)];
}

function enemyAt(s: State, x: number, y: number) {
  return s.enemies.find((e) => e.alive && e.x === x && e.y === y);
}

function popup(s: State, x: number, y: number, text: string, color: string) {
  s.popups.push({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 - 12, text, color, life: 0.9, maxLife: 0.9 });
}

function hurtPlayer(s: State, amount: number, x: number, y: number) {
  if (s.hurtTimer > 0 || s.status !== "playing") return;
  s.hp -= amount;
  s.hurtTimer = 0.7;
  s.shake = 0.2;
  burst(s.particles, x * TILE + TILE / 2, y * TILE + TILE / 2, "#f87171", 12, 120);
  popup(s, s.px, s.py, `-${amount}`, "#fca5a5");
  if (s.hp <= 0) {
    s.hp = 0;
    s.status = "over";
    s.banner = "Lost in the depths";
    s.bannerTimer = 3;
  }
}

function damageEnemy(s: State, e: Enemy, amount: number) {
  e.hp -= amount;
  e.flash = 0.15;
  burst(s.particles, e.x * TILE + TILE / 2, e.y * TILE + TILE / 2, e.kind === "guardian" ? "#f0abfc" : "#fde68a", 8, 110);
  if (e.hp <= 0) {
    e.alive = false;
    s.kills += 1;
    const points = e.kind === "guardian" ? 1000 : e.kind === "wraith" ? 120 : e.kind === "skeleton" ? 90 : e.kind === "bat" ? 60 : 50;
    s.score += points;
    popup(s, e.x, e.y, `+${points}`, "#fde68a");
    burst(s.particles, e.x * TILE + TILE / 2, e.y * TILE + TILE / 2, "#c4b5fd", e.kind === "guardian" ? 40 : 16, 180);
    if (e.kind === "guardian") {
      s.bossDefeated = true;
      s.banner = "Guardian defeated! Claim the relic";
      s.bannerTimer = 2.4;
      s.shake = 0.4;
    }
    if (Math.random() < 0.18 && e.kind !== "guardian") {
      s.items.push({ x: e.x, y: e.y, kind: Math.random() < 0.5 ? "coin" : "potion", taken: false });
    }
  }
}

function attack(s: State) {
  if (s.attackTimer > 0) return;
  s.attackTimer = 0.28;
  s.attackFlash = 0.18;
  s.swingDir = { x: s.facingX, y: s.facingY };
  const targets = [
    { x: s.px + s.facingX, y: s.py + s.facingY },
    { x: s.px + 1, y: s.py },
    { x: s.px - 1, y: s.py },
    { x: s.px, y: s.py + 1 },
    { x: s.px, y: s.py - 1 },
  ];
  let hit = false;
  const struck = new Set<Enemy>();
  targets.forEach((target, i) => {
    // The facing tile receives the main strike; adjacent tiles receive a weaker sweep only when occupied.
    const e = enemyAt(s, target.x, target.y);
    if (!e || struck.has(e)) return;
    if (i > 0 && Math.random() < 0.35 && e.kind !== "guardian") {
      // Sweep still connects most of the time.
    }
    struck.add(e);
    hit = true;
    damageEnemy(s, e, i === 0 ? 2 : 1);
    if (e.alive && i === 0 && e.kind !== "guardian") {
      const kx = e.x + s.facingX;
      const ky = e.y + s.facingY;
      if (walkable(s, kx, ky) && !enemyAt(s, kx, ky) && !(kx === s.px && ky === s.py)) {
        e.px = e.x;
        e.py = e.y;
        e.x = kx;
        e.y = ky;
        e.moveT = 0;
      }
    }
  });
  const fx = (s.px + s.facingX) * TILE + TILE / 2;
  const fy = (s.py + s.facingY) * TILE + TILE / 2;
  burst(s.particles, fx, fy, hit ? "#fef3c7" : "#cbd5e1", hit ? 6 : 3, 70);
}

function walkable(s: State, x: number, y: number) {
  const tile = tileAt(s, x, y);
  return tile !== WALL && tile !== DOOR;
}

function collectAt(s: State) {
  for (const item of s.items) {
    if (item.taken || item.x !== s.px || item.y !== s.py) continue;
    item.taken = true;
    const cx = item.x * TILE + TILE / 2;
    const cy = item.y * TILE + TILE / 2;
    if (item.kind === "key") {
      s.keys += 1;
      s.score += 100;
      popup(s, item.x, item.y, "Key found", "#fde047");
      burst(s.particles, cx, cy, "#facc15", 16, 120);
      s.banner = "You found a key";
      s.bannerTimer = 1.5;
    } else if (item.kind === "coin") {
      s.treasure += 1;
      s.score += 50;
      popup(s, item.x, item.y, "+50", "#fde68a");
      burst(s.particles, cx, cy, "#fbbf24", 8, 90);
    } else if (item.kind === "gem") {
      s.treasure += 1;
      s.score += 150;
      popup(s, item.x, item.y, "+150", "#67e8f9");
      burst(s.particles, cx, cy, "#22d3ee", 12, 110);
    } else {
      const before = s.hp;
      s.hp = Math.min(MAX_HP, s.hp + 3);
      s.score += 20;
      popup(s, item.x, item.y, `+${s.hp - before} health`, "#86efac");
      burst(s.particles, cx, cy, "#4ade80", 12, 100);
    }
  }

  const tile = tileAt(s, s.px, s.py);
  if (tile === SPIKE) hurtPlayer(s, 1, s.px, s.py);
  if (tile === LAVA) hurtPlayer(s, 2, s.px, s.py);
  if (tile === STAIRS && s.status === "playing") {
    s.score += 250 + s.hp * 20;
    const next = s.floor + 1;
    buildFloor(s, next);
    s.banner = `Floor ${next}: ${FLOOR_NAMES[next - 1]}`;
    s.bannerTimer = 2.2;
    burst(s.particles, s.px * TILE + TILE / 2, s.py * TILE + TILE / 2, "#a5b4fc", 24, 160);
  }
  if (tile === RELIC && s.status === "playing") {
    if (!s.bossDefeated) {
      popup(s, s.px, s.py, "Defeat the guardian", "#f0abfc");
      return;
    }
    s.score += 2000 + s.hp * 50 + s.treasure * 25;
    s.status = "won";
    s.banner = "The ancient relic is yours!";
    s.bannerTimer = 3;
    burst(s.particles, s.px * TILE + TILE / 2, s.py * TILE + TILE / 2, "#f0abfc", 50, 260);
  }
}

function tryMove(s: State, dx: number, dy: number) {
  if (s.moveT < 1) return;
  s.facingX = dx;
  s.facingY = dy;
  const nx = s.px + dx;
  const ny = s.py + dy;
  const enemy = enemyAt(s, nx, ny);
  if (enemy) {
    attack(s);
    return;
  }
  const tile = tileAt(s, nx, ny);
  if (tile === WALL) return;
  if (tile === DOOR) {
    if (s.keys > 0) {
      s.keys -= 1;
      // Open every locked door tile on this floor.
      for (let i = 0; i < s.map.length; i++) if (s.map[i] === DOOR) s.map[i] = FLOOR;
      popup(s, nx, ny, "Door unlocked", "#fde047");
      burst(s.particles, nx * TILE + TILE / 2, ny * TILE + TILE / 2, "#facc15", 18, 130);
      s.score += 75;
    } else {
      popup(s, nx, ny, "Locked — find a key", "#fca5a5");
      return;
    }
  }
  s.fromX = s.px;
  s.fromY = s.py;
  s.px = nx;
  s.py = ny;
  s.moveT = 0;
  s.steps += 1;
  reveal(s);
  collectAt(s);
}

function enemyCanEnter(s: State, e: Enemy, x: number, y: number) {
  if (!walkable(s, x, y)) return false;
  const tile = tileAt(s, x, y);
  if (tile === STAIRS || tile === RELIC) return false;
  if (x === s.px && y === s.py) return false;
  if (s.enemies.some((o) => o !== e && o.alive && o.x === x && o.y === y)) return false;
  return true;
}

function updateEnemies(s: State, dt: number) {
  for (const e of s.enemies) {
    if (!e.alive) continue;
    e.flash = Math.max(0, e.flash - dt);
    if (e.moveT < 1) e.moveT = Math.min(1, e.moveT + dt * 7);
    e.timer -= dt;

    const distToPlayer = Math.abs(e.x - s.px) + Math.abs(e.y - s.py);
    if (distToPlayer === 1 && e.timer <= 0.15) {
      const damage = e.kind === "guardian" ? 2 : 1;
      hurtPlayer(s, damage, e.x, e.y);
      e.timer = e.kind === "guardian" ? 0.9 : 1.1;
      e.charge = 0.2;
      continue;
    }
    if (e.timer > 0) continue;

    const stats = enemyStats(e.kind, s.floor);
    e.timer = stats.speed * rand(0.85, 1.15);
    const chaseRange = e.kind === "guardian" ? 14 : e.kind === "wraith" ? 9 : 7;
    const visible = s.seen[idx(e.x, e.y)];
    let dx = 0;
    let dy = 0;
    if (distToPlayer <= chaseRange && (visible || e.kind === "guardian" || distToPlayer <= 3)) {
      const ox = s.px - e.x;
      const oy = s.py - e.y;
      const options: [number, number][] = [];
      if (Math.abs(ox) >= Math.abs(oy)) {
        options.push([Math.sign(ox), 0], [0, Math.sign(oy)]);
      } else {
        options.push([0, Math.sign(oy)], [Math.sign(ox), 0]);
      }
      if (e.kind === "bat" && Math.random() < 0.3) options.reverse();
      for (const [ox2, oy2] of options) {
        if (ox2 === 0 && oy2 === 0) continue;
        const tx = e.x + ox2;
        const ty = e.y + oy2;
        if (tx === s.px && ty === s.py) {
          dx = 0;
          dy = 0;
          break;
        }
        if (enemyCanEnter(s, e, tx, ty)) {
          dx = ox2;
          dy = oy2;
          break;
        }
      }
    } else if (Math.random() < 0.5) {
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const [rx, ry] = dirs[Math.floor(Math.random() * dirs.length)];
      if (enemyCanEnter(s, e, e.x + rx, e.y + ry)) {
        dx = rx;
        dy = ry;
      }
    }

    if (dx !== 0 || dy !== 0) {
      e.px = e.x;
      e.py = e.y;
      e.x += dx;
      e.y += dy;
      e.moveT = 0;
      if (dx !== 0) e.dir = dx;
    }

    if (Math.abs(e.x - s.px) + Math.abs(e.y - s.py) === 1) {
      hurtPlayer(s, e.kind === "guardian" ? 2 : 1, e.x, e.y);
      e.timer = Math.max(e.timer, 0.9);
    }
  }
}

function readDirection(input: Parameters<VideoDefinition<State>["update"]>[1]): { dx: number; dy: number; key: string } | null {
  if (input.down("up") || input.down("w")) return { dx: 0, dy: -1, key: "up" };
  if (input.down("down") || input.down("s")) return { dx: 0, dy: 1, key: "down" };
  if (input.down("left") || input.down("a")) return { dx: -1, dy: 0, key: "left" };
  if (input.down("right") || input.down("d")) return { dx: 1, dy: 0, key: "right" };
  return null;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  s.shake = Math.max(0, s.shake - dt);
  s.attackFlash = Math.max(0, s.attackFlash - dt);
  s.attackTimer = Math.max(0, s.attackTimer - dt);
  s.hurtTimer = Math.max(0, s.hurtTimer - dt);
  if (s.moveT < 1) s.moveT = Math.min(1, s.moveT + dt * 9);
  for (const e of s.enemies) e.charge = Math.max(0, e.charge - dt);

  if (s.status !== "playing") return;

  if (input.pressed("space") || input.pressed("enter") || input.pressed("j") || input.pressed("f")) attack(s);

  const dir = readDirection(input);
  if (dir) {
    const pressedNow =
      input.pressed(dir.key) ||
      (dir.key === "up" && input.pressed("w")) ||
      (dir.key === "down" && input.pressed("s")) ||
      (dir.key === "left" && input.pressed("a")) ||
      (dir.key === "right" && input.pressed("d"));
    if (s.heldDir !== dir.key || pressedNow) {
      s.heldDir = dir.key;
      s.heldTime = 0;
      tryMove(s, dir.dx, dir.dy);
    } else {
      s.heldTime += dt;
      if (s.heldTime > 0.2) {
        s.moveCooldown -= dt;
        if (s.moveCooldown <= 0) {
          tryMove(s, dir.dx, dir.dy);
          s.moveCooldown = 0.13;
        }
      }
    }
  } else {
    s.heldDir = "";
    s.heldTime = 0;
    s.moveCooldown = 0;
  }

  // Tap a neighboring tile to step or attack there.
  if (input.pointer.pressed && !input.pointer.startedGame) {
    const tx = Math.floor(input.pointer.x / TILE);
    const ty = Math.floor(input.pointer.y / TILE);
    const dx = tx - s.px;
    const dy = ty - s.py;
    if (Math.abs(dx) + Math.abs(dy) === 1) tryMove(s, dx, dy);
    else if (Math.abs(dx) + Math.abs(dy) === 0) attack(s);
    else if (Math.abs(dx) > Math.abs(dy)) {
      s.facingX = Math.sign(dx);
      s.facingY = 0;
    } else {
      s.facingX = 0;
      s.facingY = Math.sign(dy);
    }
  }

  if (s.status === "playing") updateEnemies(s, dt);
}

function drawTile(ctx: CanvasRenderingContext2D, s: State, x: number, y: number, tile: Tile) {
  const theme = FLOOR_THEMES[s.floor - 1];
  const px = x * TILE;
  const py = y * TILE;
  const visible = Math.hypot(x - s.px, y - s.py) <= 8;

  if (tile === WALL) {
    ctx.fillStyle = theme.wall;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = theme.wallTop;
    ctx.fillRect(px + 1, py + 1, TILE - 2, 7);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(px, py + TILE - 4, TILE, 4);
    ctx.strokeStyle = "rgba(0,0,0,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py + 16);
    ctx.lineTo(px + TILE, py + 16);
    const offset = (y % 2) * 16;
    ctx.moveTo(px + ((offset + 8) % TILE), py + 8);
    ctx.lineTo(px + ((offset + 8) % TILE), py + 16);
    ctx.moveTo(px + ((offset + 22) % TILE), py + 16);
    ctx.lineTo(px + ((offset + 22) % TILE), py + TILE);
    ctx.stroke();
  } else {
    ctx.fillStyle = (x + y) % 2 === 0 ? theme.floor : theme.floorAlt;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = "rgba(255,255,255,0.035)";
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    if (((x * 7 + y * 13) % 11) === 0) {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(px + 8, py + 18, 9, 2);
      ctx.fillRect(px + 17, py + 18, 2, 6);
    }
  }

  if (tile === DOOR) {
    const g = ctx.createLinearGradient(px, py, px + TILE, py);
    g.addColorStop(0, "#78350f");
    g.addColorStop(0.5, "#b45309");
    g.addColorStop(1, "#78350f");
    ctx.fillStyle = g;
    ctx.fillRect(px + 3, py + 2, TILE - 6, TILE - 4);
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 3, py + 2, TILE - 6, TILE - 4);
    ctx.fillStyle = "#facc15";
    circle(ctx, px + TILE / 2, py + TILE / 2, 5);
    ctx.fill();
    ctx.fillStyle = "#451a03";
    ctx.fillRect(px + TILE / 2 - 1, py + TILE / 2, 2, 4);
  } else if (tile === STAIRS) {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `rgb(${120 + i * 20}, ${116 + i * 18}, ${150 + i * 18})`;
      ctx.fillRect(px + 5 + i * 2, py + 6 + i * 6, TILE - 10 - i * 4, 5);
    }
    ctx.fillStyle = `rgba(165, 180, 252, ${0.25 + Math.sin(s.t * 4) * 0.15})`;
    ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
  } else if (tile === SPIKE) {
    ctx.fillStyle = "#94a3b8";
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const sx = px + 6 + i * 10;
        const sy = py + 8 + j * 9;
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy + 5);
        ctx.lineTo(sx, sy - 5);
        ctx.lineTo(sx + 4, sy + 5);
        ctx.fill();
      }
    }
  } else if (tile === LAVA) {
    const g = ctx.createRadialGradient(px + 16, py + 16, 2, px + 16, py + 16, 20);
    g.addColorStop(0, "#fde047");
    g.addColorStop(0.5, "#f97316");
    g.addColorStop(1, "#9a3412");
    ctx.fillStyle = g;
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = `rgba(255, 237, 160, ${0.35 + Math.sin(s.t * 3 + x + y) * 0.2})`;
    circle(ctx, px + 10 + Math.sin(s.t + x) * 3, py + 12, 3);
    ctx.fill();
    circle(ctx, px + 21, py + 21 + Math.cos(s.t + y) * 2, 2.5);
    ctx.fill();
  } else if (tile === RELIC) {
    const glow = ctx.createRadialGradient(px + 16, py + 16, 1, px + 16, py + 16, 24);
    glow.addColorStop(0, s.bossDefeated ? "rgba(240, 171, 252, 0.75)" : "rgba(148, 163, 184, 0.3)");
    glow.addColorStop(1, "rgba(240, 171, 252, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(px - 8, py - 8, TILE + 16, TILE + 16);
    ctx.fillStyle = "#57534e";
    ctx.fillRect(px + 8, py + 20, 16, 7);
    ctx.save();
    ctx.translate(px + 16, py + 13 + Math.sin(s.t * 3) * 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = s.bossDefeated ? "#e879f9" : "#64748b";
    ctx.fillRect(-7, -7, 14, 14);
    ctx.fillStyle = s.bossDefeated ? "#fae8ff" : "#cbd5e1";
    ctx.fillRect(-3, -3, 5, 5);
    ctx.restore();
  }

  if (!visible && tile !== WALL) {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(px, py, TILE, TILE);
  }
}

function drawItem(ctx: CanvasRenderingContext2D, item: Item, t: number) {
  const x = item.x * TILE + TILE / 2;
  const y = item.y * TILE + TILE / 2 + Math.sin(t * 4 + item.x) * 2;
  ctx.save();
  if (item.kind === "key") {
    ctx.shadowColor = "#facc15";
    ctx.shadowBlur = 10;
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    circle(ctx, x - 5, y, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 11, y);
    ctx.lineTo(x + 11, y + 5);
    ctx.moveTo(x + 7, y);
    ctx.lineTo(x + 7, y + 4);
    ctx.stroke();
  } else if (item.kind === "coin") {
    const spin = Math.max(0.2, Math.abs(Math.cos(t * 4 + item.y)));
    ctx.translate(x, y);
    ctx.scale(spin, 1);
    ctx.fillStyle = "#d97706";
    circle(ctx, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#fde047";
    circle(ctx, 0, 0, 5);
    ctx.fill();
  } else if (item.kind === "gem") {
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x + 7, y - 2);
    ctx.lineTo(x, y + 9);
    ctx.lineTo(x - 7, y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x + 3, y - 2);
    ctx.lineTo(x - 1, y);
    ctx.fill();
  } else {
    ctx.fillStyle = "#ef4444";
    roundRect(ctx, x - 5, y - 4, 10, 12, 3);
    ctx.fill();
    ctx.fillStyle = "#fecaca";
    ctx.fillRect(x - 2, y - 1, 4, 6);
    ctx.fillStyle = "#a16207";
    ctx.fillRect(x - 3, y - 8, 6, 4);
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillRect(x - 3, y - 2, 2, 6);
  }
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, t: number) {
  const ease = e.moveT * e.moveT * (3 - 2 * e.moveT);
  const x = (e.px + (e.x - e.px) * ease) * TILE + TILE / 2;
  const y = (e.py + (e.y - e.py) * ease) * TILE + TILE / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 11, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const flash = e.flash > 0;

  if (e.kind === "slime") {
    const squash = Math.sin(t * 6 + e.x) * 1.5;
    const g = ctx.createRadialGradient(-3, -6, 1, 0, 0, 13);
    g.addColorStop(0, flash ? "#fff" : "#bef264");
    g.addColorStop(1, flash ? "#fff" : "#3f6212");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 3 + squash, 12, 9 - squash, 0, Math.PI, 0);
    ctx.lineTo(12, 10);
    ctx.lineTo(-12, 10);
    ctx.fill();
    ctx.fillStyle = "#1a2e05";
    circle(ctx, -4, 1, 1.8);
    ctx.fill();
    circle(ctx, 4, 1, 1.8);
    ctx.fill();
  } else if (e.kind === "bat") {
    const flap = Math.sin(t * 18) * 6;
    ctx.fillStyle = flash ? "#fff" : "#6d28d9";
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.quadraticCurveTo(-12, -10 - flap, -15, 2 - flap);
    ctx.quadraticCurveTo(-9, 2, -3, 4);
    ctx.moveTo(3, 0);
    ctx.quadraticCurveTo(12, -10 - flap, 15, 2 - flap);
    ctx.quadraticCurveTo(9, 2, 3, 4);
    ctx.fill();
    ctx.fillStyle = flash ? "#fff" : "#4c1d95";
    ctx.beginPath();
    ctx.ellipse(0, 1, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f87171";
    circle(ctx, -2, -1, 1.4);
    ctx.fill();
    circle(ctx, 2, -1, 1.4);
    ctx.fill();
  } else if (e.kind === "skeleton") {
    ctx.fillStyle = flash ? "#fff" : "#e7e5e4";
    circle(ctx, 0, -6, 7);
    ctx.fill();
    ctx.fillRect(-6, 1, 12, 11);
    ctx.fillStyle = "#1c1917";
    circle(ctx, -2.5, -6, 1.8);
    ctx.fill();
    circle(ctx, 2.5, -6, 1.8);
    ctx.fill();
    ctx.fillStyle = "#78716c";
    ctx.fillRect(-4, 4, 8, 1.5);
    ctx.fillRect(-4, 7, 8, 1.5);
    ctx.strokeStyle = "#d6d3d1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(7 * e.dir, 2);
    ctx.lineTo(12 * e.dir, -8 + Math.sin(t * 5) * 2);
    ctx.stroke();
  } else if (e.kind === "wraith") {
    ctx.globalAlpha = 0.85;
    ctx.shadowColor = "#67e8f9";
    ctx.shadowBlur = 12;
    const g = ctx.createLinearGradient(0, -12, 0, 13);
    g.addColorStop(0, flash ? "#fff" : "#cffafe");
    g.addColorStop(1, "rgba(14, 116, 144, 0.2)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -2, 10, Math.PI, 0);
    ctx.lineTo(10, 10);
    for (let i = 0; i < 4; i++) {
      ctx.lineTo(10 - (i + 0.5) * 5, 10 - (i % 2 === 0 ? 5 : 0) + Math.sin(t * 6 + i) * 1.5);
    }
    ctx.lineTo(-10, -2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#164e63";
    circle(ctx, -3.5, -3, 2);
    ctx.fill();
    circle(ctx, 3.5, -3, 2);
    ctx.fill();
  } else {
    ctx.shadowColor = "#e879f9";
    ctx.shadowBlur = 16;
    const g = ctx.createRadialGradient(-5, -8, 2, 0, 0, 18);
    g.addColorStop(0, flash ? "#fff" : "#f5d0fe");
    g.addColorStop(0.6, flash ? "#fff" : "#86198f");
    g.addColorStop(1, "#3b0764");
    ctx.fillStyle = g;
    roundRect(ctx, -15, -15, 30, 29, 8);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.moveTo(-13, -13);
    ctx.lineTo(-10, -23);
    ctx.lineTo(-4, -14);
    ctx.moveTo(13, -13);
    ctx.lineTo(10, -23);
    ctx.lineTo(4, -14);
    ctx.fill();
    ctx.fillStyle = "#fde047";
    circle(ctx, -6, -4, 3);
    ctx.fill();
    circle(ctx, 6, -4, 3);
    ctx.fill();
    ctx.strokeStyle = "#f5d0fe";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(6, 6);
    ctx.stroke();
  }
  ctx.restore();

  if (e.hp < e.maxHp || e.kind === "guardian") {
    const w = e.kind === "guardian" ? 40 : 24;
    const by = y - (e.kind === "guardian" ? 32 : 22);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(x - w / 2 - 1, by - 1, w + 2, 6);
    ctx.fillStyle = e.kind === "guardian" ? "#e879f9" : "#ef4444";
    ctx.fillRect(x - w / 2, by, w * clamp(e.hp / e.maxHp, 0, 1), 4);
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, s: State) {
  const ease = s.moveT * s.moveT * (3 - 2 * s.moveT);
  const x = (s.fromX + (s.px - s.fromX) * ease) * TILE + TILE / 2;
  const y = (s.fromY + (s.py - s.fromY) * ease) * TILE + TILE / 2;
  ctx.save();
  if (s.hurtTimer > 0 && Math.floor(s.t * 20) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.translate(x, y);

  const light = ctx.createRadialGradient(0, 0, 4, 0, 0, 120);
  light.addColorStop(0, "rgba(253, 224, 71, 0.12)");
  light.addColorStop(1, "rgba(253, 224, 71, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(-120, -120, 240, 240);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, 12, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // cloak
  const cloak = ctx.createLinearGradient(-10, -4, 10, 13);
  cloak.addColorStop(0, "#2563eb");
  cloak.addColorStop(1, "#1e3a8a");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-10, 12);
  ctx.lineTo(-7, -3);
  ctx.lineTo(7, -3);
  ctx.lineTo(10, 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(-7, 2, 14, 2);

  // head
  ctx.fillStyle = "#fcd3b0";
  circle(ctx, 0, -8, 7);
  ctx.fill();
  ctx.fillStyle = "#92400e";
  ctx.beginPath();
  ctx.arc(0, -9, 7.5, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#1f2937";
  const ex = s.facingX * 1.5;
  circle(ctx, -2.5 + ex, -7 + s.facingY, 1.2);
  ctx.fill();
  circle(ctx, 2.5 + ex, -7 + s.facingY, 1.2);
  ctx.fill();

  // sword
  const angle = Math.atan2(s.facingY, s.facingX);
  ctx.save();
  ctx.rotate(angle + (s.attackFlash > 0 ? -0.8 + (0.18 - s.attackFlash) * 8 : 0.35));
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(6, -1.5, 17, 3);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(6, -1.5, 17, 1);
  ctx.fillStyle = "#a16207";
  ctx.fillRect(5, -4, 2.5, 8);
  ctx.restore();

  if (s.attackFlash > 0) {
    ctx.strokeStyle = `rgba(254, 243, 199, ${s.attackFlash / 0.18})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 25, angle - 1.1, angle + 1.1);
    ctx.stroke();
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 10, (Math.random() - 0.5) * s.shake * 10);
  ctx.fillStyle = "#0b0d14";
  ctx.fillRect(0, 0, W, H);
  // Faint stone texture keeps unexplored darkness from looking like an empty screen.
  ctx.fillStyle = "rgba(255,255,255,0.018)";
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      ctx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
    }
  }

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!s.seen[idx(x, y)]) continue;
      drawTile(ctx, s, x, y, s.map[idx(x, y)]);
    }
  }

  for (const item of s.items) {
    if (item.taken || !s.seen[idx(item.x, item.y)]) continue;
    if (Math.hypot(item.x - s.px, item.y - s.py) > 8) {
      ctx.globalAlpha = 0.45;
    }
    drawItem(ctx, item, s.t);
    ctx.globalAlpha = 1;
  }

  for (const e of s.enemies) {
    if (!e.alive || !s.seen[idx(e.x, e.y)]) continue;
    if (Math.hypot(e.x - s.px, e.y - s.py) > 8) continue;
    drawEnemy(ctx, e, s.t);
  }

  drawPlayer(ctx, s);

  // darkness outside explored area is already black; dim distant explored tiles
  const px = s.px * TILE + TILE / 2;
  const py = s.py * TILE + TILE / 2;
  const shade = ctx.createRadialGradient(px, py, 150, px, py, 420);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.65, "rgba(0,0,0,0.18)");
  shade.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();

  // status panel
  ctx.fillStyle = "rgba(5, 7, 12, 0.78)";
  roundRect(ctx, 10, 10, 330, 40, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.stroke();
  const theme = FLOOR_THEMES[s.floor - 1];
  drawLabel(ctx, `Floor ${s.floor}/${FLOORS} · ${FLOOR_NAMES[s.floor - 1]}`, 22, 30, 14, theme.accent, "left");
  for (let i = 0; i < MAX_HP; i++) {
    const hx = 232 + i * 9.5;
    ctx.fillStyle = i < s.hp ? "#ef4444" : "rgba(255,255,255,0.15)";
    circle(ctx, hx, 30, 3.8);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(5, 7, 12, 0.78)";
  roundRect(ctx, W - 250, 10, 240, 40, 10);
  ctx.fill();
  ctx.stroke();
  drawLabel(ctx, `Keys ${s.keys}`, W - 236, 30, 14, "#fde047", "left");
  drawLabel(ctx, `Treasure ${s.treasure}`, W - 160, 30, 14, "#67e8f9", "left");

  const goal =
    s.floor < FLOORS
      ? s.keys > 0 || !s.map.includes(DOOR)
        ? "Find the stairs down"
        : "Find the key, unlock the door, reach the stairs"
      : s.bossDefeated
        ? "Claim the ancient relic"
        : "Defeat the guardian, then claim the relic";
  ctx.fillStyle = "rgba(5, 7, 12, 0.7)";
  roundRect(ctx, W / 2 - 190, H - 40, 380, 30, 10);
  ctx.fill();
  drawLabel(ctx, goal, W / 2, H - 25, 14, "#f5f0e6");

  if (s.bannerTimer > 0 && s.banner) {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 1.5);
    ctx.fillStyle = "rgba(10, 8, 20, 0.82)";
    roundRect(ctx, W / 2 - 220, 92, 440, 52, 14);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawLabel(ctx, s.banner, W / 2, 118, 22, "#faf5ff");
    ctx.globalAlpha = 1;
  }
}

export const relicDepths: VideoDefinition<State> = {
  slug: "relic-depths",
  width: W,
  height: H,
  hint: "Move with the arrow keys or WASD. Press Space to swing your sword, or walk into an enemy to strike it. Collect keys to open locked doors, avoid spikes and lava, and descend the stairs.",
  startLabel: "Click or press Space to descend",
  touchButtons: [
    { label: "↑", key: "up", hold: true },
    { label: "←", key: "left", hold: true },
    { label: "↓", key: "down", hold: true },
    { label: "→", key: "right", hold: true },
    { label: "Attack", key: "space" },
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
      title: s.status === "over" ? "Lost in the depths" : s.status === "won" ? "Relic recovered" : "Relic Depths",
      stats: [
        { label: "Floor", value: `${s.floor}/${FLOORS}` },
        { label: "Health", value: `${s.hp}/${MAX_HP}` },
        { label: "Keys", value: String(s.keys) },
        { label: "Treasure", value: String(s.treasure) },
      ],
      message: `${s.kills} enemies defeated • ${s.treasure} treasures`,
      summary: `Relic Depths • ${s.status === "won" ? "relic recovered" : `fell on floor ${s.floor}`} • ${s.score.toLocaleString()} pts • ${s.kills} defeated`,
    };
  },
};
