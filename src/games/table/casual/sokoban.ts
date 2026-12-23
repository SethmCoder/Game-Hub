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

const TILE = 48;
const ROOMS = [
  [
    "########",
    "#      #",
    "# .$$. #",
    "#  @   #",
    "#      #",
    "########",
  ],
  [
    "#######",
    "#.   .#",
    "# $$  #",
    "#  #  #",
    "#  @  #",
    "#######",
  ],
  [
    "########",
    "#  .   #",
    "#  $ # #",
    "# .$ @ #",
    "#  #   #",
    "########",
  ],
  [
    "#########",
    "#   #   #",
    "# $ # $ #",
    "# .   . #",
    "#   @   #",
    "#########",
  ],
];

interface Snapshot {
  walls: boolean[][];
  goals: boolean[][];
  boxes: boolean[][];
  px: number;
  py: number;
  moves: number;
}

interface State {
  status: VideoStatus;
  room: number;
  score: number;
  moves: number;
  budget: number;
  walls: boolean[][];
  goals: boolean[][];
  boxes: boolean[][];
  px: number;
  py: number;
  history: Snapshot[];
  message: string;
  pointerX: number;
  pointerY: number;
  originX: number;
  originY: number;
}

function parse(room: number): Pick<State, "walls" | "goals" | "boxes" | "px" | "py"> {
  const rows = ROOMS[room];
  const walls: boolean[][] = [];
  const goals: boolean[][] = [];
  const boxes: boolean[][] = [];
  let px = 1;
  let py = 1;
  rows.forEach((line, y) => {
    walls[y] = [];
    goals[y] = [];
    boxes[y] = [];
    [...line].forEach((ch, x) => {
      walls[y][x] = ch === "#";
      goals[y][x] = ch === "." || ch === "*";
      boxes[y][x] = ch === "$" || ch === "*";
      if (ch === "@" || ch === "+") {
        px = x;
        py = y;
      }
    });
  });
  return { walls, goals, boxes, px, py };
}

function loadRoom(s: State, room: number): void {
  const parsed = parse(room);
  s.room = room;
  s.walls = parsed.walls;
  s.goals = parsed.goals;
  s.boxes = parsed.boxes;
  s.px = parsed.px;
  s.py = parsed.py;
  s.moves = 0;
  s.budget = 80 + room * 20;
  s.history = [];
  s.originX = (W - parsed.walls[0].length * TILE) / 2;
  s.originY = 120;
  s.message = "Push every crate onto a mark.";
}

function create(): State {
  const s: State = {
    status: "ready",
    room: 0,
    score: 0,
    moves: 0,
    budget: 80,
    walls: [],
    goals: [],
    boxes: [],
    px: 1,
    py: 1,
    history: [],
    message: "",
    pointerX: -1,
    pointerY: -1,
    originX: 0,
    originY: 0,
  };
  loadRoom(s, 0);
  return s;
}

function snapshot(s: State): Snapshot {
  return {
    walls: s.walls,
    goals: s.goals,
    boxes: s.boxes.map((row) => row.slice()),
    px: s.px,
    py: s.py,
    moves: s.moves,
  };
}

function solved(s: State): boolean {
  for (let y = 0; y < s.boxes.length; y++) {
    for (let x = 0; x < s.boxes[y].length; x++) {
      if (s.boxes[y][x] && !s.goals[y][x]) return false;
    }
  }
  return true;
}

function move(s: State, dx: number, dy: number): void {
  const nx = s.px + dx;
  const ny = s.py + dy;
  if (s.walls[ny]?.[nx]) return;
  if (s.boxes[ny]?.[nx]) {
    const bx = nx + dx;
    const by = ny + dy;
    if (s.walls[by]?.[bx] || s.boxes[by]?.[bx]) return;
    s.history.push(snapshot(s));
    s.boxes[ny][nx] = false;
    s.boxes[by][bx] = true;
  } else s.history.push(snapshot(s));
  s.px = nx;
  s.py = ny;
  s.moves += 1;
  if (solved(s)) {
    s.score += Math.max(50, s.budget - s.moves) * 10;
    if (s.room >= ROOMS.length - 1) {
      s.status = "won";
      s.message = "Every room is cleared.";
    } else loadRoom(s, s.room + 1);
    return;
  }
  if (s.moves >= s.budget) {
    s.status = "over";
    s.message = "The move budget ran out.";
  }
}

