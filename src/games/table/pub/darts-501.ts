import {
  burst,
  circle,
  clamp,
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
} from "../../video/runtime";

const W = 960;
const H = 640;
const BX = 318;
const BY = 326;
const BR = 236;
const LEGS_TO_WIN = 2;
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

const INNER_BULL = 6.35 / 170;
const OUTER_BULL = 15.9 / 170;
const TRIPLE_IN = 99 / 170;
const TRIPLE_OUT = 107 / 170;
const DOUBLE_IN = 162 / 170;

type Side = "player" | "computer";
type Phase = "aim" | "flight" | "settle" | "handoff" | "leg";

interface Hit {
  value: number;
  mult: 0 | 1 | 2 | 3;
  label: string;
  segment: number;
  isDouble: boolean;
}

interface StuckDart {
  x: number;
  y: number;
  angle: number;
  side: Side;
  alpha: number;
}

interface FlyingDart {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number;
  duration: number;
  side: Side;
  hit: Hit;
}

interface DartOption {
  value: number;
  mult: 1 | 2 | 3;
  label: string;
  segment: number;
  ring: "single" | "double" | "triple" | "outer" | "inner";
}

interface State {
  status: VideoStatus;
  phase: Phase;
  turn: Side;
  legStarter: Side;
  scores: Record<Side, number>;
  turnStart: number;
  legs: Record<Side, number>;
  leg: number;
  dartsLeft: number;
  turnHits: Hit[];
  turnPoints: number;
  stuck: StuckDart[];
  flying: FlyingDart | null;
  timer: number;
  aimX: number;
  aimY: number;
  keyAim: boolean;
  pointerX: number;
  pointerY: number;
  holding: boolean;
  holdTime: number;
  holdSource: "pointer" | "key" | null;
  spaceWasDown: boolean;
  tremor: number;
  time: number;
  message: string;
  messageTimer: number;
  banner: string;
  bannerTimer: number;
  lastHit: string;
  bustFlash: number;
  playerPointsScored: number;
  playerDarts: number;
  computerDarts: number;
  bestTurn: number;
  particles: Particle[];
  popups: Popup[];
  result: string;
  checkout: string;
  aiTarget: { x: number; y: number } | null;
  legWinner: Side | null;
}

const DARTS: DartOption[] = (() => {
  const list: DartOption[] = [];
  for (const n of ORDER) {
    list.push({ value: n, mult: 1, label: `${n}`, segment: n, ring: "single" });
    list.push({ value: n * 2, mult: 2, label: `D${n}`, segment: n, ring: "double" });
    list.push({ value: n * 3, mult: 3, label: `T${n}`, segment: n, ring: "triple" });
  }
  list.push({ value: 25, mult: 1, label: "25", segment: 25, ring: "outer" });
  list.push({ value: 50, mult: 2, label: "Bull", segment: 50, ring: "inner" });
  return list;
})();

