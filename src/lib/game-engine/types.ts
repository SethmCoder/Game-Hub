export type GameSlug =
  | "poker"
  | "go-fish"
  | "blackjack"
  | "crazy-eights"
  | "war"
  | "rummy"
  | "solitaire"
  | "hearts"
  | "spades"
  | "baccarat"
  | "video-poker"
  | "mahjong"
  | "chess"
  | "checkers"
  | "backgammon"
  | "connect-four"
  | "pinball"
  | "breakout"
  | "snake"
  | "pong"
  | "tetris"
  | "asteroids"
  | "space-invaders"
  | "pac-maze"
  | "air-hockey"
  | "skee-ball"
  | "minesweeper"
  | "othello"
  | "battleship"
  | "mancala"
  | "dominoes"
  | "gomoku"
  | "chinese-checkers"
  | "yahtzee"
  | "2048"
  | "word-guess"
  | "liars-dice"
  | "billiards"
  | "sudoku"
  | "mesa-runner"
  | "cloud-hopper"
  | "jetstream"
  | "river-crossing"
  | "tower-stack"
  | "bubble-pop"
  | "ridge-glider"
  | "moonfall"
  | "neon-circuit"
  | "star-tunnel"
  | "slice-frenzy"
  | "spiral-drop"
  | "platform-quest"
  | "cave-climber"
  | "frost-run"
  | "garden-defense"
  | "skyline-defense"
  | "artillery-duel"
  | "relic-depths"
  | "beat-pulse"
  | "echo-keys"
  | "deep-current"
  | "meteor-storm"
  | "target-gallery"
  | "cribbage"
  | "euchre"
  | "gin-rummy"
  | "spider-solitaire"
  | "freecell"
  | "pyramid-solitaire"
  | "canasta"
  | "old-maid"
  | "golf-solitaire"
  | "tripeaks"
  | "roulette"
  | "craps"
  | "slots"
  | "keno"
  | "three-card-poker"
  | "sic-bo"
  | "ultimate-tic-tac-toe"
  | "quoridor"
  | "hex"
  | "nine-mens-morris"
  | "mastermind"
  | "ludo"
  | "dots-and-boxes"
  | "go"
  | "pente"
  | "nonogram"
  | "word-groups"
  | "mini-crossword"
  | "hangman"
  | "memory-match"
  | "fifteen-puzzle"
  | "mahjong-solitaire"
  | "farkle"
  | "darts-501"
  | "ten-pin-bowling"
  | "shuffleboard"
  | "carrom"
  | "gilded-drop"
  | "lantern-vale"
  | "ring-toss"
  | "claw-catch"
  | "hoop-shot"
  | "brass-maze"
  | "harbor-haul"
  | "gem-burrow"
  | "vault-run"
  | "clockwork-keep"
  | "abalone"
  | "royal-game-of-ur"
  | "santorini"
  | "palace"
  | "speed"
  | "scopa"
  | "pai-gow-poker"
  | "let-it-ride"
  | "sokoban"
  | "lights-out"
  | "word-hunt";

export type GameCategory = "gambling" | "card" | "arcade" | "board" | "casual" | "video";
export type GameMode = "single" | "local" | "private" | "public";
export type AIDifficulty = "easy" | "medium" | "hard";

export interface SeatConfig {
  id: string;
  name: string;
  seatIndex: number;
  avatarUrl?: string | null;
  avatarColor: string;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
}

export type GameEventType =
  | "game_start"
  | "shuffle"
  | "card_deal"
  | "card_flip"
  | "card_draw"
  | "card_play"
  | "card_move"
  | "book_made"
  | "chip_bet"
  | "pot_award"
  | "tile_draw"
  | "tile_discard"
  | "tile_claim"
  | "tile_meld"
  | "piece_move"
  | "piece_capture"
  | "piece_drop"
  | "piece_promote"
  | "dice_roll"
  | "turn_change"
  | "round_end"
  | "check"
  | "game_over"
  | "info";

export interface GameEvent {
  id: string;
  type: GameEventType;
  actorId?: string | null;
  targetId?: string | null;
  message?: string;
  payload?: Record<string, unknown>;
  timestamp: number;
}

