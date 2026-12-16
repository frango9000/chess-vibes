import type { EngineTransport } from '../../src/app/core/engine/transport';

interface StockfishEngine {
  processCommand(command: string): void;
  terminate(): void;
}

interface StockfishFactory {
  (engine: string, onLine: (line: string) => void): StockfishEngine;
  findEngine(flavour: string): string;
}

const ENGINE_FLAVOUR: string = 'lite-single';

export function createNodeTransport(): EngineTransport {
  const factory: StockfishFactory = require('stockfish') as StockfishFactory;
  const enginePath: string = require.resolve(factory.findEngine(ENGINE_FLAVOUR));
  // The engine script keeps its state at module level, so a second engine needs a fresh copy.
  delete require.cache[enginePath];
  const lineListeners: ((line: string) => void)[] = [];
  const errorListeners: ((reason: string) => void)[] = [];
  const engine: StockfishEngine = factory(enginePath, (line: string): void => {
    lineListeners.forEach((listener: (line: string) => void): void => listener(line));
  });
  let terminated: boolean = false;

  return {
    send(line: string): void {
      if (terminated) {
        throw new Error('engine was terminated');
      }
      try {
        engine.processCommand(line);
      } catch (error: unknown) {
        const reason: string = error instanceof Error ? error.message : String(error);
        errorListeners.forEach((listener: (reason: string) => void): void => listener(reason));
        throw error;
      }
    },
    onLine(listener: (line: string) => void): void {
      lineListeners.push(listener);
    },
    onError(listener: (reason: string) => void): void {
      errorListeners.push(listener);
    },
    terminate(): void {
      if (!terminated) {
        terminated = true;
        engine.terminate();
      }
    },
  };
}
