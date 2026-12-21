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
} from "../../video/runtime";

const W = 960;
const H = 600;
const TARGET = 15;
const MAX_FRAMES = 8;
const PUCKS_PER_SIDE = 4;
const PUCK_R = 17;

type Side = "player" | "computer";
type Phase = "aim" | "moving" | "score" | "computer" | "done";

// Table coordinates run left to right. The shooting end is on the left.
const TABLE_L = 70;
const TABLE_R = 900;
const TABLE_T = 190;
const TABLE_B = 430;
const PLAY_L = 92;
const PLAY_R = 878;
const PLAY_T = 208;
const PLAY_B = 412;

const ZONE_1 = 650;
const ZONE_2 = 730;
const ZONE_3 = 805;

interface Puck {
  id: number;
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onTable: boolean;
  falling: number;
  fallVx: number;
  fallVy: number;
  rot: number;
  spin: number;
  trail: { x: number; y: number }[];
}

interface State {
  status: VideoStatus;
  phase: Phase;
  pucks: Puck[];
  turn: Side;
  shotIndex: number;
  frame: number;
  score: Record<Side, number>;
  framePoints: Record<Side, number>;
  launchX: number;
  launchY: number;
  dragging: boolean;
  dragX: number;
  dragY: number;
  aimVX: number;
  aimVY: number;
  keyAngle: number;
  keyPower: number;
  timer: number;
  time: number;
  message: string;
  banner: string;
  bannerTimer: number;
  particles: Particle[];
  popups: Popup[];
  result: string;
  pointerX: number;
  pointerY: number;
  history: string[];
  hangers: number;
  nextId: number;
  computerPlan: { vx: number; vy: number; y: number } | null;
  scoringIds: number[];
  lastFrameText: string;
  inputLock: number;
}

function freshState(): State {
  return {
    status: "ready",
    phase: "aim",
    pucks: [],
    turn: "player",
    shotIndex: 0,
    frame: 1,
    score: { player: 0, computer: 0 },
    framePoints: { player: 0, computer: 0 },
    launchX: PLAY_L + 48,
    launchY: (PLAY_T + PLAY_B) / 2,
    dragging: false,
    dragX: 0,
    dragY: 0,
    aimVX: 0,
    aimVY: 0,
    keyAngle: 0,
    keyPower: 0.62,
    timer: 0,
    time: 0,
    message: "Drag back from your puck and release to slide it toward the scoring zones.",
    banner: "",
    bannerTimer: 0,
    particles: [],
    popups: [],
    result: "",
    pointerX: 300,
    pointerY: 310,
    history: [],
    hangers: 0,
    nextId: 1,
    computerPlan: null,
    scoringIds: [],
    lastFrameText: "",
    inputLock: 0,
  };
}

function create(): State {
  return freshState();
}

function begin(s: State): void {
  if (s.status === "ready") {
    s.status = "playing";
    s.inputLock = 0.3;
    prepareShot(s);
  }
}

function announce(s: State, text: string, duration = 1.6): void {
  s.banner = text;
  s.bannerTimer = duration;
}

function shotsTaken(s: State, side: Side): number {
  return s.pucks.filter((p) => p.side === side).length + s.pucks.filter((p) => !p.onTable && p.side === side && p.falling > 0 && false).length;
}

function clonePucks(pucks: Puck[]): Puck[] {
  return pucks.map((p) => ({ ...p, trail: [] }));
}

function zoneValue(p: Puck): number {
  if (!p.onTable) return 0;
  if (p.x + PUCK_R > PLAY_R) return 4;
  if (p.x >= ZONE_3) return 3;
  if (p.x >= ZONE_2) return 2;
  if (p.x >= ZONE_1) return 1;
  return 0;
}

function computeScore(pucks: Puck[]): { points: Record<Side, number>; ids: number[] } {
  const live = pucks.filter((p) => p.onTable);
  const points: Record<Side, number> = { player: 0, computer: 0 };
  if (live.length === 0) return { points, ids: [] };
  const furthest = (side: Side) => {
    const own = live.filter((p) => p.side === side);
    if (own.length === 0) return -Infinity;
    return Math.max(...own.map((p) => p.x));
  };
  const pf = furthest("player");
  const cf = furthest("computer");
  if (Math.abs(pf - cf) < 0.01) return { points, ids: [] };
  const leader: Side = pf > cf ? "player" : "computer";
  const opponentFar = leader === "player" ? cf : pf;
  const ids: number[] = [];
  for (const p of live) {
    if (p.side !== leader) continue;
    if (p.x <= opponentFar + 0.01) continue;
    const value = zoneValue(p);
    if (value <= 0) continue;
    points[leader] += value;
    ids.push(p.id);
  }
  return { points, ids };
}

