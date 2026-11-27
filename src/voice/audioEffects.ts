/**
 * Pure Web Audio API telephony sound synthesizer (zero external audio asset files).
 * Generates authentic Indian dual-tone ringback, feature-phone callback chimes,
 * DTMF touch tones, SMS alerts, and subtle rural line static when Noisy Line mode is ON.
 */
class TelephonyAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseNode: AudioNode | null = null;
  private noiseGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Indian PSTN ringback tone (400Hz + 425Hz double cadence). */
  playRingbackPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const playBurst = (offsetSec: number, durationSec: number) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.frequency.value = 400;
      osc2.frequency.value = 425;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + offsetSec);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + offsetSec + 0.03);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + offsetSec + durationSec
      );

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(ctx.currentTime + offsetSec);
      osc2.start(ctx.currentTime + offsetSec);
      osc1.stop(ctx.currentTime + offsetSec + durationSec + 0.02);
      osc2.stop(ctx.currentTime + offsetSec + durationSec + 0.02);
    };

    playBurst(0, 0.35);
    playBurst(0.55, 0.35);
  }

  /** Warm feature-phone incoming callback melody chime. */
  playIncomingRing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [659.25, 783.99, 987.77, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.14;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  /** Standard ITU DTMF dual-frequency keypad tone. */
  playDtmf(digit: string): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const matrix: Record<string, [number, number]> = {
      '1': [697, 1209],
      '2': [697, 1336],
      '3': [697, 1477],
      '4': [770, 1209],
      '5': [770, 1336],
      '6': [770, 1477],
      '7': [852, 1209],
      '8': [852, 1336],
      '9': [852, 1477],
      '*': [941, 1209],
      '0': [941, 1336],
      '#': [941, 1477],
    };

    const freqs = matrix[digit];
    if (!freqs) return;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.frequency.value = freqs[0];
    osc2.frequency.value = freqs[1];
    gain.gain.setValueAtTime(0.07, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start();
    osc2.start();
    osc1.stop(ctx.currentTime + 0.15);
    osc2.stop(ctx.currentTime + 0.15);
  }

  /** Crisp two-note SMS notification alert. */
  playSmsAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.12;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  /** Subtle filtered rural telephone static when Noisy Line demo toggle is enabled. */
  setNoisyLineStatic(enabled: boolean): void {
    if (!enabled) {
      if (this.noiseNode) {
        try {
          (this.noiseNode as AudioBufferSourceNode).stop();
        } catch {
          // ignore
        }
        this.noiseNode.disconnect();
        this.noiseNode = null;
      }
      if (this.noiseGain) {
        this.noiseGain.disconnect();
        this.noiseGain = null;
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || this.noiseNode) return;

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.value = 0.018;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    this.noiseNode = source;
    this.noiseGain = gain;
  }
}

export const telephonyAudio = new TelephonyAudioEngine();
