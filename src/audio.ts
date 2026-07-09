// Fathom — tiny Web Audio synth (no files). Optional; started on first gesture.
export class Audio {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensure() {
    if (!this.ctx) {
      const AC =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  }

  // Call from a user gesture to unlock audio.
  unlock() {
    this.ensure();
  }

  private blip(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain = 0.08,
    slideTo?: number
  ) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  eat() {
    this.blip(620 + Math.random() * 60, 0.08, "triangle", 0.05);
  }
  sonar() {
    this.blip(880, 0.25, "sine", 0.06, 320);
  }
  ink() {
    this.blip(180, 0.3, "sawtooth", 0.05, 90);
  }
  caught() {
    this.blip(300, 0.5, "square", 0.09, 70);
  }
  descend() {
    this.blip(200, 0.6, "sine", 0.08, 500);
  }
  flare() {
    this.blip(500, 0.4, "sawtooth", 0.05, 900);
  }
  listener() {
    this.blip(420, 0.18, "sine", 0.05, 260);
  }
}