function integrate(pucks: Puck[], dt: number, onHit?: (x: number, y: number, strength: number) => void): void {
  for (const p of pucks) {
    if (!p.onTable) continue;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 0) {
      const decel = 150;
      const next = Math.max(0, speed - decel * dt);
      p.vx *= next / speed;
      p.vy *= next / speed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      p.spin *= 1 - dt * 1.5;
    }
    if (p.x - PUCK_R > PLAY_R || p.x + PUCK_R < PLAY_L || p.y - PUCK_R > PLAY_B || p.y + PUCK_R < PLAY_T) {
      // Center beyond an edge means the puck drops off.
    }
    if (p.x > PLAY_R || p.x < PLAY_L || p.y > PLAY_B || p.y < PLAY_T) {
      p.onTable = false;
      p.falling = 0.001;
      p.fallVx = p.vx;
      p.fallVy = p.vy;
      p.vx = 0;
      p.vy = 0;
    }
  }

  const live = pucks.filter((p) => p.onTable);
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        if (!a.onTable || !b.onTable) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = PUCK_R * 2;
        if (dist >= min) continue;
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = min - dist;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const restitution = 0.88;
          const impulse = (-(1 + restitution) * rel) / 2;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          a.spin += (Math.random() - 0.5) * 2;
          b.spin += (Math.random() - 0.5) * 2;
          if (onHit && Math.abs(rel) > 30 && iter === 0) onHit((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(rel));
        }
      }
    }
  }
}

function moving(pucks: Puck[]): boolean {
  return pucks.some((p) => p.onTable && Math.hypot(p.vx, p.vy) > 1.5);
}

function addPuck(s: State, side: Side, x: number, y: number, vx: number, vy: number): void {
  s.pucks.push({
    id: s.nextId++,
    side,
    x,
    y,
    vx,
    vy,
    onTable: true,
    falling: 0,
    fallVx: 0,
    fallVy: 0,
    rot: 0,
    spin: (Math.random() - 0.5) * 4,
    trail: [],
  });
}

function prepareShot(s: State): void {
  s.dragging = false;
  s.aimVX = 0;
  s.aimVY = 0;
  s.launchY = clamp(s.launchY, PLAY_T + PUCK_R + 4, PLAY_B - PUCK_R - 4);
  // Avoid spawning on top of a puck resting near the launch area.
  let y = s.launchY;
  for (let tries = 0; tries < 12; tries++) {
    const blocked = s.pucks.some((p) => p.onTable && Math.hypot(p.x - s.launchX, p.y - y) < PUCK_R * 2.2);
    if (!blocked) break;
    y = PLAY_T + PUCK_R + 6 + ((tries * 37) % (PLAY_B - PLAY_T - PUCK_R * 2 - 12));
  }
  s.launchY = y;
  if (s.turn === "player") {
    s.phase = "aim";
    const left = PUCKS_PER_SIDE - s.pucks.filter((p) => p.side === "player").length;
    s.message = `Your shot • ${left} puck${left === 1 ? "" : "s"} left this frame. Drag back and release.`;
  } else {
    s.phase = "computer";
    s.timer = 0.8;
    s.computerPlan = planComputer(s);
    s.message = "Computer is lining up a shot…";
  }
}

function simulateShot(base: Puck[], side: Side, y: number, vx: number, vy: number): Puck[] {
  const pucks = clonePucks(base.filter((p) => p.onTable));
  pucks.push({
    id: -1,
    side,
    x: PLAY_L + 48,
    y,
    vx,
    vy,
    onTable: true,
    falling: 0,
    fallVx: 0,
    fallVy: 0,
    rot: 0,
    spin: 0,
    trail: [],
  });
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 9; i++) {
    integrate(pucks, dt);
    if (!moving(pucks)) break;
  }
  return pucks;
}

function evaluate(pucks: Puck[], side: Side): number {
  const result = computeScore(pucks);
  const other: Side = side === "player" ? "computer" : "player";
  let value = (result.points[side] - result.points[other]) * 10;
  for (const p of pucks) {
    if (!p.onTable) {
      if (p.side !== side) value += 1.5;
      continue;
    }
    const z = zoneValue(p);
    if (p.side === side) value += z * 1.2 + Math.max(0, p.x - ZONE_1) * 0.004;
    else value -= z * 1.1 + Math.max(0, p.x - ZONE_1) * 0.003;
  }
  return value;
}

