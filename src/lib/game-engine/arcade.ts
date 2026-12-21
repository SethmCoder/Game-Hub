import type {
  BaseGameView,
  GameAction,
  GameAI,
  GameEngine,
  GameResult,
  GameSlug,
  SeatConfig,
} from "./types";
import { makeEvent } from "./types";

const HIGH_SCORE_KEY = "parlor_arcade_high_scores_v1";

export function getArcadeHighScore(slug: GameSlug): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, number>;
    return typeof parsed[slug] === "number" ? parsed[slug] : 0;
  } catch {
    return 0;
  }
}

export function saveArcadeHighScore(slug: GameSlug, score: number): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const prev = typeof parsed[slug] === "number" ? parsed[slug] : 0;
    if (score > prev) {
      parsed[slug] = score;
      window.localStorage.setItem(HIGH_SCORE_KEY, JSON.stringify(parsed));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface ArcadeState {
  slug: GameSlug;
  players: SeatConfig[];
  config: Record<string, unknown>;
  phase: "playing" | "finished";
  turnNumber: number;
  score: number;
  opponentScore: number;
  statusText: string;
  result: GameResult | null;
}

export interface ArcadeView extends BaseGameView {
  config: Record<string, unknown>;
  score: number;
  opponentScore: number;
}

export type ArcadeAction =
  | {
      type: "finish";
      score: number;
      opponentScore?: number;
      winnerIndex?: number | null; // null = draw, 0 = seat 0, 1 = seat 1
      summary: string;
    }
  | { type: "noop" };

/**
 * Lightweight engine wrapper for real-time 60fps HTML5 canvas arcade games.
 * Keeps React free of 60Hz state updates while preserving full integration with
 * GameRoomShell, VictoryOverlay, local history, and Supabase stats.
 */
export function createArcadeEngine(
  slug: GameSlug,
  readyText: string
): GameEngine<ArcadeState, ArcadeView, ArcadeAction & GameAction, Record<string, unknown>> {
  return {
    slug,
    createInitialState(players, config = {}) {
      const normalized = players.slice().sort((a, b) => a.seatIndex - b.seatIndex);
      const state: ArcadeState = {
        slug,
        players: normalized,
        config: { ...config },
        phase: "playing",
        turnNumber: 0,
        score: 0,
        opponentScore: 0,
        statusText: readyText,
        result: null,
      };
      return {
        state,
        events: [makeEvent("game_start", { message: readyText })],
      };
    },

    getActivePlayerIds(state) {
      if (state.phase === "finished") return [];
      return state.players.length > 0 ? [state.players[0].id] : [];
    },

    getLegalActions(state, playerId) {
      if (state.phase === "finished") return [];
      if (!state.players[0] || state.players[0].id !== playerId) return [];
      return [{ type: "finish", score: 0, summary: "Finished run." }];
    },

    validateAction(state, playerId, action) {
      if (state.phase === "finished") {
        return { valid: false, reason: "Game has already ended." };
      }
      if (!state.players[0] || state.players[0].id !== playerId) {
        return { valid: false, reason: "Only the primary player controls this cabinet." };
      }
      if (action.type === "finish") {
        if (typeof action.score !== "number" || !Number.isFinite(action.score) || action.score < 0) {
          return { valid: false, reason: "Invalid score." };
        }
        return { valid: true };
      }
      return { valid: false, reason: "Unknown arcade action." };
    },

    applyAction(state, _playerId, action) {
      if (action.type !== "finish") {
        return { state, events: [] };
      }
      const p0 = state.players[0];
      const p1 = state.players[1];
      const oppScore = typeof action.opponentScore === "number" ? action.opponentScore : 0;
      const scores: Record<string, number> = { [p0.id]: Math.round(action.score) };
      if (p1) scores[p1.id] = Math.round(oppScore);

      let winners: string[] = [];
      let isDraw = false;
      if (action.winnerIndex === null) {
        isDraw = true;
      } else if (action.winnerIndex === 1) {
        winners = p1 ? [p1.id] : [];
      } else if (action.winnerIndex === 0 || !p1) {
        winners = action.score > 0 || !p1 ? [p0.id] : [];
      }

      const result: GameResult = {
        winners,
        isDraw,
        scores,
        summary: action.summary || `Final score: ${Math.round(action.score).toLocaleString()}`,
      };

      const next: ArcadeState = {
        ...state,
        phase: "finished",
        turnNumber: state.turnNumber + 1,
        score: Math.round(action.score),
        opponentScore: Math.round(oppScore),
        statusText: result.summary,
        result,
      };
      return {
        state: next,
        events: [makeEvent("game_over", { actorId: winners[0] ?? null, message: result.summary })],
      };
    },

    sanitizeState(state) {
      return {
        slug: state.slug,
        players: state.players,
        currentPlayerIds: state.phase === "playing" && state.players[0] ? [state.players[0].id] : [],
        statusText: state.statusText,
        phase: state.phase,
        turnNumber: state.turnNumber,
        result: state.result,
        config: state.config,
        score: state.score,
        opponentScore: state.opponentScore,
        scores: state.result?.scores,
      };
    },

    getResult(state) {
      return state.result;
    },
  };
}

export const arcadeStubAI: GameAI<ArcadeView, ArcadeAction & GameAction> = {
  chooseAction(_view, _playerId, _difficulty, legalActions) {
    return legalActions[0] ?? { type: "finish", score: 100, summary: "Demo run complete." };
  },
};
