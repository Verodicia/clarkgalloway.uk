// Web Audio API Sound Engine for The Chase + custom buzzer.mp3 playback
class ChaseAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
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

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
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

  _tone(freq, start, dur, type = 'triangle', peak = 0.14, freqEnd = null) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), start + dur);
    }
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.min(0.015, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  _playBuzzerBuffer(buf) {
    if (!this.ctx || !buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.9, this.ctx.currentTime);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
  }

  playBuzz() {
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
        if (buf) this._playBuzzerBuffer(buf);
        else this._tone(160, this.ctx.currentTime, 0.26, 'sawtooth', 0.18);
      });
      return;
    }
    this._tone(160, this.ctx.currentTime, 0.26, 'sawtooth', 0.18);
  }

  playIntro() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Dramatic low synth bass + rising stabs (The Chase vibe)
    this._tone(73.42, now, 0.9, 'sawtooth', 0.12);
    this._tone(146.83, now + 0.15, 0.22, 'square', 0.08);
    this._tone(174.61, now + 0.35, 0.22, 'square', 0.08);
    this._tone(220.0, now + 0.55, 0.55, 'sawtooth', 0.11);
    this._tone(293.66, now + 0.55, 0.55, 'triangle', 0.12);
  }

  playCorrect() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(523.25, now, 0.14, 'triangle', 0.16);
    this._tone(659.25, now + 0.09, 0.22, 'triangle', 0.16);
    this._tone(783.99, now + 0.17, 0.28, 'sine', 0.14);
  }

  playWrong() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(165, now, 0.28, 'sawtooth', 0.14, 110);
    this._tone(123.47, now + 0.05, 0.32, 'square', 0.1, 88);
  }

  playLockIn() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(440, now, 0.09, 'sine', 0.14, 620);
  }

  playStepDown() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(330, now, 0.18, 'triangle', 0.14, 520);
  }

  playChaserStep() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(130.81, now, 0.28, 'sawtooth', 0.16, 92);
    this._tone(65.41, now, 0.32, 'sine', 0.18);
  }

  playCaught() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(110, now, 0.5, 'sawtooth', 0.18, 55);
    this._tone(82.41, now + 0.18, 0.65, 'square', 0.14, 48);
  }

  playPushback() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      this._tone(f, now + i * 0.07, 0.25, 'triangle', 0.14);
    });
  }

  playVictory() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this._tone(f, now + i * 0.09, 0.45, 'triangle', 0.14);
      this._tone(f, now + i * 0.09, 0.45, 'sawtooth', 0.05);
    });
  }

  playTick(urgent = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    this._tone(urgent ? 980 : 660, now, 0.05, 'square', urgent ? 0.11 : 0.06);
  }
}

export const chaseAudio = new ChaseAudio();
