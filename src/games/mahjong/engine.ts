import { createRng, randomSeed, shuffleArray } from "@/lib/game-engine/rng";
import {
  makeEvent,
  type GameEngine,
  type GameEvent,
  type GameResult,
  type SeatConfig,
  type ValidationResult,
} from "@/lib/game-engine/types";
import {
  createTileSet,
  evaluateWinningHand,
  isNumberedSuit,
  sortTiles,
  tileLabel,
  windName,
} from "./handEval";
import type {
  MahjongAction,
  MahjongClaimAction,
  MahjongConfig,
  MahjongMeld,
  MahjongPlayerState,
  MahjongPlayerView,
  MahjongState,
  MahjongTile,
  MahjongView,
  WinningSummary,
} from "./types";

const CLAIM_PRIORITY: Record<MahjongClaimAction["type"], number> = {
  claim_hu: 4,
  claim_kong: 3,
  claim_pung: 2,
  claim_chow: 1,
  claim_pass: 0,
};

function computePoints(totalFaan: number): number {
  return Math.min(512, 8 * Math.pow(2, totalFaan));
}

function normalizeConfig(config?: Partial<MahjongConfig>): MahjongConfig {
  const raw = Number(config?.minFaan ?? 0);
  const minFaan: 0 | 1 | 3 = raw === 3 ? 3 : raw === 1 ? 1 : 0;
  return { minFaan };
}

function playerName(state: MahjongState, playerId: string): string {
  return state.players.find((p) => p.id === playerId)?.name ?? "Player";
}

function cloneState(state: MahjongState): MahjongState {
  const playerStates: Record<string, MahjongPlayerState> = {};
  for (const id of state.seatOrder) {
    const ps = state.playerStates[id];
    playerStates[id] = {
      ...ps,
      hand: [...ps.hand],
      melds: ps.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
      discards: [...ps.discards],
    };
  }
  return {
    ...state,
    playerStates,
    wall: [...state.wall],
    pendingClaimers: [...state.pendingClaimers],
    claimChoices: { ...state.claimChoices },
    scores: { ...state.scores },
  };
}

function getClaimActionsForPlayer(
  state: MahjongState,
  playerId: string,
  discardTile: MahjongTile,
  discarderId: string
): MahjongClaimAction[] {
  const ps = state.playerStates[playerId];
  if (!ps || playerId === discarderId) return [];

  const actions: MahjongClaimAction[] = [];

  // Hu
  const evalWin = evaluateWinningHand({
    concealed: [...ps.hand, discardTile],
    melds: ps.melds,
    selfDraw: false,
    seatWind: ps.seatWind,
    prevalentWind: state.prevalentWind,
    isLastTile: state.wall.length === 0,
  });
  if (evalWin.isWin && evalWin.totalFaan >= state.config.minFaan) {
    actions.push({ type: "claim_hu" });
  }

  // Count matching tiles in hand
  const matching = ps.hand.filter((t) => t.kind === discardTile.kind);
  if (matching.length >= 3 && state.wall.length > 0) {
    actions.push({ type: "claim_kong" });
  }
  if (matching.length >= 2) {
    actions.push({ type: "claim_pung" });
  }

  // Chow (only from the player immediately to your left, i.e. discarder -> next counterclockwise)
  const discarderIdx = state.seatOrder.indexOf(discarderId);
  const nextId = state.seatOrder[(discarderIdx + 1) % state.seatOrder.length];
  if (playerId === nextId && isNumberedSuit(discardTile.suit)) {
    const sorted = sortTiles(ps.hand);
    const firstByValue = new Map<number, MahjongTile>();
    for (const t of sorted) {
      if (t.suit === discardTile.suit && !firstByValue.has(t.value)) {
        firstByValue.set(t.value, t);
      }
    }
    const v = discardTile.value;
    const offsets: readonly [number, number][] = [
      [-2, -1],
      [-1, 1],
      [1, 2],
    ];
    for (const [da, db] of offsets) {
      const a = firstByValue.get(v + da);
      const b = firstByValue.get(v + db);
      if (a && b) {
        actions.push({ type: "claim_chow", tileIds: [a.id, b.id] });
      }
    }
  }

  return actions;
}

