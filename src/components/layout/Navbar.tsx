"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/providers/AuthProvider";
import { Avatar } from "@/components/ui/Avatar";
import {
  Dices,
  Grid2X2,
  Users,
  Globe,
  UserCircle2,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const NAV_LINKS = [
  { href: "/games", label: "Games", icon: Grid2X2 },
  { href: "/lobby", label: "Multiplayer", icon: Globe },
  { href: "/friends", label: "Friends", icon: Users },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, profile, supabaseEnabled, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#0d0e11]/88 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#e6bc67] to-[#a97823] text-[#14110b] flex items-center justify-center shadow-md shadow-amber-900/30 group-hover:scale-105 transition-transform">
            <Dices className="w-5 h-5" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="font-display text-lg font-semibold tracking-tight text-[#f5f0e6]">
              Parlor
            </span>
            <span className="text-[10px] uppercase tracking-[0.18em] text-[#a9a295]">
              Game Room
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors",
                  active
                    ? "bg-white/10 text-[#f5f0e6]"
                    : "text-[#a9a295] hover:text-[#f5f0e6] hover:bg-white/5"
                )}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user && profile ? (
            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full bg-white/6 hover:bg-white/12 border border-white/10 transition-colors"
              >
                <Avatar
                  name={profile.display_name}
                  src={profile.avatar_url}
                  color={profile.avatar_color}
                  size="xs"
                />
                <span className="text-sm font-medium text-[#f5f0e6] max-w-[120px] truncate">
                  {profile.display_name}
                </span>
              </Link>
              <button
                onClick={() => signOut()}
                title="Sign out"
                className="p-2 rounded-xl text-[#a9a295] hover:text-[#f5f0e6] hover:bg-white/8 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#a9a295] hover:text-[#f5f0e6] hover:bg-white/5 transition-colors"
              >
                <UserCircle2 className="w-4 h-4" />
                Stats
              </Link>
              {supabaseEnabled ? (
                <>
                  <Link
                    href="/auth/login"
                    className="px-3.5 py-2 rounded-xl text-sm font-medium text-[#f5f0e6] hover:bg-white/8 transition-colors"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/auth/signup"
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#d9ab4e] text-[#14110b] hover:bg-[#e6bc67] transition-colors"
                  >
                    Create account
                  </Link>
                </>
              ) : (
                <Link
                  href="/auth/login"
                  className="px-3.5 py-2 rounded-xl text-xs font-medium border border-white/15 text-[#c8c1b4] hover:bg-white/8 transition-colors"
                >
                  Guest Mode
                </Link>
              )}
            </div>
          )}
        </div>

        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden p-2 rounded-xl text-[#c8c1b4] hover:bg-white/8"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-white/8 bg-[#121318] px-4 py-3 space-y-1">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[#e5dfd4] hover:bg-white/8"
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-[#e5dfd4] hover:bg-white/8"
          >
            <UserCircle2 className="w-4 h-4" />
            {user && profile ? profile.display_name : "Profile & Stats"}
          </Link>
          {!user && (
            <div className="pt-2 flex gap-2">
              <Link
                href="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center py-2.5 rounded-xl text-sm font-medium border border-white/15 text-[#f5f0e6]"
              >
                Sign in
              </Link>
              <Link
                href="/auth/signup"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center py-2.5 rounded-xl text-sm font-semibold bg-[#d9ab4e] text-[#14110b]"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
