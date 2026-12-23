/* Deepvoice — real MP3 takes.
   Local mode : server renders MP3 (online neural catalog voices, Windows voice fallback), download + save to folder.
   Cloud mode : Supabase Edge Function renders neural MP3 → blob URL, browser download + Save dialog.
   Every speech take can be rendered on demand; playback falls back to the browser voice if MP3 is unavailable. */

import { getState } from './store.js';
import { getVoice, cloudVoiceFor } from './voices.js';
import { playSpeech, playAudioUrl, estimateDuration } from './speech.js';
import { isCloud, cloudTts } from './cloud.js';
import { icon, esc, toast } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function safeName(name, fallback = 'deepvoice-take') {
  const s = String(name || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 70)
    .trim();
  return s || fallback;
}

/* ----------------------------- Speech planning --------------------------- */

export function pickEngineVoice(voice, pitch) {
  const hint = `${(voice && voice.engine) || ''} ${(voice && voice.systemName) || ''} ${(voice && voice.name) || ''}`.toLowerCase();
  if (/heera|zira|female|woman/.test(hint)) return 'Heera';
  if (/ravi|david|mark|male/.test(hint)) return 'Ravi';
  return (Number(pitch) || 1) < 1.02 ? 'Ravi' : 'Heera';
}

/** Resolves a take's stored sliders + voice preset into the exact engine pitch/rate. */
export function takeSpec(gen, voice) {
  const p = (gen && gen.params) || {};
  const basePitch = voice && Number.isFinite(Number(voice.pitch)) ? Number(voice.pitch) : 1;
  const baseRate = voice && Number.isFinite(Number(voice.rate)) ? Number(voice.rate) : 1;
  const pitch = clamp(p.pitch != null ? Number(p.pitch) : basePitch, 0.5, 1.8);
  const speed = p.speed != null ? clamp(Number(p.speed), 0.5, 2) : 1;
  const stability = p.stability != null ? clamp(Number(p.stability), 0, 100) : 60;
  const express = p.expressiveness != null ? clamp(Number(p.expressiveness), 0, 100) : (p.style != null ? clamp(Number(p.style), 0, 100) : 50);
  const rate = clamp(speed * (1 + ((50 - stability) / 100) * 0.04 + ((express - 50) / 100) * 0.05) * baseRate, 0.4, 2.0);
  return {
    pitch: Math.round(pitch * 1000) / 1000,
    rate: Math.round(rate * 1000) / 1000,
    engineVoice: pickEngineVoice(voice, pitch),
    speakerBoost: !!(p.speakerBoost),
  };
}

function payloadFor(gen, voice, extra = {}) {
  const v = voice || getVoice(gen.voiceId, getState().customVoices);
  const spec = takeSpec(gen, v);
  return {
    id: gen.id,
    title: gen.title || 'Deepvoice take',
    text: gen.text || '',
    voiceId: gen.voiceId || null,
    voiceName: gen.voiceName || (v && v.name) || 'Deepvoice',
    engineVoice: spec.engineVoice,
    edgeVoice: v && v.edge ? v.edge : null,
    pitch: spec.pitch,
    rate: spec.rate,
    speakerBoost: spec.speakerBoost,
    ...extra,
  };
}

/* --------------------------------- API ----------------------------------- */

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok || !data || data.ok === false) {
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data;
}

const pending = new Map();

/* ---------------------------- Cloud MP3 cache ---------------------------- */

const cloudCache = new Map();
const CLOUD_CACHE_MAX = 16;

function cacheCloudMeta(key, meta) {
  if (cloudCache.has(key)) cloudCache.delete(key);
  cloudCache.set(key, meta);
  while (cloudCache.size > CLOUD_CACHE_MAX) {
    const oldestKey = cloudCache.keys().next().value;
    const old = cloudCache.get(oldestKey);
    cloudCache.delete(oldestKey);
    try { if (old && old.url && old.url.startsWith('blob:')) URL.revokeObjectURL(old.url); } catch {}
  }
  return meta;
}