function autoDraw(
  state: MahjongState,
  targetPlayerId: string,
  events: GameEvent[]
): void {
  if (state.wall.length === 0) {
    state.phase = "finished";
    state.winnerId = null;
    state.winningSummary = null;
    state.lastDrawnTileId = null;
    state.pendingClaimers = [];
    state.claimChoices = {};
    const result: GameResult = {
      winners: [],
      isDraw: true,
      scores: { ...state.scores },
      summary: "Exhaustive draw — the wall is empty.",
    };
    state.result = result;
    events.push(
      makeEvent("game_over", {
        message: "Exhaustive draw — the wall is empty.",
      })
    );
    return;
  }

  const drawn = state.wall.pop();
  if (!drawn) return;

  const ps = state.playerStates[targetPlayerId];
  ps.hand.push(drawn);
  state.currentTurnId = targetPlayerId;
  state.phase = "discard";
  state.lastDrawnTileId = drawn.id;
  state.pendingClaimers = [];
  state.claimChoices = {};
  state.turnNumber += 1;

  events.push(
    makeEvent("tile_draw", {
      actorId: targetPlayerId,
      message: `${playerName(state, targetPlayerId)} drew a tile.`,
    })
  );
}

function finalizeWin(
  state: MahjongState,
  winnerId: string,
  selfDraw: boolean,
  fromPlayerId: string | null,
  winningTile: MahjongTile | null,
  events: GameEvent[]
): void {
  const ps = state.playerStates[winnerId];
  const concealedForEval = [...ps.hand];

  const evalRes = evaluateWinningHand({
    concealed: concealedForEval,
    melds: ps.melds,
    selfDraw,
    seatWind: ps.seatWind,
    prevalentWind: state.prevalentWind,
    isLastTile: state.wall.length === 0,
  });

  const points = computePoints(evalRes.totalFaan);
  state.scores[winnerId] = (state.scores[winnerId] ?? 0) + points;

  const summary: WinningSummary = {
    winnerId,
    selfDraw,
    fromPlayerId,
    winningTile,
    concealed: sortTiles(concealedForEval),
    melds: ps.melds.map((m) => ({ ...m, tiles: sortTiles(m.tiles) })),
    totalFaan: evalRes.totalFaan,
    breakdown: evalRes.breakdown,
    points,
  };

  state.winnerId = winnerId;
  state.winningSummary = summary;
  state.phase = "finished";
  state.pendingClaimers = [];
  state.claimChoices = {};
  state.lastDrawnTileId = null;
  state.lastClaim = {
    playerId: winnerId,
    playerName: playerName(state, winnerId),
    type: "hu",
    tiles: winningTile ? [winningTile] : [],
    turnNumber: state.turnNumber,
  };

  const wName = playerName(state, winnerId);
  const viaText = selfDraw
    ? "by self-draw"
    : `off ${fromPlayerId ? playerName(state, fromPlayerId) : "a discard"}`;
  const summaryText = `${wName} declared Hu ${viaText}! ${evalRes.totalFaan} Faan (${points} pts).`;

  state.result = {
    winners: [winnerId],
    isDraw: false,
    scores: { ...state.scores },
    summary: summaryText,
    details: {
      totalFaan: evalRes.totalFaan,
      points,
      selfDraw,
      breakdown: evalRes.breakdown,
    },
  };

  events.push(
    makeEvent("game_over", {
      actorId: winnerId,
      targetId: fromPlayerId,
      message: summaryText,
      payload: { totalFaan: evalRes.totalFaan, points, selfDraw },
    })
  );
}

function removeLastDiscardFromRiver(
  state: MahjongState,
  discarderId: string,
  tileId: string
): void {
  const discards = state.playerStates[discarderId].discards;
  for (let i = discards.length - 1; i >= 0; i--) {
    if (discards[i].id === tileId) {
      discards.splice(i, 1);
      return;
    }
  }
}

function actionsEqual(a: MahjongAction, b: MahjongAction): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case "discard":
      return b.type === "discard" && a.tileId === b.tileId;
    case "concealed_kong":
      return b.type === "concealed_kong" && a.kind === b.kind;
    case "add_kong":
      return b.type === "add_kong" && a.tileId === b.tileId;
    case "claim_chow": {
      if (b.type !== "claim_chow") return false;
      const [a0, a1] = a.tileIds;
      const [b0, b1] = b.tileIds;
      return (a0 === b0 && a1 === b1) || (a0 === b1 && a1 === b0);
    }
    case "self_hu":
    case "claim_pass":
    case "claim_hu":
    case "claim_kong":
    case "claim_pung":
      return true;
  }
}

