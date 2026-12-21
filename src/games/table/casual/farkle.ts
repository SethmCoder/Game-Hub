import {
  burst,
  clamp,
  roundRect,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  GOLD_LIGHT,
  H,
  MUTED,
  SERIF,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  drawToast,
  hitButton,
  inside,
  paintParticles,
  panel,
  say,
  stepParticles,
  text,
  tickNotice,
  type Button,
  type Rect,
} from "./shared";

interface Die {
  value: number;
  /** Dice kept from earlier rolls this turn. */
  kept: boolean;
  selected: boolean;
  /** Part of the active roll area. */
  active: boolean;
  x: number;
  y: number;
  rollTime: number;
  spin: number;
  shown: number;
  pop: number;
}

type Phase = "playerRoll" | "playerChoose" | "playerFarkle" | "cpuTurn" | "finished";

interface State {
  status: VideoStatus;
  target: number;
  dice: Die[];
  scores: [number, number];
  turnScore: number;
  turn: 0 | 1;
  phase: Phase;
  timer: number;
  round: number;
  farkles: [number, number];
  hotDice: number;
  message: string;
  log: string[];
  cpuPlan: number[];
  cpuAction: "roll" | "select" | "bank" | "farkle" | "continue" | "idle";
  endTimer: number;
  notice: string;
  noticeTimer: number;
  particles: Particle[];
  px: number;
  py: number;
  clock: number;
  banner: string;
  bannerTimer: number;
  rolls: number;
}

const TARGETS = [5000, 10000];

function create(): State {
  const s: State = {
    status: "ready",
    target: 10000,
    dice: [],
    scores: [0, 0],
    turnScore: 0,
    turn: 0,
    phase: "playerRoll",
    timer: 0,
    round: 1,
    farkles: [0, 0],
    hotDice: 0,
    message: "",
    log: [],
    cpuPlan: [],
    cpuAction: "idle",
    endTimer: 0,
    notice: "",
    noticeTimer: 0,
    particles: [],
    px: -1,
    py: -1,
    clock: 0,
    banner: "",
    bannerTimer: 0,
    rolls: 0,
  };
  resetMatch(s, 10000);
  return s;
}

function makeDice(): Die[] {
  return Array.from({ length: 6 }, (_, i) => ({
    value: 1 + (i % 6),
    kept: false,
    selected: false,
    active: true,
    x: 0,
    y: 0,
    rollTime: 0,
    spin: 0,
    shown: 1 + (i % 6),
    pop: 0,
  }));
}

function resetMatch(s: State, target: number): void {
  s.target = target;
  s.dice = makeDice();
  s.scores = [0, 0];
  s.turnScore = 0;
  s.turn = 0;
  s.phase = "playerRoll";
  s.timer = 0;
  s.round = 1;
  s.farkles = [0, 0];
  s.hotDice = 0;
  s.log = [];
  s.cpuPlan = [];
  s.cpuAction = "idle";
  s.endTimer = 0;
  s.banner = "";
  s.bannerTimer = 0;
  s.rolls = 0;
  s.message = "Roll the dice to begin your turn.";
  layoutDice(s);
  if (s.status === "won" || s.status === "over") s.status = "playing";
}

/**
 * Score a set of dice. Returns the best score if every die belongs to a
 * scoring combination, otherwise null.
 */