async function ensureCloudAudio(gen, voice, payload, force) {
  const edge = payload.edgeVoice || cloudVoiceFor(voice);
  const ratePct = clamp(Math.round((payload.rate - 1) * 100), -50, 100);
  const pitchHz = clamp(Math.round((payload.pitch - 1) * 100), -50, 50);
  const volumePct = payload.speakerBoost ? 6 : 0;
  const key = `${payload.id}:${edge}:${ratePct}:${pitchHz}:${volumePct}:${payload.text.length}`;
  if (!force && cloudCache.has(key)) {
    const hit = cloudCache.get(key);
    cacheCloudMeta(key, hit);
    return { ...hit, cached: true };
  }
  try {
    const blob = await cloudTts({ text: payload.text, voice: edge, ratePct, pitchHz, volumePct });
    const url = URL.createObjectURL(blob);
    const meta = {
      id: payload.id,
      url,
      duration: 0,
      size: blob.size,
      engineVoice: edge,
      engineName: 'Neural cloud voice',
      engineKind: 'edge-cloud',
      voiceName: payload.voiceName,
      cloud: true,
      cached: false,
    };
    return cacheCloudMeta(key, meta);
  } catch (err) {
    console.warn('Deepvoice: cloud MP3 render unavailable —', err && err.message ? err.message : err);
    return null;
  }
}

/** Ensures an MP3 exists for this take (local server or cloud function) and returns its audio metadata. */
export function ensureAudio(gen, { voice, force = false } = {}) {
  if (!gen || !gen.id || gen.kind === 'sfx') return Promise.resolve(null);
  if (!String(gen.text || '').trim()) return Promise.resolve(null);
  const v = voice || getVoice(gen.voiceId, getState().customVoices);
  const payload = payloadFor(gen, v, force ? { force: true } : {});
  if (isCloud()) return ensureCloudAudio(gen, v, payload, force);
  const key = `${payload.id}:${payload.edgeVoice || payload.engineVoice}:${payload.pitch}:${payload.rate}:${payload.text.length}:${force ? 'f' : ''}`;
  if (pending.has(key)) return pending.get(key);
  const job = postJson('/api/tts', payload)
    .then((data) => (data && data.audio ? data.audio : null))
    .catch((err) => {
      console.warn('Deepvoice: MP3 render unavailable —', err && err.message ? err.message : err);
      return null;
    })
    .finally(() => { pending.delete(key); });
  pending.set(key, job);
  return job;
}

function triggerAnchorDownload(href, filename) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Renders (if needed) and triggers a browser download of the MP3. */
export async function downloadMp3(gen, { voice } = {}) {
  const v = voice || getVoice(gen.voiceId, getState().customVoices);
  const filmName = `${safeName(gen.title)}.mp3`;
  const meta = await ensureAudio(gen, { voice: v });
  if (!meta || !meta.url) {
    if (isCloud()) {
      throw new Error('MP3 could not be rendered. Check your connection and that the cloud “tts” function is deployed.');
    }
    throw new Error('MP3 could not be prepared. Check that Deepvoice is running and ffmpeg is installed.');
  }
  if (isCloud() || String(meta.url).startsWith('blob:')) {
    triggerAnchorDownload(meta.url, filmName);
  } else {
    triggerAnchorDownload(`${meta.url}?download=1&name=${encodeURIComponent(filmName)}`, filmName);
  }
  return meta;
}

