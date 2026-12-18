import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cleanupStaleRooms,
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getDefaultConfig, getGameMeta, isValidGameSlug } from "@/games/metadata";
import { generateRoomCode } from "@/lib/utils";

const CreateRoomSchema = z.object({
  gameSlug: z.string(),
  visibility: z.enum(["private", "public"]).default("private"),
  maxPlayers: z.number().int().min(1).max(8).optional(),
  config: z.record(z.unknown()).optional(),
});

export async function GET(request: Request) {
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ rooms: [], activeRooms: [], configured: false });
  }

  // Opportunistic stale room cleanup
  cleanupStaleRooms(admin).catch(() => {});

  const { searchParams } = new URL(request.url);
  const gameSlug = searchParams.get("gameSlug");
  const includeMine = searchParams.get("mine") === "1";

  let query = admin
    .from("rooms")
    .select("*")
    .eq("visibility", "public")
    .eq("status", "waiting")
    .order("created_at", { ascending: false })
    .limit(40);

  if (gameSlug && isValidGameSlug(gameSlug)) {
    query = query.eq("game_slug", gameSlug);
  }

  const { data: roomRows } = await query;
  const rooms = (roomRows ?? []) as RoomRow[];

  const roomIds = rooms.map((r) => r.id);
  const playersByRoom: Record<string, RoomPlayerRow[]> = {};
  if (roomIds.length > 0) {
    const { data: pRows } = await admin
      .from("room_players")
      .select("*")
      .in("room_id", roomIds)
      .neq("status", "left");
    for (const row of (pRows ?? []) as RoomPlayerRow[]) {
      (playersByRoom[row.room_id] ??= []).push(row);
    }
  }

  const enriched = rooms
    .map((r) => {
      const seated = playersByRoom[r.id] ?? [];
      return {
        ...r,
        playerCount: seated.length,
        hostName: seated.find((p) => p.user_id === r.host_id)?.display_name ?? "Host",
      };
    })
    .filter((r) => r.playerCount < r.max_players && r.playerCount > 0);

  let activeRooms: (RoomRow & { playerCount: number })[] = [];
  if (includeMine) {
    const supabase = await createServerSupabaseClient();
    const userId = supabase ? (await supabase.auth.getUser()).data.user?.id : null;
    if (userId) {
      const { data: mySeats } = await admin
        .from("room_players")
        .select("room_id")
        .eq("user_id", userId)
        .neq("status", "left");
      const myIds = (mySeats ?? []).map((s: { room_id: string }) => s.room_id);
      if (myIds.length > 0) {
        const { data: myRooms } = await admin
          .from("rooms")
          .select("*")
          .in("id", myIds)
          .in("status", ["waiting", "playing"])
          .order("last_activity_at", { ascending: false })
          .limit(10);
        activeRooms = ((myRooms ?? []) as RoomRow[]).map((r) => ({
          ...r,
          playerCount: playersByRoom[r.id]?.length ?? 1,
        }));
      }
    }
  }

  return NextResponse.json({ rooms: enriched, activeRooms, configured: true });
}

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const body = await request.json().catch(() => null);
  const parsed = CreateRoomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid room payload." }, { status: 400 });
  }

  const meta = getGameMeta(parsed.data.gameSlug);
  if (!meta) {
    return NextResponse.json({ error: "Unknown game." }, { status: 400 });
  }
  if (!meta.modes.includes(parsed.data.visibility)) {
    return NextResponse.json(
      { error: `${meta.name} does not support ${parsed.data.visibility} multiplayer.` },
      { status: 400 }
    );
  }

  const maxPlayers = Math.max(
    meta.minPlayers,
    Math.min(meta.maxPlayers, parsed.data.maxPlayers ?? meta.defaultPlayers)
  );
  const config = { ...getDefaultConfig(meta), ...(parsed.data.config ?? {}) };

  let code = generateRoomCode(6);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: exists } = await ctx.admin
      .from("rooms")
      .select("id")
      .eq("code", code)
      .maybeSingle();
    if (!exists) break;
    code = generateRoomCode(6);
  }

  const { data: room, error: roomErr } = await ctx.admin
    .from("rooms")
    .insert({
      code,
      game_slug: meta.slug,
      host_id: ctx.userId,
      visibility: parsed.data.visibility,
      status: "waiting",
      config,
      max_players: maxPlayers,
      version: 0,
      last_activity_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (roomErr || !room) {
    return NextResponse.json({ error: "Failed to create room." }, { status: 500 });
  }

  const { error: seatErr } = await ctx.admin.from("room_players").insert({
    room_id: room.id,
    seat_index: 0,
    user_id: ctx.userId,
    is_ai: false,
    display_name: ctx.profile.display_name,
    avatar_url: ctx.profile.avatar_url,
    avatar_color: ctx.profile.avatar_color,
    status: "connected",
  });

  if (seatErr) {
    await ctx.admin.from("rooms").delete().eq("id", room.id);
    return NextResponse.json({ error: "Failed to seat host." }, { status: 500 });
  }

  return NextResponse.json({ roomId: room.id, code: room.code }, { status: 201 });
}