function planComputer(s: State): { vx: number; vy: number; y: number } {
  const candidates: { vx: number; vy: number; y: number; score: number }[] = [];
  const opponents = s.pucks.filter((p) => p.onTable && p.side === "player");
  const lanes = [PLAY_T + 30, (PLAY_T + PLAY_B) / 2 - 45, (PLAY_T + PLAY_B) / 2, (PLAY_T + PLAY_B) / 2 + 45, PLAY_B - 30];
  for (const p of opponents) lanes.push(clamp(p.y, PLAY_T + PUCK_R + 3, PLAY_B - PUCK_R - 3));

  const targetsX = [ZONE_1 + 35, ZONE_2 + 35, ZONE_3 + 32, PLAY_R - 5, PLAY_R + 40];
  for (const p of opponents) targetsX.push(p.x + 30);

  for (const y of lanes) {
    const blockedStart = s.pucks.some((p) => p.onTable && Math.hypot(p.x - (PLAY_L + 48), p.y - y) < PUCK_R * 2.1);
    if (blockedStart) continue;
    for (const tx of targetsX) {
      const targetYOptions = [y];
      for (const p of opponents) {
        if (Math.abs(p.y - y) < 90) targetYOptions.push(p.y);
      }
      for (const ty of targetYOptions.slice(0, 4)) {
        const distance = tx - (PLAY_L + 48);
        // Distance under constant deceleration: v^2 = 2 * a * d.
        const speed = Math.sqrt(Math.max(0, 2 * 150 * distance)) * (0.96 + Math.random() * 0.08);
        const dy = ty - y;
        const angle = Math.atan2(dy, Math.max(80, distance));
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const result = simulateShot(s.pucks, "computer", y, vx, vy);
        candidates.push({ vx, vy, y, score: evaluate(result, "computer") + (Math.random() - 0.5) * 2.5 });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length === 0) return { vx: 440, vy: 0, y: (PLAY_T + PLAY_B) / 2 };
  const top = candidates.slice(0, Math.min(4, candidates.length));
  const pick = top[Math.random() < 0.65 ? 0 : Math.floor(Math.random() * top.length)];
  const error = 0.97 + Math.random() * 0.06;
  return {
    vx: pick.vx * error + (Math.random() - 0.5) * 18,
    vy: pick.vy + (Math.random() - 0.5) * 20,
    y: pick.y,
  };
}

function launchPlayer(s: State, vx: number, vy: number): void {
  const speed = Math.hypot(vx, vy);
  if (speed < 60 || vx < 20) {
    s.message = "Pull farther back to give the puck enough speed.";
    return;
  }
  const max = 720;
  if (speed > max) {
    vx *= max / speed;
    vy *= max / speed;
  }
  addPuck(s, "player", s.launchX, s.launchY, vx, vy);
  s.phase = "moving";
  s.dragging = false;
  s.timer = 0;
  s.message = "Puck is sliding…";
}

function afterStop(s: State): void {
  const playerShots = s.pucks.filter((p) => p.side === "player").length;
  const computerShots = s.pucks.filter((p) => p.side === "computer").length;
  s.shotIndex += 1;

  if (playerShots >= PUCKS_PER_SIDE && computerShots >= PUCKS_PER_SIDE) {
    scoreFrame(s);
    return;
  }
  if (s.turn === "player" && computerShots < PUCKS_PER_SIDE) s.turn = "computer";
  else if (s.turn === "computer" && playerShots < PUCKS_PER_SIDE) s.turn = "player";
  else if (playerShots < PUCKS_PER_SIDE) s.turn = "player";
  else s.turn = "computer";
  prepareShot(s);
}

function scoreFrame(s: State): void {
  const result = computeScore(s.pucks);
  s.framePoints = result.points;
  s.scoringIds = result.ids;
  s.score.player += result.points.player;
  s.score.computer += result.points.computer;
  for (const p of s.pucks) {
    if (p.side === "player" && p.onTable && zoneValue(p) === 4 && result.ids.includes(p.id)) s.hangers += 1;
  }
  const text =
    result.points.player > 0
      ? `You score ${result.points.player}`
      : result.points.computer > 0
        ? `Computer scores ${result.points.computer}`
        : "No points this frame";
  s.lastFrameText = `Frame ${s.frame}: ${text}`;
  s.history.unshift(s.lastFrameText);
  s.history = s.history.slice(0, 4);
  announce(s, text, 2.4);
  for (const id of result.ids) {
    const p = s.pucks.find((q) => q.id === id);
    if (!p) continue;
    burst(s.particles, p.x, p.y, p.side === "player" ? "#60a5fa" : "#f87171", 16, 120);
    s.popups.push({
      x: p.x,
      y: p.y - 28,
      text: `+${zoneValue(p)}`,
      color: "#fde68a",
      life: 1.6,
      maxLife: 1.6,
    });
  }
  s.phase = "score";
  s.timer = 2.6;
  s.message = `${text}. Total: you ${s.score.player}, computer ${s.score.computer}.`;
}

function nextFrameOrFinish(s: State): void {
  const reached = s.score.player >= TARGET || s.score.computer >= TARGET;
  const limit = s.frame >= MAX_FRAMES;
  const extraLimit = s.frame >= MAX_FRAMES + 4;
  if ((reached && s.score.player !== s.score.computer) || (limit && s.score.player !== s.score.computer) || extraLimit) {
    if (s.score.player > s.score.computer) {
      s.status = "won";
      s.result = `You won ${s.score.player}–${s.score.computer}.`;
    } else if (s.score.computer > s.score.player) {
      s.status = "over";
      s.result = `Computer won ${s.score.computer}–${s.score.player}.`;
    } else {
      s.status = "over";
      s.result = `The match ended in a ${s.score.player}–${s.score.computer} tie.`;
    }
    s.phase = "done";
    announce(s, s.status === "won" ? "You win!" : s.score.player === s.score.computer ? "Tie game" : "Computer wins", 3);
    return;
  }

  s.frame += 1;
  s.pucks = [];
  s.scoringIds = [];
  s.framePoints = { player: 0, computer: 0 };
  // The side that scored, or trailing side, could lead; alternate the first shot by frame.
  s.turn = s.frame % 2 === 1 ? "player" : "computer";
  if (s.frame > MAX_FRAMES) s.message = `Tie after ${MAX_FRAMES} frames. Extra frame ${s.frame}.`;
  prepareShot(s);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.time += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  const p = input.pointer;
  s.pointerX = p.x;
  s.pointerY = p.y;

  for (const puck of s.pucks) {
    if (!puck.onTable && puck.falling > 0 && puck.falling < 1) {
      puck.falling = Math.min(1, puck.falling + dt * 1.8);
      puck.x += puck.fallVx * dt * 0.4;
      puck.y += puck.fallVy * dt * 0.4 + 90 * dt * puck.falling;
      puck.rot += dt * 5;
    }
  }

  if (s.status !== "playing") return;

  if (s.phase === "moving") {
    s.timer += dt;
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      integrate(s.pucks, dt / steps, (x, y, strength) => {
        if (strength > 80) burst(s.particles, x, y, "#fde7c2", 5, 60);
      });
    }
    for (const puck of s.pucks) {
      if (puck.onTable && Math.hypot(puck.vx, puck.vy) > 20) {
        puck.trail.push({ x: puck.x, y: puck.y });
        if (puck.trail.length > 10) puck.trail.shift();
      } else if (puck.trail.length) {
        puck.trail.shift();
      }
    }
    if ((!moving(s.pucks) && s.timer > 0.25) || s.timer > 10) {
      for (const puck of s.pucks) {
        puck.vx = 0;
        puck.vy = 0;
      }
      afterStop(s);
    }
    return;
  }

  if (s.phase === "score") {
    s.timer -= dt;
    if (s.timer <= 0) nextFrameOrFinish(s);
    return;
  }

  if (s.phase === "computer") {
    s.timer -= dt;
    if (s.timer <= 0) {
      const plan = s.computerPlan ?? planComputer(s);
      let y = plan.y;
      if (s.pucks.some((q) => q.onTable && Math.hypot(q.x - (PLAY_L + 48), q.y - y) < PUCK_R * 2.1)) {
        y = (PLAY_T + PLAY_B) / 2;
      }
      addPuck(s, "computer", PLAY_L + 48, y, plan.vx, plan.vy);
      s.computerPlan = null;
      s.phase = "moving";
      s.timer = 0;
      s.message = "Computer puck is sliding…";
    }
    return;
  }

  if (s.phase !== "aim" || s.turn !== "player") return;

  if (s.inputLock > 0) {
    s.inputLock -= dt;
    s.dragging = false;
    return;
  }

  if (input.down("up") || input.down("w")) s.launchY -= 150 * dt;
  if (input.down("down") || input.down("s")) s.launchY += 150 * dt;
  if (input.down("left") || input.down("a")) s.keyAngle -= 1.1 * dt;
  if (input.down("right") || input.down("d")) s.keyAngle += 1.1 * dt;
  if (input.down("q")) s.keyPower -= 0.5 * dt;
  if (input.down("e")) s.keyPower += 0.5 * dt;
  s.launchY = clamp(s.launchY, PLAY_T + PUCK_R + 3, PLAY_B - PUCK_R - 3);
  s.keyAngle = clamp(s.keyAngle, -0.35, 0.35);
  s.keyPower = clamp(s.keyPower, 0.25, 1);

  if (p.pressed && !p.startedGame) {
    s.dragging = true;
    s.dragX = p.x;
    s.dragY = p.y;
    if (Math.abs(p.x - s.launchX) < 50 && p.x < s.launchX + 60) {
      s.launchY = clamp(p.y, PLAY_T + PUCK_R + 3, PLAY_B - PUCK_R - 3);
      s.dragY = p.y;
    }
  }

  if (s.dragging && p.down) {
    const dx = s.dragX - p.x;
    const dy = s.dragY - p.y;
    if (dx < 8 && Math.abs(p.x - s.launchX) < 45) {
      s.launchY = clamp(p.y, PLAY_T + PUCK_R + 3, PLAY_B - PUCK_R - 3);
    }
    const pull = Math.hypot(dx, dy);
    const powerScale = 3.1;
    s.aimVX = dx * powerScale;
    s.aimVY = dy * powerScale;
    void pull;
  }

  if (s.dragging && (p.released || !p.down)) {
    const vx = s.aimVX;
    const vy = s.aimVY;
    s.dragging = false;
    if (Math.hypot(vx, vy) >= 60) launchPlayer(s, vx, vy);
    s.aimVX = 0;
    s.aimVY = 0;
  }

  if (input.pressed("space") || input.pressed("enter")) {
    const speed = 260 + s.keyPower * 440;
    launchPlayer(s, Math.cos(s.keyAngle) * speed, Math.sin(s.keyAngle) * speed);
  }
}

function drawWood(ctx: CanvasRenderingContext2D): void {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#1b1410");
  bg.addColorStop(1, "#0d0a08");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Table body shadow and rails
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, TABLE_L - 8, TABLE_T - 4, TABLE_R - TABLE_L + 26, TABLE_B - TABLE_T + 34, 18);
  ctx.fill();

  const rail = ctx.createLinearGradient(0, TABLE_T - 18, 0, TABLE_B + 18);
  rail.addColorStop(0, "#6b3f22");
  rail.addColorStop(0.5, "#3f2414");
  rail.addColorStop(1, "#2a170d");
  ctx.fillStyle = rail;
  roundRect(ctx, TABLE_L - 18, TABLE_T - 18, TABLE_R - TABLE_L + 36, TABLE_B - TABLE_T + 36, 16);
  ctx.fill();

  const surface = ctx.createLinearGradient(0, PLAY_T, 0, PLAY_B);
  surface.addColorStop(0, "#d7a15f");
  surface.addColorStop(0.18, "#e8bb7c");
  surface.addColorStop(0.5, "#efc98f");
  surface.addColorStop(0.82, "#e2b275");
  surface.addColorStop(1, "#c98f50");
  ctx.fillStyle = surface;
  ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);

  // Grain
  ctx.save();
  ctx.beginPath();
  ctx.rect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);
  ctx.clip();
  for (let i = 0; i < 46; i++) {
    const y = PLAY_T + i * 4.6;
    ctx.strokeStyle = `rgba(120, 70, 28, ${0.05 + (i % 3) * 0.025})`;
    ctx.lineWidth = 1 + (i % 2) * 0.6;
    ctx.beginPath();
    ctx.moveTo(PLAY_L, y);
    for (let x = PLAY_L; x <= PLAY_R; x += 40) {
      ctx.lineTo(x, y + Math.sin(x * 0.025 + i) * 1.6);
    }
    ctx.stroke();
  }
  // Board seams
  ctx.strokeStyle = "rgba(90, 50, 20, 0.18)";
  for (let y = PLAY_T + 34; y < PLAY_B; y += 34) {
    ctx.beginPath();
    ctx.moveTo(PLAY_L, y);
    ctx.lineTo(PLAY_R, y);
    ctx.stroke();
  }

  const zones: [number, number, string, string][] = [
    [ZONE_1, ZONE_2, "rgba(37, 99, 235, 0.16)", "1"],
    [ZONE_2, ZONE_3, "rgba(220, 38, 38, 0.15)", "2"],
    [ZONE_3, PLAY_R, "rgba(22, 163, 74, 0.17)", "3"],
  ];
  for (const [x0, x1, color, label] of zones) {
    ctx.fillStyle = color;
    ctx.fillRect(x0, PLAY_T, x1 - x0, PLAY_B - PLAY_T);
    ctx.fillStyle = "rgba(70, 35, 12, 0.38)";
    ctx.font = "900 54px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, (x0 + x1) / 2, (PLAY_T + PLAY_B) / 2);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(60, 30, 10, 0.75)";
  ctx.lineWidth = 3;
  for (const x of [ZONE_1, ZONE_2, ZONE_3]) {
    ctx.beginPath();
    ctx.moveTo(x, PLAY_T);
    ctx.lineTo(x, PLAY_B);
    ctx.stroke();
  }

  // Foul / launch line
  ctx.strokeStyle = "rgba(60, 30, 10, 0.55)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(PLAY_L + 105, PLAY_T);
  ctx.lineTo(PLAY_L + 105, PLAY_B);
  ctx.stroke();
  ctx.setLineDash([]);

  // Far edge highlight for hangers
  ctx.fillStyle = "#facc15";
  ctx.fillRect(PLAY_R - 3, PLAY_T, 4, PLAY_B - PLAY_T);
  ctx.fillStyle = "#fde68a";
  ctx.font = "800 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.save();
  ctx.translate(PLAY_R + 12, (PLAY_T + PLAY_B) / 2);
  ctx.rotate(Math.PI / 2);
  ctx.fillText("HANGER  4", 0, 0);
  ctx.restore();

  // Gloss
  const gloss = ctx.createLinearGradient(0, PLAY_T, 0, PLAY_B);
  gloss.addColorStop(0, "rgba(255,255,255,0.18)");
  gloss.addColorStop(0.25, "rgba(255,255,255,0)");
  gloss.addColorStop(1, "rgba(0,0,0,0.08)");
  ctx.fillStyle = gloss;
  ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);

  // Silicone specks
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  for (let i = 0; i < 70; i++) {
    const x = PLAY_L + ((i * 97) % (PLAY_R - PLAY_L));
    const y = PLAY_T + ((i * 53) % (PLAY_B - PLAY_T));
    circle(ctx, x, y, 0.9);
    ctx.fill();
  }
}