async function saveCloudMp3(gen, voice) {
  const meta = await ensureAudio(gen, { voice });
  if (!meta || !meta.url) {
    throw new Error('MP3 could not be rendered. Check your connection and that the cloud “tts” function is deployed.');
  }
  const filename = `${safeName(gen.title)}.mp3`;
  let blob;
  try { blob = await (await fetch(meta.url)).blob(); } catch { blob = null; }
  let pickerFailed = false;
  if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'MP3 audio', accept: { 'audio/mpeg': ['.mp3'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob || (await (await fetch(meta.url)).blob()));
      await writable.close();
      return {
        id: gen.id, filename: handle.name || filename, folderLabel: 'chosen folder', saved: true,
        revealed: false, cloud: true, downloaded: false, size: meta.size || (blob ? blob.size : 0),
        duration: meta.duration || gen.seconds || 0, audio: meta,
      };
    } catch (e) {
      if (e && e.name === 'AbortError') return { cancelled: true };
      pickerFailed = true;
    }
  }
  // Fallback (Safari / Firefox / picker blocked): regular browser download to the Downloads folder.
  try { triggerAnchorDownload(meta.url, filename); } catch { throw new Error('Your browser blocked the download.'); }
  return {
    id: gen.id, filename, folderLabel: 'Downloads', saved: true, revealed: false, cloud: true,
    downloaded: true, pickerFailed, size: meta.size || (blob ? blob.size : 0),
    duration: meta.duration || gen.seconds || 0, audio: meta,
  };
}

/** Copies the take's MP3 into the local Music\Deepvoice folder — or in cloud mode opens a Save dialog / Downloads. */
export async function saveMp3ToFolder(gen, { voice, reveal = true } = {}) {
  const v = voice || getVoice(gen.voiceId, getState().customVoices);
  if (isCloud()) return saveCloudMp3(gen, v);
  const payload = payloadFor(gen, v);
  const data = await postJson(reveal ? '/api/audio/reveal' : '/api/audio/save', payload);
  return data;
}

export async function openAudioFolder() {
  if (isCloud()) {
    throw new Error('File Explorer is only available in local desktop mode. In cloud mode, use “Save to folder” to choose where to save.');
  }
  const data = await postJson('/api/audio/open-folder', {});
  return data;
}

