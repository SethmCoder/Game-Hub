import {
  burst,
  circle,
  clamp,
  drawLabel,
  drawParticles,
  drawPopups,
  roundRect,
  updateParticles,
  updatePopups,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 600;
const TARGET_X = 150;
const ROW_TOP = 150;
const ROW_GAP = 96;
const PERFECT = 0.07;
const GOOD = 0.145;
const WIN_ACCURACY = 0.65;
const TOTAL_NOTES = 96;

type Dir = 0 | 1 | 2 | 3; // up, down, left, right

const DIRS: { name: string; keys: string[]; glyph: string; color: string; angle: number }[] = [
  { name: "Up", keys: ["up", "w"], glyph: "↑", color: "#5eead4", angle: -Math.PI / 2 },
  { name: "Down", keys: ["down", "s"], glyph: "↓", color: "#fbbf24", angle: Math.PI / 2 },
  { name: "Left", keys: ["left", "a"], glyph: "←", color: "#f0abfc", angle: Math.PI },
  { name: "Right", keys: ["right", "d"], glyph: "→", color: "#7dd3fc", angle: 0 },
];

interface Arrow {
  time: number;
  dir: Dir;
  judged: boolean;
  result: "" | "perfect" | "good" | "miss";
  speed: number;
}

interface Ripple {
  x: number;
  y: number;
  life: number;
  color: string;
}

interface State {
  status: VideoStatus;
  t: number;
  clock: number;
  arrows: Arrow[];
  phase: "intro" | "playing";
  intro: number;
  score: number;
  combo: number;
  maxCombo: number;
  perfect: number;
  good: number;
  miss: number;
  flash: number[];
  press: number[];
  judgment: string;
  judgmentColor: string;
  judgmentLife: number;
  particles: Particle[];
  popups: Popup[];
  ripples: Ripple[];
  beatFlash: number;
  lastBeat: number;
  section: number;
}

function rowY(dir: number) {
  return ROW_TOP + dir * ROW_GAP;
}

function buildSequence(): Arrow[] {
  const arrows: Arrow[] = [];
  let seed = 73;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  let time = 2.4;
  let previous: Dir = 0;
  // Patterns echo earlier motifs, with speed rising across sections.
  const motifs: Dir[][] = [
    [0, 1, 0, 1],
    [2, 3, 2, 3],
    [0, 3, 1, 2],
    [3, 3, 0, 2, 1],
    [2, 0, 3, 1, 2, 0],
  ];
  let count = 0;
  let motifIndex = 0;
  while (count < TOTAL_NOTES) {
    const progress = count / TOTAL_NOTES;
    const section = Math.min(3, Math.floor(progress * 4));
    const interval = [0.62, 0.52, 0.43, 0.35][section];
    const speed = [300, 350, 410, 470][section];
    const motif = motifs[motifIndex % motifs.length];
    motifIndex += 1;
    for (const base of motif) {
      if (count >= TOTAL_NOTES) break;
      let dir = base;
      if (rnd() < 0.18) dir = Math.floor(rnd() * 4) as Dir;
      if (dir === previous && rnd() < 0.4) dir = ((dir + 1) % 4) as Dir;
      arrows.push({ time, dir, judged: false, result: "", speed });
      previous = dir;
      count += 1;
      time += interval * (rnd() < 0.15 && section >= 1 ? 0.5 : 1);
      if (count % 8 === 0) time += interval * 0.8;
    }
    // Echo: repeat a shortened fragment of the motif.
    if (section >= 1 && count < TOTAL_NOTES) {
      for (let i = 0; i < Math.min(2, motif.length) && count < TOTAL_NOTES; i++) {
        arrows.push({ time, dir: motif[i], judged: false, result: "", speed });
        count += 1;
        time += interval;
      }
      time += interval * 0.6;
    }
  }
  return arrows;
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    clock: 0,
    arrows: buildSequence(),
    phase: "intro",
    intro: 1.8,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    flash: [0, 0, 0, 0],
    press: [0, 0, 0, 0],
    judgment: "",
    judgmentColor: "#fff",
    judgmentLife: 0,
    particles: [],
    popups: [],
    ripples: [],
    beatFlash: 0,
    lastBeat: -1,
    section: 0,
  };
}

function accuracy(s: State) {
  const total = s.perfect + s.good + s.miss;
  if (!total) return 1;
  return (s.perfect + s.good * 0.5) / total;
}

