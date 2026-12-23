/* Deepvoice — Voices library: 10 studio voices, 300+ neural catalog voices across accents & languages,
   custom voices and browser system voices. */

import {
  getState, toggleFavorite, addCustomVoice, deleteCustomVoice,
} from '../store.js';
import {
  resolveVoices, customVoiceFromForm, ACCENTS, ACCENT_OPTIONS, STYLE_OPTIONS,
  voiceLanguages, voiceAccentLabels,
} from '../voices.js';
import { stopSpeech } from '../speech.js';
import { playTake } from '../audio.js';
import {
  icon, esc, artSvg, toast, openModal, confirmDialog, openInStudio, fmtInt, $,
} from '../ui.js';

function matchesFilter(v, filter, favorites) {
  const styles = v.styles || [];
  switch (filter) {
    case 'All': return true;
    case 'Favorites': return favorites.includes(v.id);
    case 'System': return v.source === 'system';
    case 'Custom': return v.source === 'custom';
    case 'Narration': return styles.includes('narration') || /narration|documentary|trailer/i.test((v.tags || []).join(' '));
    case 'Conversational': return styles.includes('conversational') || /conversational|assistant|explainer|friendly/i.test((v.tags || []).join(' '));
    case 'Character': return styles.includes('character') || /character|playful|promo|energetic|dramatic/i.test((v.tags || []).join(' '));
    case 'Calm': return styles.includes('calm') || /calm|gentle|wellness|storytelling|warm/i.test((v.tags || []).join(' '));
    default: return true;
  }
}

function paintRange(el) {
  if (!el) return;
  const min = Number(el.min);
  const max = Number(el.max);
  const v = Number(el.value);
  el.style.setProperty('--fill', `${((v - min) / Math.max(0.0001, max - min)) * 100}%`);
}