export async function getAudioInfo() {
  if (isCloud()) {
    return {
      ok: true,
      cloud: true,
      folder: null,
      folderLabel: 'Downloads / Save dialog',
      engine: { ffmpeg: false, ttsHelper: false, platform: 'web', edge: true },
    };
  }
  try {
    const res = await fetch('/api/audio/info', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch { return null; }
}

/* ---------------------------- UI action helpers -------------------------- */

export async function runAudioAction(btn, { busy = 'Preparing MP3…', iconSize = 13 } = {}, task) {
  if (!btn || btn.dataset.busy === '1') return null;
  const html = btn.innerHTML;
  btn.dataset.busy = '1';
  btn.classList.add('is-busy');
  if (btn.tagName === 'BUTTON') btn.disabled = true;
  btn.innerHTML = `${icon('rotate', iconSize, 'icon-spin')}${busy ? `<span>${esc(busy)}</span>` : ''}`;
  try {
    return await task();
  } catch (err) {
    console.warn('Deepvoice audio action failed:', err);
    toast(err && err.message ? err.message : 'Something went wrong.', { kind: 'warn', timeout: 4800 });
    return null;
  } finally {
    btn.dataset.busy = '';
    btn.classList.remove('is-busy');
    if (btn.tagName === 'BUTTON') btn.disabled = false;
    btn.innerHTML = html;
  }
}

/** Wraps downloadMp3 with the standard toast + friendly error message. */
export async function downloadTake(gen, { voice } = {}) {
  let meta;
  try {
    meta = await downloadMp3(gen, { voice });
  } catch (err) {
    throw new Error('Could not download MP3 — ' + (err && err.message ? err.message : 'unknown error'));
  }
  toast('MP3 download started — check your Downloads folder.', { kind: 'ok' });
  return meta;
}

/** Wraps saveMp3ToFolder with the standard toast + friendly error message. */
export async function saveTakeToFolder(gen, { voice, reveal = true } = {}) {
  let res;
  try {
    res = await saveMp3ToFolder(gen, { voice, reveal });
  } catch (err) {
    throw new Error('Could not save MP3 — ' + (err && err.message ? err.message : 'unknown error'));
  }
  if (res && res.cancelled) return res;
  if (res && res.cloud) {
    const msg = res.downloaded
      ? `Saved ${res.filename} to your Downloads folder.`
      : `Saved ${res.filename} to the folder you chose.`;
    toast(msg, { kind: 'ok', timeout: 5200 });
    return res;
  }
  const where = res.folderLabel || res.folder || 'Music\\Deepvoice';
  const msg = `Saved to ${where}\\${res.filename}${res.revealed ? ' — opened in File Explorer.' : '.'}`;
  toast(msg, {
    kind: 'ok',
    timeout: 5600,
    action: res.revealed ? null : { label: 'Open folder', onClick: () => { openAudioFolder().catch(() => {}); } },
  });
  return res;
}

/**
 * Shared click handler for list rows: `.js-dl` (download MP3) and `.js-save` (save to folder).
 * Returns true when the click belonged to one of those buttons.
 */
export function takeAudioAction(e, findGen) {
  const dl = e.target.closest('.js-dl');
  const sv = dl ? null : e.target.closest('.js-save');
  const btn = dl || sv;
  if (!btn) return false;
  const gen = findGen(btn.dataset.id);
  if (!gen) return true;
  const voice = getVoice(gen.voiceId, getState().customVoices);
  runAudioAction(btn, { busy: '', iconSize: 14 }, () => (
    dl ? downloadTake(gen, { voice }) : saveTakeToFolder(gen, { voice, reveal: true })
  ));
  return true;
}

/* ------------------------------- Playback -------------------------------- */

/**
 * Plays a speech take: real MP3 when available, browser voice as fallback.
 * Returns a handle synchronously ({ stop(), kind, duration }); callbacks fire as playback resolves.
 */
export function playTake(gen, { voice, onTime, onEnd, onReady, onFallback } = {}) {
  const st = { stopped: false, audio: null, speech: null, duration: 0, kind: null };
  const finish = () => {
    if (st.stopped) return;
    st.stopped = true;
    try { if (onEnd) onEnd(); } catch (e) { console.error(e); }
  };
  const handle = {
    get kind() { return st.kind; },
    get duration() { return st.duration; },
    stop() {
      if (st.stopped) return;
      st.stopped = true;
      try { if (st.audio) st.audio.stop(); } catch {}
      try { if (st.speech) st.speech.stop(); } catch {}
    },
  };
  const fallback = () => {
    if (st.stopped) return;
    st.kind = 'browser';
    const base = voice || getVoice(gen.voiceId, getState().customVoices);
    const spec = takeSpec(gen, base);
    const speakVoice = { ...base, pitch: spec.pitch, rate: 1 };
    st.speech = playSpeech({
      text: gen.text,
      voice: speakVoice,
      rate: spec.rate,
      onTick: (t, d) => {
        st.duration = d || st.duration;
        if (!st.stopped && onTime) onTime(t, d);
      },
      onEnd: finish,
    });
    st.duration = st.speech.duration || st.duration;
    try { if (onFallback) onFallback(st.duration); } catch (e) { console.error(e); }
  };
  (async () => {
    let meta = null;
    try { meta = await ensureAudio(gen, { voice }); } catch { meta = null; }
    if (st.stopped) return;
    if (meta && meta.url) {
      st.kind = 'mp3';
      st.duration = meta.duration || st.duration || estimateDuration(gen.text || '', 1);
      try { if (onReady) onReady(meta); } catch (e) { console.error(e); }
      if (st.stopped) return;
      st.audio = playAudioUrl(meta.url, {
        onTime: (t, d) => { if (!st.stopped && onTime) onTime(t, d || st.duration); },
        onEnd: finish,
      });
    } else {
      fallback();
    }
  })();
  return handle;
}
