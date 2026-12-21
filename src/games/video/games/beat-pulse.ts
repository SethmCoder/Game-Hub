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
  verticalGradient,
  type Particle,
  type Popup,
  type VideoDefinition,
  type VideoStatus,
} from "../runtime";

const W = 900;
const H = 620;
const LANES = 4;
const LANE_W = 92;
const FIELD_X = (W - LANES * LANE_W) / 2;
const HIT_Y = 500;
const NOTE_SPEED = 430;
const PERFECT = 0.065;
const GOOD = 0.135;
const WIN_ACCURACY = 0.6;

const LANE_KEYS = [
  ["d", "1"],
  ["f", "2"],
  ["j", "3"],
  ["k", "4"],
];
const LANE_LABELS = ["D", "F", "J", "K"];
const LANE_COLORS = ["#22d3ee", "#a78bfa", "#f472b6", "#facc15"];

interface Song {
  name: string;
  bpm: number;
  beats: number;
  density: number;
  chords: number;
  seed: number;
  hue: [string, string, string];
}

const SONGS: Song[] = [
  { name: "Lantern Waltz", bpm: 92, beats: 72, density: 0.42, chords: 0.04, seed: 11, hue: ["#071a2f", "#123b5c", "#0e7490"] },
  { name: "Neon Parade", bpm: 118, beats: 96, density: 0.56, chords: 0.12, seed: 29, hue: ["#160b2e", "#3b1764", "#7e22ce"] },
  { name: "Midnight Voltage", bpm: 142, beats: 112, density: 0.68, chords: 0.2, seed: 47, hue: ["#1f0a14", "#5b1233", "#be185d"] },
];

interface Note {
  time: number;
  lane: number;
  judged: boolean;
  result: "" | "perfect" | "good" | "miss";
}

interface Judgment {
  text: string;
  color: string;
  life: number;
}

interface State {
  status: VideoStatus;
  t: number;
  song: number;
  songTime: number;
  notes: Note[];
  phase: "intro" | "playing" | "interlude" | "done";
  phaseTimer: number;
  score: number;
  combo: number;
  maxCombo: number;
  perfect: number;
  good: number;
  miss: number;
  laneFlash: number[];
  lanePress: number[];
  judgment: Judgment;
  particles: Particle[];
  popups: Popup[];
  beatPulse: number;
  lastBeat: number;
  songScores: number[];
  finishedSongs: number;
}

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function buildNotes(song: Song): Note[] {
  const rnd = seeded(song.seed);
  const beat = 60 / song.bpm;
  const notes: Note[] = [];
  let lastLane = -1;
  const subdivisions = song.bpm > 130 ? 2 : 2;
  const steps = song.beats * subdivisions;
  for (let i = 8; i < steps - 4; i++) {
    const onBeat = i % subdivisions === 0;
    const chance = onBeat ? song.density : song.density * 0.38;
    // Leave breathing room every phrase.
    const phrase = Math.floor(i / (subdivisions * 8));
    if (i % (subdivisions * 8) >= subdivisions * 7 && phrase % 2 === 1) continue;
    if (rnd() > chance) continue;
    let lane = Math.floor(rnd() * LANES);
    if (lane === lastLane && rnd() < 0.7) lane = (lane + 1 + Math.floor(rnd() * (LANES - 1))) % LANES;
    const time = 1.6 + (i / subdivisions) * beat;
    notes.push({ time, lane, judged: false, result: "" });
    lastLane = lane;
    if (rnd() < song.chords) {
      const other = (lane + 1 + Math.floor(rnd() * (LANES - 1))) % LANES;
      notes.push({ time, lane: other, judged: false, result: "" });
    }
  }
  notes.sort((a, b) => a.time - b.time || a.lane - b.lane);
  return notes;
}

