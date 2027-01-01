import type { AttackId } from '@campus/shared';

/** All sound is synthesised with Web Audio, so the game ships no audio files and needs no licences. */
let ctx: AudioContext | null = null, master: GainNode, sfx: GainNode, music: GainNode;
let timer: number | undefined, beat = 0;
const conf = { muted: false, sfxVolume: 0.7, musicOn: true, musicVolume: 0.35 };

function ensure() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain(); sfx = ctx.createGain(); music = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    sfx.connect(master); music.connect(master); master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
const ramp = (g: GainNode, v: number) => ctx && g.gain.setTargetAtTime(v, ctx.currentTime, 0.05);

export function configureAudio(c: Partial<typeof conf>) {
  Object.assign(conf, c);
  if (!ctx) return;
  ramp(master, conf.muted ? 0 : 1); ramp(sfx, conf.sfxVolume); ramp(music, conf.musicVolume * 0.5);
  if (conf.musicOn && !conf.muted) startMusic(); else stopMusic();
}
/** Browsers only allow sound after a gesture. */
export function unlockAudio() { ensure(); configureAudio({}); }

function tone(f: number, at: number, len: number, o: { type?: OscillatorType; to?: number; gain?: number; out?: GainNode; attack?: number } = {}) {
  const c = ctx!, t = c.currentTime + at, osc = c.createOscillator(), g = c.createGain();
  osc.type = o.type ?? 'sine'; osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain ?? 0.2, t + (o.attack ?? 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(o.out ?? sfx); osc.start(t); osc.stop(t + len + 0.05);
}
let noiseBuf: AudioBuffer | null = null;
function noise(at: number, len: number, freq: number, gain = 0.2, to?: number, type: BiquadFilterType = 'bandpass') {
  const c = ctx!, t = c.currentTime + at;
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(sfx); s.start(t); s.stop(t + len);
}

const ATTACK_SOUND: Record<AttackId, () => void> = {
  cyber: () => { for (let i = 0; i < 5; i++) tone(700 + Math.random() * 1400, i * 0.045, 0.05, { type: 'square', gain: 0.07 }); },
  knowledge: () => { tone(160, 0, 0.5, { to: 50, gain: 0.35 }); noise(0.3, 0.5, 900, 0.25, 120, 'lowpass'); },
  tech: () => { tone(220, 0, 0.35, { type: 'sawtooth', to: 660, gain: 0.1 }); tone(330, 0.08, 0.3, { type: 'sawtooth', to: 880, gain: 0.07 }); },
  research: () => { tone(520, 0, 0.55, { to: 1250, gain: 0.14 }); tone(780, 0.05, 0.5, { to: 1870, gain: 0.07 }); },
  student: () => { for (let i = 0; i < 4; i++) noise(i * 0.11, 0.09, 300 + i * 60, 0.3); },
  ai: () => { [440, 554, 659, 880].forEach((f, i) => tone(f, i * 0.06, 0.12, { type: 'triangle', gain: 0.14 })); },
  mission: () => { [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.2, { type: 'triangle', gain: 0.16 })); },
  mega: () => { tone(80, 0, 1.2, { type: 'sawtooth', to: 34, gain: 0.34 }); noise(0.1, 1.2, 2400, 0.35, 90, 'lowpass'); tone(1200, 0, 0.5, { to: 200, gain: 0.1 }); },
};
const SOUNDS = {
  click: () => tone(880, 0, 0.05, { type: 'triangle', gain: 0.08 }),
  select: () => { tone(520, 0, 0.06, { type: 'triangle', gain: 0.1 }); tone(780, 0.04, 0.08, { type: 'triangle', gain: 0.08 }); },
  error: () => { tone(220, 0, 0.12, { type: 'square', gain: 0.06 }); tone(170, 0.1, 0.16, { type: 'square', gain: 0.06 }); },
  upgrade: () => [392, 523, 659].forEach((f, i) => tone(f, i * 0.07, 0.16, { type: 'triangle', gain: 0.14 })),
  shield: () => { tone(260, 0, 0.45, { to: 520, gain: 0.16 }); tone(390, 0.05, 0.45, { to: 780, gain: 0.1 }); },
  hit: () => { tone(140, 0, 0.22, { to: 55, gain: 0.3 }); noise(0, 0.16, 700, 0.2); },
  alarm: () => { tone(640, 0, 0.14, { type: 'square', gain: 0.05 }); tone(480, 0.16, 0.14, { type: 'square', gain: 0.05 }); },
  capture: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3, { type: 'triangle', gain: 0.18 })),
  lost: () => [392, 330, 262].forEach((f, i) => tone(f, i * 0.13, 0.3, { type: 'triangle', gain: 0.14 })),
  victory: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.13, 0.6, { type: 'triangle', gain: 0.18 })); tone(131, 0, 1.3, { gain: 0.2 }); },
  defeat: () => { [392, 349, 311, 262].forEach((f, i) => tone(f, i * 0.2, 0.5, { type: 'triangle', gain: 0.15 })); },
  badge: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.35, { gain: 0.13 })),
};
export type Sound = keyof typeof SOUNDS;
export function play(s: Sound) { if (ctx && !conf.muted) SOUNDS[s](); }
export function playAttack(a: AttackId) { if (ctx && !conf.muted) ATTACK_SOUND[a](); }

// A slow generative loop: bass drone, pad chord and a sparse pentatonic line, never quite repeating.
const ROOTS = [110, 130.81, 98, 146.83], PENTA = [1, 1.2, 1.335, 1.5, 1.782, 2, 2.4];
function bar() {
  const root = ROOTS[Math.floor(beat / 2) % 4], sec = 60 / 84;
  tone(root / 2, 0, sec * 3.9, { type: 'triangle', gain: 0.3, out: music, attack: 0.3 });
  [1, 1.5, 2].forEach((m) => tone(root * m, 0, sec * 3.9, { gain: 0.07, out: music, attack: 0.9 }));
  for (let i = 0; i < 8; i++) if (Math.random() < 0.55) tone(root * 2 * PENTA[Math.floor(Math.random() * PENTA.length)], i * (sec / 2), 0.35, { type: 'triangle', gain: 0.07, out: music });
  for (let i = 0; i < 4; i++) tone(70, i * sec, 0.16, { to: 42, gain: 0.22, out: music });
  beat++;
}
function startMusic() { if (timer !== undefined || !ctx) return; bar(); timer = window.setInterval(() => { if (!document.hidden) bar(); }, (60 / 84) * 4000); }
function stopMusic() { clearInterval(timer); timer = undefined; }
