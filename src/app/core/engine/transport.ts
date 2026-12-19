export interface EngineTransport {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (reason: string) => void): void;
  terminate(): void;
}
