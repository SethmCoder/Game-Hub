import type { AIDifficulty } from "@/lib/game-engine/types";

interface DifficultyParams {
  skillLevel: number;
  depth: number;
  movetime: number;
}

const DIFFICULTY_PARAMS: Record<AIDifficulty, DifficultyParams> = {
  easy: { skillLevel: 2, depth: 2, movetime: 150 },
  medium: { skillLevel: 10, depth: 8, movetime: 450 },
  hard: { skillLevel: 19, depth: 14, movetime: 900 },
};

const MANIFEST_URL = "/engines/stockfish/manifest.json";
const FALLBACK_WORKER_URL = "/engines/stockfish/stockfish.js";
const INIT_TIMEOUT_MS = 12_000;
const DEFAULT_SEARCH_TIMEOUT_MS = 5_000;

interface ManifestShape {
  worker?: unknown;
}

class StockfishSingleton {
  private worker: Worker | null = null;
  private initPromise: Promise<Worker | null> | null = null;
  private permanentlyDisabled = false;
  private lastSkillLevel: number | null = null;
  private queue: Promise<void> = Promise.resolve();

  private async resolveWorkerUrl(): Promise<string> {
    try {
      const response = await fetch(MANIFEST_URL, { cache: "no-cache" });
      if (!response.ok) return FALLBACK_WORKER_URL;
      const data = (await response.json()) as ManifestShape;
      if (
        typeof data.worker === "string" &&
        data.worker.startsWith("/") &&
        !data.worker.startsWith("//")
      ) {
        return data.worker;
      }
      return FALLBACK_WORKER_URL;
    } catch {
      return FALLBACK_WORKER_URL;
    }
  }

  private waitForLine(
    worker: Worker,
    predicate: (line: string) => boolean,
    timeoutMs: number
  ): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      let settled = false;

      const finish = (value: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeEventListener("message", handleMessage);
        worker.removeEventListener("error", handleError);
        worker.removeEventListener("messageerror", handleError);
        resolve(value);
      };

      const handleMessage = (event: MessageEvent<unknown>) => {
        const raw = typeof event.data === "string" ? event.data : String(event.data ?? "");
        const lines = raw.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.length > 0 && predicate(trimmed)) {
            finish(trimmed);
            return;
          }
        }
      };

      const handleError = () => {
        finish(null);
      };

      const timer = setTimeout(() => {
        finish(null);
      }, timeoutMs);

      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
      worker.addEventListener("messageerror", handleError);
    });
  }

  private resetWorker(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination errors.
      }
      this.worker = null;
    }
    this.initPromise = null;
    this.lastSkillLevel = null;
  }

  private async ensureWorker(): Promise<Worker | null> {
    if (this.permanentlyDisabled) return null;
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      return null;
    }
    if (this.worker) return this.worker;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      let worker: Worker | null = null;
      try {
        const workerUrl = await this.resolveWorkerUrl();
        worker = new Worker(workerUrl);

        const uciOkPromise = this.waitForLine(
          worker,
          (line) => line === "uciok" || line.startsWith("uciok "),
          INIT_TIMEOUT_MS
        );
        worker.postMessage("uci");
        const uciOk = await uciOkPromise;
        if (!uciOk) {
          worker.terminate();
          this.permanentlyDisabled = true;
          return null;
        }

        const readyPromise = this.waitForLine(
          worker,
          (line) => line === "readyok",
          INIT_TIMEOUT_MS
        );
        worker.postMessage("isready");
        const readyOk = await readyPromise;
        if (!readyOk) {
          worker.terminate();
          this.permanentlyDisabled = true;
          return null;
        }

        worker.addEventListener("error", () => {
          this.resetWorker();
        });

        this.worker = worker;
        return worker;
      } catch {
        if (worker) {
          try {
            worker.terminate();
          } catch {
            // Ignore termination errors.
          }
        }
        this.permanentlyDisabled = true;
        return null;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private async runSearch(
    fen: string,
    difficulty: AIDifficulty,
    timeoutMs: number
  ): Promise<string | null> {
    const worker = await this.ensureWorker();
    if (!worker) return null;

    const params = DIFFICULTY_PARAMS[difficulty];
    const effectiveTimeout = Math.max(250, timeoutMs);

    try {
      if (this.lastSkillLevel !== params.skillLevel) {
        const readyPromise = this.waitForLine(
          worker,
          (line) => line === "readyok",
          Math.min(effectiveTimeout, 3_000)
        );
        worker.postMessage(
          `setoption name Skill Level value ${params.skillLevel}`
        );
        worker.postMessage("isready");
        const ready = await readyPromise;
        if (!ready) {
          this.resetWorker();
          return null;
        }
        this.lastSkillLevel = params.skillLevel;
      }

      const bestMovePromise = this.waitForLine(
        worker,
        (line) => line.startsWith("bestmove "),
        effectiveTimeout
      );

      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(
        `go depth ${params.depth} movetime ${params.movetime}`
      );

      const bestMoveLine = await bestMovePromise;
      if (!bestMoveLine) {
        try {
          worker.postMessage("stop");
        } catch {
          // Ignore postMessage failure before terminating.
        }
        // Reset worker on timeout so a delayed bestmove cannot desync future calls.
        this.resetWorker();
        return null;
      }

      const token = bestMoveLine.split(/\s+/)[1];
      if (!token || token === "(none)") {
        return null;
      }
      return token.toLowerCase();
    } catch {
      this.resetWorker();
      return null;
    }
  }

  public getBestMove(
    fen: string,
    difficulty: AIDifficulty,
    timeoutMs?: number
  ): Promise<string | null> {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      return Promise.resolve(null);
    }

    const params = DIFFICULTY_PARAMS[difficulty];
    const budget =
      timeoutMs ?? Math.max(DEFAULT_SEARCH_TIMEOUT_MS, params.movetime + 4_000);

    const task = this.queue.then(() => this.runSearch(fen, difficulty, budget));
    this.queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  public terminate(): void {
    this.resetWorker();
  }
}

const singleton = new StockfishSingleton();

export function getStockfishMove(
  fen: string,
  difficulty: AIDifficulty,
  timeoutMs?: number
): Promise<string | null> {
  return singleton.getBestMove(fen, difficulty, timeoutMs);
}

export function terminateStockfishWorker(): void {
  singleton.terminate();
}