function drawPuck(ctx: CanvasRenderingContext2D, x: number, y: number, side: Side, rot: number, alpha = 1, scale = 1, highlight = false): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(4, 6, PUCK_R, PUCK_R * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  if (highlight) {
    ctx.strokeStyle = "rgba(253, 224, 71, 0.95)";
    ctx.lineWidth = 3;
    circle(ctx, 0, 0, PUCK_R + 5);
    ctx.stroke();
  }

  const colors = side === "player" ? ["#93c5fd", "#2563eb", "#1e3a8a"] : ["#fca5a5", "#dc2626", "#7f1d1d"];
  const g = ctx.createRadialGradient(-6, -7, 2, 0, 0, PUCK_R);
  g.addColorStop(0, colors[0]);
  g.addColorStop(0.55, colors[1]);
  g.addColorStop(1, colors[2]);
  ctx.fillStyle = g;
  circle(ctx, 0, 0, PUCK_R);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.5;
  circle(ctx, 0, 0, PUCK_R - 1);
  ctx.stroke();

  ctx.rotate(rot);
  ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
  circle(ctx, 0, 0, PUCK_R * 0.48);
  ctx.fill();
  ctx.strokeStyle = side === "player" ? "#bfdbfe" : "#fecaca";
  ctx.lineWidth = 2;
  circle(ctx, 0, 0, PUCK_R * 0.48);
  ctx.stroke();
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(4.5, 3.5);
  ctx.lineTo(-4.5, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeader(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, 70, 22, 820, 126, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(217, 171, 78, 0.4)";
  ctx.lineWidth = 2;
  roundRect(ctx, 70, 22, 820, 126, 16);
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#f5e6c8";
  ctx.font = "800 24px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Table Shuffleboard", 94, 52);
  ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = "#cbb892";
  ctx.fillText(`First to ${TARGET}  •  Frame ${s.frame}${s.frame > MAX_FRAMES ? " (extra)" : ` of up to ${MAX_FRAMES}`}`, 94, 80);

  const scoreBox = (x: number, label: string, side: Side, color: string) => {
    const active = s.turn === side && s.status === "playing" && s.phase !== "score";
    ctx.fillStyle = active ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.25)";
    roundRect(ctx, x, 36, 130, 96, 12);
    ctx.fill();
    ctx.strokeStyle = active ? color : "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    roundRect(ctx, x, 36, 130, 96, 12);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.font = "800 14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(label, x + 65, 55);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 38px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(String(s.score[side]), x + 65, 91);
    const used = s.pucks.filter((p) => p.side === side).length;
    const left = s.phase === "score" || s.phase === "done" ? 0 : Math.max(0, PUCKS_PER_SIDE - used);
    for (let i = 0; i < PUCKS_PER_SIDE; i++) {
      ctx.fillStyle = i < left ? color : "rgba(255,255,255,0.15)";
      circle(ctx, x + 32 + i * 22, 119, 6);
      ctx.fill();
    }
  };
  scoreBox(470, "YOU", "player", "#60a5fa");
  scoreBox(612, "COMPUTER", "computer", "#f87171");

  ctx.textAlign = "left";
  ctx.fillStyle = "#e7dcc3";
  ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
  const lines = s.history.length ? s.history.slice(0, 3) : ["Only pucks ahead of the", "opponent’s farthest puck score."];
  lines.forEach((line, i) => ctx.fillText(line, 756 - 0, 52 + i * 22));

  ctx.fillStyle = "#cbb892";
  ctx.font = "500 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Zones 1 • 2 • 3     Hanging over the end: 4", 94, 108);
  ctx.fillText("Pucks knocked off the table score nothing.", 94, 128);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawWood(ctx);
  drawHeader(ctx, s);

  for (const puck of s.pucks) {
    if (puck.trail.length > 1) {
      ctx.strokeStyle = puck.side === "player" ? "rgba(147,197,253,0.25)" : "rgba(252,165,165,0.25)";
      ctx.lineWidth = PUCK_R;
      ctx.lineCap = "round";
      ctx.beginPath();
      puck.trail.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
    }
  }

  const ordered = [...s.pucks].sort((a, b) => a.y - b.y);
  for (const puck of ordered) {
    if (!puck.onTable) {
      if (puck.falling < 1) {
        drawPuck(ctx, puck.x, puck.y, puck.side, puck.rot, 1 - puck.falling, 1 - puck.falling * 0.35);
      }
      continue;
    }
    drawPuck(ctx, puck.x, puck.y, puck.side, puck.rot, 1, 1, s.scoringIds.includes(puck.id));
    const value = zoneValue(puck);
    if (value > 0 && s.phase !== "moving") {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      roundRect(ctx, puck.x - 10, puck.y + PUCK_R + 2, 20, 15, 4);
      ctx.fill();
      ctx.fillStyle = "#fde68a";
      ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(value), puck.x, puck.y + PUCK_R + 10);
    }
  }

  if (s.status === "playing" && s.phase === "aim" && s.turn === "player") {
    drawPuck(ctx, s.launchX, s.launchY, "player", time * 0.5, 1, 1 + Math.sin(time * 4) * 0.03);

    let vx = s.aimVX;
    let vy = s.aimVY;
    let show = s.dragging && Math.hypot(vx, vy) > 20;
    if (!show && (s.keyAngle !== 0 || true)) {
      // Keyboard preview is subtle.
      const speed = 260 + s.keyPower * 440;
      if (!s.dragging) {
        vx = Math.cos(s.keyAngle) * speed;
        vy = Math.sin(s.keyAngle) * speed;
        show = false;
      }
    }
    if (s.dragging && show) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.launchX, s.launchY);
      ctx.lineTo(s.pointerX, s.pointerY);
      ctx.stroke();

      // Predicted path without collisions.
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.setLineDash([6, 7]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      let x = s.launchX;
      let y = s.launchY;
      let pvx = vx;
      let pvy = vy;
      ctx.moveTo(x, y);
      for (let i = 0; i < 180; i++) {
        const step = 1 / 60;
        const speed = Math.hypot(pvx, pvy);
        if (speed < 2) break;
        const next = Math.max(0, speed - 150 * step);
        pvx *= next / speed;
        pvy *= next / speed;
        x += pvx * step;
        y += pvy * step;
        ctx.lineTo(x, y);
        if (x > PLAY_R || y < PLAY_T || y > PLAY_B) break;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const power = clamp(Math.hypot(vx, vy) / 720, 0, 1);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      roundRect(ctx, s.launchX - 40, s.launchY - 52, 80, 22, 6);
      ctx.fill();
      ctx.fillStyle = "#fde68a";
      ctx.font = "800 12px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`Power ${Math.round(power * 100)}%`, s.launchX, s.launchY - 41);
    } else {
      const speed = 260 + s.keyPower * 440;
      const ex = s.launchX + Math.cos(s.keyAngle) * 90;
      const ey = s.launchY + Math.sin(s.keyAngle) * 90;
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.launchX + 20, s.launchY);
      ctx.lineTo(ex + Math.cos(s.keyAngle) * speed * 0.15, ey + Math.sin(s.keyAngle) * speed * 0.15);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (s.status === "playing" && s.phase === "computer" && s.computerPlan) {
    drawPuck(ctx, PLAY_L + 48, s.computerPlan.y, "computer", 0, 0.75 + Math.sin(time * 6) * 0.2);
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  ctx.fillStyle = "rgba(0,0,0,0.5)";
  roundRect(ctx, 170, H - 112, 620, 34, 10);
  ctx.fill();
  ctx.fillStyle = "#f5f0e6";
  ctx.font = "600 14px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(s.message, W / 2, H - 95);

  ctx.fillStyle = "rgba(231, 220, 195, 0.65)";
  ctx.font = "500 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Scoring: the player with the puck closest to the far end scores every own puck beyond the opponent’s closest puck.", W / 2, H - 52);
  ctx.fillText("Keyboard: ↑↓ position • ←→ angle • Q/E power • Space to slide", W / 2, H - 30);

  if (s.bannerTimer > 0 && s.banner) {
    ctx.save();
    ctx.globalAlpha = clamp(s.bannerTimer * 2, 0, 1);
    ctx.fillStyle = "rgba(20, 12, 8, 0.84)";
    roundRect(ctx, W / 2 - 190, 158, 380, 48, 14);
    ctx.fill();
    ctx.strokeStyle = "#d9ab4e";
    ctx.lineWidth = 2;
    roundRect(ctx, W / 2 - 190, 158, 380, 48, 14);
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 23px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(s.banner, W / 2, 182);
    ctx.restore();
  }

  if (s.status === "won" || s.status === "over") {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(30, 20, 14, 0.95)";
    roundRect(ctx, W / 2 - 230, 190, 460, 170, 18);
    ctx.fill();
    ctx.strokeStyle = s.status === "won" ? "#facc15" : "#f87171";
    ctx.lineWidth = 2;
    roundRect(ctx, W / 2 - 230, 190, 460, 170, 18);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = s.status === "won" ? "#fde68a" : "#fca5a5";
    ctx.font = "800 34px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(s.status === "won" ? "You win!" : s.score.player === s.score.computer ? "Tie game" : "Computer wins", W / 2, 245);
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "700 22px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`You ${s.score.player}   •   Computer ${s.score.computer}`, W / 2, 292);
    ctx.fillStyle = "#cbb892";
    ctx.font = "500 14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`${s.frame} frame${s.frame === 1 ? "" : "s"} played`, W / 2, 328);
  }
}

