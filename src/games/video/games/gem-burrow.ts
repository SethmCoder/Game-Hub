import {
  addPopup,
  burst,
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

const W = 900;
const H = 680;
const COLS = 18;
const ROWS = 12;
const TILE = 36;
const OX = 126;
const OY = 110;
const PLOTS = 4;

type Cell = "dirt" | "open" | "rock" | "gem" | "hard";

interface Enemy {
  x: number;
  y: number;
  dir: number;
  wait: number;
}

interface State {
  status: VideoStatus;
  plot: number;
  score: number;
  lives: number;
  grid: Cell[][];
  gems: number;
  px: number;
  py: number;
  dir: number;
  pump: number;
  moveWait: number;
  enemies: Enemy[];
  falling: { x: number; y: number; vy: number }[];
  invuln: number;
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
}

const LAYOUTS: string[][] = [
  [
    "##################",
    "#P...............#",
    "#.###.#####.###..#",
    "#...#...G...#....#",
    "###.#.#####.#.##.#",
    "#...#...R...#....#",
    "#.#####.#.#####..#",
    "#G......#......G.#",
    "#.#####.#.######.#",
    "#.......#........#",
    "#..R..........R..#",
    "##################",
  ],
  [
    "##################",
    "#P..R..........G.#",
    "#.#####.#####.##.#",
    "#.....#.#...#....#",
    "#.###.#.#.#.####.#",
    "#.#G....#.#....R.#",
    "#.#.#####.####.#.#",
    "#.#........G...#.#",
    "#.######.#####.#.#",
    "#R.............#.#",
    "#..G...........#.#",
    "##################",
  ],
  [
    "##################",
    "#P...............#",
    "#.##.###.###.##..#",
    "#G.#...#...#..G..#",
    "#..#.#.#.#.#.##..#",
    "#.##.#R#.#.#.....#",
    "#....#.#.#.####..#",
    "#.####.#.#....G..#",
    "#......#.###.##..#",
    "#.######...#...R.#",
    "#G.........#..G..#",
    "##################",
  ],
  [
    "##################",
    "#P....R.......G..#",
    "#.###.###.###.##.#",
    "#.#G#...#...#....#",
    "#.#.#.#.#.#.####.#",
    "#...#.#R#.#....#.#",
    "###.#.###.####.#.#",
    "#G..#.....#....#.#",
    "#.#######.#.####.#",
    "#.........#...G..#",
    "#..R..........R..#",
    "##################",
  ],
];

function parse(plot: number): { grid: Cell[][]; px: number; py: number; gems: number } {
  const rows = LAYOUTS[plot - 1];
  const grid: Cell[][] = [];
  let px = 1;
  let py = 1;
  let gems = 0;
  for (let y = 0; y < ROWS; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < COLS; x++) {
      const ch = rows[y][x];
      if (ch === "#") row.push("hard");
      else if (ch === "R") row.push("rock");
      else if (ch === "G") {
        row.push("gem");
        gems += 1;
      } else if (ch === "P") {
        row.push("open");
        px = x;
        py = y;
      } else row.push("dirt");
    }
    grid.push(row);
  }
  return { grid, px, py, gems };
}

function loadPlot(s: State, plot: number): void {
  const parsed = parse(plot);
  s.plot = plot;
  s.grid = parsed.grid;
  s.px = parsed.px;
  s.py = parsed.py;
  s.gems = parsed.gems;
  s.dir = 1;
  s.pump = 0;
  s.moveWait = 0;
  s.enemies = [
    { x: COLS - 3, y: ROWS - 2, dir: -1, wait: 0 },
    { x: COLS - 4, y: 3, dir: -1, wait: 0.4 },
  ];
  if (plot >= 3) s.enemies.push({ x: 8, y: ROWS - 2, dir: 1, wait: 0.8 });
  s.falling = [];
  s.invuln = 1;
  s.banner = `Plot ${plot}`;
  s.bannerT = 1.2;
}

function create(): State {
  const s: State = {
    status: "ready",
    plot: 1,
    score: 0,
    lives: 3,
    grid: [],
    gems: 0,
    px: 1,
    py: 1,
    dir: 1,
    pump: 0,
    moveWait: 0,
    enemies: [],
    falling: [],
    invuln: 0,
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
  };
  loadPlot(s, 1);
  return s;
}

