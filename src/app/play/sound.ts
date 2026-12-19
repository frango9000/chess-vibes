import { Injectable, inject } from '@angular/core';
import { PlayStore } from './play-store';

export type SoundKind = 'move' | 'capture' | 'check' | 'game-over';

interface Tone {
  readonly frequency: number;
  readonly delay: number;
  readonly duration: number;
  readonly type: OscillatorType;
  readonly volume: number;
}

const SILENCE: number = 0.0001;

const TONES: Readonly<Record<SoundKind, readonly Tone[]>> = {
  move: [{ frequency: 520, delay: 0, duration: 0.08, type: 'triangle', volume: 0.12 }],
  capture: [{ frequency: 260, delay: 0, duration: 0.14, type: 'square', volume: 0.08 }],
  check: [
    { frequency: 660, delay: 0, duration: 0.1, type: 'triangle', volume: 0.12 },
    { frequency: 880, delay: 0.1, duration: 0.16, type: 'triangle', volume: 0.12 },
  ],
  'game-over': [
    { frequency: 523, delay: 0, duration: 0.2, type: 'triangle', volume: 0.14 },
    { frequency: 392, delay: 0.2, duration: 0.2, type: 'triangle', volume: 0.14 },
    { frequency: 330, delay: 0.4, duration: 0.4, type: 'triangle', volume: 0.14 },
  ],
};

function createContext(): AudioContext | null {
  return typeof globalThis.AudioContext === 'function' ? new globalThis.AudioContext() : null;
}

@Injectable({ providedIn: 'root' })
export class SoundPlayer {
  private readonly store: PlayStore = inject(PlayStore);
  private context: AudioContext | null = null;
  private broken: boolean = false;

  unlock(): void {
    this.audioContext();
  }

  play(kind: SoundKind): void {
    const context: AudioContext | null = this.audioContext();
    if (context === null) {
      return;
    }
    TONES[kind].forEach((tone: Tone): void => this.playTone(context, tone));
  }

  private audioContext(): AudioContext | null {
    if (!this.store.settings().soundOn || this.broken) {
      return null;
    }
    try {
      this.context ??= createContext();
    } catch {
      return this.giveUp();
    }
    if (this.context?.state === 'suspended') {
      this.context.resume().catch((): void => {
        this.giveUp();
      });
    }
    return this.context;
  }

  private giveUp(): null {
    this.broken = true;
    this.context = null;
    return null;
  }

  private playTone(context: AudioContext, tone: Tone): void {
    const start: number = context.currentTime + tone.delay;
    const end: number = start + tone.duration;
    const oscillator: OscillatorNode = context.createOscillator();
    const gain: GainNode = context.createGain();
    oscillator.type = tone.type;
    oscillator.frequency.value = tone.frequency;
    gain.gain.setValueAtTime(SILENCE, start);
    gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(SILENCE, end);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end);
  }
}
