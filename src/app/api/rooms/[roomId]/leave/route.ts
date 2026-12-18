import { NextResponse } from "next/server";
import {
  requireAuthenticatedContext,
  type RoomPlayerRow,
  type RoomRow,
} from "@/lib/multiplayer/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const ctx = await requireAuthenticatedContext();
  if (!ctx.ok) return ctx.response;

  const { roomId } = await context.params;
  const { data: roomData } = await ctx.admin
    .from("rooms")
    .select("*")
    .eq("id", roomId)
    .maybeSingle();
  const room = roomData as RoomRow | null;
  if (!room) return NextResponse.json({ ok: true });

  const { data: pRows } = await ctx.admin
    .from("room_players")
    .select("*")
    .eq("room_id", roomId);
  const players = (pRows ?? []) as RoomPlayerRow[];
  const myRow = players.find((p) => p.user_id === ctx.userId);
  if (!myRow) return NextResponse.json({ ok: true });

  if (room.status === "waiting") {
    await ctx.admin.from("room_players").delete().eq("id", myRow.id);
    const remainingHumans = players.filter(
      (p) => p.id !== myRow.id && !p.is_ai && p.user_id && p.status !== "left"
    );
    if (remainingHumans.length === 0) {
      await ctx.admin.from("rooms").update({ status: "abandoned" }).eq("id", roomId);
    } else if (room.host_id === ctx.userId) {
      await ctx.admin
        .from("rooms")
        .update({ host_id: remainingHumans[0].user_id!, version: room.version + 1 })
        .eq("id", roomId);
    } else {
      await ctx.admin
        .from("rooms")
        .update({ version: room.version + 1 })
        .eq("id", roomId);
    }
  } else if (room.status === "playing") {
    // Mark disconnected so the player can seamlessly rejoin if accidental
    await ctx.admin
      .from("room_players")
      .update({ status: "disconnected", last_seen_at: new Date().toISOString() })
      .eq("id", myRow.id);
  }

  return NextResponse.json({ ok: true });
}
