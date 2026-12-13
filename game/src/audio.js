// Procedural WebAudio: sword clangs, bow twangs, ember whooshes, mend chimes
// and a low war-drum under enemy turns. No audio files, nothing fetched.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure(); if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.1, freq = 1200, delay = 0) {
  if (muted) return;
  const ac = ensure(); if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buffer;
  const filter = ac.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  step() { noise(0.05, 0.03, 500); },
  sword() { noise(0.14, 0.14, 2600); tone(190, 0.12, 'square', 0.05, 90); },
  bow() { tone(420, 0.16, 'triangle', 0.09, 140); noise(0.1, 0.05, 1800); },
  fire() { noise(0.35, 0.16, 700); tone(160, 0.3, 'sawtooth', 0.05, 60); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, 'sine', 0.08, null, i * 0.09)); },
  hurt() { tone(150, 0.16, 'square', 0.08, 80); },
  miss() { noise(0.12, 0.06, 3200); },
  death() { tone(220, 0.5, 'triangle', 0.12, 55); noise(0.3, 0.08, 400, 0.05); },
  drum() { tone(72, 0.28, 'sine', 0.22, 48); },
  horn() { tone(196, 0.4, 'sawtooth', 0.07); tone(294, 0.4, 'sawtooth', 0.05, null, 0.02); },
  victory() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.45, 'triangle', 0.11, null, i * 0.14)); },
  defeat() { [330, 262, 196, 131].forEach((f, i) => tone(f, 0.5, 'triangle', 0.1, null, i * 0.17)); },
};
