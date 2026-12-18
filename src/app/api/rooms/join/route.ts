import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";

const JoinSchema = z.object({
  code: z.string().min(4).max(12).optional(),
  roomId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const body = await request.json().catch(() => null);
  const parsed = JoinSchema.safeParse(body);
  if (!parsed.success || (!parsed.data.code && !parsed.data.roomId)) {
    return NextResponse.json({ error: "Provide a room code or roomId." }, { status: 400 });
  }

  let query = ctx.admin.from("rooms").select("*");
  if (parsed.data.roomId) {
    query = query.eq("id", parsed.data.roomId);
  } else {
    query = query.eq("code", parsed.data.code!.trim().toUpperCase());
  }

  const { data: roomData } = await query.maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }
  if (room.status === "abandoned") {
    return NextResponse.json({ error: "This room is no longer active." }, { status: 410 });
  }

  const { data: playerRows } = await ctx.admin
    .from("room_players")
    .select("*")
    .eq("room_id", room.id);
  const players = (playerRows ?? []) as RoomPlayerRow[];

  // Allow existing seat holders to reconnect seamlessly
  const existing = players.find((p) => p.user_id === ctx.userId);
  if (existing) {
    await ctx.admin
      .from("room_players")
      .update({
        status: "connected",
        last_seen_at: new Date().toISOString(),
        display_name: ctx.profile.display_name,
        avatar_url: ctx.profile.avatar_url,
      })
      .eq("id", existing.id);
    return NextResponse.json({ roomId: room.id, reconnected: true });
  }

  if (room.status !== "waiting") {
    return NextResponse.json(
      { error: "This game is already in progress and cannot accept new players." },
      { status: 403 }
    );
  }

  const active = players.filter((p) => p.status !== "left");
  if (active.length >= room.max_players) {
    return NextResponse.json({ error: "This room is full." }, { status: 409 });
  }

  const takenSeats = new Set(players.map((p) => p.seat_index));
  let seatIndex = 0;
  while (takenSeats.has(seatIndex)) seatIndex++;

  const { error: insertErr } = await ctx.admin.from("room_players").insert({
    room_id: room.id,
    seat_index: seatIndex,
    user_id: ctx.userId,
    is_ai: false,
    display_name: ctx.profile.display_name,
    avatar_url: ctx.profile.avatar_url,
    avatar_color: ctx.profile.avatar_color,
    status: "connected",
  });

  if (insertErr) {
    return NextResponse.json({ error: "Could not join room." }, { status: 500 });
  }

  await ctx.admin
    .from("rooms")
    .update({
      last_activity_at: new Date().toISOString(),
      version: room.version + 1,
    })
    .eq("id", room.id);

  return NextResponse.json({ roomId: room.id });
}