function getActivePlayerIds(state: MahjongState): string[] {
  if (state.phase === "finished") return [];
  if (state.phase === "discard") return [state.currentTurnId];
  return state.pendingClaimers.filter((id) => !state.claimChoices[id]);
}

function getLegalActions(state: MahjongState, playerId: string): MahjongAction[] {
  if (state.phase === "finished") return [];

  const ps = state.playerStates[playerId];
  if (!ps) return [];

  if (state.phase === "discard") {
    if (state.currentTurnId !== playerId) return [];
    const actions: MahjongAction[] = [];

    // Self-draw Hu
    const evalWin = evaluateWinningHand({
      concealed: ps.hand,
      melds: ps.melds,
      selfDraw: true,
      seatWind: ps.seatWind,
      prevalentWind: state.prevalentWind,
      isLastTile: state.wall.length === 0,
    });
    if (evalWin.isWin && evalWin.totalFaan >= state.config.minFaan) {
      actions.push({ type: "self_hu" });
    }

    const sorted = sortTiles(ps.hand);

    if (state.wall.length > 0) {
      // Concealed Kong (4 of a kind in hand)
      const kindCounts = new Map<string, number>();
      for (const t of sorted) {
        kindCounts.set(t.kind, (kindCounts.get(t.kind) ?? 0) + 1);
      }
      for (const [kind, count] of kindCounts.entries()) {
        if (count === 4) {
          actions.push({ type: "concealed_kong", kind });
        }
      }

      // Add Kong (1 matching tile in hand for an existing open pung)
      for (const meld of ps.melds) {
        if (!meld.concealed && meld.type === "pung" && meld.tiles.length > 0) {
          const match = sorted.find((t) => t.kind === meld.tiles[0].kind);
          if (match) {
            actions.push({ type: "add_kong", tileId: match.id });
          }
        }
      }
    }

    // Discard any tile in hand
    for (const tile of sorted) {
      actions.push({ type: "discard", tileId: tile.id });
    }

    return actions;
  }

  // Claim phase
  if (
    !state.lastDiscard ||
    !state.pendingClaimers.includes(playerId) ||
    state.claimChoices[playerId]
  ) {
    return [];
  }

  const claimOpts = getClaimActionsForPlayer(
    state,
    playerId,
    state.lastDiscard.tile,
    state.lastDiscard.playerId
  );
  return [...claimOpts, { type: "claim_pass" }];
}

function buildStatusText(state: MahjongState, viewerId: string | null): string {
  if (state.phase === "finished") {
    return state.result?.summary ?? "Hand complete.";
  }

  if (state.phase === "claim" && state.lastDiscard) {
    const discName =
      viewerId === state.lastDiscard.playerId
        ? "You"
        : playerName(state, state.lastDiscard.playerId);
    const label = tileLabel(state.lastDiscard.tile);
    if (
      viewerId &&
      state.pendingClaimers.includes(viewerId) &&
      !state.claimChoices[viewerId]
    ) {
      return `${discName} discarded ${label} — claim or pass.`;
    }
    return `${discName} discarded ${label} — waiting for claims…`;
  }

  if (viewerId === state.currentTurnId) {
    return "Your turn — choose a tile to discard.";
  }
  const activeName = playerName(state, state.currentTurnId);
  const ps = state.playerStates[state.currentTurnId];
  return `${activeName} (${windName(ps?.seatWind ?? 1)}) is thinking…`;
}

export const engine: GameEngine<
  MahjongState,
  MahjongView,
  MahjongAction,
  MahjongConfig
