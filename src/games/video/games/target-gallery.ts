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
const H = 600;
const ROUNDS = 4;
const ROUND_TIME = 25;
const WIN_SCORE = 10000;

type TargetKind = "duck" | "bottle" | "star" | "balloon" | "bonus" | "penalty" | "tin";

interface Target {
  x: number;
  y: number;
  baseY: number;
  vx: number;
  kind: TargetKind;
  r: number;
  row: number;
  alive: boolean;
  hit: boolean;
  hitTime: number;
  phase: number;
  value: number;
}

interface Row {
  y: number;
  speed: number;
  dir: 1 | -1;
  depth: number;
}

interface State {
  status: VideoStatus;
  t: number;
  round: number;
  timeLeft: number;
  phase: "intro" | "playing" | "break";
  phaseTimer: number;
  targets: Target[];
  spawnTimer: number[];
  rows: Row[];
  score: number;
  shots: number;
  hits: number;
  penalties: number;
  combo: number;
  bestCombo: number;
  particles: Particle[];
  popups: Popup[];
  crossX: number;
  crossY: number;
  recoil: number;
  banner: string;
  bannerTimer: number;
  flash: number;
  roundScores: number[];
  roundStartScore: number;
  lights: number;
}

const KIND_INFO: Record<TargetKind, { value: number; r: number; label: string }> = {
  duck: { value: 50, r: 24, label: "Duck" },
  tin: { value: 75, r: 20, label: "Tin" },
  bottle: { value: 100, r: 18, label: "Bottle" },
  balloon: { value: 125, r: 20, label: "Balloon" },
  star: { value: 200, r: 20, label: "Star" },
  bonus: { value: 500, r: 18, label: "Bonus" },
  penalty: { value: -150, r: 24, label: "Avoid" },
};

function makeRows(): Row[] {
  return [
    { y: 190, speed: 70, dir: 1, depth: 0 },
    { y: 285, speed: 95, dir: -1, depth: 1 },
    { y: 380, speed: 120, dir: 1, depth: 2 },
    { y: 470, speed: 150, dir: -1, depth: 3 },
  ];
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    round: 1,
    timeLeft: ROUND_TIME,
    phase: "intro",
    phaseTimer: 2,
    targets: [],
    spawnTimer: [0.2, 0.6, 0.4, 0.9],
    rows: makeRows(),
    score: 0,
    shots: 0,
    hits: 0,
    penalties: 0,
    combo: 0,
    bestCombo: 0,
    particles: [],
    popups: [],
    crossX: W / 2,
    crossY: H / 2,
    recoil: 0,
    banner: "",
    bannerTimer: 0,
    flash: 0,
    roundScores: [],
    roundStartScore: 0,
    lights: 0,
  };
}

function accuracy(s: State) {
  if (s.shots === 0) return 0;
  return s.hits / s.shots;
}

function chooseKind(round: number): TargetKind {
  const roll = Math.random();
  const penaltyChance = 0.12 + round * 0.035;
  if (roll < penaltyChance) return "penalty";
  if (roll < penaltyChance + 0.05) return "bonus";
  const options: TargetKind[] = ["duck", "duck", "tin", "bottle", "balloon", "star"];
  if (round >= 3) options.push("star", "balloon");
  return options[Math.floor(Math.random() * options.length)];
}

function spawn(s: State, rowIndex: number) {
  const row = s.rows[rowIndex];
  const kind = chooseKind(s.round);
  const info = KIND_INFO[kind];
  const speedBoost = 1 + (s.round - 1) * 0.28;
  const dir = Math.random() < 0.15 ? (-row.dir as 1 | -1) : row.dir;
  const speed = row.speed * speedBoost * rand(0.85, 1.2) * (kind === "bonus" ? 1.6 : kind === "star" ? 1.25 : 1);
  const scale = 1 - row.depth * 0.0 + (3 - row.depth) * 0.04;
  s.targets.push({
    x: dir === 1 ? -40 : W + 40,
    y: row.y,
    baseY: row.y,
    vx: dir * speed,
    kind,
    r: info.r * scale,
    row: rowIndex,
    alive: true,
    hit: false,
    hitTime: 0,
    phase: rand(0, 6),
    value: info.value,
  });
}

