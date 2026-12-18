"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { ArrowUpDown, Flag, ScrollText, ShieldAlert, X } from "lucide-react";
import { TableSeat } from "@/components/game-room/TableSeat";
import { Button } from "@/components/ui/Button";
import {
  animDuration,
  type GameBoardProps,
  type SeatConfig,
} from "@/lib/game-engine/types";
import { cn } from "@/lib/utils";
import {
  PROMOTION_PIECES,
  type ChessAction,
  type ChessBoardSquare,
  type ChessColor,
  type ChessLastMove,
  type ChessMoveAction,
  type ChessPieceType,
  type ChessView,
  type PromotionPiece,
} from "./types";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const INDICES_ASC = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const INDICES_DESC = [7, 6, 5, 4, 3, 2, 1, 0] as const;

const PROMOTION_LABELS: Record<PromotionPiece, string> = {
  q: "Queen",
  r: "Rook",
  b: "Bishop",
  n: "Knight",
};

const CASTLING_ROOK_MAP: Record<string, { from: string; to: string }> = {
  "e1->g1": { from: "h1", to: "f1" },
  "e1->c1": { from: "a1", to: "d1" },
  "e8->g8": { from: "h8", to: "f8" },
  "e8->c8": { from: "a8", to: "d8" },
};

interface PieceIdTracker {
  fen: string;
  historyLen: number;
  ids: Record<string, string>;
  seq: number;
}

function buildInitialPieceIds(
  board: (ChessBoardSquare | null)[][],
  seqStart: number
): { ids: Record<string, string>; seq: number } {
  const ids: Record<string, string> = {};
  let seq = seqStart;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (cell) {
        seq += 1;
        ids[cell.square] = `${cell.color}${cell.type}-${cell.square}-${seq}`;
      }
    }
  }
  return { ids, seq };
}

function reconcilePieceIds(
  prev: PieceIdTracker,
  fen: string,
  historyLen: number,
  lastMove: ChessLastMove | null,
  board: (ChessBoardSquare | null)[][]
): PieceIdTracker {
  if (prev.fen === fen) return prev;

  // Fresh game or rewind: assign clean IDs without sweeping unrelated pieces.
  if (historyLen === 0 || historyLen < prev.historyLen || prev.fen === "") {
    const fresh = buildInitialPieceIds(board, prev.seq);
    return { fen, historyLen, ids: fresh.ids, seq: fresh.seq };
  }

  const occupied = new Map<string, ChessBoardSquare>();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = board[r][c];
      if (cell) occupied.set(cell.square, cell);
    }
  }

  if (historyLen === prev.historyLen + 1 && lastMove) {
    const nextIds: Record<string, string> = { ...prev.ids };
    const movedId = nextIds[lastMove.from];
    delete nextIds[lastMove.from];
    if (movedId) {
      nextIds[lastMove.to] = movedId;
    }

    // Also slide the rook when castling.
    const movedPiece = occupied.get(lastMove.to);
    if (movedPiece?.type === "k") {
      const rookShift = CASTLING_ROOK_MAP[`${lastMove.from}->${lastMove.to}`];
      if (rookShift && nextIds[rookShift.from]) {
        nextIds[rookShift.to] = nextIds[rookShift.from];
        delete nextIds[rookShift.from];
      }
    }

    // Prune captured / empty squares (handles en passant cleanly).
    for (const sq of Object.keys(nextIds)) {
      if (!occupied.has(sq)) {
        delete nextIds[sq];
      }
    }

    let seq = prev.seq;
    for (const [sq, cell] of occupied.entries()) {
      if (!nextIds[sq]) {
        seq += 1;
        nextIds[sq] = `${cell.color}${cell.type}-${sq}-${seq}`;
      }
    }

    return { fen, historyLen, ids: nextIds, seq };
  }

  // Multi-ply jump (e.g. reconnect): reset cleanly.
  const fresh = buildInitialPieceIds(board, prev.seq);
  return { fen, historyLen, ids: fresh.ids, seq: fresh.seq };
}

