import {
  RANK_ORDER_ACE_LOW,
  cardLabel,
  createDeck,
  isRedSuit,
  type Card,
} from "@/lib/game-engine/cards";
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
  FOUNDATION_COUNT,
  FOUNDATION_SUITS,
  MAX_UNDO_HISTORY,
  TABLEAU_COLUMNS,
  type SolitaireAction,
  type SolitaireConfig,
  type SolitaireDrawCount,
  type SolitaireSnapshot,
  type SolitaireState,
  type SolitaireView,
  type TableauCard,
  type TableauCardView,
} from "./types";

const SCORE_WASTE_TO_TABLEAU = 5;
const SCORE_TO_FOUNDATION = 10;
const SCORE_FLIP_TABLEAU = 5;
const SCORE_FOUNDATION_TO_TABLEAU = -15;
const CARDS_PER_FOUNDATION = 13;
const TOTAL_CARDS = FOUNDATION_COUNT * CARDS_PER_FOUNDATION;

function normalizeDrawCount(raw: unknown): SolitaireDrawCount {
  return Number(raw) === 3 ? 3 : 1;
}

function normalizePlayers(players: SeatConfig[]): SeatConfig[] {
  if (players.length > 0) {
    return [players[0]];
  }
  return [
    {
      id: "p_0",
      name: "You",
      seatIndex: 0,
      avatarColor: "#047857",
      isAI: false,
    },
  ];
}

function isValidIndex(value: unknown, length: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value < length
  );
}

function cloneTableau(tableau: readonly (readonly TableauCard[])[]): TableauCard[][] {
  return tableau.map((col) => col.map((entry) => ({ card: entry.card, faceUp: entry.faceUp })));
}

function clonePiles(piles: readonly (readonly Card[])[]): Card[][] {
  return piles.map((pile) => [...pile]);
}

function takeSnapshot(state: SolitaireState): SolitaireSnapshot {
  return {
    tableau: cloneTableau(state.tableau),
    foundations: clonePiles(state.foundations),
    stock: [...state.stock],
    waste: [...state.waste],
    score: state.score,
    moves: state.moves,
    recycles: state.recycles,
    statusText: state.statusText,
  };
}

function countFoundationCards(foundations: readonly (readonly Card[])[]): number {
  let total = 0;
  for (const pile of foundations) {
    total += pile.length;
  }
  return total;
}

export function canPlaceOnFoundation(
  card: Card,
  foundation: readonly Card[],
  foundationIndex: number
): boolean {
  if (foundationIndex < 0 || foundationIndex >= FOUNDATION_COUNT) {
    return false;
  }
  if (card.suit !== FOUNDATION_SUITS[foundationIndex]) {
    return false;
  }
  return RANK_ORDER_ACE_LOW[card.rank] === foundation.length + 1;
}

export function canPlaceOnTableau(
  card: Card,
  column: readonly TableauCardView[]
): boolean {
  if (column.length === 0) {
    return card.rank === "K";
  }
  const top = column[column.length - 1];
  if (!top.faceUp || !top.card) {
    return false;
  }
  return (
    isRedSuit(card.suit) !== isRedSuit(top.card.suit) &&
    RANK_ORDER_ACE_LOW[card.rank] === RANK_ORDER_ACE_LOW[top.card.rank] - 1
  );
}

function isValidFaceUpRun(column: readonly TableauCard[], startIndex: number): boolean {
  if (startIndex < 0 || startIndex >= column.length) {
    return false;
  }
  for (let i = startIndex; i < column.length; i++) {
    if (!column[i].faceUp) {
      return false;
    }
    if (i > startIndex) {
      const prev = column[i - 1].card;
      const curr = column[i].card;
      if (
        isRedSuit(prev.suit) === isRedSuit(curr.suit) ||
        RANK_ORDER_ACE_LOW[curr.rank] !== RANK_ORDER_ACE_LOW[prev.rank] - 1
      ) {
        return false;
      }
    }
  }
  return true;
}

