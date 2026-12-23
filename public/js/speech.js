/* Deepvoice — speech playback (browser voices) + offline sound-effect synthesis. */

import { pickSystemVoice } from './voices.js';

/* ------------------------------- Speech timeline ------------------------ */

export function estimateDuration(text, effectiveRate = 1) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  const rate = Math.max(0.4, effectiveRate || 1);
  return Math.min(420, Math.max(1.1, words / (2.6 * rate)));
}

let activeSpeech = null;

export function stopSpeech() {
  if (activeSpeech) {
    const handle = activeSpeech;
    activeSpeech = null;
    handle.stop();
  }
}

/**
 * Plays text through the browser's speech engine (if one exists) while running
 * a deterministic timeline so the studio UI always shows progress.
 */
export function playSpeech({ text, voice, rate = 1, onStart, onTick, onEnd }) {
  stopSpeech();
  const clean = String(text || '').trim();
  const effRate = Math.max(0.5, Math.min(2, (Number(rate) || 1) * (voice && voice.rate ? voice.rate : 1)));
  const pitch = Math.max(0.1, Math.min(2, (voice && voice.pitch) || 1));
  const duration = estimateDuration(clean, effRate);

  let finished = false;
  let raf = 0;
  let safety = 0;
  let speakTimer = 0;
  let utter = null;
  const startedAt = performance.now();

  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    clearTimeout(safety);
    clearTimeout(speakTimer);
    if (activeSpeech === handle) activeSpeech = null;
    try { if (onEnd) onEnd(); } catch (e) { console.error(e); }
  };

  const tick = () => {
    if (finished) return;
    const t = Math.min(duration, (performance.now() - startedAt) / 1000);
    try { if (onTick) onTick(t, duration); } catch {}
    if (t < duration) raf = requestAnimationFrame(tick);
    else finish();
  };

  try {
    const synth = window.speechSynthesis;
    if (synth && clean && typeof SpeechSynthesisUtterance !== 'undefined') {
      const sysVoice = pickSystemVoice(voice);
      if (sysVoice) {
        utter = new SpeechSynthesisUtterance(clean.slice(0, 4000));
        utter.voice = sysVoice;
        utter.rate = effRate;
        utter.pitch = pitch;
        utter.volume = 1;
        utter.onend = () => finish();
        utter.onerror = () => { /* timeline safety continues silently */ };
        const speakNow = () => {
          if (finished) return;
          try { synth.speak(utter); } catch {}
        };
        if (synth.speaking || synth.pending) {
          try { synth.cancel(); } catch {}
          speakTimer = setTimeout(speakNow, 70);
        } else {
          speakNow();
        }
      }
    }
  } catch (e) {
    console.warn('Deepvoice: speech synthesis unavailable in this browser.', e);
  }

  const handle = {
    duration,
    stop() {
      try { if (utter && window.speechSynthesis) window.speechSynthesis.cancel(); } catch {}
      finish();
    },
  };
  activeSpeech = handle;
  raf = requestAnimationFrame(tick);
  safety = setTimeout(finish, duration * 1000 + 4000);
  try { if (onStart) onStart(duration); } catch {}
  return handle;
}

/* -------------------------------- Sound FX ------------------------------ */

export const SFX_PRESETS = [
  { id: 'bloom', name: 'Tape bloom', desc: 'A slow harmonic swell that opens like a reel of tape.', icon: 'sparkles', duration: 3.2 },
  { id: 'impact', name: 'Deep impact', desc: 'A sub-heavy hit with a short, dusty tail.', icon: 'volume', duration: 2.2 },
  { id: 'pulse', name: 'Signal pulse', desc: 'Minimal sonar beeps for focus and alerts.', icon: 'waveSquare', duration: 2.8 },
  { id: 'air', name: 'Vinyl air', desc: 'Warm filtered noise with a soft crackle.', icon: 'disc', duration: 4.0 },
  { id: 'chime', name: 'Glass chime', desc: 'Three tuned partials with a long shimmer.', icon: 'music', duration: 3.6 },
  { id: 'room', name: 'Room tone', desc: 'A quiet, lived-in space to sit under dialogue.', icon: 'mic', duration: 5.0 },
];

