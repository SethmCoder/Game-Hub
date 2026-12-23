import {
  type FrameInput,
  type VideoDefinition,
  type VideoStatus,
} from "../../video/runtime";
import {
  CREAM,
  GOLD_LIGHT,
  H,
  MUTED,
  W,
  drawBackground,
  drawBanner,
  drawButtons,
  drawTitle,
  hitButton,
  text,
  type Button,
} from "./shared";

const N = 5;
const CELL = 72;
const OX = (W - N * CELL) / 2;
const OY = 130;
const BOARDS = 3;

interface State {
  status: VideoStatus;
  board: number;
  score: number;
  lights: boolean[][];
  moves: number;
  limit: number;
  message: string;
  pointerX: number;
  pointerY: number;
}

function empty(): boolean[][] {
  return Array.from({ length: N }, () => Array(N).fill(false));
}

function toggle(lights: boolean[][], x: number, y: number): void {
  const flip = (cx: number, cy: number) => {
    if (cx < 0 || cy < 0 || cx >= N || cy >= N) return;
    lights[cy][cx] = !lights[cy][cx];
  };
  flip(x, y);
  flip(x + 1, y);
  flip(x - 1, y);
  flip(x, y + 1);
  flip(x, y - 1);
}

function generate(board: number): { lights: boolean[][]; limit: number } {
  const lights = empty();
  let presses = 0;
  const count = 6 + board * 2;
  for (let i = 0; i < count; i++) {
    toggle(lights, Math.floor(Math.random() * N), Math.floor(Math.random() * N));
    presses += 1;
  }
  if (lights.every((row) => row.every((cell) => !cell))) {
    toggle(lights, 2, 2);
    presses += 1;
  }
  return { lights, limit: presses + 8 };
}

function loadBoard(s: State, board: number): void {
  const generated = generate(board);
  s.board = board;
  s.lights = generated.lights;
  s.limit = generated.limit;
  s.moves = 0;
  s.message = "Turn every light off.";
}

function create(): State {
  const s: State = {
    status: "ready",
    board: 1,
    score: 0,
    lights: empty(),
    moves: 0,
    limit: 16,
    message: "",
    pointerX: -1,
    pointerY: -1,
  };
  loadBoard(s, 1);
  return s;
}

function allOff(lights: boolean[][]): boolean {
  return lights.every((row) => row.every((cell) => !cell));
}

function press(s: State, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  toggle(s.lights, x, y);
  s.moves += 1;
  if (allOff(s.lights)) {
    s.score += Math.max(20, s.limit - s.moves) * 15;
    if (s.board >= BOARDS) {
      s.status = "won";
      s.message = "All three boards are dark.";
    } else loadBoard(s, s.board + 1);
    return;
  }
  if (s.moves >= s.limit) {
    s.status = "over";
    s.message = "The move limit ran out.";
  }
}

const BUTTONS: Button[] = [{ id: "reset", label: "Restart board", x: 40, y: 560, w: 160, h: 40 }];

function update(s: State, input: FrameInput): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  if (input.pressed("r")) loadBoard(s, s.board);
  if (input.pointer.released) {
    if (hitButton(BUTTONS, s.pointerX, s.pointerY) === "reset") loadBoard(s, s.board);
    const x = Math.floor((s.pointerX - OX) / CELL);
    const y = Math.floor((s.pointerY - OY) / CELL);
    if (x >= 0 && y >= 0 && x < N && y < N) press(s, x, y);
  }
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, 0, "#7dd3fc");
  drawTitle(ctx, "Lights Out", `Board ${s.board} of ${BOARDS}`);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const px = OX + x * CELL;
      const py = OY + y * CELL;
      ctx.fillStyle = s.lights[y][x] ? "#fde68a" : "#1e293b";
      ctx.beginPath();
      ctx.roundRect(px + 6, py + 6, CELL - 12, CELL - 12, 12);
      ctx.fill();
      if (s.lights[y][x]) {
        ctx.shadowColor = "#fde68a";
        ctx.shadowBlur = 16;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
  }
  drawButtons(ctx, BUTTONS, s.pointerX, s.pointerY);
  text(ctx, `Moves ${s.moves}/${s.limit}`, W - 48, 580, 16, CREAM, "right");
  text(ctx, s.message, W / 2, 620, 15, MUTED);
  if (s.status === "ready") drawBanner(ctx, "Lights Out", "Click a light to flip it and its neighbors. Clear three boards.", 250);
  else if (s.status === "won") drawBanner(ctx, "All dark", s.message, 250, 420, GOLD_LIGHT);
  else if (s.status === "over") drawBanner(ctx, "Too many moves", s.message, 250, 420, "#fca5a5");
  else if (s.status === "paused") drawBanner(ctx, "Paused", "Resume to continue.", 250);
}

export const lightsOut: VideoDefinition<State> = {
  slug: "lights-out",
  width: W,
  height: H,
  hint: "Click a light to toggle it and the lights beside it. Turn every light off on three boards before the move limit runs out. Press R to restart the board.",
  startLabel: "Click to start Lights Out",
  touchButtons: [{ label: "Restart", key: "r" }],
  create,
  begin(s) {
    if (s.status === "ready") s.status = "playing";
  },
  update,
  draw,
  hud(s) {
    return {
      score: s.score,
      status: s.status,
      title: s.status === "won" ? "All dark" : s.status === "over" ? "Too many moves" : "Lights Out",
      message: s.message,
      stats: [
        { label: "Board", value: `${s.board}/${BOARDS}` },
        { label: "Moves", value: `${s.moves}/${s.limit}` },
      ],
    };
  },
};
