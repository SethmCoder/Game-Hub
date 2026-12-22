import {
  addPopup,
  burst,
  circle,
  clamp,
  dist,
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
const H = 600;
const ROUNDS = 8;
const PLAYER_R = 16;
const TABLE = { x: 36, y: 58, w: W - 72, h: H - 96 };

type Phase = "intro" | "playing" | "break";

interface Die {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  face: number;
  rot: number;
}

interface CardHazard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rank: string;
  suit: string;
  red: boolean;
}

interface Mark {
  x: number;
  y: number;
  taken: boolean;
  bob: number;
}

interface Spot {
  angle: number;
  speed: number;
  width: number;
}

interface State {
  status: VideoStatus;
  phase: Phase;
  phaseTimer: number;
  round: number;
  roundTime: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  faceX: number;
  faceY: number;
  lives: number;
  invuln: number;
  dash: number;
  dashCd: number;
  score: number;
  combo: number;
  comboTimer: number;
  collected: number;
  needed: number;
  dice: Die[];
  cards: CardHazard[];
  marks: Mark[];
  spots: Spot[];
  particles: Particle[];
  popups: Popup[];
  banner: string;
  bannerTimer: number;
  shake: number;
  t: number;
}

const CARD_FACES: [string, string, boolean][] = [
  ["A", "♠", false],
  ["K", "♥", true],
  ["Q", "♦", true],
  ["J", "♣", false],
  ["10", "♠", false],
];

function create(): State {
  return {
    status: "ready",
    phase: "intro",
    phaseTimer: 1.4,
    round: 1,
    roundTime: 0,
    x: W / 2,
    y: H / 2 + 20,
    vx: 0,
    vy: 0,
    faceX: 1,
    faceY: 0,
    lives: 3,
    invuln: 0,
    dash: 0,
    dashCd: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    collected: 0,
    needed: 6,
    dice: [],
    cards: [],
    marks: [],
    spots: [],
    particles: [],
    popups: [],
    banner: "",
    bannerTimer: 0,
    shake: 0,
    t: 0,
  };
}

function insideTable(x: number, y: number, pad: number): boolean {
  return x > TABLE.x + pad && x < TABLE.x + TABLE.w - pad && y > TABLE.y + pad && y < TABLE.y + TABLE.h - pad;
}

function placeAway(s: State, pad: number, taken: { x: number; y: number }[] = []): { x: number; y: number } {
  for (let i = 0; i < 60; i++) {
    const x = rand(TABLE.x + pad, TABLE.x + TABLE.w - pad);
    const y = rand(TABLE.y + pad, TABLE.y + TABLE.h - pad);
    if (dist(x, y, s.x, s.y) <= 110) continue;
    if (taken.some((spot) => dist(x, y, spot.x, spot.y) < 52)) continue;
    return { x, y };
  }
  return { x: TABLE.x + TABLE.w - pad, y: TABLE.y + pad };
}

function startRound(s: State, round: number): void {
  s.round = round;
  s.phase = "intro";
  s.phaseTimer = round === 1 ? 1.6 : 1.3;
  s.roundTime = 0;
  s.collected = 0;
  s.needed = 5 + round;
  s.x = W / 2;
  s.y = H / 2 + 16;
  s.vx = 0;
  s.vy = 0;
  s.invuln = 1.5;
  s.banner = `Round ${round}`;
  s.bannerTimer = 1.4;

  s.marks = [];
  for (let i = 0; i < s.needed; i++) {
    const spot = placeAway(s, 48, s.marks);
    s.marks.push({ x: spot.x, y: spot.y, taken: false, bob: rand(0, Math.PI * 2) });
  }

  const dieCount = Math.min(4, 1 + Math.floor(round / 2));
  s.dice = [];
  for (let i = 0; i < dieCount; i++) {
    const spot = placeAway(s, 40, s.marks);
    const speed = 78 + round * 11;
    const angle = rand(0, Math.PI * 2);
    s.dice.push({
      x: spot.x,
      y: spot.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 16,
      face: 1 + ((round + i) % 6),
      rot: rand(0, Math.PI),
    });
  }

  s.cards = [];
  if (round >= 3) {
    const cardCount = 1 + Math.floor((round - 3) / 2);
    for (let i = 0; i < cardCount; i++) {
      const horizontal = i % 2 === 0;
      const face = CARD_FACES[(round + i) % CARD_FACES.length];
      const speed = (108 + round * 10) * (i % 2 === 0 ? 1 : -1);
      s.cards.push({
        x: horizontal ? TABLE.x + 50 : TABLE.x + 80 + i * 90,
        y: horizontal ? TABLE.y + 70 + i * 78 : TABLE.y + 40,
        vx: horizontal ? speed : 0,
        vy: horizontal ? 0 : speed,
        w: horizontal ? 54 : 38,
        h: horizontal ? 38 : 54,
        rank: face[0],
        suit: face[1],
        red: face[2],
      });
    }
  }

  s.spots = [];
  if (round >= 5) {
    s.spots.push({ angle: rand(0, Math.PI * 2), speed: 0.48 + round * 0.04, width: 0.28 });
    if (round >= 8) s.spots.push({ angle: Math.PI, speed: -(0.4 + round * 0.03), width: 0.22 });
  }
}

