import { TestBed } from '@angular/core/testing';
import { ENGINE_TIMEOUT_MS, EngineError, SearchCancelledError } from '../core/engine/uci-client';
import type { SearchRequest, SearchResult } from '../core/engine/uci-client';
import { BrowserEngineGateway, ENGINE_WORKER_FACTORY } from './engine-gateway';

type Behaviour = 'answer' | 'crash-on-go' | 'silent';

class FakeWorker extends EventTarget {
  readonly posted: string[] = [];
  terminated: boolean = false;

  constructor(private readonly behaviour: Behaviour) {
    super();
  }

  postMessage(message: string): void {
    this.posted.push(message);
    if (this.behaviour === 'silent') {
      return;
    }
    if (message === 'uci') {
      this.emit('uciok');
    }
    if (message.startsWith('go')) {
      this.respondToGo();
    }
  }

  terminate(): void {
    this.terminated = true;
  }

  crash(message: string): void {
    this.dispatchEvent(new ErrorEvent('error', { message }));
  }

  private respondToGo(): void {
    if (this.behaviour === 'crash-on-go') {
      this.crash('wasm trap');
      return;
    }
    this.emit('bestmove e2e4');
  }

  private emit(line: string): void {
    this.dispatchEvent(new MessageEvent('message', { data: line }));
  }
}

const REQUEST: SearchRequest = {
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  skillLevel: 0,
  multiPv: 1,
  limit: { depth: 1 },
};

function gatewayWith(behaviours: readonly Behaviour[]): {
  gateway: BrowserEngineGateway;
  workers: FakeWorker[];
} {
  const workers: FakeWorker[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ENGINE_WORKER_FACTORY,
        useValue: (): Worker => {
          const worker: FakeWorker = new FakeWorker(behaviours[workers.length] ?? 'answer');
          workers.push(worker);
          return worker as unknown as Worker;
        },
      },
    ],
  });
  return { gateway: TestBed.inject(BrowserEngineGateway), workers };
}

describe('BrowserEngineGateway', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start one worker when the first search runs', async () => {
    const { gateway, workers } = gatewayWith(['answer']);
    expect(workers).toHaveLength(0);

    const first: SearchResult = await gateway.search(REQUEST);
    const second: SearchResult = await gateway.search(REQUEST);

    expect(first.bestMove).toBe('e2e4');
    expect(second.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(1);
  });

  it('should start a fresh worker when a search follows an EngineError', async () => {
    const { gateway, workers } = gatewayWith(['crash-on-go', 'answer']);

    await expect(gateway.search(REQUEST)).rejects.toBeInstanceOf(EngineError);
    const result: SearchResult = await gateway.search(REQUEST);

    expect(result.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
    expect(workers[1].terminated).toBe(false);
  });

  it('should start a fresh worker when the worker crashed while idle', async () => {
    const { gateway, workers } = gatewayWith(['answer', 'answer']);
    await gateway.search(REQUEST);

    workers[0].crash('out of memory');
    const result: SearchResult = await gateway.search(REQUEST);

    expect(result.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
  });

  it('should fail within the engine timeout and drop the worker when the engine never answers', async () => {
    vi.useFakeTimers();
    const { gateway, workers } = gatewayWith(['silent']);
    const outcome: Promise<unknown> = gateway.search(REQUEST).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(ENGINE_TIMEOUT_MS);

    expect(await outcome).toBeInstanceOf(EngineError);
    expect(workers[0].terminated).toBe(true);
  });

  it('should not send a search to the engine when it is cancelled during start up', async () => {
    const { gateway, workers } = gatewayWith(['answer']);
    const outcome: Promise<unknown> = gateway.search(REQUEST).catch((error: unknown) => error);

    gateway.cancel();

    expect(await outcome).toBeInstanceOf(SearchCancelledError);
    expect(workers[0].posted.some((line: string): boolean => line.startsWith('go'))).toBe(false);
  });
});