function create(): State {
  return {
    status: "ready",
    t: 0,
    song: 0,
    songTime: 0,
    notes: buildNotes(SONGS[0]),
    phase: "intro",
    phaseTimer: 2.2,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    good: 0,
    miss: 0,
    laneFlash: [0, 0, 0, 0],
    lanePress: [0, 0, 0, 0],
    judgment: { text: "", color: "#fff", life: 0 },
    particles: [],
    popups: [],
    beatPulse: 0,
    lastBeat: -1,
    songScores: [],
    finishedSongs: 0,
  };
}

function laneCenter(lane: number) {
  return FIELD_X + lane * LANE_W + LANE_W / 2;
}

function accuracy(s: State) {
  const total = s.perfect + s.good + s.miss;
  if (total === 0) return 1;
  return (s.perfect + s.good * 0.5) / total;
}

function songDuration(song: Song) {
  return 1.6 + song.beats * (60 / song.bpm) + 1.5;
}

function showJudgment(s: State, text: string, color: string) {
  s.judgment = { text, color, life: 0.55 };
}

function judge(s: State, lane: number) {
  s.lanePress[lane] = 0.14;
  let best: Note | null = null;
  let bestDiff = Infinity;
  for (const note of s.notes) {
    if (note.judged || note.lane !== lane) continue;
    const diff = Math.abs(note.time - s.songTime);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = note;
    }
    if (note.time - s.songTime > GOOD) break;
  }
  const x = laneCenter(lane);
  if (!best || bestDiff > GOOD) {
    return;
  }
  best.judged = true;
  if (bestDiff <= PERFECT) {
    best.result = "perfect";
    s.perfect += 1;
    s.combo += 1;
    const points = 300 + Math.min(s.combo, 50) * 6;
    s.score += points;
    showJudgment(s, "PERFECT", "#67e8f9");
    s.laneFlash[lane] = 1;
    burst(s.particles, x, HIT_Y, LANE_COLORS[lane], 12, 170);
  } else {
    best.result = "good";
    s.good += 1;
    s.combo += 1;
    const points = 100 + Math.min(s.combo, 50) * 3;
    s.score += points;
    showJudgment(s, best.time < s.songTime ? "GOOD · late" : "GOOD · early", "#fde68a");
    s.laneFlash[lane] = 0.6;
    burst(s.particles, x, HIT_Y, LANE_COLORS[lane], 6, 110);
  }
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  if (s.combo > 0 && s.combo % 25 === 0) {
    s.popups.push({ x: W / 2, y: 250, text: `${s.combo} combo!`, color: "#f0abfc", life: 1, maxLife: 1 });
  }
}

function missNote(s: State, note: Note) {
  note.judged = true;
  note.result = "miss";
  s.miss += 1;
  s.combo = 0;
  showJudgment(s, "MISS", "#f87171");
}

function laneFromPointer(x: number, y: number): number {
  if (x < FIELD_X || x >= FIELD_X + LANES * LANE_W) return -1;
  if (y < 120) return -1;
  return Math.floor((x - FIELD_X) / LANE_W);
}

function finishSong(s: State) {
  s.finishedSongs += 1;
  s.songScores.push(s.score);
  const bonus = Math.round(accuracy(s) * 1000) + (s.miss === 0 ? 1500 : 0);
  s.score += bonus;
  if (s.song >= SONGS.length - 1) {
    s.phase = "done";
    s.status = accuracy(s) >= WIN_ACCURACY ? "won" : "over";
    return;
  }
  s.phase = "interlude";
  s.phaseTimer = 3;
}

