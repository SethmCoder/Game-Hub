import type { GameCategory } from "@/lib/game-engine/types";

export interface CategoryInfo {
  id: GameCategory;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  accentColor: string;
}

export const CATEGORY_LIST: readonly CategoryInfo[] = [
  {
    id: "gambling",
    label: "Gambling & Casino",
    shortLabel: "Gambling",
    description: "House-banked classics and poker tables with virtual chips.",
    badgeClass: "bg-amber-500/18 text-amber-300 border-amber-400/30",
    accentColor: "#f0c25b",
  },
  {
    id: "card",
    label: "Card Games",
    shortLabel: "Card",
    description: "Trick-taking, shedding, melding, and solo patience favorites.",
    badgeClass: "bg-rose-500/18 text-rose-200 border-rose-400/30",
    accentColor: "#f08a9a",
  },
  {
    id: "arcade",
    label: "Arcade",
    shortLabel: "Arcade",
    description: "Fast, silky 60fps cabinet games with physics, combos, and high scores.",
    badgeClass: "bg-fuchsia-500/18 text-fuchsia-200 border-fuchsia-400/30",
    accentColor: "#e879f9",
  },
  {
    id: "board",
    label: "Board & Strategy",
    shortLabel: "Board",
    description: "Timeless wood-and-tile classics with deep tactical AI.",
    badgeClass: "bg-emerald-500/18 text-emerald-200 border-emerald-400/30",
    accentColor: "#6ee7b7",
  },
  {
    id: "video",
    label: "Video Games",
    shortLabel: "Video Games",
    description: "Original action games made for Parlor — runners, flyers, platformers, racers, tower defense, and a 2.5D estate.",
    badgeClass: "bg-orange-500/18 text-orange-200 border-orange-400/30",
    accentColor: "#fb923c",
  },
  {
    id: "casual",
    label: "Casual & Quick",
    shortLabel: "Casual",
    description: "Easy to learn in a minute — jump right in solo or with friends.",
    badgeClass: "bg-sky-500/18 text-sky-200 border-sky-400/30",
    accentColor: "#7dd3fc",
  },
];

export const CATEGORY_BY_ID: Record<GameCategory, CategoryInfo> = Object.fromEntries(
  CATEGORY_LIST.map((c) => [c.id, c])
) as Record<GameCategory, CategoryInfo>;
