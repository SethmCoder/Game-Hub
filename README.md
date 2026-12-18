# Parlor — Digital Game Room Platform

A polished, full-stack tabletop gaming website built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Framer Motion**, and **Supabase**—ready to run locally or deploy to **Vercel + Supabase**.

## Included Games (12 Fully Playable)

### Card Games
1. **Texas Hold'em Poker** — 2–6 players, blinds, heads-up rules, all-in side pots, 7-card hand evaluator, Monte Carlo / pot-odds AI.
2. **Blackjack** — 1–4 seats vs S17 dealer, 6-deck shoe, hit/stand/double/split, 3:2 natural payouts, basic strategy + Hi-Lo counting AI.
3. **Go Fish** — 2–4 players, 4-of-a-kind books, fishing pond, information-set memory AI.
4. **Crazy Eights** — 2–4 players, wild 8s with suit picker, reshuffle, suit-tracking AI.
5. **War** — 2 players, classic flips, 3-card tiebreaker wars, configurable battle limit, optional auto-play toggle.
6. **Straight Rummy** — 2–4 players, sets & runs, lay-offs, discard pickup rules, deadwood-minimizing AI.
7. **Klondike Solitaire** — Solo, Draw-1 / Draw-3, 40-move undo, hints, auto-complete, timer & scoring.

### Board & Tile Games
8. **Mahjong (Hong Kong Old Style)** — 4 players, 136 tiles (Dots, Bamboo, Characters, Winds, Dragons), Chow/Pung/Kong claim priority, HKOS faan scoring, shanten + ukeire AI.
9. **Chess** — 2 players, `chess.js` FIDE rules (castling, en passant, promotion, threefold repetition, 50-move rule), local **Stockfish 17** single-threaded WASM Web Worker AI (with pure-TS alpha-beta fallback).
10. **Checkers** — 2 players, American 8×8 draughts, mandatory jumps, multi-jump chains, king promotion, alpha-beta minimax AI.
11. **Backgammon** — 2 players, bar re-entry, blot hitting, official max-dice / higher-die rules, gammon/backgammon scoring, 1-ply/2-ply expectiminimax AI.
12. **Connect Four** — 2 players, animated gravity drops, negamax alpha-beta + transposition table AI.

All computer opponents run **100% locally** with zero external LLM APIs or inference costs, across **Easy**, **Medium**, and **Hard** difficulties, and receive only the sanitized player view (never hidden opponent cards or tiles).

## Architecture Highlights

- **Single-Player & Local Pass-and-Play**: Run directly in the browser using the shared pure-TypeScript game engines with automatic `localStorage` resume and a privacy shield overlay when passing a device in hidden-information games. Works immediately without Supabase.
- **Zero-Leak Server-Authoritative Multiplayer**:
  - Full authoritative game state is stored in `public.room_states` with **RLS enabled and zero client policies**—accessible only via `SUPABASE_SERVICE_ROLE_KEY` inside Next.js Route Handlers.
  - Clients submit moves to `POST /api/rooms/[roomId]/move`, where the server verifies turn order and legality, runs queued AI seats using sanitized views, and commits with optimistic concurrency (`version = version + 1`).
  - Supabase Realtime broadcasts lightweight `rooms` version updates, presence (connected/away), and `room_messages` chat; each client fetches its own filtered view from `GET /api/rooms/[roomId]/state`.
- **Modular Registry**: Add a new game by implementing `GameEngine`, `GameAI`, and `Board.tsx` under `src/games/<slug>/` and registering it in `src/games/metadata.ts`, `src/games/registry.ts`, and `src/games/boards.tsx`.

## Running Locally

### 1. Install dependencies

```bash
npm install
```

The `postinstall` script automatically copies the single-threaded Stockfish 17 JS & WASM files into `public/engines/stockfish/`.

### 2. Start playing immediately (Guest / Local / vs AI)

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). All 12 games work immediately in single-player vs AI and local pass-and-play modes without any environment variables.

### 3. Enable Accounts, Profiles, Friends & Online Multiplayer (Supabase)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
3. Copy `.env.example` to `.env.local` and fill in your project keys (found under **Project Settings → API**):

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
CRON_SECRET=any-random-string
```

4. In Supabase **Authentication → URL Configuration**, add:
   - Site URL: `http://localhost:3000` (or your Vercel URL in production)
   - Redirect URL: `http://localhost:3000/auth/callback` (and `https://your-domain.vercel.app/auth/callback`)

5. Restart `npm run dev`.

## Deploying to Vercel

1. Push this repository to GitHub (or GitLab/Bitbucket).
2. Import the repository in [vercel.com](https://vercel.com).
3. Add the environment variables from `.env.example` in Vercel **Project Settings → Environment Variables** (`NEXT_PUBLIC_SITE_URL` set to your `https://...vercel.app` URL).
4. Deploy! `npm run build` automatically copies the Stockfish WASM bundle into `public/engines/stockfish/` and builds the Next.js app.
5. `vercel.json` schedules a cleanup cron (`/api/rooms/cleanup`) every 6 hours to mark inactive waiting/playing rooms as `abandoned`.

## Scripts & Testing

```bash
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint
npm test            # Vitest engine, sanitization & AI self-play suite
npm run build       # Copy Stockfish + Next.js production build
```
