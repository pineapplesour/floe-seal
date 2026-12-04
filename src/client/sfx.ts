// Tiny synthesized sound effects. No audio files, nothing loads until the first tap.
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('floe-muted') === '1';
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;
export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem('floe-muted', m ? '1' : '0');
  } catch {
    // storage may be blocked in the webview; the toggle still works for this session
  }
};

function ac() {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, slideTo?: number) {
  const a = ac();
  if (!a || muted) return;
  const t = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain: number, freq: number) {
  const a = ac();
  if (!a || muted) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

export const sfx = {
  slide: (cells: number) => noise(Math.min(0.9, 0.12 + cells * 0.07), 0.25, 2400),
  thud: () => tone(140, 0.12, 'sine', 0.35, 0, 70),
  snow: () => noise(0.12, 0.35, 800),
  fish: (n: number) => tone(660 + n * 120, 0.14, 'triangle', 0.22, 0, 990 + n * 120),
  crack: () => {
    noise(0.18, 0.4, 1400);
    tone(300, 0.2, 'sawtooth', 0.05, 0.02, 90);
  },
  bump: () => tone(110, 0.08, 'square', 0.06),
  win: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.2, i * 0.09));
  },
};
