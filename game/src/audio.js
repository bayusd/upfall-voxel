// UPFALL sounds: everything synthesized here with the WebAudio API, no audio files.
let ctx = null;
let master = null;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

function now() { return ctx.currentTime; }

function noiseBuffer(seconds) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function noise(seconds, { filter = 'lowpass', freq = 900, q = 1, gain = 0.4, decay = 0.2 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(seconds);
  const lp = ctx.createBiquadFilter();
  lp.type = filter;
  lp.frequency.value = freq;
  lp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, now());
  g.gain.exponentialRampToValueAtTime(0.0001, now() + decay);
  src.connect(lp).connect(g).connect(master);
  src.start();
  src.stop(now() + seconds);
}

function tone(freq, dur, { type = 'sine', gain = 0.3, at = 0, glide = 0, hold = 0 } = {}) {
  const t = now() + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
  return { o, g, t };
}

export function sfxBreak() {
  if (!ctx) return;
  noise(0.22, { filter: 'lowpass', freq: 520, gain: 0.5, decay: 0.17 });
  tone(120, 0.14, { type: 'triangle', gain: 0.16, glide: 54 });
}

export function sfxPlace() {
  if (!ctx) return;
  noise(0.07, { filter: 'bandpass', freq: 1500, q: 1.6, gain: 0.3, decay: 0.06 });
  tone(420, 0.07, { type: 'square', gain: 0.07, glide: 240 });
}

export function sfxPickup(n = 0) {
  if (!ctx) return;
  const base = 700 + n * 55;
  [0, 5, 10].forEach((semi, i) => {
    tone(base * Math.pow(2, semi / 12), 0.5, { type: 'sine', gain: 0.22, at: i * 0.075 });
    tone(base * 2 * Math.pow(2, semi / 12), 0.35, { type: 'triangle', gain: 0.06, at: i * 0.075 });
  });
}

export function sfxFlip(up) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.75);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 2.4;
  bp.frequency.setValueAtTime(up ? 260 : 900, now());
  bp.frequency.exponentialRampToValueAtTime(up ? 1400 : 200, now() + 0.7);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now());
  g.gain.exponentialRampToValueAtTime(0.32, now() + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, now() + 0.72);
  src.connect(bp).connect(g).connect(master);
  src.start();
  src.stop(now() + 0.78);
  tone(up ? 180 : 420, 0.42, { type: 'sine', gain: 0.12, glide: up ? 620 : 150 });
}

export function sfxHurt() {
  if (!ctx) return;
  tone(300, 0.24, { type: 'sawtooth', gain: 0.13, glide: 90 });
  noise(0.18, { filter: 'lowpass', freq: 400, gain: 0.22, decay: 0.14 });
}

export function sfxOver() {
  if (!ctx) return;
  const notes = [392, 330, 262, 196];
  notes.forEach((f, i) => tone(f, 0.85, { type: 'triangle', gain: 0.2, at: i * 0.2 }));
  noise(0.9, { filter: 'lowpass', freq: 300, gain: 0.16, decay: 0.85 });
}

export function sfxWin() {
  if (!ctx) return;
  [523, 659, 784, 1046, 1318].forEach((f, i) => {
    tone(f, 1.0, { type: 'triangle', gain: 0.18, at: i * 0.11 });
    tone(f * 2, 0.7, { type: 'sine', gain: 0.05, at: i * 0.11 });
  });
}

// ---------------------------------------------------------------- mobs / night
export function sfxMobHit() {
  if (!ctx) return;
  noise(0.12, { filter: 'bandpass', freq: 780, q: 2.2, gain: 0.28, decay: 0.1 });
  tone(260, 0.11, { type: 'square', gain: 0.08, glide: 150 });
}

export function sfxShard() {
  if (!ctx) return;
  tone(660, 0.22, { type: 'triangle', gain: 0.14, glide: 1320 });
  tone(990, 0.16, { type: 'sine', gain: 0.08, at: 0.06, glide: 1760 });
}

// Village chatter sits under the mining sounds on purpose, but it has to be audible
// over the ambience: these two soft sines were getting lost at 0.07/0.05.
export function sfxVillagerBlip() {
  if (!ctx) return;
  tone(520, 0.09, { type: 'sine', gain: 0.1 });
  tone(700, 0.1, { type: 'sine', gain: 0.07, at: 0.08 });
}

export function sfxNightSting() {
  if (!ctx) return;
  noise(1.4, { filter: 'lowpass', freq: 380, gain: 0.16, decay: 1.3 });
  [196, 185, 147].forEach((f, i) =>
    tone(f, 1.5, { type: 'triangle', gain: 0.1, at: i * 0.16, glide: f * 0.92 }),
  );
  tone(58, 1.1, { type: 'sine', gain: 0.14, glide: 40 });
}

export function sfxWispPop() {
  if (!ctx) return;
  noise(0.3, { filter: 'bandpass', freq: 1200, q: 1.4, gain: 0.24, decay: 0.26 });
  tone(420, 0.3, { type: 'triangle', gain: 0.14, glide: 96 });
  tone(880, 0.18, { type: 'sine', gain: 0.05, glide: 220 });
}