> = {
  slug: "mahjong",

  createInitialState(
    players: SeatConfig[],
    config?: Partial<MahjongConfig>,
    seed?: string
  ) {
    const orderedPlayers = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const resolvedConfig = normalizeConfig(config);
    const resolvedSeed = seed ?? randomSeed();
    const rng = createRng(resolvedSeed);

    const wall = shuffleArray(createTileSet(), rng);
    const seatOrder = orderedPlayers.map((p) => p.id);
    const playerStates: Record<string, MahjongPlayerState> = {};
    const scores: Record<string, number> = {};

    for (let i = 0; i < seatOrder.length; i++) {
      const id = seatOrder[i];
      const dealCount = i === 0 ? 14 : 13;
      const hand: MahjongTile[] = [];
      for (let c = 0; c < dealCount; c++) {
        const tile = wall.pop();
        if (tile) hand.push(tile);
      }
      playerStates[id] = {
        id,
        seatWind: (i % 4) + 1, // 1=East, 2=South, 3=West, 4=North
        hand,
        melds: [],
        discards: [],
      };
      scores[id] = 0;
    }

    const eastId = seatOrder[0];
    const eastHand = playerStates[eastId].hand;
    const lastDrawnTileId = eastHand[eastHand.length - 1]?.id ?? null;

    const state: MahjongState = {
      seed: resolvedSeed,
      config: resolvedConfig,
      players: orderedPlayers,
      playerStates,
      seatOrder,
      wall,
      prevalentWind: 1, // East
      phase: "discard",
      currentTurnId: eastId,
      turnNumber: 1,
      lastDiscard: null,
      lastDrawnTileId,
      lastClaim: null,
      pendingClaimers: [],
      claimChoices: {},
      winnerId: null,
      winningSummary: null,
      scores,
      result: null,
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        message: `Hong Kong Mahjong started. ${orderedPlayers[0]?.name ?? "East"} (East) deals 14 tiles and goes first.`,
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds,

  getLegalActions,

  validateAction(
    state: MahjongState,
    playerId: string,
    action: MahjongAction
  ): ValidationResult {
    const legal = getLegalActions(state, playerId);
    const ok = legal.some((candidate) => actionsEqual(candidate, action));
    if (!ok) {
      return { valid: false, reason: "That move is not legal right now." };
    }
    return { valid: true };
  },

  applyAction(state: MahjongState, playerId: string, action: MahjongAction) {
    const next = cloneState(state);
    const events: GameEvent[] = [];
    const ps = next.playerStates[playerId];

    switch (action.type) {
      case "discard": {
        const idx = ps.hand.findIndex((t) => t.id === action.tileId);
        if (idx < 0) return { state, events };
        const [tile] = ps.hand.splice(idx, 1);
        ps.discards.push(tile);
        next.lastDiscard = { tile, playerId };
        next.lastDrawnTileId = null;

        events.push(
          makeEvent("tile_discard", {
            actorId: playerId,
            message: `${playerName(next, playerId)} discarded ${tileLabel(tile)}.`,
            payload: { kind: tile.kind },
          })
        );

        // Determine eligible claimers in counterclockwise priority order
        const discarderIdx = next.seatOrder.indexOf(playerId);
        const claimers: string[] = [];
        for (let offset = 1; offset < next.seatOrder.length; offset++) {
          const otherId = next.seatOrder[(discarderIdx + offset) % next.seatOrder.length];
          const opts = getClaimActionsForPlayer(next, otherId, tile, playerId);
          if (opts.length > 0) {
            claimers.push(otherId);
          }
        }

        if (claimers.length > 0) {
          next.phase = "claim";
          next.pendingClaimers = claimers;
          next.claimChoices = {};
        } else {
          const nextId = next.seatOrder[(discarderIdx + 1) % next.seatOrder.length];
          autoDraw(next, nextId, events);
        }
        return { state: next, events };
      }

      case "self_hu": {
        const winTile =
          (next.lastDrawnTileId
            ? ps.hand.find((t) => t.id === next.lastDrawnTileId)
            : undefined) ??
          ps.hand[ps.hand.length - 1] ??
          null;
        finalizeWin(next, playerId, true, null, winTile, events);
        return { state: next, events };
      }

      case "concealed_kong": {
        const matching: MahjongTile[] = [];
        ps.hand = ps.hand.filter((t) => {
          if (t.kind === action.kind && matching.length < 4) {
            matching.push(t);
            return false;
          }
          return true;
        });
        const meld: MahjongMeld = {
          type: "kong",
          tiles: sortTiles(matching),
          concealed: true,
        };
        ps.melds.push(meld);
        next.lastClaim = {
          playerId,
          playerName: playerName(next, playerId),
          type: "kong",
          tiles: meld.tiles,
          turnNumber: next.turnNumber,
        };
        events.push(
          makeEvent("tile_meld", {
            actorId: playerId,
            message: `${playerName(next, playerId)} declared a Concealed Kong!`,
          })
        );
        autoDraw(next, playerId, events);
        return { state: next, events };
      }

      case "add_kong": {
        const tIdx = ps.hand.findIndex((t) => t.id === action.tileId);
        if (tIdx < 0) return { state, events };
        const [tile] = ps.hand.splice(tIdx, 1);
        const targetMeld = ps.melds.find(
          (m) => !m.concealed && m.type === "pung" && m.tiles[0]?.kind === tile.kind
        );
        if (targetMeld) {
          targetMeld.type = "kong";
          targetMeld.tiles = sortTiles([...targetMeld.tiles, tile]);
          next.lastClaim = {
            playerId,
            playerName: playerName(next, playerId),
            type: "kong",
            tiles: targetMeld.tiles,
            turnNumber: next.turnNumber,
          };
        }
        events.push(
          makeEvent("tile_meld", {
            actorId: playerId,
            message: `${playerName(next, playerId)} promoted a Pung to Kong (${tileLabel(tile)})!`,
          })
        );
        autoDraw(next, playerId, events);
        return { state: next, events };
      }

      case "claim_pass":
      case "claim_hu":
      case "claim_kong":
      case "claim_pung":
      case "claim_chow": {
        if (!next.lastDiscard) return { state, events };
        next.claimChoices[playerId] = action;

        // Wait until all pending claimers have submitted
        const allSubmitted = next.pendingClaimers.every(
          (id) => next.claimChoices[id] !== undefined
        );
        if (!allSubmitted) {
          return { state: next, events };
        }

        const { tile: claimedTile, playerId: discarderId } = next.lastDiscard;
        const discarderIdx = next.seatOrder.indexOf(discarderId);

        // Pick highest priority claim; pendingClaimers is already ordered closest counterclockwise
        let winningClaimerId: string | null = null;
        let winningChoice: MahjongClaimAction | null = null;
        let bestPriority = 0;

        for (const cid of next.pendingClaimers) {
          const choice = next.claimChoices[cid];
          if (!choice) continue;
          const prio = CLAIM_PRIORITY[choice.type];
          if (prio > bestPriority) {
            bestPriority = prio;
            winningClaimerId = cid;
            winningChoice = choice;
          }
        }

        if (!winningClaimerId || !winningChoice || bestPriority === 0) {
          next.pendingClaimers = [];
          next.claimChoices = {};
          const nextId = next.seatOrder[(discarderIdx + 1) % next.seatOrder.length];
          autoDraw(next, nextId, events);
          return { state: next, events };
        }

        const claimerPs = next.playerStates[winningClaimerId];
        removeLastDiscardFromRiver(next, discarderId, claimedTile.id);

        if (winningChoice.type === "claim_hu") {
          claimerPs.hand.push(claimedTile);
          finalizeWin(next, winningClaimerId, false, discarderId, claimedTile, events);
          return { state: next, events };
        }

        if (winningChoice.type === "claim_pung") {
          const taken: MahjongTile[] = [];
          claimerPs.hand = claimerPs.hand.filter((t) => {
            if (t.kind === claimedTile.kind && taken.length < 2) {
              taken.push(t);
              return false;
            }
            return true;
          });
          const meldTiles = sortTiles([...taken, claimedTile]);
          claimerPs.melds.push({
            type: "pung",
            tiles: meldTiles,
            concealed: false,
            fromPlayerId: discarderId,
          });
          next.lastDiscard = null;
          next.lastDrawnTileId = null;
          next.pendingClaimers = [];
          next.claimChoices = {};
          next.currentTurnId = winningClaimerId;
          next.phase = "discard";
          next.turnNumber += 1;
          next.lastClaim = {
            playerId: winningClaimerId,
            playerName: playerName(next, winningClaimerId),
            type: "pung",
            tiles: meldTiles,
            turnNumber: next.turnNumber,
          };
          events.push(
            makeEvent("tile_claim", {
              actorId: winningClaimerId,
              targetId: discarderId,
              message: `${playerName(next, winningClaimerId)} called Pung on ${tileLabel(claimedTile)}!`,
            })
          );
          return { state: next, events };
        }

        if (winningChoice.type === "claim_chow") {
          const wanted = new Set<string>(winningChoice.tileIds);
          const taken: MahjongTile[] = [];
          claimerPs.hand = claimerPs.hand.filter((t) => {
            if (wanted.has(t.id)) {
              taken.push(t);
              wanted.delete(t.id);
              return false;
            }
            return true;
          });
          const meldTiles = sortTiles([...taken, claimedTile]);
          claimerPs.melds.push({
            type: "chow",
            tiles: meldTiles,
            concealed: false,
            fromPlayerId: discarderId,
          });
          next.lastDiscard = null;
          next.lastDrawnTileId = null;
          next.pendingClaimers = [];
          next.claimChoices = {};
          next.currentTurnId = winningClaimerId;
          next.phase = "discard";
          next.turnNumber += 1;
          next.lastClaim = {
            playerId: winningClaimerId,
            playerName: playerName(next, winningClaimerId),
            type: "chow",
            tiles: meldTiles,
            turnNumber: next.turnNumber,
          };
          events.push(
            makeEvent("tile_claim", {
              actorId: winningClaimerId,
              targetId: discarderId,
              message: `${playerName(next, winningClaimerId)} called Chow on ${tileLabel(claimedTile)}!`,
            })
          );
          return { state: next, events };
        }

        if (winningChoice.type === "claim_kong") {
          const taken: MahjongTile[] = [];
          claimerPs.hand = claimerPs.hand.filter((t) => {
            if (t.kind === claimedTile.kind && taken.length < 3) {
              taken.push(t);
              return false;
            }
            return true;
          });
          const meldTiles = sortTiles([...taken, claimedTile]);
          claimerPs.melds.push({
            type: "kong",
            tiles: meldTiles,
            concealed: false,
            fromPlayerId: discarderId,
          });
          next.lastDiscard = null;
          next.pendingClaimers = [];
          next.claimChoices = {};
          next.lastClaim = {
            playerId: winningClaimerId,
            playerName: playerName(next, winningClaimerId),
            type: "kong",
            tiles: meldTiles,
            turnNumber: next.turnNumber + 1,
          };
          events.push(
            makeEvent("tile_claim", {
              actorId: winningClaimerId,
              targetId: discarderId,
              message: `${playerName(next, winningClaimerId)} called Kong on ${tileLabel(claimedTile)}!`,
            })
          );
          autoDraw(next, winningClaimerId, events);
          return { state: next, events };
        }

        return { state: next, events };
      }
    }
  },

  sanitizeState(state: MahjongState, viewerId: string | null): MahjongView {
    const playerViews: Record<string, MahjongPlayerView> = {};
    const revealAll = state.phase === "finished";

    for (const id of state.seatOrder) {
      const ps = state.playerStates[id];
      const isViewer = viewerId === id;
      const sanitizedMelds: MahjongMeld[] = ps.melds.map((meld) => {
        if (meld.concealed && !isViewer && !revealAll) {
          return {
            ...meld,
            tiles: meld.tiles.map((t) => ({
              id: t.id,
              suit: "dragon",
              value: 3,
              kind: "hidden",
            })),
          };
        }
        return meld;
      });

      playerViews[id] = {
        id,
        seatWind: ps.seatWind,
        handCount: ps.hand.length,
        melds: sanitizedMelds,
        discards: ps.discards,
        isDealer: ps.seatWind === 1,
        isPendingClaimer: state.pendingClaimers.includes(id),
        hasSubmittedClaim: state.claimChoices[id] !== undefined,
      };
    }

    const viewerPs = viewerId ? state.playerStates[viewerId] : undefined;
    const myHand = viewerPs ? sortTiles(viewerPs.hand) : [];
    const showLastDrawn =
      viewerId !== null &&
      viewerId === state.currentTurnId &&
      state.phase === "discard" &&
      state.lastDrawnTileId !== null &&
      myHand.some((t) => t.id === state.lastDrawnTileId);

    const lastClaimSanitized =
      state.lastClaim &&
      state.lastClaim.type === "kong" &&
      state.lastClaim.playerId !== viewerId &&
      !revealAll &&
      state.playerStates[state.lastClaim.playerId]?.melds.some(
        (m) => m.concealed && m.tiles[0]?.id === state.lastClaim?.tiles[0]?.id
      )
        ? { ...state.lastClaim, tiles: [] }
        : state.lastClaim;

    return {
      slug: "mahjong",
      players: state.players,
      currentPlayerIds: getActivePlayerIds(state),
      statusText: buildStatusText(state, viewerId),
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores: { ...state.scores },
      config: state.config,
      seatOrder: state.seatOrder,
      playerViews,
      myHand,
      lastDrawnTileId: showLastDrawn ? state.lastDrawnTileId : null,
      wallCount: state.wall.length,
      prevalentWind: state.prevalentWind,
      currentTurnId: state.currentTurnId,
      lastDiscard: state.lastDiscard,
      lastClaim: lastClaimSanitized,
      pendingClaimers: state.pendingClaimers,
      viewerClaimSubmitted:
        viewerId !== null && state.claimChoices[viewerId] !== undefined,
      winningSummary: state.winningSummary,
    };
  },

  getResult(state: MahjongState): GameResult | null {
    return state.result;
  },
};