function gauss(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function hitAt(x: number, y: number): Hit {
  const dx = x - BX;
  const dy = y - BY;
  const r = Math.hypot(dx, dy) / BR;
  if (r > 1) return { value: 0, mult: 0, label: "Miss", segment: 0, isDouble: false };
  if (r <= INNER_BULL) return { value: 50, mult: 2, label: "Bull", segment: 50, isDouble: true };
  if (r <= OUTER_BULL) return { value: 25, mult: 1, label: "25", segment: 25, isDouble: false };

  let fromTop = Math.atan2(dx, -dy);
  if (fromTop < 0) fromTop += Math.PI * 2;
  const index = Math.round(fromTop / (Math.PI / 10)) % 20;
  const segment = ORDER[index];

  if (r >= TRIPLE_IN && r <= TRIPLE_OUT) {
    return { value: segment * 3, mult: 3, label: `T${segment}`, segment, isDouble: false };
  }
  if (r >= DOUBLE_IN) {
    return { value: segment * 2, mult: 2, label: `D${segment}`, segment, isDouble: true };
  }
  return { value: segment, mult: 1, label: `${segment}`, segment, isDouble: false };
}

function segmentAngle(segment: number): number {
  const index = ORDER.indexOf(segment);
  return -Math.PI / 2 + index * (Math.PI / 10);
}

function pointFor(option: DartOption): { x: number; y: number } {
  if (option.ring === "inner") return { x: BX, y: BY };
  if (option.ring === "outer") {
    const a = Math.random() * Math.PI * 2;
    const r = BR * (INNER_BULL + OUTER_BULL) * 0.5;
    return { x: BX + Math.cos(a) * r, y: BY + Math.sin(a) * r };
  }
  const angle = segmentAngle(option.segment);
  let radius = (OUTER_BULL + TRIPLE_IN) * 0.5;
  if (option.ring === "triple") radius = (TRIPLE_IN + TRIPLE_OUT) * 0.5;
  if (option.ring === "double") radius = (DOUBLE_IN + 1) * 0.5;
  if (option.ring === "single" && Math.random() < 0.55) radius = (TRIPLE_OUT + DOUBLE_IN) * 0.5;
  return { x: BX + Math.cos(angle) * BR * radius, y: BY + Math.sin(angle) * BR * radius };
}

function routeScore(route: DartOption[]): number {
  let score = 0;
  for (const d of route) {
    if (d.label === "Bull") score += 1;
    else if (d.mult === 3) score += 4 + d.segment / 10;
    else if (d.mult === 2) score += d.segment >= 16 || d.segment % 2 === 0 ? 3 : 1;
    else if (d.value === 25) score += 1;
    else score += 2;
  }
  score -= (route.length - 1) * 12;
  const finish = route[route.length - 1];
  if (finish.ring === "double" && [20, 16, 18, 12, 10, 8, 4, 2].includes(finish.segment)) score += 3;
  return score;
}

function findCheckout(remaining: number, darts: number): DartOption[] | null {
  if (remaining < 2 || remaining > 170 || darts <= 0) return null;
  let best: DartOption[] | null = null;
  let bestScore = -Infinity;

  const consider = (route: DartOption[]) => {
    const last = route[route.length - 1];
    if (last.mult !== 2) return;
    const total = route.reduce((sum, d) => sum + d.value, 0);
    if (total !== remaining) return;
    const score = routeScore(route);
    if (score > bestScore) {
      bestScore = score;
      best = route;
    }
  };

  const finishes = DARTS.filter((d) => d.mult === 2);
  for (const a of finishes) consider([a]);
  if (darts >= 2) {
    for (const a of DARTS) {
      for (const b of finishes) consider([a, b]);
    }
  }
  if (darts >= 3) {
    const openers = DARTS.filter((d) => d.value >= 10 || d.mult >= 2);
    for (const a of openers) {
      for (const b of openers) {
        const left = remaining - a.value - b.value;
        if (left < 2 || left > 50) continue;
        for (const c of finishes) {
          if (c.value === left) consider([a, b, c]);
        }
      }
    }
  }
  return best;
}

function suggestion(remaining: number, darts: number): string {
  const route = findCheckout(remaining, darts);
  if (route) return `Checkout: ${route.map((d) => d.label).join("  ")}`;
  if (remaining === 1) return "Score of 1 cannot finish on a double";
  if (remaining > 170) return "Aim for Treble 20";
  if (darts < 3 && remaining > 50) return "Set up a double for next turn";
  return "No finish with the darts left";
}

function freshState(): State {
  return {
    status: "ready",
    phase: "aim",
    turn: "player",
    legStarter: "player",
    scores: { player: 501, computer: 501 },
    turnStart: 501,
    legs: { player: 0, computer: 0 },
    leg: 1,
    dartsLeft: 3,
    turnHits: [],
    turnPoints: 0,
    stuck: [],
    flying: null,
    timer: 0,
    aimX: BX,
    aimY: BY - BR * 0.6,
    keyAim: false,
    pointerX: BX,
    pointerY: BY,
    holding: false,
    holdTime: 0,
    holdSource: null,
    spaceWasDown: false,
    tremor: 0,
    time: 0,
    message: "Your throw. Aim and release when the focus ring is tight.",
    messageTimer: 0,
    banner: "",
    bannerTimer: 0,
    lastHit: "—",
    bustFlash: 0,
    playerPointsScored: 0,
    playerDarts: 0,
    computerDarts: 0,
    bestTurn: 0,
    particles: [],
    popups: [],
    result: "",
    checkout: "",
    aiTarget: null,
    legWinner: null,
  };
}

function create(): State {
  return freshState();
}

function begin(s: State): void {
  if (s.status === "ready") {
    s.status = "playing";
    // A key used to start the match must be released before it can throw.
    s.spaceWasDown = true;
  }
}

function copyInto(target: State, source: State): void {
  Object.assign(target, source);
}

function announce(s: State, text: string, duration = 1.6): void {
  s.banner = text;
  s.bannerTimer = duration;
}

function steadiness(holdTime: number, holding: boolean): number {
  if (!holding) return 0.55;
  // Best focus arrives after a short steady hold, then the hand begins to tire.
  if (holdTime < 0.7) return 0.45 + (holdTime / 0.7) * 0.55;
  if (holdTime < 1.15) return 1;
  return clamp(1 - (holdTime - 1.15) * 0.55, 0.25, 1);
}

function spreadFor(quality: number): number {
  return 5.5 + (1 - quality) * 24;
}

function tremorOffset(s: State, quality: number): { x: number; y: number } {
  const amp = (1 - quality) * 13 + 2.5;
  return {
    x: Math.sin(s.time * 5.1) * amp + Math.sin(s.time * 8.7 + 1.3) * amp * 0.45,
    y: Math.cos(s.time * 4.3 + 0.4) * amp + Math.sin(s.time * 7.9) * amp * 0.4,
  };
}

function startFlight(s: State, side: Side, x: number, y: number): void {
  let tx = x;
  let ty = y;
  for (const dart of s.stuck) {
    const d = Math.hypot(dart.x - tx, dart.y - ty);
    if (d < 7) {
      const a = Math.atan2(ty - dart.y, tx - dart.x) + (Math.random() - 0.5) * 0.8;
      const push = 8 + Math.random() * 5;
      tx += Math.cos(a || 0) * push;
      ty += Math.sin(a || 0) * push;
    }
  }
  tx = clamp(tx, 20, W - 20);
  ty = clamp(ty, 20, H - 20);
  const fromX = side === "player" ? W * 0.34 + (Math.random() - 0.5) * 40 : W * 0.42;
  const fromY = H + 30;
  s.flying = {
    fromX,
    fromY,
    toX: tx,
    toY: ty,
    t: 0,
    duration: side === "player" ? 0.34 : 0.42,
    side,
    hit: hitAt(tx, ty),
  };
  s.phase = "flight";
  s.holding = false;
  s.holdSource = null;
  s.holdTime = 0;
}

function playerThrow(s: State): void {
  if (s.turn !== "player" || s.phase !== "aim" || s.status !== "playing") return;
  const quality = steadiness(s.holdTime, s.holding || s.holdTime > 0);
  const tremor = tremorOffset(s, quality);
  const spread = spreadFor(quality);
  const x = s.aimX + tremor.x + gauss() * spread * 0.55;
  const y = s.aimY + tremor.y + gauss() * spread * 0.55;
  startFlight(s, "player", x, y);
  s.playerDarts += 1;
}

function chooseAiTarget(s: State): DartOption {
  const remaining = s.scores.computer;
  const route = findCheckout(remaining, s.dartsLeft);
  if (route) {
    if (Math.random() < 0.08) {
      const alternatives = DARTS.filter((d) => d.mult === 3);
      return alternatives[Math.floor(Math.random() * alternatives.length)];
    }
    return route[0];
  }

  // Leave a finishable double when close, and avoid leaving 1.
  if (remaining <= 60 && remaining > 40) {
    const leave = remaining - 40;
    const single = DARTS.find((d) => d.mult === 1 && d.segment === leave && d.ring === "single");
    if (single && leave !== 1) return single;
  }
  if (remaining <= 40 && remaining % 2 === 1 && remaining > 1) {
    const target = Math.min(19, remaining - 2);
    const single = DARTS.find((d) => d.ring === "single" && d.segment === target);
    if (single) return single;
  }
  if (remaining === 50) return DARTS.find((d) => d.ring === "inner") ?? DARTS[0];

  const roll = Math.random();
  if (roll < 0.72) return DARTS.find((d) => d.label === "T20") ?? DARTS[0];
  if (roll < 0.86) return DARTS.find((d) => d.label === "T19") ?? DARTS[0];
  if (roll < 0.94) return DARTS.find((d) => d.label === "T18") ?? DARTS[0];
  return DARTS.find((d) => d.label === "20") ?? DARTS[0];
}

function computerThrow(s: State): void {
  const option = chooseAiTarget(s);
  const target = pointFor(option);
  const pressure = s.scores.computer <= 170 ? 0.88 : 1;
  const spread = (15 + Math.random() * 8) * pressure;
  const x = target.x + gauss() * spread;
  const y = target.y + gauss() * spread;
  s.aiTarget = null;
  startFlight(s, "computer", x, y);
  s.computerDarts += 1;
}

function finishLeg(s: State, winner: Side): void {
  s.legs[winner] += 1;
  s.legWinner = winner;
  if (winner === "player") {
    s.playerPointsScored += 25;
    burst(s.particles, BX, BY, "#facc15", 40, 280);
    burst(s.particles, BX, BY, "#ef4444", 24, 220);
  }
  const name = winner === "player" ? "You" : "Computer";
  if (s.legs[winner] >= LEGS_TO_WIN) {
    s.status = winner === "player" ? "won" : "over";
    s.result =
      winner === "player"
        ? `You won the match ${s.legs.player}–${s.legs.computer} in legs.`
        : `Computer won the match ${s.legs.computer}–${s.legs.player} in legs.`;
    announce(s, winner === "player" ? "You win the match!" : "Computer wins the match", 4);
    s.phase = "settle";
    return;
  }
  announce(s, `${name} win${winner === "player" ? "" : "s"} leg ${s.leg}!`, 2.2);
  s.phase = "leg";
  s.timer = 2.2;
}

function nextLeg(s: State): void {
  s.leg += 1;
  s.legStarter = s.legStarter === "player" ? "computer" : "player";
  s.turn = s.legStarter;
  s.scores.player = 501;
  s.scores.computer = 501;
  s.turnStart = 501;
  s.dartsLeft = 3;
  s.turnHits = [];
  s.turnPoints = 0;
  s.stuck = [];
  s.flying = null;
  s.legWinner = null;
  s.holding = false;
  s.holdSource = null;
  s.timer = 0.7;
  s.phase = "handoff";
  s.message =
    s.turn === "player"
      ? `Leg ${s.leg}. You throw first.`
      : `Leg ${s.leg}. Computer throws first.`;
  s.checkout = suggestion(501, 3);
}

function endTurn(s: State, bust: boolean): void {
  if (bust) {
    s.scores[s.turn] = s.turnStart;
    s.bustFlash = 1;
    const name = s.turn === "player" ? "You" : "Computer";
    announce(s, `${name} bust${s.turn === "player" ? "" : "s"}! Score returns to ${s.turnStart}`, 1.5);
    s.popups.push({
      x: BX,
      y: BY - 40,
      text: "BUST",
      color: "#fca5a5",
      life: 1.2,
      maxLife: 1.2,
    });
  } else if (s.turn === "player") {
    s.bestTurn = Math.max(s.bestTurn, s.turnPoints);
    if (s.turnPoints >= 100) {
      s.popups.push({
        x: BX,
        y: 70,
        text: s.turnPoints === 180 ? "180!" : `${s.turnPoints} scored`,
        color: "#fde68a",
        life: 1.2,
        maxLife: 1.2,
      });
    }
  }
  s.turn = s.turn === "player" ? "computer" : "player";
  s.turnStart = s.scores[s.turn];
  s.dartsLeft = 3;
  s.turnHits = [];
  s.turnPoints = 0;
  s.phase = "handoff";
  s.timer = bust ? 1.25 : 0.85;
  s.stuck.forEach((d) => {
    d.alpha = 0.55;
  });
}

function applyHit(s: State): void {
  const dart = s.flying;
  if (!dart) return;
  const hit = dart.hit;
  const side = dart.side;
  s.stuck.push({
    x: dart.toX,
    y: dart.toY,
    angle: Math.atan2(dart.toY - dart.fromY, dart.toX - dart.fromX) + Math.PI / 2 + (Math.random() - 0.5) * 0.3,
    side,
    alpha: 1,
  });
  if (s.stuck.length > 6) s.stuck.shift();
  s.flying = null;
  s.turnHits.push(hit);
  s.dartsLeft -= 1;
  s.lastHit = `${side === "player" ? "You" : "Computer"}: ${hit.label}${hit.value ? ` (${hit.value})` : ""}`;

  const color = hit.value >= 50 ? "#fde68a" : hit.mult === 3 ? "#86efac" : hit.mult === 2 ? "#fca5a5" : "#f8fafc";
  s.popups.push({
    x: clamp(dart.toX, 50, 590),
    y: Math.max(40, dart.toY - 26),
    text: hit.value === 0 ? "Miss" : hit.label,
    color,
    life: 0.9,
    maxLife: 0.9,
  });
  if (hit.value > 0) {
    burst(s.particles, dart.toX, dart.toY, hit.mult >= 2 ? "#fbbf24" : "#e7e5e4", hit.mult === 3 || hit.value === 50 ? 14 : 6, 90);
  }

  const before = s.scores[side];
  const after = before - hit.value;
  const bust = after < 0 || after === 1 || (after === 0 && !hit.isDouble);

  if (bust) {
    endTurn(s, true);
    return;
  }

  s.scores[side] = after;
  s.turnPoints += hit.value;
  if (side === "player") s.playerPointsScored += hit.value;

  if (after === 0 && hit.isDouble) {
    finishLeg(s, side);
    return;
  }

  if (s.dartsLeft <= 0) {
    endTurn(s, false);
    return;
  }

  s.phase = "settle";
  s.timer = side === "player" ? 0.35 : 0.65;
}

function prepareTurn(s: State): void {
  if (s.turn === "player") {
    s.phase = "aim";
    s.message = `Your throw • ${s.dartsLeft} dart${s.dartsLeft === 1 ? "" : "s"} left • ${suggestion(s.scores.player, s.dartsLeft)}`;
  } else {
    s.phase = "handoff";
    s.timer = 0.75;
    s.message = "Computer is aiming…";
    const option = chooseAiTarget(s);
    s.aiTarget = pointFor(option);
  }
  s.checkout = suggestion(s.scores.player, s.turn === "player" ? s.dartsLeft : 3);
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.time += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  s.bustFlash = Math.max(0, s.bustFlash - dt * 1.5);
  s.messageTimer = Math.max(0, s.messageTimer - dt);

  const p = input.pointer;
  const pointerMoved = Math.hypot(p.x - s.pointerX, p.y - s.pointerY) > 0.5;
  s.pointerX = p.x;
  s.pointerY = p.y;

  if (s.status !== "playing") {
    s.spaceWasDown = input.down("space");
    return;
  }

  const speed = 260;
  let keyMoved = false;
  if (input.down("left") || input.down("a")) {
    s.aimX -= speed * dt;
    keyMoved = true;
  }
  if (input.down("right") || input.down("d")) {
    s.aimX += speed * dt;
    keyMoved = true;
  }
  if (input.down("up") || input.down("w")) {
    s.aimY -= speed * dt;
    keyMoved = true;
  }
  if (input.down("down") || input.down("s")) {
    s.aimY += speed * dt;
    keyMoved = true;
  }
  if (keyMoved) s.keyAim = true;
  if (pointerMoved && !keyMoved) {
    s.keyAim = false;
  }
  if (!s.keyAim && (p.moved || pointerMoved || p.down)) {
    s.aimX = p.x;
    s.aimY = p.y;
  }
  s.aimX = clamp(s.aimX, 8, 630);
  s.aimY = clamp(s.aimY, 8, H - 8);

  const spaceDown = input.down("space") || input.down("enter");
  const canThrow = s.turn === "player" && s.phase === "aim";

  if (canThrow) {
    if (p.pressed && !p.startedGame && !s.holding) {
      s.holding = true;
      s.holdSource = "pointer";
      s.holdTime = 0;
    }
    if (!s.holding && spaceDown && !s.spaceWasDown) {
      s.holding = true;
      s.holdSource = "key";
      s.holdTime = 0;
    }
    if (s.holding) s.holdTime += dt;

    const pointerRelease = s.holdSource === "pointer" && (p.released || !p.down);
    const keyRelease = s.holdSource === "key" && !spaceDown;
    if (s.holding && (pointerRelease || keyRelease)) {
      playerThrow(s);
    }
  } else if (s.holding) {
    s.holding = false;
    s.holdSource = null;
    s.holdTime = 0;
  }
  s.spaceWasDown = spaceDown;

  if (s.phase === "flight" && s.flying) {
    s.flying.t += dt / s.flying.duration;
    if (s.flying.t >= 1) {
      s.flying.t = 1;
      applyHit(s);
    }
    return;
  }

  if (s.phase === "leg") {
    s.timer -= dt;
    if (s.timer <= 0) nextLeg(s);
    return;
  }

  if (s.phase === "settle") {
    s.timer -= dt;
    if (s.timer <= 0) prepareTurn(s);
    return;
  }

  if (s.phase === "handoff") {
    if (s.turn === "player") {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.stuck = [];
        prepareTurn(s);
      }
      return;
    }
    s.timer -= dt;
    if (s.timer <= 0) {
      if (s.dartsLeft === 3 && s.turnHits.length === 0) {
        s.stuck = [];
      }
      computerThrow(s);
    }
  }
}