export function scoreSelection(values: number[]): number | null {
  if (values.length === 0) return null;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) counts[v]++;

  if (values.length === 6) {
    if ([1, 2, 3, 4, 5, 6].every((v) => counts[v] === 1)) return 1500;
    const pairs = [1, 2, 3, 4, 5, 6].filter((v) => counts[v] === 2).length;
    if (pairs === 3) return 1500;
  }

  const memo = new Map<string, number | null>();
  const solve = (c: number[]): number | null => {
    const key = c.join(",");
    if (memo.has(key)) return memo.get(key)!;
    if (c.every((n) => n === 0)) return 0;
    let best: number | null = null;
    const consider = (v: number | null) => {
      if (v !== null && (best === null || v > best)) best = v;
    };
    for (let face = 1; face <= 6; face++) {
      const n = c[face];
      if (n >= 3) {
        const triple = face === 1 ? 1000 : face * 100;
        for (let k = 3; k <= n; k++) {
          const next = [...c];
          next[face] -= k;
          const rest = solve(next);
          // Four, five, and six of a kind double, triple, and quadruple the three-of-a-kind score.
          const multiplier = k === 3 ? 1 : k === 4 ? 2 : k === 5 ? 3 : 4;
          if (rest !== null) consider(triple * multiplier + rest);
        }
      }
      if ((face === 1 || face === 5) && n >= 1) {
        const next = [...c];
        next[face] -= 1;
        const rest = solve(next);
        if (rest !== null) consider((face === 1 ? 100 : 50) + rest);
      }
    }
    // Two sets of three of a kind on six dice are scored as separate triples above.
    memo.set(key, best);
    return best;
  };
  return solve(counts);
}

function hasScoringDice(values: number[]): boolean {
  if (scoreSelection(values) !== null && values.length === 6) return true;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) counts[v]++;
  if (counts[1] > 0 || counts[5] > 0) return true;
  if ([2, 3, 4, 6].some((v) => counts[v] >= 3)) return true;
  if (values.length === 6) {
    if ([1, 2, 3, 4, 5, 6].every((v) => counts[v] === 1)) return true;
    if ([1, 2, 3, 4, 5, 6].filter((v) => counts[v] === 2).length === 3) return true;
  }
  return false;
}

/** Choose the highest scoring subset of the rolled dice. */
function bestSubset(indices: number[], dice: Die[]): { picks: number[]; score: number } {
  let best = { picks: [] as number[], score: 0 };
  const n = indices.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const picks: number[] = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) picks.push(indices[i]);
    const score = scoreSelection(picks.map((i) => dice[i].value));
    if (score === null) continue;
    if (score > best.score || (score === best.score && picks.length > best.picks.length)) best = { picks, score };
  }
  return best;
}

const TRAY = { x: 70, y: 170, w: 600, h: 300 };

function layoutDice(s: State): void {
  const active = s.dice.map((d, i) => ({ d, i })).filter((e) => e.d.active && !e.d.kept);
  const kept = s.dice.map((d, i) => ({ d, i })).filter((e) => e.d.kept);
  active.forEach(({ d }, k) => {
    const col = k % 3;
    const row = Math.floor(k / 3);
    const count = active.length;
    const cols = Math.min(3, count);
    const rows = Math.ceil(count / 3);
    const spacingX = 120;
    const spacingY = 120;
    d.x = TRAY.x + TRAY.w / 2 + (col - (cols - 1) / 2) * spacingX - (count > 3 && row === rows - 1 && count % 3 !== 0 ? 0 : 0);
    d.y = TRAY.y + TRAY.h / 2 + (row - (rows - 1) / 2) * spacingY;
  });
  kept.forEach(({ d }, k) => {
    d.x = 96 + k * 78;
    d.y = 520;
  });
}

function activeIndices(s: State): number[] {
  return s.dice.map((d, i) => (d.active && !d.kept ? i : -1)).filter((i) => i >= 0);
}

function selectedScore(s: State): number | null {
  const values = s.dice.filter((d) => d.selected && d.active && !d.kept).map((d) => d.value);
  return scoreSelection(values);
}

function rollActive(s: State): void {
  for (const d of s.dice) {
    if (!d.active || d.kept) continue;
    d.value = 1 + Math.floor(Math.random() * 6);
    d.rollTime = 0.55 + Math.random() * 0.25;
    d.spin = Math.random() * 6;
    d.selected = false;
    d.pop = 1;
  }
  s.rolls++;
  layoutDice(s);
}

function showBanner(s: State, message: string): void {
  s.banner = message;
  s.bannerTimer = 1.8;
}

function addLog(s: State, line: string): void {
  s.log.unshift(line);
  if (s.log.length > 6) s.log.pop();
}