function judge(s: State, dir: Dir) {
  s.press[dir] = 0.12;
  let best: Arrow | null = null;
  let bestDiff = Infinity;
  for (const arrow of s.arrows) {
    if (arrow.judged || arrow.dir !== dir) continue;
    const diff = Math.abs(arrow.time - s.clock);
    if (diff < bestDiff) {
      best = arrow;
      bestDiff = diff;
    }
  }
  if (!best || bestDiff > GOOD) return;
  best.judged = true;
  const y = rowY(dir);
  const color = DIRS[dir].color;
  s.ripples.push({ x: TARGET_X, y, life: 1, color });
  if (bestDiff <= PERFECT) {
    best.result = "perfect";
    s.perfect += 1;
    s.combo += 1;
    s.score += 300 + Math.min(60, s.combo) * 8;
    s.judgment = "PERFECT";
    s.judgmentColor = "#5eead4";
    s.flash[dir] = 1;
    burst(s.particles, TARGET_X, y, color, 14, 160);
  } else {
    best.result = "good";
    s.good += 1;
    s.combo += 1;
    s.score += 120 + Math.min(60, s.combo) * 3;
    s.judgment = best.time < s.clock ? "GOOD · LATE" : "GOOD · EARLY";
    s.judgmentColor = "#fde68a";
    s.flash[dir] = 0.55;
    burst(s.particles, TARGET_X, y, color, 7, 100);
  }
  s.judgmentLife = 0.5;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  if (s.combo > 0 && s.combo % 20 === 0) {
    s.score += 250;
    s.popups.push({ x: W / 2, y: 105, text: `Echo combo ${s.combo}  +250`, color: "#f0abfc", life: 1, maxLife: 1 });
  }
}

