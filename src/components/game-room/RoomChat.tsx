"use client";

import React, { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Send, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChatMessage {
  id: string;
  room_id: string;
  user_id: string;
  sender_name: string;
  body: string;
  created_at: string;
}

interface RoomChatProps {
  roomId: string;
  userId: string;
  senderName: string;
  className?: string;
}

export function RoomChat({ roomId, userId, senderName, className }: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;

    supabase
      .from("room_messages")
      .select("id, room_id, user_id, sender_name, body, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data }) => {
        if (data) setMessages(data as ChatMessage[]);
      });

    const channel = supabase
      .channel(`chat:${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "room_messages",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const msg = payload.new as ChatMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    const supabase = createClient();
    if (!supabase) return;
    setSending(true);
    setDraft("");
    await supabase.from("room_messages").insert({
      room_id: roomId,
      user_id: userId,
      sender_name: senderName,
      body: text,
    });
    setSending(false);
  }

  return (
    <div
      className={cn(
        "flex flex-col h-full bg-[#12141a]/95 border-l border-white/10",
        className
      )}
    >
      <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-[#d9ab4e]" />
        <span className="text-sm font-semibold text-[#f5f0e6]">Table Chat</span>
      </div>
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 text-sm">
        {messages.length === 0 && (
          <p className="text-xs text-[#7d776d] text-center py-8">
            No messages yet. Say hello to the table.
          </p>
        )}
        {messages.map((m) => {
          const mine = m.user_id === userId;
          return (
            <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
              <span className="text-[10px] text-[#8d867b] mb-0.5 px-1">
                {mine ? "You" : m.sender_name}
              </span>
              <div
                className={cn(
                  "px-3 py-1.5 rounded-2xl max-w-[85%] break-words text-xs sm:text-sm leading-snug",
                  mine
                    ? "bg-[#d9ab4e] text-[#14110b] rounded-br-sm"
                    : "bg-white/10 text-[#f5f0e6] rounded-bl-sm"
                )}
              >
                {m.body}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <form onSubmit={handleSend} className="p-2.5 border-t border-white/10 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder="Message table..."
          className="flex-1 min-w-0 bg-black/40 border border-white/12 rounded-xl px-3 py-2 text-xs sm:text-sm text-[#f5f0e6] placeholder:text-[#767067] focus:outline-none focus:border-[#d9ab4e]/60"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="px-3 rounded-xl bg-[#d9ab4e] text-[#14110b] hover:bg-[#e6bc67] disabled:opacity-40 cursor-pointer"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
