import {
  burst,
  circle,
  clamp,
  drawParticles,
  drawPopups,
  updateParticles,
  updatePopups,
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 480;
const H = 680;
const R = 20;
const COLS = 11;
const ROWS = 16;
const ROW_H = R * Math.sqrt(3);
const TOP = 58;
const SHOOTER_Y = H - 58;
const DANGER_Y = H - 150;

const COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#a855f7", "#f97316"];
const LIGHT = ["#fecaca", "#bfdbfe", "#bbf7d0", "#fef08a", "#e9d5ff", "#fed7aa"];

type Grid = (number | null)[][];

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number;
}

interface FallingBubble {
  x: number;
  y: number;
  vy: number;
  color: number;
}

interface State {
  status: VideoStatus;
  grid: Grid;
  angle: number;
  shot: Shot | null;
  current: number;
  next: number;
  level: number;
  score: number;
  shots: number;
  shotsSinceDrop: number;
  ceiling: number;
  falling: FallingBubble[];
  particles: Particle[];
  popups: Popup[];
  t: number;
  colorsInPlay: number;
}

function cellPos(row: number, col: number, ceiling: number) {
  const offset = row % 2 === 1 ? R : 0;
  return {
    x: R + col * R * 2 + offset,
    y: TOP + ceiling + R + row * ROW_H,
  };
}

function colsInRow(row: number) {
  return row % 2 === 1 ? COLS - 1 : COLS;
}

function emptyGrid(): Grid {
  return Array.from({ length: ROWS }, (_, row) => Array<number | null>(colsInRow(row)).fill(null));
}

function neighbors(row: number, col: number): [number, number][] {
  const even = row % 2 === 0;
  const list: [number, number][] = [
    [row, col - 1],
    [row, col + 1],
    [row - 1, col],
    [row - 1, even ? col - 1 : col + 1],
    [row + 1, col],
    [row + 1, even ? col - 1 : col + 1],
  ];
  return list.filter(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c < colsInRow(r));
}

function colorsOnBoard(grid: Grid): number[] {
  const set = new Set<number>();
  for (const row of grid) for (const c of row) if (c !== null) set.add(c);
  return [...set];
}

function randomColor(grid: Grid, count: number): number {
  const present = colorsOnBoard(grid);
  if (present.length > 0) return present[Math.floor(Math.random() * present.length)];
  return Math.floor(Math.random() * count);
}

function fillLevel(level: number): { grid: Grid; colors: number } {
  const grid = emptyGrid();
  const colors = Math.min(6, 3 + Math.floor((level - 1) / 2));
  const rows = Math.min(9, 4 + level);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < colsInRow(r); c++) {
      if (level > 2 && Math.random() < 0.08) continue;
      // favor matching neighbors sometimes to create clusters
      const options: number[] = [];
      for (const [nr, nc] of neighbors(r, c)) {
        const v = grid[nr]?.[nc];
        if (v !== null && v !== undefined) options.push(v);
      }
      grid[r][c] =
        options.length && Math.random() < 0.35
          ? options[Math.floor(Math.random() * options.length)]
          : Math.floor(Math.random() * colors);
    }
  }
  return { grid, colors };
}

function create(): State {
  const { grid, colors } = fillLevel(1);
  return {
    status: "ready",
    grid,
    angle: -Math.PI / 2,
    shot: null,
    current: randomColor(grid, colors),
    next: randomColor(grid, colors),
    level: 1,
    score: 0,
    shots: 0,
    shotsSinceDrop: 0,
    ceiling: 0,
    falling: [],
    particles: [],
    popups: [],
    t: 0,
    colorsInPlay: colors,
  };
}

function loadLevel(s: State) {
  const { grid, colors } = fillLevel(s.level);
  s.grid = grid;
  s.colorsInPlay = colors;
  s.ceiling = 0;
  s.shotsSinceDrop = 0;
  s.shot = null;
  s.current = randomColor(grid, colors);
  s.next = randomColor(grid, colors);
}

function boardEmpty(grid: Grid) {
  return grid.every((row) => row.every((c) => c === null));
}

