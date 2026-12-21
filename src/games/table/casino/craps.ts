import {
  burst,
  updateParticles,
  type FrameInput,
  type Particle,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD,
  START_BANKROLL,
  chipSelectorLayout,
  drawBanner,
  drawButton,
  drawChipSelector,
  drawChipStack,
  drawDie,
  drawEndCard,
  drawFelt,
  drawPanel,
  drawSparkles,
  drawTitle,
  endedStatus,
  fitText,
  formatChips,
  inside,
  rollDie,
  sessionOutcome,
  text,
  type Rect,
  type UiButton,
} from "./shared";

const W = 1100;
const H = 680;
const MAX_ROLLS = 30;
const POINTS = [4, 5, 6, 8, 9, 10];

type BetKey =
  | "pass"
  | "dontpass"
  | "passodds"
  | "dontodds"
  | "come"
  | "dontcome"
  | "field"
  | `place:${number}`
  | `comepoint:${number}`
  | `comeodds:${number}`
  | `dontpoint:${number}`
  | `dontodds:${number}`;

interface Spot {
  key: BetKey;
  label: string;
  rect: Rect;
  note?: string;
}

const SPOTS: Spot[] = [
  { key: "dontcome", label: "DON'T COME BAR 12", rect: { x: 250, y: 112, w: 560, h: 48 }, note: "like Don't Pass, after a point" },
  ...POINTS.map((n, i) => ({
    key: `place:${n}` as BetKey,
    label: n === 6 ? "SIX" : n === 9 ? "NINE" : String(n),
    rect: { x: 250 + i * (560 / 6), y: 166, w: 560 / 6, h: 92 },
    note: "PLACE",
  })),
  { key: "come", label: "COME", rect: { x: 250, y: 264, w: 560, h: 92 }, note: "after the point is on" },
  { key: "field", label: "FIELD", rect: { x: 250, y: 362, w: 560, h: 70 }, note: "2  3  4  9  10  11  12" },
  { key: "dontpass", label: "DON'T PASS BAR 12", rect: { x: 214, y: 444, w: 632, h: 48 } },
  { key: "pass", label: "PASS LINE", rect: { x: 180, y: 502, w: 700, h: 58 } },
  { key: "passodds", label: "PASS ODDS", rect: { x: 180, y: 446, w: 28, h: 46 } },
  { key: "dontodds", label: "LAY ODDS", rect: { x: 852, y: 446, w: 28, h: 46 } },
];

// Odds areas are drawn separately beside the line bets so they are easy to tap.
const PASS_ODDS: Rect = { x: 30, y: 444, w: 140, h: 48 };
const DONT_ODDS: Rect = { x: 30, y: 390, w: 140, h: 46 };

/** Profit paid per unit staked, as a fraction. */
export function passOddsProfit(point: number, amount: number): number {
  if (point === 4 || point === 10) return amount * 2;
  if (point === 5 || point === 9) return (amount * 3) / 2;
  return (amount * 6) / 5;
}

export function layOddsProfit(point: number, amount: number): number {
  if (point === 4 || point === 10) return amount / 2;
  if (point === 5 || point === 9) return (amount * 2) / 3;
  return (amount * 5) / 6;
}

export function placeProfit(point: number, amount: number): number {
  if (point === 4 || point === 10) return (amount * 9) / 5;
  if (point === 5 || point === 9) return (amount * 7) / 5;
  return (amount * 7) / 6;
}

function oddsMultiple(point: number, kind: "take" | "lay" | "place"): number {
  if (kind === "take") {
    if (point === 5 || point === 9) return 2;
    if (point === 6 || point === 8) return 5;
    return 1;
  }
  if (kind === "lay") {
    if (point === 4 || point === 10) return 2;
    if (point === 5 || point === 9) return 3;
    return 6;
  }
  if (point === 6 || point === 8) return 6;
  return 5;
}

export function fieldProfit(total: number, amount: number): number | null {
  if (total === 2 || total === 12) return amount * 2;
  if ([3, 4, 9, 10, 11].includes(total)) return amount;
  return null;
}

interface TravelBet {
  number: number;
  amount: number;
  odds: number;
}

interface State {
  status: VideoStatus;
  bankroll: number;
  chip: number;
  bets: Partial<Record<BetKey, number>>;
  comePoints: TravelBet[];
  dontPoints: TravelBet[];
  point: number | null;
  undoStack: { key: string; amount: number }[];
  phase: "betting" | "rolling" | "result";
  rollT: number;
  dice: [number, number];
  nextDice: [number, number];
  rolls: number;
  history: { a: number; b: number; total: number }[];
  message: string;
  tone: "neutral" | "win" | "lose";
  resultTimer: number;
  lastNet: number;
  particles: Particle[];
  pointerX: number;
  pointerY: number;
  endDetail: string;
  puckPulse: number;
}