function sectorPath(
  ctx: CanvasRenderingContext2D,
  r0: number,
  r1: number,
  a0: number,
  a1: number
): void {
  ctx.beginPath();
  ctx.arc(BX, BY, r1, a0, a1);
  ctx.arc(BX, BY, r0, a1, a0, true);
  ctx.closePath();
}

function drawBoard(ctx: CanvasRenderingContext2D, s: State): void {
  // Surround and cabinet
  const surround = ctx.createRadialGradient(BX - 60, BY - 80, 40, BX, BY, BR * 1.48);
  surround.addColorStop(0, "#3b2a20");
  surround.addColorStop(0.7, "#1c1410");
  surround.addColorStop(1, "#0d0907");
  ctx.fillStyle = surround;
  circle(ctx, BX, BY, BR * 1.4);
  ctx.fill();
  ctx.strokeStyle = "#8b6b3f";
  ctx.lineWidth = 5;
  circle(ctx, BX, BY, BR * 1.4);
  ctx.stroke();
  ctx.strokeStyle = "rgba(217,171,78,0.35)";
  ctx.lineWidth = 1.5;
  circle(ctx, BX, BY, BR * 1.34);
  ctx.stroke();

  // Number ring
  ctx.fillStyle = "#111111";
  circle(ctx, BX, BY, BR * 1.19);
  ctx.fill();

  const step = Math.PI / 10;
  for (let i = 0; i < 20; i++) {
    const center = -Math.PI / 2 + i * step;
    const a0 = center - step / 2;
    const a1 = center + step / 2;
    const dark = i % 2 === 0;
    const single = dark ? "#171717" : "#eadfbd";
    const multi = dark ? "#d7262e" : "#178a45";

    ctx.fillStyle = single;
    sectorPath(ctx, BR * OUTER_BULL, BR * TRIPLE_IN, a0, a1);
    ctx.fill();
    sectorPath(ctx, BR * TRIPLE_OUT, BR * DOUBLE_IN, a0, a1);
    ctx.fill();

    ctx.fillStyle = multi;
    sectorPath(ctx, BR * TRIPLE_IN, BR * TRIPLE_OUT, a0, a1);
    ctx.fill();
    sectorPath(ctx, BR * DOUBLE_IN, BR, a0, a1);
    ctx.fill();

    const nr = BR * 1.095;
    const nx = BX + Math.cos(center) * nr;
    const ny = BY + Math.sin(center) * nr;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.fillStyle = "#f5f0e6";
    ctx.font = "800 22px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(ORDER[i]), 0, 1);
    ctx.restore();
  }

  ctx.fillStyle = "#178a45";
  circle(ctx, BX, BY, BR * OUTER_BULL);
  ctx.fill();
  ctx.fillStyle = "#d7262e";
  circle(ctx, BX, BY, BR * INNER_BULL);
  ctx.fill();

  // Wires
  ctx.strokeStyle = "rgba(210,214,220,0.85)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * step - step / 2;
    ctx.beginPath();
    ctx.moveTo(BX + Math.cos(a) * BR * OUTER_BULL, BY + Math.sin(a) * BR * OUTER_BULL);
    ctx.lineTo(BX + Math.cos(a) * BR, BY + Math.sin(a) * BR);
    ctx.stroke();
  }
  for (const r of [OUTER_BULL, TRIPLE_IN, TRIPLE_OUT, DOUBLE_IN, 1, INNER_BULL]) {
    ctx.beginPath();
    ctx.arc(BX, BY, BR * r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "#c0c4ca";
  ctx.lineWidth = 3;
  circle(ctx, BX, BY, BR + 1);
  ctx.stroke();

  // Soft light
  const sheen = ctx.createRadialGradient(BX - BR * 0.35, BY - BR * 0.45, 10, BX, BY, BR);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  circle(ctx, BX, BY, BR);
  ctx.fill();

  if (s.bustFlash > 0) {
    ctx.fillStyle = `rgba(239, 68, 68, ${s.bustFlash * 0.18})`;
    circle(ctx, BX, BY, BR * 1.2);
    ctx.fill();
  }
}

function drawDart(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, side: Side, scale: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(3, 5, 5, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // point toward impact, flight behind
  const flight = side === "player" ? "#38bdf8" : "#f97316";
  const flightDark = side === "player" ? "#0369a1" : "#c2410c";

  ctx.fillStyle = "#d4d4d8";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-2.2, -12);
  ctx.lineTo(2.2, -12);
  ctx.closePath();
  ctx.fill();

  const barrel = ctx.createLinearGradient(-4, 0, 4, 0);
  barrel.addColorStop(0, "#52525b");
  barrel.addColorStop(0.45, "#f4f4f5");
  barrel.addColorStop(1, "#3f3f46");
  ctx.fillStyle = barrel;
  roundRect(ctx, -3.4, -31, 6.8, 20, 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-3, -27 + i * 4);
    ctx.lineTo(3, -27 + i * 4);
    ctx.stroke();
  }

  ctx.strokeStyle = "#27272a";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.lineTo(0, -45);
  ctx.stroke();

  ctx.fillStyle = flight;
  ctx.beginPath();
  ctx.moveTo(0, -40);
  ctx.lineTo(-11, -61);
  ctx.lineTo(0, -56);
  ctx.lineTo(11, -61);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = flightDark;
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.lineTo(0, -57);
  ctx.lineTo(10, -60);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, "#24150f"],
    [0.55, "#1a100c"],
    [1, "#0c0806"],
  ]);
  ctx.fillRect(0, 0, W, H);

  // wood panels
  ctx.strokeStyle = "rgba(120, 78, 42, 0.18)";
  ctx.lineWidth = 2;
  for (let x = 0; x < 650; x += 78) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 7) {
    ctx.strokeStyle = `rgba(90, 55, 30, ${0.025 + 0.02 * Math.sin(y * 0.3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(650, y + Math.sin(y * 0.05) * 2);
    ctx.stroke();
  }

  // warm lamp glow
  const glow = ctx.createRadialGradient(BX, 40, 10, BX, 120, 420);
  const pulse = 0.16 + Math.sin(time * 1.3) * 0.01;
  glow.addColorStop(0, `rgba(255, 196, 110, ${pulse + 0.12})`);
  glow.addColorStop(1, "rgba(255, 180, 90, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 660, H);

  // lamp
  ctx.fillStyle = "#2b2118";
  ctx.fillRect(BX - 2, 0, 4, 22);
  ctx.fillStyle = "#c89b4a";
  ctx.beginPath();
  ctx.moveTo(BX - 48, 48);
  ctx.lineTo(BX + 48, 48);
  ctx.lineTo(BX + 28, 20);
  ctx.lineTo(BX - 28, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffe7a8";
  ctx.fillRect(BX - 42, 46, 84, 4);
}

function drawScorePanel(ctx: CanvasRenderingContext2D, s: State): void {
  const x = 666;
  const y = 22;
  const w = 274;
  const h = H - 44;

  ctx.fillStyle = "rgba(0,0,0,0.35)";
  roundRect(ctx, x + 5, y + 7, w, h, 18);
  ctx.fill();

  const panel = ctx.createLinearGradient(x, y, x + w, y + h);
  panel.addColorStop(0, "#20352c");
  panel.addColorStop(1, "#13231d");
  ctx.fillStyle = panel;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = "#8a6332";
  ctx.lineWidth = 4;
  roundRect(ctx, x, y, w, h, 18);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 12);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#e8d7a8";
  ctx.font = "800 22px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("501  •  DOUBLE OUT", x + w / 2, y + 34);
  ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillStyle = "#b7c7b8";
  ctx.fillText(`Best of 3 legs  •  Leg ${Math.min(s.leg, 3)}`, x + w / 2, y + 60);

  const card = (cx: number, name: string, side: Side, color: string) => {
    const active = s.turn === side && s.status === "playing";
    ctx.fillStyle = active ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.22)";
    roundRect(ctx, cx, y + 82, 116, 150, 12);
    ctx.fill();
    ctx.strokeStyle = active ? color : "rgba(255,255,255,0.12)";
    ctx.lineWidth = active ? 2.5 : 1;
    roundRect(ctx, cx, y + 82, 116, 150, 12);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "800 15px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(name, cx + 58, y + 104);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 48px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(String(s.scores[side]), cx + 58, y + 154);
    ctx.fillStyle = "#d6c79b";
    ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Legs  ${"●".repeat(s.legs[side])}${"○".repeat(Math.max(0, LEGS_TO_WIN - s.legs[side]))}`, cx + 58, y + 204);
    if (active) {
      ctx.fillStyle = color;
      ctx.font = "800 11px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText("THROWING", cx + 58, y + 222);
    }
  };
  card(x + 16, "YOU", "player", "#38bdf8");
  card(x + 142, "COMPUTER", "computer", "#fb923c");

  ctx.fillStyle = "rgba(0,0,0,0.25)";
  roundRect(ctx, x + 16, y + 248, w - 32, 78, 10);
  ctx.fill();
  ctx.fillStyle = "#cbd5c9";
  ctx.font = "700 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(s.turn === "player" ? "YOUR DARTS" : "COMPUTER DARTS", x + 30, y + 268);

  for (let i = 0; i < 3; i++) {
    const dx = x + 30 + i * 78;
    const hit = s.turnHits[i];
    ctx.fillStyle = hit ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.04)";
    roundRect(ctx, dx, y + 282, 68, 32, 7);
    ctx.fill();
    ctx.strokeStyle = i === s.turnHits.length && s.status === "playing" ? "rgba(250,204,21,0.7)" : "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, dx, y + 282, 68, 32, 7);
    ctx.stroke();
    ctx.fillStyle = hit ? "#f8fafc" : "rgba(255,255,255,0.3)";
    ctx.font = "800 15px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(hit ? hit.label : i < s.turnHits.length + s.dartsLeft && i >= s.turnHits.length ? "•" : "–", dx + 34, y + 298);
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#f5e6b8";
  ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("CHECKOUT", x + 24, y + 354);
  ctx.fillStyle = "rgba(0,0,0,0.24)";
  roundRect(ctx, x + 16, y + 366, w - 32, 54, 10);
  ctx.fill();

  const checkout = suggestion(s.scores.player, s.turn === "player" ? Math.max(1, s.dartsLeft) : 3);
  ctx.fillStyle = checkout.startsWith("Checkout") ? "#fde68a" : "#d7e3d5";
  ctx.font = "700 15px ui-sans-serif, system-ui, sans-serif";
  wrapText(ctx, checkout, x + 28, y + 386, w - 56, 18);

  ctx.fillStyle = "#cbd5c9";
  ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
  wrapText(ctx, s.message, x + 24, y + 446, w - 48, 18);

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "600 12px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Last: ${s.lastHit}`, x + 24, y + 512);
  ctx.fillText(`Best turn: ${s.bestTurn}   •   Darts: ${s.playerDarts}`, x + 24, y + 534);

  ctx.fillStyle = "rgba(255,255,255,0.42)";
  ctx.font = "500 11px ui-sans-serif, system-ui, sans-serif";
  wrapText(ctx, "Finish on exactly zero with a double. Double bull counts. Bust reverts the turn.", x + 24, y + 562, w - 48, 15);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): void {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
      lines += 1;
      if (lines >= 3) return;
    } else {
      line = test;
    }
  }
  if (line && lines < 3) ctx.fillText(line, x, yy);
}

