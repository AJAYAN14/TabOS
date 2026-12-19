import type { NoiseSoundId } from '../types';

type SoundListener = (state: { playingId: NoiseSoundId | null; volume: number }) => void;

class NoiseAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sourceNodes: AudioNode[] = [];
  private timers: number[] = [];
  private playingId: NoiseSoundId | null = null;
  private volume = 0.55;
  private listeners = new Set<SoundListener>();

  subscribe(listener: SoundListener): () => void {
    this.listeners.add(listener);
    listener({ playingId: this.playingId, volume: this.volume });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const fn of this.listeners) {
      fn({ playingId: this.playingId, volume: this.volume });
    }
  }

  getState() {
    return { playingId: this.playingId, volume: this.volume };
  }

  setVolume(next: number) {
    this.volume = Math.max(0, Math.min(1, next));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.45, this.ctx.currentTime, 0.05);
    }
    this.emit();
  }

  stop() {
    for (const timerId of this.timers) {
      window.clearInterval(timerId);
    }
    this.timers = [];
    for (const node of this.sourceNodes) {
      try {
        if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore cleanup errors
      }
    }
    this.sourceNodes = [];
    this.playingId = null;
    this.emit();
  }

  async toggle(soundId: NoiseSoundId, volume?: number) {
    if (typeof volume === 'number') {
      this.volume = Math.max(0, Math.min(1, volume));
    }
    if (this.playingId === soundId) {
      this.stop();
      return;
    }
    await this.play(soundId);
  }

  async play(soundId: NoiseSoundId) {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.stop();
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => {});
    }

    const ctx = this.ctx;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(Math.max(0.001, this.volume * 0.45), ctx.currentTime + 0.35);
    master.connect(ctx.destination);
    this.masterGain = master;

    const createNoiseBuffer = (pink: boolean) => {
      const len = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const out = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        if (pink) {
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
        } else {
          out[i] = white * 0.35;
        }
      }
      return buffer;
    };

    const buffer = createNoiseBuffer(soundId !== 'white');
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    if (soundId === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.55;
    } else if (soundId === 'forest') {
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.7;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.16;
      lfoGain.gain.value = 240;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.sourceNodes.push(lfo, lfoGain);
    } else if (soundId === 'cafe') {
      filter.type = 'lowpass';
      filter.frequency.value = 820;
      filter.Q.value = 0.5;
    } else if (soundId === 'fireplace') {
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const crackleTimer = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.playingId !== 'fireplace') return;
        if (Math.random() > 0.55) return;
        const popOsc = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        popOsc.type = 'triangle';
        popOsc.frequency.value = 900 + Math.random() * 1800;
        const t0 = this.ctx.currentTime;
        popGain.gain.setValueAtTime(0.08 * Math.random(), t0);
        popGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035);
        popOsc.connect(popGain);
        popGain.connect(this.masterGain);
        popOsc.start(t0);
        popOsc.stop(t0 + 0.04);
      }, 220);
      this.timers.push(crackleTimer);
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
    }

    src.connect(filter);
    filter.connect(master);
    src.start();
    this.sourceNodes.push(src, filter, master);
    this.playingId = soundId;
    this.emit();
  }
}

export const noiseAudioEngine = new NoiseAudioEngine();