function startPlayerTurn(s: State): void {
  s.turn = 0;
  s.turnScore = 0;
  for (const d of s.dice) {
    d.kept = false;
    d.active = true;
    d.selected = false;
  }
  s.phase = "playerRoll";
  s.message = "Roll all six dice.";
  layoutDice(s);
}

function playerRoll(s: State): void {
  if (s.phase === "playerChoose") {
    // Set aside the current selection before rolling again.
    if (!commitSelection(s)) return;
  } else if (s.phase !== "playerRoll") {
    return;
  }
  if (s.dice.every((d) => d.kept || !d.active)) {
    for (const d of s.dice) {
      d.kept = false;
      d.active = true;
      d.selected = false;
    }
    s.hotDice++;
    showBanner(s, "Hot dice! Roll all six");
  }
  rollActive(s);
  const values = activeIndices(s).map((i) => s.dice[i].value);
  if (!hasScoringDice(values)) {
    s.phase = "playerFarkle";
    s.timer = 0;
    s.farkles[0]++;
    s.message = `Farkle! You lose ${s.turnScore} turn points.`;
    showBanner(s, "Farkle!");
    addLog(s, `You farkled and lost ${s.turnScore}`);
    return;
  }
  s.phase = "playerChoose";
  s.message = "Select scoring dice, then roll again or bank.";
}

function commitSelection(s: State): boolean {
  const score = selectedScore(s);
  if (score === null) {
    say(s, s.dice.some((d) => d.selected) ? "Every selected die must be part of a scoring combination" : "Select at least one scoring die");
    return false;
  }
  s.turnScore += score;
  for (const d of s.dice) {
    if (d.selected && d.active && !d.kept) {
      d.kept = true;
      d.selected = false;
      d.active = false;
    }
  }
  layoutDice(s);
  return true;
}

function bank(s: State): void {
  if (s.turn !== 0) return;
  if (s.phase === "playerRoll" && s.turnScore > 0) {
    s.scores[0] += s.turnScore;
    addLog(s, `You banked ${s.turnScore}`);
    burst(s.particles, 820, 170, GOLD_LIGHT, 24, 180);
    if (s.scores[0] >= s.target) {
      finish(s, true);
      return;
    }
    const bankedNow = s.turnScore;
    s.turnScore = 0;
    startCpuTurn(s);
    s.message = `You banked ${bankedNow}. The computer is rolling.`;
    return;
  }
  if (s.phase !== "playerChoose") return;
  const selected = s.dice.some((d) => d.selected);
  if (selected) {
    if (!commitSelection(s)) return;
  }
  if (s.turnScore <= 0) {
    say(s, "Set aside scoring dice before banking");
    return;
  }
  s.scores[0] += s.turnScore;
  addLog(s, `You banked ${s.turnScore}`);
  burst(s.particles, 820, 170, GOLD_LIGHT, 24, 180);
  if (s.scores[0] >= s.target) {
    finish(s, true);
    return;
  }
  const banked = s.turnScore;
  s.turnScore = 0;
  startCpuTurn(s);
  s.message = `You banked ${banked}. The computer is rolling.`;
}

function finish(s: State, playerWon: boolean): void {
  s.status = playerWon ? "won" : "over";
  s.phase = "finished";
  s.endTimer = 0;
  s.message = playerWon ? `You reached ${s.target.toLocaleString()} first!` : `The computer reached ${s.target.toLocaleString()} first.`;
}

function startCpuTurn(s: State): void {
  s.turn = 1;
  s.turnScore = 0;
  for (const d of s.dice) {
    d.kept = false;
    d.active = true;
    d.selected = false;
  }
  s.phase = "cpuTurn";
  s.cpuAction = "roll";
  s.timer = 0.7;
  layoutDice(s);
}

function cpuShouldBank(s: State, diceLeft: number): boolean {
  const total = s.scores[1] + s.turnScore;
  if (total >= s.target) return true;
  if (s.scores[0] >= s.target - 1500 && total < s.scores[0] && s.turnScore < 1000 && diceLeft >= 3) {
    // Behind near the end: take more risk.
    return false;
  }
  const riskThreshold: Record<number, number> = { 1: 300, 2: 350, 3: 450, 4: 600, 5: 800, 6: 1000 };
  const threshold = riskThreshold[diceLeft] ?? 500;
  if (diceLeft === 6) return s.turnScore >= 1000;
  return s.turnScore >= threshold;
}

