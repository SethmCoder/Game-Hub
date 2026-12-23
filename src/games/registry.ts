import type {
  BaseGameView,
  GameAI,
  GameAction,
  GameEngine,
  GameSlug,
} from "@/lib/game-engine/types";

import { engine as pokerEngine } from "./poker/engine";
import { ai as pokerAI } from "./poker/ai";
import { engine as goFishEngine } from "./go-fish/engine";
import { ai as goFishAI } from "./go-fish/ai";
import { engine as blackjackEngine } from "./blackjack/engine";
import { ai as blackjackAI } from "./blackjack/ai";
import { engine as crazyEightsEngine } from "./crazy-eights/engine";
import { ai as crazyEightsAI } from "./crazy-eights/ai";
import { engine as warEngine } from "./war/engine";
import { ai as warAI } from "./war/ai";
import { engine as rummyEngine } from "./rummy/engine";
import { ai as rummyAI } from "./rummy/ai";
import { engine as solitaireEngine } from "./solitaire/engine";
import { ai as solitaireAI } from "./solitaire/ai";
import { engine as heartsEngine } from "./hearts/engine";
import { ai as heartsAI } from "./hearts/ai";
import { engine as spadesEngine } from "./spades/engine";
import { ai as spadesAI } from "./spades/ai";
import { engine as baccaratEngine } from "./baccarat/engine";
import { ai as baccaratAI } from "./baccarat/ai";
import { engine as videoPokerEngine } from "./video-poker/engine";
import { ai as videoPokerAI } from "./video-poker/ai";
import { engine as mahjongEngine } from "./mahjong/engine";
import { ai as mahjongAI } from "./mahjong/ai";
import { engine as chessEngine } from "./chess/engine";
import { ai as chessAI } from "./chess/ai";
import { engine as checkersEngine } from "./checkers/engine";
import { ai as checkersAI } from "./checkers/ai";
import { engine as backgammonEngine } from "./backgammon/engine";
import { ai as backgammonAI } from "./backgammon/ai";
import { engine as connectFourEngine } from "./connect-four/engine";
import { ai as connectFourAI } from "./connect-four/ai";
import { engine as pinballEngine } from "./pinball/engine";
import { ai as pinballAI } from "./pinball/ai";
import { engine as breakoutEngine } from "./breakout/engine";
import { ai as breakoutAI } from "./breakout/ai";
import { engine as snakeEngine } from "./snake/engine";
import { ai as snakeAI } from "./snake/ai";
import { engine as pongEngine } from "./pong/engine";
import { ai as pongAI } from "./pong/ai";
import { engine as tetrisEngine } from "./tetris/engine";
import { ai as tetrisAI } from "./tetris/ai";
import { engine as asteroidsEngine } from "./asteroids/engine";
import { ai as asteroidsAI } from "./asteroids/ai";
import { engine as spaceInvadersEngine } from "./space-invaders/engine";
import { ai as spaceInvadersAI } from "./space-invaders/ai";
import { engine as pacMazeEngine } from "./pac-maze/engine";
import { ai as pacMazeAI } from "./pac-maze/ai";
import { engine as airHockeyEngine } from "./air-hockey/engine";
import { ai as airHockeyAI } from "./air-hockey/ai";
import { engine as skeeBallEngine } from "./skee-ball/engine";
import { ai as skeeBallAI } from "./skee-ball/ai";
import { engine as minesweeperEngine } from "./minesweeper/engine";
import { ai as minesweeperAI } from "./minesweeper/ai";
import { engine as othelloEngine } from "./othello/engine";
import { ai as othelloAI } from "./othello/ai";
import { engine as battleshipEngine } from "./battleship/engine";
import { ai as battleshipAI } from "./battleship/ai";
import { engine as mancalaEngine } from "./mancala/engine";
import { ai as mancalaAI } from "./mancala/ai";
import { engine as dominoesEngine } from "./dominoes/engine";
import { ai as dominoesAI } from "./dominoes/ai";
import { engine as gomokuEngine } from "./gomoku/engine";
import { ai as gomokuAI } from "./gomoku/ai";
import { engine as chineseCheckersEngine } from "./chinese-checkers/engine";
import { ai as chineseCheckersAI } from "./chinese-checkers/ai";
import { engine as yahtzeeEngine } from "./yahtzee/engine";
import { ai as yahtzeeAI } from "./yahtzee/ai";
import { engine as game2048Engine } from "./2048/engine";
import { ai as game2048AI } from "./2048/ai";
import { engine as wordGuessEngine } from "./word-guess/engine";
import { ai as wordGuessAI } from "./word-guess/ai";
import { engine as liarsDiceEngine } from "./liars-dice/engine";
import { ai as liarsDiceAI } from "./liars-dice/ai";
import { engine as billiardsEngine } from "./billiards/engine";
import { ai as billiardsAI } from "./billiards/ai";
import { engine as sudokuEngine } from "./sudoku/engine";
import { ai as sudokuAI } from "./sudoku/ai";
import { createArcadeEngine, arcadeStubAI } from "@/lib/game-engine/arcade";

