import type { EngineTransport } from '../core/engine/transport';

export function createWorkerTransport(worker: Worker): EngineTransport {
  const lineListeners: ((line: string) => void)[] = [];
  const errorListeners: ((reason: string) => void)[] = [];

  worker.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (typeof event.data !== 'string') {
      return;
    }
    event.data
      .split('\n')
      .filter((line: string): boolean => line.trim() !== '')
      .forEach((line: string): void => {
        lineListeners.forEach((listener: (line: string) => void): void => listener(line));
      });
  });

  worker.addEventListener('error', (event: ErrorEvent): void => {
    const reason: string = event.message || 'engine worker error';
    errorListeners.forEach((listener: (reason: string) => void): void => listener(reason));
  });

  return {
    send: (line: string): void => worker.postMessage(line),
    onLine: (listener: (line: string) => void): void => {
      lineListeners.push(listener);
    },
    onError: (listener: (reason: string) => void): void => {
      errorListeners.push(listener);
    },
    terminate: (): void => worker.terminate(),
  };
}
