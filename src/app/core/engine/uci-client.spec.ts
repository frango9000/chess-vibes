import type { EngineTransport } from './transport';
import { ENGINE_TIMEOUT_MS, EngineError, SearchCancelledError, UciClient } from './uci-client';
import type { SearchRequest, SearchResult } from './uci-client';

const START_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class FakeTransport implements EngineTransport {
  readonly sent: string[] = [];
  terminateCalls: number = 0;
  private lineListener: (line: string) => void = (): void => undefined;
  private errorListener: (reason: string) => void = (): void => undefined;

  send(line: string): void {
    this.sent.push(line);
  }

  onLine(listener: (line: string) => void): void {
    this.lineListener = listener;
  }

  onError(listener: (reason: string) => void): void {
    this.errorListener = listener;
  }

  terminate(): void {
    this.terminateCalls += 1;
  }

  feed(...lines: readonly string[]): void {
    lines.forEach((line: string): void => this.lineListener(line));
  }

  fail(reason: string): void {
    this.errorListener(reason);
  }
}

function request(overrides: Partial<SearchRequest> = {}): SearchRequest {
  return { fen: START_FEN, skillLevel: 3, multiPv: 4, limit: { depth: 6 }, ...overrides };
}

describe('UciClient', () => {
  let transport: FakeTransport;
  let client: UciClient;

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new FakeTransport();
    client = new UciClient(transport);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('init', () => {
    it('should resolve init when uciok arrives', async () => {
      const ready: Promise<void> = client.init();

      expect(transport.sent).toEqual(['uci']);
      transport.feed('id name Stockfish 19', 'option name Skill Level type spin', 'uciok');

      await expect(ready).resolves.toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should reject init with EngineError when uciok does not arrive in 15000 ms', async () => {
      const ready: Promise<void> = client.init();
      const assertion: Promise<void> = expect(ready).rejects.toBeInstanceOf(EngineError);

      vi.advanceTimersByTime(ENGINE_TIMEOUT_MS);

      await assertion;
      expect(ENGINE_TIMEOUT_MS).toBe(15000);
    });

    it('should reject init with EngineError when the transport reports an error', async () => {
      const ready: Promise<void> = client.init();

      transport.fail('worker crashed');

      await expect(ready).rejects.toThrow(/worker crashed/);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('search commands', () => {
    it('should send skill, multipv, position and go in order when searching', () => {
      void client.search(request());

      expect(transport.sent).toEqual([
        'setoption name Skill Level value 3',
        'setoption name MultiPV value 4',
        `position fen ${START_FEN}`,
        'go depth 6',
      ]);
    });

    it('should end with go movetime when the limit is a move time', () => {
      void client.search(request({ limit: { moveTimeMs: 500 } }));

      expect(transport.sent.at(-1)).toBe('go movetime 500');
    });

    it('should reject with EngineError when the limit has neither depth nor move time', async () => {
      const result: Promise<SearchResult> = client.search(request({ limit: {} }));

      await expect(result).rejects.toBeInstanceOf(EngineError);
      expect(transport.sent).toEqual([]);
    });

    it('should reject with EngineError when the fen spans several lines', async () => {
      const result: Promise<SearchResult> = client.search(request({ fen: 'a\nquit' }));

      await expect(result).rejects.toBeInstanceOf(EngineError);
      expect(transport.sent).toEqual([]);
    });
  });

  describe('search results', () => {
    it('should return ranked candidates when info lines precede the best move', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed(
        'info depth 4 multipv 1 score cp 30 pv g8f6 d2d4',
        'info depth 4 multipv 2 score cp 10 pv b8c6',
        'bestmove b8c6 ponder d2d4',
      );

      await expect(result).resolves.toEqual({ bestMove: 'b8c6', candidates: ['g8f6', 'b8c6'] });
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should order candidates by multipv number when they arrive out of order', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed(
        'info depth 4 multipv 2 score cp 10 pv b8c6',
        'info depth 4 multipv 1 score cp 30 pv g8f6',
        'bestmove g8f6',
      );

      await expect(result).resolves.toEqual({ bestMove: 'g8f6', candidates: ['g8f6', 'b8c6'] });
    });

    it('should keep the latest pv move per multipv number when depth increases', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed(
        'info depth 3 multipv 1 score cp 20 pv e7e5',
        'info depth 4 multipv 1 score cp 25 pv c7c5 b1c3',
        'bestmove c7c5',
      );

      await expect(result).resolves.toEqual({ bestMove: 'c7c5', candidates: ['c7c5'] });
    });

    it('should treat an info line without multipv as the top rank when one line is searched', async () => {
      const result: Promise<SearchResult> = client.search(request({ multiPv: 1 }));

      transport.feed('info depth 4 score cp 20 pv e7e8q', 'bestmove e7e8q');

      await expect(result).resolves.toEqual({ bestMove: 'e7e8q', candidates: ['e7e8q'] });
    });

    it('should fall back to the best move when no info line carried a pv', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed('bestmove e2e4');

      await expect(result).resolves.toEqual({ bestMove: 'e2e4', candidates: ['e2e4'] });
    });

    it('should ignore unrelated and malformed lines when a search is running', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed(
        '',
        'readyok',
        'info string NNUE evaluation using nn-1234.nnue',
        'info depth 2 multipv x score cp 1 pv a2a3',
        'info depth 2 multipv 1 pv',
        'info depth 2 currmove e2e4 currmovenumber 1',
        'garbage line',
        'bestmove d2d4',
      );

      await expect(result).resolves.toEqual({ bestMove: 'd2d4', candidates: ['d2d4'] });
    });

    it('should ignore a best move when no search is running', () => {
      expect(() => transport.feed('bestmove e2e4', 'uciok')).not.toThrow();
    });
  });

  describe('failures', () => {
    it('should reject with EngineError when no best move arrives in 15000 ms', async () => {
      const result: Promise<SearchResult> = client.search(request());
      const assertion: Promise<void> = expect(result).rejects.toBeInstanceOf(EngineError);

      vi.advanceTimersByTime(ENGINE_TIMEOUT_MS);

      await assertion;
      expect(transport.sent.at(-1)).toBe('stop');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should drop the late best move of a timed out search when the next search runs', async () => {
      const timedOut: Promise<SearchResult> = client.search(request());
      const timedOutAssertion: Promise<void> = expect(timedOut).rejects.toBeInstanceOf(EngineError);
      vi.advanceTimersByTime(ENGINE_TIMEOUT_MS);
      await timedOutAssertion;
      const next: Promise<SearchResult> = client.search(request());

      transport.feed('bestmove a2a3', 'info depth 2 multipv 1 pv h7h6', 'bestmove h7h6');

      await expect(next).resolves.toEqual({ bestMove: 'h7h6', candidates: ['h7h6'] });
    });

    it('should reject with EngineError when the transport reports an error', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.fail('worker crashed');

      await expect(result).rejects.toBeInstanceOf(EngineError);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should reject with EngineError when the best move is (none)', async () => {
      const result: Promise<SearchResult> = client.search(request());

      transport.feed('bestmove (none)');

      await expect(result).rejects.toBeInstanceOf(EngineError);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should reject with EngineError when the transport cannot send', async () => {
      vi.spyOn(transport, 'send').mockImplementation((): void => {
        throw new Error('port closed');
      });

      const result: Promise<SearchResult> = client.search(request());

      await expect(result).rejects.toThrow(/port closed/);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('cancel', () => {
    it('should send stop and reject with SearchCancelledError when cancelled', async () => {
      const result: Promise<SearchResult> = client.search(request());

      client.cancel();

      await expect(result).rejects.toBeInstanceOf(SearchCancelledError);
      expect(transport.sent.at(-1)).toBe('stop');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should send nothing when cancelled without a running search', () => {
      client.cancel();

      expect(transport.sent).toEqual([]);
    });

    it('should ignore the best move of a cancelled search when the next search is running', async () => {
      const first: Promise<SearchResult> = client.search(request());
      const firstAssertion: Promise<void> =
        expect(first).rejects.toBeInstanceOf(SearchCancelledError);
      client.cancel();
      const second: Promise<SearchResult> = client.search(request());

      transport.feed(
        'info depth 3 multipv 1 pv a2a3',
        'bestmove a2a3',
        'info depth 4 multipv 1 pv e2e4',
        'bestmove e2e4',
      );

      await firstAssertion;
      await expect(second).resolves.toEqual({ bestMove: 'e2e4', candidates: ['e2e4'] });
    });

    it('should cancel the running search when a new search starts', async () => {
      const first: Promise<SearchResult> = client.search(request());
      const firstAssertion: Promise<void> =
        expect(first).rejects.toBeInstanceOf(SearchCancelledError);

      const second: Promise<SearchResult> = client.search(request({ limit: { moveTimeMs: 200 } }));
      transport.feed('bestmove a2a3', 'bestmove g1f3');

      await firstAssertion;
      await expect(second).resolves.toEqual({ bestMove: 'g1f3', candidates: ['g1f3'] });
      expect(transport.sent).toContain('stop');
    });
  });

  describe('dispose', () => {
    it('should reject a pending search and terminate the transport once when disposed', async () => {
      const result: Promise<SearchResult> = client.search(request());

      client.dispose();
      client.dispose();

      await expect(result).rejects.toBeInstanceOf(EngineError);
      expect(transport.terminateCalls).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should reject a pending init when disposed', async () => {
      const ready: Promise<void> = client.init();

      client.dispose();

      await expect(ready).rejects.toBeInstanceOf(EngineError);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('should reject search and init with EngineError when called after dispose', async () => {
      client.dispose();

      await expect(client.search(request())).rejects.toBeInstanceOf(EngineError);
      await expect(client.init()).rejects.toBeInstanceOf(EngineError);
      expect(transport.sent).toEqual([]);
      expect(transport.terminateCalls).toBe(1);
    });

    it('should ignore lines and errors that arrive after dispose', () => {
      client.dispose();

      expect(() => {
        transport.feed('bestmove e2e4', 'uciok');
        transport.fail('late failure');
      }).not.toThrow();
    });
  });
});
