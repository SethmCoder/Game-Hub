import { NextResponse } from "next/server";
import {
  buildSanitizedRoomPayload,
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";

export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const { roomId } = await context.params;
  const since = Number(new URL(request.url).searchParams.get("since") ?? "0") || 0;

  const { data: roomData } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }

  const { data: playerRows } = await ctx.admin
    .from("room_players")
    .select("*")
    .eq("room_id", roomId)
    .order("seat_index", { ascending: true });
  const players = (playerRows ?? []) as RoomPlayerRow[];

  const myRow = players.find((p) => p.user_id === ctx.userId && p.status !== "left");

  // Auto-seat invite link visitors if room is still waiting and has space? Keep explicit join via button/API,
  // but allow reading lobby metadata when waiting so the join UI can render cleanly!
  if (!myRow && room.status === "playing") {
    return NextResponse.json(
      { error: "Game is already in progress. Only seated players may view it." },
      { status: 403 }
    );
  }

  if (myRow && myRow.status === "disconnected") {
    await ctx.admin
      .from("room_players")
      .update({ status: "connected", last_seen_at: new Date().toISOString() })
      .eq("id", myRow.id);
    myRow.status = "connected";
  }

  const payload = await buildSanitizedRoomPayload(
    ctx.admin,
    room,
    players,
    ctx.userId,
    since
  );
  return NextResponse.json(payload);
}
