// Pure Web Audio API TV Gameshow Sound Synthesizer
// Zero external audio files required; unlocks cleanly on first user gesture.

class GameshowAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.saturationCurve = null;
    this.buzzerBuffer = null;
    this.buzzerRawPromise = null;
    this.buzzerDecodePromise = null;
    this.buzzerFailed = false;
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      this._prefetchBuzzer();
    }
  }

  _prefetchBuzzer() {
    if (this.buzzerRawPromise) return this.buzzerRawPromise;
    this.buzzerRawPromise = fetch('./audio/buzzer.mp3')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .catch(() => {
        this.buzzerFailed = true;
        return null;
      });
    return this.buzzerRawPromise;
  }

  _ensureBuzzerDecoded() {
    if (this.buzzerBuffer) return Promise.resolve(this.buzzerBuffer);
    if (this.buzzerFailed || !this.ctx) return Promise.resolve(null);
    if (this.buzzerDecodePromise) return this.buzzerDecodePromise;
    this.buzzerDecodePromise = this._prefetchBuzzer()
      .then((raw) => {
        if (!raw || !this.ctx) return null;
        return new Promise((resolve, reject) => {
          this.ctx.decodeAudioData(raw.slice(0), resolve, reject);
        });
      })
      .then((buf) => {
        if (buf) {
          this.buzzerBuffer = buf;
          return buf;
        }
        this.buzzerFailed = true;
        return null;
      })
      .catch(() => {
        this.buzzerFailed = true;
        return null;
      });
    return this.buzzerDecodePromise;
  }

  _playBuzzerBuffer(buf) {
    if (!this.ctx || !buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.95, this.ctx.currentTime);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
  }

  _getSaturationCurve() {
    if (this.saturationCurve) return this.saturationCurve;
    const samples = 512;
    const curve = new Float32Array(samples);
    const drive = 3.2;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(drive * x) / Math.tanh(drive);
    }
    this.saturationCurve = curve;
    return curve;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this._ensureBuzzerDecoded();
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
  }

  isMuted() {
    return this.muted;
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  _tone(freq, start, dur, type = 'triangle', gainPeak = 0.16, freqEnd = null) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + dur);
    }
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + Math.min(0.015, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  _applause(start, dur = 1.1, gainPeak = 0.09) {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, start);
    filter.Q.setValueAtTime(0.7, start);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gainPeak, start + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(start);
    src.stop(start + dur + 0.05);
  }

  playIntroFanfare() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Brassy upbeat gameshow fanfare
    const notes = [
      { f: 261.63, t: 0.0, d: 0.16 },
      { f: 329.63, t: 0.13, d: 0.16 },
      { f: 392.0, t: 0.26, d: 0.16 },
      { f: 523.25, t: 0.39, d: 0.55 },
      { f: 392.0, t: 0.39, d: 0.55 },
      { f: 659.25, t: 0.62, d: 0.65 },
    ];
    notes.forEach((n) => this._tone(n.f, now + n.t, n.d, 'sawtooth', 0.065));
    notes.forEach((n) => this._tone(n.f, now + n.t, n.d, 'triangle', 0.09));
    this._applause(now + 0.45, 1.0, 0.07);
  }

  playBuzzIn(podiumIndex = 0) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    if (this.buzzerBuffer) {
      this._playBuzzerBuffer(this.buzzerBuffer);
      return;
    }
    if (!this.buzzerFailed) {
      this._ensureBuzzerDecoded().then((buf) => {
        if (this.muted) return;
        if (buf) {
          this._playBuzzerBuffer(buf);
        } else {
          this._playSynthBuzzFallback(podiumIndex);
        }
      });
      return;
    }
    this._playSynthBuzzFallback(podiumIndex);
  }

  _playSynthBuzzFallback(podiumIndex = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const dur = 0.36;
    const f0 = 138 + (Math.abs(podiumIndex) % 6) * 5;

    // Speaker resonance bandpass/lowpass -> soft saturation -> LFO rattle -> envelope
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1550, now);
    filter.Q.setValueAtTime(1.6, now);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._getSaturationCurve();
    shaper.oversample = '2x';

    const rattleGain = this.ctx.createGain();
    rattleGain.gain.setValueAtTime(0.72, now);

    const lfo = this.ctx.createOscillator();
    const lfoDepth = this.ctx.createGain();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(65, now);
    lfoDepth.gain.setValueAtTime(0.28, now);
    lfo.connect(lfoDepth);
    lfoDepth.connect(rattleGain.gain);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.006);
    env.gain.setValueAtTime(0.24, now + dur - 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    filter.connect(shaper);
    shaper.connect(rattleGain);
    rattleGain.connect(env);
    env.connect(this.ctx.destination);

    // Layered detuned sawtooth + upper square bite (flat pitch — distinct from wrong claxon)
    const layers = [
      { type: 'sawtooth', freq: f0, gain: 0.5 },
      { type: 'sawtooth', freq: f0 * 1.018, gain: 0.45 },
      { type: 'square', freq: f0 * 2.01, gain: 0.25 },
    ];
    const oscs = layers.map((layer) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = layer.type;
      osc.frequency.setValueAtTime(layer.freq, now);
      g.gain.setValueAtTime(layer.gain, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.03);
      return osc;
    });
    lfo.start(now);
    lfo.stop(now + dur + 0.03);

    // Short tactile button-slam click transient (18ms)
    if (this.noiseBuffer) {
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(1450, now);
      cf.Q.setValueAtTime(1.2, now);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.18, now);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      click.connect(cf);
      cf.connect(cg);
      cg.connect(this.ctx.destination);
      click.start(now);
      click.stop(now + 0.025);
    }
    void oscs;
  }

  playRandomizerBlip(pitchStep = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 987.77, 1046.5];
    const f = scale[Math.abs(pitchStep) % scale.length];
    this._tone(f, now, 0.065, 'square', 0.07);
  }

  playTileReveal() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(340, now, 0.14, 'sine', 0.12, 860);
    this._tone(523.25, now + 0.07, 0.28, 'triangle', 0.12);
    this._tone(659.25, now + 0.13, 0.3, 'triangle', 0.11);
    this._tone(783.99, now + 0.19, 0.35, 'triangle', 0.1);
  }

  playCorrect() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this._tone(f, now + i * 0.07, 0.42, 'triangle', 0.14);
      this._tone(f * 2, now + i * 0.07, 0.28, 'sine', 0.04);
    });
    this._applause(now + 0.1, 1.0, 0.08);
  }

  playBonusJackpot() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const seq = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    seq.forEach((f, i) => {
      const t = now + i * 0.085;
      this._tone(f, t, i === seq.length - 1 ? 0.7 : 0.22, 'sawtooth', 0.055);
      this._tone(f, t, i === seq.length - 1 ? 0.75 : 0.25, 'triangle', 0.11);
    });
    this._applause(now + 0.25, 1.4, 0.1);
  }

  playCloseMiss() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Playful quirky "oooh, it's good, but it's not right!"
    this._tone(587.33, now, 0.16, 'triangle', 0.14, 520);
    this._tone(440, now + 0.16, 0.26, 'triangle', 0.14, 370);
  }

  playWrong() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Classic descending gameshow claxon
    this._tone(210, now, 0.22, 'sawtooth', 0.12, 195);
    this._tone(160, now + 0.2, 0.38, 'sawtooth', 0.13, 130);
  }

  playTick(urgent = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(urgent ? 980 : 720, now, 0.045, 'sine', urgent ? 0.09 : 0.05);
  }

  playSuperWin() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const fanfare = [523.25, 523.25, 659.25, 783.99, 659.25, 1046.5, 1318.5, 1567.98];
    const times = [0, 0.12, 0.24, 0.38, 0.52, 0.66, 0.84, 1.02];
    fanfare.forEach((f, i) => {
      const dur = i >= 6 ? 0.65 : 0.22;
      this._tone(f, now + times[i], dur, 'sawtooth', 0.06);
      this._tone(f, now + times[i], dur + 0.1, 'triangle', 0.12);
    });
    this._applause(now + 0.5, 1.5, 0.11);
  }
}

export const gameshowAudio = new GameshowAudio();