export interface GameResult {
  winners: string[];
  isDraw: boolean;
  scores: Record<string, number>;
  summary: string;
  details?: Record<string, unknown>;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export interface BaseGameView {
  slug: GameSlug;
  players: SeatConfig[];
  currentPlayerIds: string[];
  statusText: string;
  phase: string;
  turnNumber: number;
  result: GameResult | null;
  scores?: Record<string, number>;
}

export interface RoomSettings {
  animationSpeed: "fast" | "normal" | "relaxed";
  soundEnabled: boolean;
  showHints: boolean;
  autoSortHand: boolean;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  animationSpeed: "normal",
  soundEnabled: true,
  showHints: true,
  autoSortHand: true,
};

export interface GameAction {
  type: string;
  [key: string]: unknown;
}

export interface GameEngine<
  TState = unknown,
  TView extends BaseGameView = BaseGameView,
  TAction extends GameAction = GameAction,
  TConfig extends Record<string, unknown> = Record<string, unknown>,
> {
  slug: GameSlug;
  createInitialState(
    players: SeatConfig[],
    config?: Partial<TConfig>,
    seed?: string
  ): {
    state: TState;
    events: GameEvent[];
  };
  getActivePlayerIds(state: TState): string[];
  getLegalActions(state: TState, playerId: string): TAction[];
  validateAction(
    state: TState,
    playerId: string,
    action: TAction
  ): ValidationResult;
  applyAction(
    state: TState,
    playerId: string,
    action: TAction
  ): {
    state: TState;
    events: GameEvent[];
  };
  sanitizeState(state: TState, viewerId: string | null): TView;
  sanitizeEvent?(event: GameEvent, viewerId: string | null): GameEvent;
  getResult(state: TState): GameResult | null;
}

export interface GameAI<
  TView extends BaseGameView = BaseGameView,
  TAction extends GameAction = GameAction,
> {
  chooseAction(
    view: TView,
    playerId: string,
    difficulty: AIDifficulty,
    legalActions: TAction[]
  ): TAction | Promise<TAction>;
}

export interface GameBoardProps<
  TView extends BaseGameView = BaseGameView,
  TAction extends GameAction = GameAction,
> {
  view: TView;
  viewerId: string | null;
  isMyTurn: boolean;
  canAct: boolean;
  legalActions: TAction[];
  onAction: (action: TAction) => void;
  events: GameEvent[];
  settings: RoomSettings;
  isSpectator?: boolean;
  isLocalMultiplayer?: boolean;
}

export interface GameConfigOption {
  key: string;
  label: string;
  type: "select" | "toggle";
  defaultValue: string | number | boolean;
  options?: { label: string; value: string | number }[];
}

export interface GameTheme {
  accent: string;
  accentSoft: string;
  surfaceFrom: string;
  surfaceTo: string;
  border: string;
  feltClass: string;
}

export interface GameMeta {
  slug: GameSlug;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  category: GameCategory;
  tags: GameCategory[];
  minPlayers: number;
  maxPlayers: number;
  defaultPlayers: number;
  estimatedMinutes: string;
  complexity: "Casual" | "Moderate" | "Strategic";
  modes: GameMode[];
  hasHiddenInfo: boolean;
  isRealtimeArcade?: boolean;
  featured: boolean;
  theme: GameTheme;
  rules: {
    objective: string;
    setup: string;
    gameplay: string[];
    winning: string;
    aiNote: string;
  };
  configOptions?: GameConfigOption[];
}

export function makeEvent(
  type: GameEventType,
  opts: Partial<Omit<GameEvent, "id" | "type" | "timestamp">> = {}
): GameEvent {
  return {
    id: `ev_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`,
    type,
    timestamp: Date.now(),
    ...opts,
  };
}

export function animDuration(
  speed: RoomSettings["animationSpeed"],
  baseSeconds: number
): number {
  if (speed === "fast") return baseSeconds * 0.55;
  if (speed === "relaxed") return baseSeconds * 1.45;
  return baseSeconds;
}
