"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { GameMeta, RoomSettings } from "@/lib/game-engine/types";
import { RoomSettingsModal, RulesModal } from "./RoomSettingsModal";
import { TutorialModal } from "./TutorialModal";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  BookOpen,
  GraduationCap,
  Settings,
  MessageSquare,
  RotateCcw,
  Copy,
  Check,
  Wifi,
  WifiOff,
} from "lucide-react";

interface GameRoomShellProps {
  meta: GameMeta;
  statusText: string;
  modeLabel: string;
  roomCode?: string;
  connectionStatus?: "connected" | "reconnecting" | "offline";
  settings: RoomSettings;
  onSettingsChange: (next: RoomSettings) => void;
  onRestart?: () => void;
  backHref?: string;
  chatPanel?: React.ReactNode;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function GameRoomShell({
  meta,
  statusText,
  modeLabel,
  roomCode,
  connectionStatus,
  settings,
  onSettingsChange,
  onRestart,
  backHref = "/games",
  chatPanel,
  headerExtra,
  children,
}: GameRoomShellProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  function copyCode() {
    if (!roomCode) return;
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0a0b0e] overflow-hidden">
      {/* Compact Top Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-5 border-b border-white/10 bg-[#0f1116]/95 backdrop-blur-md flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={backHref}
            className="p-2 rounded-xl text-[#b8b1a5] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            title="Leave table"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm sm:text-base font-semibold text-[#f5f0e6] truncate">
                {meta.name}
              </h1>
              <span className="hidden sm:inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/8 text-[#c8c1b4] border border-white/10">
                {modeLabel}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-amber-200/90 truncate">{statusText}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {roomCode && (
            <button
              onClick={copyCode}
              title="Copy invite link"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-mono text-[#f5f0e6] cursor-pointer"
            >
              <span>{roomCode}</span>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-white/60" />}
            </button>
          )}
          {connectionStatus && (
            <span
              className={cn(
                "inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium border",
                connectionStatus === "connected" && "bg-emerald-500/15 border-emerald-400/30 text-emerald-300",
                connectionStatus === "reconnecting" && "bg-amber-500/15 border-amber-400/30 text-amber-200",
                connectionStatus === "offline" && "bg-rose-500/15 border-rose-400/30 text-rose-200"
              )}
            >
              {connectionStatus === "offline" ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
              <span className="hidden md:inline capitalize">{connectionStatus}</span>
            </span>
          )}
          {onRestart && (
            <button
              onClick={onRestart}
              title="New game"
              className="p-2 rounded-xl text-[#b8b1a5] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => setTutorialOpen(true)}
            title="Interactive Tutorial"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#f0c975] bg-[#d9ab4e]/12 hover:bg-[#d9ab4e]/22 border border-[#d9ab4e]/30 transition-colors cursor-pointer"
          >
            <GraduationCap className="w-4 h-4" />
            <span className="hidden md:inline">Tutorial</span>
          </button>
          <button
            onClick={() => setRulesOpen(true)}
            title="Rules"
            className="p-2 rounded-xl text-[#b8b1a5] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            className="p-2 rounded-xl text-[#b8b1a5] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          {chatPanel && (
            <button
              onClick={() => setChatOpen((v) => !v)}
              title="Toggle chat"
              className={cn(
                "p-2 rounded-xl transition-colors cursor-pointer",
                chatOpen
                  ? "bg-[#d9ab4e] text-[#14110b]"
                  : "text-[#b8b1a5] hover:text-white hover:bg-white/10"
              )}
            >
              <MessageSquare className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Tabletop Area + Optional Chat Drawer */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <main
          className={cn(
            "flex-1 min-w-0 min-h-0 relative overflow-y-auto overflow-x-hidden flex flex-col",
            meta.theme.feltClass
          )}
        >
          <div className="absolute inset-0 felt-grain pointer-events-none" />
          <div className="relative z-10 flex-1 flex flex-col min-h-0">{children}</div>
        </main>

        {chatPanel && chatOpen && (
          <aside className="fixed sm:static inset-y-14 right-0 w-72 sm:w-80 z-30 shrink-0 shadow-2xl">
            {chatPanel}
          </aside>
        )}
      </div>

      <RoomSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={onSettingsChange}
      />
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} meta={meta} />
      <TutorialModal open={tutorialOpen} onClose={() => setTutorialOpen(false)} meta={meta} />
    </div>
  );
}
