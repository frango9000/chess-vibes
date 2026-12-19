import type { EngineTransport } from './transport';

export const ENGINE_TIMEOUT_MS: number = 15000;

export interface SearchLimit {
  readonly depth?: number;
  readonly moveTimeMs?: number;
}

export interface SearchRequest {
  readonly fen: string;
  readonly skillLevel: number;
  readonly multiPv: number;
  readonly limit: SearchLimit;
}

export interface SearchResult {
  readonly bestMove: string;
  readonly candidates: readonly string[];
}

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

export class SearchCancelledError extends Error {
  constructor() {
    super('search cancelled');
    this.name = 'SearchCancelledError';
  }
}

type TimerHandle = ReturnType<typeof setTimeout>;

interface PendingInit {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  readonly timer: TimerHandle;
}

interface PendingSearch {
  readonly resolve: (result: SearchResult) => void;
  readonly reject: (error: Error) => void;
  readonly timer: TimerHandle;
  readonly candidatesByRank: Map<number, string>;
}

function describeInvalidRequest(request: SearchRequest): string | undefined {
  const { depth, moveTimeMs } = request.limit;
  if (depth === undefined && moveTimeMs === undefined) {
    return 'search limit needs a depth or a move time';
  }
  if (/[\r\n]/.test(request.fen)) {
    return 'fen must be a single line';
  }
  return undefined;
}

function commandsFor(request: SearchRequest): readonly string[] {
  const { depth, moveTimeMs } = request.limit;
  const go: string[] = ['go'];
  if (depth !== undefined) {
    go.push('depth', String(depth));
  }
  if (moveTimeMs !== undefined) {
    go.push('movetime', String(moveTimeMs));
  }
  return [
    `setoption name Skill Level value ${request.skillLevel}`,
    `setoption name MultiPV value ${request.multiPv}`,
    `position fen ${request.fen}`,
    go.join(' '),
  ];
}

function readRankedMove(tokens: readonly string[]): { rank: number; move: string } | undefined {
  const pvIndex: number = tokens.indexOf('pv');
  const move: string | undefined = pvIndex < 0 ? undefined : tokens[pvIndex + 1];
  if (move === undefined) {
    return undefined;
  }
  const rankIndex: number = tokens.indexOf('multipv');
  const rank: number = rankIndex < 0 ? 1 : Number(tokens[rankIndex + 1]);
  return Number.isInteger(rank) && rank >= 1 ? { rank, move } : undefined;
}

function rankedCandidates(candidatesByRank: ReadonlyMap<number, string>): readonly string[] {
  return [...candidatesByRank.entries()]
    .sort(([a]: [number, string], [b]: [number, string]): number => a - b)
    .map(([, move]: [number, string]): string => move);
}

export class UciClient {
  private pendingInit: PendingInit | undefined;
  private pendingSearch: PendingSearch | undefined;
  private staleBestMoves: number = 0;
  private disposed: boolean = false;

  constructor(private readonly transport: EngineTransport) {
    transport.onLine((line: string): void => this.handleLine(line));
    transport.onError((reason: string): void => this.handleTransportError(reason));
  }

  init(): Promise<void> {
    if (this.disposed) {
      return Promise.reject(new EngineError('engine client is disposed'));
    }
    return new Promise<void>((resolve: () => void, reject: (error: Error) => void): void => {
      const timer: TimerHandle = setTimeout((): void => {
        this.failInit(new EngineError(`engine did not answer uci within ${ENGINE_TIMEOUT_MS} ms`));
      }, ENGINE_TIMEOUT_MS);
      this.pendingInit = { resolve, reject, timer };
      try {
        this.transport.send('uci');
      } catch (error: unknown) {
        this.failInit(new EngineError(`could not reach engine: ${String(error)}`));
      }
    });
  }

