export type PinballTableId =
  | "neon-parlor"
  | "sunset-cyber"
  | "emerald-cosmic"
  | "frost-glacier"
  | "cyber-grid"
  | "inferno-forge"
  | "void-singularity"
  | "royal-gold"
  | "clockwork-tower"
  | "obsidian-apex";

export interface BumperOrbit {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  speed: number; // rad/s
  phase: number;
}

export interface TableBumperDef {
  x: number;
  y: number;
  r: number;
  color: string;
  coreColor: string;
  kickSpeed?: number; // overrides table default bumper kick
  orbit?: BumperOrbit; // moving/orbiting bumper!
}

export interface TablePostDef {
  x: number;
  y: number;
  r: number;
  color: string;
  kickSpeed: number;
  points: number;
  label?: string;
}

export interface TableBaffleDef {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  color: string;
  restitution?: number;
}

export interface TableVortexDef {
  x: number;
  y: number;
  radius: number; // influence radius
  coreR: number; // visual center ring
  strength: number; // inward pull acceleration
  swirl: number; // tangential spin acceleration
  color: string;
}

export interface TablePalette {
  bgTop: string;
  bgMid: string;
  bgBot: string;
  glowInner: string;
  glowMid: string;
  gridColor: string;
  gridStyle:
    | "grid"
    | "horizon"
    | "stars"
    | "frost"
    | "matrix"
    | "embers"
    | "void"
    | "velvet"
    | "clockwork"
    | "apex";
  archOuter: string;
  archInner: string;
  archGlow: string;
  wallColor: string;
  dividerColor: string;
  apronFill: string;
  bezelFill: string;
  drainGuideColor: string;
  leftAccent: string;
  leftSoft: string;
  rightAccent: string;
  rightSoft: string;
  flipperDark: string;
  finColor: string;
  targetColor: string;
  targetGlow: string;
  targetSoft: string;
  targetBacking: string;
  targetBackDim: string;
  chevronColor: string;
  chevronSoft: string;
  ballTrailRgba: string;
  ballStyle: "chrome" | "gold" | "plasma" | "ember" | "ice" | "obsidian";
  multiColors: [string, string, string, string, string];
  frameGradient: string;
  frameShadow: string;
  hudAccent: string;
  hudBorder: string;
  hudBg: string;
  previewGradient: string;
}

export interface PinballProgress {
  unlockedIds: PinballTableId[];
  selectedId: PinballTableId;
  bestScore: number;
  bestByTable: Partial<Record<PinballTableId, number>>;
  totalScore: number;
  highestMultiplier: number;
  gamesPlayed: number;
  dropBanksCleared: number;
  rolloversCleared: number;
}

export interface PinballTableDef {
  id: PinballTableId;
  level: number; // 1..10
  difficulty: 1 | 2 | 3 | 4 | 5;
  name: string;
  subtitle: string;
  description: string;
  badge: string;
  unlockRequirementText: string;
  isUnlockedByDefault?: boolean;
  // Physics & rules
  gravity: number;
  airDamping: number;
  maxSpeed: number;
  totalBalls: number;
  maxMultiplier: number;
  flipperLength: number;
  bumperKickMin: number;
  bumperKickMax: number;
  bumperPoints: number;
  slingKick: number;
  slingPoints: number;
  dropTargetPoints: number;
  rolloverLabels: [string, string, string];
  rolloverColors: [string, string, string];
  rolloverPoints: number;
  rolloverClearBonus: number;
  hasRightDropBank: boolean;
  hasOutlanes: boolean;
  // Layout
  bumpers: TableBumperDef[];
  posts: TablePostDef[];
  baffles: TableBaffleDef[];
  vortex?: TableVortexDef;
  // Highlights shown in selector
  traits: string[];
  palette: TablePalette;
  // Unlock evaluation
  checkUnlock: (progress: PinballProgress) => boolean;
  getProgress: (progress: PinballProgress) => {
    ratio: number;
    label: string;
  };
}

const PROGRESS_KEY = "parlor_pinball_progress_v1";