function shoot(s: State, x: number, y: number) {
  s.shots += 1;
  s.recoil = 1;
  s.flash = 0.06;
  // Prefer the front-most (lowest on screen) target under the crosshair.
  let target: Target | null = null;
  for (const candidate of s.targets) {
    if (!candidate.alive || candidate.hit) continue;
    const hitR = candidate.kind === "bottle" ? candidate.r + 10 : candidate.r + 5;
    const dy = candidate.kind === "bottle" ? (y - (candidate.y - 8)) * 0.7 : y - candidate.y;
    if (Math.hypot(x - candidate.x, dy) <= hitR) {
      if (!target || candidate.y > target.y) target = candidate;
    }
  }
  if (!target) {
    s.combo = 0;
    burst(s.particles, x, y, "#e7e5e4", 5, 70);
    return;
  }
  target.hit = true;
  target.hitTime = 0;
  if (target.kind === "penalty") {
    s.penalties += 1;
    s.combo = 0;
    s.score = Math.max(0, s.score + target.value);
    s.popups.push({ x: target.x, y: target.y - 34, text: `Penalty ${target.value}`, color: "#fca5a5", life: 1, maxLife: 1 });
    burst(s.particles, target.x, target.y, "#ef4444", 16, 160);
    return;
  }
  s.hits += 1;
  s.combo += 1;
  s.bestCombo = Math.max(s.bestCombo, s.combo);
  const multiplier = 1 + Math.min(1, Math.floor(s.combo / 5) * 0.25);
  const points = Math.round(target.value * multiplier);
  s.score += points;
  const color = target.kind === "bonus" ? "#fde047" : "#fef3c7";
  s.popups.push({
    x: target.x,
    y: target.y - 34,
    text: multiplier > 1 ? `+${points} ×${multiplier}` : `+${points}`,
    color,
    life: 0.9,
    maxLife: 0.9,
  });
  const burstColor =
    target.kind === "balloon"
      ? "#f472b6"
      : target.kind === "bottle"
        ? "#86efac"
        : target.kind === "bonus"
          ? "#facc15"
          : target.kind === "star"
            ? "#fbbf24"
            : "#fde68a";
  burst(s.particles, target.x, target.y, burstColor, target.kind === "bonus" ? 28 : 14, 180);
  if (target.kind === "bonus") {
    s.timeLeft = Math.min(ROUND_TIME, s.timeLeft + 2);
    s.popups.push({ x: target.x, y: target.y - 56, text: "+3 seconds", color: "#a5f3fc", life: 1, maxLife: 1 });
  }
}