function squareToCoords(square: string): { row: number; col: number } | null {
  if (square.length !== 2) return null;
  const col = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square[1]);
  if (col < 0 || Number.isNaN(rank) || rank < 1 || rank > 8) return null;
  return { row: 8 - rank, col };
}

function isPieceType(value: string): value is ChessPieceType {
  return (
    value === "p" ||
    value === "n" ||
    value === "b" ||
    value === "r" ||
    value === "q" ||
    value === "k"
  );
}

interface ChessPieceSvgProps {
  type: ChessPieceType;
  color: ChessColor;
  className?: string;
}

/**
 * Crisp Staunton-style SVG chess pieces (45x45 viewBox) with subtle ivory/ebony
 * shading and contrasting internal detail strokes for both maple & walnut squares.
 */
function ChessPieceSvg({ type, color, className }: ChessPieceSvgProps) {
  const uid = useId().replace(/:/g, "");
  const gradId = `cp-${color}-${uid}`;
  const isWhite = color === "w";
  const fill = `url(#${gradId})`;
  const stroke = isWhite ? "#1c1916" : "#0e0c0a";
  const detail = isWhite ? "#24201c" : "#e8dfd0";
  const eyeFill = isWhite ? "#1c1916" : "#efe6d8";

  return (
    <svg
      viewBox="0 0 45 45"
      className={cn("select-none pointer-events-none block", className)}
      aria-hidden="true"
    >
      <defs>
        {isWhite ? (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="68%" stopColor="#f6efe1" />
            <stop offset="100%" stopColor="#e2d5bc" />
          </linearGradient>
        ) : (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#433e39" />
            <stop offset="55%" stopColor="#23201d" />
            <stop offset="100%" stopColor="#12100e" />
          </linearGradient>
        )}
      </defs>

      {type === "p" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" />
          {!isWhite && (
            <>
              <path
                d="M14.5 36.2h16"
                fill="none"
                stroke={detail}
                strokeWidth="1.15"
              />
              <path
                d="M19.2 15.8c1 .55 2.1.85 3.3.85s2.3-.3 3.3-.85"
                fill="none"
                stroke={detail}
                strokeWidth="1"
              />
            </>
          )}
        </g>
      )}

      {type === "r" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <g fill="none" stroke={detail} strokeWidth={isWhite ? "1.1" : "1.15"}>
            <path d="M12 35.5h21" />
            <path d="M13 31.5h19" />
            <path d="M14 29.5h17" />
            <path d="M14 16.5h17" />
            <path d="M11 14h23" />
          </g>
        </g>
      )}

      {type === "n" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="9.5" cy="25.5" r="0.6" fill={eyeFill} stroke={eyeFill} />
          <ellipse
            cx="14.9"
            cy="15.8"
            rx="0.6"
            ry="1.45"
            transform="rotate(30 14.9 15.8)"
            fill={eyeFill}
            stroke={eyeFill}
          />
          {!isWhite && (
            <>
              <path
                d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z"
                fill={detail}
                stroke="none"
              />
              <path
                d="M16.5 36.2h17.8"
                fill="none"
                stroke={detail}
                strokeWidth="1.1"
              />
            </>
          )}
        </g>
      )}

      {type === "b" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <g fill="none" stroke={detail} strokeWidth="1.3">
            <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" />
          </g>
        </g>
      )}

      {type === "q" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="6" cy="12" r="2.5" />
          <circle cx="14" cy="9" r="2.5" />
          <circle cx="22.5" cy="8" r="2.5" />
          <circle cx="31" cy="9" r="2.5" />
          <circle cx="39" cy="12" r="2.5" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <g fill="none" stroke={detail} strokeWidth={isWhite ? "1.1" : "1.2"}>
            <path d="M11 30c3.5-1 18.5-1 22 0" />
            <path d="M12 33.5c6-1 15-1 21 0" />
            <path d="M11 38.5a35 35 1 0 0 23 0" />
          </g>
        </g>
      )}

      {type === "k" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22.5 11.63V6M20 8h5" fill="none" strokeWidth="1.8" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <g fill="none" stroke={detail} strokeWidth="1.25">
            <path d="M11.5 30c5.5-3 15.5-3 21 0" />
            <path d="M11.5 33.5c5.5-3 15.5-3 21 0" />
            <path d="M11.5 37c5.5-3 15.5-3 21 0" />
          </g>
          {!isWhite && (
            <path
              d="M32 29.5s8.5-4 6.03-9.65C34.15 14 25 18 22.5 24.5l.01 2.1-.01-2.1C20 18 9.906 14 6.997 19.85c-2.497 5.65 4.853 9 4.853 9"
              fill="none"
              stroke={detail}
              strokeWidth="1.05"
            />
          )}
        </g>
      )}
    </svg>
  );
}

