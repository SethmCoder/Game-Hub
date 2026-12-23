import {
  addPopup,
  burst,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 920;
const H = 640;
const TILE = 40;
const OX = 60;
const OY = 88;
const VAULTS = 3;

interface Guard {
  x: number;
  y: number;
  dir: number;
  path: { x: number; y: number }[];
  step: number;
  pause: number;
}

interface State {
  status: VideoStatus;
  vault: number;
  score: number;
  lives: number;
  rows: string[];
  px: number;
  py: number;
  relic: boolean;
  guards: Guard[];
  alert: number;
  invuln: number;
  moveWait: number;
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
}

const MAPS: { name: string; rows: string[]; guards: { x: number; y: number; path: { x: number; y: number }[] }[] }[] = [
  {
    name: "Coin Room",
    rows: [
      "####################",
      "#P....#........#...#",
      "#.##..#..####..#.#.#",
      "#.....#........#.#.#",
      "#.#####.###.####.#.#",
      "#.......#........#.#",
      "#.#####.#.######.#.#",
      "#.#...#.#......#...#",
      "#.#.#.#.######.###.#",
      "#...#..........R.E.#",
      "####################",
    ],
    guards: [
      { x: 8, y: 5, path: [{ x: 8, y: 5 }, { x: 14, y: 5 }] },
      { x: 6, y: 9, path: [{ x: 4, y: 9 }, { x: 12, y: 9 }] },
    ],
  },
  {
    name: "Ledger Hall",
    rows: [
      "######################",
      "#P.....#........#....#",
      "#.###..#.######.#.##.#",
      "#...#..#......#.#....#",
      "###.#.######..#.####.#",
      "#...#.........#......#",
      "#.#####.#####.######.#",
      "#.#...#.....#......#.#",
      "#.#.#.#####.#.####.#.#",
      "#...#.......#...R..E.#",
      "######################",
    ],
    guards: [
      { x: 10, y: 5, path: [{ x: 6, y: 5 }, { x: 14, y: 5 }] },
      { x: 8, y: 7, path: [{ x: 8, y: 7 }, { x: 8, y: 9 }] },
      { x: 16, y: 3, path: [{ x: 16, y: 3 }, { x: 16, y: 7 }] },
    ],
  },
  {
    name: "Inner Vault",
    rows: [
      "########################",
      "#P....#..........#.....#",
      "#.##..#.########.#.###.#",
      "#.....#.#......#.#.....#",
      "#.#####.#.####.#.#####.#",
      "#.......#.#..#.#.......#",
      "#.#######.#..#.#######.#",
      "#.........#..#.........#",
      "#.#######.####.#######.#",
      "#........R............E#",
      "########################",
    ],
    guards: [
      { x: 10, y: 5, path: [{ x: 10, y: 5 }, { x: 10, y: 7 }] },
      { x: 4, y: 9, path: [{ x: 2, y: 9 }, { x: 10, y: 9 }] },
      { x: 16, y: 9, path: [{ x: 14, y: 9 }, { x: 20, y: 9 }] },
      { x: 18, y: 3, path: [{ x: 18, y: 1 }, { x: 18, y: 5 }] },
    ],
  },
];

function loadVault(s: State, vault: number): void {
  const map = MAPS[vault - 1];
  s.vault = vault;
  s.rows = map.rows.slice();
  s.relic = false;
  s.alert = 0;
  s.invuln = 1;
  s.moveWait = 0;
  s.guards = map.guards.map((g) => ({ x: g.x, y: g.y, dir: 0, path: g.path, step: 1, pause: 0 }));
  for (let y = 0; y < s.rows.length; y++) {
    const x = s.rows[y].indexOf("P");
    if (x >= 0) {
      s.px = x;
      s.py = y;
    }
  }
  s.banner = map.name;
  s.bannerT = 1.2;
}

function create(): State {
  const s: State = {
    status: "ready",
    vault: 1,
    score: 0,
    lives: 3,
    rows: [],
    px: 1,
    py: 1,
    relic: false,
    guards: [],
    alert: 0,
    invuln: 0,
    moveWait: 0,
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
  };
  loadVault(s, 1);
  return s;
}

function wall(s: State, x: number, y: number): boolean {
  if (y < 0 || y >= s.rows.length || x < 0 || x >= s.rows[0].length) return true;
  return s.rows[y][x] === "#";
}

function seen(s: State, gx: number, gy: number, dir: number): boolean {
  const dx = dir === 0 ? 1 : dir === 2 ? -1 : 0;
  const dy = dir === 1 ? 1 : dir === 3 ? -1 : 0;
  for (let i = 1; i <= 5; i++) {
    const x = gx + dx * i;
    const y = gy + dy * i;
    if (wall(s, x, y)) return false;
    if (x === s.px && y === s.py) return true;
  }
  return false;
}

function caught(s: State): void {
  if (s.invuln > 0) return;
  s.lives -= 1;
  addPopup(s.popups, OX + s.px * TILE, OY + s.py * TILE, "Spotted", "#fca5a5");
  if (s.lives <= 0) {
    s.status = "over";
    s.banner = "Vault sealed";
    s.bannerT = 99;
    return;
  }
  loadVault(s, s.vault);
  s.invuln = 1.2;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean }, dt: number): void {
  if (s.status !== "playing") return;
  s.bannerT = Math.max(0, s.bannerT - dt);
  s.invuln = Math.max(0, s.invuln - dt);
  s.moveWait = Math.max(0, s.moveWait - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);

  let dx = 0;
  let dy = 0;
  if (s.moveWait <= 0) {
    if (input.down("left") || input.down("a")) dx = -1;
    else if (input.down("right") || input.down("d")) dx = 1;
    else if (input.down("up") || input.down("w")) dy = -1;
    else if (input.down("down") || input.down("s")) dy = 1;
  }
  if (dx || dy) s.moveWait = 0.14;
  if ((dx || dy) && !wall(s, s.px + dx, s.py + dy)) {
    s.px += dx;
    s.py += dy;
    const mark = s.rows[s.py][s.px];
    if (mark === "R" && !s.relic) {
      s.relic = true;
      s.score += 400;
      burst(s.particles, OX + s.px * TILE + 20, OY + s.py * TILE + 20, "#fde68a", 14, 150);
      addPopup(s.popups, OX + s.px * TILE + 20, OY + s.py * TILE, "Relic", "#fde68a");
    }
    if (mark === "E") {
      if (!s.relic) addPopup(s.popups, OX + s.px * TILE, OY + s.py * TILE - 12, "Need the relic", "#fca5a5");
      else {
        s.score += 250 + s.lives * 80;
        if (s.vault >= VAULTS) {
          s.status = "won";
          s.banner = "Vaults cleared";
          s.bannerT = 99;
        } else loadVault(s, s.vault + 1);
        return;
      }
    }
  }

  for (const guard of s.guards) {
    guard.pause -= dt;
    if (guard.pause <= 0) {
      const target = guard.path[guard.step];
      const sx = Math.sign(target.x - guard.x);
      const sy = Math.sign(target.y - guard.y);
      if (sx || sy) {
        if (sx) guard.dir = sx > 0 ? 0 : 2;
        else guard.dir = sy > 0 ? 1 : 3;
        if (!wall(s, guard.x + sx, guard.y + sy)) {
          guard.x += sx;
          guard.y += sy;
        }
        guard.pause = 0.28;
      } else {
        guard.step = (guard.step + 1) % guard.path.length;
        guard.pause = 0.45;
      }
    }
    if (guard.x === s.px && guard.y === s.py) caught(s);
    if (seen(s, guard.x, guard.y, guard.dir)) {
      s.alert += dt;
      if (s.alert > 0.35) caught(s);
    }
  }
  if (!s.guards.some((g) => seen(s, g.x, g.y, g.dir))) s.alert = Math.max(0, s.alert - dt * 1.6);
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#1c1917"],
    [1, "#0c0a09"],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (let y = 0; y < s.rows.length; y++) {
    for (let x = 0; x < s.rows[y].length; x++) {
      const px = OX + x * TILE;
      const py = OY + y * TILE;
      const mark = s.rows[y][x];
      ctx.fillStyle = mark === "#" ? "#44403c" : "#292524";
      ctx.fillRect(px, py, TILE - 1, TILE - 1);
      if (mark === "R" && !s.relic) {
        ctx.fillStyle = "#f0c14b";
        roundRect(ctx, px + 10, py + 12, 20, 16, 4);
        ctx.fill();
      }
      if (mark === "E") {
        ctx.fillStyle = s.relic ? "#166534" : "#7f1d1d";
        roundRect(ctx, px + 8, py + 8, 24, 24, 4);
        ctx.fill();
      }
    }
  }

  for (const guard of s.guards) {
    const dx = guard.dir === 0 ? 1 : guard.dir === 2 ? -1 : 0;
    const dy = guard.dir === 1 ? 1 : guard.dir === 3 ? -1 : 0;
    ctx.fillStyle = "rgba(248, 113, 113, 0.16)";
    ctx.beginPath();
    ctx.moveTo(OX + guard.x * TILE + 20, OY + guard.y * TILE + 20);
    ctx.lineTo(OX + (guard.x + dx * 5) * TILE + 20 - dy * 28, OY + (guard.y + dy * 5) * TILE + 20 + dx * 28);
    ctx.lineTo(OX + (guard.x + dx * 5) * TILE + 20 + dy * 28, OY + (guard.y + dy * 5) * TILE + 20 - dx * 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f87171";
    roundRect(ctx, OX + guard.x * TILE + 8, OY + guard.y * TILE + 8, 24, 24, 6);
    ctx.fill();
  }

  ctx.fillStyle = s.invuln > 0 ? "#fde68a" : "#f8fafc";
  roundRect(ctx, OX + s.px * TILE + 9, OY + s.py * TILE + 8, 22, 24, 6);
  ctx.fill();

  drawLabel(ctx, MAPS[s.vault - 1].name, 28, 36, 22, "#f5f0e6", "left");
  drawLabel(ctx, s.relic ? "Relic secured" : "Find the relic", W - 28, 36, 16, s.relic ? "#86efac" : "#fde68a", "right");
  if (s.alert > 0) drawLabel(ctx, "Seen", W / 2, 36, 16, "#fca5a5");
  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(12,10,9,0.8)";
    roundRect(ctx, W / 2 - 140, 58, 280, 32, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 74, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  void clamp;
}

export const vaultRun: VideoDefinition<State> = {
  slug: "vault-run",
  width: W,
  height: H,
  hint: "Move with the arrow keys or WASD. Stay out of the red sight lines. Take the relic, then reach the green exit. Being seen costs a life.",
  startLabel: "Click or press Space to enter the vault",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Vaults cleared" : s.status === "over" ? "Vault sealed" : "Vault Run",
      message: s.relic ? "Reach the exit" : "Find the relic",
      stats: [
        { label: "Vault", value: `${s.vault}/${VAULTS}` },
        { label: "Relic", value: s.relic ? "Yes" : "No" },
        { label: "Lives", value: String(s.lives) },
      ],
    };
  },
};
