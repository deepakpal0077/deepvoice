/* Deepvoice — Studio: text to speech + offline sound design */

import {
  getState, addGeneration, updateGeneration, canAfford, remaining, getProject,
} from '../store.js';
import {
  resolveVoices, getVoice, voiceLanguages, voiceAccentLabels, STYLE_OPTIONS,
} from '../voices.js';
import { isCloud } from '../cloud.js';
import {
  estimateDuration, SFX_PRESETS, getPreset, renderSfx,
  stopSpeech, stopAudio, playAudioUrl, trackUrl, releaseUrl,
} from '../speech.js';
import {
  ensureAudio, playTake, downloadTake, saveTakeToFolder, runAudioAction,
} from '../audio.js';
import {
  icon, esc, fmtInt, fmtDuration, clock, waveArt, seedBars, barsHtml, toast, openModal,
  readDraft, downloadFile, safeFilename, $,
} from '../ui.js';

const STUDIO_KEY = 'deepvoice.studio.v1';
const PRESETS_KEY = 'deepvoice.voicePresets.v1';

/* ElevenLabs-style voice presets (Stability · Similarity · Style · Speaker boost · Speed). */
const BUILTIN_PRESETS = [
  { id: 'natural', name: 'Natural', stability: 60, similarity: 75, express: 50, speakerBoost: false, speed: 1.0 },
  { id: 'narration', name: 'Narration · steady', stability: 78, similarity: 85, express: 32, speakerBoost: true, speed: 0.96 },
  { id: 'podcast', name: 'Podcast host', stability: 55, similarity: 75, express: 58, speakerBoost: true, speed: 1.02 },
  { id: 'cinematic', name: 'Cinematic trailer', stability: 42, similarity: 80, express: 70, speakerBoost: true, speed: 0.9 },
  { id: 'ad', name: 'Bright ad read', stability: 48, similarity: 70, express: 78, speakerBoost: true, speed: 1.08 },
  { id: 'calm', name: 'Calm meditation', stability: 88, similarity: 70, express: 18, speakerBoost: false, speed: 0.86 },
];

function readSavedPresets() {
  try {
    const arr = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string').slice(0, 20) : [];
  } catch { return []; }
}
function writeSavedPresets(list) {
  try { localStorage.setItem(PRESETS_KEY, JSON.stringify(list.slice(0, 20))); } catch {}
}
function presetOptionsHtml(presetId, saved) {
  return [
    `<option value=""${presetId ? '' : ' selected'}>Custom settings</option>`,
    BUILTIN_PRESETS.map((p) => `<option value="${esc(p.id)}"${p.id === presetId ? ' selected' : ''}>${esc(p.name)}</option>`).join(''),
    saved.length ? `<optgroup label="My presets">${saved.map((p) => `<option value="${esc(p.id)}"${p.id === presetId ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : '',
  ].join('');
}

function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v >= 1048576) return `${(v / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(v / 1024))} KB`;
}

const SAMPLES = {
  brand: 'Some places are not found on a map. They are remembered in the quiet between words — in the hum of a night train, in the light that stays on a kitchen table.',
  podcast: "You're listening to The Quiet Hour. I'm your host, and tonight we're talking about the sounds we walk past every day without hearing.",
  product: 'Meet Deepvoice: a small voice studio that lives on your computer. Write a script, choose a voice, and keep every take — no accounts, no uploads, no noise.',
};