interface PendingPromotion {
  from: string;
  to: string;
  color: ChessColor;
  options: ChessMoveAction[];
}

interface SeatCardProps {
  player: SeatConfig;
  color: ChessColor;
  isActive: boolean;
  capturedPieces: string[];
  advantage: number;
  badge?: string;
}

function ChessSeatCard({
  player,
  color,
  isActive,
  capturedPieces,
  advantage,
  badge,
}: SeatCardProps) {
  const capturedColor: ChessColor = color === "w" ? "b" : "w";

  return (
    <div className="flex flex-col gap-1.5">
      <TableSeat
        player={player}
        isActive={isActive}
        subtitle={color === "w" ? "White" : "Black"}
        badge={badge}
        compact
        className="w-full justify-between"
      >
        <span
          title={color === "w" ? "Playing White" : "Playing Black"}
          className={cn(
            "ml-auto w-5 h-5 rounded-md border shrink-0 shadow-inner",
            color === "w"
              ? "bg-gradient-to-b from-[#fffdf8] to-[#e2d5bc] border-stone-400/70"
              : "bg-gradient-to-b from-[#3c3732] to-[#151311] border-white/25"
          )}
        />
      </TableSeat>

      <div className="min-h-[22px] px-2 flex items-center gap-1 flex-wrap">
        {capturedPieces.length > 0 ? (
          <div className="flex items-center -space-x-1">
            {capturedPieces.map((symbol, idx) =>
              isPieceType(symbol) ? (
                <span
                  key={`${symbol}-${idx}`}
                  className="inline-flex items-center justify-center rounded-full"
                  style={{
                    filter:
                      capturedColor === "b"
                        ? "drop-shadow(0 0 1px rgba(245,240,230,0.45))"
                        : "drop-shadow(0 1px 1px rgba(0,0,0,0.6))",
                  }}
                >
                  <ChessPieceSvg
                    type={symbol}
                    color={capturedColor}
                    className="w-4 h-4"
                  />
                </span>
              ) : null
            )}
          </div>
        ) : (
          <span className="text-[10px] text-white/30 italic">No captures</span>
        )}
        {advantage > 0 && (
          <span className="ml-1 px-1.5 py-0.2 rounded-md bg-[#d9ab4e]/18 border border-[#d9ab4e]/35 text-[10px] font-mono font-semibold text-[#f4c761]">
            +{advantage}
          </span>
        )}
      </div>
    </div>
  );
}