function hurt(s: State, reason: string): void {
  if (s.invuln > 0 || s.dash > 0 || s.status !== "playing") return;
  s.lives -= 1;
  s.combo = 0;
  s.comboTimer = 0;
  s.invuln = 1.35;
  s.shake = 0.35;
  burst(s.particles, s.x, s.y, "#fca5a5", 18, 180);
  addPopup(s.popups, s.x, s.y - 24, reason, "#fecaca");
  if (s.lives <= 0) {
    s.lives = 0;
    s.status = "over";
    s.banner = "The table wins";
    s.bannerTimer = 2;
  }
}

function inSpot(s: State, spot: Spot): boolean {
  const dx = s.x - W / 2;
  const dy = s.y - (H / 2 + 8);
  const ang = Math.atan2(dy, dx);
  let delta = ang - spot.angle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return Math.abs(delta) < spot.width && Math.hypot(dx, dy) > 68;
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.t += dt;
  s.shake = Math.max(0, s.shake - dt);
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  if (s.status !== "playing") {
    if (s.status === "ready") {
      s.x = W / 2 + Math.sin(s.t * 1.4) * 18;
      s.y = H / 2 + 12 + Math.cos(s.t * 1.1) * 8;
    }
    return;
  }

  if (s.phase === "intro" || s.phase === "break") {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      if (s.phase === "break") startRound(s, s.round + 1);
      else s.phase = "playing";
    }
    return;
  }

  s.roundTime += dt;
  const limit = 24 + s.round * 4;
  if (s.roundTime >= limit) {
    s.roundTime = 0;
    hurt(s, "Time!");
    if (s.status !== "playing") return;
  }
  s.invuln = Math.max(0, s.invuln - dt);
  s.dash = Math.max(0, s.dash - dt);
  s.dashCd = Math.max(0, s.dashCd - dt);
  s.comboTimer = Math.max(0, s.comboTimer - dt);
  if (s.comboTimer <= 0) s.combo = 0;

  let ax = 0;
  let ay = 0;
  if (input.down("left") || input.down("a")) ax -= 1;
  if (input.down("right") || input.down("d")) ax += 1;
  if (input.down("up") || input.down("w")) ay -= 1;
  if (input.down("down") || input.down("s")) ay += 1;
  if (ax || ay) {
    const len = Math.hypot(ax, ay);
    ax /= len;
    ay /= len;
    s.faceX = ax;
    s.faceY = ay;
  }

  const p = input.pointer;
  if (p.down && !p.startedGame && insideTable(p.x, p.y, 8)) {
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      ax = dx / d;
      ay = dy / d;
      s.faceX = ax;
      s.faceY = ay;
    }
  }

  if ((input.pressed("space") || input.pressed("enter") || input.pressed("f")) && s.dashCd <= 0) {
    s.dash = 0.16;
    s.dashCd = 0.85;
    s.vx = s.faceX * 620;
    s.vy = s.faceY * 620;
    burst(s.particles, s.x, s.y, "#fde68a", 10, 140);
  }

  if (s.dash <= 0) {
    s.vx += ax * 980 * dt;
    s.vy += ay * 980 * dt;
    s.vx *= Math.pow(0.0018, dt);
    s.vy *= Math.pow(0.0018, dt);
    const speed = Math.hypot(s.vx, s.vy);
    if (speed > 280) {
      s.vx = (s.vx / speed) * 280;
      s.vy = (s.vy / speed) * 280;
    }
  }

  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.x = clamp(s.x, TABLE.x + PLAYER_R + 6, TABLE.x + TABLE.w - PLAYER_R - 6);
  s.y = clamp(s.y, TABLE.y + PLAYER_R + 6, TABLE.y + TABLE.h - PLAYER_R - 6);

  const pace = s.roundTime > 28 ? 1.36 : s.roundTime > 14 ? 1.18 : 1;
  for (const die of s.dice) {
    die.x += die.vx * dt * pace;
    die.y += die.vy * dt * pace;
    die.rot += dt * 4;
    const minX = TABLE.x + die.r + 8;
    const maxX = TABLE.x + TABLE.w - die.r - 8;
    const minY = TABLE.y + die.r + 8;
    const maxY = TABLE.y + TABLE.h - die.r - 8;
    let bounced = false;
    if (die.x < minX) {
      die.x = minX;
      if (die.vx < 0) {
        die.vx *= -1;
        bounced = true;
      }
    } else if (die.x > maxX) {
      die.x = maxX;
      if (die.vx > 0) {
        die.vx *= -1;
        bounced = true;
      }
    }
    if (die.y < minY) {
      die.y = minY;
      if (die.vy < 0) {
        die.vy *= -1;
        bounced = true;
      }
    } else if (die.y > maxY) {
      die.y = maxY;
      if (die.vy > 0) {
        die.vy *= -1;
        bounced = true;
      }
    }
    if (bounced) {
      const speed = Math.hypot(die.vx, die.vy);
      const angle = Math.atan2(die.vy, die.vx) + rand(-0.28, 0.28);
      die.vx = Math.cos(angle) * speed;
      die.vy = Math.sin(angle) * speed;
      die.face = 1 + Math.floor(rand(0, 5.999));
    }
    if (dist(die.x, die.y, s.x, s.y) < die.r + PLAYER_R - 2) hurt(s, "Die!");
  }

  for (const card of s.cards) {
    card.x += card.vx * dt * pace;
    card.y += card.vy * dt * pace;
    if (card.vx !== 0) {
      if (card.x < TABLE.x - 20) card.x = TABLE.x + TABLE.w + 10;
      if (card.x > TABLE.x + TABLE.w + 20) card.x = TABLE.x - 10;
    }
    if (card.vy !== 0) {
      if (card.y < TABLE.y - 20) card.y = TABLE.y + TABLE.h + 10;
      if (card.y > TABLE.y + TABLE.h + 20) card.y = TABLE.y - 10;
    }
    const nearestX = clamp(s.x, card.x - card.w / 2, card.x + card.w / 2);
    const nearestY = clamp(s.y, card.y - card.h / 2, card.y + card.h / 2);
    if (dist(s.x, s.y, nearestX, nearestY) < PLAYER_R - 2) hurt(s, "Card!");
  }

  for (const spot of s.spots) {
    spot.angle += spot.speed * dt * pace;
    if (inSpot(s, spot)) hurt(s, "Spotlight!");
  }

  for (const mark of s.marks) {
    if (mark.taken) continue;
    mark.bob += dt * 4;
    if (dist(mark.x, mark.y, s.x, s.y) < PLAYER_R + 18) {
      mark.taken = true;
      s.collected += 1;
      s.combo += 1;
      s.comboTimer = 2.4;
      const gained = 40 + s.combo * 12 + s.round * 4;
      s.score += gained;
      burst(s.particles, mark.x, mark.y, "#f6d58a", 12, 120);
      addPopup(s.popups, mark.x, mark.y - 12, `+${gained}`, "#fde68a");
    }
  }

  if (s.collected >= s.needed && s.status === "playing") {
    s.score += 80 * s.round + s.lives * 40;
    if (s.round >= ROUNDS) {
      s.status = "won";
      s.score += 500;
      s.banner = "House cleared";
      s.bannerTimer = 2;
    } else {
      s.phase = "break";
      s.phaseTimer = 1.5;
      s.banner = `Round ${s.round} cleared`;
      s.bannerTimer = 1.5;
    }
  }
}