  search(request: SearchRequest): Promise<SearchResult> {
    if (this.disposed) {
      return Promise.reject(new EngineError('engine client is disposed'));
    }
    const invalid: string | undefined = describeInvalidRequest(request);
    if (invalid !== undefined) {
      return Promise.reject(new EngineError(invalid));
    }
    this.cancel();
    return new Promise<SearchResult>(
      (resolve: (result: SearchResult) => void, reject: (error: Error) => void): void => {
        const timer: TimerHandle = setTimeout((): void => {
          this.abandonSearch(
            new EngineError(`engine sent no best move within ${ENGINE_TIMEOUT_MS} ms`),
          );
        }, ENGINE_TIMEOUT_MS);
        this.pendingSearch = { resolve, reject, timer, candidatesByRank: new Map() };
        try {
          commandsFor(request).forEach((line: string): void => this.transport.send(line));
        } catch (error: unknown) {
          this.failSearch(new EngineError(`could not reach engine: ${String(error)}`));
        }
      },
    );
  }

  cancel(): void {
    this.abandonSearch(new SearchCancelledError());
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    const error: EngineError = new EngineError('engine client was disposed');
    this.failInit(error);
    this.failSearch(error);
    this.transport.terminate();
  }

  private handleLine(line: string): void {
    if (this.disposed) {
      return;
    }
    const tokens: readonly string[] = line.trim().split(/\s+/);
    switch (tokens[0]) {
      case 'uciok':
        this.resolveInit();
        break;
      case 'info':
        this.recordInfo(tokens);
        break;
      case 'bestmove':
        this.handleBestMove(tokens);
        break;
    }
  }

  private handleTransportError(reason: string): void {
    if (this.disposed) {
      return;
    }
    const error: EngineError = new EngineError(`engine failed: ${reason}`);
    this.failInit(error);
    this.failSearch(error);
  }

  private resolveInit(): void {
    const pending: PendingInit | undefined = this.takeInit();
    pending?.resolve();
  }

  private recordInfo(tokens: readonly string[]): void {
    if (this.pendingSearch === undefined || this.staleBestMoves > 0) {
      return;
    }
    const ranked: { rank: number; move: string } | undefined = readRankedMove(tokens);
    if (ranked !== undefined) {
      this.pendingSearch.candidatesByRank.set(ranked.rank, ranked.move);
    }
  }

  private handleBestMove(tokens: readonly string[]): void {
    if (this.staleBestMoves > 0) {
      this.staleBestMoves -= 1;
      return;
    }
    const pending: PendingSearch | undefined = this.takeSearch();
    if (pending === undefined) {
      return;
    }
    const bestMove: string | undefined = tokens[1];
    if (bestMove === undefined || bestMove === '(none)') {
      pending.reject(new EngineError('engine found no move for this position'));
      return;
    }
    const candidates: readonly string[] = rankedCandidates(pending.candidatesByRank);
    pending.resolve({ bestMove, candidates: candidates.length > 0 ? candidates : [bestMove] });
  }

  private abandonSearch(error: Error): void {
    const pending: PendingSearch | undefined = this.takeSearch();
    if (pending === undefined) {
      return;
    }
    this.staleBestMoves += 1;
    pending.reject(error);
    this.sendStop();
  }

  private sendStop(): void {
    try {
      this.transport.send('stop');
    } catch {
      // The search is already rejected; a broken transport is reported through onError.
    }
  }

  private failInit(error: Error): void {
    this.takeInit()?.reject(error);
  }

  private failSearch(error: Error): void {
    this.takeSearch()?.reject(error);
  }

  private takeInit(): PendingInit | undefined {
    const pending: PendingInit | undefined = this.pendingInit;
    if (pending !== undefined) {
      clearTimeout(pending.timer);
      this.pendingInit = undefined;
    }
    return pending;
  }

  private takeSearch(): PendingSearch | undefined {
    const pending: PendingSearch | undefined = this.pendingSearch;
    if (pending !== undefined) {
      clearTimeout(pending.timer);
      this.pendingSearch = undefined;
    }
    return pending;
  }
}
