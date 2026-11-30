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

export function sfxDayPad() {
  if (!ctx) return;
  tone(392, 1.0, { type: 'sine', gain: 0.06 });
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

// ---------------------------------------------------------------- round three
export function sfxPickTier() {
  if (!ctx) return;
  [523, 784, 1046].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.14, at: i * 0.07 }));
}

export function sfxDeny() {
  if (!ctx) return;
  tone(220, 0.16, { type: 'square', gain: 0.09, glide: 140 });
}

export function sfxTrade() {
  if (!ctx) return;
  tone(660, 0.14, { type: 'triangle', gain: 0.12 });
  tone(990, 0.2, { type: 'sine', gain: 0.09, at: 0.08 });
}

export function sfxQuest() {
  if (!ctx) return;
  [523, 659, 784, 1046, 1318].forEach((f, i) =>
    tone(f, 0.5, { type: 'sine', gain: 0.12, at: i * 0.09 }),
  );
}

export function sfxPortal() {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(1.2);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 3;
  bp.frequency.setValueAtTime(300, now());
  bp.frequency.exponentialRampToValueAtTime(2400, now() + 1.1);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now());
  g.gain.exponentialRampToValueAtTime(0.3, now() + 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, now() + 1.15);
  src.connect(bp).connect(g).connect(master);
  src.start();
  src.stop(now() + 1.2);
  [392, 523, 659, 784].forEach((f, i) =>
    tone(f, 0.9, { type: 'sine', gain: 0.11, at: i * 0.1 }),
  );
}

export function sfxBossRoar() {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(1.0);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, now());
  lp.frequency.exponentialRampToValueAtTime(160, now() + 0.9);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now());
  g.gain.exponentialRampToValueAtTime(0.28, now() + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, now() + 0.95);
  src.connect(lp).connect(g).connect(master);
  src.start();
  src.stop(now() + 1.0);
  tone(78, 0.9, { type: 'sawtooth', gain: 0.12, glide: 42 });
}

export function sfxBossOrb() {
  if (!ctx) return;
  tone(300, 0.22, { type: 'triangle', gain: 0.1, glide: 620 });
}

// The warning that runs for ~0.8 s before a volley: a rising duo of beeps, so the player
// hears the telegraph as well as seeing the blinking rings on the aim point.
export function sfxBossCharge() {
  if (!ctx) return;
  [392, 523, 784].forEach((f, i) =>
    tone(f, 0.16, { type: 'square', gain: 0.055, at: i * 0.22, glide: f * 1.35 }),
  );
  noise(0.55, { filter: 'bandpass', freq: 1500, q: 3, gain: 0.07, decay: 0.5 });
}

// An orb actually landing on the player: heavier than sfxHurt, so a boss hit reads.
export function sfxOrbHit() {
  if (!ctx) return;
  noise(0.35, { filter: 'lowpass', freq: 700, gain: 0.34, decay: 0.3 });
  tone(520, 0.28, { type: 'sawtooth', gain: 0.14, glide: 70 });
  tone(160, 0.4, { type: 'sine', gain: 0.12, glide: 45, at: 0.03 });
}

export function sfxBossHit() {
  if (!ctx) return;
  noise(0.18, { filter: 'bandpass', freq: 520, q: 1.8, gain: 0.3, decay: 0.15 });
  tone(180, 0.18, { type: 'square', gain: 0.09, glide: 120 });
}

// The boss crossing into a new phase: a two-note drop under a low swell, distinct from the
// roar so the player hears "the fight just changed" even with the roar a moment behind it.
export function sfxBossPhase() {
  if (!ctx) return;
  [330, 262, 208].forEach((f, i) =>
    tone(f, 0.7, { type: 'triangle', gain: 0.15, at: i * 0.14, glide: f * 0.86 }),
  );
  tone(104, 0.9, { type: 'sine', gain: 0.13, glide: 62 });
  noise(0.7, { filter: 'lowpass', freq: 520, gain: 0.14, decay: 0.65 });
}

// The portal waking: a clean rising chime that reads as "a way out just opened".
export function sfxPortalOpen() {
  if (!ctx) return;
  [523, 784, 1046, 1568].forEach((f, i) =>
    tone(f, 0.85, { type: 'sine', gain: 0.14, at: i * 0.09 }),
  );
  tone(261.63, 1.1, { type: 'triangle', gain: 0.07 });
  noise(0.5, { filter: 'bandpass', freq: 2600, q: 2.4, gain: 0.09, decay: 0.45 });
}