export const PINBALL_TABLES: PinballTableDef[] = [
  // =========================================================================
  // LEVEL 1 — NEON PARLOR (Classic, snappy & sharper)
  // =========================================================================
  {
    id: "neon-parlor",
    level: 1,
    difficulty: 1,
    name: "Neon Parlor",
    subtitle: "Classic Cabinet",
    description:
      "The signature magenta-and-cyan cabinet—tuned for crisp arcade pace with a real center gap, 3-bumper triangle, and P-A-R rollovers.",
    badge: "Lv. 1",
    unlockRequirementText: "Unlocked from the start",
    isUnlockedByDefault: true,
    gravity: 760,
    airDamping: 0.045,
    maxSpeed: 1360,
    totalBalls: 3,
    maxMultiplier: 5,
    flipperLength: 62,
    bumperKickMin: 640,
    bumperKickMax: 890,
    bumperPoints: 100,
    slingKick: 660,
    slingPoints: 50,
    dropTargetPoints: 150,
    rolloverLabels: ["P", "A", "R"],
    rolloverColors: ["#f472b6", "#22d3ee", "#fbbf24"],
    rolloverPoints: 75,
    rolloverClearBonus: 500,
    hasRightDropBank: false,
    hasOutlanes: false,
    bumpers: [
      { x: 148, y: 224, r: 23, color: "#f472b6", coreColor: "#fdf2f8" },
      { x: 238, y: 224, r: 23, color: "#22d3ee", coreColor: "#ecfeff" },
      { x: 193, y: 300, r: 23, color: "#fbbf24", coreColor: "#fffbeb" },
    ],
    posts: [],
    baffles: [],
    traits: ["3-bumper triangle", "Closed side lanes", "Up to 5× multi"],
    palette: {
      bgTop: "#120826",
      bgMid: "#0d061c",
      bgBot: "#080412",
      glowInner: "rgba(168, 85, 247, 0.16)",
      glowMid: "rgba(244, 114, 182, 0.06)",
      gridColor: "rgba(139, 92, 246, 0.07)",
      gridStyle: "grid",
      archOuter: "#c084fc",
      archInner: "#f5d0fe",
      archGlow: "#a855f7",
      wallColor: "#8b5cf6",
      dividerColor: "#a855f7",
      apronFill: "#160a2a",
      bezelFill: "#090414",
      drainGuideColor: "#3b1d5e",
      leftAccent: "#f472b6",
      leftSoft: "#fbcfe8",
      rightAccent: "#22d3ee",
      rightSoft: "#cffafe",
      flipperDark: "#4c1d95",
      finColor: "#c084fc",
      targetColor: "#fbbf24",
      targetGlow: "#f59e0b",
      targetSoft: "#fef3c7",
      targetBacking: "#d97706",
      targetBackDim: "#92400e",
      chevronColor: "#22d3ee",
      chevronSoft: "#ecfeff",
      ballTrailRgba: "103, 232, 249",
      ballStyle: "chrome",
      multiColors: ["#a78bfa", "#22d3ee", "#34d399", "#fbbf24", "#f472b6"],
      frameGradient: "linear-gradient(to bottom, rgba(192,132,252,0.75), rgba(236,72,153,0.55), rgba(34,211,238,0.75))",
      frameShadow: "0 0 40px rgba(168,85,247,0.32), 0 18px 40px rgba(0,0,0,0.65)",
      hudAccent: "#f472b6",
      hudBorder: "rgba(168,85,247,0.32)",
      hudBg: "rgba(17,8,34,0.9)",
      previewGradient: "linear-gradient(155deg, #2d1054 0%, #140826 55%, #0e2238 100%)",
    },
    checkUnlock: () => true,
    getProgress: () => ({ ratio: 1, label: "Unlocked" }),
  },

  // =========================================================================
  // LEVEL 2 — SOLAR OVERDRIVE
  // =========================================================================
  {
    id: "sunset-cyber",
    level: 2,
    difficulty: 2,
    name: "Solar Overdrive",
    subtitle: "Turbo Sunset",
    description:
      "Fast synthwave tempo with heavier gravity, a fierce 4-bumper diamond, and supercharged amber kicks.",
    badge: "Lv. 2",
    unlockRequirementText: "Score 2,500+ in a single run",
    gravity: 840,
    airDamping: 0.038,
    maxSpeed: 1420,
    totalBalls: 3,
    maxMultiplier: 6,
    flipperLength: 61,
    bumperKickMin: 720,
    bumperKickMax: 960,
    bumperPoints: 120,
    slingKick: 720,
    slingPoints: 60,
    dropTargetPoints: 165,
    rolloverLabels: ["S", "U", "N"],
    rolloverColors: ["#fb923c", "#fde047", "#f43f5e"],
    rolloverPoints: 85,
    rolloverClearBonus: 600,
    hasRightDropBank: false,
    hasOutlanes: false,
    bumpers: [
      { x: 193, y: 186, r: 20, color: "#fde047", coreColor: "#fefce8" },
      { x: 134, y: 248, r: 21, color: "#fb923c", coreColor: "#fff7ed" },
      { x: 252, y: 248, r: 21, color: "#f43f5e", coreColor: "#fff1f2" },
      { x: 193, y: 314, r: 20, color: "#fb7185", coreColor: "#fff1f2" },
    ],
    posts: [],
    baffles: [],
    traits: ["4-bumper diamond", "Turbo gravity & kicks", "Up to 6× multi"],
    palette: {
      bgTop: "#240a1a",
      bgMid: "#190713",
      bgBot: "#0d040a",
      glowInner: "rgba(251, 146, 60, 0.2)",
      glowMid: "rgba(244, 63, 94, 0.09)",
      gridColor: "rgba(251, 146, 60, 0.11)",
      gridStyle: "horizon",
      archOuter: "#fb923c",
      archInner: "#fef08a",
      archGlow: "#f97316",
      wallColor: "#f43f5e",
      dividerColor: "#fb923c",
      apronFill: "#220916",
      bezelFill: "#12040c",
      drainGuideColor: "#5b152a",
      leftAccent: "#fb923c",
      leftSoft: "#ffedd5",
      rightAccent: "#f43f5e",
      rightSoft: "#ffe4e6",
      flipperDark: "#7c1d30",
      finColor: "#fdba74",
      targetColor: "#fde047",
      targetGlow: "#eab308",
      targetSoft: "#fef9c3",
      targetBacking: "#f59e0b",
      targetBackDim: "#854d0e",
      chevronColor: "#fb923c",
      chevronSoft: "#ffedd5",
      ballTrailRgba: "251, 146, 60",
      ballStyle: "ember",
      multiColors: ["#fdba74", "#fde047", "#fb923c", "#f43f5e", "#e879f9"],
      frameGradient: "linear-gradient(to bottom, rgba(253,224,71,0.8), rgba(251,146,60,0.65), rgba(244,63,94,0.8))",
      frameShadow: "0 0 40px rgba(249,115,22,0.34), 0 18px 40px rgba(0,0,0,0.65)",
      hudAccent: "#fb923c",
      hudBorder: "rgba(251,146,60,0.35)",
      hudBg: "rgba(28,10,19,0.92)",
      previewGradient: "linear-gradient(155deg, #4f1426 0%, #2a0c18 55%, #4a230a 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 2500,
    getProgress: (p) => ({
      ratio: Math.min(1, p.bestScore / 2500),
      label: `${Math.min(p.bestScore, 2500).toLocaleString()} / 2,500 best`,
    }),
  },

  // =========================================================================
  // LEVEL 3 — COSMIC ZERO-G (Introduces Orbiting Bumper + Kick Posts)
  // =========================================================================
  {
    id: "emerald-cosmic",
    level: 3,
    difficulty: 2,
    name: "Cosmic Zero-G",
    subtitle: "Orbital Deck",
    description:
      "Unpredictable low-gravity space table featuring twin mid-field kick-posts and a moving orbital bumper.",
    badge: "Lv. 3",
    unlockRequirementText: "Score 4,500+ best or 9,000 total",
    gravity: 540,
    airDamping: 0.025,
    maxSpeed: 1380,
    totalBalls: 3,
    maxMultiplier: 7,
    flipperLength: 62,
    bumperKickMin: 610,
    bumperKickMax: 840,
    bumperPoints: 125,
    slingKick: 620,
    slingPoints: 55,
    dropTargetPoints: 165,
    rolloverLabels: ["O", "R", "B"],
    rolloverColors: ["#34d399", "#38bdf8", "#a78bfa"],
    rolloverPoints: 80,
    rolloverClearBonus: 550,
    hasRightDropBank: false,
    hasOutlanes: false,
    bumpers: [
      { x: 122, y: 214, r: 22, color: "#34d399", coreColor: "#ecfdf5" },
      { x: 264, y: 214, r: 22, color: "#38bdf8", coreColor: "#f0f9ff" },
      {
        x: 193,
        y: 300,
        r: 20,
        color: "#2dd4bf",
        coreColor: "#f0fdfa",
        orbit: { cx: 193, cy: 296, rx: 58, ry: 12, speed: 2.1, phase: 0 },
      },
    ],
    posts: [
      { x: 96, y: 374, r: 10, color: "#34d399", kickSpeed: 540, points: 45 },
      { x: 290, y: 374, r: 10, color: "#38bdf8", kickSpeed: 540, points: 45 },
    ],
    baffles: [],
    traits: ["Low-G physics", "1 moving bumper", "Twin kick-posts"],
    palette: {
      bgTop: "#051b1e",
      bgMid: "#041218",
      bgBot: "#02090d",
      glowInner: "rgba(52, 211, 153, 0.16)",
      glowMid: "rgba(56, 189, 248, 0.08)",
      gridColor: "rgba(52, 211, 153, 0.09)",
      gridStyle: "stars",
      archOuter: "#34d399",
      archInner: "#d1fae5",
      archGlow: "#10b981",
      wallColor: "#0d9488",
      dividerColor: "#38bdf8",
      apronFill: "#061d21",
      bezelFill: "#030c10",
      drainGuideColor: "#11464d",
      leftAccent: "#34d399",
      leftSoft: "#d1fae5",
      rightAccent: "#38bdf8",
      rightSoft: "#e0f2fe",
      flipperDark: "#0f4c5c",
      finColor: "#5eead4",
      targetColor: "#a78bfa",
      targetGlow: "#8b5cf6",
      targetSoft: "#ede9fe",
      targetBacking: "#7c3aed",
      targetBackDim: "#4c1d95",
      chevronColor: "#38bdf8",
      chevronSoft: "#e0f2fe",
      ballTrailRgba: "52, 211, 153",
      ballStyle: "plasma",
      multiColors: ["#5eead4", "#34d399", "#38bdf8", "#818cf8", "#fde047"],
      frameGradient: "linear-gradient(to bottom, rgba(52,211,153,0.75), rgba(45,212,191,0.55), rgba(56,189,248,0.75))",
      frameShadow: "0 0 40px rgba(16,185,129,0.3), 0 18px 40px rgba(0,0,0,0.65)",
      hudAccent: "#34d399",
      hudBorder: "rgba(52,211,153,0.32)",
      hudBg: "rgba(5,22,26,0.92)",
      previewGradient: "linear-gradient(155deg, #063b38 0%, #05161f 55%, #0c2b4a 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 4500 || p.totalScore >= 9000,
    getProgress: (p) => {
      const rBest = p.bestScore / 4500;
      const rTotal = p.totalScore / 9000;
      return rBest >= rTotal
        ? { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 4500).toLocaleString()} / 4,500 best` }
        : { ratio: Math.min(1, rTotal), label: `${Math.min(p.totalScore, 9000).toLocaleString()} / 9,000 total` };
    },
  },

  // =========================================================================
  // LEVEL 4 — CRYO OUTLANES (Introduces Open Side Drain Outlanes!)
  // =========================================================================
  {
    id: "frost-glacier",
    level: 4,
    difficulty: 3,
    name: "Cryo Outlanes",
    subtitle: "Glacier Chutes",
    description:
      "Slick zero-drag ice deck introducing real arcade side outlanes—keep wild sideways shots from sneaking past the inlane rails!",
    badge: "Lv. 4",
    unlockRequirementText: "Score 6,500+ best or 14,000 total",
    gravity: 865,
    airDamping: 0.015,
    maxSpeed: 1450,
    totalBalls: 3,
    maxMultiplier: 7,
    flipperLength: 60,
    bumperKickMin: 710,
    bumperKickMax: 950,
    bumperPoints: 135,
    slingKick: 710,
    slingPoints: 65,
    dropTargetPoints: 175,
    rolloverLabels: ["I", "C", "E"],
    rolloverColors: ["#bae6fd", "#38bdf8", "#818cf8"],
    rolloverPoints: 90,
    rolloverClearBonus: 650,
    hasRightDropBank: false,
    hasOutlanes: true,
    bumpers: [
      { x: 118, y: 218, r: 21, color: "#7dd3fc", coreColor: "#f0f9ff" },
      { x: 193, y: 196, r: 21, color: "#e0f2fe", coreColor: "#ffffff" },
      { x: 268, y: 218, r: 21, color: "#7dd3fc", coreColor: "#f0f9ff" },
      { x: 193, y: 296, r: 22, color: "#38bdf8", coreColor: "#f0f9ff" },
    ],
    posts: [],
    baffles: [
      { ax: 86, ay: 342, bx: 126, by: 368, color: "#7dd3fc", restitution: 0.9 },
      { ax: 300, ay: 342, bx: 260, by: 368, color: "#7dd3fc", restitution: 0.9 },
    ],
    traits: ["Open side outlanes!", "Slick low-drag ice", "Angled baffles"],
    palette: {
      bgTop: "#061529",
      bgMid: "#040e1d",
      bgBot: "#020710",
      glowInner: "rgba(56, 189, 248, 0.2)",
      glowMid: "rgba(186, 230, 253, 0.07)",
      gridColor: "rgba(125, 211, 252, 0.09)",
      gridStyle: "frost",
      archOuter: "#7dd3fc",
      archInner: "#ffffff",
      archGlow: "#0ea5e9",
      wallColor: "#0284c7",
      dividerColor: "#38bdf8",
      apronFill: "#07182d",
      bezelFill: "#020812",
      drainGuideColor: "#1e3a5f",
      leftAccent: "#38bdf8",
      leftSoft: "#e0f2fe",
      rightAccent: "#818cf8",
      rightSoft: "#e0e7ff",
      flipperDark: "#0c4a6e",
      finColor: "#bae6fd",
      targetColor: "#e0f2fe",
      targetGlow: "#38bdf8",
      targetSoft: "#ffffff",
      targetBacking: "#0284c7",
      targetBackDim: "#0c4a6e",
      chevronColor: "#38bdf8",
      chevronSoft: "#ffffff",
      ballTrailRgba: "186, 230, 253",
      ballStyle: "ice",
      multiColors: ["#bae6fd", "#38bdf8", "#818cf8", "#c084fc", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(224,242,254,0.85), rgba(56,189,248,0.65), rgba(129,140,248,0.75))",
      frameShadow: "0 0 42px rgba(14,165,233,0.34), 0 18px 40px rgba(0,0,0,0.7)",
      hudAccent: "#7dd3fc",
      hudBorder: "rgba(56,189,248,0.38)",
      hudBg: "rgba(5,18,34,0.92)",
      previewGradient: "linear-gradient(155deg, #0b3563 0%, #05162b 55%, #19265c 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 6500 || p.totalScore >= 14000,
    getProgress: (p) => {
      const rBest = p.bestScore / 6500;
      const rTotal = p.totalScore / 14000;
      return rBest >= rTotal
        ? { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 6500).toLocaleString()} / 6,500 best` }
        : { ratio: Math.min(1, rTotal), label: `${Math.min(p.totalScore, 14000).toLocaleString()} / 14,000 total` };
    },
  },

  // =========================================================================
  // LEVEL 5 — VOLT MATRIX (2 Cross-Sweeping Bumpers + Outlanes)
  // =========================================================================
  {
    id: "cyber-grid",
    level: 5,
    difficulty: 3,
    name: "Volt Matrix",
    subtitle: "Shifting Circuit",
    description:
      "High-voltage lime-and-obsidian circuit board with two counter-sweeping bumpers that disrupt safe shots, plus open outlanes.",
    badge: "Lv. 5",
    unlockRequirementText: "Score 9,000+ best or hit 4× multi",
    gravity: 895,
    airDamping: 0.03,
    maxSpeed: 1480,
    totalBalls: 3,
    maxMultiplier: 8,
    flipperLength: 60,
    bumperKickMin: 740,
    bumperKickMax: 990,
    bumperPoints: 145,
    slingKick: 740,
    slingPoints: 70,
    dropTargetPoints: 185,
    rolloverLabels: ["Z", "A", "P"],
    rolloverColors: ["#a3e635", "#22c55e", "#22d3ee"],
    rolloverPoints: 95,
    rolloverClearBonus: 700,
    hasRightDropBank: false,
    hasOutlanes: true,
    bumpers: [
      {
        x: 193,
        y: 205,
        r: 19,
        color: "#a3e635",
        coreColor: "#f7fee7",
        orbit: { cx: 193, cy: 205, rx: 78, ry: 0, speed: 2.5, phase: 0 },
      },
      {
        x: 193,
        y: 288,
        r: 19,
        color: "#22d3ee",
        coreColor: "#ecfeff",
        orbit: { cx: 193, cy: 288, rx: 78, ry: 0, speed: -2.5, phase: 0 },
      },
      { x: 112, y: 356, r: 17, color: "#4ade80", coreColor: "#f0fdf4" },
      { x: 274, y: 356, r: 17, color: "#4ade80", coreColor: "#f0fdf4" },
    ],
    posts: [],
    baffles: [],
    traits: ["2 sweeping bumpers", "Open side outlanes", "Up to 8× multi"],
    palette: {
      bgTop: "#051408",
      bgMid: "#030c05",
      bgBot: "#010502",
      glowInner: "rgba(132, 204, 22, 0.18)",
      glowMid: "rgba(34, 211, 238, 0.06)",
      gridColor: "rgba(163, 230, 53, 0.09)",
      gridStyle: "matrix",
      archOuter: "#a3e635",
      archInner: "#ecfccb",
      archGlow: "#65a30d",
      wallColor: "#4d7c0f",
      dividerColor: "#84cc16",
      apronFill: "#061509",
      bezelFill: "#020703",
      drainGuideColor: "#1f3a15",
      leftAccent: "#a3e635",
      leftSoft: "#ecfccb",
      rightAccent: "#22d3ee",
      rightSoft: "#cffafe",
      flipperDark: "#1a2e05",
      finColor: "#bef264",
      targetColor: "#fde047",
      targetGlow: "#a3e635",
      targetSoft: "#fefce8",
      targetBacking: "#65a30d",
      targetBackDim: "#365314",
      chevronColor: "#a3e635",
      chevronSoft: "#ecfccb",
      ballTrailRgba: "163, 230, 53",
      ballStyle: "plasma",
      multiColors: ["#bef264", "#4ade80", "#22d3ee", "#fde047", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(190,242,100,0.8), rgba(132,204,22,0.6), rgba(34,211,238,0.75))",
      frameShadow: "0 0 42px rgba(101,163,13,0.34), 0 18px 40px rgba(0,0,0,0.7)",
      hudAccent: "#a3e635",
      hudBorder: "rgba(132,204,22,0.36)",
      hudBg: "rgba(6,18,9,0.92)",
      previewGradient: "linear-gradient(155deg, #163b0b 0%, #051408 55%, #092c38 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 9000 || p.highestMultiplier >= 4,
    getProgress: (p) => {
      const rBest = p.bestScore / 9000;
      const rMulti = p.highestMultiplier / 4;
      return rMulti >= rBest
        ? { ratio: Math.min(1, rMulti), label: `${Math.min(p.highestMultiplier, 4)}× / 4× max multi` }
        : { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 9000).toLocaleString()} / 9,000 best` };
    },
  },

  // =========================================================================
  // LEVEL 6 — INFERNO VAULT (5-Bumper Pentagon + Dual Drop Banks + Outlanes)
  // =========================================================================
  {
    id: "inferno-forge",
    level: 6,
    difficulty: 4,
    name: "Inferno Vault",
    subtitle: "5-Bumper Chaos",
    description:
      "Molten high-scoring cauldron packed with a 5-bumper pentagon, dual drop-target banks (left & right), open outlanes, and 4 balls.",
    badge: "Lv. 6",
    unlockRequirementText: "Score 12,000+ best or hit 5× multi",
    gravity: 925,
    airDamping: 0.03,
    maxSpeed: 1500,
    totalBalls: 4,
    maxMultiplier: 8,
    flipperLength: 59,
    bumperKickMin: 760,
    bumperKickMax: 1020,
    bumperPoints: 155,
    slingKick: 760,
    slingPoints: 75,
    dropTargetPoints: 195,
    rolloverLabels: ["H", "O", "T"],
    rolloverColors: ["#ef4444", "#f97316", "#facc15"],
    rolloverPoints: 100,
    rolloverClearBonus: 750,
    hasRightDropBank: true,
    hasOutlanes: true,
    bumpers: [
      { x: 140, y: 198, r: 19, color: "#ef4444", coreColor: "#fef2f2" },
      { x: 246, y: 198, r: 19, color: "#f97316", coreColor: "#fff7ed" },
      { x: 108, y: 278, r: 19, color: "#f97316", coreColor: "#fff7ed" },
      { x: 278, y: 278, r: 19, color: "#ef4444", coreColor: "#fef2f2" },
      { x: 193, y: 318, r: 20, color: "#facc15", coreColor: "#fefce8" },
    ],
    posts: [],
    baffles: [],
    traits: ["5-bumper pentagon", "Dual drop banks", "Outlanes • 4 balls"],
    palette: {
      bgTop: "#1f0707",
      bgMid: "#140404",
      bgBot: "#0a0202",
      glowInner: "rgba(239, 68, 68, 0.2)",
      glowMid: "rgba(249, 115, 22, 0.1)",
      gridColor: "rgba(239, 68, 68, 0.1)",
      gridStyle: "embers",
      archOuter: "#f97316",
      archInner: "#fef08a",
      archGlow: "#dc2626",
      wallColor: "#b91c1c",
      dividerColor: "#ea580c",
      apronFill: "#1c0606",
      bezelFill: "#0e0202",
      drainGuideColor: "#4f1010",
      leftAccent: "#ef4444",
      leftSoft: "#fee2e2",
      rightAccent: "#f97316",
      rightSoft: "#ffedd5",
      flipperDark: "#5c1111",
      finColor: "#fca5a5",
      targetColor: "#facc15",
      targetGlow: "#f59e0b",
      targetSoft: "#fef9c3",
      targetBacking: "#dc2626",
      targetBackDim: "#7f1d1d",
      chevronColor: "#f97316",
      chevronSoft: "#ffedd5",
      ballTrailRgba: "249, 115, 22",
      ballStyle: "ember",
      multiColors: ["#fca5a5", "#fb923c", "#facc15", "#ef4444", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(250,204,21,0.75), rgba(249,115,22,0.7), rgba(220,38,38,0.85))",
      frameShadow: "0 0 42px rgba(220,38,38,0.36), 0 18px 40px rgba(0,0,0,0.7)",
      hudAccent: "#f87171",
      hudBorder: "rgba(239,68,68,0.36)",
      hudBg: "rgba(26,6,6,0.92)",
      previewGradient: "linear-gradient(155deg, #4c0d0d 0%, #240606 55%, #4a1d06 100%)",
    },
    checkUnlock: (p) => p.highestMultiplier >= 5 || p.bestScore >= 12000,
    getProgress: (p) => {
      const rMulti = p.highestMultiplier / 5;
      const rBest = p.bestScore / 12000;
      return rMulti >= rBest
        ? { ratio: Math.min(1, rMulti), label: `${Math.min(p.highestMultiplier, 5)}× / 5× max multi` }
        : { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 12000).toLocaleString()} / 12,000 best` };
    },
  },

  // =========================================================================
  // LEVEL 7 — BLACK HOLE (Gravity Vortex curves shots!)
  // =========================================================================
  {
    id: "void-singularity",
    level: 7,
    difficulty: 4,
    name: "Black Hole",
    subtitle: "Gravity Vortex",
    description:
      "A swirling mid-field singularity bends and whips the ball into curved shots, guarded by 3 high-energy bumpers and open outlanes.",
    badge: "Lv. 7",
    unlockRequirementText: "Score 15,000+ best or 35,000 total",
    gravity: 880,
    airDamping: 0.025,
    maxSpeed: 1500,
    totalBalls: 3,
    maxMultiplier: 9,
    flipperLength: 59,
    bumperKickMin: 750,
    bumperKickMax: 1000,
    bumperPoints: 165,
    slingKick: 740,
    slingPoints: 75,
    dropTargetPoints: 200,
    rolloverLabels: ["N", "O", "V"],
    rolloverColors: ["#818cf8", "#c084fc", "#f472b6"],
    rolloverPoints: 105,
    rolloverClearBonus: 800,
    hasRightDropBank: false,
    hasOutlanes: true,
    bumpers: [
      { x: 112, y: 204, r: 20, color: "#818cf8", coreColor: "#eef2ff" },
      { x: 274, y: 204, r: 20, color: "#c084fc", coreColor: "#faf5ff" },
      { x: 193, y: 178, r: 18, color: "#f472b6", coreColor: "#fdf2f8" },
    ],
    posts: [
      { x: 98, y: 386, r: 9, color: "#c084fc", kickSpeed: 560, points: 55 },
      { x: 288, y: 386, r: 9, color: "#818cf8", kickSpeed: 560, points: 55 },
    ],
    baffles: [],
    vortex: {
      x: 193,
      y: 312,
      radius: 132,
      coreR: 22,
      strength: 520,
      swirl: 640,
      color: "#a855f7",
    },
    traits: ["Gravity vortex!", "Open side outlanes", "Up to 9× multi"],
    palette: {
      bgTop: "#09061a",
      bgMid: "#050311",
      bgBot: "#020108",
      glowInner: "rgba(99, 102, 241, 0.22)",
      glowMid: "rgba(168, 85, 247, 0.1)",
      gridColor: "rgba(129, 140, 248, 0.08)",
      gridStyle: "void",
      archOuter: "#818cf8",
      archInner: "#e0e7ff",
      archGlow: "#6366f1",
      wallColor: "#4f46e5",
      dividerColor: "#9333ea",
      apronFill: "#0a061c",
      bezelFill: "#03010a",
      drainGuideColor: "#2e1f5e",
      leftAccent: "#818cf8",
      leftSoft: "#e0e7ff",
      rightAccent: "#e879f9",
      rightSoft: "#fae8ff",
      flipperDark: "#312e81",
      finColor: "#a5b4fc",
      targetColor: "#e879f9",
      targetGlow: "#a855f7",
      targetSoft: "#fae8ff",
      targetBacking: "#7e22ce",
      targetBackDim: "#3b0764",
      chevronColor: "#e879f9",
      chevronSoft: "#fae8ff",
      ballTrailRgba: "168, 85, 247",
      ballStyle: "obsidian",
      multiColors: ["#a5b4fc", "#c084fc", "#e879f9", "#f472b6", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(165,180,252,0.8), rgba(147,51,234,0.65), rgba(244,114,182,0.8))",
      frameShadow: "0 0 46px rgba(99,102,241,0.38), 0 18px 42px rgba(0,0,0,0.75)",
      hudAccent: "#a5b4fc",
      hudBorder: "rgba(129,140,248,0.38)",
      hudBg: "rgba(10,7,26,0.94)",
      previewGradient: "linear-gradient(155deg, #1e1454 0%, #09051c 55%, #380d4f 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 15000 || p.totalScore >= 35000,
    getProgress: (p) => {
      const rBest = p.bestScore / 15000;
      const rTotal = p.totalScore / 35000;
      return rBest >= rTotal
        ? { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 15000).toLocaleString()} / 15,000 best` }
        : { ratio: Math.min(1, rTotal), label: `${Math.min(p.totalScore, 35000).toLocaleString()} / 35,000 total` };
    },
  },

  // =========================================================================
  // LEVEL 8 — ROYAL PARLOR (Fast VIP Salon + Mini Save Post + Outlanes)
  // =========================================================================
  {
    id: "royal-gold",
    level: 8,
    difficulty: 4,
    name: "Royal Parlor",
    subtitle: "VIP Salon Edition",
    description:
      "Fast brushed-gold & emerald velvet high-roller table with open outlanes, a 4-bumper crown, tiny center save post, 4 balls, and 10× multipliers.",
    badge: "Lv. 8",
    unlockRequirementText: "Score 19,000+ best or 50,000 total",
    gravity: 940,
    airDamping: 0.03,
    maxSpeed: 1520,
    totalBalls: 4,
    maxMultiplier: 10,
    flipperLength: 59,
    bumperKickMin: 770,
    bumperKickMax: 1040,
    bumperPoints: 180,
    slingKick: 760,
    slingPoints: 85,
    dropTargetPoints: 220,
    rolloverLabels: ["V", "I", "P"],
    rolloverColors: ["#fde047", "#f59e0b", "#34d399"],
    rolloverPoints: 115,
    rolloverClearBonus: 900,
    hasRightDropBank: false,
    hasOutlanes: true,
    bumpers: [
      { x: 120, y: 224, r: 20, color: "#fbbf24", coreColor: "#fefce8" },
      { x: 193, y: 190, r: 21, color: "#fde047", coreColor: "#ffffff" },
      { x: 266, y: 224, r: 20, color: "#fbbf24", coreColor: "#fefce8" },
      { x: 193, y: 294, r: 21, color: "#10b981", coreColor: "#ecfdf5" },
    ],
    posts: [
      { x: 193, y: 678, r: 5, color: "#fde047", kickSpeed: 540, points: 35, label: "SAVE!" },
    ],
    baffles: [],
    traits: ["Mini save post", "Open outlanes • 4 balls", "24k ball • 10× multi"],
    palette: {
      bgTop: "#0b1a14",
      bgMid: "#07120e",
      bgBot: "#040907",
      glowInner: "rgba(217, 171, 78, 0.2)",
      glowMid: "rgba(16, 185, 129, 0.08)",
      gridColor: "rgba(217, 171, 78, 0.09)",
      gridStyle: "velvet",
      archOuter: "#e5b84b",
      archInner: "#fef9c3",
      archGlow: "#d97706",
      wallColor: "#b48327",
      dividerColor: "#d9ab4e",
      apronFill: "#0b1711",
      bezelFill: "#050b08",
      drainGuideColor: "#2d3b2f",
      leftAccent: "#fbbf24",
      leftSoft: "#fef9c3",
      rightAccent: "#34d399",
      rightSoft: "#d1fae5",
      flipperDark: "#422006",
      finColor: "#fcd34d",
      targetColor: "#fde047",
      targetGlow: "#eab308",
      targetSoft: "#ffffff",
      targetBacking: "#d97706",
      targetBackDim: "#78350f",
      chevronColor: "#fbbf24",
      chevronSoft: "#fef9c3",
      ballTrailRgba: "253, 224, 71",
      ballStyle: "gold",
      multiColors: ["#fcd34d", "#34d399", "#fbbf24", "#fde047", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(254,240,138,0.85), rgba(217,171,78,0.7), rgba(16,185,129,0.7))",
      frameShadow: "0 0 44px rgba(217,171,78,0.34), 0 18px 42px rgba(0,0,0,0.72)",
      hudAccent: "#f0c975",
      hudBorder: "rgba(217,171,78,0.4)",
      hudBg: "rgba(8,18,14,0.92)",
      previewGradient: "linear-gradient(155deg, #103324 0%, #091711 55%, #3d2c0b 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 19000 || p.totalScore >= 50000,
    getProgress: (p) => {
      const rBest = p.bestScore / 19000;
      const rTotal = p.totalScore / 50000;
      return rBest >= rTotal
        ? { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 19000).toLocaleString()} / 19,000 best` }
        : { ratio: Math.min(1, rTotal), label: `${Math.min(p.totalScore, 50000).toLocaleString()} / 50,000 total` };
    },
  },

  // =========================================================================
  // LEVEL 9 — GRAND CLOCKWORK (3 Orbiting Gear Bumpers + Dual Banks)
  // =========================================================================
  {
    id: "clockwork-tower",
    level: 9,
    difficulty: 5,
    name: "Grand Clockwork",
    subtitle: "Spinning Gears",
    description:
      "Steampunk bronze-and-obsidian mechanism with three orbiting gear bumpers, dual drop-target banks, open outlanes, and tight 58px flippers.",
    badge: "Lv. 9",
    unlockRequirementText: "Score 24,000+ best or hit 6× multi",
    gravity: 975,
    airDamping: 0.025,
    maxSpeed: 1550,
    totalBalls: 3,
    maxMultiplier: 11,
    flipperLength: 58,
    bumperKickMin: 800,
    bumperKickMax: 1080,
    bumperPoints: 200,
    slingKick: 790,
    slingPoints: 90,
    dropTargetPoints: 240,
    rolloverLabels: ["T", "I", "C"],
    rolloverColors: ["#f59e0b", "#d97706", "#38bdf8"],
    rolloverPoints: 125,
    rolloverClearBonus: 1000,
    hasRightDropBank: true,
    hasOutlanes: true,
    bumpers: [
      {
        x: 267,
        y: 274,
        r: 18,
        color: "#f59e0b",
        coreColor: "#fef3c7",
        orbit: { cx: 193, cy: 274, rx: 74, ry: 74, speed: 2.0, phase: 0 },
      },
      {
        x: 156,
        y: 338,
        r: 18,
        color: "#fb923c",
        coreColor: "#ffedd5",
        orbit: { cx: 193, cy: 274, rx: 74, ry: 74, speed: 2.0, phase: (Math.PI * 2) / 3 },
      },
      {
        x: 156,
        y: 210,
        r: 18,
        color: "#38bdf8",
        coreColor: "#e0f2fe",
        orbit: { cx: 193, cy: 274, rx: 74, ry: 74, speed: 2.0, phase: (Math.PI * 4) / 3 },
      },
      { x: 193, y: 274, r: 22, color: "#fde047", coreColor: "#ffffff" },
    ],
    posts: [],
    baffles: [],
    traits: ["3 orbiting gears", "Dual drop banks", "Tight flippers • 11×"],
    palette: {
      bgTop: "#1a120a",
      bgMid: "#110c07",
      bgBot: "#080503",
      glowInner: "rgba(217, 119, 6, 0.22)",
      glowMid: "rgba(56, 189, 248, 0.06)",
      gridColor: "rgba(245, 158, 11, 0.1)",
      gridStyle: "clockwork",
      archOuter: "#d97706",
      archInner: "#fde68a",
      archGlow: "#b45309",
      wallColor: "#92400e",
      dividerColor: "#d97706",
      apronFill: "#171008",
      bezelFill: "#0a0704",
      drainGuideColor: "#3f2610",
      leftAccent: "#f59e0b",
      leftSoft: "#fef3c7",
      rightAccent: "#38bdf8",
      rightSoft: "#e0f2fe",
      flipperDark: "#451a03",
      finColor: "#fcd34d",
      targetColor: "#38bdf8",
      targetGlow: "#0284c7",
      targetSoft: "#e0f2fe",
      targetBacking: "#b45309",
      targetBackDim: "#451a03",
      chevronColor: "#f59e0b",
      chevronSoft: "#fef3c7",
      ballTrailRgba: "245, 158, 11",
      ballStyle: "gold",
      multiColors: ["#fcd34d", "#f59e0b", "#fb923c", "#38bdf8", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(253,230,138,0.85), rgba(180,83,9,0.75), rgba(56,189,248,0.7))",
      frameShadow: "0 0 44px rgba(180,83,9,0.38), 0 18px 42px rgba(0,0,0,0.75)",
      hudAccent: "#fbbf24",
      hudBorder: "rgba(217,119,6,0.42)",
      hudBg: "rgba(22,15,8,0.94)",
      previewGradient: "linear-gradient(155deg, #47280a 0%, #1a1007 55%, #0c2b3d 100%)",
    },
    checkUnlock: (p) => p.bestScore >= 24000 || p.highestMultiplier >= 6,
    getProgress: (p) => {
      const rMulti = p.highestMultiplier / 6;
      const rBest = p.bestScore / 24000;
      return rMulti >= rBest
        ? { ratio: Math.min(1, rMulti), label: `${Math.min(p.highestMultiplier, 6)}× / 6× max multi` }
        : { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 24000).toLocaleString()} / 24,000 best` };
    },
  },

  // =========================================================================
  // LEVEL 10 — OBSIDIAN APEX (Master Championship Table)
  // =========================================================================
  {
    id: "obsidian-apex",
    level: 10,
    difficulty: 5,
    name: "Obsidian Apex",
    subtitle: "Master Championship",
    description:
      "The ultimate gauntlet: blistering 1,030 gravity, razor 56px flippers, open outlanes, dual drop banks, a gravity vortex, and 5 bumpers (2 orbiting).",
    badge: "Lv. 10",
    unlockRequirementText: "Score 32,000+ best or unlock 8 other levels",
    gravity: 1030,
    airDamping: 0.02,
    maxSpeed: 1620,
    totalBalls: 3,
    maxMultiplier: 12,
    flipperLength: 56,
    bumperKickMin: 840,
    bumperKickMax: 1120,
    bumperPoints: 250,
    slingKick: 830,
    slingPoints: 100,
    dropTargetPoints: 280,
    rolloverLabels: ["M", "A", "X"],
    rolloverColors: ["#f43f5e", "#fde047", "#ffffff"],
    rolloverPoints: 150,
    rolloverClearBonus: 1250,
    hasRightDropBank: true,
    hasOutlanes: true,
    bumpers: [
      { x: 118, y: 196, r: 19, color: "#f43f5e", coreColor: "#fff1f2" },
      { x: 193, y: 176, r: 19, color: "#fde047", coreColor: "#ffffff" },
      { x: 268, y: 196, r: 19, color: "#f43f5e", coreColor: "#fff1f2" },
      {
        x: 279,
        y: 300,
        r: 17,
        color: "#fbbf24",
        coreColor: "#fefce8",
        orbit: { cx: 193, cy: 300, rx: 86, ry: 42, speed: 2.6, phase: 0 },
      },
      {
        x: 107,
        y: 300,
        r: 17,
        color: "#f43f5e",
        coreColor: "#fff1f2",
        orbit: { cx: 193, cy: 300, rx: 86, ry: 42, speed: 2.6, phase: Math.PI },
      },
    ],
    posts: [],
    baffles: [],
    vortex: {
      x: 193,
      y: 300,
      radius: 120,
      coreR: 18,
      strength: 460,
      swirl: -680,
      color: "#f43f5e",
    },
    traits: ["Vortex + 2 orbiters", "Razor 56px flippers", "Master • 12× multi"],
    palette: {
      bgTop: "#12060a",
      bgMid: "#0a0306",
      bgBot: "#030102",
      glowInner: "rgba(244, 63, 94, 0.22)",
      glowMid: "rgba(253, 224, 71, 0.08)",
      gridColor: "rgba(244, 63, 94, 0.1)",
      gridStyle: "apex",
      archOuter: "#f43f5e",
      archInner: "#fef08a",
      archGlow: "#e11d48",
      wallColor: "#9f1239",
      dividerColor: "#fbbf24",
      apronFill: "#110509",
      bezelFill: "#040102",
      drainGuideColor: "#4c0519",
      leftAccent: "#f43f5e",
      leftSoft: "#ffe4e6",
      rightAccent: "#fbbf24",
      rightSoft: "#fef9c3",
      flipperDark: "#4c0519",
      finColor: "#fda4af",
      targetColor: "#fde047",
      targetGlow: "#f43f5e",
      targetSoft: "#ffffff",
      targetBacking: "#e11d48",
      targetBackDim: "#4c0519",
      chevronColor: "#fbbf24",
      chevronSoft: "#ffffff",
      ballTrailRgba: "244, 63, 94",
      ballStyle: "obsidian",
      multiColors: ["#fda4af", "#fbbf24", "#f43f5e", "#fde047", "#ffffff"],
      frameGradient: "linear-gradient(to bottom, rgba(254,240,138,0.9), rgba(244,63,94,0.85), rgba(251,191,36,0.9))",
      frameShadow: "0 0 50px rgba(225,29,72,0.45), 0 18px 44px rgba(0,0,0,0.8)",
      hudAccent: "#fb7185",
      hudBorder: "rgba(244,63,94,0.45)",
      hudBg: "rgba(18,5,10,0.95)",
      previewGradient: "linear-gradient(155deg, #4c0519 0%, #120408 55%, #422006 100%)",
    },
    checkUnlock: (p) => {
      const otherUnlocked = p.unlockedIds.filter(
        (id) => id !== "neon-parlor" && id !== "obsidian-apex"
      ).length;
      return p.bestScore >= 32000 || otherUnlocked >= 8;
    },
    getProgress: (p) => {
      const otherUnlocked = p.unlockedIds.filter(
        (id) => id !== "neon-parlor" && id !== "obsidian-apex"
      ).length;
      const rOther = otherUnlocked / 8;
      const rBest = p.bestScore / 32000;
      return rOther >= rBest
        ? { ratio: Math.min(1, rOther), label: `${Math.min(otherUnlocked, 8)} / 8 levels unlocked` }
        : { ratio: Math.min(1, rBest), label: `${Math.min(p.bestScore, 32000).toLocaleString()} / 32,000 best` };
    },
  },
];

export const DEFAULT_TABLE_ID: PinballTableId = "neon-parlor";

export function getPinballTable(id: string | undefined | null): PinballTableDef {
  return PINBALL_TABLES.find((t) => t.id === id) ?? PINBALL_TABLES[0];
}

export function createDefaultProgress(legacyBest = 0): PinballProgress {
  const base: PinballProgress = {
    unlockedIds: ["neon-parlor"],
    selectedId: "neon-parlor",
    bestScore: Math.max(0, legacyBest),
    bestByTable: legacyBest > 0 ? { "neon-parlor": legacyBest } : {},
    totalScore: Math.max(0, legacyBest),
    highestMultiplier: 1,
    gamesPlayed: 0,
    dropBanksCleared: 0,
    rolloversCleared: 0,
  };
  return evaluatePinballUnlocks(base).progress;
}

export function evaluatePinballUnlocks(input: PinballProgress): {
  progress: PinballProgress;
  newlyUnlocked: PinballTableDef[];
} {
  const unlocked = new Set<PinballTableId>(["neon-parlor", ...input.unlockedIds]);
  const newlyUnlocked: PinballTableDef[] = [];

  let changed = true;
  while (changed) {
    changed = false;
    const snapshot: PinballProgress = {
      ...input,
      unlockedIds: Array.from(unlocked),
    };
    for (const table of PINBALL_TABLES) {
      if (!unlocked.has(table.id) && table.checkUnlock(snapshot)) {
        unlocked.add(table.id);
        newlyUnlocked.push(table);
        changed = true;
      }
    }
  }

  const selectedId = unlocked.has(input.selectedId) ? input.selectedId : "neon-parlor";
  return {
    progress: {
      ...input,
      unlockedIds: Array.from(unlocked),
      selectedId,
    },
    newlyUnlocked,
  };
}

export function loadPinballProgress(legacyBest = 0): PinballProgress {
  if (typeof window === "undefined") return createDefaultProgress(legacyBest);
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) {
      return createDefaultProgress(legacyBest);
    }
    const parsed = JSON.parse(raw) as Partial<PinballProgress>;
    const merged: PinballProgress = {
      unlockedIds: Array.isArray(parsed.unlockedIds)
        ? parsed.unlockedIds.filter((id): id is PinballTableId =>
            PINBALL_TABLES.some((t) => t.id === id)
          )
        : ["neon-parlor"],
      selectedId:
        typeof parsed.selectedId === "string" &&
        PINBALL_TABLES.some((t) => t.id === parsed.selectedId)
          ? (parsed.selectedId as PinballTableId)
          : "neon-parlor",
      bestScore: Math.max(
        legacyBest,
        typeof parsed.bestScore === "number" ? parsed.bestScore : 0
      ),
      bestByTable:
        parsed.bestByTable && typeof parsed.bestByTable === "object"
          ? { ...parsed.bestByTable }
          : {},
      totalScore: Math.max(
        legacyBest,
        typeof parsed.totalScore === "number" ? parsed.totalScore : 0
      ),
      highestMultiplier: Math.max(
        1,
        typeof parsed.highestMultiplier === "number" ? parsed.highestMultiplier : 1
      ),
      gamesPlayed:
        typeof parsed.gamesPlayed === "number" ? Math.max(0, parsed.gamesPlayed) : 0,
      dropBanksCleared:
        typeof parsed.dropBanksCleared === "number"
          ? Math.max(0, parsed.dropBanksCleared)
          : 0,
      rolloversCleared:
        typeof parsed.rolloversCleared === "number"
          ? Math.max(0, parsed.rolloversCleared)
          : 0,
    };
    return evaluatePinballUnlocks(merged).progress;
  } catch {
    return createDefaultProgress(legacyBest);
  }
}

export function savePinballProgress(progress: PinballProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}