function isAutoCompleteReady(state: SolitaireState): boolean {
  if (state.phase !== "playing" || state.result !== null) {
    return false;
  }
  if (countFoundationCards(state.foundations) >= TOTAL_CARDS) {
    return false;
  }
  const allTableauFaceUp = state.tableau.every((col) =>
    col.every((entry) => entry.faceUp)
  );
  if (!allTableauFaceUp) {
    return false;
  }
  return (
    (state.stock.length === 0 && state.waste.length === 0) ||
    state.config.drawCount === 1
  );
}

function adjustScore(score: number, delta: number): number {
  return Math.max(0, score + delta);
}

function formatPlayingStatus(drawCount: SolitaireDrawCount, autoReady: boolean): string {
  if (autoReady) {
    return "All cards revealed — Auto-Complete ready!";
  }
  return `Draw ${drawCount} • Build all four suit foundations Ace to King.`;
}

function buildWinResult(
  player: SeatConfig,
  score: number,
  moves: number,
  recycles: number,
  drawCount: SolitaireDrawCount
): GameResult {
  return {
    winners: [player.id],
    isDraw: false,
    scores: { [player.id]: score },
    summary: `${player.name} cleared the deck in ${moves} ${moves === 1 ? "move" : "moves"} (${score} pts)!`,
    details: {
      moves,
      score,
      recycles,
      drawCount,
    },
  };
}

function finalizeState(
  state: SolitaireState,
  player: SeatConfig,
  tableau: TableauCard[][],
  foundations: Card[][],
  stock: Card[],
  waste: Card[],
  score: number,
  moves: number,
  recycles: number,
  history: SolitaireSnapshot[],
  events: GameEvent[]
): { state: SolitaireState; events: GameEvent[] } {
  const won = foundations.every((pile) => pile.length === CARDS_PER_FOUNDATION);
  const nextTurn = state.turnNumber + 1;

  if (won) {
    const result = buildWinResult(
      player,
      score,
      moves,
      recycles,
      state.config.drawCount
    );
    events.push(
      makeEvent("game_over", {
        actorId: player.id,
        message: result.summary,
        payload: { score, moves },
      })
    );
    return {
      state: {
        ...state,
        phase: "finished",
        tableau,
        foundations,
        stock,
        waste,
        score,
        moves,
        recycles,
        turnNumber: nextTurn,
        statusText: result.summary,
        result,
        history,
      },
      events,
    };
  }

  const candidate: SolitaireState = {
    ...state,
    phase: "playing",
    tableau,
    foundations,
    stock,
    waste,
    score,
    moves,
    recycles,
    turnNumber: nextTurn,
    result: null,
    history,
  };
  const autoReady = isAutoCompleteReady(candidate);
  candidate.statusText = formatPlayingStatus(state.config.drawCount, autoReady);

  return { state: candidate, events };
}

function maybeFlipTopTableau(
  column: TableauCard[],
  playerId: string,
  colIndex: number,
  events: GameEvent[]
): number {
  if (column.length === 0) {
    return 0;
  }
  const top = column[column.length - 1];
  if (top.faceUp) {
    return 0;
  }
  top.faceUp = true;
  events.push(
    makeEvent("card_flip", {
      actorId: playerId,
      message: `Revealed ${cardLabel(top.card)}.`,
      payload: { col: colIndex, card: top.card.id },
    })
  );
  return SCORE_FLIP_TABLEAU;
}