export function getPreset(id) {
  return SFX_PRESETS.find((p) => p.id === id) || SFX_PRESETS[0];
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function makeNoise(ctx, dur, brown = false) {
  const len = Math.max(1, Math.ceil(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    } else {
      data[i] = white;
    }
  }
  return buf;
}

function env(param, points) {
  param.setValueAtTime(Math.max(0.0001, points[0][1]), points[0][0]);
  for (let i = 1; i < points.length; i++) {
    const [t, v] = points[i];
    const prev = points[i - 1];
    if (v <= 0.0002 || prev[1] <= 0.0002) param.exponentialRampToValueAtTime(Math.max(0.0001, v), t);
    else param.linearRampToValueAtTime(v, t);
  }
}

function buildSfx(ctx, presetId, dur, tone, motion, master) {
  const tm = 0.7 + tone * 0.6;
  const mo = 0.55 + motion * 0.9;

  const noise = (durSec, brown) => {
    const src = ctx.createBufferSource();
    src.buffer = makeNoise(ctx, Math.max(0.05, durSec), brown);
    return src;
  };

  if (presetId === 'bloom') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98 * tm, 0);
    osc.frequency.exponentialRampToValueAtTime(196 * tm, dur);
    const g = ctx.createGain();
    env(g.gain, [[0, 0.0001], [dur * 0.5, 0.44], [dur * 0.82, 0.26], [dur, 0.0001]]);
    osc.connect(g).connect(master);
    osc.start(0); osc.stop(dur);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(147 * tm, 0);
    osc2.frequency.exponentialRampToValueAtTime(294 * tm, dur);
    const g2 = ctx.createGain();
    env(g2.gain, [[0, 0.0001], [dur * 0.6, 0.14], [dur, 0.0001]]);
    osc2.connect(g2).connect(master);
    osc2.start(0); osc2.stop(dur);

    const n = noise(dur, false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(500 * tm, 0);
    bp.frequency.exponentialRampToValueAtTime(2600 * tm, dur);
    const gn = ctx.createGain();
    env(gn.gain, [[0, 0.0001], [dur * 0.62, 0.1], [dur, 0.0001]]);
    n.connect(bp).connect(gn).connect(master);
    n.start(0); n.stop(dur);
    return;
  }

  if (presetId === 'impact') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(88 * tm, 0);
    osc.frequency.exponentialRampToValueAtTime(34 * tm, Math.max(0.2, dur * 0.6));
    const g = ctx.createGain();
    env(g.gain, [[0, 0.0001], [0.012, 0.9], [Math.min(dur * 0.5, 0.6), 0.32], [dur, 0.0001]]);
    osc.connect(g).connect(master);
    osc.start(0); osc.stop(dur);

    const n = noise(Math.min(0.5, dur), false);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 850 / Math.max(0.7, tm);
    const gn = ctx.createGain();
    env(gn.gain, [[0, 0.0001], [0.006, 0.34], [Math.min(0.38, dur), 0.0001]]);
    n.connect(hp).connect(gn).connect(master);
    n.start(0);
    return;
  }

  if (presetId === 'pulse') {
    const bed = ctx.createOscillator();
    bed.type = 'sine'; bed.frequency.value = 130 * tm;
    const gb = ctx.createGain();
    env(gb.gain, [[0, 0.0001], [0.3, 0.06], [dur - 0.3, 0.05], [dur, 0.0001]]);
    bed.connect(gb).connect(master);
    bed.start(0); bed.stop(dur);

    const step = 0.74 / mo;
    const freqs = [640, 880, 760, 1120];
    let i = 0;
    for (let t = 0.06; t < dur - 0.22; t += step, i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freqs[i % freqs.length] * tm;
      const g = ctx.createGain();
      env(g.gain, [[t, 0.0001], [t + 0.012, 0.27], [t + 0.3, 0.0001]]);
      osc.connect(g).connect(master);
      osc.start(t); osc.stop(t + 0.34);
    }
    return;
  }

  if (presetId === 'air') {
    const n = noise(dur, false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900 * tm; bp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600 * tm;
    const g = ctx.createGain();
    env(g.gain, [[0, 0.0001], [0.45, 0.22], [dur - 0.5, 0.2], [dur, 0.0001]]);
    n.connect(bp).connect(lp).connect(g).connect(master);
    n.start(0); n.stop(dur);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine'; lfo.frequency.value = 0.22 * mo;
    const lg = ctx.createGain(); lg.gain.value = 240 * tm;
    lfo.connect(lg).connect(bp.frequency);
    lfo.start(0); lfo.stop(dur);

    const hiss = noise(dur, false);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 3200;
    const gh = ctx.createGain();
    env(gh.gain, [[0, 0.0001], [0.4, 0.018], [dur, 0.0001]]);
    hiss.connect(hp).connect(gh).connect(master);
    hiss.start(0); hiss.stop(dur);
    return;
  }

  if (presetId === 'chime') {
    const partials = [523.25, 784.0, 1046.5];
    partials.forEach((f, idx) => {
      const start = idx * 0.16 / mo;
      const body = Math.max(0.4, dur - start);
      [1, 2.01].forEach((mult, k) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f * tm * mult;
        const g = ctx.createGain();
        const peak = k === 0 ? 0.22 - idx * 0.03 : 0.055;
        env(g.gain, [[start, 0.0001], [start + 0.01, peak], [start + Math.min(body, 1.1), peak * 0.42], [dur, 0.0001]]);
        osc.connect(g).connect(master);
        osc.start(start); osc.stop(dur);
      });
    });
    return;
  }

  // room
  const n = noise(dur, true);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 520 * tm; lp.Q.value = 0.4;
  const g = ctx.createGain();
  env(g.gain, [[0, 0.0001], [Math.min(0.7, dur * 0.25), 0.5], [dur * 0.75, 0.46], [dur, 0.0001]]);
  n.connect(lp).connect(g).connect(master);
  n.start(0); n.stop(dur);

  const hum = ctx.createOscillator();
  hum.type = 'sine'; hum.frequency.value = 58 * tm;
  const gh = ctx.createGain();
  env(gh.gain, [[0, 0.0001], [0.4, 0.018], [dur - 0.4, 0.016], [dur, 0.0001]]);
  hum.connect(gh).connect(master);
  hum.start(0); hum.stop(dur);
}