function undo(s: State): void {
  const prev = s.history.pop();
  if (!prev) return;
  s.boxes = prev.boxes;
  s.px = prev.px;
  s.py = prev.py;
  s.moves = prev.moves;
}

const BUTTONS: Button[] = [
  { id: "undo", label: "Undo", x: 40, y: 560, w: 110, h: 40 },
  { id: "reset", label: "Restart room", x: 164, y: 560, w: 150, h: 40 },
];

function update(s: State, input: FrameInput): void {
  s.pointerX = input.pointer.x;
  s.pointerY = input.pointer.y;
  if (s.status !== "playing") return;
  if (input.pressed("z") || input.pressed("u")) undo(s);
  if (input.pressed("r")) loadRoom(s, s.room);
  if (input.pressed("left") || input.pressed("a")) move(s, -1, 0);
  if (input.pressed("right") || input.pressed("d")) move(s, 1, 0);
  if (input.pressed("up") || input.pressed("w")) move(s, 0, -1);
  if (input.pressed("down") || input.pressed("s")) move(s, 0, 1);
  if (!input.pointer.released) return;
  const hit = hitButton(BUTTONS, s.pointerX, s.pointerY);
  if (hit === "undo") undo(s);
  if (hit === "reset") loadRoom(s, s.room);
  const tx = Math.floor((s.pointerX - s.originX) / TILE);
  const ty = Math.floor((s.pointerY - s.originY) / TILE);
  if (Math.abs(tx - s.px) + Math.abs(ty - s.py) === 1) move(s, tx - s.px, ty - s.py);
}

function draw(ctx: CanvasRenderingContext2D, s: State): void {
  drawBackground(ctx, 0, "#d9ab4e");
  drawTitle(ctx, "Sokoban", `Room ${s.room + 1} of ${ROOMS.length}`);
  for (let y = 0; y < s.walls.length; y++) {
    for (let x = 0; x < s.walls[y].length; x++) {
      const px = s.originX + x * TILE;
      const py = s.originY + y * TILE;
      ctx.fillStyle = s.walls[y][x] ? "#5c4030" : "#e7d3a1";
      ctx.fillRect(px, py, TILE - 2, TILE - 2);
      if (s.goals[y][x]) {
        ctx.strokeStyle = "#b45309";
        ctx.lineWidth = 3;
        ctx.strokeRect(px + 12, py + 12, TILE - 26, TILE - 26);
      }
      if (s.boxes[y][x]) {
        ctx.fillStyle = s.goals[y][x] ? "#15803d" : "#b45309";
        ctx.fillRect(px + 8, py + 8, TILE - 18, TILE - 18);
      }
      if (s.px === x && s.py === y) {
        ctx.fillStyle = "#1e3a5f";
        ctx.beginPath();
        ctx.arc(px + TILE / 2 - 1, py + TILE / 2 - 1, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  drawButtons(ctx, BUTTONS, s.pointerX, s.pointerY);
  text(ctx, `Moves ${s.moves}/${s.budget}`, W - 40, 580, 16, CREAM, "right");
  text(ctx, s.message, W / 2, 620, 15, MUTED);
  if (s.status === "ready") drawBanner(ctx, "Sokoban", "Push every crate onto a mark. You cannot pull crates.", 250);
  else if (s.status === "won") drawBanner(ctx, "Warehouse cleared", s.message, 250, 420, GOLD_LIGHT);
  else if (s.status === "over") drawBanner(ctx, "Out of moves", s.message, 250, 420, "#fca5a5");
  else if (s.status === "paused") drawBanner(ctx, "Paused", "Resume to continue.", 250);
}

export const sokoban: VideoDefinition<State> = {
  slug: "sokoban",
  width: W,
  height: H,
  hint: "Move with the arrow keys, WASD, or by clicking a neighboring tile. Push crates onto the marks. Undo with Z, and restart the room with R. Clear every room before the move budget runs out.",
  startLabel: "Click to start Sokoban",
  touchButtons: [
    { label: "←", key: "left" },
    { label: "↑", key: "up" },
    { label: "↓", key: "down" },
    { label: "→", key: "right" },
    { label: "Undo", key: "z" },
  ],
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
      title: s.status === "won" ? "Warehouse cleared" : s.status === "over" ? "Out of moves" : "Sokoban",
      message: s.message,
      stats: [
        { label: "Room", value: `${s.room + 1}/${ROOMS.length}` },
        { label: "Moves", value: `${s.moves}/${s.budget}` },
      ],
    };
  },
};