const VIDEO_GAMES: [GameSlug, string][] = [
  ["mesa-runner", "Jump and duck through the desert"],
  ["cloud-hopper", "Flap through the gaps"],
  ["jetstream", "Hold to thrust through the skyline"],
  ["river-crossing", "Hop across traffic and the river"],
  ["tower-stack", "Stack the moving blocks"],
  ["bubble-pop", "Match three or more bubbles"],
  ["ridge-glider", "Glide through the mountain rings"],
  ["moonfall", "Land gently on the pads"],
  ["neon-circuit", "Race three laps"],
  ["star-tunnel", "Fly through the tunnel gaps"],
  ["slice-frenzy", "Swipe to slice fruit"],
  ["spiral-drop", "Rotate the tower and drop"],
  ["platform-quest", "Jump to the flag"],
  ["cave-climber", "Bounce up the cave"],
  ["frost-run", "Ski downhill and dodge obstacles"],
  ["garden-defense", "Build towers and defend the garden"],
  ["skyline-defense", "Defend the skyline from missiles"],
  ["artillery-duel", "Aim across the hills"],
  ["relic-depths", "Explore the dungeon and recover the relic"],
  ["beat-pulse", "Hit the notes on the beat"],
  ["echo-keys", "Match the arrow patterns"],
  ["deep-current", "Pilot the submarine through the caves"],
  ["meteor-storm", "Survive the meteor waves"],
  ["target-gallery", "Shoot the moving targets"],
  ["cribbage", "Peg your way to 121"],
  ["euchre", "Win tricks with your partner"],
  ["gin-rummy", "Build melds and knock"],
  ["spider-solitaire", "Complete suited sequences"],
  ["freecell", "Move every card to the foundations"],
  ["pyramid-solitaire", "Clear pairs that add to 13"],
  ["canasta", "Build melds and canastas"],
  ["old-maid", "Avoid the unpaired queen"],
  ["golf-solitaire", "Clear the columns"],
  ["tripeaks", "Clear the three peaks"],
  ["roulette", "Place your bets and spin"],
  ["craps", "Roll the dice"],
  ["slots", "Spin the reels"],
  ["keno", "Pick your numbers"],
  ["three-card-poker", "Play against the dealer"],
  ["sic-bo", "Bet on three dice"],
  ["ultimate-tic-tac-toe", "Win the big board"],
  ["quoridor", "Race to the other side"],
  ["hex", "Connect your sides"],
  ["nine-mens-morris", "Form mills and capture pieces"],
  ["mastermind", "Crack the hidden code"],
  ["ludo", "Race your tokens home"],
  ["dots-and-boxes", "Claim the most boxes"],
  ["go", "Surround territory"],
  ["pente", "Make five in a row or capture pairs"],
  ["nonogram", "Reveal the hidden picture"],
  ["word-groups", "Find four groups of four"],
  ["mini-crossword", "Solve the 5×5 crossword"],
  ["hangman", "Guess the hidden word"],
  ["memory-match", "Match every pair"],
  ["fifteen-puzzle", "Slide the tiles into order"],
  ["mahjong-solitaire", "Clear matching tiles"],
  ["farkle", "Roll, score, and bank"],
  ["darts-501", "Finish on a double"],
  ["ten-pin-bowling", "Bowl ten frames"],
  ["shuffleboard", "Slide into the scoring zones"],
  ["carrom", "Pocket your coins and the queen"],
  ["gilded-drop", "Drop brass chips through the pegs and clear three tables"],
  ["lantern-vale", "Light the estate lanterns and open the observatory"],
  ["ring-toss", "Toss rings onto the pegs"],
  ["claw-catch", "Grab prizes and drop them in the chute"],
  ["hoop-shot", "Score baskets before time runs out"],
  ["brass-maze", "Tilt the marble through three cabinets"],
  ["harbor-haul", "Cast, hook, and reel the quota"],
  ["gem-burrow", "Dig for gems and avoid burrowers"],
  ["vault-run", "Steal the relic without being seen"],
  ["clockwork-keep", "Wind the gears and open the keep"],
  ["abalone", "Push six marbles off the board"],
  ["royal-game-of-ur", "Race seven pieces home"],
  ["santorini", "Climb to the third level"],
  ["palace", "Clear every card"],
  ["speed", "Empty your cards first"],
  ["scopa", "Capture cards and reach 11"],
  ["pai-gow-poker", "Split seven cards and beat the dealer"],
  ["let-it-ride", "Place three bets and choose what rides"],
  ["sokoban", "Push crates onto the marks"],
  ["lights-out", "Turn every light off"],
  ["word-hunt", "Trace words on the letter grid"],
];