export default function Board({
  view,
  viewerId,
  isMyTurn,
  canAct,
  legalActions,
  onAction,
  settings,
  isSpectator = false,
}: GameBoardProps<ChessView, ChessAction>) {
  const [flipOffset, setFlipOffset] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  const [pieceTracker, setPieceTracker] = useState<PieceIdTracker>(() => {
    const initial = buildInitialPieceIds(view.board, 0);
    return {
      fen: view.fen,
      historyLen: view.historySan.length,
      ids: initial.ids,
      seq: initial.seq,
    };
  });

  if (pieceTracker.fen !== view.fen) {
    const next = reconcilePieceIds(
      pieceTracker,
      view.fen,
      view.historySan.length,
      view.lastMove,
      view.board
    );
    setPieceTracker(next);
  }

  const historyScrollRef = useRef<HTMLDivElement | null>(null);

  const isFinished = view.phase === "finished" || view.result !== null;
  const canInteract = !isSpectator && !isFinished && isMyTurn && canAct;

  // Auto-orient to viewer's color; manual toggle flips from that baseline.
  const autoFlipped = !isSpectator && viewerId === view.blackId;
  const isFlipped = autoFlipped !== flipOffset;

  const moveActions = useMemo(
    () =>
      legalActions.filter(
        (action): action is ChessMoveAction => action.type === "move"
      ),
    [legalActions]
  );

  const canResign = useMemo(
    () => canInteract && legalActions.some((action) => action.type === "resign"),
    [canInteract, legalActions]
  );

  // Map: fromSquare -> (toSquare -> matching move actions, 4 for promotions)
  const movesByOrigin = useMemo(() => {
    const map = new Map<string, Map<string, ChessMoveAction[]>>();
    for (const action of moveActions) {
      let targets = map.get(action.from);
      if (!targets) {
        targets = new Map<string, ChessMoveAction[]>();
        map.set(action.from, targets);
      }
      const list = targets.get(action.to);
      if (list) list.push(action);
      else targets.set(action.to, [action]);
    }
    return map;
  }, [moveActions]);

  const squareLookup = useMemo(() => {
    const map = new Map<string, ChessBoardSquare>();
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const cell = view.board[r][c];
        if (cell) map.set(cell.square, cell);
      }
    }
    return map;
  }, [view.board]);

  const selectedTargets = useMemo(() => {
    if (!selectedSquare) return new Map<string, ChessMoveAction[]>();
    return (
      movesByOrigin.get(selectedSquare) ?? new Map<string, ChessMoveAction[]>()
    );
  }, [movesByOrigin, selectedSquare]);

  // Clear transient interaction state when position or turn authority changes.
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [view.fen, canInteract]);

  useEffect(() => {
    if (!canResign || isFinished) {
      setConfirmResign(false);
    }
  }, [canResign, isFinished]);

  // Keep SAN move history scrolled to the latest ply.
  useEffect(() => {
    const el = historyScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [view.historySan.length]);

  // Escape cancels selection, promotion picker, or resign confirmation.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setSelectedSquare(null);
      setPendingPromotion(null);
      setConfirmResign(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const movePairs = useMemo(() => {
    const pairs: { moveNumber: number; white: string; black?: string }[] = [];
    for (let i = 0; i < view.historySan.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: view.historySan[i],
        black: view.historySan[i + 1],
      });
    }
    return pairs;
  }, [view.historySan]);

  const whitePlayer = view.players.find((p) => p.id === view.whiteId) ?? view.players[0];
  const blackPlayer = view.players.find((p) => p.id === view.blackId) ?? view.players[1];

  const topColor: ChessColor = isFlipped ? "w" : "b";
  const bottomColor: ChessColor = isFlipped ? "b" : "w";
  const topPlayer = topColor === "w" ? whitePlayer : blackPlayer;
  const bottomPlayer = bottomColor === "w" ? whitePlayer : blackPlayer;

  const displayRows = isFlipped ? INDICES_DESC : INDICES_ASC;
  const displayCols = isFlipped ? INDICES_DESC : INDICES_ASC;
  const moveDuration = animDuration(settings.animationSpeed, 0.22);

  function getSeatBadge(player: SeatConfig | undefined, color: ChessColor): string | undefined {
    if (!player) return undefined;
    if (view.result) {
      if (view.resignedBy === player.id) return "Resigned";
      if (!view.result.isDraw && view.result.winners.includes(player.id)) {
        return "Winner";
      }
      if (view.result.isDraw) return "Draw";
      return undefined;
    }
    if (view.inCheck && view.turnColor === color) {
      return "Check";
    }
    return undefined;
  }

  function handleSquareClick(square: string) {
    if (!canInteract) return;
    if (pendingPromotion) {
      setPendingPromotion(null);
      setSelectedSquare(null);
      return;
    }

    const piece = squareLookup.get(square) ?? null;

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    // Attempt to move the currently selected piece to this square.
    if (selectedSquare) {
      const options = selectedTargets.get(square);
      if (options && options.length > 0) {
        if (options.length === 1) {
          onAction(options[0]);
          setSelectedSquare(null);
          return;
        }
        const mover = squareLookup.get(selectedSquare);
        setPendingPromotion({
          from: selectedSquare,
          to: square,
          color: mover?.color ?? view.turnColor,
          options,
        });
        return;
      }
    }

    // Select a friendly piece with at least one legal move (or highlight any friendly piece).
    if (piece && piece.color === view.turnColor) {
      setSelectedSquare(square);
      return;
    }

    setSelectedSquare(null);
  }

  function handlePromotionSelect(piece: PromotionPiece) {
    if (!pendingPromotion) return;
    const chosen = pendingPromotion.options.find(
      (opt) => opt.promotion === piece
    );
    setPendingPromotion(null);
    setSelectedSquare(null);
    if (chosen) {
      onAction(chosen);
    }
  }

  function handleConfirmResign() {
    if (!canResign) return;
    setConfirmResign(false);
    onAction({ type: "resign" });
  }

  const selectedPiece = selectedSquare
    ? squareLookup.get(selectedSquare) ?? null
    : null;

  // Compute promotion picker visual placement inside the 8x8 board.
  const promotionPlacement = useMemo(() => {
    if (!pendingPromotion) return null;
    const coords = squareToCoords(pendingPromotion.to);
    if (!coords) return null;
    const visCol = isFlipped ? 7 - coords.col : coords.col;
    const visRow = isFlipped ? 7 - coords.row : coords.row;
    const atBottom = visRow >= 4;
    const orderedPieces: readonly PromotionPiece[] = atBottom
      ? [...PROMOTION_PIECES].reverse()
      : PROMOTION_PIECES;
    return { visCol, atBottom, orderedPieces };
  }, [pendingPromotion, isFlipped]);

  if (!topPlayer || !bottomPlayer) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-white/70">
        Waiting for two players to take their seats...
      </div>
    );
  }

  const topCaptured =
    topColor === "w" ? view.capturedByWhite : view.capturedByBlack;
  const bottomCaptured =
    bottomColor === "w" ? view.capturedByWhite : view.capturedByBlack;
  const topAdvantage =
    topColor === "w" ? view.materialAdvantage : -view.materialAdvantage;
  const bottomAdvantage =
    bottomColor === "w" ? view.materialAdvantage : -view.materialAdvantage;

  return (
    <div className="flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 py-3 sm:px-6 sm:py-4 flex flex-col lg:flex-row items-center lg:items-center justify-start lg:justify-center gap-4 lg:gap-6 select-none">
      {/* ─── CHESSBOARD WITH BEVELED DARK-WALNUT FRAME ─── */}
      <div className="w-full max-w-[min(94vw,calc(100vh-8.5rem),640px)] aspect-square shrink-0">
        <div
          className="relative w-full h-full rounded-2xl p-2.5 sm:p-3.5"
          style={{
            background:
              "linear-gradient(145deg, #543824 0%, #3a2416 42%, #29180e 78%, #1e1109 100%)",
            boxShadow:
              "0 26px 64px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 224, 172, 0.28), inset 0 -2px 6px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(214, 169, 96, 0.24)",
          }}
        >
          {/* Inner brass pinstripe bevel */}
          <div
            className="relative w-full h-full rounded-lg p-[2px]"
            style={{
              background:
                "linear-gradient(145deg, rgba(214, 169, 96, 0.42), rgba(92, 62, 36, 0.55) 50%, rgba(214, 169, 96, 0.28))",
              boxShadow: "inset 0 2px 6px rgba(0, 0, 0, 0.65)",
            }}
          >
            {/* 8x8 Playable Grid */}
            <LayoutGroup id="chess-board-pieces">
              <div
                role="grid"
                aria-label="Chess board"
                className="relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-[6px] overflow-hidden"
              >
                {displayRows.map((row, visRow) =>
                  displayCols.map((col, visCol) => {
                    const square = `${FILES[col]}${8 - row}`;
                    const isLight = (row + col) % 2 === 0;
                    const piece = view.board[row][col];
                    const isSelected = selectedSquare === square;
                    const isLastMoveFrom = view.lastMove?.from === square;
                    const isLastMoveTo = view.lastMove?.to === square;
                    const isLastMove = isLastMoveFrom || isLastMoveTo;
                    const isCheckedKing =
                      view.inCheck && view.checkSquare === square;
                    const isLegalTarget =
                      canInteract && selectedTargets.has(square);

                    const isEnPassantCapture = Boolean(
                      isLegalTarget &&
                        !piece &&
                        selectedPiece?.type === "p" &&
                        selectedSquare &&
                        selectedSquare[0] !== square[0]
                    );
                    const isCaptureTarget = Boolean(
                      isLegalTarget && (piece !== null || isEnPassantCapture)
                    );

                    const showRank = visCol === 0;
                    const showFile = visRow === 7;
                    const coordColor = isLight
                      ? "text-[#7a502c]/85"
                      : "text-[#f4dfc0]/85";
                    const pieceLayoutId = pieceTracker.ids[square];

                    const isInteractive =
                      canInteract &&
                      (isLegalTarget ||
                        (piece !== null && piece.color === view.turnColor));

                    return (
                      <button
                        key={square}
                        type="button"
                        role="gridcell"
                        aria-label={
                          piece
                            ? `${square}, ${piece.color === "w" ? "white" : "black"} ${piece.type}`
                            : square
                        }
                        onClick={() => handleSquareClick(square)}
                        className={cn(
                          "relative w-full h-full flex items-center justify-center p-0 m-0 border-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#f4c761]",
                          isInteractive ? "cursor-pointer" : "cursor-default"
                        )}
                        style={{
                          backgroundColor: isLight ? "#f0d9b5" : "#9e7045",
                        }}
                      >
                        {/* Last move warm golden tint */}
                        {isLastMove && (
                          <span
                            className="absolute inset-0 pointer-events-none"
                            style={{
                              backgroundColor: isLight
                                ? "rgba(244, 202, 74, 0.44)"
                                : "rgba(222, 178, 48, 0.44)",
                            }}
                          />
                        )}

                        {/* Selected square highlight */}
                        {isSelected && (
                          <span
                            className="absolute inset-0 pointer-events-none ring-2 ring-inset ring-[#fff1c2]/80"
                            style={{
                              backgroundColor: "rgba(244, 199, 97, 0.56)",
                            }}
                          />
                        )}

                        {/* Pulsing crimson radial glow on king in check */}
                        {isCheckedKing && (
                          <motion.span
                            aria-hidden="true"
                            className="absolute inset-0 pointer-events-none"
                            animate={{
                              opacity: [0.72, 1, 0.72],
                              scale: [0.98, 1.04, 0.98],
                            }}
                            transition={{
                              duration: 1.15,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                            style={{
                              background:
                                "radial-gradient(circle, rgba(239, 68, 68, 0.94) 0%, rgba(220, 38, 38, 0.62) 48%, rgba(127, 29, 29, 0) 78%)",
                            }}
                          />
                        )}

                        {/* Subtle rank (1–8) & file (a–h) edge coordinates */}
                        {showRank && (
                          <span
                            className={cn(
                              "absolute top-0.5 left-1 text-[9px] sm:text-[10px] font-mono font-bold leading-none pointer-events-none",
                              coordColor
                            )}
                          >
                            {8 - row}
                          </span>
                        )}
                        {showFile && (
                          <span
                            className={cn(
                              "absolute bottom-0.5 right-1 text-[9px] sm:text-[10px] font-mono font-bold leading-none pointer-events-none",
                              coordColor
                            )}
                          >
                            {FILES[col]}
                          </span>
                        )}

                        {/* Legal destination hint (dot for quiet, hollow ring for capture) */}
                        {settings.showHints && isLegalTarget && !isCaptureTarget && (
                          <span
                            aria-hidden="true"
                            className="relative z-10 w-[30%] h-[30%] rounded-full bg-black/26 pointer-events-none shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
                          />
                        )}
                        {settings.showHints && isLegalTarget && isCaptureTarget && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-[6%] z-10 rounded-full border-[4px] sm:border-[5px] border-black/30 pointer-events-none"
                          />
                        )}

                        {/* Piece with smooth Framer Motion layoutId transition */}
                        {piece && pieceLayoutId && (
                          <motion.div
                            key={pieceLayoutId}
                            layoutId={pieceLayoutId}
                            layout="position"
                            transition={{
                              type: "spring",
                              stiffness: Math.round(520 / (moveDuration / 0.22)),
                              damping: 38,
                              mass: 0.72,
                            }}
                            className={cn(
                              "relative z-20 w-[86%] h-[86%] flex items-center justify-center pointer-events-none",
                              isSelected && "scale-[1.06]"
                            )}
                            style={{
                              filter:
                                piece.color === "w"
                                  ? "drop-shadow(0 2px 2.5px rgba(0, 0, 0, 0.42))"
                                  : "drop-shadow(0 2px 3px rgba(0, 0, 0, 0.56))",
                            }}
                          >
                            <ChessPieceSvg
                              type={piece.type}
                              color={piece.color}
                              className="w-full h-full"
                            />
                          </motion.div>
                        )}
                      </button>
                    );
                  })
                )}

                {/* Inline Pawn Promotion Picker */}
                <AnimatePresence>
                  {pendingPromotion && promotionPlacement && (
                    <motion.div
                      key="promotion-overlay"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                      onClick={() => {
                        setPendingPromotion(null);
                        setSelectedSquare(null);
                      }}
                      className="absolute inset-0 z-30 bg-black/42 backdrop-blur-[1px]"
                    >
                      <motion.div
                        initial={{
                          opacity: 0,
                          scale: 0.9,
                          y: promotionPlacement.atBottom ? 10 : -10,
                        }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{
                          opacity: 0,
                          scale: 0.92,
                          y: promotionPlacement.atBottom ? 8 : -8,
                        }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute flex flex-col rounded-xl overflow-hidden bg-[#1b1713]/96 border border-[#d9ab4e]/70 shadow-[0_18px_42px_rgba(0,0,0,0.82)]"
                        style={{
                          left: `${promotionPlacement.visCol * 12.5}%`,
                          width: "12.5%",
                          ...(promotionPlacement.atBottom
                            ? { bottom: 0 }
                            : { top: 0 }),
                        }}
                      >
                        {promotionPlacement.orderedPieces.map((promo) => (
                          <button
                            key={promo}
                            type="button"
                            title={`Promote to ${PROMOTION_LABELS[promo]}`}
                            aria-label={`Promote to ${PROMOTION_LABELS[promo]}`}
                            onClick={() => handlePromotionSelect(promo)}
                            className="aspect-square w-full flex items-center justify-center bg-[#f4e6cc]/95 hover:bg-[#f4c761] border-b last:border-b-0 border-black/15 transition-colors cursor-pointer p-1"
                          >
                            <ChessPieceSvg
                              type={promo}
                              color={pendingPromotion.color}
                              className="w-[88%] h-[88%]"
                            />
                          </button>
                        ))}
                        <button
                          type="button"
                          title="Cancel promotion"
                          aria-label="Cancel promotion"
                          onClick={() => {
                            setPendingPromotion(null);
                            setSelectedSquare(null);
                          }}
                          className="w-full py-1 flex items-center justify-center bg-[#181410] hover:bg-white/10 text-white/75 hover:text-white transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </LayoutGroup>
          </div>
        </div>
      </div>

      {/* ─── SIDEBAR: SEATS, CAPTURES, SAN HISTORY & CONTROLS ─── */}
      <aside className="w-full max-w-[min(94vw,640px)] lg:w-80 xl:w-[340px] lg:h-[min(calc(100vh-8.5rem),640px)] flex flex-col gap-3 shrink-0 pb-4 lg:pb-0">
        {/* Top Seat (opponent from current visual orientation) */}
        <ChessSeatCard
          player={topPlayer}
          color={topColor}
          isActive={
            !isFinished && view.currentPlayerIds.includes(topPlayer.id)
          }
          capturedPieces={topCaptured}
          advantage={topAdvantage}
          badge={getSeatBadge(topPlayer, topColor)}
        />

        {/* Scrollable 2-column SAN Move History */}
        <div className="flex-1 min-h-[150px] max-h-56 lg:max-h-none flex flex-col rounded-2xl bg-black/42 backdrop-blur-md border border-white/10 shadow-lg overflow-hidden">
          <div className="px-3.5 py-2 border-b border-white/8 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#f0e6d2]">
              <ScrollText className="w-3.5 h-3.5 text-[#d9ab4e]" />
              <span>Moves</span>
            </div>
            <div className="flex items-center gap-2">
              {view.inCheck && !isFinished && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600/25 border border-rose-400/45 text-[10px] font-semibold text-rose-200">
                  <ShieldAlert className="w-2.5 h-2.5" />
                  Check
                </span>
              )}
              <span className="text-[11px] font-mono text-white/45">
                {view.historySan.length === 0
                  ? "0 moves"
                  : `${Math.ceil(view.historySan.length / 2)} ${
                      Math.ceil(view.historySan.length / 2) === 1
                        ? "turn"
                        : "turns"
                    }`}
              </span>
            </div>
          </div>

          <div
            ref={historyScrollRef}
            className="flex-1 min-h-0 overflow-y-auto px-2 py-1.5"
          >
            {movePairs.length === 0 ? (
              <div className="h-full min-h-[88px] flex items-center justify-center text-xs text-white/38 italic">
                White moves first
              </div>
            ) : (
              <div className="space-y-0.5 font-mono text-xs">
                {movePairs.map((pair, rowIdx) => {
                  const whitePly = rowIdx * 2;
                  const blackPly = rowIdx * 2 + 1;
                  const isWhiteLatest = whitePly === view.historySan.length - 1;
                  const isBlackLatest = blackPly === view.historySan.length - 1;

                  return (
                    <div
                      key={pair.moveNumber}
                      className={cn(
                        "grid grid-cols-[2.25rem_1fr_1fr] items-center rounded-lg px-1.5 py-1",
                        rowIdx % 2 === 1 && "bg-white/[0.03]"
                      )}
                    >
                      <span className="text-white/40 text-[11px]">
                        {pair.moveNumber}.
                      </span>
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[#f5f0e6] truncate",
                          isWhiteLatest &&
                            "bg-[#d9ab4e]/22 text-[#f4c761] font-semibold"
                        )}
                      >
                        {pair.white}
                      </span>
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[#d8d0c2] truncate",
                          isBlackLatest &&
                            "bg-[#d9ab4e]/22 text-[#f4c761] font-semibold"
                        )}
                      >
                        {pair.black ?? ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Seat (viewer from current visual orientation) */}
        <ChessSeatCard
          player={bottomPlayer}
          color={bottomColor}
          isActive={
            !isFinished && view.currentPlayerIds.includes(bottomPlayer.id)
          }
          capturedPieces={bottomCaptured}
          advantage={bottomAdvantage}
          badge={getSeatBadge(bottomPlayer, bottomColor)}
        />

        {/* Utility Action Bar: Flip Board & Resign (with inline confirm) */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setFlipOffset((prev) => !prev)}
            className="flex-1 min-w-[116px]"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            Flip Board
          </Button>

          {!isSpectator && !isFinished && (
            <AnimatePresence mode="wait" initial={false}>
              {confirmResign ? (
                <motion.div
                  key="resign-confirm"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 min-w-[148px] flex items-center gap-1.5 rounded-lg bg-rose-950/65 border border-rose-400/35 px-2 py-1"
                >
                  <span className="text-[11px] font-medium text-rose-100 mr-auto pl-0.5">
                    Resign?
                  </span>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={handleConfirmResign}
                    className="h-6 px-2 text-[11px]"
                  >
                    Yes
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmResign(false)}
                    className="h-6 px-2 text-[11px]"
                  >
                    No
                  </Button>
                </motion.div>
              ) : (
                <motion.div
                  key="resign-button"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 min-w-[116px]"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canResign}
                    onClick={() => setConfirmResign(true)}
                    className="w-full hover:border-rose-400/50 hover:text-rose-200 hover:bg-rose-500/10"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Resign
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </aside>
    </div>
  );
}
