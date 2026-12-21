import {
  burst,
  circle,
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

const W = 520;
const H = 680;
const CX = W / 2;
const BALL_Y = 230;
const LEVEL_GAP = 78;
const SEGMENTS = 12;

type Tile = "safe" | "gap" | "danger";

interface Platform {
  depth: number;
  tiles: Tile[];
  hue: number;
}

interface State {
  status: VideoStatus;
  rotation: number;
  depth: number;
  vy: number;
  platforms: Platform[];
  score: number;
  level: number;
  smashed: number;
  fever: number;
  t: number;
  particles: Particle[];
  popups: Popup[];
  bounce: number;
  ballSpin: number;
}

function makePlatform(depth: number, level: number): Platform {
  const tiles: Tile[] = Array.from({ length: SEGMENTS }, () => "safe");
  const gaps = 2 + (depth % 3 === 0 ? 1 : 0);
  let placed = 0;
  let guard = 0;
  while (placed < gaps && guard++ < 50) {
    const i = Math.floor(Math.random() * SEGMENTS);
    if (tiles[i] === "safe") {
      tiles[i] = "gap";
      if (Math.random() < 0.4) tiles[(i + 1) % SEGMENTS] = "gap";
      placed++;
    }
  }
  if (depth > 3) {
    const dangers = Math.min(4, 1 + Math.floor(level / 2) + (depth % 4 === 0 ? 1 : 0));
    let d = 0;
    guard = 0;
    while (d < dangers && guard++ < 50) {
      const i = Math.floor(Math.random() * SEGMENTS);
      if (tiles[i] === "safe") {
        tiles[i] = "danger";
        d++;
      }
    }
  }
  if (!tiles.includes("gap")) tiles[0] = "gap";
  return { depth, tiles, hue: (depth * 21 + level * 40) % 360 };
}

function create(): State {
  const platforms: Platform[] = [];
  for (let i = 1; i < 14; i++) platforms.push(makePlatform(i, 1));
  return {
    status: "ready",
    rotation: 0,
    depth: 0,
    vy: 0,
    platforms,
    score: 0,
    level: 1,
    smashed: 0,
    fever: 0,
    t: 0,
    particles: [],
    popups: [],
    bounce: 0,
    ballSpin: 0,
  };
}

function ballSegment(rotation: number) {
  // ball is drawn at the front of the tower, angle = PI/2 in screen ellipse.
  // tile index depends on rotation.
  const seg = (Math.PI * 2) / SEGMENTS;
  const local = Math.PI / 2 - rotation;
  return Math.floor((((local % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / seg) % SEGMENTS;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.ballSpin += dt * 8;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bounce = Math.max(0, s.bounce - dt * 4);
  s.fever = Math.max(0, s.fever - dt);

  if (s.status !== "playing") return;

  let turn = 0;
  if (input.down("left") || input.down("a")) turn -= 1;
  if (input.down("right") || input.down("d")) turn += 1;
  s.rotation += turn * 3.6 * dt;

  if (input.pointer.down) {
    const dx = input.pointer.x - input.pointer.startX;
    // follow horizontal drag continuously
    if (input.pointer.strokes.length) {
      const stroke = input.pointer.strokes[input.pointer.strokes.length - 1];
      s.rotation += (stroke.x2 - stroke.x1) * 0.012;
    }
    void dx;
  }

  const previousDepth = s.depth;
  s.vy = Math.min(1400, s.vy + 1500 * dt);
  s.depth += s.vy * dt;

  const next = s.platforms
    .filter((p) => p.tiles.some((tile) => tile !== "gap"))
    .find((p) => p.depth * LEVEL_GAP >= previousDepth - 0.01 && p.depth * LEVEL_GAP <= s.depth + 0.01);
  if (next && s.vy > 0) {
    const platformY = next.depth * LEVEL_GAP;
    if (s.depth >= platformY) {
      const tile = next.tiles[ballSegment(s.rotation)];
      if (tile === "gap") {
        s.depth = platformY + 3;
        s.score += 10;
        next.tiles = next.tiles.map(() => "gap");
      } else if (tile === "danger" && s.fever <= 0) {
        s.status = "over";
        burst(s.particles, CX, BALL_Y + 43, "#ef4444", 30, 260);
        return;
      } else if (tile === "danger" && s.fever > 0) {
        s.smashed += 1;
        s.score += 25;
        next.tiles = next.tiles.map(() => "gap");
        s.depth = platformY + 3;
        burst(s.particles, CX, BALL_Y + 43, "#fb7185", 18, 200);
      } else {
        s.depth = platformY;
        s.vy = -330;
        s.bounce = 1;
        if (s.smashed >= 0 && Math.random() < 0.15) {
          // small bounce sparkle
        }
        burst(s.particles, CX, BALL_Y + 56, `hsl(${next.hue}, 80%, 70%)`, 5, 70);
      }
    }
  }

  // consecutive drops through gaps build fever
  const passedDepth = Math.floor(s.depth / LEVEL_GAP);
  if (passedDepth > 0 && passedDepth % 12 === 0 && s.level < Math.floor(passedDepth / 12) + 1) {
    s.level = Math.floor(passedDepth / 12) + 1;
    s.fever = 3;
    s.score += 150;
    s.popups.push({ x: CX, y: BALL_Y - 60, text: "Fever! Smash red tiles", color: "#fda4af", life: 1.3, maxLife: 1.3 });
  }

  while (maxDepthCheck(s) < passedDepth + 14) {
    const d = (s.platforms[s.platforms.length - 1]?.depth ?? 0) + 1;
    s.platforms.push(makePlatform(d, s.level));
  }
  s.platforms = s.platforms.filter((p) => p.depth * LEVEL_GAP > s.depth - LEVEL_GAP * 2);
  s.score = Math.max(s.score, passedDepth * 10 + s.smashed * 25);
}

function maxDepthCheck(s: State) {
  return s.platforms[s.platforms.length - 1]?.depth ?? 0;
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#fdf2f8"],
    [0.5, "#fce7f3"],
    [1, "#fbcfe8"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // decorative background diamonds
  ctx.fillStyle = "rgba(219, 39, 119, 0.06)";
  for (let i = 0; i < 18; i++) {
    const x = (i * 83) % W;
    const y = ((i * 127 - s.depth * 0.2) % (H + 80) + H + 80) % (H + 80) - 40;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-14, -14, 28, 28);
    ctx.restore();
  }

  const platforms = [...s.platforms].sort((a, b) => b.depth - a.depth);
  const seg = (Math.PI * 2) / SEGMENTS;
  const radiusX = 150;
  const radiusY = 42;

  // central pole
  const pole = ctx.createLinearGradient(CX - 22, 0, CX + 22, 0);
  pole.addColorStop(0, "#9d174d");
  pole.addColorStop(0.45, "#f9a8d4");
  pole.addColorStop(1, "#831843");
  ctx.fillStyle = pole;
  ctx.fillRect(CX - 22, 0, 44, H);

  for (const p of platforms) {
    const y = BALL_Y + 16 + p.depth * LEVEL_GAP - s.depth;
    if (y < -60 || y > H + 60) continue;
    const thickness = 18;

    // draw back half first, then front half
    for (const pass of [0, 1]) {
      for (let i = 0; i < SEGMENTS; i++) {
        const tile = p.tiles[i];
        if (tile === "gap") continue;
        const a1 = i * seg + s.rotation;
        const a2 = (i + 1) * seg + s.rotation;
        const mid = (a1 + a2) / 2;
        const front = Math.sin(mid) > 0;
        if ((pass === 0 && front) || (pass === 1 && !front)) continue;

        const shade = front ? 58 : 42;
        ctx.beginPath();
        ctx.ellipse(CX, y, radiusX, radiusY, 0, a1, a2);
        ctx.ellipse(CX, y + thickness, radiusX, radiusY, 0, a2, a1, true);
        ctx.closePath();
        ctx.fillStyle = tile === "danger" ? `hsl(350, 80%, ${shade - 8}%)` : `hsl(${p.hue}, 70%, ${shade}%)`;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(CX, y, radiusX, radiusY, 0, a1, a2);
        ctx.lineTo(CX + Math.cos(a2) * 24, y + Math.sin(a2) * 7);
        ctx.ellipse(CX, y, 24, 7, 0, a2, a1, true);
        ctx.lineTo(CX + Math.cos(a1) * radiusX, y + Math.sin(a1) * radiusY);
        ctx.closePath();
        ctx.fillStyle =
          tile === "danger"
            ? `hsl(350, 90%, ${front ? 62 : 48}%)`
            : `hsl(${p.hue}, 78%, ${front ? 70 : 55}%)`;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();

        if (tile === "danger" && front) {
          const mx = CX + Math.cos(mid) * radiusX * 0.72;
          const my = y + Math.sin(mid) * radiusY * 0.72;
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx - 5, my - 3);
          ctx.lineTo(mx + 5, my + 3);
          ctx.moveTo(mx + 5, my - 3);
          ctx.lineTo(mx - 5, my + 3);
          ctx.stroke();
        }
      }
    }
  }

  // ball
  const ballX = CX;
  const by = BALL_Y + 16 + radiusY - 15 - s.bounce * 4;
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  ctx.beginPath();
  ctx.ellipse(ballX + 4, by + 16, 13, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const ball = ctx.createRadialGradient(ballX - 5, by - 6, 1, ballX, by, 15);
  if (s.fever > 0) {
    ball.addColorStop(0, "#fff7ed");
    ball.addColorStop(0.4, "#fb923c");
    ball.addColorStop(1, "#c2410c");
  } else {
    ball.addColorStop(0, "#ffffff");
    ball.addColorStop(0.35, "#67e8f9");
    ball.addColorStop(1, "#0369a1");
  }
  ctx.fillStyle = ball;
  circle(ctx, ballX, by, 15);
  ctx.fill();
  if (s.fever > 0) {
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.4 + Math.sin(s.t * 12) * 0.3})`;
    ctx.lineWidth = 3;
    circle(ctx, ballX, by, 21);
    ctx.stroke();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const spiralDrop: VideoDefinition<State> = {
  slug: "spiral-drop",
  width: W,
  height: H,
  hint: "Rotate the tower with ← → or by dragging sideways. Drop the ball through gaps and avoid red tiles.",
  touchButtons: [
    { label: "◀ Turn", key: "left", hold: true },
    { label: "Turn ▶", key: "right", hold: true },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const floors = Math.floor(s.depth / LEVEL_GAP);
    return {
      score: s.score,
      status: s.status,
      title: s.status === "over" ? "Hit a danger tile" : "Spiral Drop",
      stats: [
        { label: "Floors", value: String(floors) },
        { label: "Level", value: String(s.level) },
      ],
      summary: `Spiral Drop • ${s.score.toLocaleString()} pts • ${floors} floors`,
    };
  },
};
