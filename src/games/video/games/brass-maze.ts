import {
  addPopup,
  burst,
  circle,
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

const W = 860;
const H = 700;
const CABINETS = 3;
const CELL = 42;

interface Cabinet {
  name: string;
  time: number;
  rows: string[];
}

interface State {
  status: VideoStatus;
  cabinet: number;
  score: number;
  lives: number;
  time: number;
  keys: number;
  keysNeeded: number;
  ballX: number;
  ballY: number;
  vx: number;
  vy: number;
  tiltX: number;
  tiltY: number;
  rows: string[];
  collected: string[];
  banner: string;
  bannerT: number;
  particles: Particle[];
  popups: Popup[];
  originX: number;
  originY: number;
}

const CABINET_SPECS: Cabinet[] = [
  {
    name: "Brass Tray",
    time: 48,
    rows: [
      "#############",
      "#S..........#",
      "#.###.###.#.#",
      "#...#...#.#.#",
      "###.#.#.#.#.#",
      "#...#.#...#K#",
      "#.###.#####.#",
      "#.....#....E#",
      "#############",
    ],
  },
  {
    name: "Card Room Maze",
    time: 52,
    rows: [
      "###############",
      "#S....#.......#",
      "#.##.##.###.#.#",
      "#....#......#.#",
      "####.#.####.#.#",
      "#K...#.#......#",
      "#.####.#.####.#",
      "#......#...KE.#",
      "###############",
    ],
  },
  {
    name: "High Table",
    time: 56,
    rows: [
      "#################",
      "#S..#.....#....K#",
      "#.#.#.###.#.###.#",
      "#.#...#.#.#...#.#",
      "#.###.#.#.###.#.#",
      "#.....#.#.....#.#",
      "#.#####.#####.#.#",
      "#K....#.......#E#",
      "#################",
    ],
  },
];

function findCell(rows: string[], mark: string): { x: number; y: number } {
  for (let y = 0; y < rows.length; y++) {
    const x = rows[y].indexOf(mark);
    if (x >= 0) return { x, y };
  }
  return { x: 1, y: 1 };
}

function loadCabinet(s: State, cabinet: number): void {
  const spec = CABINET_SPECS[cabinet - 1];
  s.cabinet = cabinet;
  s.time = spec.time;
  s.rows = spec.rows.map((row) => row);
  s.keysNeeded = spec.rows.join("").split("K").length - 1;
  s.keys = 0;
  s.collected = [];
  const start = findCell(s.rows, "S");
  s.originX = (W - spec.rows[0].length * CELL) / 2;
  s.originY = 118;
  s.ballX = s.originX + start.x * CELL + CELL / 2;
  s.ballY = s.originY + start.y * CELL + CELL / 2;
  s.vx = 0;
  s.vy = 0;
  s.tiltX = 0;
  s.tiltY = 0;
  s.banner = spec.name;
  s.bannerT = 1.3;
}

function create(): State {
  const s: State = {
    status: "ready",
    cabinet: 1,
    score: 0,
    lives: 3,
    time: 0,
    keys: 0,
    keysNeeded: 0,
    ballX: 0,
    ballY: 0,
    vx: 0,
    vy: 0,
    tiltX: 0,
    tiltY: 0,
    rows: [],
    collected: [],
    banner: "",
    bannerT: 0,
    particles: [],
    popups: [],
    originX: 0,
    originY: 0,
  };
  loadCabinet(s, 1);
  return s;
}

function cellAt(s: State, x: number, y: number): string {
  const cx = Math.floor((x - s.originX) / CELL);
  const cy = Math.floor((y - s.originY) / CELL);
  if (cy < 0 || cy >= s.rows.length || cx < 0 || cx >= s.rows[0].length) return "#";
  const mark = s.rows[cy][cx];
  if (mark === "K" && s.collected.includes(`${cx},${cy}`)) return ".";
  return mark;
}

function solid(mark: string): boolean {
  return mark === "#";
}

function resetBall(s: State): void {
  const start = findCell(s.rows, "S");
  s.ballX = s.originX + start.x * CELL + CELL / 2;
  s.ballY = s.originY + start.y * CELL + CELL / 2;
  s.vx = 0;
  s.vy = 0;
}

function loseLife(s: State, reason: string): void {
  s.lives -= 1;
  addPopup(s.popups, s.ballX, s.ballY - 18, reason, "#fca5a5");
  if (s.lives <= 0) {
    s.status = "over";
    s.banner = "Maze lost";
    s.bannerT = 99;
    return;
  }
  resetBall(s);
}

function update(s: State, input: { down: (k: string) => boolean; pointer: { x: number; y: number; moved?: boolean } }, dt: number): void {
  if (s.status !== "playing") return;
  s.bannerT = Math.max(0, s.bannerT - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.time -= dt;
  if (s.time <= 0) {
    loseLife(s, "Time");
    if (s.status === "playing") s.time = CABINET_SPECS[s.cabinet - 1].time;
    return;
  }

  let tx = 0;
  let ty = 0;
  if (input.down("left") || input.down("a")) tx -= 1;
  if (input.down("right") || input.down("d")) tx += 1;
  if (input.down("up") || input.down("w")) ty -= 1;
  if (input.down("down") || input.down("s")) ty += 1;
  if (input.pointer.moved && input.pointer.x > 0) {
    tx += clamp((input.pointer.x - W / 2) / 220, -1, 1);
    ty += clamp((input.pointer.y - H / 2) / 180, -1, 1);
  }
  s.tiltX += (clamp(tx, -1, 1) - s.tiltX) * Math.min(1, dt * 8);
  s.tiltY += (clamp(ty, -1, 1) - s.tiltY) * Math.min(1, dt * 8);

  s.vx += s.tiltX * 520 * dt;
  s.vy += s.tiltY * 520 * dt;
  s.vx *= 0.985;
  s.vy *= 0.985;

  const nextX = s.ballX + s.vx * dt;
  const nextY = s.ballY + s.vy * dt;
  if (!solid(cellAt(s, nextX, s.ballY))) s.ballX = nextX;
  else s.vx *= -0.25;
  if (!solid(cellAt(s, s.ballX, nextY))) s.ballY = nextY;
  else s.vy *= -0.25;

  const mark = cellAt(s, s.ballX, s.ballY);
  const cx = Math.floor((s.ballX - s.originX) / CELL);
  const cy = Math.floor((s.ballY - s.originY) / CELL);
  if (mark === "K") {
    const id = `${cx},${cy}`;
    if (!s.collected.includes(id)) {
      s.collected.push(id);
      s.keys += 1;
      s.score += 150;
      burst(s.particles, s.ballX, s.ballY, "#fde68a", 12, 140);
      addPopup(s.popups, s.ballX, s.ballY - 16, "Key", "#fde68a");
    }
  }
  if (mark === "O") {
    loseLife(s, "Pit");
    return;
  }
  if (mark === "E") {
    if (s.keys < s.keysNeeded) {
      addPopup(s.popups, s.ballX, s.ballY - 16, "Need keys", "#fca5a5");
    } else {
      s.score += Math.round(s.time) * 10 + s.lives * 80;
      if (s.cabinet >= CABINETS) {
        s.status = "won";
        s.banner = "All cabinets cleared";
        s.bannerT = 99;
      } else {
        loadCabinet(s, s.cabinet + 1);
      }
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#2a1c12"],
    [1, "#120c08"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(W / 2, H / 2 + 20);
  ctx.rotate(s.tiltX * 0.04);
  ctx.translate(-W / 2, -(H / 2 + 20));

  for (let y = 0; y < s.rows.length; y++) {
    for (let x = 0; x < s.rows[y].length; x++) {
      const px = s.originX + x * CELL;
      const py = s.originY + y * CELL;
      const mark = s.rows[y][x] === "K" && s.collected.includes(`${x},${y}`) ? "." : s.rows[y][x];
      if (mark === "#") {
        ctx.fillStyle = "#6b4428";
        roundRect(ctx, px + 1, py + 1, CELL - 2, CELL - 2, 6);
        ctx.fill();
        ctx.fillStyle = "#8a5a32";
        ctx.fillRect(px + 4, py + 4, CELL - 10, 4);
      } else {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#d7b27a" : "#c9a36c";
        ctx.fillRect(px, py, CELL, CELL);
        if (mark === "K") {
          ctx.fillStyle = "#f0c14b";
          circle(ctx, px + CELL / 2, py + CELL / 2, 8);
          ctx.fill();
        } else if (mark === "E") {
          ctx.fillStyle = s.keys >= s.keysNeeded ? "#166534" : "#7f1d1d";
          roundRect(ctx, px + 8, py + 8, CELL - 16, CELL - 16, 6);
          ctx.fill();
        } else if (mark === "S") {
          ctx.strokeStyle = "rgba(90, 50, 20, 0.45)";
          ctx.strokeRect(px + 10, py + 10, CELL - 20, CELL - 20);
        }
      }
    }
  }

  const g = ctx.createRadialGradient(s.ballX - 4, s.ballY - 4, 2, s.ballX, s.ballY, 11);
  g.addColorStop(0, "#fff7ed");
  g.addColorStop(0.45, "#e2b85e");
  g.addColorStop(1, "#7c4a16");
  ctx.fillStyle = g;
  circle(ctx, s.ballX, s.ballY, 11);
  ctx.fill();
  ctx.restore();

  drawLabel(ctx, CABINET_SPECS[s.cabinet - 1].name, 28, 36, 22, "#f6e7c1", "left");
  drawLabel(ctx, `Keys ${s.keys}/${s.keysNeeded}`, W - 28, 36, 16, "#fde68a", "right");
  drawLabel(ctx, `${Math.ceil(Math.max(0, s.time))}s`, W / 2, 36, 18, "#f8fafc");

  if (s.bannerT > 0) {
    ctx.fillStyle = "rgba(12, 8, 6, 0.78)";
    roundRect(ctx, W / 2 - 160, 64, 320, 36, 10);
    ctx.fill();
    drawLabel(ctx, s.banner, W / 2, 82, 16, "#fde68a");
  }
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const brassMaze: VideoDefinition<State> = {
  slug: "brass-maze",
  width: W,
  height: H,
  hint: "Tilt the cabinet with the arrow keys, WASD, or by moving the pointer. Collect every key, then roll into the green exit before time runs out. You have three lives.",
  startLabel: "Click or press Space to tilt the cabinet",
  touchButtons: [
    { label: "←", key: "left", hold: true },
    { label: "↑", key: "up", hold: true },
    { label: "↓", key: "down", hold: true },
    { label: "→", key: "right", hold: true },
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
      title: s.status === "won" ? "Cabinets cleared" : s.status === "over" ? "Maze lost" : "Brass Maze",
      message: s.bannerT > 0 ? s.banner : `${s.keys}/${s.keysNeeded} keys`,
      stats: [
        { label: "Cabinet", value: `${s.cabinet}/${CABINETS}` },
        { label: "Keys", value: `${s.keys}/${s.keysNeeded}` },
        { label: "Lives", value: String(s.lives) },
        { label: "Time", value: `${Math.ceil(Math.max(0, s.time))}s` },
      ],
    };
  },
};
