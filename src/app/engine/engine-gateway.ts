import { Injectable, InjectionToken, OnDestroy, inject } from '@angular/core';
import type { MoveSearcher } from '../core/difficulty/choose-move';
import {
  ENGINE_TIMEOUT_MS,
  EngineError,
  SearchCancelledError,
  UciClient,
} from '../core/engine/uci-client';
import type { SearchRequest, SearchResult } from '../core/engine/uci-client';
import { createWorkerTransport } from './worker-transport';
import type { EngineTransport } from '../core/engine/transport';

export interface EngineGateway extends MoveSearcher {
  cancel(): void;
}

export const ENGINE_GATEWAY: InjectionToken<EngineGateway> = new InjectionToken<EngineGateway>(
  'ENGINE_GATEWAY',
  {
    providedIn: 'root',
    factory: (): EngineGateway => inject(BrowserEngineGateway),
  },
);

export const ENGINE_WORKER_URL: string = 'engine/stockfish-19-lite-single.js';

export const ENGINE_WORKER_FACTORY: InjectionToken<() => Worker> = new InjectionToken<() => Worker>(
  'ENGINE_WORKER_FACTORY',
  {
    providedIn: 'root',
    factory: (): (() => Worker) => (): Worker =>
      new Worker(new URL(ENGINE_WORKER_URL, document.baseURI)),
  },
);

interface EngineSession {
  readonly client: UciClient;
  readonly ready: Promise<UciClient>;
}

@Injectable({ providedIn: 'root' })
export class BrowserEngineGateway implements EngineGateway, OnDestroy {
  private readonly createWorker: () => Worker = inject(ENGINE_WORKER_FACTORY);
  private session: EngineSession | undefined;
  private latestSearchId: number = 0;

  search(request: SearchRequest): Promise<SearchResult> {
    const searchId: number = ++this.latestSearchId;
    return new Promise<SearchResult>(
      (resolve: (result: SearchResult) => void, reject: (error: Error) => void): void => {
        const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
          this.abandonSession(searchId);
          reject(new EngineError(`engine did not answer within ${ENGINE_TIMEOUT_MS} ms`));
        }, ENGINE_TIMEOUT_MS);
        this.runSearch(searchId, request)
          .then(resolve, reject)
          .finally((): void => clearTimeout(timer));
      },
    );
  }

  cancel(): void {
    this.latestSearchId += 1;
    this.session?.client.cancel();
  }

  ngOnDestroy(): void {
    this.discard(this.session?.client);
  }

  private async runSearch(searchId: number, request: SearchRequest): Promise<SearchResult> {
    const client: UciClient = await this.acquireClient();
    if (searchId !== this.latestSearchId) {
      throw new SearchCancelledError();
    }
    try {
      return await client.search(request);
    } catch (error: unknown) {
      if (error instanceof EngineError) {
        this.discard(client);
      }
      throw error;
    }
  }

  private acquireClient(): Promise<UciClient> {
    if (this.session !== undefined) {
      return this.session.ready;
    }
    const client: UciClient = this.startClient();
    const ready: Promise<UciClient> = client.init().then(
      (): UciClient => client,
      (error: unknown): never => {
        this.discard(client);
        throw error;
      },
    );
    this.session = { client, ready };
    return ready;
  }

  private startClient(): UciClient {
    let worker: Worker;
    try {
      worker = this.createWorker();
    } catch (error: unknown) {
      throw new EngineError(`could not start the engine worker: ${String(error)}`);
    }
    const transport: EngineTransport = createWorkerTransport(worker);
    const client: UciClient = new UciClient(transport);
    transport.onError((): void => this.discard(client));
    return client;
  }

  private abandonSession(searchId: number): void {
    if (searchId === this.latestSearchId) {
      this.discard(this.session?.client);
    }
  }

  private discard(client: UciClient | undefined): void {
    if (client === undefined) {
      return;
    }
    client.dispose();
    if (this.session?.client === client) {
      this.session = undefined;
    }
  }
}
