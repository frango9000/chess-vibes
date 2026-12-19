import { createWorkerTransport } from './worker-transport';
import type { EngineTransport } from '../core/engine/transport';

class FakeWorker extends EventTarget {
  readonly posted: unknown[] = [];
  terminated: boolean = false;

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emitLine(data: unknown): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  emitError(message: string): void {
    this.dispatchEvent(new ErrorEvent('error', { message }));
  }
}

function transportFor(worker: FakeWorker): EngineTransport {
  return createWorkerTransport(worker as unknown as Worker);
}

describe('createWorkerTransport', () => {
  it('should pass lines posted by the worker to the line listener when they are strings', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);
    const lines: string[] = [];
    transport.onLine((line: string): void => {
      lines.push(line);
    });

    worker.emitLine('uciok');
    worker.emitLine('bestmove e2e4');
    worker.emitLine({ not: 'a line' });

    expect(lines).toEqual(['uciok', 'bestmove e2e4']);
  });

  it('should split a message into lines when the worker posts several at once', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);
    const lines: string[] = [];
    transport.onLine((line: string): void => {
      lines.push(line);
    });

    worker.emitLine('info depth 1\nbestmove e2e4\n');

    expect(lines).toEqual(['info depth 1', 'bestmove e2e4']);
  });

  it('should report the error message when the worker fires an error event', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);
    const reasons: string[] = [];
    transport.onError((reason: string): void => {
      reasons.push(reason);
    });

    worker.emitError('script failed to load');

    expect(reasons).toEqual(['script failed to load']);
  });

  it('should report a generic reason when the error event has no message', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);
    const reasons: string[] = [];
    transport.onError((reason: string): void => {
      reasons.push(reason);
    });

    worker.emitError('');

    expect(reasons).toEqual(['engine worker error']);
  });

  it('should post the line to the worker when send is called', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);

    transport.send('uci');

    expect(worker.posted).toEqual(['uci']);
  });

  it('should terminate the worker when terminate is called', () => {
    const worker: FakeWorker = new FakeWorker();
    const transport: EngineTransport = transportFor(worker);

    transport.terminate();

    expect(worker.terminated).toBe(true);
  });
});