function cpuStep(s: State): void {
  if (s.cpuAction === "roll") {
    if (s.dice.every((d) => d.kept || !d.active)) {
      for (const d of s.dice) {
        d.kept = false;
        d.active = true;
        d.selected = false;
      }
      showBanner(s, "Computer has hot dice");
    }
    rollActive(s);
    const idx = activeIndices(s);
    const values = idx.map((i) => s.dice[i].value);
    if (!hasScoringDice(values)) {
      s.cpuAction = "farkle";
      s.timer = 1.3;
      s.farkles[1]++;
      s.message = `Computer farkled and loses ${s.turnScore} points.`;
      showBanner(s, "Computer farkled!");
      addLog(s, `Computer farkled and lost ${s.turnScore}`);
      return;
    }
    const best = bestSubset(idx, s.dice);
    s.cpuPlan = best.picks;
    s.cpuAction = "select";
    s.timer = 0.8;
    s.message = "Computer is choosing dice…";
    return;
  }
  if (s.cpuAction === "select") {
    for (const i of s.cpuPlan) s.dice[i].selected = true;
    const score = selectedScore(s) ?? 0;
    s.turnScore += score;
    for (const i of s.cpuPlan) {
      s.dice[i].kept = true;
      s.dice[i].selected = false;
      s.dice[i].active = false;
    }
    s.cpuPlan = [];
    layoutDice(s);
    let left = activeIndices(s).length;
    if (left === 0) left = 6;
    s.message = `Computer set aside dice for ${score}. Turn total ${s.turnScore}.`;
    if (cpuShouldBank(s, left)) {
      s.cpuAction = "bank";
      s.timer = 1;
    } else {
      s.cpuAction = "roll";
      s.timer = 1;
    }
    return;
  }
  if (s.cpuAction === "bank") {
    s.scores[1] += s.turnScore;
    addLog(s, `Computer banked ${s.turnScore}`);
    if (s.scores[1] >= s.target) {
      finish(s, false);
      return;
    }
    s.turnScore = 0;
    s.round++;
    startPlayerTurn(s);
    s.message = "Your turn. Roll the dice.";
    return;
  }
  if (s.cpuAction === "farkle") {
    s.turnScore = 0;
    s.round++;
    startPlayerTurn(s);
    s.message = "Computer farkled. Your turn: roll the dice.";
  }
}

function endPlayerFarkle(s: State): void {
  s.turnScore = 0;
  startCpuTurn(s);
}

function dieRect(d: Die): Rect {
  const size = d.kept ? 58 : 84;
  return { x: d.x - size / 2, y: d.y - size / 2, w: size, h: size };
}

function buttons(s: State): Button[] {
  const list: Button[] = [];
  const playerTurn = s.turn === 0 && s.status === "playing";
  const canRoll = playerTurn && (s.phase === "playerRoll" || (s.phase === "playerChoose" && selectedScore(s) !== null));
  const sel = selectedScore(s);
  const canBank =
    playerTurn &&
    ((s.phase === "playerChoose" && (s.turnScore > 0 || sel !== null) && (sel !== null || !s.dice.some((d) => d.selected))) ||
      (s.phase === "playerRoll" && s.turnScore > 0));
  list.push(
    { id: "roll", label: s.phase === "playerChoose" ? "Roll again" : "Roll", sub: "Space", x: 70, y: 104, w: 190, h: 50, tone: "gold", disabled: !canRoll },
    { id: "bank", label: "Bank", sub: "B", x: 272, y: 104, w: 170, h: 50, disabled: !canBank },
    {
      id: "keep",
      label: "Set aside",
      sub: sel !== null ? `+${sel}` : "Enter",
      x: 454,
      y: 104,
      w: 216,
      h: 50,
      disabled: !(playerTurn && s.phase === "playerChoose" && sel !== null),
    }
  );
  TARGETS.forEach((t, i) => {
    list.push({
      id: `target-${t}`,
      label: `First to ${t.toLocaleString()}`,
      x: 720 + i * 132,
      y: 548,
      w: 124,
      h: 38,
      active: s.target === t,
    });
  });
  list.push({ id: "auto", label: "Select best", sub: "A", x: 720, y: 494, w: 256, h: 42, disabled: !(playerTurn && s.phase === "playerChoose") });
  return list;
}

