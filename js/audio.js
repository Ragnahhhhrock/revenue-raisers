// Every sound is made here with Web Audio, so there are no files to load.
let ac, out, music, sfx, noise, timer, warmth;
let nextStep = 0, stepIndex = 0, lastRegister = 0;
const on = { music: true, sfx: true };

const TEMPO = 74, SIXTEENTH = 60 / TEMPO / 4;
// Fm9, Bb13, Ebmaj9, Cm9: a slow two-five-one that turns back on itself.
const CHORDS = [
  { bass: 41, notes: [56, 60, 63, 67] },
  { bass: 46, notes: [56, 60, 62, 67] },
  { bass: 39, notes: [55, 58, 62, 65] },
  { bass: 48, notes: [55, 58, 62, 63] },
];
const TUNE = [70, 72, 74, 75, 77, 79, 82];
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

export function startAudio() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  build(new AC());
  nextStep = ac.currentTime + 0.1;
  timer = setInterval(() => {
    while (ac.state === 'running' && nextStep < ac.currentTime + 0.4) advance();
  }, 100);
  document.addEventListener('visibilitychange', () => document.hidden ? ac.suspend() : ac.resume());
}

function build(context) {
  ac = context;
  out = ac.createDynamicsCompressor();
  out.threshold.value = -14;
  out.connect(ac.destination);
  music = ac.createGain(); music.gain.value = on.music ? 0.9 : 0;
  sfx = ac.createGain(); sfx.gain.value = on.sfx ? 0.55 : 0; sfx.connect(out);
  warmth = ac.createBiquadFilter(); warmth.type = 'lowpass'; warmth.frequency.value = 2600;
  music.connect(warmth).connect(out);

  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

  // Record crackle: a quiet hiss with the odd pop.
  const crackle = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), c = crackle.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0002 ? Math.random() - 0.5 : 0);
  const loop = ac.createBufferSource(); loop.buffer = crackle; loop.loop = true;
  const quiet = ac.createGain(); quiet.gain.value = 0.35;
  loop.connect(quiet).connect(music); loop.start();
}

function tone(to, type, freq, at, length, level, { attack = 0.005, glide } = {}) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, at);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + length);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(level, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(to); o.start(at); o.stop(at + length + 0.02);
  return o;
}

function hiss(to, filter, freq, at, length, level, q = 0.8) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; f.type = filter; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  s.connect(f).connect(g).connect(to); s.start(at, Math.random()); s.stop(at + length + 0.02);
}

function advance() {
  const step = stepIndex % 16, bar = Math.floor(stepIndex / 16), chord = CHORDS[bar % 4];
  // Late off-beats give it the lazy swing.
  const t = nextStep + (step % 4 === 2 ? SIXTEENTH * 0.35 : 0) + Math.random() * 0.012;
  const drums = bar >= 2 && bar % 16 !== 15;
  if (step === 0 || step === 7) chord.notes.forEach((n, i) => {
    const o = tone(music, 'triangle', hz(n), t + i * 0.014, step ? 1.1 : 2.3, step ? 0.05 : 0.085, { attack: 0.015 });
    o.detune.setValueAtTime(-7, t); o.detune.linearRampToValueAtTime(7, t + 1.6); // tape wobble
    tone(music, 'sine', hz(n + 12), t + i * 0.014, 0.6, 0.016);
  });
  if (step === 0 || step === 10) tone(music, 'sine', hz(chord.bass), t, step ? 0.5 : 1, 0.26, { attack: 0.02 });
  if (drums) {
    if (step === 0 || step === 8 || (step === 11 && bar % 2)) tone(music, 'sine', 115, t, 0.2, 0.42, { glide: 42 });
    if (step === 4 || step === 12) { hiss(music, 'bandpass', 1700, t, 0.15, 0.24); tone(music, 'triangle', 190, t, 0.08, 0.1); }
    if (step % 2 === 0) hiss(music, 'highpass', 6500, t, 0.045, step % 4 ? 0.09 : 0.05);
  }
  if (bar >= 4 && bar % 8 < 6 && step % 2 === 0 && Math.random() < 0.2) {
    const n = hz(TUNE[Math.floor(Math.random() * TUNE.length)]);
    for (const [late, level] of [[0, 0.06], [SIXTEENTH * 3, 0.024], [SIXTEENTH * 6, 0.01]])
      tone(music, 'sine', n, t + late, 0.8, level, { attack: 0.01 });
  }
  nextStep += SIXTEENTH;
  stepIndex++;
}

const ready = () => ac && ac.state === 'running' && on.sfx;

export const play = {
  // Drawer thunk, then the bell. One for every driver caught, never on top of each other.
  register() {
    if (!ready()) return;
    const t = Math.max(ac.currentTime, lastRegister + 0.13);
    lastRegister = t;
    hiss(sfx, 'bandpass', 3200, t, 0.035, 0.5);
    hiss(sfx, 'bandpass', 1100, t + 0.045, 0.06, 0.55);
    tone(sfx, 'square', 170, t + 0.045, 0.05, 0.08);
    const bell = t + 0.1;
    [[2093, 0.22, 0.65], [2637, 0.17, 0.55], [4186, 0.07, 0.35], [5588, 0.04, 0.22]].forEach(([f, level, length]) =>
      tone(sfx, 'sine', f, bell, length, level, { attack: 0.002 }));
    hiss(sfx, 'highpass', 7000, bell, 0.12, 0.12);
  },
  shutter() {
    if (!ready()) return;
    const t = ac.currentTime;
    hiss(sfx, 'highpass', 4000, t, 0.02, 0.2); hiss(sfx, 'highpass', 2500, t + 0.04, 0.03, 0.15);
  },
  crash() {
    if (!ready()) return;
    const t = ac.currentTime;
    hiss(sfx, 'bandpass', 2300, t, 0.3, 0.16, 5); // tyres
    hiss(sfx, 'lowpass', 750, t + 0.24, 0.45, 0.8);
    tone(sfx, 'sine', 95, t + 0.24, 0.35, 0.5, { glide: 35 });
  },
  drop() {
    if (!ready()) return;
    const t = ac.currentTime;
    tone(sfx, 'sine', 210, t, 0.13, 0.4, { glide: 85 }); hiss(sfx, 'lowpass', 900, t, 0.06, 0.25);
  },
  refuse() { if (ready()) tone(sfx, 'triangle', 150, ac.currentTime, 0.2, 0.3, { glide: 95 }); },
  finish() { if (ready()) [67, 70, 74, 79].forEach((n, i) => tone(sfx, 'triangle', hz(n), ac.currentTime + i * 0.13, 0.8, 0.16)); },
};

export const isOn = kind => on[kind];
export function setOn(kind, value) {
  on[kind] = value;
  if (ac) (kind === 'music' ? music : sfx).gain.setTargetAtTime(value ? { music: 0.9, sfx: 0.55 }[kind] : 0, ac.currentTime, 0.05);
}
// The music gets darker and softer after sunset.
export function setNight(dark) { if (warmth) warmth.frequency.setTargetAtTime(2600 - dark * 1300, ac.currentTime, 0.5); }

// Renders the score to a buffer so that levels can be checked without speakers.
export async function preview(seconds = 24) {
  const live = [ac, out, music, sfx, noise, warmth, nextStep, stepIndex];
  const offline = new OfflineAudioContext(1, 44100 * seconds, 44100);
  build(offline);
  nextStep = 0.05; stepIndex = 48;
  while (nextStep < seconds) advance();
  const result = await offline.startRendering();
  [ac, out, music, sfx, noise, warmth, nextStep, stepIndex] = live;
  return result;
}
