export class AudioSystem {
  private context: AudioContext | null = null;
  private engineOscillator: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private enabled = true;
  private muted = false;
  private readonly lastPlayed = new Map<string, number>();

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopEngine();
  }

  initialize(): void {
    if (!this.enabled || this.context) return;
    try {
      this.context = new AudioContext();
      this.engineOscillator = this.context.createOscillator();
      this.engineFilter = this.context.createBiquadFilter();
      this.engineGain = this.context.createGain();
      this.engineOscillator.type = 'sawtooth';
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;
      this.engineGain.gain.value = 0;
      this.engineOscillator
        .connect(this.engineFilter)
        .connect(this.engineGain)
        .connect(this.context.destination);
      this.engineOscillator.start();
    } catch {
      this.enabled = false;
    }
  }

  resume(): void {
    if (this.context?.state === 'suspended') void this.context.resume();
  }

  update(speed: number, throttle: boolean): void {
    if (!this.context || !this.engineOscillator || !this.engineGain || !this.engineFilter) return;
    if (this.muted) {
      this.stopEngine();
      return;
    }
    const now = this.context.currentTime;
    const magnitude = Math.min(1, Math.abs(speed) / 24);
    this.engineOscillator.frequency.setTargetAtTime(68 + magnitude * 165 + (throttle ? 20 : 0), now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(240 + magnitude * 520 + (throttle ? 120 : 0), now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.014 + magnitude * 0.036, now, 0.08);
  }

  stopEngine(): void {
    if (!this.context || !this.engineGain) return;
    const now = this.context.currentTime;
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setValueAtTime(this.engineGain.gain.value, now);
    this.engineGain.gain.linearRampToValueAtTime(0, now + 0.05);
  }

  countdown(): void { this.playThrottled('countdown', 440, 0.09, 0); }
  countdownGo(): void { this.playThrottled('countdown-go', 880, 0.16, 0); }
  boost(): void { this.playThrottled('boost', 580, 0.14, 0.25); }
  startBoost(): void {
    if (this.muted) return;
    const nowSec = performance.now() / 1000;
    if ((this.lastPlayed.get('start-boost') ?? -Infinity) + 0.4 > nowSec) return;
    this.lastPlayed.set('start-boost', nowSec);
    if (!this.context) return;

    const now = this.context.currentTime;
    const osc1 = this.context.createOscillator();
    const osc2 = this.context.createOscillator();
    const gain = this.context.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(520, now);
    osc1.frequency.exponentialRampToValueAtTime(1040, now + 0.24);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(780, now + 0.04);
    osc2.frequency.exponentialRampToValueAtTime(1560, now + 0.28);

    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.context.destination);

    osc1.start(now);
    osc2.start(now + 0.04);
    osc1.stop(now + 0.25);
    osc2.stop(now + 0.29);
  }
  finish(): void { this.playThrottled('finish', 740, 0.18, 0); }
  collision(): void { this.playThrottled('collision', 115, 0.1, 0.12); }
  grass(): void { this.playThrottled('grass', 82, 0.045, 0.16); }
  drift(): void { this.playThrottled('drift', 210, 0.045, 0.09); }
  itemPickup(): void {
    if (this.muted) return;
    const nowSec = performance.now() / 1000;
    if ((this.lastPlayed.get('item-pickup') ?? -Infinity) + 0.15 > nowSec) return;
    this.lastPlayed.set('item-pickup', nowSec);
    if (!this.context) return;

    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1320, now + 0.06);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.context.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }
  nitro(): void {
    if (this.muted) return;
    const nowSec = performance.now() / 1000;
    if ((this.lastPlayed.get('nitro') ?? -Infinity) + 0.25 > nowSec) return;
    this.lastPlayed.set('nitro', nowSec);
    if (!this.context) return;

    const now = this.context.currentTime;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.26);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain).connect(this.context.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }
  shield(): void {
    if (this.muted) return;
    const nowSec = performance.now() / 1000;
    if ((this.lastPlayed.get('shield') ?? -Infinity) + 0.25 > nowSec) return;
    this.lastPlayed.set('shield', nowSec);
    if (!this.context) return;

    const now = this.context.currentTime;
    const osc1 = this.context.createOscillator();
    const osc2 = this.context.createOscillator();
    const gain = this.context.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(320, now);
    osc1.frequency.exponentialRampToValueAtTime(420, now + 0.28);
    osc2.frequency.setValueAtTime(480, now);
    osc2.frequency.exponentialRampToValueAtTime(640, now + 0.28);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.context.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.33);
    osc2.stop(now + 0.33);
  }

  dispose(): void {
    this.stopEngine();
    this.engineOscillator?.stop();
    this.context?.close();
    this.engineOscillator = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.context = null;
  }

  private playThrottled(key: string, frequency: number, duration: number, cooldown: number): void {
    if (this.muted) return;
    const now = performance.now() / 1000;
    if ((this.lastPlayed.get(key) ?? -Infinity) + cooldown > now) return;
    this.lastPlayed.set(key, now);
    this.beep(frequency, duration);
  }

  private beep(frequency: number, duration: number): void {
    if (!this.context || this.muted) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}
