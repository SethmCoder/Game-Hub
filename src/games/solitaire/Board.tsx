"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Lightbulb,
  RotateCcw,
  Sparkles,
  Undo2,
  Clock,
  Trophy,
  Layers,
} from "lucide-react";
import {
  SUIT_NAMES,
  SUIT_SYMBOLS,
  cardLabel,
  isRedSuit,
} from "@/lib/game-engine/cards";
import { animDuration, type GameBoardProps } from "@/lib/game-engine/types";
import { PlayingCard } from "@/components/playing-cards/PlayingCard";
import { CardDeck } from "@/components/playing-cards/CardDeck";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { getBestHint } from "./engine";
import type { SolitaireAction, SolitaireView } from "./types";

type Selection =
  | { source: "waste" }
  | { source: "tableau"; col: number; cardIndex: number }
  | { source: "foundation"; foundationIndex: number };

const CARD_SLOT_SIZE = "w-[72px] h-[104px] sm:w-20 sm:h-[114px] rounded-xl";
const CARD_HEIGHT_ESTIMATE = 114;
const HINT_DURATION_MS = 2800;

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

function describeHint(view: SolitaireView, action: SolitaireAction): string {
  const wasteTop =
    view.wasteVisible.length > 0
      ? view.wasteVisible[view.wasteVisible.length - 1]
      : null;

  switch (action.type) {
    case "auto_complete":
      return "Auto-Complete is ready!";
    case "draw_stock":
      return view.stockCount > 0 ? "Draw from stock" : "Recycle waste pile";
    case "waste_to_foundation":
      return wasteTop
        ? `Move ${cardLabel(wasteTop)} to foundation`
        : "Move waste card to foundation";
    case "waste_to_tableau":
      return wasteTop
        ? `Move ${cardLabel(wasteTop)} to column ${action.toCol + 1}`
        : `Move waste card to column ${action.toCol + 1}`;
    case "tableau_to_foundation": {
      const col = view.tableau[action.fromCol];
      const top = col?.[col.length - 1]?.card;
      return top
        ? `Move ${cardLabel(top)} to foundation`
        : "Move card to foundation";
    }
    case "tableau_to_tableau": {
      const card = view.tableau[action.fromCol]?.[action.cardIndex]?.card;
      return card
        ? `Move ${cardLabel(card)} to column ${action.toCol + 1}`
        : `Move stack to column ${action.toCol + 1}`;
    }
    case "foundation_to_tableau":
      return `Return card to column ${action.toCol + 1}`;
    case "undo":
      return "Undo last move";
  }
}

function computeColumnOffsets(
  entries: readonly { faceUp: boolean }[]
): { tops: number[]; totalHeight: number } {
  if (entries.length === 0) {
    return { tops: [], totalHeight: CARD_HEIGHT_ESTIMATE };
  }

  // Slightly tighten face-up spacing on unusually tall cascades so everything stays comfortable
  const faceUpCount = entries.filter((e) => e.faceUp).length;
  const faceDownStep = entries.length > 13 ? 11 : 14;
  const faceUpStep = faceUpCount > 10 ? 22 : faceUpCount > 7 ? 26 : 30;

  const tops: number[] = [];
  let y = 0;
  for (let i = 0; i < entries.length; i++) {
    tops.push(y);
    if (i < entries.length - 1) {
      y += entries[i].faceUp ? faceUpStep : faceDownStep;
    }
  }

  return { tops, totalHeight: Math.max(CARD_HEIGHT_ESTIMATE, y + CARD_HEIGHT_ESTIMATE) };
}

