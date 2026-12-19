import { TestBed } from '@angular/core/testing';
import type { KeyValueStore } from '../core/storage/storage';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import { KEY_VALUE_STORE, PlayStore } from './play-store';
import { SoundPlayer } from './sound';

class MemoryStore implements KeyValueStore {
  private readonly items: Map<string, string> = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

interface FakeNode {
  readonly frequency: { value: number };
  readonly gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  type: string;
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface FakeContext {
  readonly instances: number;
  readonly oscillators: FakeNode[];
  state: string;
  readonly resume: ReturnType<typeof vi.fn>;
}

const created: FakeContext[] = [];

function fakeNode(): FakeNode {
  const node: FakeNode = {
    frequency: { value: 0 },
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    type: 'sine',
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  node.connect.mockReturnValue(node);
  return node;
}

class FakeAudioContext {
  readonly currentTime: number = 0;
  readonly destination: object = {};
  readonly oscillators: FakeNode[] = [];
  readonly resume: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(undefined);
  state: string = 'running';

  constructor() {
    created.push(this as unknown as FakeContext);
  }

  createOscillator(): FakeNode {
    const node: FakeNode = fakeNode();
    this.oscillators.push(node);
    return node;
  }

  createGain(): FakeNode {
    return fakeNode();
  }
}

function player(soundOn: boolean): SoundPlayer {
  TestBed.configureTestingModule({
    providers: [
      { provide: KEY_VALUE_STORE, useValue: new MemoryStore() },
      { provide: ENGINE_GATEWAY, useValue: { search: vi.fn(), cancel: vi.fn() } },
    ],
  });
  TestBed.inject(PlayStore).updateSettings({ soundOn });
  return TestBed.inject(SoundPlayer);
}

function startedTones(): number {
  return created.reduce(
    (total: number, context: FakeContext): number =>
      total +
      context.oscillators.reduce(
        (sum: number, node: FakeNode): number => sum + node.start.mock.calls.length,
        0,
      ),
    0,
  );
}

describe('SoundPlayer', () => {
  beforeEach(() => {
    created.length = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should create no audio context when sound is off', () => {
    const sound: SoundPlayer = player(false);

    sound.play('move');
    sound.unlock();

    expect(created).toHaveLength(0);
  });

  it('should not throw when the browser has no audio context', () => {
    vi.stubGlobal('AudioContext', undefined);
    const sound: SoundPlayer = player(true);

    expect((): void => sound.play('capture')).not.toThrow();
    expect(created).toHaveLength(0);
  });

  it('should create the audio context only when the first sound plays', () => {
    const sound: SoundPlayer = player(true);

    expect(created).toHaveLength(0);
    sound.play('move');

    expect(created).toHaveLength(1);
  });

  it('should play one tone per move sound and reuse the audio context when played twice', () => {
    const sound: SoundPlayer = player(true);

    sound.play('move');
    sound.play('move');

    expect(created).toHaveLength(1);
    expect(startedTones()).toBe(2);
  });

  it('should play a different pitch when the sound is a capture', () => {
    const sound: SoundPlayer = player(true);

    sound.play('move');
    sound.play('capture');

    const [move, capture]: FakeNode[] = created[0].oscillators;
    expect(capture.frequency.value).not.toBe(move.frequency.value);
  });

  it('should play several tones when the game is over', () => {
    const sound: SoundPlayer = player(true);

    sound.play('game-over');

    expect(startedTones()).toBeGreaterThan(1);
  });

  it('should stay silent without throwing when the audio context cannot be created', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new DOMException('too many contexts', 'NotSupportedError');
        }
      },
    );
    const sound: SoundPlayer = player(true);

    expect((): void => sound.play('move')).not.toThrow();
    expect((): void => sound.unlock()).not.toThrow();
  });

  it('should stay silent when the browser refuses to resume the audio context', async () => {
    const sound: SoundPlayer = player(true);
    sound.unlock();
    created[0].state = 'suspended';
    created[0].resume.mockRejectedValue(new DOMException('blocked', 'InvalidStateError'));

    sound.play('check');
    await Promise.resolve();
    await Promise.resolve();
    sound.play('check');

    expect(startedTones()).toBe(2);
    expect(created[0].resume).toHaveBeenCalledTimes(1);
  });

  it('should resume the audio context when the browser left it suspended', () => {
    const sound: SoundPlayer = player(true);
    sound.unlock();
    created[0].state = 'suspended';

    sound.play('check');

    expect(created[0].resume).toHaveBeenCalled();
  });
});
