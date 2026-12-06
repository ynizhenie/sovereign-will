// Sound output: the audio context (started on the first gesture), sound and music switches, and the two
// building blocks every sound and note is made of, a tone and a burst of noise

import { loadSetting, saveSetting } from './storage.js';
import { MUSIC_STYLES, SOUND } from '../../app/index.js';

/** @type {{ ctx: AudioContext | null, master: GainNode | null, sfx: GainNode | null, music: GainNode | null,
 *   noise: AudioBuffer | null, layers: Object<string, any>, last: Object<string, number>, soundOn: boolean, musicOn: boolean,
 *   soundVolume: number, musicVolume: number }} */
export const audio = {
  ctx: null, master: null, sfx: null, music: null, noise: null,
  layers: {},            // music styles: { gain, next, step, bar } each
  last: {},              // when each sound last played (audio time)
  soundOn: loadSetting('sound', 'on') === 'on',
  musicOn: loadSetting('music', 'on') === 'on',
  // how loud, 0..1 (Settings' sliders); 0 is off. Before the sliders there was only on or off: on is all the way
  soundVolume: Number(loadSetting('soundVolume', loadSetting('sound', 'on') === 'on' ? '1' : '0')),
  musicVolume: Number(loadSetting('musicVolume', loadSetting('music', 'on') === 'on' ? '1' : '0'))
};

// ---- Setting up (on the first gesture)

export function startAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended' && !document.hidden) audio.ctx.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  const ctx = audio.ctx = new Ctx();
  audio.master = ctx.createGain(); audio.master.connect(ctx.destination);
  // a gentle limiter on everything
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12; limiter.ratio.value = 6;
  limiter.connect(audio.master);
  audio.sfx = ctx.createGain(); audio.sfx.gain.value = SOUND.sfxVolume * audio.soundVolume; audio.sfx.connect(limiter);
  audio.music = ctx.createGain(); audio.music.gain.value = SOUND.musicVolume * audio.musicVolume; audio.music.connect(limiter);
  // a second of white noise, for whooshes, rustles and drums
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  audio.noise = buffer;
  for (const style of Object.keys(MUSIC_STYLES)) {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(audio.music);
    audio.layers[style] = { gain, next: 0, step: 0, level: 0 };
  }
}

export function setSoundOn(on) { audio.soundOn = on; saveSetting('sound', on ? 'on' : 'off'); }

export function setMusicOn(on) { audio.musicOn = on; saveSetting('music', on ? 'on' : 'off'); }

// How loud the sounds and the music are, 0..1 (0: off, as the switch was)
/** @param {number} volume */
export function setSoundVolume(volume) {
  audio.soundVolume = Math.min(1, Math.max(0, volume));
  saveSetting('soundVolume', String(audio.soundVolume));
  setSoundOn(audio.soundVolume > 0);
  if (audio.sfx) audio.sfx.gain.value = SOUND.sfxVolume * audio.soundVolume;
}
/** @param {number} volume */
export function setMusicVolume(volume) {
  audio.musicVolume = Math.min(1, Math.max(0, volume));
  saveSetting('musicVolume', String(audio.musicVolume));
  setMusicOn(audio.musicVolume > 0);
  if (audio.music) audio.music.gain.value = SOUND.musicVolume * audio.musicVolume;
}

// ---- Building blocks: a tone and a burst of noise, each with a quick attack and a fading tail

/** @param {AudioNode} out @param {number} t @param {import('../world/types.js').Sound} sound */
export function tone(out, t, { type = 'sine', freq, to, dur, gain, attack = 0.005, filter, q = 1 }) {
  const ctx = /** @type {AudioContext} */ (audio.ctx);
  const osc = ctx.createOscillator();
  osc.type = /** @type {OscillatorType} */ (type);
  osc.frequency.setValueAtTime(/** @type {number} */ (freq), t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  /** @type {AudioNode} */
  let node = osc;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = filter; f.Q.value = q;
    osc.connect(f); node = f;
  }
  node.connect(env); env.connect(out);
  osc.start(t); osc.stop(t + dur + 0.05);
}

/** @param {AudioNode} out @param {number} t @param {import('../world/types.js').Sound} sound */
export function noise(out, t, { dur, gain, type = 'bandpass', freq = 1000, to, q = 1, attack = 0.003 }) {
  const ctx = /** @type {AudioContext} */ (audio.ctx);
  const src = ctx.createBufferSource();
  src.buffer = audio.noise;
  const f = ctx.createBiquadFilter();
  f.type = /** @type {BiquadFilterType} */ (type); f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(env); env.connect(out);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}

// ---- Music: generated as it plays, a few bars ahead. Each style a layer of its own, faded in and out.

export const midi = n => 440 * Math.pow(2, (n - 69) / 12);

// What this file sets up as the game starts (called by app/boot.js)
export function initAudio() {
  for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, startAudio, true);
  document.addEventListener('visibilitychange', () => {
    if (!audio.ctx) return;
    if (document.hidden) audio.ctx.suspend(); else audio.ctx.resume();
  });
  startAudio(); // play at once where autoplay is allowed; otherwise the first gesture resumes the suspended context
}