function setAsideOnly(s: State): void {
  if (s.phase !== "playerChoose") return;
  if (!commitSelection(s)) return;
  if (s.dice.every((d) => d.kept || !d.active)) {
    s.phase = "playerRoll";
    s.message = "Hot dice! All six dice scored. Roll all six again, or bank.";
    for (const d of s.dice) {
      d.kept = false;
      d.active = true;
    }
    // Keep the scored dice visible as kept until the roll? Show them ready to reroll.
    layoutDice(s);
    showBanner(s, "Hot dice!");
  } else {
    const left = activeIndices(s).length;
    s.phase = "playerRoll";
    s.message = `Turn points: ${s.turnScore}. Roll the remaining ${left} dice or bank.`;
  }
}

function update(s: State, input: Parameters<VideoDefinition<State>["update"]>[1], dt: number): void {
  s.clock += dt;
  tickNotice(s, dt);
  stepParticles(s.particles, dt);
  s.px = input.pointer.x;
  s.py = input.pointer.y;
  s.bannerTimer = Math.max(0, s.bannerTimer - dt);
  for (const d of s.dice) {
    if (d.rollTime > 0) {
      d.rollTime -= dt;
      d.spin += dt * 18;
      d.shown = 1 + (Math.floor(d.spin) % 6);
      if (d.rollTime <= 0) {
        d.rollTime = 0;
        d.shown = d.value;
      }
    } else {
      d.shown = d.value;
    }
    d.pop = Math.max(0, d.pop - dt * 2);
  }

  if (s.status === "won" || s.status === "over") {
    s.endTimer += dt;
    if (input.pointer.pressed) {
      const id = hitButton(buttons(s), input.pointer.x, input.pointer.y);
      if (id?.startsWith("target-")) resetMatch(s, Number(id.slice(7)));
    }
    return;
  }
  if (s.status !== "playing") return;

  if (s.phase === "cpuTurn") {
    s.timer -= dt;
    if (s.timer <= 0 && s.dice.every((d) => d.rollTime <= 0)) cpuStep(s);
  }
  if (s.phase === "playerFarkle") {
    s.timer += dt;
    if (s.timer > 2) endPlayerFarkle(s);
  }
  if (s.status !== "playing") return;

  if (input.pointer.pressed) {
    const x = input.pointer.x;
    const y = input.pointer.y;
    const id = hitButton(buttons(s), x, y);
    if (id) {
      if (id === "roll") playerRoll(s);
      else if (id === "bank") bank(s);
      else if (id === "keep") setAsideOnly(s);
      else if (id === "auto") autoSelect(s);
      else if (id.startsWith("target-")) {
        const target = Number(id.slice(7));
        if (target !== s.target) {
          resetMatch(s, target);
          say(s, `New game: first to ${target.toLocaleString()}`);
        }
      }
      return;
    }
    if (s.turn === 0 && s.phase === "playerChoose") {
      for (let i = 0; i < s.dice.length; i++) {
        const d = s.dice[i];
        if (!d.active || d.kept || d.rollTime > 0) continue;
        if (inside(x, y, dieRect(d))) {
          d.selected = !d.selected;
          d.pop = 0.6;
          const score = selectedScore(s);
          if (d.selected && score === null) s.message = "That selection includes dice that do not score.";
          else if (score !== null) s.message = `Selected dice score ${score}.`;
          else s.message = "Select scoring dice, then roll again or bank.";
          return;
        }
      }
    }
  }

  if (input.pressed("space") || input.pressed("r")) {
    if (s.phase === "playerRoll") playerRoll(s);
    else if (s.phase === "playerChoose" && selectedScore(s) !== null) playerRoll(s);
  }
  if (input.pressed("b")) {
    if (s.phase === "playerChoose") bank(s);
    else if (s.phase === "playerRoll" && s.turn === 0 && s.turnScore > 0) {
      s.scores[0] += s.turnScore;
      addLog(s, `You banked ${s.turnScore}`);
      if (s.scores[0] >= s.target) finish(s, true);
      else {
        s.turnScore = 0;
        startCpuTurn(s);
      }
    }
  }
  if (input.pressed("enter")) setAsideOnly(s);
  if (input.pressed("a")) autoSelect(s);
  for (let i = 1; i <= 6; i++) {
    if (input.pressed(String(i)) && s.turn === 0 && s.phase === "playerChoose") {
      const active = activeIndices(s);
      const idx = active[i - 1];
      if (idx !== undefined) s.dice[idx].selected = !s.dice[idx].selected;
    }
  }
}

