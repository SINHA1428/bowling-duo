import type { AlleyThemeId } from '@bowling-duo/shared';

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicMuted = typeof localStorage !== "undefined" ? localStorage.getItem("bd_music_muted") === "1" : false;
  private currentTheme: AlleyThemeId = "neon";
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicGain: GainNode | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicStep = 0;
  private rollSource: AudioBufferSourceNode | null = null;
  private rollGain: GainNode | null = null;
  private anticipationNodes: Array<AudioScheduledSourceNode> = [];
  private anticipationGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopRoll();
      this.stopCrowdAnticipation();
      this.stopMusic();
    } else if (!this.musicMuted) {
      this.startMusic(this.currentTheme);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMusicMuted(muted: boolean) {
    this.musicMuted = muted;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("bd_music_muted", muted ? "1" : "0");
    }
    if (muted) {
      this.stopMusic();
    } else if (!this.muted) {
      this.startMusic(this.currentTheme);
    }
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  setMusicTheme(theme: AlleyThemeId) {
    const changed = this.currentTheme !== theme;
    this.currentTheme = theme;
    if (!this.muted && !this.musicMuted && (changed || !this.musicTimer)) {
      this.startMusic(theme);
    }
  }

  private stopAmbientBed() {
    if (this.ambientSource) {
      try { this.ambientSource.stop(); } catch { /* ignore */ }
      this.ambientSource = null;
    }
    this.ambientFilter = null;
    this.ambientGain = null;
  }

  private startAmbientBed(ctx: AudioContext, targetGain: GainNode, mode: "breeze" | "wind") {
    this.stopAmbientBed();
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + (mode === "wind" ? 0.03 : 0.05) * w) / (mode === "wind" ? 1.03 : 1.05);
      data[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = mode === "wind" ? 420 : 280;
    filter.Q.value = mode === "wind" ? 2.8 : 0.9;

    const g = ctx.createGain();
    g.gain.value = mode === "wind" ? 0.16 : 0.1;

    src.connect(filter).connect(g).connect(targetGain);
    src.start();
    this.ambientSource = src;
    this.ambientFilter = filter;
    this.ambientGain = g;
  }

  startMusic(theme: AlleyThemeId) {
    this.currentTheme = theme;
    if (this.muted || this.musicMuted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopMusic();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.24, ctx.currentTime + 0.55);
    master.connect(ctx.destination);
    this.musicGain = master;
    this.musicStep = 0;

    if (theme === "rooftop") this.startAmbientBed(ctx, master, "breeze");
    else if (theme === "glacier") this.startAmbientBed(ctx, master, "wind");

    const stepMs =
      theme === "neon" ? 258 :      // ~116 BPM 8th notes
      theme === "retro80s" ? 245 :  // ~122 BPM 8th notes
      theme === "rooftop" ? 340 :   // ~88 BPM 8th notes
      520;                          // ~72 BPM ambient glacier drift

    const tick = () => {
      if (!this.ctx || !this.musicGain || this.muted || this.musicMuted) return;
      if (this.ctx.state === "suspended") return;
      const now = this.ctx.currentTime;
      const s = this.musicStep++;
      const out = this.musicGain;

      if (theme === "neon") {
        // Synthwave bassline (A minor: A1 - A1 - C2 - G1)
        const bassSeq = [55, 55, 65.41, 55, 49, 49, 61.74, 49, 43.65, 43.65, 55, 43.65, 49, 49, 65.41, 55];
        const bFreq = bassSeq[s % bassSeq.length];
        const bOsc = this.ctx.createOscillator();
        const bFilt = this.ctx.createBiquadFilter();
        const bGain = this.ctx.createGain();
        bOsc.type = "sawtooth";
        bOsc.frequency.setValueAtTime(bFreq, now);
        bFilt.type = "lowpass";
        bFilt.frequency.setValueAtTime(420, now);
        bFilt.frequency.exponentialRampToValueAtTime(140, now + 0.19);
        bGain.gain.setValueAtTime(0.11, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        bOsc.connect(bFilt).connect(bGain).connect(out);
        bOsc.start(now); bOsc.stop(now + 0.23);

        // Shimmering minor arp on alternating steps
        if (s % 2 === 0) {
          const arp = [220, 261.63, 329.63, 392.0, 329.63, 261.63, 293.66, 392.0];
          const aOsc = this.ctx.createOscillator();
          const aGain = this.ctx.createGain();
          aOsc.type = "triangle";
          aOsc.frequency.setValueAtTime(arp[(s >> 1) % arp.length], now);
          aGain.gain.setValueAtTime(0.04, now);
          aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          aOsc.connect(aGain).connect(out);
          aOsc.start(now); aOsc.stop(now + 0.25);
        }
        // Soft punch kick every 4 steps
        if (s % 4 === 0) {
          const k = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          k.type = "sine";
          k.frequency.setValueAtTime(115, now);
          k.frequency.exponentialRampToValueAtTime(38, now + 0.11);
          kg.gain.setValueAtTime(0.14, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          k.connect(kg).connect(out);
          k.start(now); k.stop(now + 0.14);
        }
      } else if (theme === "retro80s") {
        // Bouncy 80s diner walking bass in C major
        const bass = [65.41, 82.41, 98.0, 110.0, 87.31, 110.0, 130.81, 110.0, 73.42, 92.5, 110.0, 123.47, 98.0, 87.31, 82.41, 73.42];
        const b = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        b.type = "triangle";
        b.frequency.setValueAtTime(bass[s % bass.length], now);
        bg.gain.setValueAtTime(0.13, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        b.connect(bg).connect(out);
        b.start(now); b.stop(now + 0.21);

        // Cheerful diner electric-piano chord stabs on offbeats
        if (s % 4 === 2) {
          const chords = [[261.63, 329.63, 392.0], [349.23, 440.0, 523.25], [293.66, 349.23, 440.0], [392.0, 493.88, 587.33]];
          const chord = chords[Math.floor(s / 4) % chords.length];
          chord.forEach((f) => {
            const o = this.ctx!.createOscillator();
            const g = this.ctx!.createGain();
            o.type = "sine";
            o.frequency.setValueAtTime(f, now);
            g.gain.setValueAtTime(0.035, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
            o.connect(g).connect(out);
            o.start(now); o.stop(now + 0.17);
          });
        }
        // Soft hi-hat tick
        const hatLen = Math.floor(this.ctx.sampleRate * 0.035);
        const hBuf = this.ctx.createBuffer(1, hatLen, this.ctx.sampleRate);
        const hd = hBuf.getChannelData(0);
        for (let i = 0; i < hatLen; i++) hd[i] = (Math.random() * 2 - 1) * (1 - i / hatLen);
        const hs = this.ctx.createBufferSource();
        hs.buffer = hBuf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 6500;
        const hg = this.ctx.createGain();
        hg.gain.value = s % 2 === 1 ? 0.045 : 0.022;
        hs.connect(hp).connect(hg).connect(out);
        hs.start(now);
      } else if (theme === "rooftop") {
        // Warm sunset lo-fi chords (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
        if (s % 4 === 0) {
          const chords = [
            [174.61, 220.0, 261.63, 329.63],
            [164.81, 196.0, 246.94, 293.66],
            [146.83, 174.61, 220.0, 261.63],
            [130.81, 164.81, 196.0, 246.94],
          ];
          const chord = chords[Math.floor(s / 4) % chords.length];
          chord.forEach((f, idx) => {
            const o = this.ctx!.createOscillator();
            const flt = this.ctx!.createBiquadFilter();
            const g = this.ctx!.createGain();
            o.type = "triangle";
            o.frequency.setValueAtTime(f, now + idx * 0.03);
            flt.type = "lowpass";
            flt.frequency.value = 780;
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.042, now + 0.14);
            g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
            o.connect(flt).connect(g).connect(out);
            o.start(now + idx * 0.03); o.stop(now + 1.3);
          });
        }
        // Subtle warm sunset brush pulse
        if (s % 2 === 0 && this.ambientFilter) {
          this.ambientFilter.frequency.setTargetAtTime(240 + (s % 6) * 28, now, 0.4);
        }
      } else {
        // Ice Glacier: sweeping polar wind + sparkling crystalline pentatonic chimes
        if (this.ambientFilter) {
          const targetF = 340 + Math.sin(s * 0.35) * 190;
          this.ambientFilter.frequency.setTargetAtTime(targetF, now, 0.45);
        }
        if (s % 2 === 0 || Math.random() < 0.35) {
          const iceNotes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
          const f = iceNotes[Math.floor(Math.random() * iceNotes.length)];
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(f, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.055, now + 0.025);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
          o.connect(g).connect(out);
          o.start(now); o.stop(now + 1.45);
        }
      }
    };

    tick();
    this.musicTimer = setInterval(tick, stepMs);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.stopAmbientBed();
    if (this.musicGain && this.ctx) {
      try {
        const g = this.musicGain;
        g.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.08);
        setTimeout(() => { try { g.disconnect(); } catch { /* ignore */ } }, 260);
      } catch { /* ignore */ }
    }
    this.musicGain = null;
  }

  playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.06);
  }

  playReleaseFeedback(quality: 'pinpoint' | 'on-pin' | 'wide') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = quality === 'pinpoint'
      ? [880, 1174]
      : quality === 'on-pin'
        ? [587]
        : [220];

    notes.forEach((frequency, index) => {
      const startAt = now + index * 0.055;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = quality === 'wide' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, startAt);
      if (quality === 'wide') oscillator.frequency.exponentialRampToValueAtTime(165, startAt + 0.11);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.055, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.14);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + 0.15);
    });
  }

  playDrop() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.32, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  }

  startRoll(speedRatio = 0.7) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopRoll();

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 140 + speedRatio * 140;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.14 + speedRatio * 0.1, ctx.currentTime + 0.15);

    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();

    this.rollSource = source;
    this.rollGain = gain;
  }

  stopRoll() {
    if (this.rollGain && this.ctx) {
      try {
        this.rollGain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
      } catch {
        // ignore
      }
    }
    if (this.rollSource) {
      const src = this.rollSource;
      setTimeout(() => {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }, 90);
    }
    this.rollSource = null;
    this.rollGain = null;
  }

  playPinHit(intensity = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitch = 780 + Math.random() * 440;

    // Wood clack transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, now + 0.09);

    gain.gain.setValueAtTime(0.22 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Secondary hollow resonance
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(pitch * 1.45, now);
    osc2.frequency.exponentialRampToValueAtTime(pitch * 0.7, now + 0.07);
    gain2.gain.setValueAtTime(0.12 * intensity, now);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc2.connect(gain2).connect(ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.09);
  }

  playStrike() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Triumphant major fanfare chord
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 2400;

      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.75);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.8);
    });

    // Crowd roar noise swell
    const bufferSize = Math.floor(ctx.sampleRate * 1.1);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 950;
    bp.Q.value = 0.7;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.16, now + 0.18);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);

    noise.connect(bp).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 1.1);
  }

  playSpare() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 739.99, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playGutter() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [260, 210, 155].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 600;
      const t = now + idx * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.85, t + 0.12);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  playCrowdBoo() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Foul buzzer
    const buzz = ctx.createOscillator();
    const bGain = ctx.createGain();
    buzz.type = "sawtooth";
    buzz.frequency.setValueAtTime(145, now);
    buzz.frequency.linearRampToValueAtTime(118, now + 0.35);
    bGain.gain.setValueAtTime(0.14, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    buzz.connect(bGain).connect(ctx.destination);
    buzz.start(now);
    buzz.stop(now + 0.4);

    // Multi-voice low crowd "BOOOOO!" groan
    [98, 110, 123, 138].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      const t = now + 0.08 + idx * 0.04;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.86, t + 1.05);

      filter.type = "bandpass";
      filter.frequency.value = 340;
      filter.Q.value = 2.2;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    });
  }

  // NEW: Realistic crowd cheering with layered voices
  playCrowdCheer() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Layer 1: Crowd roar (filtered noise)
    const roarSize = Math.floor(ctx.sampleRate * 2.5);
    const roarBuffer = ctx.createBuffer(1, roarSize, ctx.sampleRate);
    const roarData = roarBuffer.getChannelData(0);
    for (let i = 0; i < roarSize; i++) {
      // Pink-ish noise for more natural crowd sound
      roarData[i] = (Math.random() * 2 - 1) * 0.6;
    }
    const roarSource = ctx.createBufferSource();
    roarSource.buffer = roarBuffer;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = "bandpass";
    roarFilter.frequency.value = 800;
    roarFilter.Q.value = 0.6;
    const roarGain = ctx.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(0.25, now + 0.3);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    roarSource.connect(roarFilter).connect(roarGain).connect(ctx.destination);
    roarSource.start(now);
    roarSource.stop(now + 2.5);

    // Layer 2: "YEAH!" / "WOO!" vocal formants - multiple voices
    const vowelFormants = [
      { f1: 700, f2: 1200, dur: 0.6 },  // "YEAH"
      { f1: 500, f2: 1000, dur: 0.5 },  // "WOO"
      { f1: 600, f2: 1400, dur: 0.4 },  // "GO"
    ];

    for (let voice = 0; voice < 8; voice++) {
      const delay = voice * 0.15 + Math.random() * 0.2;
      const pitchShift = 0.85 + Math.random() * 0.3; // Varied pitch per voice
      
      vowelFormants.forEach((formant, vIdx) => {
        const t = now + delay + vIdx * 0.15;
        
        // Fundamental
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(130 * pitchShift, t);
        osc.frequency.exponentialRampToValueAtTime(180 * pitchShift, t + formant.dur * 0.5);
        osc.frequency.exponentialRampToValueAtTime(130 * pitchShift, t + formant.dur);
        
        // Formant filters for vowel quality
        const f1 = ctx.createBiquadFilter();
        f1.type = "bandpass";
        f1.frequency.value = formant.f1 * pitchShift;
        f1.Q.value = 3;
        
        const f2 = ctx.createBiquadFilter();
        f2.type = "bandpass";
        f2.frequency.value = formant.f2 * pitchShift;
        f2.Q.value = 2.5;
        
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + formant.dur);
        
        osc.connect(f1).connect(f2).connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + formant.dur + 0.1);
      });
    }

    // Layer 3: Rhythmic clapping
    for (let clap = 0; clap < 12; clap++) {
      const t = now + 0.4 + clap * 0.18 + Math.random() * 0.05;
      const clapOsc = ctx.createOscillator();
      const clapGain = ctx.createGain();
      clapOsc.type = "square";
      clapOsc.frequency.setValueAtTime(2200, t);
      clapGain.gain.setValueAtTime(0.15, t);
      clapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      clapOsc.connect(clapGain).connect(ctx.destination);
      clapOsc.start(t);
      clapOsc.stop(t + 0.04);
    }

    // Layer 4: Whistles
    for (let w = 0; w < 3; w++) {
      const t = now + 0.2 + w * 0.6;
      const whistle = ctx.createOscillator();
      const wGain = ctx.createGain();
      whistle.type = "sine";
      whistle.frequency.setValueAtTime(1800, t);
      whistle.frequency.exponentialRampToValueAtTime(2800, t + 0.15);
      whistle.frequency.exponentialRampToValueAtTime(1800, t + 0.4);
      wGain.gain.setValueAtTime(0.001, t);
      wGain.gain.linearRampToValueAtTime(0.12, t + 0.05);
      wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      whistle.connect(wGain).connect(ctx.destination);
      whistle.start(t);
      whistle.stop(t + 0.5);
    }
  }

  // NEW: Realistic crowd booing with layered voices
  playCrowdBooDetailed() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Layer 1: Low rumble of disapproval
    const rumbleSize = Math.floor(ctx.sampleRate * 2);
    const rumbleBuffer = ctx.createBuffer(1, rumbleSize, ctx.sampleRate);
    const rumbleData = rumbleBuffer.getChannelData(0);
    for (let i = 0; i < rumbleSize; i++) {
      rumbleData[i] = (Math.random() * 2 - 1) * 0.4;
    }
    const rumbleSource = ctx.createBufferSource();
    rumbleSource.buffer = rumbleBuffer;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 200;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.15, now + 0.4);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    rumbleSource.connect(rumbleFilter).connect(rumbleGain).connect(ctx.destination);
    rumbleSource.start(now);
    rumbleSource.stop(now + 2.2);

    // Layer 2: "BOOOOO" vocal formants - multiple voices
    for (let voice = 0; voice < 6; voice++) {
      const delay = voice * 0.2 + Math.random() * 0.15;
      const pitchShift = 0.7 + Math.random() * 0.4;
      const t = now + delay;
      
      // "BOO" - starts with B (lip closure) then OO vowel
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(110 * pitchShift, t);
      osc.frequency.linearRampToValueAtTime(95 * pitchShift, t + 1.2);
      
      // Formant for "OO" vowel
      const f1 = ctx.createBiquadFilter();
      f1.type = "bandpass";
      f1.frequency.value = 350 * pitchShift;
      f1.Q.value = 4;
      
      const f2 = ctx.createBiquadFilter();
      f2.type = "bandpass";
      f2.frequency.value = 600 * pitchShift;
      f2.Q.value = 3;
      
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
      
      osc.connect(f1).connect(f2).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.6);
    }

    // Layer 3: Heckling shouts ("YOU SUCK", "BOO", etc.)
    const heckles = [
      { freq: 220, dur: 0.3 },  // "YOU"
      { freq: 180, dur: 0.4 },  // "SUCK"
      { freq: 150, dur: 0.5 },  // "BOO"
    ];
    
    for (let h = 0; h < 4; h++) {
      const delay = 0.3 + h * 0.5 + Math.random() * 0.2;
      heckles.forEach((heckle, idx) => {
        const t = now + delay + idx * 0.12;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(heckle.freq, t);
        const f1 = ctx.createBiquadFilter();
        f1.type = "bandpass";
        f1.frequency.value = 500;
        f1.Q.value = 3;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + heckle.dur);
        osc.connect(f1).connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + heckle.dur + 0.05);
      });
    }

    // Layer 4: Slow sarcastic clapping
    for (let clap = 0; clap < 5; clap++) {
      const t = now + 0.8 + clap * 0.6;
      const clapOsc = ctx.createOscillator();
      const clapGain = ctx.createGain();
      clapOsc.type = "square";
      clapOsc.frequency.setValueAtTime(1800, t);
      clapGain.gain.setValueAtTime(0.12, t);
      clapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      clapOsc.connect(clapGain).connect(ctx.destination);
      clapOsc.start(t);
      clapOsc.stop(t + 0.05);
    }
  }

  playPinsetterSweep() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft mechanical servo whir
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(78, now);
    osc.frequency.linearRampToValueAtTime(112, now + 0.35);
    osc.frequency.linearRampToValueAtTime(74, now + 0.95);
    filter.type = "lowpass";
    filter.frequency.value = 260;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.12);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.8);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.08);

    // Metallic clunk on bar drop
    const clunk = ctx.createOscillator();
    const cGain = ctx.createGain();
    clunk.type = "triangle";
    clunk.frequency.setValueAtTime(165, now + 0.22);
    clunk.frequency.exponentialRampToValueAtTime(52, now + 0.32);
    cGain.gain.setValueAtTime(0.11, now + 0.22);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    clunk.connect(cGain).connect(ctx.destination);
    clunk.start(now + 0.22);
    clunk.stop(now + 0.36);
  }

  /**
   * Rising arena crowd "Ooooooh..." anticipation swell as the ball enters the hook/pocket zone.
   */
  playCrowdAnticipation() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopCrowdAnticipation();

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.14, now + 0.42);
    masterGain.gain.linearRampToValueAtTime(0.11, now + 0.72);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    masterGain.connect(ctx.destination);

    const sources: AudioScheduledSourceNode[] = [];

    // Layer 1: Filtered airy breath swell
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let pink = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      pink = (pink + 0.06 * w) / 1.06;
      data[i] = pink * 2.4;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(380, now);
    bp.frequency.linearRampToValueAtTime(620, now + 0.65);
    bp.Q.value = 1.6;
    noise.connect(bp).connect(masterGain);
    noise.start(now);
    noise.stop(now + 1.18);
    sources.push(noise);

    // Layer 2: Multi-voice vocal "oooh" choir formant sweep (slightly detuned for crowd width)
    const freqs = [155, 192, 232, 278];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.linearRampToValueAtTime(f * 1.08, now + 0.58);
      osc.frequency.linearRampToValueAtTime(f * 1.02, now + 1.05);

      const f1 = ctx.createBiquadFilter();
      f1.type = "bandpass";
      f1.frequency.setValueAtTime(310 + idx * 24, now);
      f1.frequency.linearRampToValueAtTime(420 + idx * 26, now + 0.58);
      f1.Q.value = 4.2;

      const vGain = ctx.createGain();
      vGain.gain.value = 0.085;

      osc.connect(f1).connect(vGain).connect(masterGain);
      osc.start(now);
      osc.stop(now + 1.16);
      sources.push(osc);
    });

    this.anticipationGain = masterGain;
    this.anticipationNodes = sources;
  }

  stopCrowdAnticipation() {
    if (this.anticipationGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.anticipationGain.gain.cancelScheduledValues(now);
        this.anticipationGain.gain.setTargetAtTime(0.001, now, 0.04);
      } catch {
        // ignore
      }
    }
    const oldNodes = this.anticipationNodes;
    this.anticipationNodes = [];
    this.anticipationGain = null;
    if (oldNodes.length > 0) {
      setTimeout(() => {
        oldNodes.forEach((n) => {
          try {
            n.stop();
          } catch {
            // already stopped
          }
        });
      }, 150);
    }
  }

  /**
   * Short dramatic crowd gasp when a pin wobbles or a tough split is left standing.
   */
  playCrowdGasp() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.55;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    bp.Q.value = 1.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.44);
  }

  playAirHorn() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [415, 422, 524].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.96, now + 0.55);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.6);
    });
  }

  playDistantCrash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(700 + Math.random() * 450, t);
      osc.frequency.exponentialRampToValueAtTime(320, t + 0.08);
      g.gain.setValueAtTime(0.025, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  speakCallout(text: string) {
    if (this.muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      utt.rate = 1.15;
      utt.pitch = 1.05;
      utt.volume = 0.45;
      window.speechSynthesis.speak(utt);
    } catch {
      // ignore speech errors
    }
  }

  playImpactBoom() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playGoldenPinHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [783.99, 1046.5, 1318.51, 1567.98].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

  playEmote() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }
}

export const soundManager = new SoundManager();