const CHIPS = chipSelectorLayout(30, 612, 46, 7);

const BUTTONS: UiButton[] = [
  { id: "roll", label: "Roll dice", sub: "Space", x: 700, y: 606, w: 130, h: 52, tone: "green" },
  { id: "undo", label: "Undo", sub: "U", x: 840, y: 606, w: 74, h: 52, tone: "dark" },
  { id: "clear", label: "Take down", sub: "C", x: 922, y: 606, w: 100, h: 52, tone: "dark" },
  { id: "cash", label: "Cash out", sub: "X", x: 952, y: 26, w: 120, h: 44, tone: "red" },
];

function sumBets(map: Partial<Record<BetKey, number>>): number {
  return Object.values(map).reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function totalOnTable(s: State): number {
  let total = sumBets(s.bets);
  for (const b of s.comePoints) total += b.amount + b.odds;
  for (const b of s.dontPoints) total += b.amount + b.odds;
  return total;
}

function wealth(s: State): number {
  return s.bankroll + totalOnTable(s);
}

function create(): State {
  return {
    status: "ready",
    bankroll: START_BANKROLL,
    chip: 10,
    bets: {},
    comePoints: [],
    dontPoints: [],
    point: null,
    undoStack: [],
    phase: "betting",
    rollT: 0,
    dice: [3, 4],
    nextDice: [3, 4],
    rolls: 0,
    history: [],
    message: "Come-out roll: bet the Pass Line or Don't Pass, then roll.",
    tone: "neutral",
    resultTimer: 0,
    lastNet: 0,
    particles: [],
    pointerX: -1,
    pointerY: -1,
    endDetail: "",
    puckPulse: 0,
  };
}

function getBet(s: State, key: BetKey): number {
  return s.bets[key] ?? 0;
}

function addBet(s: State, key: BetKey, amount: number): void {
  s.bets[key] = getBet(s, key) + amount;
}

function finish(s: State, detail: string): void {
  if (endedStatus(s.status)) return;
  if (s.phase !== "rolling") {
    s.bankroll += totalOnTable(s);
    s.bets = {};
    s.comePoints = [];
    s.dontPoints = [];
  }
  const chips = wealth(s);
  s.status = sessionOutcome(chips);
  s.endDetail = detail;
  s.message =
    s.status === "won"
      ? `You finished ahead with ${formatChips(chips)} chips.`
      : chips <= 0
        ? "You ran out of chips. Session over."
        : `Session finished with ${formatChips(chips)} chips.`;
}

function pointOfKey(key: string): number | null {
  const match = key.match(/:(\d+)$/);
  return match ? Number(match[1]) : null;
}

function removable(s: State, key: string): boolean {
  if (key === "pass") return s.point === null;
  if (key.startsWith("comepoint:")) return false;
  return true;
}

function placeOn(s: State, key: string): void {
  const amount = s.chip;
  if (s.bankroll < amount) {
    s.message = "Not enough chips in your bankroll for that chip.";
    s.tone = "lose";
    return;
  }

  if (key === "come" || key === "dontcome") {
    if (s.point === null) {
      s.message = `${key === "come" ? "Come" : "Don't Come"} bets can be placed only after a point is established.`;
      s.tone = "lose";
      return;
    }
  }
  if (key === "pass" && s.point !== null && getBet(s, "pass") > 0) {
    // Adding to pass line after point is allowed in some casinos, but contract bets usually stay fixed.
    s.message = "The Pass Line bet is locked while the point is on. You can add Pass odds.";
    s.tone = "lose";
    return;
  }
  if (key === "passodds") {
    if (s.point === null || getBet(s, "pass") <= 0) {
      s.message = "Pass odds require a Pass Line bet and an established point.";
      s.tone = "lose";
      return;
    }
  }
  if (key === "dontodds") {
    if (s.point === null || getBet(s, "dontpass") <= 0) {
      s.message = "Lay odds require a Don't Pass bet and an established point.";
      s.tone = "lose";
      return;
    }
  }

  const comeOdds = key.match(/^comeodds:(\d+)$/);
  const dontOdds = key.match(/^dontodds:(\d+)$/);
  if (comeOdds) {
    const n = Number(comeOdds[1]);
    const bet = s.comePoints.find((b) => b.number === n);
    if (!bet) return;
    const mult = oddsMultiple(n, "take");
    if ((bet.odds + amount) % mult !== 0) {
      s.message = `Odds on ${n} must total a multiple of ${mult} for an exact payout.`;
      s.tone = "lose";
      return;
    }
  }
  if (dontOdds) {
    const n = Number(dontOdds[1]);
    const bet = s.dontPoints.find((b) => b.number === n);
    if (!bet) return;
    const mult = oddsMultiple(n, "lay");
    if ((bet.odds + amount) % mult !== 0) {
      s.message = `Lay odds on ${n} must total a multiple of ${mult} for an exact payout.`;
      s.tone = "lose";
      return;
    }
  }
  if (key === "passodds" && s.point !== null) {
    const mult = oddsMultiple(s.point, "take");
    if ((getBet(s, "passodds") + amount) % mult !== 0) {
      s.message = `Pass odds on ${s.point} must total a multiple of ${mult}.`;
      s.tone = "lose";
      return;
    }
  }
  if (key === "dontodds" && s.point !== null) {
    const mult = oddsMultiple(s.point, "lay");
    if ((getBet(s, "dontodds") + amount) % mult !== 0) {
      s.message = `Lay odds on ${s.point} must total a multiple of ${mult}.`;
      s.tone = "lose";
      return;
    }
  }
  if (key.startsWith("place:")) {
    const n = pointOfKey(key)!;
    const mult = oddsMultiple(n, "place");
    if ((getBet(s, key as BetKey) + amount) % mult !== 0) {
      s.message = `Place bets on ${n} must total a multiple of ${mult} so the payout is exact.`;
      s.tone = "lose";
      return;
    }
  }

  s.bankroll -= amount;
  if (comeOdds) {
    const bet = s.comePoints.find((b) => b.number === Number(comeOdds[1]))!;
    bet.odds += amount;
  } else if (dontOdds) {
    const bet = s.dontPoints.find((b) => b.number === Number(dontOdds[1]))!;
    bet.odds += amount;
  } else {
    addBet(s, key as BetKey, amount);
  }
  s.undoStack.push({ key, amount });
  s.message = `Placed ${formatChips(amount)} on ${labelFor(key)}.`;
  s.tone = "neutral";
}

function labelFor(key: string): string {
  const names: Record<string, string> = {
    pass: "Pass Line",
    dontpass: "Don't Pass",
    passodds: "Pass odds",
    dontodds: "Don't Pass lay odds",
    come: "Come",
    dontcome: "Don't Come",
    field: "Field",
  };
  if (names[key]) return names[key];
  const n = pointOfKey(key);
  if (key.startsWith("place:")) return `Place ${n}`;
  if (key.startsWith("comeodds:")) return `Come odds on ${n}`;
  if (key.startsWith("dontodds:")) return `Don't Come lay odds on ${n}`;
  return key;
}

function removeKey(s: State, key: string, amount: number): void {
  const comeOdds = key.match(/^comeodds:(\d+)$/);
  const dontOdds = key.match(/^dontodds:(\d+)$/);
  if (comeOdds) {
    const bet = s.comePoints.find((b) => b.number === Number(comeOdds[1]));
    if (bet) bet.odds = Math.max(0, bet.odds - amount);
  } else if (dontOdds) {
    const bet = s.dontPoints.find((b) => b.number === Number(dontOdds[1]));
    if (bet) bet.odds = Math.max(0, bet.odds - amount);
  } else {
    const k = key as BetKey;
    s.bets[k] = Math.max(0, getBet(s, k) - amount);
    if (s.bets[k] === 0) delete s.bets[k];
  }
  s.bankroll += amount;
}

function undo(s: State): void {
  while (s.undoStack.length > 0) {
    const last = s.undoStack[s.undoStack.length - 1];
    if (!removable(s, last.key)) {
      s.undoStack.pop();
      continue;
    }
    s.undoStack.pop();
    removeKey(s, last.key, last.amount);
    s.message = `Removed ${formatChips(last.amount)} from ${labelFor(last.key)}.`;
    return;
  }
  s.message = "No removable bet to undo. Pass Line and Come bets stay up once they travel to a point.";
}

function takeDown(s: State): void {
  let returned = 0;
  const keys = Object.keys(s.bets) as BetKey[];
  for (const key of keys) {
    if (!removable(s, key)) continue;
    const amount = getBet(s, key);
    returned += amount;
    delete s.bets[key];
  }
  for (const bet of s.comePoints) {
    returned += bet.odds;
    bet.odds = 0;
  }
  for (const bet of s.dontPoints) {
    returned += bet.amount + bet.odds;
    bet.amount = 0;
    bet.odds = 0;
  }
  s.dontPoints = s.dontPoints.filter((b) => b.amount > 0);
  s.undoStack = [];
  s.bankroll += returned;
  s.message =
    returned > 0
      ? `Took down ${formatChips(returned)} chips. Contract Pass and Come bets remain.`
      : "No bets can be taken down right now.";
}

function startRoll(s: State): void {
  if (s.phase === "rolling") return;
  if (totalOnTable(s) <= 0) {
    s.message = "Place a bet before rolling the dice.";
    s.tone = "lose";
    return;
  }
  s.nextDice = [rollDie(), rollDie()];
  s.phase = "rolling";
  s.rollT = 0;
  s.undoStack = [];
  s.message = "Dice are rolling…";
  s.tone = "neutral";
}

function payWin(returned: { value: number }, stake: number, profit: number, notes: string[], label: string): void {
  const win = Math.round(profit);
  returned.value += stake + win;
  notes.push(`${label} +${formatChips(win)}`);
}

function settleRoll(s: State): void {
  const [a, b] = s.nextDice;
  s.dice = [a, b];
  const total = a + b;
  const before = wealth(s);
  const returned = { value: 0 };
  const notes: string[] = [];
  const wasComeOut = s.point === null;
  const point = s.point;

  // Field is a one-roll bet.
  const field = getBet(s, "field");
  if (field > 0) {
    const profit = fieldProfit(total, field);
    if (profit !== null) payWin(returned, field, profit, notes, "Field");
    else notes.push("Field lost");
    delete s.bets.field;
  }

  // Place bets are off on the come-out roll.
  if (!wasComeOut) {
    for (const n of POINTS) {
      const key = `place:${n}` as BetKey;
      const amount = getBet(s, key);
      if (amount <= 0) continue;
      if (total === n) {
        payWin(returned, amount, placeProfit(n, amount), notes, `Place ${n}`);
        delete s.bets[key];
      } else if (total === 7) {
        notes.push(`Place ${n} lost`);
        delete s.bets[key];
      }
    }
  }

  // Come bets that already travelled to a number.
  const remainingCome: TravelBet[] = [];
  for (const bet of s.comePoints) {
    if (total === bet.number) {
      payWin(returned, bet.amount, bet.amount, notes, `Come ${bet.number}`);
      if (bet.odds > 0) payWin(returned, bet.odds, passOddsProfit(bet.number, bet.odds), notes, `Come odds ${bet.number}`);
    } else if (total === 7) {
      notes.push(`Come ${bet.number} lost`);
    } else {
      remainingCome.push(bet);
    }
  }
  s.comePoints = remainingCome;

  const remainingDont: TravelBet[] = [];
  for (const bet of s.dontPoints) {
    if (total === 7) {
      payWin(returned, bet.amount, bet.amount, notes, `Don't Come ${bet.number}`);
      if (bet.odds > 0) payWin(returned, bet.odds, layOddsProfit(bet.number, bet.odds), notes, `Don't Come odds ${bet.number}`);
    } else if (total === bet.number) {
      notes.push(`Don't Come ${bet.number} lost`);
    } else {
      remainingDont.push(bet);
    }
  }
  s.dontPoints = remainingDont;

  // Waiting Come bet.
  const come = getBet(s, "come");
  if (come > 0) {
    if (total === 7 || total === 11) {
      payWin(returned, come, come, notes, "Come");
    } else if (total === 2 || total === 3 || total === 12) {
      notes.push("Come lost");
    } else {
      const existing = s.comePoints.find((bet) => bet.number === total);
      if (existing) existing.amount += come;
      else s.comePoints.push({ number: total, amount: come, odds: 0 });
      notes.push(`Come moves to ${total}`);
    }
    delete s.bets.come;
  }

  const dontCome = getBet(s, "dontcome");
  if (dontCome > 0) {
    if (total === 2 || total === 3) {
      payWin(returned, dontCome, dontCome, notes, "Don't Come");
    } else if (total === 12) {
      returned.value += dontCome;
      notes.push("Don't Come pushes on 12");
    } else if (total === 7 || total === 11) {
      notes.push("Don't Come lost");
    } else {
      const existing = s.dontPoints.find((bet) => bet.number === total);
      if (existing) existing.amount += dontCome;
      else s.dontPoints.push({ number: total, amount: dontCome, odds: 0 });
      notes.push(`Don't Come moves behind ${total}`);
    }
    delete s.bets.dontcome;
  }

  // Pass line and Don't Pass.
  const pass = getBet(s, "pass");
  const dont = getBet(s, "dontpass");
  const passOdds = getBet(s, "passodds");
  const dontOdds = getBet(s, "dontodds");

  if (wasComeOut) {
    if (total === 7 || total === 11) {
      if (pass > 0) payWin(returned, pass, pass, notes, "Pass Line");
      if (dont > 0) notes.push("Don't Pass lost");
      if (pass > 0) delete s.bets.pass;
      if (dont > 0) delete s.bets.dontpass;
    } else if (total === 2 || total === 3 || total === 12) {
      if (pass > 0) {
        notes.push("Pass Line lost");
        delete s.bets.pass;
      }
      if (dont > 0) {
        if (total === 12) {
          returned.value += dont;
          notes.push("Don't Pass pushes on 12");
        } else {
          payWin(returned, dont, dont, notes, "Don't Pass");
        }
        delete s.bets.dontpass;
      }
    } else {
      s.point = total;
      notes.push(`Point is ${total}`);
    }
  } else if (point !== null) {
    if (total === point) {
      if (pass > 0) {
        payWin(returned, pass, pass, notes, "Pass Line");
        delete s.bets.pass;
      }
      if (passOdds > 0) {
        payWin(returned, passOdds, passOddsProfit(point, passOdds), notes, "Pass odds");
        delete s.bets.passodds;
      }
      if (dont > 0) {
        notes.push("Don't Pass lost");
        delete s.bets.dontpass;
      }
      if (dontOdds > 0) delete s.bets.dontodds;
      s.point = null;
      notes.push("Point made");
    } else if (total === 7) {
      if (pass > 0) {
        notes.push("Pass Line lost");
        delete s.bets.pass;
      }
      if (passOdds > 0) delete s.bets.passodds;
      if (dont > 0) {
        payWin(returned, dont, dont, notes, "Don't Pass");
        delete s.bets.dontpass;
      }
      if (dontOdds > 0) {
        payWin(returned, dontOdds, layOddsProfit(point, dontOdds), notes, "Lay odds");
        delete s.bets.dontodds;
      }
      s.point = null;
      notes.push("Seven out");
    }
  }

  // Odds without a flat bet should not remain.
  if (getBet(s, "pass") <= 0 && getBet(s, "passodds") > 0 && s.point === null) {
    returned.value += getBet(s, "passodds");
    delete s.bets.passodds;
  }

  s.bankroll += returned.value;
  s.rolls += 1;
  s.history.unshift({ a, b, total });
  if (s.history.length > 12) s.history.length = 12;
  s.lastNet = wealth(s) - before;
  s.phase = "result";
  s.resultTimer = 1.4;
  s.puckPulse = 1;

  const detail = notes.length ? notes.slice(0, 4).join(" • ") : "No bets decided";
  s.message = `Rolled ${a} + ${b} = ${total}. ${detail}. Net ${s.lastNet >= 0 ? "+" : ""}${formatChips(s.lastNet)}.`;
  s.tone = s.lastNet > 0 ? "win" : s.lastNet < 0 ? "lose" : "neutral";
  if (s.lastNet > 0) burst(s.particles, 120, 250, "#ffe08a", 26, 200);

  if (wealth(s) <= 0) {
    finish(s, "The bankroll reached 0 chips.");
  } else if (s.rolls >= MAX_ROLLS) {
    finish(s, `All ${MAX_ROLLS} rolls are complete. Remaining bets were returned.`);
  }
}

function click(s: State, x: number, y: number): void {
  if (s.status !== "playing") return;
  for (const chip of CHIPS) {
    if (inside(chip.rect, x, y, 3)) {
      s.chip = chip.value;
      s.message = `Selected ${chip.value}-chip.`;
      s.tone = "neutral";
      return;
    }
  }
  for (const b of BUTTONS) {
    if (!inside(b, x, y)) continue;
    if (b.id === "cash") {
      if (s.phase === "rolling") {
        s.message = "Wait for the dice to stop before cashing out.";
        return;
      }
      finish(s, "You cashed out. Bets still on the table were returned.");
      return;
    }
    if (s.phase === "rolling") return;
    if (b.id === "roll") startRoll(s);
    else if (b.id === "undo") undo(s);
    else if (b.id === "clear") takeDown(s);
    return;
  }
  if (s.phase === "rolling") return;

  if (inside(PASS_ODDS, x, y)) {
    placeOn(s, "passodds");
    return;
  }
  if (inside(DONT_ODDS, x, y)) {
    placeOn(s, "dontodds");
    return;
  }

  // Odds behind travelled come bets: click the upper part of a point box.
  for (let i = 0; i < POINTS.length; i++) {
    const n = POINTS[i];
    const box = SPOTS.find((sp) => sp.key === `place:${n}`)!.rect;
    const comeBet = s.comePoints.find((bet) => bet.number === n);
    const dontBet = s.dontPoints.find((bet) => bet.number === n);
    const oddsZone = { x: box.x, y: box.y + box.h - 26, w: box.w, h: 26 };
    if ((comeBet || dontBet) && inside(oddsZone, x, y)) {
      if (comeBet && dontBet) {
        // Left half adds come odds, right half adds lay odds.
        placeOn(s, x < box.x + box.w / 2 ? `comeodds:${n}` : `dontodds:${n}`);
      } else {
        placeOn(s, comeBet ? `comeodds:${n}` : `dontodds:${n}`);
      }
      return;
    }
  }

  for (const spot of SPOTS) {
    if (spot.key === "passodds" || spot.key === "dontodds") continue;
    if (inside(spot.rect, x, y)) {
      placeOn(s, spot.key);
      return;
    }
  }
}

function update(s: State, input: FrameInput, dt: number): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  updateParticles(s.particles, dt);
  s.puckPulse = Math.max(0, s.puckPulse - dt);
  if (s.status !== "playing") return;
  if (s.phase !== "rolling" && wealth(s) < 1) {
    finish(s, "The bankroll reached 0 chips.");
    return;
  }
  if (input.pointer.pressed) click(s, input.pointer.x, input.pointer.y);

  if (s.phase !== "rolling") {
    if (input.pressed("space") || input.pressed("enter")) startRoll(s);
    if (input.pressed("u")) undo(s);
    if (input.pressed("c")) takeDown(s);
    if (input.pressed("x")) finish(s, "You cashed out. Bets still on the table were returned.");
    if (s.phase === "result") {
      s.resultTimer -= dt;
      if (s.resultTimer <= 0) s.phase = "betting";
    }
  } else {
    s.rollT += dt;
    if (s.rollT < 1.25) {
      if (Math.floor(s.rollT * 14) !== Math.floor((s.rollT - dt) * 14)) {
        s.dice = [rollDie(), rollDie()];
      }
    } else {
      settleRoll(s);
    }
  }
}

