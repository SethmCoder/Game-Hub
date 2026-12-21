import { describe, expect, it } from "vitest";
import { GAMES_META, getDefaultConfig } from "@/games/metadata";
import { GAME_AIS, GAME_ENGINES, getGameAI, getGameEngine } from "@/games/registry";
import { getGameTutorial } from "@/games/tutorials";
import type { SeatConfig } from "@/lib/game-engine/types";
import { AVATAR_COLORS } from "@/lib/utils";

function makeSeats(count: number, difficulty: "easy" | "medium" | "hard" = "medium"): SeatConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p_${i}`,
    name: `Player ${i + 1}`,
    seatIndex: i,
    avatarColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
    isAI: true,
    aiDifficulty: difficulty,
  }));
}

describe("Game Registry & All 100 Engines", () => {
  it("registers all 100 games in metadata, engines, AIs, and tutorials", () => {
    expect(GAMES_META).toHaveLength(100);
    for (const meta of GAMES_META) {
      expect(GAME_ENGINES[meta.slug]).toBeDefined();
      expect(GAME_ENGINES[meta.slug].slug).toBe(meta.slug);
      expect(GAME_AIS[meta.slug]).toBeDefined();
      expect(meta.tags.length).toBeGreaterThan(0);
      expect(getGameTutorial(meta.slug).length).toBeGreaterThanOrEqual(2);
    }
  });

  for (const meta of GAMES_META) {
    describe(`${meta.name} (${meta.slug})`, () => {
      it("initializes deterministically and produces JSON-serializable state", () => {
        const engine = getGameEngine(meta.slug);
        const seats = makeSeats(meta.defaultPlayers);
        const config = getDefaultConfig(meta);

        const a = engine.createInitialState(seats, config, "seed-alpha-123");
        const b = engine.createInitialState(seats, config, "seed-alpha-123");

        expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
        const roundTrip = JSON.parse(JSON.stringify(a.state));
        const view = engine.sanitizeState(roundTrip, seats[0].id);
        expect(view.slug).toBe(meta.slug);
        expect(view.players.length).toBe(seats.length);
      });

      it("rejects bogus actions and out-of-turn players", () => {
        const engine = getGameEngine(meta.slug);
        const seats = makeSeats(meta.defaultPlayers);
        const { state } = engine.createInitialState(seats, getDefaultConfig(meta), "seed-val");

        const active = engine.getActivePlayerIds(state);
        expect(active.length).toBeGreaterThan(0);

        const bogus = engine.validateAction(state, active[0], { type: "__not_a_real_action__" });
        expect(bogus.valid).toBe(false);

        const inactive = seats.find((s) => !active.includes(s.id));
        if (inactive) {
          const legalForActive = engine.getLegalActions(state, active[0]);
          if (legalForActive.length > 0) {
            const outOfTurn = engine.validateAction(state, inactive.id, legalForActive[0]);
            expect(outOfTurn.valid).toBe(false);
          }
        }
      });

      it("does not leak hidden opponent cards or secret seeds in sanitized views", () => {
        const engine = getGameEngine(meta.slug);
        const seats = makeSeats(Math.max(meta.minPlayers, meta.defaultPlayers));
        const { state } = engine.createInitialState(seats, getDefaultConfig(meta), "secret-seed-xyz");

        const view0 = engine.sanitizeState(state, seats[0].id);
        const view0Json = JSON.stringify(view0);
        expect(view0Json).not.toContain("secret-seed-xyz");

        if (
          meta.slug === "poker" ||
          meta.slug === "go-fish" ||
          meta.slug === "crazy-eights" ||
          meta.slug === "rummy" ||
          meta.slug === "hearts" ||
          meta.slug === "spades" ||
          meta.slug === "dominoes"
        ) {
          const raw = state as Record<string, unknown>;
          const hands = raw.hands as Record<string, { id: string }[]> | undefined;
          const oppHand = hands?.[seats[1].id];
          if (oppHand && oppHand.length > 0) {
            for (const c of oppHand) {
              expect(view0Json).not.toContain(c.id);
            }
          }
          const rawPlayers = raw.players as
            | Record<string, { holeCards?: { id: string }[] }>
            | undefined;
          const oppPoker =
            rawPlayers && !Array.isArray(rawPlayers)
              ? rawPlayers[seats[1].id]
              : undefined;
          if (oppPoker?.holeCards) {
            expect(oppPoker.holeCards.length).toBe(2);
            for (const c of oppPoker.holeCards) {
              expect(view0Json).not.toContain(c.id);
            }
          }
        }

        if (meta.slug === "mahjong") {
          const raw = state as { hands?: Record<string, { id: string }[]> };
          const oppTiles = raw.hands?.[seats[1].id] ?? [];
          for (const t of oppTiles) {
            expect(view0Json).not.toContain(t.id);
          }
        }
      });

      it("runs AI-vs-AI self-play cleanly with only legal actions", async () => {
        const engine = getGameEngine(meta.slug);
        if (meta.isRealtimeArcade) {
          const seats = makeSeats(meta.defaultPlayers);
          const { state } = engine.createInitialState(seats, getDefaultConfig(meta), `arcade-${meta.slug}`);
          const finish = { type: "finish", score: 1250, summary: "Finished run" };
          expect(engine.validateAction(state, seats[0].id, finish).valid).toBe(true);
          const next = engine.applyAction(state, seats[0].id, finish);
          const res = engine.getResult(next.state);
          expect(res).not.toBeNull();
          expect(res?.scores[seats[0].id]).toBe(1250);
          return;
        }
        const ai = getGameAI(meta.slug);
        const count = meta.slug === "poker" ? 3 : meta.defaultPlayers;
        const seats = makeSeats(count, "medium");
        const config =
          meta.slug === "war"
            ? { maxBattles: 20 }
            : meta.slug === "blackjack"
              ? { rounds: 2, startingChips: 200 }
              : meta.slug === "poker"
                ? { startingChips: 200, bigBlind: 40 }
                : getDefaultConfig(meta);

        let { state } = engine.createInitialState(seats, config, `ai-selfplay-${meta.slug}`);
        const maxSteps = meta.slug === "solitaire" ? 40 : meta.slug === "chess" ? 40 : 120;
        let steps = 0;

        while (steps < maxSteps && !engine.getResult(state)) {
          const active = engine.getActivePlayerIds(state);
          expect(active.length).toBeGreaterThan(0);
          const actorId = active[0];
          const legal = engine.getLegalActions(state, actorId);
          expect(legal.length).toBeGreaterThan(0);

          const sanitized = engine.sanitizeState(state, actorId);
          const chosen = await ai.chooseAction(sanitized, actorId, "medium", legal);
          const check = engine.validateAction(state, actorId, chosen);
          expect(check.valid).toBe(true);

          const next = engine.applyAction(state, actorId, chosen);
          state = next.state;
          steps++;
        }

        expect(steps).toBeGreaterThan(0);
        // Verify final/intermediate state still serializes and sanitizes cleanly
        expect(() => JSON.stringify(state)).not.toThrow();
        const finalView = engine.sanitizeState(state, seats[0].id);
        expect(finalView.slug).toBe(meta.slug);
      });
    });
  }
});