function hud(s: State) {
  const ended = s.status === "won" || s.status === "over";
  void shotsTaken;
  return {
    score: s.score.player,
    status: s.status,
    title: ended ? (s.status === "won" ? "You won" : s.score.player === s.score.computer ? "Tie game" : "Computer won") : "Shuffleboard",
    stats: [
      { label: "You", value: String(s.score.player) },
      { label: "Computer", value: String(s.score.computer) },
      { label: "Frame", value: String(s.frame) },
      { label: "Target", value: String(TARGET) },
    ],
    message: ended ? s.result : s.message,
    summary: ended
      ? `Shuffleboard • ${s.result} Played ${s.frame} frame${s.frame === 1 ? "" : "s"}.`
      : `Shuffleboard • you ${s.score.player}, computer ${s.score.computer} • frame ${s.frame}`,
  };
}

export const shuffleboard: VideoDefinition<State> = {
  slug: "shuffleboard",
  width: W,
  height: H,
  hint: "Drag backward from your puck and release to slide it down the table. Move it up or down before shooting. Knock opposing pucks off to take the scoring zones. First to 15.",
  startLabel: "Click, tap, or press Space to start",
  touchButtons: [
    { label: "▲", key: "up", hold: true },
    { label: "▼", key: "down", hold: true },
    { label: "Angle ◀", key: "left", hold: true },
    { label: "Angle ▶", key: "right", hold: true },
    { label: "Power −", key: "q", hold: true },
    { label: "Power +", key: "e", hold: true },
    { label: "Slide", key: "space" },
  ],
  create,
  begin,
  update,
  draw,
  hud,
  restart(s) {
    Object.assign(s, freshState());
  },
};