// ---------------------------------------------------------------- round four
// A soft crystal shimmer for the mine cutaway: three high, glassy notes over a filtered
// breath of noise, deliberately quiet so it sits under the mining hits.
export function sfxCaveShimmer() {
  if (!ctx) return;
  [1318, 1568, 1976].forEach((f, i) =>
    tone(f, 1.1, { type: 'sine', gain: 0.05 - i * 0.008, at: i * 0.13, glide: f * 1.02 }),
  );
  tone(659, 1.4, { type: 'triangle', gain: 0.045, glide: 660 });
  noise(0.9, { filter: 'highpass', freq: 3800, q: 1.4, gain: 0.05, decay: 0.8 });
  noise(1.1, { filter: 'bandpass', freq: 960, q: 3, gain: 0.04, decay: 1 });
}

// The volcano turning over: a long low-pressure roll with a couple of grit ticks in it.
export function sfxVolcanicRumble() {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(1.8);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(240, now());
  lp.frequency.exponentialRampToValueAtTime(90, now() + 1.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now());
  g.gain.exponentialRampToValueAtTime(0.24, now() + 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, now() + 1.75);
  src.connect(lp).connect(g).connect(master);
  src.start();
  src.stop(now() + 1.8);
  tone(46, 1.5, { type: 'sine', gain: 0.13, glide: 34 });
  noise(0.14, { filter: 'bandpass', freq: 420, q: 2, gain: 0.12, decay: 0.12 });
  noise(0.1, { filter: 'bandpass', freq: 680, q: 2.4, gain: 0.08, decay: 0.09 });
}

// A second portal voice, played with the open chime: a slow fifth that keeps climbing, so
// the altar reads as a place rather than a single beep.
export function sfxPortalChime() {
  if (!ctx) return;
  [392, 587.33, 880, 1174.66].forEach((f, i) =>
    tone(f, 1.6, { type: 'triangle', gain: 0.07, at: 0.25 + i * 0.22, glide: f * 1.01 }),
  );
  noise(1.4, { filter: 'highpass', freq: 5200, q: 1.2, gain: 0.05, decay: 1.2 });
}

// ---------------------------------------------------------------- ambient music
// A slow four-note pad under everything, muted by M. It fades out on the ending screens.
let ambient = null;
let ambientOn = true;
let ambientStep = 0;
const SCALE = [196, 233.08, 261.63, 293.66, 349.23, 392];

function ambientVoice() {
  if (!ctx) return null;
  const o = ctx.createOscillator();
  o.type = 'sine';
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  o.connect(g);
  o2.connect(g);
  g.connect(lp).connect(master);
  return { o, o2, g };
}

function scheduleAmbient() {
  if (!ctx || !ambient || !ambientOn) return;
  const t = now() + 0.15;
  const { o, o2, g } = ambient;
  const note = SCALE[ambientStep % SCALE.length] / (ambientStep % 8 < 4 ? 1 : 2);
  o.frequency.setValueAtTime(note, t);
  o2.frequency.setValueAtTime(note * 1.5, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + 1.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
  ambientStep += 1;
}

export function startAmbient() {
  if (!ctx) return;
  if (!ambient) {
    ambient = ambientVoice();
    if (!ambient) return;
    ambient.o.start();
    ambient.o2.start();
    setInterval(scheduleAmbient, 4200);
  }
  scheduleAmbient();
}

export function toggleAmbient() {
  ambientOn = !ambientOn;
  if (!ctx || !ambient) return ambientOn;
  ambient.g.gain.cancelScheduledValues(now());
  ambient.g.gain.exponentialRampToValueAtTime(0.0001, now() + 0.4);
  if (ambientOn) scheduleAmbient();
  return ambientOn;
}

export function ambientEnabled() { return ambientOn; }

export function stopAmbient() {
  if (!ctx || !ambient) return;
  ambient.g.gain.cancelScheduledValues(now());
  ambient.g.gain.exponentialRampToValueAtTime(0.0001, now() + 0.6);
}