function drawAim(ctx: CanvasRenderingContext2D, s: State): void {
  if (s.status !== "playing" || s.turn !== "player" || s.phase !== "aim") return;
  const quality = steadiness(s.holdTime, s.holding);
  const tremor = tremorOffset(s, quality);
  const x = s.aimX + tremor.x;
  const y = s.aimY + tremor.y;
  const spread = spreadFor(quality);

  ctx.save();
  ctx.strokeStyle = quality > 0.85 ? "rgba(134, 239, 172, 0.85)" : "rgba(253, 224, 71, 0.75)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  circle(ctx, x, y, spread);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 15, y);
  ctx.lineTo(x - 5, y);
  ctx.moveTo(x + 5, y);
  ctx.lineTo(x + 15, y);
  ctx.moveTo(x, y - 15);
  ctx.lineTo(x, y - 5);
  ctx.moveTo(x, y + 5);
  ctx.lineTo(x, y + 15);
  ctx.stroke();
  ctx.fillStyle = "#fef08a";
  circle(ctx, x, y, 2.4);
  ctx.fill();

  const hover = hitAt(x, y);
  ctx.font = "800 13px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  roundRect(ctx, x - 28, y + 22, 56, 22, 6);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(hover.value ? `${hover.label}` : "Miss", x, y + 33);

  // focus meter
  const mx = 40;
  const my = H - 42;
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, mx - 10, my - 16, 230, 32, 10);
  ctx.fill();
  ctx.fillStyle = "#e7e5e4";
  ctx.font = "700 12px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Focus", mx, my);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, mx + 48, my - 7, 150, 14, 7);
  ctx.fill();
  const grd = ctx.createLinearGradient(mx + 48, 0, mx + 198, 0);
  grd.addColorStop(0, "#ef4444");
  grd.addColorStop(0.6, "#facc15");
  grd.addColorStop(1, "#22c55e");
  ctx.fillStyle = grd;
  roundRect(ctx, mx + 48, my - 7, Math.max(4, 150 * quality), 14, 7);
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time);
  drawBoard(ctx, s);

  for (const dart of s.stuck) {
    drawDart(ctx, dart.x, dart.y, dart.angle, dart.side, 0.92, dart.alpha);
  }

  if (s.flying) {
    const f = s.flying;
    const t = clamp(f.t, 0, 1);
    const ease = 1 - (1 - t) * (1 - t);
    const x = f.fromX + (f.toX - f.fromX) * ease;
    const y = f.fromY + (f.toY - f.fromY) * ease - Math.sin(t * Math.PI) * 40;
    const scale = 1.8 - ease * 0.88;
    const angle = Math.atan2(f.toY - f.fromY, f.toX - f.fromX) + Math.PI / 2;
    ctx.strokeStyle = f.side === "player" ? "rgba(56,189,248,0.18)" : "rgba(249,115,22,0.18)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(f.fromX, f.fromY);
    ctx.quadraticCurveTo((f.fromX + f.toX) / 2, (f.fromY + f.toY) / 2 - 60, x, y);
    ctx.stroke();
    drawDart(ctx, x, y, angle, f.side, scale, 1);
  }

  if (s.status === "playing" && s.turn === "computer" && s.aiTarget && s.phase === "handoff") {
    ctx.strokeStyle = "rgba(251, 146, 60, 0.55)";
    ctx.lineWidth = 2;
    circle(ctx, s.aiTarget.x, s.aiTarget.y, 10 + Math.sin(time * 8) * 2);
    ctx.stroke();
  }

  drawAim(ctx, s);
  drawScorePanel(ctx, s);
  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.bannerTimer > 0 && s.banner) {
    ctx.save();
    ctx.globalAlpha = clamp(s.bannerTimer * 2, 0, 1);
    ctx.fillStyle = "rgba(10, 8, 6, 0.78)";
    roundRect(ctx, BX - 210, 78, 420, 52, 14);
    ctx.fill();
    ctx.strokeStyle = "rgba(217, 171, 78, 0.65)";
    ctx.lineWidth = 2;
    roundRect(ctx, BX - 210, 78, 420, 52, 14);
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.font = "800 22px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.banner, BX, 104);
    ctx.restore();
  }

  if (s.status === "won" || s.status === "over") {
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, 650, H);
    ctx.fillStyle = "rgba(17, 19, 26, 0.9)";
    roundRect(ctx, BX - 220, BY - 80, 440, 150, 18);
    ctx.fill();
    ctx.strokeStyle = s.status === "won" ? "#facc15" : "#fb923c";
    ctx.lineWidth = 2;
    roundRect(ctx, BX - 220, BY - 80, 440, 150, 18);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = s.status === "won" ? "#fde68a" : "#fdba74";
    ctx.font = "800 32px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(s.status === "won" ? "You win!" : "Computer wins", BX, BY - 28);
    ctx.fillStyle = "#e7e5e4";
    ctx.font = "600 17px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Legs ${s.legs.player} – ${s.legs.computer}`, BX, BY + 14);
    ctx.fillStyle = "#a8a29e";
    ctx.font = "500 14px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("Choose Play again to start a new match", BX, BY + 46);
  }
}