export function renderVoices(root) {
  let filter = 'All';
  let query = '';
  let langFilter = 'all';
  let accentFilter = 'all';
  let genderFilter = 'all';
  let styleFilter = 'all';
  let preview = null;

  const state = getState();
  const allInitial = resolveVoices(state.customVoices);
  const totalVoices = allInitial.length;
  const langsInit = voiceLanguages(allInitial);

  root.innerHTML = `
  <div class="page-head">
    <div class="page-head-row">
      <div>
        <p class="eyebrow">Library</p>
        <h1 class="page-title">Voices</h1>
        <p class="page-sub">${fmtInt(totalVoices)} voices — 10 studio originals, 300+ neural voices across English accents, Hindi and 70+ languages, plus your own custom voices and browser voices. Preview any of them, then take one into the Studio.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-dark" id="btnNewVoice" type="button">${icon('plus', 15)} Create a voice</button>
      </div>
    </div>
  </div>

  <div class="filter-bar">
    <div class="filter-chips" id="voiceChips" role="group" aria-label="Filter voices">
      ${ACCENTS.map((f) => `<button class="chip ${f === filter ? 'is-active' : ''}" type="button" data-filter="${f}" aria-pressed="${f === filter}">${f}</button>`).join('')}
    </div>
    <div class="search-box">
      ${icon('search', 14)}
      <input id="voiceSearch" type="search" placeholder="Search name, accent, language, style…" aria-label="Search voices" autocomplete="off" spellcheck="false">
    </div>
  </div>

  <div class="voice-filter-row" role="group" aria-label="Voice filters">
    <label class="vf-field"><span>Language</span>
      <select class="select select-sm" id="vLang" aria-label="Filter by language">
        <option value="all">All languages</option>
        ${langsInit.map((l) => `<option value="${esc(l.code)}">${esc(l.label)} (${l.count})</option>`).join('')}
      </select>
    </label>
    <label class="vf-field"><span>Accent / Region</span>
      <select class="select select-sm" id="vAccent" aria-label="Filter by accent" disabled><option value="all">All accents</option></select>
    </label>
    <label class="vf-field"><span>Gender</span>
      <select class="select select-sm" id="vGender" aria-label="Filter by gender">
        <option value="all">All genders</option>
        <option value="Female">Female</option>
        <option value="Male">Male</option>
      </select>
    </label>
    <label class="vf-field"><span>Style</span>
      <select class="select select-sm" id="vStyle" aria-label="Filter by style">
        <option value="all">All styles</option>
        ${STYLE_OPTIONS.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}
      </select>
    </label>
    <button class="text-btn vf-clear" id="btnVoiceClear" type="button">Clear filters</button>
  </div>

  <p class="count-note" id="voiceCount" style="margin:-2px 4px 14px">${fmtInt(totalVoices)} voices</p>
  <div id="voiceGrid"></div>`;

  const grid = $('#voiceGrid', root);
  const countEl = $('#voiceCount', root);
  const searchEl = $('#voiceSearch', root);
  const langEl = $('#vLang', root);
  const accentEl = $('#vAccent', root);
  const genderEl = $('#vGender', root);
  const styleEl = $('#vStyle', root);

  function refillAccents() {
    const all = resolveVoices(getState().customVoices);
    if (langFilter === 'all') {
      accentEl.innerHTML = '<option value="all">All accents</option>';
      accentEl.disabled = true;
      accentFilter = 'all';
      return;
    }
    const labels = voiceAccentLabels(all, langFilter);
    accentEl.innerHTML = `<option value="all">All accents</option>${labels.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join('')}`;
    accentEl.disabled = labels.length <= 1;
    accentFilter = 'all';
    accentEl.value = 'all';
  }

  function stopPreview() {
    if (!preview) return;
    const p = preview;
    preview = null;
    p.btn.classList.remove('is-playing');
    p.btn.innerHTML = p.html;
    try { if (p.handle) p.handle.stop(); } catch {}
  }

  function startPreview(voice, btn) {
    if (preview && preview.btn === btn) { stopPreview(); return; }
    stopPreview();
    const html = btn.innerHTML;
    btn.classList.add('is-playing');
    btn.innerHTML = `${icon('rotate', 12, 'icon-spin')}<span>Loading…</span>`;
    const entry = { btn, html, handle: null };
    preview = entry;
    const gen = {
      id: 'preview-' + voice.id,
      kind: 'tts',
      title: `${voice.name} preview`,
      text: voice.sample || 'This is how I sound.',
      voiceId: voice.id,
      voiceName: voice.name,
      params: { pitch: voice.pitch || 1, speed: 1, stability: 60, speakerBoost: false },
    };
    const handle = playTake(gen, {
      voice,
      onReady: () => {
        if (preview !== entry) return;
        btn.innerHTML = `${icon('pause', 12)}<span>Playing</span>`;
      },
      onFallback: () => {
        if (preview !== entry) return;
        btn.innerHTML = `${icon('pause', 12)}<span>Playing</span>`;
      },
      onEnd: () => {
        if (preview !== entry) return;
        preview = null;
        btn.classList.remove('is-playing');
        btn.innerHTML = html;
      },
    });
    entry.handle = handle;
  }

  function cardHtml(v, favorites) {
    const fav = favorites.includes(v.id);
    const isCustom = v.source === 'custom';
    const flag = isCustom ? 'Custom' : v.source === 'system' ? 'System' : (v.accentLabel || v.accent || 'Studio');
    const region = v.language === 'en' ? (v.accentLabel || v.accent) : (v.langLabel || v.accentLabel || v.accent);
    const tags = [...(v.source === 'neural' ? ['Neural'] : []), ...(v.tags || [])].slice(0, 4);
    return `<article class="voice-card" data-id="${esc(v.id)}">
      <div class="voice-card-art art art-${esc(v.variant || 'bars')}">
        ${artSvg(v.id, v.variant || 'bars')}
        <span class="voice-initial">${esc(v.glyph || 'V')}</span>
        <span class="voice-flag ${isCustom ? 'voice-badge-custom' : ''}">${esc(flag)}</span>
      </div>
      <div class="voice-body">
        <div class="voice-name-row">
          <span class="voice-name" title="${esc(v.name)}">${esc(v.name)}</span>
        </div>
        <div class="voice-tagline">${esc(v.tagline)} · ${esc(region)}</div>
        <p class="voice-desc">${esc(v.desc || '')}</p>
        <div class="voice-tags">
          ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
        </div>
      </div>
      <div class="voice-foot">
        <button class="voice-play js-preview" type="button" data-id="${esc(v.id)}" aria-label="Preview ${esc(v.name)}">${icon('play', 12)}<span>Preview</span></button>
        <button class="fav-btn js-fav ${fav ? 'is-fav' : ''}" type="button" data-id="${esc(v.id)}" aria-label="${fav ? 'Remove from favourites' : 'Add to favourites'}" aria-pressed="${fav}" title="${fav ? 'Remove from favourites' : 'Add to favourites'}">${icon(fav ? 'starFill' : 'star', 15)}</button>
        ${isCustom ? `<button class="icon-mini js-del-voice" type="button" data-id="${esc(v.id)}" aria-label="Delete ${esc(v.name)}" title="Delete custom voice">${icon('trash', 13)}</button>` : ''}
        <button class="voice-use js-use" type="button" data-id="${esc(v.id)}">Use voice ${icon('arrowRight', 12)}</button>
      </div>
    </article>`;
  }

  function renderGrid() {
    stopPreview();
    const s = getState();
    const all = resolveVoices(s.customVoices);
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = all.filter((v) => {
      if (!matchesFilter(v, filter, s.favorites)) return false;
      if (langFilter !== 'all' && (v.language || 'en') !== langFilter) return false;
      if (accentFilter !== 'all' && (v.accentLabel || v.accent) !== accentFilter) return false;
      if (genderFilter !== 'all' && v.gender !== genderFilter) return false;
      if (styleFilter !== 'all' && !(v.styles || []).includes(styleFilter)) return false;
      if (!terms.length) return true;
      const hay = `${v.name} ${v.tagline} ${v.accent || ''} ${v.accentLabel || ''} ${v.langName || ''} ${v.langLabel || ''} ${v.gender || ''} ${v.desc || ''} ${(v.tags || []).join(' ')} ${(v.styles || []).join(' ')} ${v.source || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    countEl.textContent = `${fmtInt(list.length)} of ${fmtInt(all.length)} voices`;

    if (!list.length) {
      grid.innerHTML = `<div class="panel empty-state">
        <span class="empty-icon">${icon('mic', 22)}</span>
        <div class="empty-title">No voices match.</div>
        <div class="empty-text">Try a different language, accent, style or search — or clear the filters to see every voice again.</div>
        <button class="btn btn-ghost btn-sm" id="btnClearFilters" type="button">Clear filters</button>
      </div>`;
      return;
    }
    grid.innerHTML = `<div class="voice-grid">${list.map((v) => cardHtml(v, s.favorites)).join('')}</div>`;
  }

  function syncChips() {
    root.querySelectorAll('[data-filter]').forEach((b) => {
      const on = b.dataset.filter === filter;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function clearAllFilters() {
    filter = 'All';
    query = '';
    langFilter = 'all';
    accentFilter = 'all';
    genderFilter = 'all';
    styleFilter = 'all';
    searchEl.value = '';
    langEl.value = 'all';
    genderEl.value = 'all';
    styleEl.value = 'all';
    refillAccents();
    syncChips();
    renderGrid();
  }

  /* ------------------------------ create voice ------------------------------ */
  function openCreate() {
    openModal({
      title: 'Create a voice',
      subtitle: 'Design your own voice character: pick an accent, gender and style, then shape it with pitch and pace.',
      body: `
        <div class="field">
          <label class="field-label" for="cvName"><span>Name</span></label>
          <input class="input" id="cvName" type="text" maxlength="40" placeholder="e.g. Meera" autocomplete="off">
        </div>
        <div class="field">
          <label class="field-label" for="cvTag"><span>Tagline</span></label>
          <input class="input" id="cvTag" type="text" maxlength="60" placeholder="e.g. Bright storyteller" autocomplete="off">
        </div>
        <div class="field">
          <label class="field-label" for="cvDesc"><span>Description</span></label>
          <textarea class="textarea" id="cvDesc" rows="2" maxlength="240" placeholder="Where would you use this voice?"></textarea>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="cvAccent"><span>Accent</span></label>
            <select class="select" id="cvAccent">${ACCENT_OPTIONS.map((a) => `<option value="${a.code}">${esc(a.label)}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label class="field-label" for="cvGender"><span>Gender</span></label>
            <select class="select" id="cvGender"><option value="Auto">Auto (from pitch)</option><option value="Female">Female</option><option value="Male">Male</option></select>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="cvStyle"><span>Style</span></label>
          <select class="select" id="cvStyle">${STYLE_OPTIONS.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field-label" for="cvPitch"><span>Pitch</span><output id="cvPitchOut">1.00</output></label>
            <input type="range" id="cvPitch" min="0.6" max="1.5" step="0.01" value="1">
          </div>
          <div class="field">
            <label class="field-label" for="cvRate"><span>Pace</span><output id="cvRateOut">1.00×</output></label>
            <input type="range" id="cvRate" min="0.7" max="1.3" step="0.01" value="1">
          </div>
        </div>
        <div class="modal-note">${icon('info', 14)}<span>Custom voices preview and generate with the online neural voices when connected, and fall back to your browser's built-in speech engine offline. They are stored with the rest of your workspace.</span></div>`,
      actions: [
        { label: 'Cancel' },
        {
          label: 'Create voice', kind: 'primary',
          onClick(close, modal) {
            const nameEl = $('#cvName', modal);
            const name = nameEl.value.trim();
            if (!name) {
              nameEl.focus();
              toast('Give the voice a name first.');
              return false;
            }
            const voice = customVoiceFromForm({
              name,
              tagline: $('#cvTag', modal).value,
              desc: $('#cvDesc', modal).value,
              pitch: $('#cvPitch', modal).value,
              rate: $('#cvRate', modal).value,
              accent: $('#cvAccent', modal).value,
              gender: $('#cvGender', modal).value,
              style: $('#cvStyle', modal).value,
            });
            addCustomVoice(voice);
            clearAllFilters();
            toast(`${voice.name} is ready in your library.`, { kind: 'ok' });
            return true;
          },
        },
      ],
      onMount(modal) {
        const pitch = $('#cvPitch', modal);
        const rate = $('#cvRate', modal);
        const pOut = $('#cvPitchOut', modal);
        const rOut = $('#cvRateOut', modal);
        paintRange(pitch);
        paintRange(rate);
        pitch.addEventListener('input', () => {
          paintRange(pitch);
          pOut.textContent = Number(pitch.value).toFixed(2);
        });
        rate.addEventListener('input', () => {
          paintRange(rate);
          rOut.textContent = `${Number(rate.value).toFixed(2)}×`;
        });
        const nameEl = $('#cvName', modal);
        nameEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const createBtn = modal.querySelector('[data-action="1"]');
            if (createBtn) createBtn.click();
          }
        });
      },
    });
  }

  /* -------------------------------- handlers -------------------------------- */
  root.onclick = async (e) => {
    const chip = e.target.closest('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter;
      syncChips();
      renderGrid();
      return;
    }
    if (e.target.closest('#btnClearFilters') || e.target.closest('#btnVoiceClear')) {
      clearAllFilters();
      return;
    }
    if (e.target.closest('#btnNewVoice')) {
      openCreate();
      return;
    }

    const previewBtn = e.target.closest('.js-preview');
    if (previewBtn) {
      const s = getState();
      const voice = resolveVoices(s.customVoices).find((v) => v.id === previewBtn.dataset.id);
      if (!voice) return;
      startPreview(voice, previewBtn);
      return;
    }

    const favBtn = e.target.closest('.js-fav');
    if (favBtn) {
      const id = favBtn.dataset.id;
      const s = getState();
      const voice = resolveVoices(s.customVoices).find((v) => v.id === id);
      const added = toggleFavorite(id);
      favBtn.classList.toggle('is-fav', added);
      favBtn.innerHTML = icon(added ? 'starFill' : 'star', 15);
      favBtn.setAttribute('aria-pressed', String(added));
      favBtn.setAttribute('aria-label', added ? 'Remove from favourites' : 'Add to favourites');
      favBtn.title = added ? 'Remove from favourites' : 'Add to favourites';
      if (voice) toast(added ? `${voice.name} added to favourites.` : `${voice.name} removed from favourites.`, { kind: 'ok', timeout: 1800 });
      if (filter === 'Favorites') renderGrid();
      return;
    }

    const delBtn = e.target.closest('.js-del-voice');
    if (delBtn) {
      const id = delBtn.dataset.id;
      const s = getState();
      const voice = s.customVoices.find((v) => v.id === id);
      if (!voice) return;
      const ok = await confirmDialog({
        title: `Delete ${voice.name}?`,
        message: 'This custom voice will be removed from your library and from favourites. Takes that already used it stay in History.',
        confirmLabel: 'Delete voice',
      });
      if (!ok) return;
      stopPreview();
      deleteCustomVoice(id);
      renderGrid();
      toast(`${voice.name} deleted.`, { kind: 'ok' });
      return;
    }

    const useBtn = e.target.closest('.js-use');
    if (useBtn) {
      stopPreview();
      openInStudio({ text: '', voiceId: useBtn.dataset.id, mode: 'speech' });
    }
  };

  langEl.addEventListener('change', () => {
    langFilter = langEl.value;
    refillAccents();
    renderGrid();
  });
  accentEl.addEventListener('change', () => { accentFilter = accentEl.value; renderGrid(); });
  genderEl.addEventListener('change', () => { genderFilter = genderEl.value; renderGrid(); });
  styleEl.addEventListener('change', () => { styleFilter = styleEl.value; renderGrid(); });

  searchEl.addEventListener('input', () => {
    query = searchEl.value;
    renderGrid();
  });

  const onKey = (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (e.key === '/' && !typing && !document.querySelector('.modal-overlay, .palette-overlay')) {
      e.preventDefault();
      searchEl.focus();
      searchEl.select();
    }
  };
  document.addEventListener('keydown', onKey);

  const onNewVoice = () => openCreate();
  window.addEventListener('deepvoice:new-voice', onNewVoice);

  renderGrid();

  return () => {
    stopPreview();
    try { stopSpeech(); } catch {}
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('deepvoice:new-voice', onNewVoice);
  };
}