function autoSelect(s: State): void {
  if (s.phase !== "playerChoose" || s.turn !== 0) return;
  const best = bestSubset(activeIndices(s), s.dice);
  for (const d of s.dice) d.selected = false;
  for (const i of best.picks) s.dice[i].selected = true;
  s.message = `Best selection scores ${best.score}.`;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function drawDie(ctx: CanvasRenderingContext2D, d: Die, time: number, selectable: boolean, hover: boolean, indexLabel: number | null): void {
  const size = d.kept ? 58 : 84;
  const rolling = d.rollTime > 0;
  ctx.save();
  const bounce = rolling ? Math.abs(Math.sin(d.rollTime * 20)) * 10 : 0;
  ctx.translate(d.x, d.y - bounce - (d.selected ? 6 : 0));
  if (rolling) ctx.rotate(Math.sin(d.spin) * 0.35);
  const sc = 1 + d.pop * 0.08;
  ctx.scale(sc, sc);

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  roundRect(ctx, -size / 2 + 4, -size / 2 + 7, size, size, size * 0.18);
  ctx.fill();

  const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  if (d.kept) {
    g.addColorStop(0, "#e7cf95");
    g.addColorStop(1, "#b8924a");
  } else if (d.selected) {
    g.addColorStop(0, "#fff3cf");
    g.addColorStop(1, "#f0c975");
  } else {
    g.addColorStop(0, "#fbf8f1");
    g.addColorStop(1, "#d9d0bf");
  }
  ctx.fillStyle = g;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18);
  ctx.fill();
  ctx.strokeStyle = d.selected ? "#8a5f16" : hover && selectable ? GOLD_LIGHT : "rgba(80,60,30,0.45)";
  ctx.lineWidth = d.selected || (hover && selectable) ? 3 : 1.5;
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size / 2 + size * 0.18, -size / 2 + 4);
  ctx.lineTo(size / 2 - size * 0.18, -size / 2 + 4);
  ctx.stroke();

  const value = d.shown;
  const pipR = size * 0.085;
  const off = size * 0.26;
  for (const [px, py] of PIPS[value] ?? []) {
    const red = value === 1;
    const pg = ctx.createRadialGradient(px * off - pipR * 0.3, py * off - pipR * 0.3, 1, px * off, py * off, pipR);
    pg.addColorStop(0, red ? "#ef4444" : "#4b5563");
    pg.addColorStop(1, red ? "#7f1d1d" : "#111827");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px * off, py * off, value === 1 ? pipR * 1.35 : pipR, 0, Math.PI * 2);
    ctx.fill();
  }
  if (d.selected) {
    ctx.strokeStyle = `rgba(217,171,78,${0.6 + Math.sin(time * 6) * 0.3})`;
    ctx.lineWidth = 3;
    roundRect(ctx, -size / 2 - 5, -size / 2 - 5, size + 10, size + 10, size * 0.2);
    ctx.stroke();
  }
  if (indexLabel !== null && selectable) {
    ctx.fillStyle = "rgba(12,13,19,0.75)";
    ctx.beginPath();
    ctx.arc(size / 2 - 4, -size / 2 + 4, 10, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, String(indexLabel), size / 2 - 4, -size / 2 + 4, 11, GOLD_LIGHT, "center", 800);
  }
  ctx.restore();
}

function drawScoreBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, label: string, score: number, target: number, active: boolean, color: string): void {
  ctx.fillStyle = active ? "rgba(217,171,78,0.14)" : "rgba(255,255,255,0.04)";
  roundRect(ctx, x, y, w, 70, 12);
  ctx.fill();
  ctx.strokeStyle = active ? "rgba(240,201,117,0.7)" : "rgba(255,255,255,0.1)";
  ctx.lineWidth = active ? 1.8 : 1;
  ctx.stroke();
  text(ctx, label, x + 14, y + 20, 13, active ? GOLD_LIGHT : MUTED, "left", 800);
  text(ctx, score.toLocaleString(), x + w - 14, y + 22, 24, CREAM, "right", 700, SERIF);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  roundRect(ctx, x + 14, y + 46, w - 28, 10, 5);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x + 14, y + 46, Math.max(0, (w - 28) * clamp(score / target, 0, 1)), 10, 5);
  ctx.fill();
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawBackground(ctx, time, "#d9ab4e");
  drawTitle(ctx, "Farkle", `First to ${s.target.toLocaleString()} • You vs Computer`);

  // Tray
  const felt = ctx.createRadialGradient(TRAY.x + TRAY.w / 2, TRAY.y + TRAY.h / 2, 20, TRAY.x + TRAY.w / 2, TRAY.y + TRAY.h / 2, 360);
  felt.addColorStop(0, s.turn === 0 ? "#1f4a36" : "#3d2740");
  felt.addColorStop(1, s.turn === 0 ? "#0f2a1e" : "#211426");
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = felt;
  roundRect(ctx, TRAY.x, TRAY.y, TRAY.w, TRAY.h, 22);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(217,171,78,0.5)";
  ctx.lineWidth = 3;
  roundRect(ctx, TRAY.x, TRAY.y, TRAY.w, TRAY.h, 22);
  ctx.stroke();
  ctx.strokeStyle = "rgba(217,171,78,0.18)";
  ctx.lineWidth = 1;
  roundRect(ctx, TRAY.x + 10, TRAY.y + 10, TRAY.w - 20, TRAY.h - 20, 16);
  ctx.stroke();

  text(ctx, s.turn === 0 ? "YOUR ROLL" : "COMPUTER'S ROLL", TRAY.x + 20, TRAY.y + 22, 12, GOLD_LIGHT, "left", 800);

  const selectable = s.turn === 0 && s.phase === "playerChoose" && s.status === "playing";
  const active = activeIndices(s);
  s.dice.forEach((d, i) => {
    if (d.kept || !d.active) return;
    const hover = inside(s.px, s.py, dieRect(d));
    const labelIndex = active.indexOf(i);
    drawDie(ctx, d, time, selectable, hover, labelIndex >= 0 ? labelIndex + 1 : null);
  });

  // Kept dice
  text(ctx, "SET ASIDE", 70, 486, 11, GOLD_LIGHT, "left", 800);
  const kept = s.dice.filter((d) => d.kept);
  if (!kept.length) text(ctx, "Scoring dice you set aside appear here", 160, 520, 13, "rgba(245,240,230,0.4)", "left", 500);
  for (const d of kept) drawDie(ctx, d, time, false, false, null);

  drawButtons(ctx, buttons(s), s.px, s.py);

  // Right panel
  panel(ctx, { x: 704, y: 92, w: 282, h: 390 }, 16);
  drawScoreBar(ctx, 720, 106, 250, s.turn === 0 ? "YOU • rolling" : "YOU", s.scores[0], s.target, s.turn === 0, GOLD);
  drawScoreBar(ctx, 720, 184, 250, s.turn === 1 ? "COMPUTER • rolling" : "COMPUTER", s.scores[1], s.target, s.turn === 1, "#c084fc");

  ctx.fillStyle = "rgba(217,171,78,0.1)";
  roundRect(ctx, 720, 264, 250, 58, 12);
  ctx.fill();
  text(ctx, "TURN POINTS", 734, 282, 11, GOLD_LIGHT, "left", 800);
  const sel = s.turn === 0 ? selectedScore(s) : null;
  text(ctx, `${s.turnScore.toLocaleString()}${sel ? `  +${sel}` : ""}`, 956, 296, 26, CREAM, "right", 700, SERIF);

  text(ctx, "SCORING", 720, 342, 11, GOLD_LIGHT, "left", 800);
  const rules = [
    "Single 1 = 100    Single 5 = 50",
    "Three of a kind = face × 100",
    "Three 1s = 1000",
    "4 / 5 / 6 of a kind = ×2 / ×3 / ×4",
    "Straight 1–6 = 1500",
    "Three pairs = 1500",
  ];
  rules.forEach((line, i) => text(ctx, line, 720, 362 + i * 18, 12, "rgba(245,240,230,0.75)", "left", 500));

  // Message
  ctx.fillStyle = "rgba(12,13,19,0.7)";
  roundRect(ctx, 70, 566, 600, 36, 10);
  ctx.fill();
  text(ctx, s.message, 370, 584, 14, CREAM, "center", 600);

  if (s.bannerTimer > 0) {
    const a = clamp(s.bannerTimer * 2, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    const scale = 1 + (1 - a) * 0.1 + Math.min(0.15, (1.8 - s.bannerTimer) * 0.5);
    ctx.translate(TRAY.x + TRAY.w / 2, TRAY.y + 54);
    ctx.scale(scale, scale);
    const bad = s.banner.toLowerCase().includes("farkle");
    text(ctx, s.banner, 2, 2, 34, "rgba(0,0,0,0.6)", "center", 700, SERIF);
    text(ctx, s.banner, 0, 0, 34, bad ? "#fca5a5" : GOLD_LIGHT, "center", 700, SERIF);
    ctx.restore();
  }

  paintParticles(ctx, s.particles);

  if (s.status === "won") {
    drawBanner(ctx, "You win!", `${s.scores[0].toLocaleString()} – ${s.scores[1].toLocaleString()}`, 220, 380);
  } else if (s.status === "over") {
    drawBanner(ctx, "Computer wins", `${s.scores[0].toLocaleString()} – ${s.scores[1].toLocaleString()}`, 220, 380, "#fca5a5");
  }
  drawToast(ctx, s.notice, s.noticeTimer, 370, 150);
}