export function getBestHint(
  view: SolitaireView,
  legal: SolitaireAction[]
): SolitaireAction | null {
  if (view.phase !== "playing" || legal.length === 0) {
    return null;
  }

  const wasteTop =
    view.wasteVisible.length > 0
      ? view.wasteVisible[view.wasteVisible.length - 1]
      : null;

  let bestAction: SolitaireAction | null = null;
  let bestScore = 0;

  for (const action of legal) {
    let score = -Infinity;

    switch (action.type) {
      case "auto_complete": {
        score = 1000;
        break;
      }
      case "tableau_to_foundation": {
        const col = view.tableau[action.fromCol];
        const top = col?.[col.length - 1];
        const card = top?.card;
        if (!card) break;
        const rank = RANK_ORDER_ACE_LOW[card.rank];
        const revealsFaceDown =
          col.length >= 2 && !col[col.length - 2].faceUp;
        if (rank <= 2) {
          score = 920 - rank + (revealsFaceDown ? 25 : 0);
        } else {
          score = 810 - rank + (revealsFaceDown ? 35 : 0);
        }
        break;
      }
      case "waste_to_foundation": {
        if (!wasteTop) break;
        const rank = RANK_ORDER_ACE_LOW[wasteTop.rank];
        score = (rank <= 2 ? 900 : 790) - rank;
        break;
      }
      case "tableau_to_tableau": {
        const fromCol = view.tableau[action.fromCol];
        const toCol = view.tableau[action.toCol];
        const moving = fromCol?.[action.cardIndex]?.card;
        if (!fromCol || !toCol || !moving) break;

        if (action.cardIndex === 0) {
          if (moving.rank === "K" && toCol.length === 0) {
            // Avoid shuffling a King back and forth between empty columns
            score = -1000;
          } else if (toCol.length > 0) {
            // Frees an entire empty column for a King
            score = 610 + RANK_ORDER_ACE_LOW[moving.rank];
          }
          break;
        }

        const underneath = fromCol[action.cardIndex - 1];
        if (!underneath.faceUp) {
          // Reveals a hidden tableau card — highest non-foundation priority
          let hiddenCount = 0;
          for (let i = 0; i < action.cardIndex; i++) {
            if (!fromCol[i].faceUp) hiddenCount++;
          }
          score = 720 + hiddenCount * 6 + (moving.rank === "K" ? 12 : 0);
          break;
        }

        // Splitting an already face-up run: only worthwhile if it exposes a card
        // that can immediately climb onto its foundation
        if (underneath.card) {
          const exposed = underneath.card;
          const fi = FOUNDATION_SUITS.indexOf(exposed.suit);
          if (fi !== -1 && canPlaceOnFoundation(exposed, view.foundations[fi], fi)) {
            score = 660;
          } else {
            score = -500;
          }
        }
        break;
      }
      case "waste_to_tableau": {
        if (!wasteTop) break;
        const toCol = view.tableau[action.toCol];
        if (!toCol) break;
        if (wasteTop.rank === "K" && toCol.length === 0) {
          score = 630;
        } else {
          score = 570 + RANK_ORDER_ACE_LOW[wasteTop.rank];
        }
        break;
      }
      case "draw_stock": {
        if (view.stockCount > 0) {
          score = 400;
        } else if (view.wasteCount > 0) {
          score = 300;
        }
        break;
      }
      case "foundation_to_tableau":
      case "undo": {
        score = -1000;
        break;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

export const engine: GameEngine<
  SolitaireState,
  SolitaireView,
  SolitaireAction,
  SolitaireConfig
> = {
  slug: "solitaire",

  createInitialState(players, config, seed) {
    const resolvedPlayers = normalizePlayers(players);
    const drawCount = normalizeDrawCount(config?.drawCount);
    const resolvedSeed = seed ?? randomSeed();
    const rng = createRng(resolvedSeed);
    const deck = shuffleArray(createDeck(), rng);

    const tableau: TableauCard[][] = Array.from(
      { length: TABLEAU_COLUMNS },
      () => []
    );
    let cursor = 0;
    for (let col = 0; col < TABLEAU_COLUMNS; col++) {
      for (let row = 0; row <= col; row++) {
        tableau[col].push({
          card: deck[cursor++],
          faceUp: row === col,
        });
      }
    }

    const stock = deck.slice(cursor);
    const foundations: Card[][] = Array.from(
      { length: FOUNDATION_COUNT },
      () => []
    );
    const waste: Card[] = [];

    const state: SolitaireState = {
      slug: "solitaire",
      players: resolvedPlayers,
      config: { drawCount },
      seed: resolvedSeed,
      phase: "playing",
      tableau,
      foundations,
      stock,
      waste,
      score: 0,
      moves: 0,
      recycles: 0,
      turnNumber: 0,
      statusText: formatPlayingStatus(drawCount, false),
      result: null,
      history: [],
    };

    const events: GameEvent[] = [
      makeEvent("game_start", {
        actorId: resolvedPlayers[0].id,
        message: `Klondike Solitaire (Draw ${drawCount}) started.`,
      }),
      makeEvent("shuffle", {
        actorId: resolvedPlayers[0].id,
      }),
      makeEvent("card_deal", {
        actorId: resolvedPlayers[0].id,
        message: "Dealt 28 cards to the tableau and 24 to the stock.",
      }),
    ];

    return { state, events };
  },

  getActivePlayerIds(state) {
    if (state.phase !== "playing" || state.result !== null) {
      return [];
    }
    return state.players.length > 0 ? [state.players[0].id] : [];
  },

  getLegalActions(state, playerId) {
    if (
      state.phase !== "playing" ||
      state.result !== null ||
      state.players[0]?.id !== playerId
    ) {
      return [];
    }

    const actions: SolitaireAction[] = [];

    if (isAutoCompleteReady(state)) {
      actions.push({ type: "auto_complete" });
    }

    const wasteTop =
      state.waste.length > 0 ? state.waste[state.waste.length - 1] : null;

    if (wasteTop) {
      for (let fi = 0; fi < FOUNDATION_COUNT; fi++) {
        if (canPlaceOnFoundation(wasteTop, state.foundations[fi], fi)) {
          actions.push({ type: "waste_to_foundation", foundationIndex: fi });
        }
      }
    }

    for (let col = 0; col < TABLEAU_COLUMNS; col++) {
      const pile = state.tableau[col];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      if (!top.faceUp) continue;
      for (let fi = 0; fi < FOUNDATION_COUNT; fi++) {
        if (canPlaceOnFoundation(top.card, state.foundations[fi], fi)) {
          actions.push({
            type: "tableau_to_foundation",
            fromCol: col,
            foundationIndex: fi,
          });
        }
      }
    }

    if (wasteTop) {
      for (let toCol = 0; toCol < TABLEAU_COLUMNS; toCol++) {
        if (canPlaceOnTableau(wasteTop, state.tableau[toCol])) {
          actions.push({ type: "waste_to_tableau", toCol });
        }
      }
    }

    for (let fromCol = 0; fromCol < TABLEAU_COLUMNS; fromCol++) {
      const pile = state.tableau[fromCol];
      for (let cardIndex = 0; cardIndex < pile.length; cardIndex++) {
        if (!pile[cardIndex].faceUp) continue;
        if (!isValidFaceUpRun(pile, cardIndex)) continue;
        const movingCard = pile[cardIndex].card;
        for (let toCol = 0; toCol < TABLEAU_COLUMNS; toCol++) {
          if (toCol === fromCol) continue;
          if (canPlaceOnTableau(movingCard, state.tableau[toCol])) {
            actions.push({
              type: "tableau_to_tableau",
              fromCol,
              cardIndex,
              toCol,
            });
          }
        }
      }
    }

    for (let fi = 0; fi < FOUNDATION_COUNT; fi++) {
      const pile = state.foundations[fi];
      if (pile.length === 0) continue;
      const top = pile[pile.length - 1];
      for (let toCol = 0; toCol < TABLEAU_COLUMNS; toCol++) {
        if (canPlaceOnTableau(top, state.tableau[toCol])) {
          actions.push({
            type: "foundation_to_tableau",
            foundationIndex: fi,
            toCol,
          });
        }
      }
    }

    if (state.stock.length > 0 || state.waste.length > 0) {
      actions.push({ type: "draw_stock" });
    }

    if (state.history.length > 0) {
      actions.push({ type: "undo" });
    }

    return actions;
  },

  validateAction(state, playerId, action): ValidationResult {
    if (state.phase !== "playing" || state.result !== null) {
      return { valid: false, reason: "The game has already ended." };
    }
    if (state.players[0]?.id !== playerId) {
      return { valid: false, reason: "Not your game." };
    }

    switch (action.type) {
      case "draw_stock": {
        if (state.stock.length === 0 && state.waste.length === 0) {
          return { valid: false, reason: "Both stock and waste piles are empty." };
        }
        return { valid: true };
      }

      case "waste_to_foundation": {
        if (state.waste.length === 0) {
          return { valid: false, reason: "Waste pile is empty." };
        }
        if (!isValidIndex(action.foundationIndex, FOUNDATION_COUNT)) {
          return { valid: false, reason: "Invalid foundation pile." };
        }
        const top = state.waste[state.waste.length - 1];
        if (!canPlaceOnFoundation(top, state.foundations[action.foundationIndex], action.foundationIndex)) {
          return { valid: false, reason: `${cardLabel(top)} cannot be placed on that foundation.` };
        }
        return { valid: true };
      }

      case "waste_to_tableau": {
        if (state.waste.length === 0) {
          return { valid: false, reason: "Waste pile is empty." };
        }
        if (!isValidIndex(action.toCol, TABLEAU_COLUMNS)) {
          return { valid: false, reason: "Invalid target tableau column." };
        }
        const top = state.waste[state.waste.length - 1];
        if (!canPlaceOnTableau(top, state.tableau[action.toCol])) {
          return { valid: false, reason: `${cardLabel(top)} cannot be placed on that column.` };
        }
        return { valid: true };
      }

      case "tableau_to_foundation": {
        if (!isValidIndex(action.fromCol, TABLEAU_COLUMNS)) {
          return { valid: false, reason: "Invalid source tableau column." };
        }
        if (!isValidIndex(action.foundationIndex, FOUNDATION_COUNT)) {
          return { valid: false, reason: "Invalid foundation pile." };
        }
        const pile = state.tableau[action.fromCol];
        if (pile.length === 0) {
          return { valid: false, reason: "Source column is empty." };
        }
        const top = pile[pile.length - 1];
        if (!top.faceUp) {
          return { valid: false, reason: "Cannot move a face-down card." };
        }
        if (!canPlaceOnFoundation(top.card, state.foundations[action.foundationIndex], action.foundationIndex)) {
          return { valid: false, reason: `${cardLabel(top.card)} cannot be placed on that foundation.` };
        }
        return { valid: true };
      }

      case "tableau_to_tableau": {
        if (!isValidIndex(action.fromCol, TABLEAU_COLUMNS)) {
          return { valid: false, reason: "Invalid source tableau column." };
        }
        if (!isValidIndex(action.toCol, TABLEAU_COLUMNS)) {
          return { valid: false, reason: "Invalid target tableau column." };
        }
        if (action.fromCol === action.toCol) {
          return { valid: false, reason: "Source and destination columns must differ." };
        }
        const sourcePile = state.tableau[action.fromCol];
        if (!isValidIndex(action.cardIndex, sourcePile.length)) {
          return { valid: false, reason: "Invalid card index in source column." };
        }
        if (!isValidFaceUpRun(sourcePile, action.cardIndex)) {
          return { valid: false, reason: "Selected cards are not a valid face-up sequence." };
        }
        const movingCard = sourcePile[action.cardIndex].card;
        if (!canPlaceOnTableau(movingCard, state.tableau[action.toCol])) {
          return { valid: false, reason: `${cardLabel(movingCard)} cannot be placed on that column.` };
        }
        return { valid: true };
      }

      case "foundation_to_tableau": {
        if (!isValidIndex(action.foundationIndex, FOUNDATION_COUNT)) {
          return { valid: false, reason: "Invalid foundation pile." };
        }
        if (!isValidIndex(action.toCol, TABLEAU_COLUMNS)) {
          return { valid: false, reason: "Invalid target tableau column." };
        }
        const pile = state.foundations[action.foundationIndex];
        if (pile.length === 0) {
          return { valid: false, reason: "Foundation pile is empty." };
        }
        const top = pile[pile.length - 1];
        if (!canPlaceOnTableau(top, state.tableau[action.toCol])) {
          return { valid: false, reason: `${cardLabel(top)} cannot be placed on that column.` };
        }
        return { valid: true };
      }

      case "auto_complete": {
        if (!isAutoCompleteReady(state)) {
          return {
            valid: false,
            reason: "Auto-complete is only available once all hidden cards are revealed.",
          };
        }
        return { valid: true };
      }

      case "undo": {
        if (state.history.length === 0) {
          return { valid: false, reason: "No moves to undo." };
        }
        return { valid: true };
      }

      default:
        return { valid: false, reason: "Unknown action type." };
    }
  },

  applyAction(state, playerId, action) {
    const check = this.validateAction(state, playerId, action);
    if (!check.valid) {
      throw new Error(check.reason);
    }

    const player = state.players[0];

    if (action.type === "undo") {
      const prev = state.history[state.history.length - 1];
      const nextHistory = state.history.slice(0, -1);
      return {
        state: {
          ...state,
          phase: "playing",
          tableau: cloneTableau(prev.tableau),
          foundations: clonePiles(prev.foundations),
          stock: [...prev.stock],
          waste: [...prev.waste],
          score: prev.score,
          moves: prev.moves,
          recycles: prev.recycles,
          turnNumber: state.turnNumber + 1,
          statusText: prev.statusText,
          result: null,
          history: nextHistory,
        },
        events: [
          makeEvent("card_move", {
            actorId: player.id,
            message: "Undid last move.",
          }),
        ],
      };
    }

    const nextHistory = [...state.history, takeSnapshot(state)].slice(
      -MAX_UNDO_HISTORY
    );
    const tableau = cloneTableau(state.tableau);
    const foundations = clonePiles(state.foundations);
    let stock = [...state.stock];
    let waste = [...state.waste];
    let score = state.score;
    let moves = state.moves;
    let recycles = state.recycles;
    const events: GameEvent[] = [];

    switch (action.type) {
      case "draw_stock": {
        if (stock.length > 0) {
          const count = Math.min(state.config.drawCount, stock.length);
          for (let i = 0; i < count; i++) {
            const drawn = stock.pop();
            if (drawn) {
              waste.push(drawn);
            }
          }
          moves += 1;
          events.push(
            makeEvent("card_draw", {
              actorId: player.id,
              message: `Drew ${count} ${count === 1 ? "card" : "cards"} from stock.`,
              payload: { count },
            })
          );
        } else {
          stock = [...waste].reverse();
          waste = [];
          recycles += 1;
          moves += 1;
          events.push(
            makeEvent("shuffle", {
              actorId: player.id,
              message: "Recycled waste pile back into stock.",
              payload: { recycles },
            })
          );
        }
        break;
      }

      case "waste_to_foundation": {
        const card = waste.pop()!;
        foundations[action.foundationIndex].push(card);
        score = adjustScore(score, SCORE_TO_FOUNDATION);
        moves += 1;
        events.push(
          makeEvent("card_play", {
            actorId: player.id,
            message: `Moved ${cardLabel(card)} to foundation.`,
            payload: { card: card.id, foundationIndex: action.foundationIndex },
          })
        );
        break;
      }

      case "waste_to_tableau": {
        const card = waste.pop()!;
        tableau[action.toCol].push({ card, faceUp: true });
        score = adjustScore(score, SCORE_WASTE_TO_TABLEAU);
        moves += 1;
        events.push(
          makeEvent("card_move", {
            actorId: player.id,
            message: `Moved ${cardLabel(card)} to column ${action.toCol + 1}.`,
            payload: { card: card.id, toCol: action.toCol },
          })
        );
        break;
      }

      case "tableau_to_foundation": {
        const entry = tableau[action.fromCol].pop()!;
        foundations[action.foundationIndex].push(entry.card);
        let delta = SCORE_TO_FOUNDATION;
        moves += 1;
        events.push(
          makeEvent("card_play", {
            actorId: player.id,
            message: `Moved ${cardLabel(entry.card)} to foundation.`,
            payload: {
              card: entry.card.id,
              fromCol: action.fromCol,
              foundationIndex: action.foundationIndex,
            },
          })
        );
        delta += maybeFlipTopTableau(
          tableau[action.fromCol],
          player.id,
          action.fromCol,
          events
        );
        score = adjustScore(score, delta);
        break;
      }

      case "tableau_to_tableau": {
        const moving = tableau[action.fromCol].splice(action.cardIndex);
        tableau[action.toCol].push(...moving);
        moves += 1;
        events.push(
          makeEvent("card_move", {
            actorId: player.id,
            message: `Moved ${cardLabel(moving[0].card)}${moving.length > 1 ? ` (+${moving.length - 1})` : ""} to column ${action.toCol + 1}.`,
            payload: {
              fromCol: action.fromCol,
              toCol: action.toCol,
              count: moving.length,
            },
          })
        );
        const flipBonus = maybeFlipTopTableau(
          tableau[action.fromCol],
          player.id,
          action.fromCol,
          events
        );
        if (flipBonus > 0) {
          score = adjustScore(score, flipBonus);
        }
        break;
      }

      case "foundation_to_tableau": {
        const card = foundations[action.foundationIndex].pop()!;
        tableau[action.toCol].push({ card, faceUp: true });
        score = adjustScore(score, SCORE_FOUNDATION_TO_TABLEAU);
        moves += 1;
        events.push(
          makeEvent("card_move", {
            actorId: player.id,
            message: `Returned ${cardLabel(card)} to column ${action.toCol + 1}.`,
            payload: {
              card: card.id,
              foundationIndex: action.foundationIndex,
              toCol: action.toCol,
            },
          })
        );
        break;
      }

      case "auto_complete": {
        let movedCount = 0;
        let progressed = true;

        while (progressed) {
          progressed = false;

          // Move exposed tableau top cards first
          for (let col = 0; col < TABLEAU_COLUMNS; col++) {
            const pile = tableau[col];
            if (pile.length === 0) continue;
            const top = pile[pile.length - 1];
            const fi = FOUNDATION_SUITS.indexOf(top.card.suit);
            if (fi !== -1 && canPlaceOnFoundation(top.card, foundations[fi], fi)) {
              pile.pop();
              foundations[fi].push(top.card);
              movedCount += 1;
              progressed = true;
            }
          }

          // In Draw-1, any card in stock or waste is freely reachable
          if (state.config.drawCount === 1) {
            for (let i = waste.length - 1; i >= 0; i--) {
              const card = waste[i];
              const fi = FOUNDATION_SUITS.indexOf(card.suit);
              if (fi !== -1 && canPlaceOnFoundation(card, foundations[fi], fi)) {
                waste.splice(i, 1);
                foundations[fi].push(card);
                movedCount += 1;
                progressed = true;
              }
            }
            for (let i = stock.length - 1; i >= 0; i--) {
              const card = stock[i];
              const fi = FOUNDATION_SUITS.indexOf(card.suit);
              if (fi !== -1 && canPlaceOnFoundation(card, foundations[fi], fi)) {
                stock.splice(i, 1);
                foundations[fi].push(card);
                movedCount += 1;
                progressed = true;
              }
            }
          }
        }

        score = adjustScore(score, movedCount * SCORE_TO_FOUNDATION);
        moves += movedCount;
        events.push(
          makeEvent("card_play", {
            actorId: player.id,
            message: `Auto-completed ${movedCount} remaining cards to the foundations.`,
            payload: { count: movedCount },
          })
        );
        break;
      }
    }

    return finalizeState(
      state,
      player,
      tableau,
      foundations,
      stock,
      waste,
      score,
      moves,
      recycles,
      nextHistory,
      events
    );
  },

  sanitizeState(state) {
    const sanitizedTableau: TableauCardView[][] = state.tableau.map((col) =>
      col.map((entry) =>
        entry.faceUp
          ? { card: entry.card, faceUp: true }
          : { card: null, faceUp: false }
      )
    );
    const playerId = state.players[0]?.id;
    const scores: Record<string, number> = playerId
      ? { [playerId]: state.score }
      : {};

    return {
      slug: "solitaire",
      players: state.players,
      currentPlayerIds:
        state.phase === "playing" && state.result === null && playerId
          ? [playerId]
          : [],
      statusText: state.statusText,
      phase: state.phase,
      turnNumber: state.turnNumber,
      result: state.result,
      scores,
      drawCount: state.config.drawCount,
      foundationSuits: FOUNDATION_SUITS,
      tableau: sanitizedTableau,
      foundations: clonePiles(state.foundations),
      stockCount: state.stock.length,
      wasteVisible: state.waste.slice(-3),
      wasteCount: state.waste.length,
      score: state.score,
      moves: state.moves,
      recycles: state.recycles,
      foundationTotal: countFoundationCards(state.foundations),
      canAutoComplete: isAutoCompleteReady(state),
      canUndo: state.history.length > 0,
      undoCount: state.history.length,
    };
  },

  getResult(state) {
    return state.result;
  },
};