function startSong(s: State, index: number) {
  s.song = index;
  s.notes = buildNotes(SONGS[index]);
  s.songTime = 0;
  s.phase = "intro";
  s.phaseTimer = 1.8;
  s.lastBeat = -1;
  s.judgment = { text: "", color: "#fff", life: 0 };
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number) {
  s.t += dt;
  updateParticles(s.particles, dt);
  updatePopups(s.popups, dt);
  s.judgment.life = Math.max(0, s.judgment.life - dt);
  s.beatPulse = Math.max(0, s.beatPulse - dt * 4);
  for (let i = 0; i < LANES; i++) {
    s.laneFlash[i] = Math.max(0, s.laneFlash[i] - dt * 3.5);
    s.lanePress[i] = Math.max(0, s.lanePress[i] - dt);
  }

  if (s.status !== "playing") return;

  if (s.phase === "intro" || s.phase === "interlude") {
    s.phaseTimer -= dt;
    if (s.phaseTimer <= 0) {
      if (s.phase === "interlude") startSong(s, s.song + 1);
      else s.phase = "playing";
    }
    return;
  }
  if (s.phase !== "playing") return;

  s.songTime += dt;
  const song = SONGS[s.song];
  const beatLength = 60 / song.bpm;
  const beatIndex = Math.floor((s.songTime - 1.6) / beatLength);
  if (beatIndex !== s.lastBeat && s.songTime >= 1.6) {
    s.lastBeat = beatIndex;
    s.beatPulse = 1;
  }

  for (let lane = 0; lane < LANES; lane++) {
    if (LANE_KEYS[lane].some((key) => input.pressed(key))) judge(s, lane);
  }
  if (input.pointer.pressed && !input.pointer.startedGame) {
    const lane = laneFromPointer(input.pointer.x, input.pointer.y);
    if (lane >= 0) judge(s, lane);
  }

  for (const note of s.notes) {
    if (!note.judged && s.songTime - note.time > GOOD) missNote(s, note);
  }

  if (s.songTime >= songDuration(song) && s.notes.every((n) => n.judged)) finishSong(s);
  else if (s.songTime >= songDuration(song) + 1) {
    for (const note of s.notes) if (!note.judged) missNote(s, note);
    finishSong(s);
  }
}

