import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedContext } from "@/lib/multiplayer/server";
import { isValidGameSlug } from "@/games/metadata";

const RecordSchema = z.object({
  gameSlug: z.string(),
  mode: z.enum(["single", "local"]).default("single"),
  outcome: z.enum(["win", "loss", "draw"]),
  summary: z.string().max(300),
  scores: z.record(z.number()).optional(),
  participants: z
    .array(z.object({ id: z.string(), name: z.string(), isAI: z.boolean() }))
    .optional(),
  durationSeconds: z.number().int().min(0).max(86400).default(0),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const body = await request.json().catch(() => null);
  const parsed = RecordSchema.safeParse(body);
  if (!parsed.success || !isValidGameSlug(parsed.data.gameSlug)) {
    return NextResponse.json({ error: "Invalid stats payload." }, { status: 400 });
  }

  const { gameSlug, mode, outcome, summary, scores, participants, durationSeconds } =
    parsed.data;

  await ctx.admin.from("game_history").insert({
    game_slug: gameSlug,
    mode,
    winner_ids: outcome === "win" ? [ctx.userId] : [],
    participant_ids: [ctx.userId],
    participants: participants ?? [],
    scores: scores ?? {},
    is_draw: outcome === "draw",
    summary,
    duration_seconds: durationSeconds,
  });

  await ctx.admin.rpc("increment_player_stat", {
    p_user_id: ctx.userId,
    p_game_slug: gameSlug,
    p_win: outcome === "win" ? 1 : 0,
    p_loss: outcome === "loss" ? 1 : 0,
    p_draw: outcome === "draw" ? 1 : 0,
  });

  return NextResponse.json({ ok: true });
}