function readStudioPersist() {
  try {
    const raw = sessionStorage.getItem(STUDIO_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}
function writeStudioPersist(patch) {
  try {
    const cur = readStudioPersist();
    sessionStorage.setItem(STUDIO_KEY, JSON.stringify({ ...cur, ...patch }));
  } catch {}
}

function makeTitle(text) {
  const first = String(text || '').split(/\n/).map((l) => l.trim()).find(Boolean) || 'Untitled take';
  const clean = first.replace(/\s+/g, ' ');
  return clean.length > 56 ? clean.slice(0, 55).trimEnd() + '…' : clean;
}

function paintRange(el) {
  if (!el) return;
  const min = Number(el.min);
  const max = Number(el.max);
  const v = Number(el.value);
  el.style.setProperty('--fill', `${((v - min) / Math.max(1, max - min)) * 100}%`);
}

export function renderStudio(root, sub = '') {
  const persisted = readStudioPersist();
  const sp = persisted.speech || {};
  const so = persisted.sound || {};
  const draft = readDraft();
  const state = getState();
  const voices = resolveVoices(state.customVoices);

  let mode = sub === 'sound' ? 'sound' : 'speech';
  if (draft && draft.mode) mode = draft.mode === 'sound' ? 'sound' : 'speech';

  /* ------------------------------- speech init ------------------------------ */
  let text = draft && draft.mode !== 'sound' && typeof draft.text === 'string' && draft.text ? draft.text : (sp.text || '');
  let selectedVoice = getVoice((draft && draft.voiceId) || sp.voiceId || state.settings.defaultVoiceId, state.customVoices);
  let selectedVoiceId = selectedVoice.id;
  let model = sp.model === 'Deepvoice v1' ? 'Deepvoice v1' : 'Deepvoice v2';
  let stability = Math.min(100, Math.max(0, Number.isFinite(sp.stability) ? sp.stability : 60));
  let similarity = Math.min(100, Math.max(0, Number.isFinite(sp.similarity) ? sp.similarity : 75));
  let express = Math.min(100, Math.max(0, Number.isFinite(sp.express) ? sp.express : 50));
  let speakerBoost = !!sp.speakerBoost;
  let speed = Math.min(1.3, Math.max(0.7, Number.isFinite(sp.speed) ? sp.speed : Math.min(1.3, Math.max(0.7, state.settings.speed))));
  let savedPresets = readSavedPresets();
  let presetId = typeof sp.presetId === 'string' ? sp.presetId : 'natural';
  if (presetId && !BUILTIN_PRESETS.some((p) => p.id === presetId) && !savedPresets.some((p) => p.id === presetId)) presetId = '';
  if (presetId) {
    const p0 = BUILTIN_PRESETS.find((x) => x.id === presetId) || savedPresets.find((x) => x.id === presetId);
    if (p0 && (Math.abs(p0.stability - stability) > 1 || Math.abs(p0.similarity - similarity) > 1 || Math.abs(p0.express - express) > 1 || !!p0.speakerBoost !== speakerBoost || Math.abs(p0.speed - speed) > 0.005)) presetId = '';
  }

  let lastSpeech = null;

  /* ------------------------------- sound init ------------------------------- */
  const draftSfx = draft && draft.mode === 'sound';
  let sfxPresetId = getPreset((draftSfx && draft.presetId) || so.presetId || 'bloom').id;
  let preset = getPreset(sfxPresetId);
  const srcParams = draftSfx && draft.params ? draft.params : (so.presetId === sfxPresetId ? so : null);
  let sfxDuration = Math.min(8, Math.max(1, Number(srcParams && srcParams.duration) || preset.duration));
  let sfxTone = Math.min(1, Math.max(0, Number.isFinite(Number(srcParams && srcParams.tone)) && srcParams ? Number(srcParams.tone) : 0.5));
  let sfxMotion = Math.min(1, Math.max(0, Number.isFinite(Number(srcParams && srcParams.motion)) && srcParams ? Number(srcParams.motion) : 0.5));
  let lastSfx = null;

  const activeProject = state.ui.activeProjectId ? getProject(state.ui.activeProjectId) : null;

  /* --------------------------------- helpers -------------------------------- */
  function currentSpeech() {
    return { text, voiceId: selectedVoiceId, model, stability, similarity, express, speakerBoost, speed, presetId };
  }
  function saveSpeechDraft() {
    const ta = root.querySelector('#scriptInput');
    if (ta) text = ta.value;
    writeStudioPersist({ speech: currentSpeech() });
  }
  function saveSoundDraft() {
    writeStudioPersist({ sound: { presetId: sfxPresetId, duration: sfxDuration, tone: sfxTone, motion: sfxMotion } });
  }
  function stopSpeechPlayback() {
    if (lastSpeech && lastSpeech.handle) {
      const h = lastSpeech.handle;
      lastSpeech.handle = null;
      h.stop();
    }
    // Keep the take player chrome in sync without depending on the speech-block scope.
    const btn = root.querySelector('#takePlay');
    const wave = root.querySelector('#takeWave');
    if (btn) { btn.classList.remove('is-playing', 'is-loading'); btn.setAttribute('aria-label', 'Play take'); }
    if (wave) wave.classList.remove('is-playing');
    if (lastSpeech) { lastSpeech.loading = false; updateTakeNote(); }
  }
  function stopSfxPlayback() {
    if (lastSfx && lastSfx.handle) {
      const h = lastSfx.handle;
      lastSfx.handle = null;
      h.stop();
    }
  }
  function updateTakeNote() {
    const note = root.querySelector('#takeNote');
    if (!note || !lastSpeech) return;
    const gen = lastSpeech.gen;
    const meta = lastSpeech.meta;
    const base = `Saved to History · ${fmtInt(gen.chars)} characters`;
    const cloud = isCloud();
    if (meta) {
      const engine = meta.engineName || meta.engineVoice || 'Neural voice';
      note.textContent = `${base} · MP3 ready (${fmtDuration(meta.duration || gen.seconds || 0)} · ${fmtBytes(meta.size)} · ${engine})`;
    } else if (lastSpeech.loading) {
      note.textContent = `${base} · ${cloud ? 'rendering MP3 with the cloud neural voice…' : 'rendering MP3 with the neural voice…'}`;
    } else {
      note.textContent = `${base} · ${cloud ? 'MP3 renders on demand with the cloud neural voice' : 'MP3 renders on demand — online neural voice, Windows voice fallback'}`;
    }
  }

  /* ------------------------------- mode switch ------------------------------ */
  function switchMode(next) {
    if (next === mode) return;
    saveSpeechDraft();
    if (mode === 'speech') saveSoundDraft();
    stopSpeechPlayback();
    stopSfxPlayback();
    stopSpeech();
    stopAudio();
    lastSpeech = null;
    lastSfx = null;
    mode = next === 'sound' ? 'sound' : 'speech';
    try { history.replaceState(null, '', mode === 'sound' ? '#/studio/sound' : '#/studio'); } catch {}
    // Mode switches do not fire hashchange, so refresh the crumb + title here.
    const sub = document.getElementById('crumbSub');
    if (sub) sub.textContent = mode === 'sound' ? 'Sound effects' : 'Text to speech';
    document.title = 'Studio — Deepvoice';
    renderStudio(root, mode);
  }

  /* ------------------------------- render page ------------------------------ */
  const projectChip = activeProject ? `<span class="chip plain" title="Takes are saved to this project">${icon('folder', 12)} ${esc(activeProject.name)}</span>` : '';

  const head = `
  <div class="page-head">
    <div class="page-head-row">
      <div>
        <p class="eyebrow">Create</p>
        <h1 class="page-title">Studio</h1>
        <p class="page-sub">Write it, hear it, keep it. Shape a voice take from a script — or design a texture from scratch, rendered right here in your browser.</p>
      </div>
      <div class="page-actions">
        ${projectChip}
        <div class="segmented" role="tablist" aria-label="Studio mode">
          <button type="button" role="tab" aria-selected="${mode === 'speech'}" class="${mode === 'speech' ? 'is-active' : ''}" data-mode="speech">Speech</button>
          <button type="button" role="tab" aria-selected="${mode === 'sound'}" class="${mode === 'sound' ? 'is-active' : ''}" data-mode="sound">Sound effects</button>
        </div>
      </div>
    </div>
  </div>`;

  if (mode === 'speech') {
    root.innerHTML = `${head}
    <div class="studio-grid">
      <section class="panel editor-panel" aria-label="Script editor">
        <div class="editor-head">
          <span class="label">Script</span>
          <span class="editor-count" id="charCount">0 / 5,000</span>
        </div>
        <textarea class="script-area" id="scriptInput" maxlength="5000" spellcheck="true" placeholder="Type or paste your script here…" aria-label="Script">${esc(text)}</textarea>
        <div class="editor-foot">
          <div class="sample-row">
            <span class="label">Try a sample</span>
            <button class="sample-btn" type="button" data-sample="brand">Brand film</button>
            <button class="sample-btn" type="button" data-sample="podcast">Podcast intro</button>
            <button class="sample-btn" type="button" data-sample="product">Product tour</button>
          </div>
          <div class="editor-tools">
            <button class="text-btn" type="button" id="btnPaste">${icon('copy', 13)} Paste</button>
            <button class="text-btn" type="button" id="btnClear">Clear</button>
          </div>
        </div>
      </section>

      <aside class="panel settings-panel" aria-label="Voice settings">
        <div class="field-label">Voice</div>
        <button class="voice-picker" id="btnVoicePick" type="button" aria-label="Choose a voice">
          <span id="voicePickerArt" style="display:flex">${waveArt(selectedVoice.id, selectedVoice.variant)}</span>
          <span class="voice-picker-text">
            <span class="voice-picker-name" id="voicePickerName">${esc(selectedVoice.name)}</span>
            <span class="voice-picker-tag" id="voicePickerTag">${esc(selectedVoice.tagline)} · ${esc(selectedVoice.accentLabel || selectedVoice.accent)}</span>
          </span>
          ${icon('chevronDown', 15)}
        </button>

        <div class="field-label" style="margin-top:16px"><span>Model</span></div>
        <select class="select" id="modelSelect" aria-label="Voice model" style="margin-top:8px">
          <option value="Deepvoice v2"${model === 'Deepvoice v2' ? ' selected' : ''}>Deepvoice v2 · Natural</option>
          <option value="Deepvoice v1"${model === 'Deepvoice v1' ? ' selected' : ''}>Deepvoice v1 · Classic</option>
        </select>

        <div class="field-label" style="margin-top:16px"><span>Voice Settings</span></div>
        <div class="preset-row">
          <select class="select select-sm" id="presetSelect" aria-label="Voice settings preset">${presetOptionsHtml(presetId, savedPresets)}</select>
          <button class="btn btn-ghost btn-sm" id="btnSavePreset" type="button" title="Save the current sliders as a preset">${icon('save', 12)} Save</button>
          <button class="btn btn-ghost btn-sm" id="btnResetPreset" type="button" title="Reset sliders to Natural">${icon('rotate', 12)} Reset</button>
        </div>
        <div class="range-field">
          <div class="field-label"><span>Stability</span><output id="stabilityOut">${stability}</output></div>
          <input type="range" id="stability" min="0" max="100" step="1" value="${stability}" aria-label="Stability">
          <div class="range-scale"><span>Variable</span><span>Stable</span></div>
        </div>
        <div class="range-field">
          <div class="field-label"><span>Similarity</span><output id="similarityOut">${similarity}</output></div>
          <input type="range" id="similarity" min="0" max="100" step="1" value="${similarity}" aria-label="Similarity">
          <div class="range-scale"><span>Loose</span><span>Exact</span></div>
        </div>
        <div class="range-field">
          <div class="field-label"><span>Style / Expressiveness</span><output id="expressOut">${express}</output></div>
          <input type="range" id="express" min="0" max="100" step="1" value="${express}" aria-label="Style and expressiveness">
          <div class="range-scale"><span>Neutral</span><span>Dramatic</span></div>
        </div>
        <div class="switch-row">
          <div class="switch-text">
            <div class="switch-label">Speaker boost</div>
            <div class="switch-hint">Adds presence and clarity — great for narration, ads and noisy rooms.</div>
          </div>
          <label class="switch"><input type="checkbox" id="speakerBoost" ${speakerBoost ? 'checked' : ''} aria-label="Speaker boost"><span class="track"></span></label>
        </div>
        <div class="range-field">
          <div class="field-label"><span>Speed</span><output id="speedOut">${speed.toFixed(2)}×</output></div>
          <input type="range" id="speed" min="70" max="130" step="1" value="${Math.round(speed * 100)}" aria-label="Speed">
          <div class="range-scale"><span>0.7×</span><span>1.3×</span></div>
        </div>

        <div class="cost-row"><span>Estimated characters</span><b id="costOut">0</b></div>
        <button class="btn btn-dark btn-block btn-generate" id="btnGenerate" type="button">${icon('sparkles', 15)} Generate speech <kbd>Ctrl ↵</kbd></button>
        <p class="fine-print">${isCloud()
          ? 'Speech takes render to real MP3 files with free cloud neural voices. Download them, or save them through your browser’s Save dialog / Downloads folder.'
          : 'Speech takes render to real MP3 files — online neural voices from the catalog, with your Windows voice as automatic offline fallback. Play, download, or save them to Music\\Deepvoice.'}</p>
      </aside>
    </div>
    <section id="speechTake" aria-live="polite"></section>`;

    const ta = $('#scriptInput', root);
    const countEl = $('#charCount', root);
    const costEl = $('#costOut', root);

    function updateCount() {
      const n = ta.value.length;
      countEl.textContent = `${fmtInt(n)} / 5,000`;
      countEl.classList.toggle('is-near', n > 4500);
      costEl.textContent = fmtInt(n);
    }

    const presetSelect = $('#presetSelect', root);
    const speakerEl = $('#speakerBoost', root);
    function syncVoiceControls() {
      const st = $('#stability', root); if (st) st.value = String(stability);
      const si = $('#similarity', root); if (si) si.value = String(similarity);
      const ex = $('#express', root); if (ex) ex.value = String(express);
      const sp = $('#speed', root); if (sp) sp.value = String(Math.round(speed * 100));
      const sb = $('#speakerBoost', root); if (sb) sb.checked = !!speakerBoost;
      const so = $('#stabilityOut', root); if (so) so.textContent = String(stability);
      const sio = $('#similarityOut', root); if (sio) sio.textContent = String(similarity);
      const eo = $('#expressOut', root); if (eo) eo.textContent = String(express);
      const spo = $('#speedOut', root); if (spo) spo.textContent = `${speed.toFixed(2)}×`;
      ['#stability', '#similarity', '#express', '#speed'].forEach((sel) => paintRange($(sel, root)));
      if (presetSelect) presetSelect.value = presetId || '';
    }
    function markCustom() { presetId = ''; if (presetSelect) presetSelect.value = ''; }
    function applyPreset(p) {
      if (!p) return;
      stability = Math.min(100, Math.max(0, Number(p.stability) || 0));
      similarity = Math.min(100, Math.max(0, Number(p.similarity) || 0));
      express = Math.min(100, Math.max(0, Number(p.express) || 0));
      speakerBoost = !!p.speakerBoost;
      speed = Math.min(1.3, Math.max(0.7, Number(p.speed) || 1));
      presetId = p.id;
      syncVoiceControls();
      saveSpeechDraft();
    }
    function refreshPresetOptions() {
      if (presetSelect) presetSelect.innerHTML = presetOptionsHtml(presetId, savedPresets);
    }
    $('#stability', root).addEventListener('input', (e) => {
      stability = Number(e.target.value);
      $('#stabilityOut', root).textContent = String(stability);
      paintRange(e.target);
      markCustom();
      saveSpeechDraft();
    });
    $('#similarity', root).addEventListener('input', (e) => {
      similarity = Number(e.target.value);
      $('#similarityOut', root).textContent = String(similarity);
      paintRange(e.target);
      markCustom();
      saveSpeechDraft();
    });
    $('#express', root).addEventListener('input', (e) => {
      express = Number(e.target.value);
      $('#expressOut', root).textContent = String(express);
      paintRange(e.target);
      markCustom();
      saveSpeechDraft();
    });
    $('#speed', root).addEventListener('input', (e) => {
      speed = Number(e.target.value) / 100;
      $('#speedOut', root).textContent = `${speed.toFixed(2)}×`;
      paintRange(e.target);
      markCustom();
      saveSpeechDraft();
    });
    if (speakerEl) speakerEl.addEventListener('change', (e) => { speakerBoost = !!e.target.checked; markCustom(); saveSpeechDraft(); });
    if (presetSelect) presetSelect.addEventListener('change', (e) => {
      const id = e.target.value;
      if (!id) { presetId = ''; saveSpeechDraft(); return; }
      const p = BUILTIN_PRESETS.find((x) => x.id === id) || savedPresets.find((x) => x.id === id);
      if (p) applyPreset(p);
    });
    $('#btnResetPreset', root).addEventListener('click', () => {
      applyPreset(BUILTIN_PRESETS[0]);
      toast('Voice settings reset to Natural.', { kind: 'ok', timeout: 2000 });
    });
    $('#btnSavePreset', root).addEventListener('click', () => {
      openModal({
        title: 'Save voice preset',
        subtitle: 'Keep these sliders together so you can reuse the exact voice settings on any script.',
        body: `<div class="field"><label class="field-label" for="presetName"><span>Preset name</span></label><input class="input" id="presetName" type="text" maxlength="36" placeholder="e.g. My warm narrator" autocomplete="off"></div>
          <div class="modal-note">${icon('info', 14)}<span>Stability ${stability} · Similarity ${similarity} · Style ${express} · Speaker boost ${speakerBoost ? 'on' : 'off'} · Speed ${speed.toFixed(2)}×</span></div>`,
        actions: [
          { label: 'Cancel' },
          {
            label: 'Save preset', kind: 'primary',
            onClick(close, modal) {
              const input = $('#presetName', modal);
              const name = input.value.trim().slice(0, 36);
              if (!name) { input.focus(); toast('Give this preset a name first.'); return false; }
              const p = { id: 'up-' + Date.now().toString(36), name, stability, similarity, express, speakerBoost, speed };
              savedPresets = [p, ...savedPresets.filter((x) => x.name.toLowerCase() !== name.toLowerCase())].slice(0, 20);
              writeSavedPresets(savedPresets);
              presetId = p.id;
              refreshPresetOptions();
              syncVoiceControls();
              saveSpeechDraft();
              toast(`Preset “${name}” saved.`, { kind: 'ok' });
              return true;
            },
          },
        ],
        onMount(modal) {
          const input = $('#presetName', modal);
          setTimeout(() => { try { input.focus(); } catch {} }, 30);
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); const b = modal.querySelector('[data-action="1"]'); if (b) b.click(); }
          });
        },
      });
    });
    ['#stability', '#similarity', '#express', '#speed'].forEach((sel) => paintRange($(sel, root)));
    syncVoiceControls();
    $('#modelSelect', root).addEventListener('change', (e) => { model = e.target.value; saveSpeechDraft(); });

    ta.addEventListener('input', () => { updateCount(); saveSpeechDraft(); });
    updateCount();

    /* ------------------------------ voice picker ----------------------------- */
    function openVoicePicker() {
      const st = getState();
      const list = resolveVoices(st.customVoices);
      const langs = voiceLanguages(list);
      let lang = 'all';
      let accent = 'all';
      let gender = 'all';
      let style = 'all';
      const sourceLabel = (v) => (v.source === 'neural' ? 'Neural' : v.source === 'studio' ? 'Studio' : v.source === 'custom' ? 'Custom' : 'System');
      const accentOptions = () => {
        const labels = voiceAccentLabels(list, lang);
        return `<option value="all">All accents</option>${labels.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join('')}`;
      };
      openModal({
        title: 'Choose a voice',
        subtitle: `${list.length} voices — 10 studio originals, 300+ neural voices across English accents, Hindi and 70+ languages, plus your custom and browser voices.`,
        body: `<div class="input-icon voice-pick-search">${icon('search', 14)}<input class="input" id="vpSearch" type="text" placeholder="Search name, accent, language, style…" autocomplete="off" spellcheck="false"></div>
          <div class="pick-filters">
            <select class="select select-sm" id="vpLang" aria-label="Filter by language"><option value="all">All languages</option>${langs.map((l) => `<option value="${esc(l.code)}">${esc(l.label)} (${l.count})</option>`).join('')}</select>
            <select class="select select-sm" id="vpAccent" aria-label="Filter by accent" disabled><option value="all">All accents</option></select>
            <select class="select select-sm" id="vpGender" aria-label="Filter by gender"><option value="all">All genders</option><option value="Female">Female</option><option value="Male">Male</option></select>
            <select class="select select-sm" id="vpStyle" aria-label="Filter by style"><option value="all">All styles</option>${STYLE_OPTIONS.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</select>
          </div>
          <div class="pick-meta"><span id="vpCount"></span><span class="pick-hint">Pick English to filter by accent — Indian, British, American and more.</span></div>
          <div class="voice-pick-list" id="vpList"></div>`,
        onMount(modal, close) {
          const search = $('#vpSearch', modal);
          const wrap = $('#vpList', modal);
          const count = $('#vpCount', modal);
          const langSel = $('#vpLang', modal);
          const accentSel = $('#vpAccent', modal);
          const genderSel = $('#vpGender', modal);
          const styleSel = $('#vpStyle', modal);
          function renderList() {
            const q = search.value.trim().toLowerCase();
            const terms = q.split(/\s+/).filter(Boolean);
            const filtered = list.filter((v) => {
              if (lang !== 'all' && (v.language || 'en') !== lang) return false;
              if (accent !== 'all' && (v.accentLabel || v.accent) !== accent) return false;
              if (gender !== 'all' && v.gender !== gender) return false;
              if (style !== 'all' && !(v.styles || []).includes(style)) return false;
              if (!terms.length) return true;
              const hay = `${v.name} ${v.tagline} ${v.accentLabel || ''} ${v.accent} ${v.langName || ''} ${v.langLabel || ''} ${v.gender || ''} ${(v.tags || []).join(' ')} ${(v.styles || []).join(' ')} ${v.source}`.toLowerCase();
              return terms.every((t) => hay.includes(t));
            });
            const shown = filtered.slice(0, 80);
            wrap.innerHTML = shown.map((v) => `<button class="voice-pick ${v.id === selectedVoiceId ? 'is-active' : ''}" data-id="${esc(v.id)}" type="button">
              ${waveArt(v.id, v.variant)}
              <span class="voice-pick-text"><span class="voice-pick-name">${esc(v.name)} <span class="pick-src">${sourceLabel(v)}</span></span><span class="voice-pick-tag">${esc(v.tagline)} · ${esc(v.accentLabel || v.accent)}${v.gender && v.gender !== 'Auto' ? ' · ' + esc(v.gender) : ''}</span></span>
              <span class="check">${icon('check', 15)}</span>
            </button>`).join('')
              + (filtered.length > 80 ? `<div class="vp-empty">Showing the first 80 of ${filtered.length} voices — refine the search or filters.</div>` : '')
              + (!filtered.length ? '<div class="vp-empty">No voices match these filters.</div>' : '');
            if (count) count.textContent = `${filtered.length} voice${filtered.length === 1 ? '' : 's'}`;
            wrap.scrollTop = 0;
          }
          search.addEventListener('input', renderList);
          langSel.addEventListener('change', () => {
            lang = langSel.value;
            accent = 'all';
            accentSel.innerHTML = accentOptions();
            accentSel.disabled = lang === 'all';
            renderList();
          });
          accentSel.addEventListener('change', () => { accent = accentSel.value; renderList(); });
          genderSel.addEventListener('change', () => { gender = genderSel.value; renderList(); });
          styleSel.addEventListener('change', () => { style = styleSel.value; renderList(); });
          wrap.addEventListener('click', (e) => {
            const b = e.target.closest('.voice-pick');
            if (!b) return;
            selectedVoiceId = b.dataset.id;
            selectedVoice = getVoice(selectedVoiceId, getState().customVoices);
            selectedVoiceId = selectedVoice.id;
            $('#voicePickerArt', root).innerHTML = waveArt(selectedVoice.id, selectedVoice.variant);
            $('#voicePickerName', root).textContent = selectedVoice.name;
            $('#voicePickerTag', root).textContent = `${selectedVoice.tagline} · ${selectedVoice.accentLabel || selectedVoice.accent}`;
            saveSpeechDraft();
            close();
          });
          renderList();
          setTimeout(() => { try { search.focus(); } catch {} }, 40);
        },
      });
    }

    /* -------------------------------- take UI -------------------------------- */
    function renderSpeechTake() {
      const host = $('#speechTake', root);
      if (!host) return;
      if (!lastSpeech) { host.innerHTML = ''; return; }
      const gen = lastSpeech.gen;
      const p = gen.params || {};
      const project = gen.projectId ? getProject(gen.projectId) : null;
      const hasMp3 = !!lastSpeech.meta;
      host.innerHTML = `<section class="panel take" aria-label="Latest take">
        <div class="take-head">
          <span class="label">Latest take</span>
          <span class="take-title">${esc(gen.title)}</span>
          <span class="spacer"></span>
          <span class="tag" id="takeMp3Tag" style="${hasMp3 ? '' : 'display:none'}">MP3</span>
          <span class="tag">Speech</span>
          <span class="tag">${esc(gen.voiceName || 'Voice')}</span>
          ${project ? `<span class="tag">${esc(project.name)}</span>` : ''}
        </div>
        <div class="take-body">
          <div class="take-wave" id="takeWave">${barsHtml(seedBars(gen.id + gen.text.slice(0, 24), 72))}</div>
          <div class="take-player">
            <button class="take-play" id="takePlay" type="button" aria-label="Play take">${icon('play', 16, 'icon-play')}${icon('pause', 16, 'icon-pause')}${icon('rotate', 16, 'icon-load')}</button>
            <span class="take-time" id="takeTime">0:00 / ${fmtDuration(lastSpeech.duration)}</span>
            <div class="take-progress"><i id="takeProgress"></i></div>
            <span class="take-speed">${(p.speed || 1).toFixed(2)}×</span>
            <div class="take-actions">
              <button class="btn btn-dark btn-sm" id="takeDownload" type="button" title="Download this take as a real MP3 file">${icon('download', 13)} Download MP3</button>
              <button class="btn btn-ghost btn-sm" id="takeSave" type="button" title="${isCloud() ? 'Save the MP3 to a folder you choose (or Downloads)' : 'Save the MP3 to Music\\Deepvoice and show it in File Explorer'}">${icon('save', 13)} Save to folder</button>
              <button class="text-btn" id="takeProject" type="button">${icon('folderPlus', 13)} ${project ? 'In project' : 'Save to project'}</button>
              <button class="text-btn" id="takeCopy" type="button">${icon('copy', 13)} Copy</button>
              <button class="text-btn" id="takeExport" type="button">${icon('download', 13)} Export .txt</button>
            </div>
          </div>
          <p class="take-note" id="takeNote"></p>
        </div>
      </section>`;
      updateTakeNote();
    }

    function setTakePlaying(on) {
      const wave = $('#takeWave', root);
      const btn = $('#takePlay', root);
      if (wave) wave.classList.toggle('is-playing', !!on);
      if (btn) {
        btn.classList.toggle('is-playing', !!on);
        btn.setAttribute('aria-label', on ? 'Pause take' : 'Play take');
      }
    }
    function setTakeLoading(on) {
      const btn = $('#takePlay', root);
      if (btn) btn.classList.toggle('is-loading', !!on);
      if (lastSpeech) lastSpeech.loading = !!on;
      updateTakeNote();
    }
    function updateTakeProgress(t, d) {
      const pr = $('#takeProgress', root);
      const tm = $('#takeTime', root);
      if (pr) pr.style.width = `${d ? Math.min(100, (t / d) * 100) : 0}%`;
      if (tm) tm.textContent = `${clock(t)} / ${fmtDuration(d || (lastSpeech ? lastSpeech.duration : 0))}`;
    }

    function storeAudioMeta(gen, meta) {
      if (!gen || !meta) return;
      const secs = Math.round((meta.duration || gen.seconds || 0) * 10) / 10;
      const prev = gen.audio;
      if (prev && prev.size === meta.size && Math.abs((gen.seconds || 0) - secs) <= 0.35) return;
      const audio = {
        engine: meta.engineName || meta.engineVoice || 'Windows voice',
        engineVoice: meta.engineVoice || null,
        duration: meta.duration || secs,
        size: meta.size || 0,
        format: 'mp3',
      };
      gen.seconds = secs;
      gen.audio = audio;
      updateGeneration(gen.id, { seconds: secs, audio });
    }

    function applyTakeMeta(meta) {
      if (!lastSpeech || !meta) return;
      const entry = lastSpeech;
      entry.meta = meta;
      if (meta.duration) entry.duration = meta.duration;
      const tag = $('#takeMp3Tag', root);
      if (tag) tag.style.display = '';
      updateTakeNote();
      if (!entry.handle) {
        const tm = $('#takeTime', root);
        if (tm) tm.textContent = `0:00 / ${fmtDuration(entry.duration)}`;
      }
      storeAudioMeta(entry.gen, meta);
    }

    async function prewarmSpeech(gen, voice) {
      const meta = await ensureAudio(gen, { voice });
      if (!meta) return;
      if (lastSpeech && lastSpeech.gen.id === gen.id && !lastSpeech.meta) applyTakeMeta(meta);
      else storeAudioMeta(gen, meta);
    }

    function startTake() {
      if (!lastSpeech) return;
      const entry = lastSpeech;
      const gen = entry.gen;
      const base = getVoice(gen.voiceId, getState().customVoices);
      entry.handle = null;
      setTakePlaying(true);
      if (!entry.meta) setTakeLoading(true);
      updateTakeProgress(0, entry.duration);
      const handle = playTake(gen, {
        voice: base,
        onReady: (meta) => {
          if (lastSpeech !== entry || entry.handle !== handle) return;
          setTakeLoading(false);
          applyTakeMeta(meta);
          setTakePlaying(true);
        },
        onFallback: (dur) => {
          if (lastSpeech !== entry || entry.handle !== handle) return;
          setTakeLoading(false);
          if (dur) entry.duration = dur;
          updateTakeNote();
          setTakePlaying(true);
        },
        onTime: (t, d) => {
          if (lastSpeech === entry && entry.handle === handle) updateTakeProgress(t, d || entry.duration);
        },
        onEnd: () => {
          if (lastSpeech !== entry || entry.handle !== handle) return;
          entry.handle = null;
          setTakeLoading(false);
          setTakePlaying(false);
          updateTakeProgress(0, entry.duration);
        },
      });
      entry.handle = handle;
    }
    function toggleTake() {
      if (!lastSpeech) return;
      if (lastSpeech.handle) stopSpeechPlayback();
      else startTake();
    }

    async function handleDownloadTake(btn) {
      if (!lastSpeech) return;
      const entry = lastSpeech;
      const gen = entry.gen;
      const voice = getVoice(gen.voiceId, getState().customVoices);
      const meta = await runAudioAction(btn, { busy: 'Preparing MP3…' }, () => downloadTake(gen, { voice }));
      if (!meta) return;
      if (lastSpeech === entry) applyTakeMeta(meta);
      else storeAudioMeta(gen, meta);
    }

    async function handleSaveTake(btn) {
      if (!lastSpeech) return;
      const entry = lastSpeech;
      const gen = entry.gen;
      const voice = getVoice(gen.voiceId, getState().customVoices);
      const res = await runAudioAction(btn, { busy: 'Saving…' }, () => saveTakeToFolder(gen, { voice, reveal: true }));
      if (!res) return;
      const meta = res.audio || null;
      if (meta) {
        if (lastSpeech === entry) applyTakeMeta(meta);
        else storeAudioMeta(gen, meta);
      }
    }

    /* -------------------------------- generate ------------------------------- */
    function generateSpeech() {
      const st = getState();
      const raw = ta.value;
      const clean = raw.trim();
      if (!clean) {
        toast('Write a few words first — the studio needs a script.');
        ta.focus();
        return;
      }
      const chars = clean.length;
      if (!canAfford(chars)) {
        toast(`Not enough characters left this cycle (${fmtInt(remaining())} left). Reset usage in Settings.`, {
          kind: 'warn',
          action: { label: 'Open settings', onClick: () => { location.hash = '#/settings'; } },
        });
        return;
      }
      stopSpeechPlayback();
      const voice = selectedVoice || getVoice(selectedVoiceId, st.customVoices);
      const pitch = Math.max(0.5, Math.min(1.8, (voice.pitch || 1) * (0.93 + (express / 100) * 0.14)));
      const effRate = speed * (1 + ((50 - stability) / 100) * 0.04);
      const duration = estimateDuration(clean, effRate * (voice.rate || 1));
      const gen = addGeneration({
        kind: 'tts',
        title: makeTitle(clean),
        text: clean,
        voiceId: voice.id,
        voiceName: voice.name,
        model,
        seconds: Math.round(duration * 10) / 10,
        chars,
        credits: chars,
        projectId: st.ui.activeProjectId || null,
        params: { stability, similarity, style: express, expressiveness: express, speakerBoost, speed, pitch },
      });
      lastSpeech = { gen, duration, handle: null, meta: null, loading: false };
      saveSpeechDraft();
      renderSpeechTake();
      if (getState().settings.autoPlay) startTake();
      else prewarmSpeech(gen, voice);
    }

    /* ------------------------------ project picker --------------------------- */
    function openProjectPicker() {
      if (!lastSpeech) return;
      const st = getState();
      const gen = lastSpeech.gen;
      const items = st.projects.map((p) => `<button class="pick-item" type="button" data-project="${esc(p.id)}">${icon('folder', 16)}<span class="pick-item-text"><span class="pick-item-name">${esc(p.name)}</span><span class="pick-item-meta">${st.generations.filter((g) => g.projectId === p.id).length} takes</span></span>${gen.projectId === p.id ? icon('check', 15) : ''}</button>`).join('');
      openModal({
        title: 'Save to project',
        subtitle: 'Group this take with related scripts and sounds.',
        body: `<div class="pick-list">
          <button class="pick-item" type="button" data-project="">${icon('x', 16)}<span class="pick-item-text"><span class="pick-item-name">No project</span><span class="pick-item-meta">Keep it loose in History</span></span></button>
          ${items || `<div class="modal-note">${icon('info', 14)}<span>No projects yet. Create one on the Projects page — this take is already safe in History.</span></div>`}
        </div>`,
        actions: [{ label: 'Cancel' }],
        onMount(modal, close) {
          modal.addEventListener('click', (e) => {
            const b = e.target.closest('[data-project]');
            if (!b) return;
            const pid = b.dataset.project || null;
            stopSpeechPlayback();
            updateGeneration(gen.id, { projectId: pid });
            gen.projectId = pid;
            close();
            renderSpeechTake();
            const p = pid ? getProject(pid) : null;
            toast(pid ? `Saved to ${p ? p.name : 'project'}.` : 'Removed from project.', { kind: 'ok' });
          });
        },
      });
    }

    root.onclick = async (e) => {
      const seg = e.target.closest('[data-mode]');
      if (seg) { switchMode(seg.dataset.mode); return; }
      const sample = e.target.closest('[data-sample]');
      if (sample) {
        text = SAMPLES[sample.dataset.sample] || '';
        ta.value = text;
        updateCount();
        saveSpeechDraft();
        ta.focus();
        return;
      }
      if (e.target.closest('#btnClear')) {
        ta.value = ''; text = ''; updateCount(); saveSpeechDraft(); ta.focus(); return;
      }
      if (e.target.closest('#btnPaste')) {
        try {
          const clip = await navigator.clipboard.readText();
          if (clip) {
            const start = ta.selectionStart ?? ta.value.length;
            const end = ta.selectionEnd ?? ta.value.length;
            ta.value = (ta.value.slice(0, start) + clip + ta.value.slice(end)).slice(0, 5000);
            updateCount(); saveSpeechDraft(); toast('Pasted from clipboard.', { kind: 'ok' });
          } else toast('Clipboard is empty.');
        } catch { toast('Clipboard access is blocked here — press Ctrl+V inside the script.'); }
        ta.focus();
        return;
      }
      if (e.target.closest('#btnVoicePick')) { openVoicePicker(); return; }
      if (e.target.closest('#btnGenerate')) { generateSpeech(); return; }
      if (e.target.closest('#takePlay')) { toggleTake(); return; }
      if (e.target.closest('#takeDownload')) { handleDownloadTake(e.target.closest('#takeDownload')); return; }
      if (e.target.closest('#takeSave')) { handleSaveTake(e.target.closest('#takeSave')); return; }
      if (e.target.closest('#takeProject')) { openProjectPicker(); return; }
      if (e.target.closest('#takeCopy')) {
        if (!lastSpeech) return;
        try { await navigator.clipboard.writeText(lastSpeech.gen.text); toast('Script copied to clipboard.', { kind: 'ok' }); }
        catch { toast('Clipboard access is blocked here — select the script and press Ctrl+C.'); }
        return;
      }
      if (e.target.closest('#takeExport')) {
        if (!lastSpeech) return;
        downloadFile(safeFilename(lastSpeech.gen.title) + '.txt', lastSpeech.gen.text, 'text/plain;charset=utf-8');
        toast('Script exported as .txt.', { kind: 'ok' });
        return;
      }
    };

    root.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        generateSpeech();
      }
    };
    return;
  }

  /* ================================ SOUND MODE ============================== */
  const miniBars = (seed) => seedBars(seed, 14).map((h) => `<i style="height:${Math.max(18, Math.round(h * 100))}%"></i>`).join('');
  const sfxCost = () => Math.max(1, Math.round(sfxDuration * 40));

  root.innerHTML = `${head}
  <div class="sfx-layout">
    <section class="panel" aria-label="Sound effect presets">
      <div class="panel-head">
        <div class="panel-title">Presets</div>
        <span class="count-note">Rendered offline · WAV 44.1 kHz</span>
      </div>
      <div class="preset-grid" id="presetGrid">
        ${SFX_PRESETS.map((p) => `<button class="preset-card ${p.id === sfxPresetId ? 'is-active' : ''}" type="button" data-preset="${p.id}" aria-pressed="${p.id === sfxPresetId}">
          <span class="preset-top"><span class="preset-icon">${icon(p.icon, 15)}</span><span class="preset-name">${esc(p.name)}</span></span>
          <span class="preset-desc">${esc(p.desc)}</span>
          <span class="preset-meta"><span class="preset-bars" aria-hidden="true">${miniBars(p.id)}</span><span>${p.id === sfxPresetId ? sfxDuration.toFixed(1) : p.duration.toFixed(1)}s</span></span>
        </button>`).join('')}
      </div>
    </section>

    <aside class="panel settings-panel" aria-label="Sound settings">
      <div class="field-label">Selected preset</div>
      <div class="row" style="margin-top:9px;gap:10px;align-items:flex-start">
        <span class="preset-icon" id="sfxIcon">${icon(preset.icon, 15)}</span>
        <div style="min-width:0">
          <div class="voice-picker-name" id="sfxName">${esc(preset.name)}</div>
          <div class="fine-print" id="sfxDesc" style="margin-top:2px">${esc(preset.desc)}</div>
        </div>
      </div>

      <div class="range-field">
        <div class="field-label"><span>Duration</span><output id="durOut">${sfxDuration.toFixed(1)} s</output></div>
        <input type="range" id="sfxDur" min="1" max="8" step="0.1" value="${sfxDuration}" aria-label="Duration">
        <div class="range-scale"><span>1 s</span><span>8 s</span></div>
      </div>
      <div class="range-field">
        <div class="field-label"><span>Tone</span><output id="toneOut">${Math.round(sfxTone * 100)}</output></div>
        <input type="range" id="sfxTone" min="0" max="100" step="1" value="${Math.round(sfxTone * 100)}" aria-label="Tone">
        <div class="range-scale"><span>Dark</span><span>Bright</span></div>
      </div>
      <div class="range-field">
        <div class="field-label"><span>Motion</span><output id="motionOut">${Math.round(sfxMotion * 100)}</output></div>
        <input type="range" id="sfxMotion" min="0" max="100" step="1" value="${Math.round(sfxMotion * 100)}" aria-label="Motion">
        <div class="range-scale"><span>Still</span><span>Restless</span></div>
      </div>

      <div class="cost-row"><span>Estimated credits</span><b id="sfxCostOut">${fmtInt(sfxCost())}</b></div>
      <button class="btn btn-dark btn-block btn-generate" id="btnSynth" type="button">${icon('sparkles', 15)} Synthesize &amp; listen</button>
      <p class="fine-print">Sound effects are generated with the Web Audio engine and download as real .wav files. Nothing touches the network.</p>
    </aside>
  </div>
  <section id="sfxResult" aria-live="polite"></section>`;

  const durEl = $('#sfxDur', root);
  const toneEl = $('#sfxTone', root);
  const motionEl = $('#sfxMotion', root);
  [durEl, toneEl, motionEl].forEach(paintRange);

  function updateSfxCost() {
    const c = $('#sfxCostOut', root);
    if (c) c.textContent = fmtInt(sfxCost());
    const d = $('#durOut', root);
    if (d) d.textContent = `${sfxDuration.toFixed(1)} s`;
  }
  durEl.addEventListener('input', (e) => {
    sfxDuration = Number(e.target.value); paintRange(e.target); updateSfxCost(); saveSoundDraft();
  });
  toneEl.addEventListener('input', (e) => {
    sfxTone = Number(e.target.value) / 100; $('#toneOut', root).textContent = e.target.value; paintRange(e.target); saveSoundDraft();
  });
  motionEl.addEventListener('input', (e) => {
    sfxMotion = Number(e.target.value) / 100; $('#motionOut', root).textContent = e.target.value; paintRange(e.target); saveSoundDraft();
  });

  function syncPresetUI() {
    preset = getPreset(sfxPresetId);
    root.querySelectorAll('[data-preset]').forEach((b) => {
      const on = b.dataset.preset === sfxPresetId;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const ic = $('#sfxIcon', root); if (ic) ic.innerHTML = icon(preset.icon, 15);
    const nm = $('#sfxName', root); if (nm) nm.textContent = preset.name;
    const ds = $('#sfxDesc', root); if (ds) ds.textContent = preset.desc;
    updateSfxCost();
  }

  function renderSfxResult() {
    const host = $('#sfxResult', root);
    if (!host) return;
    if (!lastSfx) { host.innerHTML = ''; return; }
    const gen = lastSfx.gen;
    host.innerHTML = `<section class="panel take sfx-result" aria-label="Rendered sound effect">
      <div class="take-head">
        <span class="label">Rendered</span>
        <span class="take-title">${esc(gen.title)}</span>
        <span class="spacer"></span>
        <span class="tag">WAV</span>
        <span class="tag">${lastSfx.duration.toFixed(1)} s</span>
      </div>
      <div class="take-body">
        <div class="take-wave" id="sfxWave">${barsHtml(lastSfx.peaks)}</div>
        <div class="take-player">
          <button class="take-play" id="sfxPlay" type="button" aria-label="Play sound effect">${icon('play', 16, 'icon-play')}${icon('pause', 16, 'icon-pause')}</button>
          <span class="take-time" id="sfxTime">0:00 / ${fmtDuration(lastSfx.duration)}</span>
          <div class="take-progress"><i id="sfxProgress"></i></div>
          <span class="take-speed">44.1 kHz</span>
          <div class="take-actions">
            <button class="text-btn" id="sfxDownload" type="button">${icon('download', 13)} Download .wav</button>
            <button class="text-btn" id="sfxAgain" type="button">${icon('rotate', 13)} Render again</button>
          </div>
        </div>
        <p class="take-note">Saved to History · ${fmtInt(gen.credits)} credits · synthetic audio rendered on this machine</p>
      </div>
    </section>`;
  }

  function playSfx() {
    if (!lastSfx) return;
    if (lastSfx.handle) { stopSfxPlayback(); return; }
    const entry = lastSfx;
    const wave = $('#sfxWave', root);
    const btn = $('#sfxPlay', root);
    const prog = $('#sfxProgress', root);
    const time = $('#sfxTime', root);
    if (wave) wave.classList.add('is-playing');
    if (btn) { btn.classList.add('is-playing'); btn.setAttribute('aria-label', 'Pause sound effect'); }
    const handle = playAudioUrl(entry.url, {
      onTime: (t, d) => {
        if (lastSfx !== entry) return;
        if (prog) prog.style.width = `${d ? Math.min(100, (t / d) * 100) : 0}%`;
        if (time) time.textContent = `${clock(t)} / ${fmtDuration(d || entry.duration)}`;
      },
      onEnd: () => {
        if (entry.handle !== handle) return;
        entry.handle = null;
        const w = $('#sfxWave', root); const b = $('#sfxPlay', root); const p = $('#sfxProgress', root); const tm = $('#sfxTime', root);
        if (w) w.classList.remove('is-playing');
        if (b) { b.classList.remove('is-playing'); b.setAttribute('aria-label', 'Play sound effect'); }
        if (p) p.style.width = '0%';
        if (tm) tm.textContent = `0:00 / ${fmtDuration(entry.duration)}`;
      },
    });
    entry.handle = handle;
  }

  async function synthesize() {
    const st = getState();
    const p = getPreset(sfxPresetId);
    const credits = sfxCost();
    if (!canAfford(credits)) {
      toast(`Not enough credits left this cycle (${fmtInt(remaining())} left). Reset usage in Settings.`, {
        kind: 'warn',
        action: { label: 'Open settings', onClick: () => { location.hash = '#/settings'; } },
      });
      return;
    }
    const btn = $('#btnSynth', root);
    if (btn) { btn.disabled = true; btn.innerHTML = `${icon('rotate', 15)} Rendering sound…`; }
    stopSfxPlayback();
    stopSpeech();
    try {
      const res = await renderSfx(p.id, { duration: sfxDuration, tone: sfxTone, motion: sfxMotion });
      const descriptor = sfxTone < 0.34 ? 'dark' : sfxTone < 0.67 ? 'warm' : 'bright';
      const gen = addGeneration({
        kind: 'sfx',
        title: `${p.name} — ${descriptor} render`,
        presetId: p.id,
        presetName: p.name,
        seconds: Math.round(res.duration * 10) / 10,
        chars: 0,
        credits,
        projectId: st.ui.activeProjectId || null,
        params: { duration: res.params.duration, tone: res.params.tone, motion: res.params.motion },
      });
      if (lastSfx) releaseUrl(lastSfx.url);
      lastSfx = { gen, blob: res.blob, url: res.url, peaks: res.peaks, duration: res.duration, handle: null };
      trackUrl(res.url);
      saveSoundDraft();
      renderSfxResult();
      playSfx();
    } catch (e) {
      console.error(e);
      toast('Could not synthesize this sound: ' + (e && e.message ? e.message : 'unknown error'), { kind: 'warn' });
    } finally {
      const b = $('#btnSynth', root);
      if (b) { b.disabled = false; b.innerHTML = `${icon('sparkles', 15)} Synthesize &amp; listen`; }
    }
  }

  root.onclick = (e) => {
    const seg = e.target.closest('[data-mode]');
    if (seg) { switchMode(seg.dataset.mode); return; }
    const card = e.target.closest('[data-preset]');
    if (card) {
      const next = card.dataset.preset;
      if (next !== sfxPresetId) {
        sfxPresetId = next;
        preset = getPreset(sfxPresetId);
        sfxDuration = preset.duration;
        durEl.value = String(sfxDuration);
        paintRange(durEl);
        syncPresetUI();
        saveSoundDraft();
      }
      return;
    }
    if (e.target.closest('#btnSynth')) { synthesize(); return; }
    if (e.target.closest('#sfxPlay')) { playSfx(); return; }
    if (e.target.closest('#sfxAgain')) { synthesize(); return; }
    if (e.target.closest('#sfxDownload')) {
      if (!lastSfx) return;
      downloadFile(safeFilename(lastSfx.gen.title) + '.wav', lastSfx.blob, 'audio/wav');
      toast('Sound effect downloaded as .wav.', { kind: 'ok' });
    }
  };

  root.onkeydown = null;
}
