import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";
import { getGameMeta } from "@/games/metadata";
import { AVATAR_COLORS } from "@/lib/utils";

const BOT_NAMES = ["Arthur", "Clara", "Julian", "Margot", "Victor", "Nora"];

const SettingsSchema = z.object({
  visibility: z.enum(["private", "public"]).optional(),
  maxPlayers: z.number().int().min(1).max(8).optional(),
  config: z.record(z.unknown()).optional(),
  addBot: z.enum(["easy", "medium", "hard"]).optional(),
  removeBotId: z.string().uuid().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const { roomId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = SettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings payload." }, { status: 400 });
  }

  const { data: roomData } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room) return NextResponse.json({ error: "Room not found." }, { status: 404 });
  if (room.host_id !== ctx.userId) {
    return NextResponse.json({ error: "Only the host can edit room settings." }, { status: 403 });
  }
  if (room.status !== "waiting") {
    return NextResponse.json({ error: "Cannot change settings after game starts." }, { status: 409 });
  }

  const meta = getGameMeta(room.game_slug);
  if (!meta) return NextResponse.json({ error: "Invalid game." }, { status: 400 });

  if (parsed.data.removeBotId) {
    await ctx.admin
      .from("room_players")
      .delete()
      .eq("id", parsed.data.removeBotId)
      .eq("room_id", roomId)
      .eq("is_ai", true);
  }

  if (parsed.data.addBot) {
    const { data: pRows } = await ctx.admin
      .from("room_players")
      .select("*")
      .eq("room_id", roomId)
      .neq("status", "left");
    const active = (pRows ?? []) as RoomPlayerRow[];
    if (active.length < room.max_players) {
      const taken = new Set(active.map((p) => p.seat_index));
      let seat = 0;
      while (taken.has(seat)) seat++;
      const existingBots = active.filter((p) => p.is_ai).length;
      await ctx.admin.from("room_players").insert({
        room_id: roomId,
        seat_index: seat,
        user_id: null,
        is_ai: true,
        ai_difficulty: parsed.data.addBot,
        display_name: `${BOT_NAMES[existingBots % BOT_NAMES.length]} (AI)`,
        avatar_color: AVATAR_COLORS[(seat + 2) % AVATAR_COLORS.length],
        status: "connected",
      });
    }
  }

  const nextVisibility = parsed.data.visibility ?? room.visibility;
  const nextMax = parsed.data.maxPlayers
    ? Math.max(meta.minPlayers, Math.min(meta.maxPlayers, parsed.data.maxPlayers))
    : room.max_players;
  const nextConfig = parsed.data.config
    ? { ...room.config, ...parsed.data.config }
    : room.config;

  await ctx.admin
    .from("rooms")
    .update({
      visibility: nextVisibility,
      max_players: nextMax,
      config: nextConfig,
      version: room.version + 1,
      last_activity_at: new Date().toISOString(),
    })
    .eq("id", roomId);

  return NextResponse.json({ ok: true });
}