function endRound(s: State) {
  s.roundScores.push(s.score - s.roundStartScore);
  if (s.round >= ROUNDS) {
    s.phase = "break";
    const acc = accuracy(s);
    s.score += Math.round(acc * 500);
    s.status = s.score >= WIN_SCORE ? "won" : "over";
    s.banner = s.status === "won" ? "Gallery champion!" : "Gallery closed";
    s.bannerTimer = 3;
    return;
  }
  s.phase = "break";
  s.phaseTimer = 2.6;
  s.banner = `Round ${s.round} complete`;
  s.bannerTimer = 2.4;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  s.lights += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.recoil = Math.max(0, s.recoil - dt * 6);
  s.flash = Math.max(0, s.flash - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);

  const p = input.pointer;
  if (p.moved || p.down || p.pressed) {
    s.crossX = p.x;
    s.crossY = p.y;
  }
  const aim = 460 * dt;
  let keyAim = false;
  if (input.down("left") || input.down("a")) {
    s.crossX -= aim;
    keyAim = true;
  }
  if (input.down("right") || input.down("d")) {
    s.crossX += aim;
    keyAim = true;
  }
  if (input.down("up") || input.down("w")) {
    s.crossY -= aim;
    keyAim = true;
  }
  if (input.down("down") || input.down("s")) {
    s.crossY += aim;
    keyAim = true;
  }
  void keyAim;
  s.crossX = clamp(s.crossX, 0, W);
  s.crossY = clamp(s.crossY, 0, H);

  // Targets keep drifting gently on end screens.
  for (const target of s.targets) {
    if (s.status !== "playing") target.x += target.vx * dt * 0.3;
    if (target.hit) target.hitTime += dt;
  }

  if (s.status !== "playing") {
    s.targets = s.targets.filter((target) => target.x > -80 && target.x < W + 80 && target.hitTime < 0.6);
    return;
  }

  if (s.phase === "intro" || s.phase === "break") {
    s.phaseTimer -= dt;
    for (const target of s.targets) target.x += target.vx * dt;
    s.targets = s.targets.filter((target) => target.x > -80 && target.x < W + 80 && (!target.hit || target.hitTime < 0.6));
    if (s.phaseTimer <= 0) {
      if (s.phase === "break") {
        s.round += 1;
        s.targets = [];
      }
      s.phase = "playing";
      s.timeLeft = ROUND_TIME;
      s.roundStartScore = s.score;
      s.banner = `Round ${s.round}`;
      s.bannerTimer = 1.4;
    }
    return;
  }

  s.timeLeft -= dt;

  if ((p.pressed && !p.startedGame) || input.pressed("space") || input.pressed("enter") || input.pressed("f")) {
    const x = p.pressed && !p.startedGame ? p.x : s.crossX;
    const y = p.pressed && !p.startedGame ? p.y : s.crossY;
    shoot(s, x, y);
  }

  for (let i = 0; i < s.rows.length; i++) {
    s.spawnTimer[i] -= dt;
    if (s.spawnTimer[i] <= 0) {
      spawn(s, i);
      const gap = Math.max(0.55, 1.45 - s.round * 0.16 - i * 0.08);
      s.spawnTimer[i] = gap + rand(0, 0.6);
    }
  }

  for (const target of s.targets) {
    if (target.hit) {
      if (target.kind === "duck" || target.kind === "penalty" || target.kind === "tin") target.y += target.hitTime * 160;
      continue;
    }
    target.x += target.vx * dt;
    if (target.kind === "balloon") target.y = target.baseY + Math.sin(s.t * 2.2 + target.phase) * 16 - 10;
    else if (target.kind === "duck") target.y = target.baseY + Math.sin(s.t * 5 + target.phase) * 2;
    else if (target.kind === "bonus") target.y = target.baseY + Math.sin(s.t * 4 + target.phase) * 10;
  }
  s.targets = s.targets.filter(
    (target) => target.x > -90 && target.x < W + 90 && (!target.hit || target.hitTime < 0.55)
  );

  if (s.timeLeft <= 0) {
    s.timeLeft = 0;
    endRound(s);
  }
}

