import { describe, expect, it } from "vitest";
import {
  PINBALL_TABLES,
  createDefaultProgress,
  evaluatePinballUnlocks,
  getPinballTable,
} from "../pinball/tables";

describe("Pinball Unlockable Levels", () => {
  it("defines 10 unique progressive levels with Neon Parlor unlocked by default", () => {
    expect(PINBALL_TABLES).toHaveLength(10);
    const ids = new Set(PINBALL_TABLES.map((t) => t.id));
    expect(ids.size).toBe(10);
    expect(PINBALL_TABLES.map((t) => t.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    const def = createDefaultProgress(0);
    expect(def.unlockedIds).toEqual(["neon-parlor"]);
    expect(def.selectedId).toBe("neon-parlor");
    expect(getPinballTable("unknown").id).toBe("neon-parlor");
  });

  it("escalates gravity, outlanes, and speed hazards across the 10 levels", () => {
    const lv1 = getPinballTable("neon-parlor");
    const lv4 = getPinballTable("frost-glacier");
    const lv10 = getPinballTable("obsidian-apex");
    expect(lv1.hasOutlanes).toBe(false);
    expect(lv4.hasOutlanes).toBe(true);
    expect(lv10.hasOutlanes).toBe(true);
    expect(lv10.gravity).toBeGreaterThan(lv1.gravity);
    expect(lv10.flipperLength).toBeLessThan(lv1.flipperLength);
    expect(lv10.vortex).toBeDefined();
  });

  it("unlocks Solar Overdrive (Lv. 2) at 2,500 best score", () => {
    const base = createDefaultProgress(2499);
    expect(base.unlockedIds).toEqual(["neon-parlor"]);

    const { progress, newlyUnlocked } = evaluatePinballUnlocks({
      ...base,
      bestScore: 2500,
    });
    expect(progress.unlockedIds).toContain("sunset-cyber");
    expect(newlyUnlocked.map((t) => t.id)).toEqual(["sunset-cyber"]);
  });

  it("unlocks Cosmic Zero-G (Lv. 3) via 4,500 best or 9,000 lifetime total", () => {
    const byTotal = evaluatePinballUnlocks({
      ...createDefaultProgress(1000),
      totalScore: 9000,
    });
    expect(byTotal.progress.unlockedIds).toContain("emerald-cosmic");

    const byBest = evaluatePinballUnlocks({
      ...createDefaultProgress(0),
      bestScore: 4500,
    });
    expect(byBest.progress.unlockedIds).toContain("emerald-cosmic");
    expect(byBest.progress.unlockedIds).toContain("sunset-cyber");
  });

  it("unlocks multiplier-gated levels and chains Obsidian Apex once 8 other levels are unlocked", () => {
    const { progress } = evaluatePinballUnlocks({
      ...createDefaultProgress(0),
      bestScore: 24000,
      highestMultiplier: 6,
    });
    expect(progress.unlockedIds).toHaveLength(10);
    expect(progress.unlockedIds).toContain("obsidian-apex");
  });

  it("keeps static bumpers and posts separated wide enough for the ball (diameter 19px)", () => {
    const BALL_DIAM = 19;
    for (const table of PINBALL_TABLES) {
      const circles = [
        ...table.bumpers.map((b) => ({ x: b.x, y: b.y, r: b.r })),
        ...table.posts.map((p) => ({ x: p.x, y: p.y, r: p.r })),
      ];
      for (let i = 0; i < circles.length; i++) {
        for (let j = i + 1; j < circles.length; j++) {
          const dist = Math.hypot(circles[i].x - circles[j].x, circles[i].y - circles[j].y);
          const gap = dist - circles[i].r - circles[j].r;
          expect(gap, `${table.id} circle ${i} vs ${j}`).toBeGreaterThan(BALL_DIAM);
        }
      }
    }
  });
});
