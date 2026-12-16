import { TestBed } from '@angular/core/testing';
import { ENGINE_TIMEOUT_MS, EngineError, SearchCancelledError } from '../core/engine/uci-client';
import type { SearchRequest, SearchResult } from '../core/engine/uci-client';
import { BrowserEngineGateway, ENGINE_WORKER_FACTORY } from './engine-gateway';

type Behaviour = 'answer' | 'crash-on-uci' | 'crash-on-go' | 'silent';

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
      this.respondToUci();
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

  private respondToUci(): void {
    if (this.behaviour === 'crash-on-uci') {
      this.crash('wasm failed to compile');
      return;
    }
    this.emit('uciok');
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

interface Fixture {
  readonly gateway: BrowserEngineGateway;
  readonly workers: FakeWorker[];
}

function gatewayWith(behaviours: readonly Behaviour[], factory?: () => Worker): Fixture {
  const workers: FakeWorker[] = [];
  const defaultFactory: () => Worker = (): Worker => {
    const worker: FakeWorker = new FakeWorker(behaviours[workers.length] ?? 'answer');
    workers.push(worker);
    return worker as unknown as Worker;
  };
  TestBed.configureTestingModule({
    providers: [{ provide: ENGINE_WORKER_FACTORY, useValue: factory ?? defaultFactory }],
  });
  return { gateway: TestBed.inject(BrowserEngineGateway), workers };
}

describe('BrowserEngineGateway', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start one worker when the first search runs', async () => {
    const { gateway, workers }: Fixture = gatewayWith(['answer']);

    const first: SearchResult = await gateway.search(REQUEST);
    const second: SearchResult = await gateway.search(REQUEST);

    expect(first.bestMove).toBe('e2e4');
    expect(second.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(1);
  });

  it('should not start a worker when no search has run', () => {
    const { workers }: Fixture = gatewayWith(['answer']);

    expect(workers).toHaveLength(0);
  });

  it('should start a fresh worker when a search follows a failed start up', async () => {
    const { gateway, workers }: Fixture = gatewayWith(['crash-on-uci', 'answer']);

    await expect(gateway.search(REQUEST)).rejects.toBeInstanceOf(EngineError);
    const result: SearchResult = await gateway.search(REQUEST);

    expect(result.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
  });

  it('should reject with an EngineError when the worker cannot be created', async () => {
    const { gateway }: Fixture = gatewayWith([], (): Worker => {
      throw new Error('Worker is not defined');
    });

    await expect(gateway.search(REQUEST)).rejects.toBeInstanceOf(EngineError);
  });

  it('should start a fresh worker when a search follows an EngineError', async () => {
    const { gateway, workers }: Fixture = gatewayWith(['crash-on-go', 'answer']);

    await expect(gateway.search(REQUEST)).rejects.toBeInstanceOf(EngineError);
    const result: SearchResult = await gateway.search(REQUEST);

    expect(result.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
    expect(workers[1].terminated).toBe(false);
  });

  it('should start a fresh worker when the worker crashed while idle', async () => {
    const { gateway, workers }: Fixture = gatewayWith(['answer', 'answer']);
    await gateway.search(REQUEST);

    workers[0].crash('out of memory');
    const result: SearchResult = await gateway.search(REQUEST);

    expect(result.bestMove).toBe('e2e4');
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
  });

  it('should fail within the engine timeout and drop the worker when the engine never answers', async () => {
    vi.useFakeTimers();
    const { gateway, workers }: Fixture = gatewayWith(['silent']);
    const outcome: Promise<unknown> = gateway.search(REQUEST).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(ENGINE_TIMEOUT_MS);

    expect(await outcome).toBeInstanceOf(EngineError);
    expect(workers[0].terminated).toBe(true);
  });

  it('should not send a search to the engine when it is cancelled during start up', async () => {
    const { gateway, workers }: Fixture = gatewayWith(['answer']);
    const outcome: Promise<unknown> = gateway.search(REQUEST).catch((error: unknown) => error);

    gateway.cancel();

    expect(await outcome).toBeInstanceOf(SearchCancelledError);
    expect(workers[0].posted.some((line: string): boolean => line.startsWith('go'))).toBe(false);
  });
});