function drawTarget(ctx: CanvasRenderingContext2D, target: Target, t: number) {
  const flip = target.vx < 0 ? -1 : 1;
  ctx.save();
  ctx.translate(target.x, target.y);
  if (target.hit) {
    const k = target.hitTime / 0.55;
    ctx.globalAlpha = clamp(1 - k, 0, 1);
    if (target.kind === "bottle" || target.kind === "balloon" || target.kind === "star" || target.kind === "bonus") {
      ctx.scale(1 + k * 0.4, 1 - k * 0.6);
    } else {
      ctx.rotate(k * 1.4 * flip);
    }
  }
  const r = target.r;

  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(2, r * 0.95, r * 0.9, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  if (target.kind === "duck" || target.kind === "penalty") {
    const penalty = target.kind === "penalty";
    ctx.scale(flip, 1);
    // body
    const body = ctx.createLinearGradient(0, -r, 0, r);
    if (penalty) {
      body.addColorStop(0, "#f8fafc");
      body.addColorStop(1, "#94a3b8");
    } else {
      body.addColorStop(0, "#fde047");
      body.addColorStop(1, "#ca8a04");
    }
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(-2, 4, r, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = penalty ? "#cbd5e1" : "#eab308";
    ctx.beginPath();
    ctx.ellipse(-8, 3, r * 0.5, r * 0.32, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // tail
    ctx.fillStyle = penalty ? "#e2e8f0" : "#facc15";
    ctx.beginPath();
    ctx.moveTo(-r + 4, 0);
    ctx.lineTo(-r - 10, -10);
    ctx.lineTo(-r + 2, 8);
    ctx.fill();
    // head
    ctx.fillStyle = penalty ? "#ffffff" : "#fde047";
    circle(ctx, r * 0.55, -r * 0.55, r * 0.48);
    ctx.fill();
    if (!penalty) {
      ctx.fillStyle = "#15803d";
      ctx.beginPath();
      ctx.arc(r * 0.55, -r * 0.55, r * 0.49, Math.PI * 0.9, Math.PI * 1.95);
      ctx.fill();
    }
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.moveTo(r * 0.9, -r * 0.6);
    ctx.lineTo(r * 1.4, -r * 0.48);
    ctx.lineTo(r * 0.9, -r * 0.36);
    ctx.fill();
    ctx.fillStyle = "#111827";
    circle(ctx, r * 0.68, -r * 0.66, 2.2);
    ctx.fill();

    if (penalty) {
      // Friendly dove marked with a red prohibition sign.
      ctx.scale(flip, 1);
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 4;
      circle(ctx, 0, 0, r + 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-(r + 5) * 0.7, -(r + 5) * 0.7);
      ctx.lineTo((r + 5) * 0.7, (r + 5) * 0.7);
      ctx.stroke();
      ctx.fillStyle = "#7f1d1d";
      roundRect(ctx, -24, r + 6, 48, 15, 4);
      ctx.fill();
      drawLabel(ctx, "AVOID", 0, r + 13.5, 10, "#ffffff", "center", 900);
    } else {
      ctx.scale(flip, 1);
      drawLabel(ctx, "50", 0, r + 12, 11, "#fef9c3", "center", 800);
    }
  } else if (target.kind === "tin") {
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, "#64748b");
    g.addColorStop(0.4, "#f1f5f9");
    g.addColorStop(1, "#475569");
    ctx.fillStyle = g;
    roundRect(ctx, -r * 0.7, -r, r * 1.4, r * 2, 4);
    ctx.fill();
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(-r * 0.7, -r * 0.4, r * 1.4, r * 0.8);
    drawLabel(ctx, "75", 0, 1, 12, "#ffffff", "center", 900);
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.ellipse(0, -r, r * 0.7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (target.kind === "bottle") {
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, "#166534");
    g.addColorStop(0.35, "#86efac");
    g.addColorStop(1, "#14532d");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-5, -r * 1.7);
    ctx.lineTo(5, -r * 1.7);
    ctx.lineTo(5, -r * 0.8);
    ctx.quadraticCurveTo(r * 0.75, -r * 0.4, r * 0.75, r * 0.1);
    ctx.lineTo(r * 0.75, r);
    ctx.lineTo(-r * 0.75, r);
    ctx.lineTo(-r * 0.75, r * 0.1);
    ctx.quadraticCurveTo(-r * 0.75, -r * 0.4, -5, -r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillRect(-r * 0.6, -r * 0.1, r * 1.2, r * 0.6);
    drawLabel(ctx, "100", 0, r * 0.2, 10, "#14532d", "center", 900);
    ctx.fillStyle = "#a16207";
    ctx.fillRect(-5, -r * 1.9, 10, 5);
  } else if (target.kind === "balloon") {
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, r);
    ctx.quadraticCurveTo(5, r + 18, -2, r + 34);
    ctx.stroke();
    const colors = ["#f472b6", "#38bdf8", "#a3e635", "#fb923c"];
    const color = colors[Math.floor(target.phase * 3) % colors.length];
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 2, 0, 0, r * 1.2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.25, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -2, r * 0.88, r * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-4, r);
    ctx.lineTo(4, r);
    ctx.lineTo(0, r + 5);
    ctx.fill();
    drawLabel(ctx, "125", 0, 0, 11, "#1f2937", "center", 900);
  } else if (target.kind === "star") {
    ctx.rotate(Math.sin(t * 3 + target.phase) * 0.2);
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r * 1.15 : r * 0.5;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fde68a";
    circle(ctx, 0, 0, r * 0.42);
    ctx.fill();
    drawLabel(ctx, "200", 0, 1, 9, "#78350f", "center", 900);
  } else if (target.kind === "bonus") {
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 18 + Math.sin(t * 8) * 5;
    const g = ctx.createRadialGradient(-5, -6, 1, 0, 0, r);
    g.addColorStop(0, "#fffbeb");
    g.addColorStop(0.4, "#facc15");
    g.addColorStop(1, "#b45309");
    ctx.fillStyle = g;
    circle(ctx, 0, 0, r);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#fef3c7";
    ctx.lineWidth = 2;
    circle(ctx, 0, 0, r - 4);
    ctx.stroke();
    drawLabel(ctx, "★", 0, 1, 20, "#78350f", "center", 900);
    drawLabel(ctx, "BONUS 500", 0, r + 12, 11, "#fde68a", "center", 900);
  }
  ctx.restore();
}

function drawShelf(ctx: CanvasRenderingContext2D, y: number, depth: number) {
  const top = y + 22;
  const g = ctx.createLinearGradient(0, top, 0, top + 18);
  g.addColorStop(0, depth % 2 ? "#b45309" : "#c2703a");
  g.addColorStop(1, "#5b2a12");
  ctx.fillStyle = g;
  ctx.fillRect(0, top, W, 16);
  ctx.fillStyle = "#fcd9a5";
  ctx.fillRect(0, top, W, 3);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, top + 16, W, 8);
  // scalloped valance
  ctx.fillStyle = depth % 2 === 0 ? "#be123c" : "#1d4ed8";
  for (let x = 0; x < W; x += 32) {
    ctx.beginPath();
    ctx.arc(x + 16, top + 16, 16, 0, Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  for (let x = 8; x < W; x += 32) ctx.fillRect(x, top + 18, 4, 6);
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  // booth backdrop
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#3b0a1e"],
    [0.3, "#7f1d3a"],
    [1, "#2a0a16"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // striped canopy
  for (let x = 0; x < W; x += 48) {
    ctx.fillStyle = (x / 48) % 2 === 0 ? "#dc2626" : "#fef3c7";
    ctx.fillRect(x, 0, 48, 70);
    ctx.beginPath();
    ctx.arc(x + 24, 70, 24, 0, Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 64, W, 30);

  // curtain sides
  const curtain = ctx.createLinearGradient(0, 0, 70, 0);
  curtain.addColorStop(0, "#450a0a");
  curtain.addColorStop(1, "#991b1b");
  ctx.fillStyle = curtain;
  ctx.fillRect(0, 80, 34, H - 80);
  const curtainR = ctx.createLinearGradient(W, 0, W - 70, 0);
  curtainR.addColorStop(0, "#450a0a");
  curtainR.addColorStop(1, "#991b1b");
  ctx.fillStyle = curtainR;
  ctx.fillRect(W - 34, 80, 34, H - 80);

  // marquee bulbs
  for (let i = 0; i < 30; i++) {
    const x = 16 + i * 32;
    const on = Math.floor(s.lights * 4 + i) % 3 !== 0;
    ctx.fillStyle = on ? "#fde68a" : "#92400e";
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = on ? 8 : 0;
    circle(ctx, x, 112, 5);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  // back wall planks
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  for (let x = 40; x < W; x += 60) ctx.fillRect(x, 125, 2, H - 125);

  // draw rows back to front, with shelves behind targets
  const order = [...s.rows.keys()].sort((a, b) => s.rows[a].y - s.rows[b].y);
  for (const rowIndex of order) {
    const row = s.rows[rowIndex];
    // rail
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(0, row.y + 18, W, 4);
    for (const target of s.targets) {
      if (target.row === rowIndex) drawTarget(ctx, target, s.t);
    }
    drawShelf(ctx, row.y, row.depth);
  }

  // counter at bottom
  const counter = ctx.createLinearGradient(0, H - 62, 0, H);
  counter.addColorStop(0, "#a16207");
  counter.addColorStop(0.15, "#78350f");
  counter.addColorStop(1, "#3f1d0b");
  ctx.fillStyle = counter;
  ctx.fillRect(0, H - 62, W, 62);
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(0, H - 62, W, 4);

  drawLabel(ctx, "Ducks 50  •  Tins 75  •  Bottles 100  •  Balloons 125  •  Stars 200  •  Gold bonus 500 + time  •  Don't shoot the white doves!", W / 2, H - 30, 14, "#fef3c7", "center", 700);

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.flash > 0) {
    ctx.fillStyle = `rgba(255, 250, 230, ${s.flash * 2})`;
    ctx.fillRect(0, 0, W, H);
  }

  // top info
  ctx.fillStyle = "rgba(20, 5, 10, 0.72)";
  roundRect(ctx, 48, 124, 250, 38, 10);
  ctx.fill();
  drawLabel(ctx, `Round ${s.round}/${ROUNDS}`, 62, 143, 15, "#fde68a", "left");
  drawLabel(ctx, `Time ${Math.ceil(s.timeLeft)}s`, 180, 143, 15, s.timeLeft < 6 && s.phase === "playing" ? "#fca5a5" : "#f8fafc", "left");

  ctx.fillStyle = "rgba(20, 5, 10, 0.72)";
  roundRect(ctx, W - 318, 124, 270, 38, 10);
  ctx.fill();
  drawLabel(ctx, `Accuracy ${Math.round(accuracy(s) * 100)}%`, W - 304, 143, 15, "#a7f3d0", "left");
  drawLabel(ctx, `Combo ${s.combo}`, W - 160, 143, 15, "#fbcfe8", "left");
  drawLabel(ctx, `Goal ${WIN_SCORE}`, W - 62, 143, 12, "#fef3c7", "right", 700);

  // timer bar
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(310, 138, 330, 10);
  ctx.fillStyle = s.timeLeft < 6 ? "#ef4444" : "#facc15";
  ctx.fillRect(310, 138, 330 * clamp(s.timeLeft / ROUND_TIME, 0, 1), 10);

  // crosshair
  if (s.status === "playing" || s.status === "paused" || s.status === "ready") {
    const x = s.crossX;
    const y = s.crossY + s.recoil * -4;
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 5;
    circle(ctx, x, y, 18);
    ctx.stroke();
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 2.5;
    circle(ctx, x, y, 18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 28, y);
    ctx.lineTo(x - 8, y);
    ctx.moveTo(x + 8, y);
    ctx.lineTo(x + 28, y);
    ctx.moveTo(x, y - 28);
    ctx.lineTo(x, y - 8);
    ctx.moveTo(x, y + 8);
    ctx.lineTo(x, y + 28);
    ctx.stroke();
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 2;
    circle(ctx, x, y, 5 + s.recoil * 4);
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    circle(ctx, x, y, 1.8);
    ctx.fill();
    ctx.restore();
  }

  if (s.status === "playing" && (s.phase === "intro" || s.phase === "break")) {
    ctx.fillStyle = "rgba(20, 5, 10, 0.8)";
    roundRect(ctx, W / 2 - 220, 230, 440, 120, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(253, 230, 138, 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();
    const nextRound = s.phase === "break" ? s.round + 1 : s.round;
    drawLabel(ctx, s.phase === "break" ? `Round ${s.round} complete` : "Take aim!", W / 2, 266, 20, "#fde68a");
    drawLabel(ctx, `Round ${Math.min(nextRound, ROUNDS)} • targets move faster`, W / 2, 302, 24, "#ffffff");
    drawLabel(ctx, `Starts in ${Math.ceil(s.phaseTimer)}`, W / 2, 332, 14, "rgba(255,255,255,0.7)");
  } else if (s.bannerTimer > 0 && s.banner && s.phase === "playing") {
    ctx.globalAlpha = Math.min(1, s.bannerTimer * 2);
    drawLabel(ctx, s.banner, W / 2, 250, 34, "#fef3c7", "center", 900);
    ctx.globalAlpha = 1;
  }
}

export const targetGallery: VideoDefinition<State> = {
  slug: "target-gallery",
  width: W,
  height: H,
  hint: "Move the crosshair with the mouse or touch and click to shoot. Arrow keys aim and Space fires. Hit valuable targets and golden bonus targets, but avoid the white doves marked with a red sign. Score at least 10,000 across four rounds.",
  startLabel: "Click or press Space to open the gallery",
  touchButtons: [{ label: "Fire", key: "space" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const acc = Math.round(accuracy(s) * 100);
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "Gallery champion!" : s.status === "over" ? "Below the prize score" : "Target Gallery",
      stats: [
        { label: "Round", value: `${s.round}/${ROUNDS}` },
        { label: "Time", value: `${Math.ceil(s.timeLeft)}s` },
        { label: "Accuracy", value: `${acc}%` },
      ],
      message: `${s.hits}/${s.shots} hits • ${acc}% accuracy • ${s.penalties} penalties`,
      summary: `Target Gallery • ${s.status === "won" ? "prize score reached" : "finished"} • ${s.score.toLocaleString()} pts • ${acc}% accuracy`,
    };
  },
};
