import type { GameSlug } from "@/lib/game-engine/types";
import { EXPANSION_TUTORIALS } from "./expansion-metadata";

export type TutorialVisual =
  | {
      kind: "cards";
      items: { label: string; red?: boolean; highlight?: boolean; dim?: boolean; tag?: string }[];
      caption?: string;
    }
  | {
      kind: "tiles";
      groups: {
        label: string;
        tiles: { top: string; sub: string; color?: string; highlight?: boolean }[];
      }[];
      caption?: string;
    }
  | {
      kind: "keys";
      bindings: { keys: string[]; action: string }[];
      caption?: string;
    }
  | {
      kind: "scores";
      rows: { label: string; value: string; highlight?: boolean }[];
      caption?: string;
    }
  | {
      kind: "flow";
      nodes: { title: string; sub?: string }[];
      caption?: string;
    }
  | {
      kind: "grid";
      cols: number;
      cells: { bg: string; text?: string; ring?: boolean }[];
      caption?: string;
    };

export interface TutorialStep {
  title: string;
  body: string;
  tip?: string;
  visual?: TutorialVisual;
  quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

export const GAME_TUTORIALS = {
  poker: [
    {
      title: "The Goal: Best 5-Card Hand",
      body: "You get 2 private hole cards. Five shared community cards are dealt face up in the center. Build the strongest 5-card poker hand from any mix of those 7 cards—or make everyone else fold.",
      visual: {
        kind: "cards",
        items: [
          { label: "A♠", highlight: true, tag: "You" },
          { label: "K♠", highlight: true, tag: "You" },
          { label: "Q♠", highlight: true },
          { label: "J♠", highlight: true },
          { label: "10♠", highlight: true },
        ],
        caption: "Royal Flush — the highest possible hand in Hold'em.",
      },
    },
    {
      title: "Four Betting Streets",
      body: "Two forced bets (Small Blind and Big Blind) seed the pot each hand. Action then flows clockwise across Pre-Flop, Flop (3 cards), Turn (1 card), and River (1 card).",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Pre-Flop", sub: "2 hole cards" },
          { title: "Flop", sub: "+3 board" },
          { title: "Turn", sub: "+1 board" },
          { title: "River", sub: "+1 board" },
        ],
      },
      tip: "Acting later in the round is a big advantage because you see what opponents do first.",
    },
    {
      title: "Your Actions & Side Pots",
      body: "Check (bet $0 if no one raised), Call (match the current bet), Raise, or Fold. If a short-stacked player goes All-In, the table automatically splits the pot into a Main Pot and Side Pot.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Check", value: "$0" },
          { label: "Call", value: "Match" },
          { label: "Raise", value: "Increase", highlight: true },
          { label: "Fold", value: "Exit" },
          { label: "All-In", value: "Full Stack", highlight: true },
        ],
      },
    },
    {
      title: "Quick Hand Check",
      body: "You can mix 0, 1, or both of your hole cards with the 5 community cards. Test your hand-ranking instinct before sitting down.",
      quiz: {
        question: "Which 5-card hand beats a Flush (five cards of the same suit)?",
        options: ["A Straight (five in a row)", "A Full House (three of a kind + pair)", "Three of a Kind"],
        correctIndex: 1,
        explanation: "Full House ranks directly above a Flush, which ranks above a Straight and Three of a Kind.",
      },
    },
  ],

  blackjack: [
    {
      title: "Get Closer to 21 Than the Dealer",
      body: "You play directly against the dealer—not the other seats. Number cards count as face value, J/Q/K count as 10, and Aces count as 1 or 11 (whichever helps you without busting).",
      visual: {
        kind: "cards",
        items: [
          { label: "A♣", highlight: true, tag: "11" },
          { label: "J♥", red: true, highlight: true, tag: "10" },
        ],
        caption: "Natural Blackjack = 21 on your first two cards (pays 3:2!).",
      },
    },
    {
      title: "Hit, Stand, Double & Split",
      body: "Place a chip wager to deal. On your turn, Hit to take another card, Stand to keep your total, Double to double your bet for exactly one more card, or Split a matching pair into two separate hands.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Hit", value: "+1 Card" },
          { label: "Stand", value: "Hold" },
          { label: "Double", value: "2× Bet, 1 Card", highlight: true },
          { label: "Split", value: "2 Hands" },
          { label: "Dealer Rule", value: "Stands 17+" },
        ],
      },
      tip: "Keyboard shortcuts work right at the table: H = Hit, S = Stand, D = Double, P = Split.",
    },
    {
      title: "Payouts & Soft Hands",
      body: "A 'Soft' hand includes an Ace counted as 11 (like A-6 = Soft 17)—you cannot bust by hitting it once. Ties ('Push') return your original bet.",
      quiz: {
        question: "You hold 10♠ + 6♦ (16) and the dealer's face-up card is a 5♣. What's classic basic strategy?",
        options: ["Stand and let the dealer risk busting", "Always hit until 20", "Split the 10 and 6"],
        correctIndex: 0,
        explanation: "When the dealer shows a weak 2–6, they must hit to 17 and bust often—standing on stiff 12–16 protects your hand.",
      },
    },
  ],

  "go-fish": [
    {
      title: "Collect Four-of-a-Kind Books",
      body: "Whenever you hold all four cards of the same rank, they automatically lay down as a Book. Whoever collects the most of the 13 books wins.",
      visual: {
        kind: "cards",
        items: [
          { label: "7♠", highlight: true },
          { label: "7♥", red: true, highlight: true },
          { label: "7♣", highlight: true },
          { label: "7♦", red: true, highlight: true },
        ],
        caption: "1 completed book of 7s.",
      },
    },
    {
      title: "Ask an Opponent",
      body: "Click any card in your hand to choose its rank, click an opponent's seat, and press Ask. You can only ask for a rank you already hold at least one copy of.",
      tip: "If the opponent has that rank, they hand over ALL matching cards and you get another turn!",
    },
    {
      title: "Go Fish & Memory",
      body: "If they don't have it, you draw from the central pond. Drawing the exact rank you asked for earns a bonus turn too.",
      quiz: {
        question: "If Arthur just asked Clara for Queens, what do you immediately know?",
        options: ["Arthur holds at least one Queen", "Clara definitely has three Queens", "Queens are already booked"],
        correctIndex: 0,
        explanation: "Since players may only request ranks they already hold, asking Arthur for Queens next turn guarantees a hit!",
      },
    },
  ],

  "crazy-eights": [
    {
      title: "Be First to Empty Your Hand",
      body: "Match the top card of the discard pile by either its active SUIT or its RANK. Playable cards gently glow in your hand when Hints are enabled.",
      visual: {
        kind: "cards",
        items: [
          { label: "Q♥", red: true, tag: "Top" },
          { label: "4♥", red: true, highlight: true, tag: "Suit" },
          { label: "Q♠", highlight: true, tag: "Rank" },
          { label: "9♣", dim: true, tag: "No" },
        ],
      },
    },
    {
      title: "Eights Are Wild",
      body: "Any 8 can be played at any time regardless of suit or rank. After dropping an 8, choose the new active suit from the popup.",
      tip: "Save your 8s for when you're stuck, or to switch into a suit you hold lots of (and opponents just drew on!).",
    },
    {
      title: "Drawing & Scoring",
      body: "If you have no legal card, click the stock to draw one. When someone sheds their final card, they score points for cards left in opponents' hands (8s = 50, face cards = 10).",
      quiz: {
        question: "Which card is the most painful to be caught holding when an opponent goes out?",
        options: ["A King (10 pts)", "An 8 (50 pts)", "An Ace (1 pt)"],
        correctIndex: 1,
        explanation: "Wild 8s are worth 50 points each—don't hoard one if an opponent is down to their last card!",
      },
    },
  ],

  war: [
    {
      title: "Highest Card Takes Both",
      body: "Each player starts with half of a shuffled deck (26 cards). Flip simultaneously—the higher rank (Ace is high) captures both cards to the bottom of their pile.",
      visual: {
        kind: "cards",
        items: [
          { label: "K♦", red: true, tag: "P1" },
          { label: "A♠", highlight: true, tag: "Wins" },
        ],
        caption: "2 is lowest, Ace is highest.",
      },
    },
    {
      title: "Ties Trigger WAR!",
      body: "When both flipped cards have the same rank, each player lays up to 3 face-down cards into the pot and flips 1 face-up tiebreaker. Winner takes the entire stack!",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["Space"], action: "Flip / Go to War" },
        ],
        caption: "Toggle Auto-Play anytime to breeze through fast battles.",
      },
    },
    {
      title: "Winning the Match",
      body: "Capture all 52 cards, or hold the most cards when the battle limit (default 60) finishes.",
      tip: "You can change the battle limit to 30, 60, or Unlimited on the War game page before starting.",
    },
  ],

  rummy: [
    {
      title: "Form Sets & Runs",
      body: "On every turn, draw 1 card (from the stock or discard pile), optionally lay down melds, and discard 1 card. First player to empty their hand wins!",
      visual: {
        kind: "cards",
        items: [
          { label: "8♠", highlight: true, tag: "Set" },
          { label: "8♥", red: true, highlight: true, tag: "Set" },
          { label: "8♣", highlight: true, tag: "Set" },
          { label: "4♦", red: true, tag: "Run" },
          { label: "5♦", red: true, tag: "Run" },
          { label: "6♦", red: true, tag: "Run" },
        ],
        caption: "Sets = 3–4 of a rank • Runs = 3+ consecutive same suit (Ace is low).",
      },
    },
    {
      title: "How to Meld & Lay Off",
      body: "Click 3+ cards in your hand to select them; when valid, the 'Meld Selected' button lights up. You can also select 1 card and click ANY existing table meld it extends to Lay Off.",
      tip: "Use the Rank / Suit sort toggle to spot hidden runs and sets effortlessly.",
    },
    {
      title: "Watch Your Deadwood",
      body: "Unmelded cards count as deadwood (A = 1, 2–10 = face, J/Q/K = 10). You may not immediately discard the exact card you just picked up from the discard pile.",
      quiz: {
        question: "In Straight Rummy, is Q♠ - K♠ - A♠ a valid run?",
        options: ["Yes, Aces wrap high", "No — Aces are strictly low (A-2-3 only)", "Only with two Aces"],
        correctIndex: 1,
        explanation: "In Straight Rummy, Aces count as 1 (low), so A-2-3 is valid while Q-K-A is not.",
      },
    },
  ],

  solitaire: [
    {
      title: "Build the 4 Foundations A → K",
      body: "Move all 52 cards up into the four suit slots in the top right, starting with Aces and stacking upward by suit to Kings.",
      visual: {
        kind: "cards",
        items: [
          { label: "A♠", highlight: true },
          { label: "2♠", highlight: true },
          { label: "3♠", highlight: true },
        ],
        caption: "Foundations climb upward in the same suit.",
      },
    },
    {
      title: "Cascade Down Alternating Colors",
      body: "On the 7 tableau columns, stack cards downward in alternating colors (red on black, black on red). Only a King (or stack led by a King) may move into an empty column.",
      visual: {
        kind: "cards",
        items: [
          { label: "9♣", tag: "Black" },
          { label: "8♥", red: true, highlight: true, tag: "Red" },
          { label: "7♠", highlight: true, tag: "Black" },
        ],
      },
    },
    {
      title: "Shortcuts, Undo & Auto-Complete",
      body: "Click to select and place, or double-click any card to zip it straight to a foundation. Once every hidden card is flipped face up, an Auto-Complete button finishes the game for you.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["Space"], action: "Draw Stock" },
          { keys: ["H"], action: "Hint" },
          { keys: ["Ctrl", "Z"], action: "Undo" },
        ],
      },
    },
  ],

  hearts: [
    {
      title: "Avoid Points — Lowest Score Wins!",
      body: "Unlike most card games, points are BAD in Hearts. Every Heart you capture costs 1 point, and the Queen of Spades costs a whopping 13 points.",
      visual: {
        kind: "cards",
        items: [
          { label: "A♥", red: true, tag: "+1 pt" },
          { label: "Q♠", highlight: true, tag: "+13 pts!" },
        ],
        caption: "26 total penalty points exist in every hand.",
      },
    },
    {
      title: "The 3-Card Pass",
      body: "Before playing each hand, pick 3 cards to pass simultaneously (Left, Right, Across, or Hold on every 4th hand). Dump dangerous high spades and try to empty ('void') a short suit.",
      tip: "Having zero cards in a suit lets you throw away the Q♠ or high Hearts whenever someone leads that suit!",
    },
    {
      title: "Following Suit & Breaking Hearts",
      body: "The 2♣ always leads trick 1, and no points may be played on trick 1. Follow the led suit if able. Hearts cannot be led until someone has discarded a Heart on an earlier trick.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "2♣ Leads", sub: "No points T1" },
          { title: "Follow Suit", sub: "Highest wins" },
          { title: "Void?", sub: "Slough Q♠ / ♥" },
        ],
      },
    },
    {
      title: "Shoot the Moon",
      body: "Bold players who capture ALL 13 Hearts AND the Queen of Spades (all 26 points) pull off 'Shooting the Moon'—giving them 0 points and +26 to every opponent!",
      quiz: {
        question: "You hold A♠, K♠, and 5♠ before passing. What's the safest move?",
        options: ["Keep both A♠ and K♠ to win tricks", "Pass high spades so you don't get stuck catching the Q♠", "Pass your lowest 2♣"],
        correctIndex: 1,
        explanation: "A♠ and K♠ beat the Q♠, forcing you to swallow 13 penalty points if someone drops her on your trick.",
      },
    },
  ],

  spades: [
    {
      title: "2v2 Partnership: You + Across",
      body: "You and the player seated directly across from you are a team (marked with a 'Partner' badge). Spades are ALWAYS trump—even the 2♠ beats an Ace of Hearts!",
      visual: {
        kind: "cards",
        items: [
          { label: "A♥", red: true, tag: "Led" },
          { label: "K♥", red: true },
          { label: "2♠", highlight: true, tag: "Trump!" },
        ],
        caption: "When void in the led suit, any Spade wins the trick.",
      },
    },
    {
      title: "Bid Your Tricks (or Go Nil)",
      body: "Before play begins, estimate how many tricks you'll win (1–13). Your bid adds to your partner's bid as one team contract. Bid 0 ('Nil') if you believe you can take zero tricks (+100 / -100).",
      visual: {
        kind: "scores",
        rows: [
          { label: "Made Bid", value: "10 × Bid", highlight: true },
          { label: "Overtrick", value: "+1 (1 Bag)" },
          { label: "10 Bags", value: "-100 pts" },
          { label: "Missed Bid", value: "-10 × Bid" },
          { label: "Nil Made", value: "+100 pts", highlight: true },
          { label: "Nil Broken", value: "-100 pts" },
        ],
      },
    },
    {
      title: "Breaking Spades & Sandbags",
      body: "Follow suit when able. You can't lead a Spade until someone has trumped with a Spade on a prior trick (unless you hold only Spades). Taking extra tricks ('bags') costs -100 every 10 bags.",
      tip: "Don't waste your high card overtaking your partner when they are already winning the trick!",
    },
    {
      title: "Quick Contract Check",
      body: "Remember: non-Nil bids are pooled for your partnership.",
      quiz: {
        question: "You bid 3 and your partner bids 4 (team bid 7). Together you win 8 tricks. What do you score?",
        options: ["71 points (+1 bag)", "80 points", "34 points"],
        correctIndex: 0,
        explanation: "You met the team bid of 7 (70 pts) plus 1 overtrick (+1 pt and 1 bag toward the 10-bag penalty).",
      },
    },
  ],

  baccarat: [
    {
      title: "Pick Player, Banker, or Tie",
      body: "You don't play the cards yourself—simply wager on which side (Player or Banker) will finish closest to 9, or bet on a Tie.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Player Win", value: "1 : 1" },
          { label: "Banker Win", value: "0.95 : 1", highlight: true },
          { label: "Tie", value: "8 : 1" },
        ],
        caption: "Player & Banker bets push (refund) when a coup ties.",
      },
    },
    {
      title: "Only the Last Digit Counts",
      body: "Aces = 1, cards 2–9 = face value, and 10/J/Q/K = 0. If a hand totals 10 or more, drop the tens digit—so 7 + 8 = 15 becomes 5!",
      visual: {
        kind: "cards",
        items: [
          { label: "7♦", red: true },
          { label: "8♣" },
          { label: "K♠", dim: true, tag: "= 0" },
        ],
        caption: "7 + 8 + 0 = 15 → Hand total is 5.",
      },
    },
    {
      title: "Naturals & Automatic 3rd Card",
      body: "A 2-card total of 8 or 9 is a 'Natural'—both sides stand immediately. Otherwise, the dealer automatically draws a 3rd card using the official Punto Banco tableau.",
      quiz: {
        question: "Which wager has the lowest house edge in Baccarat?",
        options: ["Tie (8:1)", "Banker (0.95:1)", "Player (1:1)"],
        correctIndex: 1,
        explanation: "Even with the 5% commission, Banker carries the lowest house edge (~1.06%) because it draws second with extra info.",
      },
    },
  ],

  "video-poker": [
    {
      title: "Deal 5, Hold the Best, Draw Once",
      body: "Choose your bet (1–5 credits, $5 each) and press Deal. Click the cards you want to keep (or press 1–5) to lock HOLD, then press Draw to replace the rest.",
      visual: {
        kind: "cards",
        items: [
          { label: "A♠", highlight: true, tag: "Hold" },
          { label: "A♦", red: true, highlight: true, tag: "Hold" },
          { label: "4♣", dim: true },
          { label: "9♥", red: true, dim: true },
          { label: "7♠", dim: true },
        ],
        caption: "Holding a high pair already guarantees at least 1× payout!",
      },
    },
    {
      title: "Full-Pay 9/6 Paytable",
      body: "Any pair of Jacks, Queens, Kings, or Aces pays 1× your bet. Two Pair pays 2×, Full House pays 9×, Flush pays 6×—and betting Max 5 coins boosts a Royal Flush to 4,000 coins!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Royal (5c)", value: "4,000", highlight: true },
          { label: "Four of a Kind", value: "25×" },
          { label: "Full House", value: "9×" },
          { label: "Flush", value: "6×" },
          { label: "Straight", value: "4×" },
          { label: "Jacks+", value: "1×" },
        ],
      },
    },
    {
      title: "Built-In Optimal Hold Hints",
      body: "Turn on Hints in Settings and tap the Hint button anytime during Hold to see the mathematically best cards to keep.",
      quiz: {
        question: "Does a pair of 9s pay out in Jacks or Better?",
        options: ["Yes, every pair pays", "No — only pairs of Jacks or higher", "Only on a 5-coin bet"],
        correctIndex: 1,
        explanation: "A low pair (2s–10s) pays 0 on its own, though holding it is often smart to draw for Trips, Two Pair, or Quads!",
      },
    },
  ],

  mahjong: [
    {
      title: "Assemble 4 Melds + 1 Pair",
      body: "Hong Kong Old Style uses 136 tiles across 3 suits (Dots, Bamboo, Characters 1–9) plus Winds and Dragons. Win ('Hu') with 14 tiles grouped into 4 sets of 3 plus 1 pair.",
      visual: {
        kind: "tiles",
        groups: [
          {
            label: "Chow (Run)",
            tiles: [
              { top: "一", sub: "1", color: "text-red-700" },
              { top: "二", sub: "2", color: "text-red-700" },
              { top: "三", sub: "3", color: "text-red-700" },
            ],
          },
          {
            label: "Pung (3-Kind)",
            tiles: [
              { top: "中", sub: "R", color: "text-red-700", highlight: true },
              { top: "中", sub: "R", color: "text-red-700", highlight: true },
              { top: "中", sub: "R", color: "text-red-700", highlight: true },
            ],
          },
          {
            label: "Pair",
            tiles: [
              { top: "東", sub: "E" },
              { top: "東", sub: "E" },
            ],
          },
        ],
      },
    },
    {
      title: "Draw & Discard",
      body: "Each turn automatically draws 1 tile from the wall (offset slightly to the right with a NEW glow). Click a tile to select it, then click again or press Discard to drop it into the river.",
      tip: "Every tile has a tiny English/number index in its corner so you never have to memorize Chinese characters first.",
    },
    {
      title: "Claiming Opponents' Discards",
      body: "When another seat discards a tile you can use, a glowing claim bar pops up. Priority order is: Hu (Win) > Kong (4-kind) > Pung (3-kind) > Chow (sequence, from left player only!).",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Hu (Win)", sub: "Highest" },
          { title: "Kong / Pung", sub: "Any seat" },
          { title: "Chow", sub: "Left seat only" },
        ],
      },
    },
    {
      title: "Faan Scoring",
      body: "Winning hands earn 'faan' for patterns like Dragon Pung (+1), Self-Draw (+1), All Pungs (+3), Half Flush (+3), and Full Flush (+7). Default is 0 minimum faan so any valid hand wins.",
      quiz: {
        question: "From which player may you claim a Chow (3-tile sequence)?",
        options: ["Any of the 3 opponents", "Only the player directly to your left", "Only the player across from you"],
        correctIndex: 1,
        explanation: "Pung, Kong, and Hu can be claimed from any seat, but Chow can only be claimed from the player immediately to your left.",
      },
    },
  ],

  chess: [
    {
      title: "Checkmate the Enemy King",
      body: "White moves first. Click any of your pieces to see glowing dots on every legal square (rings for captures). Trap the opponent's king under attack with no escape to win.",
      visual: {
        kind: "grid",
        cols: 4,
        cells: [
          { bg: "bg-[#f0d9b5]" },
          { bg: "bg-[#9e7045]" },
          { bg: "bg-[#f0d9b5]", text: "♛" },
          { bg: "bg-[#9e7045]" },
          { bg: "bg-[#9e7045]" },
          { bg: "bg-rose-600/80", text: "♔", ring: true },
          { bg: "bg-[#9e7045]" },
          { bg: "bg-[#f0d9b5]" },
        ],
        caption: "A checked king must move out of attack, block, or capture the attacker.",
      },
    },
    {
      title: "Special Moves Supported",
      body: "Castling (move king two squares toward an unmoved rook), En Passant pawn captures, and Pawn Promotion (pick Q, R, B, or N when reaching the back rank) are all fully built in.",
      tip: "Need a fresh angle? Use Flip Board anytime in the right sidebar.",
    },
    {
      title: "Powered by Stockfish 17",
      body: "In Single Player, you play against Stockfish 17 running locally in your browser via WebAssembly—scaled across Easy, Medium, and Hard with zero server latency.",
      quiz: {
        question: "What happens if it's your turn, your king is NOT in check, and you have zero legal moves?",
        options: ["Checkmate — you lose", "Stalemate — the game is a draw", "You skip your turn"],
        correctIndex: 1,
        explanation: "Stalemate occurs when a side has no legal moves and is not in check; it ends immediately in a draw.",
      },
    },
  ],

  checkers: [
    {
      title: "Diagonal Moves & Mandatory Jumps",
      body: "Red moves first on dark squares only. Regular pieces step diagonally forward one square. If you can jump over an adjacent enemy piece onto an empty square, you MUST take the jump!",
      visual: {
        kind: "grid",
        cols: 3,
        cells: [
          { bg: "bg-[#ecd9c0]" },
          { bg: "bg-[#69271f]", ring: true },
          { bg: "bg-[#ecd9c0]" },
          { bg: "bg-[#69271f]" },
          { bg: "bg-[#ecd9c0]" },
          { bg: "bg-[#69271f]" },
          { bg: "bg-[#ecd9c0]" },
          { bg: "bg-[#69271f]" },
          { bg: "bg-[#ecd9c0]" },
        ],
        caption: "Glowing rings highlight pieces with forced jumps.",
      },
    },
    {
      title: "Multi-Jumps & Crowning Kings",
      body: "If the same piece can keep jumping after capturing, continue the chain until no jumps remain. Reaching the far back row crowns your piece a King—allowing forward AND backward moves.",
      tip: "In American Checkers, reaching the back row ends your turn immediately even if a backward jump existed.",
    },
    {
      title: "How to Win",
      body: "Capture every opposing checker or block your opponent so they have zero legal moves.",
    },
  ],

  backgammon: [
    {
      title: "Race Home & Bear Off",
      body: "Roll two dice and move your 15 checkers toward your home board (Ivory moves 24 → 1; Espresso moves 1 → 24). Once all 15 sit inside your home board, move them into the right-hand bear-off tray.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Roll Dice", sub: "Doubles = 4×" },
          { title: "Enter Bar", sub: "If hit first" },
          { title: "Home Board", sub: "Points 1–6" },
          { title: "Bear Off", sub: "All 15 wins!" },
        ],
      },
    },
    {
      title: "Blots, Hits & Blocked Points",
      body: "Points holding 2+ enemy checkers are blocked. Landing on a SINGLE enemy checker (a 'blot') sends it to the central Bar—they must re-enter before moving any other checker!",
      tip: "Keep your checkers in pairs on key points (like your 5-point) to build a 'prime' wall.",
    },
    {
      title: "Using Both Dice",
      body: "When both dice can be legally played, you must play both. If only one can be played, you must play the larger die. First to bear off all 15 wins (2× Gammon if opponent bore off none!).",
      quiz: {
        question: "You roll 4-4 (doubles). How many moves of 4 do you get?",
        options: ["2 moves", "4 moves", "8 moves"],
        correctIndex: 1,
        explanation: "Rolling doubles grants four moves of that number, which you can split across one or several checkers.",
      },
    },
  ],

  "connect-four": [
    {
      title: "Link Four in a Row",
      body: "Click any column (or press keys 1–7) to drop a disc to its lowest open slot. Connect four horizontally, vertically, or diagonally to win.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["1", "–", "7"], action: "Drop in column" },
        ],
      },
    },
    {
      title: "Control the Center & Double Traps",
      body: "The center column (4) participates in the most possible 4-in-a-row lines. Aim to build 'forks'—two winning threats on the same turn so your opponent can only block one.",
      tip: "Watch the space directly beneath an opponent's open 3-in-a-row so you don't accidentally hand them the win!",
    },
  ],

  pinball: [
    {
      title: "Launch & Flip Controls",
      body: "Hold Space (or Down Arrow) to pull back the spring plunger and release to launch the steel ball. Tap the left and right flippers with snappy timing to send it back up the table.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["Space"], action: "Hold & Release Launch" },
          { keys: ["A", "←"], action: "Left Flipper" },
          { keys: ["D", "→"], action: "Right Flipper" },
          { keys: ["↑"], action: "Gentle Nudge" },
        ],
        caption: "On mobile/touch, use the dedicated flipper & launch buttons below the playfield.",
      },
    },
    {
      title: "Stack Your Multiplier",
      body: "Hit the 3 glowing pop bumpers (+100×) and angled slingshots (+50×). Knock down all 3 amber drop targets along the upper-left wall to boost your score multiplier all the way up to 5×!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Pop Bumper", value: "+100 × M" },
          { label: "Drop Target", value: "+150 × M", highlight: true },
          { label: "Clear Bank", value: "+1× Multi!", highlight: true },
          { label: "P-A-R Lanes", value: "+500 × M" },
        ],
      },
      tip: "Hit the ball near the tip of the flipper for sharp cross-table shots into the drop targets!",
    },
    {
      title: "10 Escalating Levels & Hazards",
      body: "Climb 10 unlockable levels with faster gravity, shorter flippers, open side outlanes (Lv. 4+), sweeping/orbiting bumpers, angled baffles, and swirling gravity vortices. Watch your nudges: 3 quick nudges trigger TILT and lock your flippers until the ball drains!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Lv. 1–3", value: "Closed Sides • Intro" },
          { label: "Lv. 4–5", value: "Open Outlanes • Sweepers", highlight: true },
          { label: "Lv. 6–8", value: "Dual Banks • Black Hole" },
          { label: "Lv. 9–10", value: "Orbiting Gears • Apex", highlight: true },
        ],
      },
      tip: "Open the Levels button in the HUD anytime to check difficulty stars, unlock progress, and switch tables. Nudge warnings cool down every 5 seconds.",
    },
  ],

  breakout: [
    {
      title: "Bounce, Angle & Clear 5 Stages",
      body: "Slide your paddle with your mouse, touch drag, or Arrow / A-D keys. Press Space or click to launch the ball and smash every brick across 5 handcrafted levels.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["←", "→"], action: "Move Paddle" },
          { keys: ["Space"], action: "Launch Ball" },
          { keys: ["P"], action: "Pause" },
        ],
        caption: "Hitting near the paddle's edge creates a sharper diagonal angle.",
      },
    },
    {
      title: "Catch Falling Power-Ups",
      body: "Cracking armored (2-HP) and gold (3-HP) bricks boosts combos. Catch glowing capsules before they drop past your paddle!",
      visual: {
        kind: "scores",
        rows: [
          { label: "W Capsule", value: "Wide Paddle", highlight: true },
          { label: "M Capsule", value: "Multi-Ball!", highlight: true },
          { label: "S Capsule", value: "Slow Motion" },
          { label: "+ Capsule", value: "Extra Life" },
        ],
      },
    },
    {
      title: "Carve a Tunnel",
      body: "You start with 3 lives (losing the last ball on screen costs 1 life). Drill a chimney up one side to trap the ball bouncing above the top row for huge combos!",
    },
  ],

  snake: [
    {
      title: "Eat & Grow Without Crashing",
      body: "Steer the emerald serpent with Arrow keys, WASD, or touch swipes / the D-pad. Each red apple gives +10 points and grows your tail by one segment.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["W", "A", "S", "D"], action: "Steer" },
          { keys: ["↑", "←", "↓", "→"], action: "Steer" },
          { keys: ["Space"], action: "Start / Pause" },
        ],
      },
    },
    {
      title: "Golden Bonus Fruit & Modes",
      body: "Every 5 apples spawns a glowing Golden Fruit worth +50 points—grab it before its countdown ring runs out! Switch between Classic (solid walls) and Wrap-Around on the game page.",
      tip: "Rapid double-turns are buffered so you can make crisp hairpin U-turns without biting yourself.",
    },
  ],

  pong: [
    {
      title: "Solo or 2-Player Keyboard Duel",
      body: "Send the neon ball past your opponent's paddle to score. In Single Player, control the left paddle with W/S, Arrows, or mouse drag. In Local 2P, P1 uses W/S and P2 uses Up/Down.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["W", "S"], action: "Player 1" },
          { keys: ["↑", "↓"], action: "Player 2" },
          { keys: ["Space"], action: "Serve / Pause" },
        ],
      },
    },
    {
      title: "Speed & Edge Angles",
      body: "Every rally hit accelerates the ball by 6%. Catch the ball on the outer edges of your paddle to whip steep diagonal shots past your opponent. First to 7 (or 11) wins!",
      tip: "In Hard mode, the AI predicts wall bounces—mix up sharp angles and center returns to beat its recovery speed.",
    },
  ],

  tetris: [
    {
      title: "Stack & Clear Full Rows",
      body: "Guide seven falling tetrominoes into a 10-wide well. Complete a solid horizontal row with no gaps to clear it and drop everything above. If your stack reaches the top, the game ends.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["←", "→"], action: "Move (or A/D)" },
          { keys: ["↑", "X"], action: "Rotate CW" },
          { keys: ["Z"], action: "Rotate CCW" },
          { keys: ["↓"], action: "Soft Drop" },
          { keys: ["Space"], action: "Hard Drop" },
          { keys: ["C", "Shift"], action: "Hold Piece" },
        ],
        caption: "Use the faint ghost outline at the bottom to line up instant hard drops.",
      },
    },
    {
      title: "Hold Pieces & Score Tetrises",
      body: "Clearing multiple lines at once awards huge bonus points—especially a 4-line Tetris. Stash a handy I-piece or awkward shape in your Hold slot once per lock, and press P to pause anytime.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Single", value: "1 Line" },
          { label: "Double", value: "2 Lines" },
          { label: "Triple", value: "3 Lines" },
          { label: "Tetris", value: "4 Lines!", highlight: true },
        ],
      },
      tip: "Leave a single open column along one wall and wait for a long cyan I-piece to trigger back-to-back Tetrises.",
    },
  ],

  asteroids: [
    {
      title: "Drift, Rotate & Blast Rocks",
      body: "Pilot your vector ship through a wrap-around asteroid field. You carry momentum in zero gravity, so fire short thrusters to curve smoothly around drifting boulders without slamming into them.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["←", "→"], action: "Rotate (A/D)" },
          { keys: ["↑", "W"], action: "Thrust" },
          { keys: ["Space"], action: "Fire" },
          { keys: ["Shift", "H"], action: "Hyperspace" },
        ],
        caption: "Flying off one edge of the screen wraps you safely to the opposite side.",
      },
    },
    {
      title: "Split Boulders & Dodge Saucers",
      body: "Large asteroids split into two medium rocks, and medium rocks split into fast small shards before disappearing. Clear every rock to advance to the next wave—and watch out for roaming enemy saucers.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Large Rock", sub: "Slow target" },
          { title: "2× Medium", sub: "Faster drift" },
          { title: "2× Small", sub: "High points" },
          { title: "Wave Clear!", sub: "Next sector" },
        ],
      },
      tip: "Save Hyperspace for true emergencies—it warps you out of danger immediately, though it needs a brief cooldown.",
    },
  ],

  "space-invaders": [
    {
      title: "Defend the Sector",
      body: "Slide your laser cannon along the bottom and blast the descending alien formation before it reaches the ground. Each time an alien hits a side wall, the entire fleet drops lower and marches faster.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["←", "→"], action: "Move (A/D)" },
          { keys: ["Space", "↑"], action: "Fire (or W)" },
          { keys: ["P"], action: "Pause" },
        ],
      },
    },
    {
      title: "Use Shields & Snipe the UFO",
      body: "Duck beneath your destructible bunkers to block incoming alien plasma—just remember your own shots can chip them away too. Shoot the mystery saucer cruising across the top row for big bonus points.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Bottom Rows", value: "Low pts" },
          { label: "Middle Rows", value: "Mid pts" },
          { label: "Top Row", value: "High pts", highlight: true },
          { label: "Mystery UFO", value: "Bonus!", highlight: true },
        ],
      },
      tip: "Trim the outermost columns first so the formation travels farther side-to-side before dropping down.",
    },
  ],

  "pac-maze": [
    {
      title: "Gobble Every Pellet",
      body: "Steer through the glowing neon maze to clear all dots and advance to the next stage. Buffer your next turn slightly before an intersection so you glide smoothly around tight corners.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["↑", "↓", "←", "→"], action: "Steer (WASD)" },
          { keys: ["Space", "P"], action: "Pause" },
        ],
        caption: "Use the side warp tunnels to slip across the maze and shake pursuing ghosts.",
      },
    },
    {
      title: "Flip the Chase with Power Pellets",
      body: "Grab one of the four flashing corner power pellets to turn the ghosts blue and vulnerable. Chomp them before they blink back to normal—each ghost eaten in a single streak multiplies your bonus!",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Power Pellet", sub: "Ghosts turn blue" },
          { title: "Chase Ghosts", sub: "2× combo chain" },
          { title: "Bonus Fruit", sub: "Appears center" },
          { title: "Clear Maze", sub: "Next level" },
        ],
      },
      tip: "Save at least one corner power pellet for the final handful of dots when the ghosts tighten their patrol.",
    },
  ],

  "air-hockey": [
    {
      title: "Strike, Bank & Defend",
      body: "Slide your mallet around your half of the glowing table to swat the puck into your opponent's goal slot. Drag directly with mouse or touch, or use keyboard controls—even in Local 2P on one screen.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["W", "A", "S", "D"], action: "P1 / Drag Left" },
          { keys: ["↑", "↓", "←", "→"], action: "P2 / Drag Right" },
          { keys: ["Space", "P"], action: "Pause" },
        ],
      },
    },
    {
      title: "First to the Target Score Wins",
      body: "Your mallet speed transfers straight into the puck, so whip forward through impact for blistering shots. Match ends when either player reaches the target score (7 by default).",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Guard Crease", sub: "Block straight shots" },
          { title: "Trap or Snap", sub: "Control the puck" },
          { title: "Bank the Wall", sub: "Beat the blocker" },
          { title: "Score 7", sub: "Win the match" },
        ],
      },
      tip: "Pulling back slightly before hitting lets you punch the puck forward at full velocity instead of giving up a weak rebound.",
    },
  ],

  "skee-ball": [
    {
      title: "Aim, Charge & Roll 9 Balls",
      body: "Line up your shot along the wooden ramp, hold to build launch power, and release to send the ball soaring toward the scoring rings. You get 9 balls per game to rack up your highest score and arcade tickets.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["←", "→"], action: "Aim (or Mouse)" },
          { keys: ["Space"], action: "Hold & Release" },
        ],
        caption: "You can also pull back and release directly on the lane with mouse or touch.",
      },
    },
    {
      title: "Hit the High-Value Rings",
      body: "Center rings climb from 10 to 50 points as they shrink upward. The two tiny pockets tucked into the upper corners pay out a massive 100 points each for dialed-in bank shots!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Outer Ring", value: "10 pts" },
          { label: "Mid Rings", value: "20–40 pts" },
          { label: "Top Center", value: "50 pts", highlight: true },
          { label: "Corner Pockets", value: "100 pts!", highlight: true },
        ],
      },
      tip: "Find the sweet spot on the power meter for the 50-point ring first, then nudge your aim slightly wide for the 100-point corners.",
    },
  ],

  minesweeper: [
    {
      title: "Read the Numbers, Avoid Mines",
      body: "Click any covered tile to reveal it—your very first click is always safe. Each revealed number tells you exactly how many of its 8 neighboring squares hide a mine. Clear every safe square to win.",
      visual: {
        kind: "grid",
        cols: 4,
        cells: [
          { bg: "bg-slate-800 text-sky-400", text: "1" },
          { bg: "bg-slate-800 text-emerald-400", text: "2" },
          { bg: "bg-slate-800 text-sky-400", text: "1" },
          { bg: "bg-slate-800" },
          { bg: "bg-slate-600", text: "🚩", ring: true },
          { bg: "bg-slate-800 text-rose-400", text: "3" },
          { bg: "bg-slate-600", text: "🚩", ring: true },
          { bg: "bg-slate-800 text-sky-400", text: "1" },
        ],
        caption: "Flagged squares match the adjacent counts so you can safely open the rest.",
      },
    },
    {
      title: "Flagging & Quick Chording",
      body: "Right-click a covered square (or toggle the Flag button) to plant a warning flag. Once a revealed number touches that exact count of flags, click the number itself to chord-open all remaining unflagged neighbors at once!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Beginner", value: "9×9 · 10 mines" },
          { label: "Intermediate", value: "14×14 · 30 mines", highlight: true },
          { label: "Expert", value: "18×14 · 50 mines" },
        ],
      },
      tip: "A '1' sitting on a corner with only one covered neighbor always identifies a guaranteed mine.",
    },
  ],

  othello: [
    {
      title: "Sandwich & Flip Discs",
      body: "Black moves first on the 8×8 board. Place a disc on any highlighted square that traps one or more opponent discs in a straight line—horizontal, vertical, or diagonal—between your new disc and another of yours to flip them all.",
      visual: {
        kind: "grid",
        cols: 4,
        cells: [
          { bg: "bg-emerald-800", text: "⚫" },
          { bg: "bg-emerald-700", text: "⚪", ring: true },
          { bg: "bg-emerald-700", text: "⚪", ring: true },
          { bg: "bg-emerald-800", text: "⚫", ring: true },
        ],
        caption: "Dropping the right black disc flips both trapped white discs to black.",
      },
    },
    {
      title: "Guard the Four Corners",
      body: "If you have no legal move, your turn is skipped automatically. When neither player can move (or the board fills), the player with the most discs wins.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Outflank", sub: "Any line or diagonal" },
          { title: "Flip Discs", sub: "All trapped pieces" },
          { title: "Take Corners", sub: "Never flippable" },
          { title: "Most Discs", sub: "Wins the board" },
        ],
      },
      tip: "Avoid placing discs on the squares diagonally adjacent to an empty corner—that often hands the corner straight to your opponent.",
    },
  ],

  battleship: [
    {
      title: "Deploy Your 5-Ship Fleet",
      body: "Arrange your five vessels horizontally or vertically on your hidden 10×10 ocean grid with no overlaps. Once both fleets are locked in, the naval duel begins.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Carrier", value: "5 cells" },
          { label: "Battleship", value: "4 cells" },
          { label: "Cruiser", value: "3 cells" },
          { label: "Submarine", value: "3 cells" },
          { label: "Destroyer", value: "2 cells" },
          { label: "Total Fleet", value: "17 hits", highlight: true },
        ],
      },
    },
    {
      title: "Hunt & Sink Enemy Ships",
      body: "Take turns firing salvos at coordinates on the radar grid. Red markers record hits; white markers record misses. Sink all five enemy ships before your own fleet goes under.",
      visual: {
        kind: "grid",
        cols: 4,
        cells: [
          { bg: "bg-sky-950" },
          { bg: "bg-sky-900 text-slate-200", text: "•" },
          { bg: "bg-rose-600/85 text-white", text: "✕", ring: true },
          { bg: "bg-rose-600/85 text-white", text: "✕", ring: true },
        ],
        caption: "After a hit, probe adjacent squares to trace the ship's direction until it sinks.",
      },
      tip: "Search in a checkerboard pattern first—since the smallest ship is 2 cells long, you can locate every vessel in half as many shots.",
    },
  ],

  mancala: [
    {
      title: "Sow Seeds Counter-Clockwise",
      body: "On your turn, pick any pit on your side containing seeds. Its stones are dropped one by one counter-clockwise into each pit and your own right-hand store (skipping your opponent's store).",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Pick a Pit", sub: "From your row" },
          { title: "Drop 1 Each", sub: "Counter-clockwise" },
          { title: "Skip Enemy Store", sub: "Fill yours only" },
          { title: "Most Seeds", sub: "Wins the match" },
        ],
      },
    },
    {
      title: "Chain Extra Turns & Captures",
      body: "Land your very last seed inside your own store to earn an immediate extra turn! Land your last seed in an empty pit on your side to capture that seed plus every stone sitting directly across in your opponent's pit.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Last in Store", value: "Free Turn!", highlight: true },
          { label: "Last in Empty", value: "Capture Across", highlight: true },
          { label: "Row Emptied", value: "Game Ends" },
        ],
      },
      tip: "When one side clears all six pits, the other player sweeps their remaining seeds into their store—don't empty your row unless you're ahead!",
    },
  ],

  dominoes: [
    {
      title: "Match Open Ends",
      body: "Play a domino from your hand onto either open end of the table chain so the touching pip counts match. Doubles sit crosswise as spinners/landmarks and count toward the same matching number.",
      visual: {
        kind: "tiles",
        groups: [
          {
            label: "Chain",
            tiles: [
              { top: "5", sub: "2" },
              { top: "2", sub: "6", highlight: true },
            ],
          },
          {
            label: "Your Play",
            tiles: [{ top: "6", sub: "4", color: "text-emerald-700", highlight: true }],
          },
        ],
        caption: "Match the 6 on the open end with any 6-tile from your hand.",
      },
    },
    {
      title: "Draw or Empty Your Hand",
      body: "If no tile in your hand matches either open end, draw from the boneyard (or pass when it's empty). The first player to play their final domino wins the round—or, if the board locks, the lowest pip total wins.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Match an End", sub: "Same pip count" },
          { title: "No Match?", sub: "Draw or pass" },
          { title: "Empty Hand", sub: "Win the round" },
        ],
      },
      tip: "Unload heavy high-pip tiles like 6–6 and 6–5 early so you aren't stuck holding them if the game locks.",
    },
  ],

  gomoku: [
    {
      title: "Connect Five in a Row",
      body: "Black plays first on the 15×15 grid. Alternate placing one stone on any empty intersection. The first player to line up five unbroken stones horizontally, vertically, or diagonally wins immediately.",
      visual: {
        kind: "grid",
        cols: 5,
        cells: [
          { bg: "bg-[#e0b266]", text: "⚫", ring: true },
          { bg: "bg-[#e0b266]", text: "⚫", ring: true },
          { bg: "bg-[#e0b266]", text: "⚫", ring: true },
          { bg: "bg-[#e0b266]", text: "⚫", ring: true },
          { bg: "bg-[#e0b266]", text: "⚫", ring: true },
        ],
        caption: "Five stones in a straight line—any direction—claims victory.",
      },
    },
    {
      title: "Build Open Threes & Forks",
      body: "An 'open three' (three stones in a row with both ends unblocked) forces an immediate block; an 'open four' is unstoppable. Combine two intersecting threats in one move to create a winning fork.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Open Three", value: "Must Block" },
          { label: "Open Four", value: "Guaranteed Win", highlight: true },
          { label: "Double Threat", value: "Fork Attack!", highlight: true },
        ],
      },
      tip: "Play close to the center early—stones near the middle can expand into threats in all eight directions.",
    },
  ],

  "chinese-checkers": [
    {
      title: "Race to the Opposite Triangle",
      body: "Move all of your marbles out of your starting star point and into the triangle directly across the 6-pointed board. The first player to fill every hole of their target corner wins.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Select Marble", sub: "Highlight legal moves" },
          { title: "Step or Hop", sub: "Slide 1 or jump" },
          { title: "Chain Jumps", sub: "Leap across board" },
          { title: "Fill Target", sub: "Win the race" },
        ],
      },
    },
    {
      title: "Chain Long Multi-Hops",
      body: "On your turn, either step one adjacent space or hop over any adjacent marble (yours or an opponent's) into the empty space immediately beyond. You can chain as many hops as you like in a single turn without removing jumped pieces.",
      visual: {
        kind: "grid",
        cols: 5,
        cells: [
          { bg: "bg-stone-800", text: "🔴", ring: true },
          { bg: "bg-stone-900", text: "🔵" },
          { bg: "bg-stone-800 text-amber-300", text: "→" },
          { bg: "bg-stone-900", text: "🔴" },
          { bg: "bg-stone-800 text-amber-300", text: "◎", ring: true },
        ],
        caption: "A single turn can vault across multiple alternating marbles and gaps.",
      },
      tip: "Build 'ladders' of spaced marbles through the center, and don't leave a lone straggler stranded behind with nothing to jump over!",
    },
  ],

  yahtzee: [
    {
      title: "Roll, Hold & Reroll up to 3×",
      body: "Each turn starts with a roll of five dice. Click any dice you want to keep, then reroll the rest up to twice more. Afterward, lock your final roll into one open category on the scorecard.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Roll 5 Dice", sub: "Roll 1 of 3" },
          { title: "Hold Keepers", sub: "Click to lock" },
          { title: "Reroll Rest", sub: "Up to 2 more" },
          { title: "Score Row", sub: "13 rounds total" },
        ],
      },
    },
    {
      title: "Chase the Upper Bonus & Yahtzee",
      body: "Score 63 or more points across Ones through Sixes (averaging three of each) to unlock the +35 Upper Section bonus. Rolling five of a kind scores a massive 50-point Yahtzee!",
      visual: {
        kind: "scores",
        rows: [
          { label: "Upper ≥ 63", value: "+35 Bonus", highlight: true },
          { label: "Full House", value: "25 pts" },
          { label: "Sm. Straight", value: "30 pts" },
          { label: "Lg. Straight", value: "40 pts" },
          { label: "Yahtzee (5×)", value: "50 pts!", highlight: true },
          { label: "Chance", value: "Sum of Dice" },
        ],
      },
      tip: "Save Chance as a safety net for stubborn rolls, and put four-of-a-kind high numbers into the Upper Section to lock in the +35 bonus early.",
    },
  ],

  "2048": [
    {
      title: "Slide & Merge Matching Tiles",
      body: "Every swipe or key press slides all tiles across the 4×4 board until they hit a wall or another tile. When two tiles with the same number collide, they merge into one tile with double the value, and a new 2 or 4 spawns.",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["↑", "↓", "←", "→"], action: "Slide (or WASD)" },
        ],
        caption: "Each tile can only merge once per move.",
      },
    },
    {
      title: "Reach the 2048 Tile",
      body: "Combine tiles steadily from 2 up to 2048 to win—and keep playing afterward to chase an even higher score if you'd like. The game ends when the board is full with no matching neighbors left.",
      visual: {
        kind: "grid",
        cols: 4,
        cells: [
          { bg: "bg-[#eee4da] text-[#776e65]", text: "2" },
          { bg: "bg-[#f2b179] text-white", text: "8" },
          { bg: "bg-[#f65e3b] text-white", text: "64" },
          { bg: "bg-[#edc22e] text-white text-xs", text: "2048", ring: true },
        ],
      },
      tip: "Anchor your highest tile in one corner and avoid pressing the direction that pulls it away—only use that move when completely forced.",
    },
  ],

  "word-guess": [
    {
      title: "Crack the 5-Letter Word in 6 Tries",
      body: "Type any valid 5-letter English word and press Enter. After each guess, the tile colors reveal how close your letters are to the hidden answer.",
      visual: {
        kind: "grid",
        cols: 5,
        cells: [
          { bg: "bg-zinc-700 text-white", text: "S" },
          { bg: "bg-zinc-700 text-white", text: "H" },
          { bg: "bg-emerald-600 text-white", text: "A", ring: true },
          { bg: "bg-amber-500 text-white", text: "R", ring: true },
          { bg: "bg-emerald-600 text-white", text: "E", ring: true },
        ],
        caption: "Green = right spot · Amber = wrong spot · Gray = not in the word.",
      },
    },
    {
      title: "Watch the On-Screen Keyboard",
      body: "Both physical and on-screen keyboards work. Used letters automatically tint to match their best clue so you never waste a guess on eliminated letters.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Green Tile", value: "Exact Match", highlight: true },
          { label: "Amber Tile", value: "Move Letter" },
          { label: "Gray Tile", value: "Not in Word" },
        ],
      },
      tip: "Open with a word rich in common vowels and consonants (like CRANE or SLATE) to eliminate the maximum number of letters right away.",
    },
  ],

  "liars-dice": [
    {
      title: "Roll in Secret & Raise the Bid",
      body: "Everyone starts with 5 hidden dice under their cup. On your turn, make a bolder claim about the total count of a single face value across ALL cups on the table—either raise the quantity or keep the quantity and raise the face.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Peek at Cup", sub: "5 dice each" },
          { title: "Raise Bid", sub: "Higher qty or face" },
          { title: "Or Call Liar!", sub: "Reveal all dice" },
          { title: "Lose 1 Die", sub: "Last cup wins" },
        ],
      },
    },
    {
      title: "Call Bluffs & Count Wild Ones",
      body: "If you think the previous bid is too high, call Liar! Everyone reveals their dice. Remember: 1s are wild and count toward any bid of 2–6 (unless the bid itself is specifically for 1s). The wrong player loses one die.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Bid Is True", value: "Challenger −1" },
          { label: "Bid Is False", value: "Bidder −1", highlight: true },
          { label: "Ones (1s)", value: "Wild for 2–6!", highlight: true },
        ],
      },
      tip: "Because 1s are wild, roughly one-third of all hidden dice on the table will match any given number from 2 to 6.",
    },
  ],

  billiards: [
    {
      title: "Drag Back, Aim & Shoot",
      body: "Click or touch and drag away from the white cue ball to pull the cue stick back. A dashed ghost-ball guide shows your line of contact—the farther you pull, the harder you strike. Release to shoot!",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Drag Away", sub: "Aim the guide line" },
          { title: "Pull Farther", sub: "Set shot power" },
          { title: "Release", sub: "Strike cue ball" },
          { title: "Sink a Ball", sub: "Shoot again!" },
        ],
      },
    },
    {
      title: "Clear Your Group, Then the 8-Ball",
      body: "After the break, the first ball pocketed claims your group: Solids (1–7) or Stripes (9–15). Clear all seven of your balls, then legally sink the black 8-ball to win the rack.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Solids", value: "Balls 1–7" },
          { label: "Stripes", value: "Balls 9–15" },
          { label: "8-Ball", value: "Sink Last!", highlight: true },
          { label: "Early 8 / Scratch", value: "Foul", highlight: true },
        ],
      },
      tip: "Pocket the 8-ball before clearing your group—or scratch the cue ball on the 8-ball shot—and you immediately forfeit the rack.",
    },
  ],

  sudoku: [
    {
      title: "One Rule: No Repeats 1–9",
      body: "Fill every empty cell on the 9×9 grid so that every row, every column, and every bold-bordered 3×3 box contains each digit from 1 to 9 exactly once. Every generated puzzle has one unique solution.",
      visual: {
        kind: "grid",
        cols: 3,
        cells: [
          { bg: "bg-[#1b223a] text-[#f5f0e6]", text: "5" },
          { bg: "bg-[#12172a] text-sky-300", text: "3" },
          { bg: "bg-[#1b223a] text-[#f5f0e6]", text: "4" },
          { bg: "bg-[#12172a] text-sky-300", text: "6" },
          { bg: "bg-[#d9ab4e]/30 text-amber-200", text: "7", ring: true },
          { bg: "bg-[#1b223a] text-[#f5f0e6]", text: "2" },
          { bg: "bg-[#1b223a] text-[#f5f0e6]", text: "1" },
          { bg: "bg-[#12172a] text-sky-300", text: "9" },
          { bg: "bg-[#1b223a] text-[#f5f0e6]", text: "8" },
        ],
        caption: "White digits are locked clues; blue digits are your entries.",
      },
    },
    {
      title: "Notes, Undo & Controls",
      body: "Click or glide with Arrow / WASD keys, then press 1–9. Flip on Notes (N) to jot pencil marks—whenever you place a correct digit, matching notes automatically clear from that row, column, and box!",
      visual: {
        kind: "keys",
        bindings: [
          { keys: ["1–9"], action: "Place / Toggle Note" },
          { keys: ["N"], action: "Notes Mode" },
          { keys: ["H"], action: "Use Hint (3 max)" },
          { keys: ["Z", "⌫"], action: "Undo / Erase" },
          { keys: ["P"], action: "Pause & Hide Board" },
        ],
      },
      tip: "Tap any placed digit to spotlight every matching copy across the entire grid.",
    },
    {
      title: "4 Difficulties & Best Times",
      body: "Choose Easy, Medium, Hard, or Expert. You get 3 mistakes per puzzle and 3 optional hints—solve quickly and cleanly for higher scores and a new personal best time.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Easy", value: "42 clues • 1,000 base" },
          { label: "Medium", value: "34 clues • 2,000 base" },
          { label: "Hard", value: "27 clues • 3,500 base", highlight: true },
          { label: "Expert", value: "23 clues • 5,000 base", highlight: true },
        ],
      },
    },
  ],

  "mesa-runner": videoTutorial("Space / ↑ / Tap", "Jump", "↓", "Duck", "Jump over cacti and duck under birds that fly high. Hold jump to leap higher.", "Coins add bonus points, and the desert speeds up as you run."),
  "cloud-hopper": videoTutorial("Space / Tap", "Flap", "↑", "Flap", "Each flap lifts the bird. Time flaps to pass through the gap in each pair of pipes.", "The gaps narrow as your score grows."),
  jetstream: videoTutorial("Hold Space / Pointer", "Thrust up", "Release", "Descend", "Hold to climb and release to fall. Steer through the openings between barriers.", "You have three lives. Coins add points."),
  "river-crossing": videoTutorial("Arrow keys", "Hop", "Swipe", "Hop", "Cross the road by dodging cars, then ride logs and turtles across the river.", "Fill all five homes to reach the next level."),
  "tower-stack": videoTutorial("Space / Tap", "Drop block", "Click", "Drop block", "Drop the moving block when it lines up with the tower. Parts that hang over the edge fall away.", "A perfect drop keeps the tower wide."),
  "bubble-pop": videoTutorial("Pointer / ← →", "Aim", "Click / Space", "Shoot", "Shoot bubbles so that three or more of the same color touch.", "Bubbles disconnected from the top fall away for extra points."),
  "ridge-glider": videoTutorial("Pointer", "Steer height", "↑ / ↓", "Climb / Dive", "Guide the glider between the canyon floor and ceiling.", "Fly through golden rings for bonus points."),
  moonfall: videoTutorial("← →", "Rotate", "Hold ↑ / Space", "Thrust", "Control the lander's angle and descent speed while watching fuel.", "Land slowly and upright on a green pad."),
  "neon-circuit": videoTutorial("Hold ↑", "Accelerate", "← →", "Steer", "Race around the circuit for three laps against rival cars.", "Stay on the road and cross yellow arrows for a speed boost."),
  "star-tunnel": videoTutorial("← →", "Rotate", "Drag pointer", "Rotate", "Move around the tunnel wall to line up with the open gap.", "Passing through gaps scores points. Hitting walls costs shields."),
  "slice-frenzy": videoTutorial("Drag", "Slice", "Swipe", "Slice", "Drag across flying fruit to slice it.", "Avoid bombs, and slice fruit before it falls."),
  "spiral-drop": videoTutorial("← →", "Rotate tower", "Drag sideways", "Rotate tower", "Rotate the tower so a gap sits beneath the falling ball.", "Red tiles end the run unless Fever mode is active."),
  "platform-quest": videoTutorial("← →", "Move", "Space / ↑", "Jump", "Jump across platforms and onto enemies to defeat them.", "Collect coins, avoid spikes, and reach the flag."),
  "cave-climber": videoTutorial("← →", "Steer", "Pointer", "Steer", "The climber bounces on every ledge. Steer to land on the next ledge.", "Watch for moving and crumbling ledges, and use springs for big jumps."),
  "frost-run": videoTutorial("← →", "Steer", "Pointer", "Steer", "Ski downhill and steer around trees, rocks, and snowmen.", "Pass through gates for bonus points."),
  "garden-defense": [
    {
      title: "Build Towers Beside the Path",
      body: "Choose a tower in the right panel, then click a grass tile beside the path. Invaders follow the dirt path toward the castle. Towers attack enemies within their range.",
      visual: {
        kind: "scores",
        rows: [
          { label: "Archer", value: "70 gold • fast shots" },
          { label: "Cannon", value: "120 gold • splash" },
          { label: "Frost", value: "90 gold • slows", highlight: true },
          { label: "Tesla", value: "150 gold • chains" },
          { label: "Sniper", value: "160 gold • long range", highlight: true },
        ],
      },
    },
    {
      title: "Upgrade, Earn Gold & Survive 15 Waves",
      body: "Defeated invaders drop gold. Click a tower to upgrade it up to level 3 or sell it. Start waves early for a quicker pace, and keep the castle's lives above zero through all 15 waves.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Build", sub: "Place towers" },
          { title: "Defend", sub: "Clear the wave" },
          { title: "Earn Gold", sub: "Defeat invaders" },
          { title: "Upgrade", sub: "Strengthen towers" },
        ],
      },
      tip: "Frost towers slow enemies so your damage towers have more time to hit them. Bosses arrive every fifth wave.",
    },
  ],
  ...(Object.fromEntries(
    Object.entries(EXPANSION_TUTORIALS).map(([slug, steps]) => [
      slug,
      steps.map((step, index) => ({
        title: step.title,
        body: step.body,
        tip: index === 1 ? "Your best score is saved on this device. Use Restart or Play again to start over." : undefined,
        visual: {
          kind: "flow" as const,
          nodes:
            index === 0
              ? [
                  { title: "Start", sub: "Click or Space" },
                  { title: "Play", sub: "Follow the controls" },
                  { title: "Finish", sub: "Reach the goal" },
                ]
              : [
                  { title: "Play", sub: "Make your moves" },
                  { title: "Score", sub: "Track progress" },
                  { title: "Result", sub: "Finish the game" },
                ],
        },
      })),
    ])
  ) as Record<string, TutorialStep[]>),
} as Record<GameSlug, TutorialStep[]>;

function videoTutorial(
  keyA: string,
  actionA: string,
  keyB: string,
  actionB: string,
  body: string,
  tip: string
): TutorialStep[] {
  return [
    {
      title: "Controls",
      body,
      visual: {
        kind: "keys",
        bindings: [
          { keys: [keyA], action: actionA },
          { keys: [keyB], action: actionB },
          { keys: ["P"], action: "Pause" },
        ],
      },
    },
    {
      title: "Scoring & Survival",
      body: tip,
      tip: "Your best score is saved on this device. Use Restart or Play again to start a new run.",
      visual: {
        kind: "flow",
        nodes: [
          { title: "Start", sub: "Click or Space" },
          { title: "Play", sub: actionA },
          { title: "Score", sub: "Beat your best" },
        ],
      },
    },
  ];
}

export function getGameTutorial(slug: GameSlug): TutorialStep[] {
  return GAME_TUTORIALS[slug] ?? [];
}