function hud(s: State) {
  const ended = s.status === "won" || s.status === "over";
  return {
    score: s.playerPointsScored + s.legs.player * 100,
    status: s.status,
    title: ended ? (s.status === "won" ? "You won the match" : "Computer won the match") : "Darts 501",
    stats: [
      { label: "You", value: String(s.scores.player) },
      { label: "Computer", value: String(s.scores.computer) },
      { label: "Legs", value: `${s.legs.player}–${s.legs.computer}` },
      { label: "Darts", value: String(s.turn === "player" ? s.dartsLeft : 0) },
    ],
    message: ended ? s.result : s.turn === "player" ? `You need ${s.scores.player}` : `Computer needs ${s.scores.computer}`,
    summary: ended
      ? `Darts 501 • ${s.result} Points scored: ${s.playerPointsScored}. Best turn: ${s.bestTurn}.`
      : `Darts 501 • legs ${s.legs.player}–${s.legs.computer} • you ${s.scores.player}, computer ${s.scores.computer}`,
  };
}

export const darts501: VideoDefinition<State> = {
  slug: "darts-501",
  width: W,
  height: H,
  hint: "Move the pointer to aim. Hold click, tap, or Space to steady, then release to throw. Finish on a double. Best of 3 legs.",
  startLabel: "Click, tap, or press Space to start",
  touchButtons: [
    { label: "◀", key: "left", hold: true },
    { label: "▲", key: "up", hold: true },
    { label: "▼", key: "down", hold: true },
    { label: "▶", key: "right", hold: true },
    { label: "Hold & release to throw", key: "space", hold: true },
  ],
  create,
  begin,
  update,
  draw,
  hud,
  restart(s) {
    copyInto(s, freshState());
  },
};