function normalizeBuffer(buffer, target = 0.9) {
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) { const v = Math.abs(data[i]); if (v > peak) peak = v; }
  if (peak > target && peak > 0) {
    const k = target / peak;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
}

function computePeaks(buffer, count = 72) {
  const data = buffer.getChannelData(0);
  const bucket = Math.max(1, Math.floor(data.length / count));
  const peaks = [];
  let max = 0;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    const start = i * bucket;
    const end = Math.min(data.length, start + bucket);
    for (let j = start; j < end; j++) sum += data[j] * data[j];
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    peaks.push(rms);
    if (rms > max) max = rms;
  }
  return peaks.map((p) => {
    const n = max > 0 ? p / max : 0;
    return Math.round((0.12 + n * 0.88) * 100) / 100;
  });
}

function encodeWav(buffer) {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const len = data.length;
  const out = new ArrayBuffer(44 + len * 2);
  const view = new DataView(out);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + len * 2, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  writeStr(36, 'data'); view.setUint32(40, len * 2, true);
  let o = 44;
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    o += 2;
  }
  return new Blob([out], { type: 'audio/wav' });
}

/**
 * Renders a sound effect offline with Web Audio and returns a real .wav blob.
 */
export async function renderSfx(presetId, opts = {}) {
  const preset = getPreset(presetId);
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AC) throw new Error('This browser does not support offline audio rendering.');
  const dur = clamp(Number(opts.duration) || preset.duration, 0.8, 8);
  const tone = clamp(opts.tone == null ? 0.5 : Number(opts.tone), 0, 1);
  const motion = clamp(opts.motion == null ? 0.5 : Number(opts.motion), 0, 1);
  const sampleRate = 44100;
  const ctx = new AC(1, Math.ceil(dur * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  buildSfx(ctx, preset.id, dur, tone, motion, master);
  const buffer = await ctx.startRendering();
  normalizeBuffer(buffer, 0.9);
  const blob = encodeWav(buffer);
  const peaks = computePeaks(buffer, 72);
  return { preset, blob, url: URL.createObjectURL(blob), duration: dur, peaks, params: { duration: dur, tone, motion } };
}

const liveUrls = new Set();
export function trackUrl(url) { if (url) liveUrls.add(url); }
export function releaseUrl(url) { if (url && liveUrls.has(url)) { try { URL.revokeObjectURL(url); } catch {} liveUrls.delete(url); } }
export function releaseAllUrls() { liveUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} }); liveUrls.clear(); }

/* ------------------------------- Audio player --------------------------- */

let activeAudio = null;

export function stopAudio() {
  if (activeAudio) {
    const h = activeAudio;
    activeAudio = null;
    try { h.audio.pause(); h.audio.currentTime = 0; } catch {}
  }
}

export function playAudioUrl(url, { onEnd, onTime, onStart } = {}) {
  stopAudio();
  const audio = new Audio(url);
  audio.preload = 'auto';
  let finished = false;
  let raf = 0;
  const handle = {
    audio,
    stop() {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      if (activeAudio === handle) activeAudio = null;
      try { audio.pause(); audio.currentTime = 0; } catch {}
      try { if (onEnd) onEnd(); } catch {}
    },
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    if (activeAudio === handle) activeAudio = null;
    try { if (onEnd) onEnd(); } catch (e) { console.error(e); }
  };
  const tick = () => {
    if (finished) return;
    try { if (onTime) onTime(audio.currentTime || 0, audio.duration && Number.isFinite(audio.duration) ? audio.duration : 0); } catch {}
    if (!audio.paused && !audio.ended) raf = requestAnimationFrame(tick);
  };
  audio.addEventListener('ended', finish);
  audio.addEventListener('error', () => { finish(); });
  let p = null;
  try { p = audio.play(); } catch {}
  if (p && p.catch) p.catch((e) => { console.warn('Deepvoice: audio playback was blocked.', e); finish(); });
  raf = requestAnimationFrame(tick);
  activeAudio = handle;
  try { if (onStart) onStart(); } catch {}
  return handle;
}

export function stopAllAudio() {
  stopSpeech();
  stopAudio();
}