export default function Board({
  view,
  canAct,
  legalActions,
  onAction,
  events,
  settings,
  isSpectator = false,
}: GameBoardProps<SolitaireView, SolitaireAction>) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [activeHint, setActiveHint] = useState<SolitaireAction | null>(null);
  const [hintNotice, setHintNotice] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevTurnRef = useRef(view.turnNumber);
  const lastDealEventIdRef = useRef<string | null>(null);

  const interactive = canAct && !isSpectator && view.phase === "playing";
  const transitionSec = animDuration(settings.animationSpeed, 0.24);

  const clearHint = useCallback(() => {
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
    setActiveHint(null);
    setHintNotice(null);
  }, []);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  // Reset elapsed timer, selection, and hints on a fresh deal / restart
  useEffect(() => {
    const startEvent = events.find((e) => e.type === "game_start");
    const isNewDealEvent =
      Boolean(startEvent) && startEvent!.id !== lastDealEventIdRef.current;
    const turnReset = view.turnNumber < prevTurnRef.current;

    if (isNewDealEvent && startEvent) {
      lastDealEventIdRef.current = startEvent.id;
    }

    if (isNewDealEvent || turnReset) {
      setElapsedSeconds(0);
      setSelection(null);
      clearHint();
    }

    prevTurnRef.current = view.turnNumber;
  }, [events, view.turnNumber, clearHint]);

  // Live elapsed timer (pauses automatically when finished)
  useEffect(() => {
    if (view.phase !== "playing" || view.result !== null) {
      return;
    }
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [view.phase, view.result]);

  // Clear selection whenever the board state advances
  useEffect(() => {
    setSelection(null);
  }, [view.turnNumber]);

  const dispatch = useCallback(
    (action: SolitaireAction) => {
      if (!interactive) return;
      setSelection(null);
      clearHint();
      onAction(action);
    },
    [interactive, clearHint, onAction]
  );

  const canDrawStock = useMemo(
    () => interactive && legalActions.some((a) => a.type === "draw_stock"),
    [interactive, legalActions]
  );

  const canUndoAction = useMemo(
    () => interactive && view.canUndo && legalActions.some((a) => a.type === "undo"),
    [interactive, view.canUndo, legalActions]
  );

  const canAutoCompleteAction = useMemo(
    () =>
      interactive &&
      view.canAutoComplete &&
      legalActions.some((a) => a.type === "auto_complete"),
    [interactive, view.canAutoComplete, legalActions]
  );

  // Highlighted legal targets for the current selection
  const validDestinations = useMemo(() => {
    const foundations = new Set<number>();
    const tableauCols = new Set<number>();
    if (!selection || !interactive) {
      return { foundations, tableauCols };
    }

    for (const action of legalActions) {
      if (selection.source === "waste") {
        if (action.type === "waste_to_foundation") {
          foundations.add(action.foundationIndex);
        } else if (action.type === "waste_to_tableau") {
          tableauCols.add(action.toCol);
        }
      } else if (selection.source === "tableau") {
        const colLen = view.tableau[selection.col]?.length ?? 0;
        const isTopCard = selection.cardIndex === colLen - 1;
        if (
          isTopCard &&
          action.type === "tableau_to_foundation" &&
          action.fromCol === selection.col
        ) {
          foundations.add(action.foundationIndex);
        } else if (
          action.type === "tableau_to_tableau" &&
          action.fromCol === selection.col &&
          action.cardIndex === selection.cardIndex
        ) {
          tableauCols.add(action.toCol);
        }
      } else if (selection.source === "foundation") {
        if (
          action.type === "foundation_to_tableau" &&
          action.foundationIndex === selection.foundationIndex
        ) {
          tableauCols.add(action.toCol);
        }
      }
    }

    return { foundations, tableauCols };
  }, [selection, interactive, legalActions, view.tableau]);

  const tryMoveSelectionToFoundation = useCallback(
    (sel: Selection, foundationIndex: number): boolean => {
      if (sel.source === "waste") {
        const match = legalActions.find(
          (a) =>
            a.type === "waste_to_foundation" &&
            a.foundationIndex === foundationIndex
        );
        if (match) {
          dispatch(match);
          return true;
        }
      } else if (sel.source === "tableau") {
        const colLen = view.tableau[sel.col]?.length ?? 0;
        if (sel.cardIndex === colLen - 1) {
          const match = legalActions.find(
            (a) =>
              a.type === "tableau_to_foundation" &&
              a.fromCol === sel.col &&
              a.foundationIndex === foundationIndex
          );
          if (match) {
            dispatch(match);
            return true;
          }
        }
      }
      return false;
    },
    [legalActions, dispatch, view.tableau]
  );

  const tryMoveSelectionToTableau = useCallback(
    (sel: Selection, toCol: number): boolean => {
      if (sel.source === "waste") {
        const match = legalActions.find(
          (a) => a.type === "waste_to_tableau" && a.toCol === toCol
        );
        if (match) {
          dispatch(match);
          return true;
        }
      } else if (sel.source === "tableau") {
        const match = legalActions.find(
          (a) =>
            a.type === "tableau_to_tableau" &&
            a.fromCol === sel.col &&
            a.cardIndex === sel.cardIndex &&
            a.toCol === toCol
        );
        if (match) {
          dispatch(match);
          return true;
        }
      } else if (sel.source === "foundation") {
        const match = legalActions.find(
          (a) =>
            a.type === "foundation_to_tableau" &&
            a.foundationIndex === sel.foundationIndex &&
            a.toCol === toCol
        );
        if (match) {
          dispatch(match);
          return true;
        }
      }
      return false;
    },
    [legalActions, dispatch]
  );

  const trySmartAutoMove = useCallback(
    (sel: Selection): boolean => {
      if (!interactive) return false;

      // 1. Always prefer foundation for single top cards
      if (sel.source === "waste") {
        const toFound = legalActions.find((a) => a.type === "waste_to_foundation");
        if (toFound) {
          dispatch(toFound);
          return true;
        }
        const toTab = legalActions.find((a) => a.type === "waste_to_tableau");
        if (toTab) {
          dispatch(toTab);
          return true;
        }
        return false;
      }

      if (sel.source === "tableau") {
        const col = view.tableau[sel.col];
        const isTop = col && sel.cardIndex === col.length - 1;
        if (isTop) {
          const toFound = legalActions.find(
            (a) => a.type === "tableau_to_foundation" && a.fromCol === sel.col
          );
          if (toFound) {
            dispatch(toFound);
            return true;
          }
        }
        const tableauMoves = legalActions.filter(
          (a): a is Extract<SolitaireAction, { type: "tableau_to_tableau" }> =>
            a.type === "tableau_to_tableau" &&
            a.fromCol === sel.col &&
            a.cardIndex === sel.cardIndex
        );
        if (tableauMoves.length > 0) {
          // Prefer moving onto a non-empty column when multiple choices exist
          const nonEmpty = tableauMoves.find(
            (m) => (view.tableau[m.toCol]?.length ?? 0) > 0
          );
          const chosen = nonEmpty ?? tableauMoves[0];
          // Avoid pointless King shuffle from index 0 to an empty column
          const movingCard = col?.[sel.cardIndex]?.card;
          if (
            sel.cardIndex === 0 &&
            movingCard?.rank === "K" &&
            (view.tableau[chosen.toCol]?.length ?? 0) === 0
          ) {
            return false;
          }
          dispatch(chosen);
          return true;
        }
        return false;
      }

      if (sel.source === "foundation") {
        const toTab = legalActions.find(
          (a) =>
            a.type === "foundation_to_tableau" &&
            a.foundationIndex === sel.foundationIndex
        );
        if (toTab) {
          dispatch(toTab);
          return true;
        }
      }

      return false;
    },
    [interactive, legalActions, dispatch, view.tableau]
  );

  const handleRequestHint = useCallback(() => {
    if (!interactive) return;
    clearHint();
    const best = getBestHint(view, legalActions);
    if (!best) {
      setHintNotice("No productive moves available");
    } else {
      setActiveHint(best);
      setHintNotice(describeHint(view, best));
    }
    hintTimerRef.current = setTimeout(() => {
      setActiveHint(null);
      setHintNotice(null);
      hintTimerRef.current = null;
    }, HINT_DURATION_MS);
  }, [interactive, clearHint, view, legalActions]);

  // Keyboard shortcuts: Cmd/Ctrl+Z (Undo), H (Hint), Space (Draw Stock)
  useEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (canUndoAction) {
          e.preventDefault();
          dispatch({ type: "undo" });
        }
        return;
      }
      if (e.key.toLowerCase() === "h" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleRequestHint();
        return;
      }
      if (e.key === " " && tag !== "BUTTON" && tag !== "A" && canDrawStock) {
        e.preventDefault();
        dispatch({ type: "draw_stock" });
        return;
      }
      if (e.key === "Escape") {
        setSelection(null);
        clearHint();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactive, canUndoAction, canDrawStock, dispatch, handleRequestHint, clearHint]);

  const handleWasteClick = () => {
    if (!interactive || view.wasteCount === 0) return;
    if (selection?.source === "waste") {
      if (!trySmartAutoMove(selection)) {
        setSelection(null);
      }
      return;
    }
    setSelection({ source: "waste" });
  };

  const handleWasteDoubleClick = () => {
    if (!interactive || view.wasteCount === 0) return;
    trySmartAutoMove({ source: "waste" });
  };

  const handleFoundationClick = (foundationIndex: number) => {
    if (!interactive) return;
    if (selection) {
      if (
        selection.source === "foundation" &&
        selection.foundationIndex === foundationIndex
      ) {
        if (!trySmartAutoMove(selection)) {
          setSelection(null);
        }
        return;
      }
      if (tryMoveSelectionToFoundation(selection, foundationIndex)) {
        return;
      }
    }
    if (view.foundations[foundationIndex].length > 0) {
      setSelection({ source: "foundation", foundationIndex });
    } else {
      setSelection(null);
    }
  };

  const handleEmptyTableauClick = (colIndex: number) => {
    if (!interactive) return;
    if (selection) {
      if (tryMoveSelectionToTableau(selection, colIndex)) {
        return;
      }
    }
    setSelection(null);
  };

  const handleTableauCardClick = (colIndex: number, cardIndex: number) => {
    if (!interactive) return;
    const entry = view.tableau[colIndex]?.[cardIndex];
    if (!entry?.faceUp) return;

    if (selection) {
      if (
        selection.source === "tableau" &&
        selection.col === colIndex &&
        selection.cardIndex === cardIndex
      ) {
        if (!trySmartAutoMove(selection)) {
          setSelection(null);
        }
        return;
      }
      if (tryMoveSelectionToTableau(selection, colIndex)) {
        return;
      }
    }

    setSelection({ source: "tableau", col: colIndex, cardIndex });
  };

  const handleTableauCardDoubleClick = (colIndex: number, cardIndex: number) => {
    if (!interactive) return;
    const entry = view.tableau[colIndex]?.[cardIndex];
    if (!entry?.faceUp) return;
    trySmartAutoMove({ source: "tableau", col: colIndex, cardIndex });
  };

  const isHintStock = activeHint?.type === "draw_stock";
  const isHintWaste =
    activeHint?.type === "waste_to_foundation" ||
    activeHint?.type === "waste_to_tableau";
  const isHintAutoComplete = activeHint?.type === "auto_complete";

  const isHintFoundationTarget = (fi: number) =>
    (activeHint?.type === "waste_to_foundation" ||
      activeHint?.type === "tableau_to_foundation") &&
    activeHint.foundationIndex === fi;

  const isHintTableauSource = (col: number, cardIndex: number, colLen: number) => {
    if (!activeHint) return false;
    if (activeHint.type === "tableau_to_foundation") {
      return activeHint.fromCol === col && cardIndex === colLen - 1;
    }
    if (activeHint.type === "tableau_to_tableau") {
      return activeHint.fromCol === col && cardIndex >= activeHint.cardIndex;
    }
    return false;
  };

  const isHintTableauTarget = (col: number) =>
    (activeHint?.type === "waste_to_tableau" ||
      activeHint?.type === "tableau_to_tableau" ||
      activeHint?.type === "foundation_to_tableau") &&
    activeHint.toCol === col;

  const showTargetGuides = settings.showHints && selection !== null;

  return (
    <div
      className="flex-1 flex flex-col w-full px-2.5 sm:px-6 py-3 sm:py-5 select-none felt-sage"
      onClick={() => setSelection(null)}
    >
      {/* Inner Stitched Sage Felt Table Frame */}
      <div
        className="relative flex-1 flex flex-col w-full max-w-[820px] mx-auto rounded-2xl sm:rounded-3xl border border-dashed border-[#d9c282]/25 bg-black/10 table-rail px-3 sm:px-6 py-3 sm:py-5"
        onClick={(e) => {
          e.stopPropagation();
          setSelection(null);
        }}
      >
        {/* Top HUD Bar */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4 mb-3 sm:mb-5 border-b border-white/10"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Stats */}
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 border border-white/10 text-xs">
              <Layers className="w-3.5 h-3.5 text-[#d9c282]/85" />
              <span className="text-white/55">Moves</span>
              <span className="font-mono font-semibold text-[#f5f0e6]">
                {view.moves}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 border border-white/10 text-xs">
              <Trophy className="w-3.5 h-3.5 text-[#d9c282]/85" />
              <span className="text-white/55">Score</span>
              <span className="font-mono font-semibold text-[#f5f0e6]">
                {view.score}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 border border-white/10 text-xs">
              <Clock className="w-3.5 h-3.5 text-[#d9c282]/85" />
              <span className="font-mono font-semibold text-[#f5f0e6]">
                {formatTimer(elapsedSeconds)}
              </span>
            </div>

            <span className="hidden md:inline-flex items-center px-2 py-1 rounded-lg bg-[#d9c282]/10 border border-[#d9c282]/25 text-[11px] font-medium text-[#e7d6a3]">
              Draw {view.drawCount}
            </span>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <AnimatePresence>
              {canAutoCompleteAction && (
                <motion.div
                  key="auto-complete-btn"
                  initial={{ opacity: 0, scale: 0.72, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.78, y: -6 }}
                  transition={{
                    type: "spring",
                    stiffness: 420,
                    damping: 24,
                  }}
                >
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => dispatch({ type: "auto_complete" })}
                    className={cn(
                      "font-semibold shadow-md shadow-amber-950/40",
                      isHintAutoComplete && "ring-2 ring-[#f4c761] ring-offset-2 ring-offset-[#18352a]"
                    )}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto-Complete</span>
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>

            <Button
              size="sm"
              variant="secondary"
              disabled={!canUndoAction}
              onClick={() => dispatch({ type: "undo" })}
              title="Undo last move (Ctrl/Cmd+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </Button>

            <Button
              size="sm"
              variant="secondary"
              disabled={!interactive}
              onClick={handleRequestHint}
              title="Show suggested move (H)"
            >
              <Lightbulb className="w-3.5 h-3.5 text-[#f4c761]" />
              <span>Hint</span>
            </Button>
          </div>
        </div>

        {/* Transient Hint Pill */}
        <div className="h-6 -mt-1.5 mb-2 flex items-center justify-center pointer-events-none">
          <AnimatePresence mode="wait">
            {hintNotice && (
              <motion.div
                key={hintNotice}
                initial={{ opacity: 0, y: -6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: transitionSec * 0.8 }}
                className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#d9ab4e]/20 border border-[#f4c761]/45 text-[11px] sm:text-xs font-medium text-[#fae7b5] shadow-sm"
              >
                <Lightbulb className="w-3 h-3 text-[#f4c761]" />
                <span>{hintNotice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Playfield with horizontal scroll safeguard for very narrow viewports */}
        <div className="flex-1 w-full overflow-x-auto pb-4">
          <div className="min-w-[548px] sm:min-w-[620px] max-w-[740px] mx-auto flex flex-col gap-5 sm:gap-7">
            {/* Upper Row: Stock | Waste | Spacer | 4 Foundations */}
            <div className="grid grid-cols-7 gap-2 sm:gap-3 items-start">
              {/* Col 1: Stock */}
              <div
                className="flex justify-center"
                onClick={(e) => e.stopPropagation()}
              >
                {view.stockCount > 0 ? (
                  <div
                    className={cn(
                      "rounded-xl transition-all",
                      isHintStock &&
                        "ring-2 ring-[#f4c761] shadow-[0_0_22px_rgba(244,199,97,0.55)] animate-pulse"
                    )}
                  >
                    <CardDeck
                      count={view.stockCount}
                      label=""
                      size="md"
                      backVariant="emerald"
                      clickable={canDrawStock}
                      onClick={() => dispatch({ type: "draw_stock" })}
                    />
                  </div>
                ) : (
                  <motion.button
                    type="button"
                    disabled={!canDrawStock}
                    whileHover={canDrawStock ? { scale: 1.04 } : undefined}
                    whileTap={canDrawStock ? { scale: 0.96 } : undefined}
                    onClick={() => {
                      if (canDrawStock) dispatch({ type: "draw_stock" });
                    }}
                    aria-label={
                      view.wasteCount > 0 ? "Recycle waste into stock" : "Empty stock"
                    }
                    className={cn(
                      CARD_SLOT_SIZE,
                      "border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors",
                      canDrawStock
                        ? "border-[#d9c282]/45 bg-black/15 hover:bg-black/25 hover:border-[#f4c761]/75 text-[#e7d6a3] cursor-pointer"
                        : "border-white/15 bg-black/10 text-white/20 cursor-default",
                      isHintStock &&
                        "ring-2 ring-[#f4c761] shadow-[0_0_22px_rgba(244,199,97,0.55)] animate-pulse"
                    )}
                  >
                    {view.wasteCount > 0 ? (
                      <RotateCcw className="w-6 h-6 sm:w-7 sm:h-7 opacity-85" />
                    ) : (
                      <span className="w-6 h-6 rounded-full border-2 border-white/15" />
                    )}
                  </motion.button>
                )}
              </div>

              {/* Col 2: Fanned Waste Pile (spans into spacer visually via overflow-visible) */}
              <div
                className="flex justify-center overflow-visible"
                onClick={(e) => e.stopPropagation()}
              >
                <div className={cn("relative overflow-visible", CARD_SLOT_SIZE)}>
                  {view.wasteVisible.length === 0 ? (
                    <div
                      className={cn(
                        CARD_SLOT_SIZE,
                        "border-2 border-dashed border-white/18 bg-black/10"
                      )}
                    />
                  ) : (
                    view.wasteVisible.map((card, idx) => {
                      const isTop = idx === view.wasteVisible.length - 1;
                      const isSelected = isTop && selection?.source === "waste";
                      const isHinted = isTop && isHintWaste;
                      const fanOffset =
                        view.drawCount === 3 ? idx * 18 : idx * 3;
                      return (
                        <div
                          key={card.id}
                          className="absolute top-0 left-0 transition-transform duration-200"
                          style={{
                            transform: `translateX(${fanOffset}px)`,
                            zIndex: idx + 1,
                          }}
                        >
                          <PlayingCard
                            card={card}
                            size="md"
                            backVariant="emerald"
                            selected={isSelected || isHinted}
                            disabled={!interactive || !isTop}
                            onClick={isTop ? handleWasteClick : undefined}
                            onDoubleClick={isTop ? handleWasteDoubleClick : undefined}
                            className={cn(isHinted && "animate-pulse")}
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Col 3: Spacer */}
              <div aria-hidden="true" />

              {/* Cols 4–7: 4 Foundation Slots */}
              {view.foundationSuits.map((suit, fi) => {
                const pile = view.foundations[fi];
                const topCard = pile.length > 0 ? pile[pile.length - 1] : null;
                const red = isRedSuit(suit);
                const isSelected =
                  selection?.source === "foundation" &&
                  selection.foundationIndex === fi;
                const isValidTarget =
                  showTargetGuides && validDestinations.foundations.has(fi);
                const isHintTarget = isHintFoundationTarget(fi);

                return (
                  <div
                    key={suit}
                    className="flex justify-center"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFoundationClick(fi);
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={interactive ? 0 : -1}
                      aria-label={`${SUIT_NAMES[suit]} foundation (${pile.length} of 13)`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleFoundationClick(fi);
                        }
                      }}
                      className={cn(
                        CARD_SLOT_SIZE,
                        "relative border-2 border-dashed flex items-center justify-center transition-all",
                        topCard
                          ? "border-transparent"
                          : "border-white/22 bg-black/15 hover:border-white/35",
                        interactive && "cursor-pointer",
                        isValidTarget &&
                          "ring-2 ring-emerald-300/80 border-emerald-300/60 bg-emerald-400/10 shadow-[0_0_18px_rgba(110,231,183,0.28)]",
                        isHintTarget &&
                          "ring-2 ring-[#f4c761] border-[#f4c761]/80 bg-[#f4c761]/15 shadow-[0_0_22px_rgba(244,199,97,0.55)] animate-pulse"
                      )}
                    >
                      {topCard ? (
                        <PlayingCard
                          card={topCard}
                          size="md"
                          backVariant="emerald"
                          selected={isSelected}
                          playable={isValidTarget && !isSelected}
                          disabled={!interactive}
                          className="pointer-events-none"
                        />
                      ) : (
                        <span
                          className={cn(
                            "text-3xl sm:text-4xl leading-none select-none",
                            red ? "text-rose-200/25" : "text-white/20"
                          )}
                        >
                          {SUIT_SYMBOLS[suit]}
                        </span>
                      )}
                      {pile.length > 0 && (
                        <span className="absolute -bottom-2 -right-1.5 z-10 px-1.5 py-0.5 rounded-full bg-[#0d0e11]/85 border border-white/15 text-[9px] font-mono text-[#e7d6a3]">
                          {pile.length}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Lower Row: 7 Tableau Columns */}
            <div className="grid grid-cols-7 gap-2 sm:gap-3 items-start">
              {view.tableau.map((column, colIdx) => {
                const { tops, totalHeight } = computeColumnOffsets(column);
                const isValidTarget =
                  showTargetGuides && validDestinations.tableauCols.has(colIdx);
                const isHintTarget = isHintTableauTarget(colIdx);

                return (
                  <div
                    key={colIdx}
                    className="flex justify-center"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (column.length === 0) {
                        handleEmptyTableauClick(colIdx);
                      }
                    }}
                  >
                    <div
                      className="relative w-[72px] sm:w-20"
                      style={{ minHeight: `${totalHeight}px` }}
                    >
                      {/* Empty Column Dashed Slot */}
                      {column.length === 0 ? (
                        <button
                          type="button"
                          disabled={!interactive}
                          aria-label={`Empty tableau column ${colIdx + 1}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEmptyTableauClick(colIdx);
                          }}
                          className={cn(
                            CARD_SLOT_SIZE,
                            "border-2 border-dashed border-white/18 bg-black/10 flex items-center justify-center transition-all",
                            interactive && selection && "cursor-pointer hover:border-white/35",
                            isValidTarget &&
                              "ring-2 ring-emerald-300/80 border-emerald-300/60 bg-emerald-400/10 shadow-[0_0_18px_rgba(110,231,183,0.28)]",
                            isHintTarget &&
                              "ring-2 ring-[#f4c761] border-[#f4c761]/80 bg-[#f4c761]/15 shadow-[0_0_22px_rgba(244,199,97,0.55)] animate-pulse"
                          )}
                        >
                          <span className="font-display text-lg font-semibold text-white/14">
                            K
                          </span>
                        </button>
                      ) : (
                        <>
                          {/* Subtle base outline beneath cascade */}
                          <div
                            className={cn(
                              CARD_SLOT_SIZE,
                              "absolute top-0 left-0 border border-dashed border-white/10 pointer-events-none"
                            )}
                          />
                          {column.map((entry, cardIdx) => {
                            const isTop = cardIdx === column.length - 1;
                            const isSelected =
                              entry.faceUp &&
                              selection?.source === "tableau" &&
                              selection.col === colIdx &&
                              cardIdx >= selection.cardIndex;
                            const isHintSrc =
                              entry.faceUp &&
                              isHintTableauSource(colIdx, cardIdx, column.length);
                            const isCardTargetGlow =
                              isTop && (isValidTarget || isHintTarget);
                            const cardKey = entry.card
                              ? entry.card.id
                              : `hidden_${colIdx}_${cardIdx}`;

                            return (
                              <div
                                key={cardKey}
                                className="absolute left-0 right-0"
                                style={{
                                  top: `${tops[cardIdx]}px`,
                                  zIndex: cardIdx + 1,
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!entry.faceUp) {
                                    setSelection(null);
                                  }
                                }}
                              >
                                <PlayingCard
                                  card={entry.card}
                                  faceDown={!entry.faceUp}
                                  size="md"
                                  backVariant="emerald"
                                  selected={isSelected || isHintSrc || (isTop && isHintTarget)}
                                  playable={isCardTargetGlow && !isSelected && !isHintTarget}
                                  disabled={!interactive || !entry.faceUp}
                                  onClick={
                                    entry.faceUp
                                      ? () => handleTableauCardClick(colIdx, cardIdx)
                                      : undefined
                                  }
                                  onDoubleClick={
                                    entry.faceUp
                                      ? () => handleTableauCardDoubleClick(colIdx, cardIdx)
                                      : undefined
                                  }
                                  className={cn(
                                    (isHintSrc || (isTop && isHintTarget)) && "animate-pulse"
                                  )}
                                />
                              </div>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