const videoEngines = Object.fromEntries(
  VIDEO_GAMES.map(([slug, text]) => [slug, createArcadeEngine(slug, text)])
) as Record<string, AnyGameEngine>;

const videoAIs = Object.fromEntries(
  VIDEO_GAMES.map(([slug]) => [slug, arcadeStubAI])
) as Record<string, AnyGameAI>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameEngine = GameEngine<any, BaseGameView, GameAction, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameAI = GameAI<any, any>;

export const GAME_ENGINES = {
  poker: pokerEngine as unknown as AnyGameEngine,
  "go-fish": goFishEngine as unknown as AnyGameEngine,
  blackjack: blackjackEngine as unknown as AnyGameEngine,
  "crazy-eights": crazyEightsEngine as unknown as AnyGameEngine,
  war: warEngine as unknown as AnyGameEngine,
  rummy: rummyEngine as unknown as AnyGameEngine,
  solitaire: solitaireEngine as unknown as AnyGameEngine,
  hearts: heartsEngine as unknown as AnyGameEngine,
  spades: spadesEngine as unknown as AnyGameEngine,
  baccarat: baccaratEngine as unknown as AnyGameEngine,
  "video-poker": videoPokerEngine as unknown as AnyGameEngine,
  mahjong: mahjongEngine as unknown as AnyGameEngine,
  chess: chessEngine as unknown as AnyGameEngine,
  checkers: checkersEngine as unknown as AnyGameEngine,
  backgammon: backgammonEngine as unknown as AnyGameEngine,
  "connect-four": connectFourEngine as unknown as AnyGameEngine,
  pinball: pinballEngine as unknown as AnyGameEngine,
  breakout: breakoutEngine as unknown as AnyGameEngine,
  snake: snakeEngine as unknown as AnyGameEngine,
  pong: pongEngine as unknown as AnyGameEngine,
  tetris: tetrisEngine as unknown as AnyGameEngine,
  asteroids: asteroidsEngine as unknown as AnyGameEngine,
  "space-invaders": spaceInvadersEngine as unknown as AnyGameEngine,
  "pac-maze": pacMazeEngine as unknown as AnyGameEngine,
  "air-hockey": airHockeyEngine as unknown as AnyGameEngine,
  "skee-ball": skeeBallEngine as unknown as AnyGameEngine,
  minesweeper: minesweeperEngine as unknown as AnyGameEngine,
  othello: othelloEngine as unknown as AnyGameEngine,
  battleship: battleshipEngine as unknown as AnyGameEngine,
  mancala: mancalaEngine as unknown as AnyGameEngine,
  dominoes: dominoesEngine as unknown as AnyGameEngine,
  gomoku: gomokuEngine as unknown as AnyGameEngine,
  "chinese-checkers": chineseCheckersEngine as unknown as AnyGameEngine,
  yahtzee: yahtzeeEngine as unknown as AnyGameEngine,
  "2048": game2048Engine as unknown as AnyGameEngine,
  "word-guess": wordGuessEngine as unknown as AnyGameEngine,
  "liars-dice": liarsDiceEngine as unknown as AnyGameEngine,
  billiards: billiardsEngine as unknown as AnyGameEngine,
  sudoku: sudokuEngine as unknown as AnyGameEngine,
  ...videoEngines,
} as Record<GameSlug, AnyGameEngine>;

