import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cleanupStaleRooms,
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";
import { getDefaultConfig, getGameMeta } from "@/games/metadata";
import { generateRoomCode } from "@/lib/utils";

const MatchmakeSchema = z.object({
  gameSlug: z.string(),
  maxPlayers: z.number().int().min(2).max(8).optional(),
  config: z.record(z.unknown()).optional(),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const body = await request.json().catch(() => null);
  const parsed = MatchmakeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid matchmaking request." }, { status: 400 });
  }

  const meta = getGameMeta(parsed.data.gameSlug);
  if (!meta || !meta.modes.includes("public")) {
    return NextResponse.json({ error: "Public matchmaking unavailable for this game." }, { status: 400 });
  }

  await cleanupStaleRooms(ctx.admin);

  // Look for an open public waiting room for this game
  const { data: candidates } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("game_slug", meta.slug)
    .eq("visibility", "public")
    .eq("status", "waiting")
    .order("created_at", { ascending: true })
    .limit(15);

  for (const room of (candidates ?? []) as RoomRow[]) {
    const { data: pRows } = await ctx.admin
      .from("room_players")
      .select("*")
      .eq("room_id", room.id);
    const players = (pRows ?? []) as RoomPlayerRow[];
    const alreadyIn = players.find((p) => p.user_id === ctx.userId);
    if (alreadyIn) {
      await ctx.admin
        .from("room_players")
        .update({ status: "connected", last_seen_at: new Date().toISOString() })
        .eq("id", alreadyIn.id);
      return NextResponse.json({ roomId: room.id, matched: true });
    }
    const active = players.filter((p) => p.status !== "left");
    if (active.length > 0 && active.length < room.max_players) {
      const taken = new Set(players.map((p) => p.seat_index));
      let seatIndex = 0;
      while (taken.has(seatIndex)) seatIndex++;
      const { error } = await ctx.admin.from("room_players").insert({
        room_id: room.id,
        seat_index: seatIndex,
        user_id: ctx.userId,
        is_ai: false,
        display_name: ctx.profile.display_name,
        avatar_url: ctx.profile.avatar_url,
        avatar_color: ctx.profile.avatar_color,
        status: "connected",
      });
      if (!error) {
        await ctx.admin
          .from("rooms")
          .update({ version: room.version + 1, last_activity_at: new Date().toISOString() })
          .eq("id", room.id);
        return NextResponse.json({ roomId: room.id, matched: true });
      }
    }
  }

  // Otherwise open a fresh public room
  const maxPlayers = Math.max(
    meta.minPlayers,
    Math.min(meta.maxPlayers, parsed.data.maxPlayers ?? meta.defaultPlayers)
  );
  const { data: created, error: createErr } = await ctx.admin
    .from("rooms")
    .insert({
      code: generateRoomCode(6),
      game_slug: meta.slug,
      host_id: ctx.userId,
      visibility: "public",
      status: "waiting",
      config: { ...getDefaultConfig(meta), ...(parsed.data.config ?? {}) },
      max_players: maxPlayers,
      version: 0,
      last_activity_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (createErr || !created) {
    return NextResponse.json({ error: "Could not create public room." }, { status: 500 });
  }

  await ctx.admin.from("room_players").insert({
    room_id: created.id,
    seat_index: 0,
    user_id: ctx.userId,
    is_ai: false,
    display_name: ctx.profile.display_name,
    avatar_url: ctx.profile.avatar_url,
    avatar_color: ctx.profile.avatar_color,
    status: "connected",
  });

  return NextResponse.json({ roomId: created.id, matched: false });
}