function drawDie(ctx: CanvasRenderingContext2D, die: Die): void {
  ctx.save();
  ctx.translate(die.x, die.y);
  ctx.rotate(die.rot);
  ctx.fillStyle = "#f8f1e3";
  roundRect(ctx, -die.r, -die.r, die.r * 2, die.r * 2, 5);
  ctx.fill();
  ctx.strokeStyle = "#b45309";
  ctx.lineWidth = 2;
  ctx.stroke();
  const pips: Record<number, [number, number][]> = {
    1: [[0, 0]],
    2: [[-6, -6], [6, 6]],
    3: [[-6, -6], [0, 0], [6, 6]],
    4: [[-6, -6], [6, -6], [-6, 6], [6, 6]],
    5: [[-6, -6], [6, -6], [0, 0], [-6, 6], [6, 6]],
    6: [[-6, -6], [6, -6], [-6, 0], [6, 0], [-6, 6], [6, 6]],
  };
  ctx.fillStyle = "#1f2937";
  for (const [px, py] of pips[die.face] ?? []) {
    circle(ctx, px, py, 2.2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCard(ctx: CanvasRenderingContext2D, card: CardHazard): void {
  ctx.save();
  ctx.translate(card.x, card.y);
  ctx.fillStyle = "#fbf7ee";
  roundRect(ctx, -card.w / 2, -card.h / 2, card.w, card.h, 5);
  ctx.fill();
  ctx.strokeStyle = "#d6cbb8";
  ctx.stroke();
  ctx.fillStyle = card.red ? "#be123c" : "#111827";
  ctx.font = "800 13px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(card.rank, 0, -7);
  ctx.font = "700 16px ui-sans-serif, system-ui";
  ctx.fillText(card.suit, 0, 9);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  ctx.save();
  if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 12);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#1a120c");
  bg.addColorStop(1, "#0b0806");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#6b3f22";
  roundRect(ctx, TABLE.x - 16, TABLE.y - 16, TABLE.w + 32, TABLE.h + 32, 28);
  ctx.fill();
  ctx.fillStyle = "#3f2414";
  roundRect(ctx, TABLE.x - 8, TABLE.y - 8, TABLE.w + 16, TABLE.h + 16, 22);
  ctx.fill();

  const felt = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 420);
  felt.addColorStop(0, "#1f7a4d");
  felt.addColorStop(1, "#0d4a2e");
  ctx.fillStyle = felt;
  roundRect(ctx, TABLE.x, TABLE.y, TABLE.w, TABLE.h, 18);
  ctx.fill();

  ctx.save();
  roundRect(ctx, TABLE.x, TABLE.y, TABLE.w, TABLE.h, 18);
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 1;
  for (let x = TABLE.x; x < TABLE.x + TABLE.w; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, TABLE.y);
    ctx.lineTo(x, TABLE.y + TABLE.h);
    ctx.stroke();
  }

  for (const spot of s.spots) {
    ctx.beginPath();
    ctx.moveTo(W / 2, H / 2 + 8);
    ctx.arc(W / 2, H / 2 + 8, 420, spot.angle - spot.width, spot.angle + spot.width);
    ctx.closePath();
    ctx.fillStyle = "rgba(253, 224, 71, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(253, 224, 71, 0.45)";
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(246, 213, 138, 0.28)";
  ctx.lineWidth = 2;
  circle(ctx, W / 2, H / 2 + 8, 68);
  ctx.stroke();
  drawLabel(ctx, "PARLOR", W / 2, H / 2 + 8, 16, "rgba(246, 213, 138, 0.45)", "center", 800);

  for (const mark of s.marks) {
    if (mark.taken) continue;
    const y = mark.y + Math.sin(mark.bob) * 3;
    ctx.fillStyle = "#f6d58a";
    circle(ctx, mark.x, y, 11);
    ctx.fill();
    ctx.strokeStyle = "#fff7d6";
    ctx.lineWidth = 2;
    ctx.stroke();
    drawLabel(ctx, "P", mark.x, y, 11, "#7a4b12", "center", 900);
  }

  for (const die of s.dice) drawDie(ctx, die);
  for (const card of s.cards) drawCard(ctx, card);

  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.invuln > 0 && Math.floor(s.t * 16) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.shadowColor = s.dash > 0 ? "#fde68a" : "rgba(0,0,0,0.35)";
  ctx.shadowBlur = s.dash > 0 ? 18 : 8;
  ctx.fillStyle = "#d9ab4e";
  circle(ctx, 0, 0, PLAYER_R);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#fff4cc";
  ctx.lineWidth = 3;
  ctx.setLineDash([3, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#3f2a10";
  circle(ctx, 0, 0, 8);
  ctx.fill();
  drawLabel(ctx, "P", 0, 0, 11, "#fde68a", "center", 900);
  ctx.restore();

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);
  ctx.restore();
  ctx.restore();

  ctx.fillStyle = "rgba(12, 8, 6, 0.72)";
  roundRect(ctx, 16, 12, 332, 36, 10);
  ctx.fill();
  const limit = 24 + s.round * 4;
  const left = Math.max(0, Math.ceil(limit - s.roundTime));
  drawLabel(ctx, `Round ${Math.min(s.round, ROUNDS)}/${ROUNDS}`, 32, 30, 15, "#f6d58a", "left");
  drawLabel(ctx, `Marks ${s.collected}/${s.needed}`, 148, 30, 15, "#f5f0e6", "left");
  drawLabel(ctx, `${left}s`, 248, 30, 15, left <= 8 ? "#fecaca" : "#f5f0e6", "left");
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < s.lives ? "#d9ab4e" : "rgba(255,255,255,0.15)";
    circle(ctx, 292 + i * 16, 30, 5);
    ctx.fill();
  }

  ctx.fillStyle = "rgba(12, 8, 6, 0.72)";
  roundRect(ctx, W - 210, 12, 194, 36, 10);
  ctx.fill();
  drawLabel(
    ctx,
    s.dashCd > 0 ? `Dash ${s.dashCd.toFixed(1)}s` : "Dash ready",
    W - 113,
    30,
    14,
    s.dashCd > 0 ? "#d6d0c4" : "#fde68a"
  );
  if (s.combo > 1) drawLabel(ctx, `Combo ×${s.combo}`, W / 2, 30, 16, "#fde68a");

  if (s.phase === "intro" || s.phase === "break") {
    ctx.fillStyle = "rgba(12, 8, 6, 0.55)";
    roundRect(ctx, W / 2 - 200, H / 2 - 46, 400, 92, 16);
    ctx.fill();
    drawLabel(ctx, s.banner || `Round ${s.round}`, W / 2, H / 2 - 12, 28, "#fde68a");
    drawLabel(ctx, `Collect ${s.needed} house marks`, W / 2, H / 2 + 20, 15, "#f5f0e6", "center", 600);
  } else if (s.bannerTimer > 0 && s.banner && s.status !== "playing") {
    drawLabel(ctx, s.banner, W / 2, 150, 32, "#fde68a");
  }
}

export const parlorRush: VideoDefinition<State> = {
  slug: "parlor-rush",
  width: W,
  height: H,
  hint: "Move with the arrow keys, WASD, or by holding the pointer. Press Space to dash. Collect every house mark before the round timer runs out. Avoid dice, cards, and spotlights. The center ring is safe from spotlights. Clear 8 rounds.",
  startLabel: "Click or press Space to take the table",
  touchButtons: [
    { label: "Dash", key: "space" },
    { label: "←", key: "left", hold: true },
    { label: "→", key: "right", hold: true },
    { label: "↑", key: "up", hold: true },
    { label: "↓", key: "down", hold: true },
  ],
  create,
  begin(s) {
    if (s.status !== "ready") return;
    Object.assign(s, create());
    s.status = "playing";
    startRound(s, 1);
  },
  update,
  draw,
  hud(s) {
    const finished = s.status === "won" || s.status === "over";
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "House cleared" : s.status === "over" ? "Table lost" : "Parlor Rush",
      message: finished
        ? s.status === "won"
          ? `All ${ROUNDS} rounds cleared`
          : `Fell in round ${s.round}`
        : `Round ${s.round} · ${s.collected}/${s.needed} marks`,
      stats: [
        { label: "Round", value: `${Math.min(s.round, ROUNDS)}/${ROUNDS}` },
        { label: "Lives", value: String(s.lives) },
        { label: "Marks", value: `${s.collected}/${s.needed}` },
      ],
      summary:
        s.status === "won"
          ? `Parlor Rush • house cleared • ${s.score.toLocaleString()} pts`
          : s.status === "over"
            ? `Parlor Rush • fell in round ${s.round} • ${s.score.toLocaleString()} pts`
            : `Parlor Rush • round ${s.round} • ${s.collected}/${s.needed} marks`,
    };
  },
  restart(s) {
    Object.assign(s, create());
  },
};
