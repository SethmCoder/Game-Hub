import React from "react";
import Link from "next/link";
import { Dices } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-white/8 bg-[#0b0c0f] mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-sm text-[#8d867b]">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#d9ab4e]/15 border border-[#d9ab4e]/30 text-[#d9ab4e] flex items-center justify-center">
            <Dices className="w-4 h-4" />
          </div>
          <div>
            <span className="font-display text-[#e5dfd4] font-semibold">Parlor</span>
            <span className="mx-2 text-white/20">|</span>
            <span>100 games, including original video games &bull; Local AI, arcade cabinets &amp; multiplayer</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Link href="/games" className="hover:text-[#f5f0e6] transition-colors">
            Library
          </Link>
          <Link href="/lobby" className="hover:text-[#f5f0e6] transition-colors">
            Lobby
          </Link>
          <Link href="/profile" className="hover:text-[#f5f0e6] transition-colors">
            Profile
          </Link>
          <Link href="/friends" className="hover:text-[#f5f0e6] transition-colors">
            Friends
          </Link>
        </div>
      </div>
    </footer>
  );
}