export const GAME_AIS = {
  poker: pokerAI as AnyGameAI,
  "go-fish": goFishAI as AnyGameAI,
  blackjack: blackjackAI as AnyGameAI,
  "crazy-eights": crazyEightsAI as AnyGameAI,
  war: warAI as AnyGameAI,
  rummy: rummyAI as AnyGameAI,
  solitaire: solitaireAI as AnyGameAI,
  hearts: heartsAI as AnyGameAI,
  spades: spadesAI as AnyGameAI,
  baccarat: baccaratAI as AnyGameAI,
  "video-poker": videoPokerAI as AnyGameAI,
  mahjong: mahjongAI as AnyGameAI,
  chess: chessAI as AnyGameAI,
  checkers: checkersAI as AnyGameAI,
  backgammon: backgammonAI as AnyGameAI,
  "connect-four": connectFourAI as AnyGameAI,
  pinball: pinballAI as AnyGameAI,
  breakout: breakoutAI as AnyGameAI,
  snake: snakeAI as AnyGameAI,
  pong: pongAI as AnyGameAI,
  tetris: tetrisAI as AnyGameAI,
  asteroids: asteroidsAI as AnyGameAI,
  "space-invaders": spaceInvadersAI as AnyGameAI,
  "pac-maze": pacMazeAI as AnyGameAI,
  "air-hockey": airHockeyAI as AnyGameAI,
  "skee-ball": skeeBallAI as AnyGameAI,
  minesweeper: minesweeperAI as AnyGameAI,
  othello: othelloAI as AnyGameAI,
  battleship: battleshipAI as AnyGameAI,
  mancala: mancalaAI as AnyGameAI,
  dominoes: dominoesAI as AnyGameAI,
  gomoku: gomokuAI as AnyGameAI,
  "chinese-checkers": chineseCheckersAI as AnyGameAI,
  yahtzee: yahtzeeAI as AnyGameAI,
  "2048": game2048AI as AnyGameAI,
  "word-guess": wordGuessAI as AnyGameAI,
  "liars-dice": liarsDiceAI as AnyGameAI,
  billiards: billiardsAI as AnyGameAI,
  sudoku: sudokuAI as AnyGameAI,
  ...videoAIs,
} as Record<GameSlug, AnyGameAI>;

export function getGameEngine(slug: GameSlug): AnyGameEngine {
  return GAME_ENGINES[slug];
}

export function getGameAI(slug: GameSlug): AnyGameAI {
  return GAME_AIS[slug];
}