function drawNote(ctx: CanvasRenderingContext2D, x: number, y: number, lane: number, alpha: number) {
  const color = LANE_COLORS[lane];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  const g = ctx.createLinearGradient(x, y - 12, x, y + 12);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, color);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  roundRect(ctx, x - LANE_W / 2 + 10, y - 11, LANE_W - 20, 22, 10);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  roundRect(ctx, x - LANE_W / 2 + 18, y - 7, LANE_W - 36, 4, 2);
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: State) {
  const song = SONGS[s.song];
  ctx.fillStyle = verticalGradient(ctx, 0, H, [
    [0, song.hue[0]],
    [0.55, song.hue[1]],
    [1, song.hue[0]],
  ]);
  ctx.fillRect(0, 0, W, H);

  // stage lights
  for (let i = 0; i < LANES; i++) {
    const x = laneCenter(i);
    const g = ctx.createLinearGradient(x, 0, x, H);
    g.addColorStop(0, `${LANE_COLORS[i]}00`);
    g.addColorStop(1, LANE_COLORS[i]);
    ctx.save();
    ctx.globalAlpha = 0.08 + s.beatPulse * 0.08 + s.laneFlash[i] * 0.18;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 18, 0);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + LANE_W * 0.7, H);
    ctx.lineTo(x - LANE_W * 0.7, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // equalizer backdrop
  for (let i = 0; i < 36; i++) {
    const x = 20 + i * 24.5;
    if (x > FIELD_X - 30 && x < FIELD_X + LANES * LANE_W + 10) continue;
    const h = 20 + Math.abs(Math.sin(s.t * 3 + i * 0.7)) * (50 + s.beatPulse * 60) * (0.5 + ((i * 7) % 5) / 5);
    ctx.fillStyle = i < 18 ? "rgba(34, 211, 238, 0.22)" : "rgba(244, 114, 182, 0.22)";
    roundRect(ctx, x, H - 90 - h, 14, h, 5);
    ctx.fill();
  }

  // pulse rings on beat
  if (s.beatPulse > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${s.beatPulse * 0.18})`;
    ctx.lineWidth = 3;
    circle(ctx, W / 2, HIT_Y, 180 + (1 - s.beatPulse) * 160);
    ctx.stroke();
  }

  // lanes
  for (let lane = 0; lane < LANES; lane++) {
    const x = FIELD_X + lane * LANE_W;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(255,255,255,0.02)");
    g.addColorStop(1, "rgba(255,255,255,0.09)");
    ctx.fillStyle = g;
    ctx.fillRect(x + 2, 0, LANE_W - 4, H);
    if (s.lanePress[lane] > 0 || s.laneFlash[lane] > 0) {
      ctx.fillStyle = LANE_COLORS[lane];
      ctx.globalAlpha = Math.max(s.lanePress[lane] * 1.6, s.laneFlash[lane] * 0.3);
      ctx.fillRect(x + 2, 0, LANE_W - 4, H);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 1, 0);
    ctx.lineTo(x + 1, H);
    ctx.stroke();

    // beat guides
    if (s.phase === "playing") {
      const beatLength = 60 / song.bpm;
      const first = Math.ceil((s.songTime - 1.6) / beatLength);
      for (let b = first; b < first + 8; b++) {
        const time = 1.6 + b * beatLength;
        const y = HIT_Y - (time - s.songTime) * NOTE_SPEED;
        if (y < 0 || y > HIT_Y) continue;
        ctx.fillStyle = b % 4 === 0 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.06)";
        ctx.fillRect(x + 6, y, LANE_W - 12, 1);
      }
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(FIELD_X + LANES * LANE_W - 1, 0);
  ctx.lineTo(FIELD_X + LANES * LANE_W - 1, H);
  ctx.stroke();

  // notes
  for (const note of s.notes) {
    if (note.judged && note.result !== "miss") continue;
    const y = HIT_Y - (note.time - s.songTime) * NOTE_SPEED;
    if (y < -30 || y > H + 30) continue;
    if (note.result === "miss") {
      if (y > HIT_Y + 90) continue;
      drawNote(ctx, laneCenter(note.lane), y, note.lane, clamp(1 - (y - HIT_Y) / 90, 0, 0.35));
      continue;
    }
    drawNote(ctx, laneCenter(note.lane), y, note.lane, 1);
  }

  // hit line and receptors
  ctx.strokeStyle = `rgba(255,255,255,${0.45 + s.beatPulse * 0.4})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(FIELD_X - 16, HIT_Y);
  ctx.lineTo(FIELD_X + LANES * LANE_W + 16, HIT_Y);
  ctx.stroke();

  for (let lane = 0; lane < LANES; lane++) {
    const x = laneCenter(lane);
    const active = s.lanePress[lane] > 0 || s.laneFlash[lane] > 0;
    ctx.save();
    ctx.shadowColor = LANE_COLORS[lane];
    ctx.shadowBlur = active ? 22 : 8;
    ctx.fillStyle = active ? LANE_COLORS[lane] : "rgba(10, 12, 24, 0.85)";
    roundRect(ctx, x - LANE_W / 2 + 8, HIT_Y + 16, LANE_W - 16, 58, 12);
    ctx.fill();
    ctx.strokeStyle = LANE_COLORS[lane];
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawLabel(ctx, LANE_LABELS[lane], x, HIT_Y + 40, 26, active ? "#0f172a" : "#f8fafc");
    drawLabel(ctx, `${lane + 1}`, x, HIT_Y + 63, 11, active ? "#0f172a" : "rgba(248,250,252,0.6)");

    ctx.strokeStyle = LANE_COLORS[lane];
    ctx.globalAlpha = 0.5 + s.laneFlash[lane] * 0.5;
    ctx.lineWidth = 2;
    roundRect(ctx, x - LANE_W / 2 + 10, HIT_Y - 12, LANE_W - 20, 24, 10);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawParticles(ctx, s.particles);
  drawPopups(ctx, s.popups);

  // judgment
  if (s.judgment.life > 0) {
    const scale = 1 + s.judgment.life * 0.25;
    ctx.save();
    ctx.translate(W / 2, 330);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, s.judgment.life * 3);
    ctx.font = "900 34px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillText(s.judgment.text, 2, 3);
    ctx.fillStyle = s.judgment.color;
    ctx.fillText(s.judgment.text, 0, 0);
    ctx.restore();
  }

  if (s.combo >= 3) {
    drawLabel(ctx, `${s.combo}`, W / 2, 160, 54 + Math.min(12, s.beatPulse * 10), "#ffffff");
    drawLabel(ctx, "COMBO", W / 2, 202, 16, LANE_COLORS[s.combo % LANES]);
  }

  // header
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, 16, 14, 230, 64, 12);
  ctx.fill();
  drawLabel(ctx, `Track ${s.song + 1} of ${SONGS.length}`, 30, 34, 13, "rgba(255,255,255,0.65)", "left", 700);
  drawLabel(ctx, song.name, 30, 57, 20, "#ffffff", "left");

  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, W - 246, 14, 230, 64, 12);
  ctx.fill();
  drawLabel(ctx, `Accuracy ${Math.round(accuracy(s) * 100)}%`, W - 230, 34, 15, "#a7f3d0", "left");
  drawLabel(ctx, `P ${s.perfect}   G ${s.good}   M ${s.miss}`, W - 230, 57, 14, "#e2e8f0", "left", 700);

  // progress
  const progress = s.phase === "playing" ? clamp(s.songTime / songDuration(song), 0, 1) : s.phase === "interlude" ? 1 : 0;
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, FIELD_X, 92, LANES * LANE_W, 6, 3);
  ctx.fill();
  ctx.fillStyle = song.hue[2];
  roundRect(ctx, FIELD_X, 92, Math.max(6, LANES * LANE_W * progress), 6, 3);
  ctx.fill();

  if (s.status === "playing" && (s.phase === "intro" || s.phase === "interlude")) {
    ctx.fillStyle = "rgba(5, 5, 15, 0.72)";
    roundRect(ctx, W / 2 - 220, 220, 440, 150, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.stroke();
    if (s.phase === "interlude") {
      drawLabel(ctx, "Track complete", W / 2, 254, 18, "#a7f3d0");
      drawLabel(ctx, `Next: ${SONGS[Math.min(s.song + 1, SONGS.length - 1)].name}`, W / 2, 292, 28, "#ffffff");
      drawLabel(ctx, `Starting in ${Math.ceil(s.phaseTimer)}`, W / 2, 334, 16, "rgba(255,255,255,0.7)");
    } else {
      drawLabel(ctx, `Track ${s.song + 1}`, W / 2, 252, 16, "rgba(255,255,255,0.7)");
      drawLabel(ctx, song.name, W / 2, 290, 30, "#ffffff");
      drawLabel(ctx, `${song.bpm} BPM  •  Get ready`, W / 2, 334, 16, LANE_COLORS[1]);
    }
  }

  drawLabel(ctx, "Keys D  F  J  K  or  1  2  3  4  •  or tap a lane", W / 2, H - 18, 13, "rgba(255,255,255,0.6)", "center", 600);
}

export const beatPulse: VideoDefinition<State> = {
  slug: "beat-pulse",
  width: W,
  height: H,
  hint: "Notes fall down four lanes. Press D, F, J, K (or 1–4), or tap a lane, as each note reaches the hit line. Play three tracks and finish with at least 60% accuracy.",
  startLabel: "Click or press Space to start the set",
  touchButtons: [
    { label: "D", key: "d" },
    { label: "F", key: "f" },
    { label: "J", key: "j" },
    { label: "K", key: "k" },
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
      title:
        s.status === "won"
          ? "Encore!"
          : s.status === "over"
            ? "Off the beat"
            : "Beat Pulse",
      stats: [
        { label: "Track", value: `${s.song + 1}/${SONGS.length}` },
        { label: "Combo", value: String(s.combo) },
        { label: "Accuracy", value: `${acc}%` },
      ],
      message: `${acc}% accuracy • best combo ${s.maxCombo}`,
      summary: `Beat Pulse • ${s.status === "won" ? "set complete" : "set finished"} • ${s.score.toLocaleString()} pts • ${acc}% accuracy • best combo ${s.maxCombo}`,
    };
  },
};