function walkable(cell: Cell): boolean {
  return cell === "open" || cell === "dirt" || cell === "gem";
}

function hurt(s: State): void {
  if (s.invuln > 0) return;
  s.lives -= 1;
  s.invuln = 1.4;
  addPopup(s.popups, OX + s.px * TILE, OY + s.py * TILE, "Caught", "#fca5a5");
  if (s.lives <= 0) {
    s.status = "over";
    s.banner = "Burrow lost";
    s.bannerT = 99;
    return;
  }
  const parsed = parse(s.plot);
  s.px = parsed.px;
  s.py = parsed.py;
}

function update(s: State, input: { down: (k: string) => boolean; pressed: (k: string) => boolean }, dt: number): void {
  if (s.status !== "playing") return;
  s.bannerT = Math.max(0, s.bannerT - dt);
  s.invuln = Math.max(0, s.invuln - dt);
  s.pump = Math.max(0, s.pump - dt);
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
  if (dx || dy) {
    s.moveWait = 0.12;
    if (dx) s.dir = dx;
    const nx = s.px + dx;
    const ny = s.py + dy;
    if (ny >= 0 && ny < ROWS && nx >= 0 && nx < COLS && walkable(s.grid[ny][nx])) {
      s.px = nx;
      s.py = ny;
      const cell = s.grid[ny][nx];
      if (cell === "dirt") {
        s.grid[ny][nx] = "open";
        s.score += 5;
      } else if (cell === "gem") {
        s.grid[ny][nx] = "open";
        s.gems -= 1;
        s.score += 120;
        burst(s.particles, OX + nx * TILE + 18, OY + ny * TILE + 18, "#67e8f9", 12, 140);
        addPopup(s.popups, OX + nx * TILE + 18, OY + ny * TILE, "Gem", "#a5f3fc");
      }
    }
  }

  if (input.pressed("space")) s.pump = 0.28;

  for (const rock of s.falling) rock.vy += 420 * dt;
  for (let i = s.falling.length - 1; i >= 0; i--) {
    const rock = s.falling[i];
    rock.y += rock.vy * dt;
    const tileY = Math.floor(rock.y / TILE);
    if (tileY >= ROWS - 1 || s.grid[Math.min(ROWS - 1, tileY + 1)][rock.x] === "hard" || s.grid[Math.min(ROWS - 1, tileY + 1)][rock.x] === "rock") {
      s.grid[Math.min(ROWS - 2, tileY)][rock.x] = "rock";
      for (const enemy of s.enemies) {
        if (enemy.x === rock.x && Math.abs(enemy.y - tileY) <= 1) {
          enemy.x = -9;
          s.score += 200;
          addPopup(s.popups, OX + rock.x * TILE, OY + tileY * TILE, "Crushed", "#fde68a");
        }
      }
      if (s.px === rock.x && Math.abs(s.py - tileY) <= 1) hurt(s);
      s.falling.splice(i, 1);
    }
  }

  for (let y = 1; y < ROWS - 1; y++) {
    for (let x = 1; x < COLS - 1; x++) {
      if (s.grid[y][x] !== "rock") continue;
      if (s.grid[y + 1][x] === "open" && !s.falling.some((rock) => rock.x === x && Math.round(rock.y / TILE) === y)) {
        s.grid[y][x] = "open";
        s.falling.push({ x, y: y * TILE, vy: 0 });
      }
    }
  }

  for (const enemy of s.enemies) {
    if (enemy.x < 0) continue;
    enemy.wait -= dt;
    if (enemy.wait > 0) continue;
    enemy.wait = 0.28;
    const dirs = [
      [enemy.dir, 0],
      [0, 1],
      [0, -1],
      [-enemy.dir, 0],
    ];
    let moved = false;
    for (const [ex, ey] of dirs) {
      const nx = enemy.x + ex;
      const ny = enemy.y + ey;
      if (nx <= 0 || ny <= 0 || nx >= COLS - 1 || ny >= ROWS - 1) continue;
      const cell = s.grid[ny][nx];
      if (cell === "open" || cell === "dirt" || cell === "gem") {
        enemy.x = nx;
        enemy.y = ny;
        if (ex) enemy.dir = ex;
        moved = true;
        break;
      }
    }
    if (!moved) enemy.dir *= -1;
    if (enemy.x === s.px && enemy.y === s.py) hurt(s);
    if (s.pump > 0 && enemy.y === s.py && Math.sign(enemy.x - s.px) === s.dir && Math.abs(enemy.x - s.px) <= 2) {
      enemy.x = -9;
      s.score += 150;
      addPopup(s.popups, OX + s.px * TILE, OY + s.py * TILE - 10, "Pumped", "#fde68a");
    }
  }

  if (s.gems <= 0) {
    s.score += s.lives * 100;
    if (s.plot >= PLOTS) {
      s.status = "won";
      s.banner = "All plots cleared";
      s.bannerT = 99;
    } else loadPlot(s, s.plot + 1);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#3f2a1c"],
    [1, "#1a100c"],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = OX + x * TILE;
      const py = OY + y * TILE;
      const cell = s.grid[y][x];
      if (cell === "hard") ctx.fillStyle = "#5c4030";
      else if (cell === "dirt") ctx.fillStyle = "#8a5a32";
      else if (cell === "rock") ctx.fillStyle = "#78716c";
      else if (cell === "gem") ctx.fillStyle = "#6b4426";
      else ctx.fillStyle = "#2a1c14";
      ctx.fillRect(px, py, TILE - 1, TILE - 1);
      if (cell === "gem") {
        ctx.fillStyle = "#67e8f9";
        ctx.beginPath();
        ctx.moveTo(px + 18, py + 8);
        ctx.lineTo(px + 28, py + 18);
        ctx.lineTo(px + 18, py + 28);
        ctx.lineTo(px + 8, py + 18);
        ctx.fill();
      }
      if (cell === "rock") {
        ctx.fillStyle = "#a8a29e";
        roundRect(ctx, px + 6, py + 8, 24, 20, 6);
        ctx.fill();
      }
    }
  }

  for (const rock of s.falling) {
    ctx.fillStyle = "#d6d3d1";
    roundRect(ctx, OX + rock.x * TILE + 6, OY + rock.y + 6, 24, 20, 6);
    ctx.fill();
  }

  for (const enemy of s.enemies) {
    if (enemy.x < 0) continue;
    ctx.fillStyle = "#f97316";
    roundRect(ctx, OX + enemy.x * TILE + 6, OY + enemy.y * TILE + 8, 24, 20, 8);
    ctx.fill();
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(OX + enemy.x * TILE + 12, OY + enemy.y * TILE + 14, 4, 4);
    ctx.fillRect(OX + enemy.x * TILE + 22, OY + enemy.y * TILE + 14, 4, 4);
  }

  if (s.invuln <= 0 || Math.floor(s.invuln * 10) % 2 === 0) {
    ctx.fillStyle = "#fde68a";
    roundRect(ctx, OX + s.px * TILE + 7, OY + s.py * TILE + 7, 22, 22, 6);
    ctx.fill();
  }
  if (s.pump > 0) {
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(OX + s.px * TILE + 18, OY + s.py * TILE + 18);
    ctx.lineTo(OX + (s.px + s.dir * 2) * TILE + 18, OY + s.py * TILE + 18);
    ctx.stroke();
  }

  drawLabel(ctx, `Plot ${s.plot}/${PLOTS}`, 28, 36, 22, "#f6e7c1", "left");
  drawLabel(ctx, `Gems ${s.gems}`, W - 28, 36, 18, "#a5f3fc", "right");
  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(20,12,8,0.78)";
    roundRect(ctx, W / 2 - 140, 64, 280, 34, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 81, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const gemBurrow: VideoDefinition<State> = {
  slug: "gem-burrow",
  width: W,
  height: H,
  hint: "Dig with the arrow keys or WASD. Collect every gem. Press Space to pump a burrower in front of you, or dig under a rock so it falls.",
  startLabel: "Click or press Space to enter the burrow",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
    { label: "Pump", key: "space" },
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
      title: s.status === "won" ? "Plots cleared" : s.status === "over" ? "Burrow lost" : "Gem Burrow",
      message: s.bannerT > 0 ? s.banner : `${s.gems} gems left`,
      stats: [
        { label: "Plot", value: `${s.plot}/${PLOTS}` },
        { label: "Gems", value: String(s.gems) },
        { label: "Lives", value: String(s.lives) },
      ],
    };
  },
};