function drawArrowShape(ctx: CanvasRenderingContext2D, x: number, y: number, dir: Dir, size: number, color: string, fill: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(DIRS[dir].angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(size * 0.1, -size * 0.85);
  ctx.lineTo(size * 0.1, -size * 0.36);
  ctx.lineTo(-size, -size * 0.36);
  ctx.lineTo(-size, size * 0.36);
  ctx.lineTo(size * 0.1, size * 0.36);
  ctx.lineTo(size * 0.1, size * 0.85);
  ctx.closePath();
  if (fill) {
    const g = ctx.createLinearGradient(-size, -size, size, size);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.4, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.judgmentLife = Math.max(0, s.judgmentLife - dt);
  s.beatFlash = Math.max(0, s.beatFlash - dt * 3);
  for (let i = 0; i < 4; i++) {
    s.flash[i] = Math.max(0, s.flash[i] - dt * 3);
    s.press[i] = Math.max(0, s.press[i] - dt);
  }
  for (const r of s.ripples) r.life -= dt * 1.8;
  s.ripples = s.ripples.filter((r) => r.life > 0);

  if (s.status !== "playing") return;

  if (s.phase === "intro") {
    s.intro -= dt;
    if (s.intro <= 0) s.phase = "playing";
    return;
  }

  s.clock += dt;
  const judged = s.perfect + s.good + s.miss;
  s.section = Math.min(3, Math.floor((judged / TOTAL_NOTES) * 4));

  const beat = Math.floor(s.clock / 0.5);
  if (beat !== s.lastBeat) {
    s.lastBeat = beat;
    s.beatFlash = 1;
  }

  for (let dir = 0; dir < 4; dir++) {
    if (DIRS[dir].keys.some((key) => input.pressed(key))) judge(s, dir as Dir);
  }

  if (input.pointer.pressed && !input.pointer.startedGame) {
    const y = input.pointer.y;
    let dir = -1;
    for (let i = 0; i < 4; i++) {
      if (Math.abs(y - rowY(i)) < ROW_GAP / 2) dir = i;
    }
    // On-screen arrow pads on the right side.
    if (input.pointer.x > W - 250 && input.pointer.y > H - 120) {
      const px = input.pointer.x - (W - 140);
      const py = input.pointer.y - (H - 66);
      if (Math.abs(px) > Math.abs(py)) dir = px < 0 ? 2 : 3;
      else dir = py < 0 ? 0 : 1;
    }
    if (dir >= 0) judge(s, dir as Dir);
  }

  for (const arrow of s.arrows) {
    if (!arrow.judged && s.clock - arrow.time > GOOD) {
      arrow.judged = true;
      arrow.result = "miss";
      s.miss += 1;
      s.combo = 0;
      s.judgment = "MISS";
      s.judgmentColor = "#fb7185";
      s.judgmentLife = 0.45;
    }
  }

  if (s.arrows.every((a) => a.judged)) {
    const last = s.arrows[s.arrows.length - 1];
    if (s.clock > last.time + 0.8) {
      const acc = accuracy(s);
      s.score += Math.round(acc * 1500);
      s.status = acc >= WIN_ACCURACY ? "won" : "over";
    }
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const bg = ctx.createRadialGradient(W * 0.3, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, "#1b2a4a");
  bg.addColorStop(0.55, "#0d1730");
  bg.addColorStop(1, "#050914");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // concentric echo rings
  ctx.save();
  for (let i = 0; i < 9; i++) {
    const phase = (s.t * 0.35 + i / 9) % 1;
    ctx.strokeStyle = `rgba(94, 234, 212, ${(1 - phase) * 0.12})`;
    ctx.lineWidth = 2;
    circle(ctx, TARGET_X, H / 2, 40 + phase * 620);
    ctx.stroke();
  }
  ctx.restore();

  // waveform along the bottom
  ctx.strokeStyle = `rgba(125, 211, 252, ${0.18 + s.beatFlash * 0.2})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 6) {
    const y = H - 28 + Math.sin(x * 0.035 + s.t * 5) * (6 + s.beatFlash * 10) * Math.sin(x * 0.006 + s.t);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // rows
  for (let dir = 0; dir < 4; dir++) {
    const y = rowY(dir);
    const color = DIRS[dir].color;
    const g = ctx.createLinearGradient(TARGET_X, 0, W, 0);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.globalAlpha = 0.08 + s.flash[dir] * 0.2 + (s.press[dir] > 0 ? 0.12 : 0);
    ctx.fillStyle = g;
    roundRect(ctx, TARGET_X - 50, y - 38, W - TARGET_X + 30, 76, 38);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.setLineDash([2, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(TARGET_X + 40, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.setLineDash([]);

    drawLabel(ctx, DIRS[dir].name.toUpperCase(), 52, y, 13, color, "center", 800);
    drawLabel(ctx, DIRS[dir].keys[1].toUpperCase(), 52, y + 18, 11, "rgba(255,255,255,0.45)", "center", 600);
  }

  // incoming arrows
  for (const arrow of s.arrows) {
    if (arrow.judged && arrow.result !== "miss") continue;
    const x = TARGET_X + (arrow.time - s.clock) * arrow.speed;
    if (x > W + 40 || x < TARGET_X - 120) continue;
    const y = rowY(arrow.dir);
    if (arrow.result === "miss") {
      ctx.globalAlpha = clamp(1 - (TARGET_X - x) / 120, 0, 0.4);
      drawArrowShape(ctx, x, y, arrow.dir, 20, "#64748b", true);
      ctx.globalAlpha = 1;
      continue;
    }
    // echo trail
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.18 / i;
      drawArrowShape(ctx, x + i * 22, y, arrow.dir, 20, DIRS[arrow.dir].color, true);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.shadowColor = DIRS[arrow.dir].color;
    ctx.shadowBlur = 12;
    drawArrowShape(ctx, x, y, arrow.dir, 21, DIRS[arrow.dir].color, true);
    ctx.restore();
  }

  // ripples
  for (const r of s.ripples) {
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = r.life * 0.7;
    ctx.lineWidth = 3;
    circle(ctx, r.x, r.y, 28 + (1 - r.life) * 50);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // targets
  for (let dir = 0; dir < 4; dir++) {
    const y = rowY(dir);
    const color = DIRS[dir].color;
    const active = s.press[dir] > 0 || s.flash[dir] > 0;
    ctx.save();
    ctx.fillStyle = "rgba(5, 9, 20, 0.85)";
    circle(ctx, TARGET_X, y, 34 + s.beatFlash * 2);
    ctx.fill();
    ctx.shadowColor = color;
    ctx.shadowBlur = active ? 24 : 8 + s.beatFlash * 6;
    ctx.strokeStyle = color;
    ctx.lineWidth = active ? 5 : 3;
    circle(ctx, TARGET_X, y, 31);
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (active) {
      ctx.globalAlpha = 0.35 + s.flash[dir] * 0.4;
      ctx.fillStyle = color;
      circle(ctx, TARGET_X, y, 30);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    drawArrowShape(ctx, TARGET_X, y, dir as Dir, 17, active ? "#ffffff" : color, false);
    ctx.restore();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  if (s.judgmentLife > 0) {
    ctx.globalAlpha = Math.min(1, s.judgmentLife * 3);
    drawLabel(ctx, s.judgment, 560, 98, 28, s.judgmentColor, "center", 900);
    ctx.globalAlpha = 1;
  }

  if (s.combo >= 2) {
    drawLabel(ctx, `${s.combo}×`, 760, 92, 34, "#ffffff", "center", 900);
    drawLabel(ctx, "COMBO", 760, 120, 12, "#5eead4");
  }

  // header and progress
  drawLabel(ctx, "ECHO KEYS", 24, 34, 22, "#e0f2fe", "left", 900);
  drawLabel(ctx, `Section ${s.section + 1} / 4  •  speed rises`, 24, 62, 13, "rgba(224,242,254,0.65)", "left", 600);

  const judged = s.perfect + s.good + s.miss;
  const progress = judged / TOTAL_NOTES;
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  roundRect(ctx, 330, 30, 300, 8, 4);
  ctx.fill();
  const pg = ctx.createLinearGradient(330, 0, 630, 0);
  pg.addColorStop(0, "#5eead4");
  pg.addColorStop(1, "#f0abfc");
  ctx.fillStyle = pg;
  roundRect(ctx, 330, 30, Math.max(8, 300 * progress), 8, 4);
  ctx.fill();
  drawLabel(ctx, `${judged} / ${TOTAL_NOTES} arrows`, 480, 54, 12, "rgba(255,255,255,0.65)");
  drawLabel(ctx, `Accuracy ${Math.round(accuracy(s) * 100)}%`, W - 24, 34, 16, accuracy(s) >= WIN_ACCURACY ? "#99f6e4" : "#fda4af", "right");
  drawLabel(ctx, `Goal ${Math.round(WIN_ACCURACY * 100)}%`, W - 24, 56, 12, "rgba(255,255,255,0.55)", "right", 600);

  // touch pad hint on canvas
  const padX = W - 140;
  const padY = H - 66;
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  circle(ctx, padX, padY, 58);
  ctx.fill();
  const pads: [Dir, number, number][] = [
    [0, 0, -32],
    [1, 0, 32],
    [2, -42, 0],
    [3, 42, 0],
  ];
  for (const [dir, ox, oy] of pads) {
    ctx.fillStyle = s.press[dir] > 0 ? DIRS[dir].color : "rgba(255,255,255,0.08)";
    circle(ctx, padX + ox, padY + oy, 17);
    ctx.fill();
    drawLabel(ctx, DIRS[dir].glyph, padX + ox, padY + oy + 1, 18, s.press[dir] > 0 ? "#0f172a" : DIRS[dir].color);
  }

  if (s.status === "playing" && s.phase === "intro") {
    ctx.fillStyle = "rgba(5, 9, 20, 0.78)";
    roundRect(ctx, W / 2 - 210, 220, 420, 120, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(94, 234, 212, 0.45)";
    ctx.stroke();
    drawLabel(ctx, "Listen for the echo", W / 2, 262, 28, "#f0fdfa");
    drawLabel(ctx, "Match each arrow as it reaches its ring", W / 2, 304, 16, "rgba(240,253,250,0.75)");
  }
}

export const echoKeys: VideoDefinition<State> = {
  slug: "echo-keys",
  width: W,
  height: H,
  hint: "Arrows glide from the right toward four target rings. Press ↑ ↓ ← → (or W A S D) when the matching arrow reaches its ring. Finish the sequence with at least 65% accuracy.",
  startLabel: "Click or press Space to begin",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
  ],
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
      title: s.status === "won" ? "Perfect echo" : s.status === "over" ? "The echo faded" : "Echo Keys",
      stats: [
        { label: "Combo", value: String(s.combo) },
        { label: "Accuracy", value: `${acc}%` },
        { label: "Misses", value: String(s.miss) },
      ],
      message: `${acc}% accuracy • best combo ${s.maxCombo}`,
      summary: `Echo Keys • ${s.status === "won" ? "sequence cleared" : "sequence ended"} • ${s.score.toLocaleString()} pts • ${acc}% accuracy`,
    };
  },
};