function attach(s: State, shot: Shot) {
  let best: { r: number; c: number; d: number } | null = null;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < colsInRow(r); c++) {
      if (s.grid[r][c] !== null) continue;
      const p = cellPos(r, c, s.ceiling);
      const d = Math.hypot(p.x - shot.x, p.y - shot.y);
      const touchesTop = r === 0;
      const touchesBubble = neighbors(r, c).some(([nr, nc]) => s.grid[nr][nc] !== null);
      if (!touchesTop && !touchesBubble) continue;
      if (!best || d < best.d) best = { r, c, d };
    }
  }
  if (!best) {
    // fallback nearest empty
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < colsInRow(r); c++) {
        if (s.grid[r][c] !== null) continue;
        const p = cellPos(r, c, s.ceiling);
        const d = Math.hypot(p.x - shot.x, p.y - shot.y);
        if (!best || d < best.d) best = { r, c, d };
      }
    }
  }
  if (!best) return;
  s.grid[best.r][best.c] = shot.color;

  // matching cluster
  const cluster: [number, number][] = [];
  const seen = new Set<string>();
  const stack: [number, number][] = [[best.r, best.c]];
  while (stack.length) {
    const [r, c] = stack.pop()!;
    const key = `${r},${c}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (s.grid[r][c] !== shot.color) continue;
    cluster.push([r, c]);
    for (const n of neighbors(r, c)) stack.push(n);
  }

  if (cluster.length >= 3) {
    for (const [r, c] of cluster) {
      const p = cellPos(r, c, s.ceiling);
      burst(s.particles, p.x, p.y, COLORS[shot.color], 8, 130);
      s.grid[r][c] = null;
    }
    s.score += cluster.length * 10;

    // floating bubbles
    const connected = new Set<string>();
    const queue: [number, number][] = [];
    for (let c = 0; c < colsInRow(0); c++) {
      if (s.grid[0][c] !== null) {
        queue.push([0, c]);
        connected.add(`0,${c}`);
      }
    }
    while (queue.length) {
      const [r, c] = queue.shift()!;
      for (const [nr, nc] of neighbors(r, c)) {
        const key = `${nr},${nc}`;
        if (connected.has(key) || s.grid[nr][nc] === null) continue;
        connected.add(key);
        queue.push([nr, nc]);
      }
    }
    let dropped = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < colsInRow(r); c++) {
        const color = s.grid[r][c];
        if (color === null || connected.has(`${r},${c}`)) continue;
        const p = cellPos(r, c, s.ceiling);
        s.falling.push({ x: p.x, y: p.y, vy: -80, color });
        s.grid[r][c] = null;
        dropped++;
      }
    }
    if (dropped) {
      s.score += dropped * 20;
      s.popups.push({
        x: W / 2,
        y: H / 2,
        text: `Dropped ${dropped}! +${dropped * 20}`,
        color: "#fde68a",
        life: 1,
        maxLife: 1,
      });
    } else {
      s.popups.push({
        x: cellPos(best.r, best.c, s.ceiling).x,
        y: cellPos(best.r, best.c, s.ceiling).y,
        text: `+${cluster.length * 10}`,
        color: "#fff",
        life: 0.7,
        maxLife: 0.7,
      });
    }
  }

  s.shotsSinceDrop += 1;
  const dropEvery = Math.max(5, 9 - s.level);
  if (s.shotsSinceDrop >= dropEvery) {
    s.shotsSinceDrop = 0;
    s.ceiling += ROW_H;
  }

  if (boardEmpty(s.grid)) {
    s.score += 250 * s.level;
    s.level += 1;
    s.popups.push({ x: W / 2, y: H / 2 - 40, text: `Level ${s.level}`, color: "#a7f3d0", life: 1.4, maxLife: 1.4 });
    loadLevel(s);
    return;
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < colsInRow(r); c++) {
      if (s.grid[r][c] !== null && cellPos(r, c, s.ceiling).y + R >= DANGER_Y) {
        s.status = "over";
      }
    }
  }

  s.current = s.next;
  const present = colorsOnBoard(s.grid);
  if (!present.includes(s.current)) s.current = randomColor(s.grid, s.colorsInPlay);
  s.next = randomColor(s.grid, s.colorsInPlay);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  for (const f of s.falling) {
    f.vy += 900 * dt;
    f.y += f.vy * dt;
  }
  s.falling = s.falling.filter((f) => f.y < H + 30);

  if (s.status !== "playing") return;

  const px = input.pointer.x;
  const py = input.pointer.y;
  if (input.pointer.moved && py < SHOOTER_Y - 10) {
    const a = Math.atan2(py - SHOOTER_Y, px - W / 2);
    s.angle = clamp(a, -Math.PI + 0.18, -0.18);
  }
  if (input.down("left") || input.down("a")) s.angle = clamp(s.angle - 2.2 * dt, -Math.PI + 0.18, -0.18);
  if (input.down("right") || input.down("d")) s.angle = clamp(s.angle + 2.2 * dt, -Math.PI + 0.18, -0.18);

  const fire =
    input.pointer.released || input.pressed("space") || input.pressed("up") || input.pressed("w");
  if (fire && !s.shot && input.pointer.released) {
    const moved = Math.hypot(input.pointer.x - input.pointer.startX, input.pointer.y - input.pointer.startY);
    if (moved > 30 && input.pointer.y > SHOOTER_Y - 20) {
      // ignore drags that end near shooter only if large? allow firing
    }
  }
  if (fire && !s.shot) {
    const speed = 900;
    s.shot = {
      x: W / 2,
      y: SHOOTER_Y,
      vx: Math.cos(s.angle) * speed,
      vy: Math.sin(s.angle) * speed,
      color: s.current,
    };
    s.shots += 1;
  }

  if (s.shot) {
    const shot = s.shot;
    const steps = 4;
    for (let i = 0; i < steps && s.shot; i++) {
      const sdt = dt / steps;
      shot.x += shot.vx * sdt;
      shot.y += shot.vy * sdt;
      if (shot.x < R) {
        shot.x = R;
        shot.vx = Math.abs(shot.vx);
      }
      if (shot.x > W - R) {
        shot.x = W - R;
        shot.vx = -Math.abs(shot.vx);
      }
      let hit = shot.y - R <= TOP + s.ceiling;
      if (!hit) {
        outer: for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < colsInRow(r); c++) {
            if (s.grid[r][c] === null) continue;
            const p = cellPos(r, c, s.ceiling);
            if (Math.hypot(p.x - shot.x, p.y - shot.y) < R * 1.82) {
              hit = true;
              break outer;
            }
          }
        }
      }
      if (hit) {
        s.shot = null;
        attach(s, shot);
      }
    }
  }
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, color: number, r = R - 1) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.25, LIGHT[color]);
  g.addColorStop(0.7, COLORS[color]);
  g.addColorStop(1, COLORS[color]);
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.25, r * 0.15, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#111827"],
    [0.5, "#1e1b4b"],
    [1, "#0b1020"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // side walls
  const wall = ctx.createLinearGradient(0, 0, 14, 0);
  wall.addColorStop(0, "#475569");
  wall.addColorStop(1, "#1e293b");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, 6, H);
  ctx.fillRect(W - 6, 0, 6, H);

  // ceiling
  const ceilY = TOP + s.ceiling;
  const cg = ctx.createLinearGradient(0, 0, 0, ceilY);
  cg.addColorStop(0, "#334155");
  cg.addColorStop(1, "#64748b");
  ctx.fillStyle = cg;
  ctx.fillRect(0, 0, W, ceilY);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(0, ceilY - 4, W, 4);
  for (let x = 10; x < W; x += 28) {
    ctx.fillStyle = "#1e293b";
    circle(ctx, x, ceilY / 2, 4);
    ctx.fill();
  }

  // danger line
  ctx.strokeStyle = "rgba(248, 113, 113, 0.55)";
  ctx.setLineDash([8, 7]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, DANGER_Y);
  ctx.lineTo(W - 8, DANGER_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < colsInRow(r); c++) {
      const color = s.grid[r][c];
      if (color === null) continue;
      const p = cellPos(r, c, s.ceiling);
      drawBubble(ctx, p.x, p.y, color);
    }
  }

  for (const f of s.falling) drawBubble(ctx, f.x, f.y, f.color);

  // aim guide
  if (s.status === "playing" && !s.shot) {
    let x = W / 2;
    let y = SHOOTER_Y;
    let dx = Math.cos(s.angle);
    const dy = Math.sin(s.angle);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    for (let i = 0; i < 70; i++) {
      x += dx * 8;
      y += dy * 8;
      if (x < R || x > W - R) dx = -dx;
      let stop = y < TOP + s.ceiling + R;
      for (let r = 0; r < ROWS && !stop; r++) {
        for (let c = 0; c < colsInRow(r); c++) {
          if (s.grid[r][c] === null) continue;
          const p = cellPos(r, c, s.ceiling);
          if (Math.hypot(p.x - x, p.y - y) < R * 1.8) stop = true;
        }
      }
      if (stop) break;
      if (i % 2 === 0 && i > 2) {
        circle(ctx, x, y, 2.5);
        ctx.fill();
      }
    }
  }

  if (s.shot) drawBubble(ctx, s.shot.x, s.shot.y, s.shot.color);

  // launcher
  ctx.save();
  ctx.translate(W / 2, SHOOTER_Y);
  ctx.rotate(s.angle + Math.PI / 2);
  const barrel = ctx.createLinearGradient(-12, 0, 12, 0);
  barrel.addColorStop(0, "#475569");
  barrel.addColorStop(0.5, "#cbd5e1");
  barrel.addColorStop(1, "#334155");
  ctx.fillStyle = barrel;
  ctx.fillRect(-12, -54, 24, 54);
  ctx.restore();

  ctx.fillStyle = "#1e293b";
  circle(ctx, W / 2, SHOOTER_Y + 8, 34);
  ctx.fill();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 3;
  circle(ctx, W / 2, SHOOTER_Y + 8, 34);
  ctx.stroke();

  if (!s.shot) drawBubble(ctx, W / 2, SHOOTER_Y, s.current);

  drawBubble(ctx, W - 42, H - 34, s.next, 13);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = "700 11px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.fillText("NEXT", W - 42, H - 12);

  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.textAlign = "left";
  ctx.fillText(`LEVEL ${s.level}`, 18, H - 22);

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const bubblePop: VideoDefinition<State> = {
  slug: "bubble-pop",
  width: W,
  height: H,
  hint: "Aim with the pointer or ← →, then click, tap, or press Space to shoot. Match 3 or more bubbles of the same color.",
  touchButtons: [
    { label: "◀ Aim", key: "left", hold: true },
    { label: "Shoot", key: "space" },
    { label: "Aim ▶", key: "right", hold: true },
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
      title: s.status === "over" ? "Bubbles reached the line" : "Bubble Pop",
      stats: [
        { label: "Level", value: String(s.level) },
        { label: "Shots", value: String(s.shots) },
      ],
      summary: `Bubble Pop • ${s.score.toLocaleString()} pts • reached level ${s.level}`,
    };
  },
};
