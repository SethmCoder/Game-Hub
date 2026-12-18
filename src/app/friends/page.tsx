"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/components/providers/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { UserPlus, Check, X, Users, Search, Trash2, Loader2 } from "lucide-react";

interface MiniProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
}

interface FriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "declined";
  other?: MiniProfile;
}

export default function FriendsPage() {
  const { user, supabaseEnabled } = useAuth();
  const [friendships, setFriendships] = useState<FriendshipRow[]>([]);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<MiniProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadFriendships = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    const { data } = await supabase
      .from("friendships")
      .select("id, requester_id, addressee_id, status")
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
    const rows = (data ?? []) as FriendshipRow[];
    const otherIds = rows.map((r) =>
      r.requester_id === user.id ? r.addressee_id : r.requester_id
    );
    if (otherIds.length === 0) {
      setFriendships([]);
      return;
    }
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, avatar_color")
      .in("id", otherIds);
    const map = new Map(((profs ?? []) as MiniProfile[]).map((p) => [p.id, p]));
    setFriendships(
      rows
        .filter((r) => r.status !== "declined")
        .map((r) => ({
          ...r,
          other: map.get(r.requester_id === user.id ? r.addressee_id : r.requester_id),
        }))
    );
  }, [user]);

  useEffect(() => {
    loadFriendships();
  }, [loadFriendships]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q || !user) return;
    const supabase = createClient();
    if (!supabase) return;
    setSearching(true);
    setMessage(null);
    const { data } = await supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, avatar_color")
      .ilike("username", `%${q}%`)
      .neq("id", user.id)
      .limit(10);
    setResults((data ?? []) as MiniProfile[]);
    setSearching(false);
    if (!data || data.length === 0) setMessage("No players found matching that username.");
  }

  async function sendRequest(targetId: string) {
    if (!user) return;
    const supabase = createClient();
    if (!supabase) return;
    const { error } = await supabase.from("friendships").insert({
      requester_id: user.id,
      addressee_id: targetId,
      status: "pending",
    });
    if (error) setMessage("Request already exists or could not be sent.");
    else {
      setMessage("Friend request sent.");
      loadFriendships();
    }
  }

  async function respond(id: string, status: "accepted" | "declined") {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.from("friendships").update({ status }).eq("id", id);
    loadFriendships();
  }

  async function removeFriend(id: string) {
    const supabase = createClient();
    if (!supabase) return;
    await supabase.from("friendships").delete().eq("id", id);
    loadFriendships();
  }

  const incoming = friendships.filter((f) => f.status === "pending" && f.addressee_id === user?.id);
  const outgoing = friendships.filter((f) => f.status === "pending" && f.requester_id === user?.id);
  const accepted = friendships.filter((f) => f.status === "accepted");

  return (
    <>
      <Navbar />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
        <div>
          <span className="text-xs uppercase tracking-[0.18em] text-[#d9ab4e] font-semibold">
            Social
          </span>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#f5f0e6] mt-1">
            Friends
          </h1>
          <p className="text-[#a9a295] mt-1">
            Find players by username and keep your regular game-night circle close.
          </p>
        </div>

        {!supabaseEnabled || !user ? (
          <div className="rounded-3xl bg-[#15171d] border border-white/12 p-10 text-center space-y-4">
            <Users className="w-9 h-9 text-white/25 mx-auto" />
            <h2 className="font-display text-2xl font-semibold">
              {supabaseEnabled ? "Sign in to manage friends" : "Supabase required for friends"}
            </h2>
            <p className="text-sm text-[#a59e92] max-w-md mx-auto">
              {supabaseEnabled
                ? "Create a free account to add friends and host private multiplayer rooms."
                : "Configure your Supabase project in .env.local to enable accounts and friends lists."}
            </p>
            {supabaseEnabled && (
              <Link
                href="/auth/login?next=/friends"
                className="inline-flex items-center justify-center px-6 h-11 rounded-xl bg-[#d9ab4e] text-[#14110b] font-semibold text-sm"
              >
                Sign in
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* Search & Add */}
            <div className="rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold">Find a Player</h2>
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#8d867b] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by username..."
                    className="w-full h-11 pl-10 pr-3 rounded-xl bg-black/35 border border-white/12 text-sm text-[#f5f0e6] focus:outline-none focus:border-[#d9ab4e]"
                  />
                </div>
                <Button type="submit" disabled={searching || !search.trim()}>
                  {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Search"}
                </Button>
              </form>
              {message && <p className="text-xs text-amber-200/90">{message}</p>}
              {results.length > 0 && (
                <div className="divide-y divide-white/8 pt-2">
                  {results.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={p.display_name}
                          src={p.avatar_url}
                          color={p.avatar_color}
                          size="sm"
                        />
                        <div>
                          <div className="text-sm font-semibold">{p.display_name}</div>
                          <div className="text-xs font-mono text-[#8d867b]">@{p.username}</div>
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => sendRequest(p.id)}>
                        <UserPlus className="w-3.5 h-3.5" />
                        Add
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Incoming Requests */}
            {incoming.length > 0 && (
              <div className="rounded-3xl bg-[#15171d] border border-[#d9ab4e]/30 p-6 space-y-3">
                <h2 className="font-display text-lg font-semibold">Pending Requests</h2>
                {incoming.map((f) =>
                  f.other ? (
                    <div key={f.id} className="flex items-center justify-between gap-3 py-1.5">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={f.other.display_name}
                          src={f.other.avatar_url}
                          color={f.other.avatar_color}
                          size="sm"
                        />
                        <div>
                          <div className="text-sm font-semibold">{f.other.display_name}</div>
                          <div className="text-xs font-mono text-[#8d867b]">@{f.other.username}</div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => respond(f.id, "accepted")}>
                          <Check className="w-3.5 h-3.5" /> Accept
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => respond(f.id, "declined")}>
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : null
                )}
              </div>
            )}

            {/* Friends List */}
            <div className="rounded-3xl bg-[#15171d] border border-white/12 p-6 space-y-3">
              <h2 className="font-display text-xl font-semibold">
                Your Circle ({accepted.length})
              </h2>
              {accepted.length === 0 ? (
                <p className="text-sm text-[#8d867b] py-3">
                  No friends added yet. Search for a username above to send a request.
                </p>
              ) : (
                <div className="divide-y divide-white/8">
                  {accepted.map((f) =>
                    f.other ? (
                      <div key={f.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={f.other.display_name}
                            src={f.other.avatar_url}
                            color={f.other.avatar_color}
                            size="sm"
                          />
                          <div>
                            <div className="text-sm font-semibold">{f.other.display_name}</div>
                            <div className="text-xs font-mono text-[#8d867b]">
                              @{f.other.username}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Link
                            href="/lobby?create=1"
                            className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs font-medium"
                          >
                            Host Table
                          </Link>
                          <button
                            onClick={() => removeFriend(f.id)}
                            className="p-1.5 rounded-lg text-[#8d867b] hover:text-rose-400 cursor-pointer"
                            title="Remove friend"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : null
                  )}
                </div>
              )}

              {outgoing.length > 0 && (
                <div className="pt-4 border-t border-white/8 space-y-2">
                  <div className="text-xs uppercase tracking-wider text-[#8d867b] font-semibold">
                    Sent Requests
                  </div>
                  {outgoing.map((f) =>
                    f.other ? (
                      <div key={f.id} className="flex items-center justify-between text-sm text-[#a59e92]">
                        <span>@{f.other.username}</span>
                        <button
                          onClick={() => removeFriend(f.id)}
                          className="text-xs text-[#8d867b] hover:text-rose-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : null
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
