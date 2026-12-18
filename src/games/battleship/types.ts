import type { BaseGameView, GameResult, SeatConfig } from "@/lib/game-engine/types";

export const BOARD_SIZE = 10;

export const ROW_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] as const;

export interface ShipSpec {
  id: string;
  name: string;
  length: number;
}

export const FLEET_SPECS: readonly ShipSpec[] = [
  { id: "carrier", name: "Carrier", length: 5 },
  { id: "battleship", name: "Battleship", length: 4 },
  { id: "cruiser", name: "Cruiser", length: 3 },
  { id: "submarine", name: "Submarine", length: 3 },
  { id: "destroyer", name: "Destroyer", length: 2 },
] as const;

export const TOTAL_SHIP_CELLS = FLEET_SPECS.reduce((sum, s) => sum + s.length, 0);

export interface ShipPlacement {
  id: string;
  name: string;
  length: number;
  row: number;
  col: number;
  horizontal: boolean;
}

export interface ShipState extends ShipPlacement {
  hits: number;
  sunk: boolean;
}

export type ShotResult = "hit" | "miss";
export type ShotCell = ShotResult | null;
export type ShotGrid = ShotCell[][];

export type BattleshipPhase = "placement" | "playing" | "finished";

export interface LastShot {
  shooterId: string;
  targetId: string;
  row: number;
  col: number;
  result: ShotResult;
  sunkShipName?: string;
  turnNumber: number;
}

export type BattleshipConfig = Record<string, unknown>;

export interface BattleshipState {
  slug: "battleship";
  seed: string;
  players: SeatConfig[];
  phase: BattleshipPhase;
  currentPlayerIndex: number;
  ready: Record<string, boolean>;
  fleets: Record<string, ShipState[]>;
  /** incomingShots[ownerId][row][col] = shot fired onto ownerId's grid */
  incomingShots: Record<string, ShotGrid>;
  autoPlaceCounter: Record<string, number>;
  turnNumber: number;
  lastShot: LastShot | null;
  result: GameResult | null;
}

export type BattleshipAction =
  | { type: "auto_place" }
  | { type: "place_fleet"; placements: ShipPlacement[] }
  | { type: "fire"; row: number; col: number };

export interface BattleshipView extends BaseGameView {
  slug: "battleship";
  phase: BattleshipPhase;
  boardSize: number;
  myPlayerId: string | null;
  opponentPlayerId: string | null;
  ready: Record<string, boolean>;
  /** Viewer's own full fleet (empty for spectators until finished). */
  myFleet: ShipState[];
  /** Shots fired onto the viewer's board (or player 0's board for spectators). */
  myIncomingShots: ShotGrid;
  /** Shots fired onto the opponent's board (or player 1's board for spectators). */
  opponentShots: ShotGrid;
  /** Opponent's sunk ships (never includes unsunk ships before game over). */
  opponentSunkShips: ShipState[];
  /** Sunk ships per player (public info). */
  sunkShipsByPlayer: Record<string, ShipState[]>;
  /** Both full fleets, revealed only when phase === "finished". */
  revealedFleets: Record<string, ShipState[]> | null;
  /** Public shots grids keyed by board owner ID. */
  allIncomingShots: Record<string, ShotGrid>;
  /** Remaining intact ship cells per player. */
  remainingShipCells: Record<string, number>;
  lastShot: LastShot | null;
  scores: Record<string, number>;
}