export const farkle: VideoDefinition<State> = {
  slug: "farkle",
  width: W,
  height: H,
  hint: "Roll six dice and set aside scoring dice. Bank your turn points or risk rolling the rest. A roll with no scoring dice is a Farkle and loses the turn points. First to 10,000 wins, or choose 5,000.",
  startLabel: "Click or press Space to start",
  touchButtons: [
    { label: "Roll", key: "space" },
    { label: "Set aside", key: "enter" },
    { label: "Bank", key: "b" },
    { label: "Select best", key: "a" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.scores[0],
      status: s.status,
      title: s.status === "over" ? "Computer wins" : s.status === "won" ? "You win!" : "Farkle",
      stats: [
        { label: "You", value: s.scores[0].toLocaleString() },
        { label: "Computer", value: s.scores[1].toLocaleString() },
        { label: "Turn", value: s.turnScore.toLocaleString() },
        { label: "Target", value: s.target.toLocaleString() },
      ],
      message:
        s.status === "won" || s.status === "over"
          ? `${s.scores[0].toLocaleString()} – ${s.scores[1].toLocaleString()}`
          : s.turn === 0
            ? "Your turn"
            : "Computer's turn",
      summary: `Farkle • ${s.status === "won" ? "you won" : s.status === "over" ? "computer won" : "in progress"} • you ${s.scores[0].toLocaleString()} – computer ${s.scores[1].toLocaleString()} • target ${s.target.toLocaleString()}`,
    };
  },
};
