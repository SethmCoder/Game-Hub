import {
  burst,
  circle,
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

const W = 520;
const H = 680;
const BIRD_X = 140;
const BIRD_R = 16;
const GROUND = H - 54;

interface Pipe {
  x: number;
  gapY: number;
  gap: number;
  scored: boolean;
}

interface State {
  status: VideoStatus;
  y: number;
  vy: number;
  pipes: Pipe[];
  score: number;
  t: number;
  spawn: number;
  particles: Particle[];
  popups: Popup[];
  rotation: number;
}

function create(): State {
  return {
    status: "ready",
    y: H * 0.45,
    vy: 0,
    pipes: [],
    score: 0,
    t: 0,
    spawn: 0.4,
    particles: [],
    popups: [],
    rotation: 0,
  };
}

function flap(s: State) {
  s.vy = -390;
  burst(s.particles, BIRD_X - 14, s.y + 6, "#ffffff", 4, 60);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  if (s.status !== "playing") {
    if (s.status === "ready") s.y = H * 0.45 + Math.sin(s.t * 3) * 8;
    return;
  }

  if (input.pressed("space") || input.pressed("up") || input.pressed("w") || input.pointer.pressed) {
    flap(s);
  }

  s.vy += 1150 * dt;
  s.vy = Math.min(s.vy, 620);
  s.y += s.vy * dt;
  s.rotation = Math.max(-0.45, Math.min(1.2, s.vy / 520));

  const speed = Math.min(250, 165 + s.score * 3.2);
  const gap = Math.max(132, 168 - s.score * 1.1);

  s.spawn -= dt;
  if (s.spawn <= 0) {
    s.pipes.push({
      x: W + 30,
      gapY: rand(150, GROUND - 150),
      gap,
      scored: false,
    });
    s.spawn = Math.max(1.15, 1.65 - s.score * 0.012);
  }

  for (const pipe of s.pipes) {
    pipe.x -= speed * dt;
    if (!pipe.scored && pipe.x + 34 < BIRD_X) {
      pipe.scored = true;
      s.score += 1;
      s.popups.push({
        x: BIRD_X + 40,
        y: s.y - 30,
        text: "+1",
        color: "#fef08a",
        life: 0.7,
        maxLife: 0.7,
      });
    }
  }
  s.pipes = s.pipes.filter((p) => p.x > -100);

  const hitPipe = s.pipes.some((pipe) => {
    const withinX = BIRD_X + BIRD_R - 3 > pipe.x && BIRD_X - BIRD_R + 3 < pipe.x + 68;
    if (!withinX) return false;
    const top = pipe.gapY - pipe.gap / 2;
    const bottom = pipe.gapY + pipe.gap / 2;
    return s.y - BIRD_R + 3 < top || s.y + BIRD_R - 3 > bottom;
  });

  if (hitPipe || s.y + BIRD_R >= GROUND || s.y - BIRD_R <= 0) {
    s.status = "over";
    burst(s.particles, BIRD_X, s.y, "#fbbf24", 22, 240);
  }
}

function drawPipe(ctx: CanvasRenderingContext2D, pipe: Pipe) {
  const top = pipe.gapY - pipe.gap / 2;
  const bottom = pipe.gapY + pipe.gap / 2;
  const drawSegment = (y: number, h: number, capAtBottom: boolean) => {
    const g = ctx.createLinearGradient(pipe.x, 0, pipe.x + 68, 0);
    g.addColorStop(0, "#15803d");
    g.addColorStop(0.25, "#4ade80");
    g.addColorStop(0.6, "#22c55e");
    g.addColorStop(1, "#166534");
    ctx.fillStyle = g;
    ctx.fillRect(pipe.x, y, 68, h);
    ctx.strokeStyle = "#14532d";
    ctx.lineWidth = 2;
    ctx.strokeRect(pipe.x, y, 68, h);

    const capY = capAtBottom ? y + h - 26 : y;
    const cap = ctx.createLinearGradient(pipe.x - 6, 0, pipe.x + 74, 0);
    cap.addColorStop(0, "#166534");
    cap.addColorStop(0.3, "#86efac");
    cap.addColorStop(1, "#15803d");
    ctx.fillStyle = cap;
    roundRect(ctx, pipe.x - 6, capY, 80, 26, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(pipe.x + 10, y, 7, h);
  };
  drawSegment(0, top, true);
  drawSegment(bottom, GROUND - bottom, false);
}

function drawBird(ctx: CanvasRenderingContext2D, s: State) {
  ctx.save();
  ctx.translate(BIRD_X, s.y);
  ctx.rotate(s.status === "ready" ? Math.sin(s.t * 3) * 0.08 : s.rotation);

  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.beginPath();
  ctx.ellipse(2, 20, 15, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createRadialGradient(-5, -6, 2, 0, 0, 20);
  body.addColorStop(0, "#fef9c3");
  body.addColorStop(0.55, "#facc15");
  body.addColorStop(1, "#d97706");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 19, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const wing = s.status === "playing" && s.vy < 0 ? -8 : Math.sin(s.t * 14) * 5;
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.ellipse(-5, 3 + wing * 0.3, 10, 7, -0.3 + wing * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#fff";
  circle(ctx, 8, -6, 6);
  ctx.fill();
  ctx.fillStyle = "#111";
  circle(ctx, 10, -6, 2.7);
  ctx.fill();

  ctx.fillStyle = "#f97316";
  ctx.beginPath();
  ctx.moveTo(15, -2);
  ctx.lineTo(28, 2);
  ctx.lineTo(15, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#0ea5e9"],
    [0.6, "#7dd3fc"],
    [1, "#bae6fd"],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  for (let i = 0; i < 5; i++) {
    const x = ((i * 150 - s.t * 18) % (W + 160) + W + 160) % (W + 160) - 80;
    const y = 60 + ((i * 71) % 180);
    circle(ctx, x, y, 22);
    ctx.fill();
    circle(ctx, x + 26, y - 12, 28);
    ctx.fill();
    circle(ctx, x + 56, y, 20);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(34, 197, 94, 0.35)";
  for (let i = 0; i < 6; i++) {
    const x = ((i * 120 - s.t * 35) % (W + 140) + W + 140) % (W + 140) - 70;
    ctx.beginPath();
    ctx.arc(x, GROUND, 70, Math.PI, 0);
    ctx.fill();
  }

  for (const pipe of s.pipes) drawPipe(ctx, pipe);

  ctx.fillStyle = "#ded895";
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = "#65a30d";
  ctx.fillRect(0, GROUND, W, 12);
  ctx.fillStyle = "rgba(120, 90, 30, 0.35)";
  for (let i = 0; i < 20; i++) {
    const x = ((i * 34 - s.t * (s.status === "playing" ? 165 : 20)) % (W + 34) + W + 34) % (W + 34) - 17;
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + 17, GROUND + 12);
    ctx.lineTo(x + 34, H);
    ctx.fill();
  }

  drawBird(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
}

export const cloudHopper: VideoDefinition<State> = {
  slug: "cloud-hopper",
  width: W,
  height: H,
  hint: "Tap, click, or press Space to flap. Fly through every gap between the pipes.",
  touchButtons: [{ label: "Flap", key: "space" }],
  create,
  begin(s) {
    if (s.status === "ready") {
      s.status = "playing";
      flap(s);
    }
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "over" ? "Grounded" : "Cloud Hopper",
      stats: [{ label: "Pipes", value: String(s.score) }],
      summary: `Cloud Hopper • passed ${s.score} pipes`,
    };
  },
};