function pointBox(n: number): Rect {
  return SPOTS.find((sp) => sp.key === `place:${n}`)!.rect;
}

function drawPuck(ctx: CanvasRenderingContext2D, s: State): void {
  let x = 282;
  let y = 136;
  if (s.point !== null) {
    const box = pointBox(s.point);
    x = box.x + box.w - 20;
    y = box.y + 20;
  }
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = s.point === null ? "#f4f4f4" : "#151515";
  ctx.beginPath();
  ctx.arc(x, y, 22 + s.puckPulse * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = s.point === null ? "#222" : "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, s.point === null ? "OFF" : "ON", x, y + 1, 14, s.point === null ? "#111" : "#fff", "center", 900);
  ctx.restore();
}

function drawSpot(ctx: CanvasRenderingContext2D, s: State, spot: Spot): void {
  const r = spot.rect;
  const hover = inside(r, s.pointerX, s.pointerY) && s.status === "playing" && s.phase !== "rolling";
  ctx.fillStyle = hover ? "rgba(255,255,255,0.10)" : "rgba(0, 35, 18, 0.22)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = "rgba(244, 226, 170, 0.9)";
  ctx.lineWidth = spot.key === "pass" ? 3 : 2;
  if (spot.key === "pass" || spot.key === "dontpass") {
    ctx.beginPath();
    if (spot.key === "pass") {
      ctx.moveTo(r.x + 24, r.y + r.h);
      ctx.lineTo(r.x, r.y + r.h - 24);
      ctx.lineTo(r.x, r.y);
      ctx.lineTo(r.x + r.w, r.y);
      ctx.lineTo(r.x + r.w, r.y + r.h - 24);
      ctx.lineTo(r.x + r.w - 24, r.y + r.h);
      ctx.closePath();
    } else {
      ctx.rect(r.x, r.y, r.w, r.h);
    }
    ctx.stroke();
  } else {
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }

  const amount = getBet(s, spot.key);
  if (spot.key.startsWith("place:")) {
    const n = pointOfKey(spot.key)!;
    text(ctx, spot.label, r.x + r.w / 2, r.y + 52, n === 6 || n === 9 ? 25 : 32, CREAM, "center", 800, "Georgia, 'Times New Roman', serif");
    text(ctx, "PLACE", r.x + r.w / 2, r.y + 14, 10, GOLD, "center", 800);
    if (s.point === null) text(ctx, "off", r.x + r.w - 14, r.y + 14, 10, "rgba(255,255,255,0.55)", "right", 700);
    if (amount > 0) drawChipStack(ctx, r.x + r.w / 2, r.y + 50, amount, 12);
    const come = s.comePoints.find((bet) => bet.number === n);
    const dont = s.dontPoints.find((bet) => bet.number === n);
    if (come) {
      drawChipStack(ctx, r.x + 20, r.y + r.h - 14, come.amount, 9);
      if (come.odds > 0) drawChipStack(ctx, r.x + 42, r.y + r.h - 14, come.odds, 8);
    }
    if (dont) {
      drawChipStack(ctx, r.x + r.w - 22, r.y + 30, dont.amount + dont.odds, 9);
      text(ctx, "DC", r.x + r.w - 22, r.y + 12, 9, "#fecaca", "center", 800);
    }
    if (come || dont) {
      text(ctx, "tap bottom for odds", r.x + r.w / 2, r.y + r.h - 7, 8, "rgba(255,240,190,0.75)", "center", 600);
    }
    return;
  }

  let labelY = r.y + r.h / 2;
  if (spot.key === "field") {
    text(ctx, "FIELD", r.x + r.w / 2, r.y + 20, 18, GOLD, "center", 800);
    text(ctx, "2 pays 2:1     3   4   9   10   11     12 pays 2:1", r.x + r.w / 2, r.y + 48, 16, CREAM, "center", 700);
    labelY = r.y + 36;
  } else if (spot.key === "come") {
    text(ctx, "COME", r.x + r.w / 2, r.y + r.h / 2 - 8, 34, "#fca5a5", "center", 800, "Georgia, 'Times New Roman', serif");
    text(ctx, spot.note ?? "", r.x + r.w / 2, r.y + r.h / 2 + 22, 12, "rgba(247,240,220,0.7)", "center", 600);
  } else {
    fitText(ctx, spot.label, r.x + r.w / 2, labelY, r.w - 30, spot.key === "pass" ? 26 : 20, CREAM, "center", 800);
  }
  if (amount > 0) {
    const cx = spot.key === "pass" || spot.key === "dontpass" || spot.key === "field" || spot.key === "come" || spot.key === "dontcome"
      ? r.x + 70
      : r.x + r.w / 2;
    drawChipStack(ctx, cx, labelY - 4, amount, 13);
  }
}

function drawOdds(ctx: CanvasRenderingContext2D, s: State, rect: Rect, key: BetKey, label: string, sub: string): void {
  const hover = inside(rect, s.pointerX, s.pointerY);
  drawPanel(ctx, rect, hover ? "rgba(255,255,255,0.14)" : "rgba(0, 30, 16, 0.55)", "rgba(232,197,106,0.75)", 8);
  text(ctx, label, rect.x + rect.w / 2, rect.y + 17, 13, GOLD, "center", 800);
  fitText(ctx, sub, rect.x + rect.w / 2, rect.y + 39, rect.w - 10, 11, CREAM, "center", 600);
  const amount = getBet(s, key);
  if (amount > 0) drawChipStack(ctx, rect.x + 17, rect.y + rect.h / 2 - 5, amount, 10);
}

function drawDiceArea(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawPanel(ctx, { x: 28, y: 100, w: 142, h: 280 }, "rgba(36, 18, 8, 0.45)", "rgba(232,197,106,0.6)", 16);
  text(ctx, "DICE", 97, 122, 13, GOLD, "center", 800);
  const rolling = s.phase === "rolling";
  const bounce = rolling ? Math.abs(Math.sin(s.rollT * 16)) * 22 : 0;
  const rot1 = rolling ? s.rollT * 13 : 0.12;
  const rot2 = rolling ? -s.rollT * 11 : -0.16;
  const shake = rolling ? Math.sin(time * 40) * 4 : 0;
  drawDie(ctx, 68 + shake, 178, 54, s.dice[0], rot1, bounce * 0.6);
  drawDie(ctx, 126 - shake, 232, 54, s.dice[1], rot2, bounce * 0.5);

  const total = s.dice[0] + s.dice[1];
  drawPanel(ctx, { x: 42, y: 278, w: 114, h: 38 }, "rgba(5, 18, 10, 0.85)", GOLD, 10);
  text(ctx, rolling ? "…" : `Total ${total}`, 99, 297, 17, CREAM, "center", 800);

  text(ctx, s.point === null ? "COME OUT" : `POINT ${s.point}`, 99, 337, 15, s.point === null ? "#e5e7eb" : "#ffe08a", "center", 800);
  text(ctx, `${s.point === null ? "Puck off" : "Puck on"} • ${s.rolls}/${MAX_ROLLS}`, 99, 360, 12, "rgba(247,240,220,0.75)", "center", 600);
}

function drawHistory(ctx: CanvasRenderingContext2D, s: State): void {
  text(ctx, "ROLLS", 1030, 112, 11, GOLD, "right", 800);
  s.history.forEach((h, i) => {
    const y = 138 + i * 30;
    ctx.fillStyle = h.total === 7 ? "rgba(160, 30, 36, 0.8)" : "rgba(5, 25, 14, 0.7)";
    ctx.beginPath();
    ctx.roundRect(1000, y - 12, 72, 25, 8);
    ctx.fill();
    text(ctx, `${h.a}·${h.b} = ${h.total}`, 1036, y + 1, 12, CREAM, "center", 700);
  });
}

function drawPaytable(ctx: CanvasRenderingContext2D): void {
  drawPanel(ctx, { x: 28, y: 500, w: 142, h: 96 }, "rgba(5, 20, 12, 0.72)", "rgba(232,197,106,0.5)", 10);
  text(ctx, "ODDS PAY", 40, 514, 10, GOLD, "left", 800);
  text(ctx, "4 / 10:  2:1", 40, 532, 11, CREAM, "left", 600);
  text(ctx, "5 / 9:   3:2", 40, 548, 11, CREAM, "left", 600);
  text(ctx, "6 / 8:   6:5", 40, 564, 11, CREAM, "left", 600);
  text(ctx, "Line bets 1:1", 40, 582, 11, CREAM, "left", 600);
}

function draw(ctx: CanvasRenderingContext2D, s: State, time: number): void {
  drawFelt(ctx, W, H, time);
  drawTitle(ctx, "Craps", "Pass Line, Don't Pass, Come, odds, Field and Place bets", 760);

  // table rail outline
  ctx.strokeStyle = "rgba(232,197,106,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(176, 100, 716, 470, [18, 18, 120, 120]);
  ctx.stroke();

  drawDiceArea(ctx, s, time);
  for (const spot of SPOTS) {
    if (spot.key === "passodds" || spot.key === "dontodds") continue;
    drawSpot(ctx, s, spot);
  }
  drawOdds(ctx, s, PASS_ODDS, "passodds", "PASS ODDS", s.point ? `true odds on ${s.point}` : "after point");
  drawOdds(ctx, s, DONT_ODDS, "dontodds", "LAY ODDS", "behind Don't Pass");
  drawPuck(ctx, s);
  drawHistory(ctx, s);
  drawPaytable(ctx);

  drawBanner(ctx, s.message, 214, 566, 824, s.tone, 32);

  // The title occupies the top center, so place bankroll information on the upper right beside cash out.
  drawPanel(ctx, { x: 690, y: 24, w: 250, h: 48 }, "rgba(8, 20, 12, 0.78)", "rgba(232,197,106,0.7)", 10);
  text(ctx, `Bankroll ${formatChips(s.bankroll)}`, 704, 40, 15, "#ffe7a0", "left", 800);
  text(ctx, `On table ${formatChips(totalOnTable(s))}  •  ${s.rolls}/${MAX_ROLLS} rolls`, 704, 59, 12, CREAM, "left", 600);

  const cash = BUTTONS.find((b) => b.id === "cash")!;
  drawButton(ctx, { ...cash, enabled: s.status === "playing" && s.phase !== "rolling" }, inside(cash, s.pointerX, s.pointerY));

  text(ctx, "CHIP", 30, 604, 10, GOLD, "left", 800);
  drawChipSelector(ctx, CHIPS, s.chip, s.pointerX, s.pointerY, s.bankroll);
  for (const b of BUTTONS) {
    if (b.id === "cash") continue;
    let enabled = s.status === "playing" && s.phase !== "rolling";
    if (b.id === "roll") enabled = enabled && totalOnTable(s) > 0;
    drawButton(ctx, { ...b, enabled }, inside(b, s.pointerX, s.pointerY));
  }

  drawSparkles(ctx, s.particles);
  drawEndCard(ctx, W, H, s.status, wealth(s), `${s.endDetail} Win the session by finishing with more than 1,000 chips.`);
}

export const craps: VideoDefinition<State> = {
  slug: "craps",
  width: W,
  height: H,
  hint: "Choose a chip and click betting areas, then roll. Play up to 30 rolls or cash out. Finish with more than 1,000 chips to win.",
  startLabel: "Click to join the craps table",
  touchButtons: [
    { label: "Roll", key: "space" },
    { label: "Undo", key: "u" },
    { label: "Take down", key: "c" },
    { label: "Cash out", key: "x" },
  ],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    const chips = Math.round(wealth(s));
    return {
      score: chips,
      status: s.status,
      title: s.status === "won" ? "Craps session won" : s.status === "over" ? "Craps session over" : "Craps",
      stats: [
        { label: "Bankroll", value: formatChips(s.bankroll) },
        { label: "On table", value: formatChips(totalOnTable(s)) },
        { label: "Point", value: s.point === null ? "Off" : String(s.point) },
        { label: "Rolls", value: `${s.rolls}/${MAX_ROLLS}` },
      ],
      message: s.message,
      summary: `Craps • ${s.status === "won" ? "finished ahead" : "session ended"} • ${chips.toLocaleString()} chips • ${s.rolls} rolls`,
    };
  },
};