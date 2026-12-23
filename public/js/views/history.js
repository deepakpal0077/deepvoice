/* Deepvoice — History: every take, grouped by day, searchable and filterable. */

import {
  getState, getProject, deleteGeneration, clearHistory,
} from '../store.js';
import { isCloud } from '../cloud.js';
import { stopSpeech } from '../speech.js';
import { createListPlayer } from '../player.js';
import { takeAudioAction } from '../audio.js';
import { openProjectPicker } from '../pickers.js';
import {
  icon, esc, fmtInt, fmtDuration, timeAgo, toast, confirmDialog, emptyState,
  downloadFile, $,
} from '../ui.js';

const FILTERS = [
  { id: 'All', label: 'All' },
  { id: 'tts', label: 'Speech' },
  { id: 'sfx', label: 'Sound effects' },
];

function dayKey(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayLabel(key) {
  if (key === 'unknown') return 'Earlier';
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function sortedGenerations(s) {
  return [...s.generations].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function renderHistory(root) {
  const player = createListPlayer({ pauseSize: 12 });
  let filter = 'All';
  let query = '';

  root.innerHTML = `
  <div class="page-head">
    <div class="page-head-row">
      <div>
        <p class="eyebrow">Archive</p>
        <h1 class="page-title">History</h1>
        <p class="page-sub">Every take you have kept — speech and sound alike — newest first. Replay one as real MP3, download it, save it to your Music folder, file it into a project, or send the script back to the Studio.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" id="btnExportHistory" type="button">${icon('download', 15)} Export history</button>
        <button class="btn btn-ghost" id="btnClearHistory" type="button">${icon('trash', 15)} Clear history</button>
      </div>
    </div>
  </div>
  <div id="historySummary"></div>
  <div class="filter-bar">
    <div class="filter-chips" id="historyChips" role="group" aria-label="Filter by kind">
      ${FILTERS.map((f) => `<button class="chip" type="button" data-filter="${f.id}" aria-pressed="false">${f.label}</button>`).join('')}
    </div>
    <div class="search-box">
      ${icon('search', 14)}
      <input id="historySearch" type="search" placeholder="Search takes, scripts, voices…" aria-label="Search history" autocomplete="off" spellcheck="false">
    </div>
  </div>
  <div id="historyList"></div>`;

  const summaryEl = $('#historySummary', root);
  const listEl = $('#historyList', root);
  const searchEl = $('#historySearch', root);

  function syncChips() {
    const chips = $('#historyChips', root);
    if (!chips) return;
    chips.querySelectorAll('[data-filter]').forEach((b) => {
      const on = b.dataset.filter === filter;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function paintSummary() {
    const s = getState();
    const all = s.generations;
    const speech = all.filter((g) => g.kind !== 'sfx').length;
    const sfx = all.length - speech;
    const credits = all.reduce((sum, g) => sum + (Number(g.credits) || 0), 0);
    summaryEl.innerHTML = `<div class="history-summary">
      <div class="history-stat"><b>${fmtInt(all.length)}</b><span>${all.length === 1 ? 'take kept' : 'takes kept'}</span></div>
      <div class="history-stat"><b>${fmtInt(speech)}</b><span>speech</span></div>
      <div class="history-stat"><b>${fmtInt(sfx)}</b><span>sound effects</span></div>
      <div class="history-stat"><b>${fmtInt(credits)}</b><span>credits spent</span></div>
    </div>`;
    const clearBtn = $('#btnClearHistory', root);
    if (clearBtn) clearBtn.disabled = all.length === 0;
    const exportBtn = $('#btnExportHistory', root);
    if (exportBtn) exportBtn.disabled = all.length === 0;
  }

  function rowHtml(gen) {
    const s = getState();
    const isSfx = gen.kind === 'sfx';
    const voiceName = isSfx ? (gen.presetName || 'Sound effect') : (gen.voiceName || 'Studio voice');
    const snippet = isSfx
      ? (gen.params ? `${Number(gen.params.duration || 0).toFixed(1)} s render · tone ${Math.round((Number(gen.params.tone) || 0) * 100) || 0}` : 'Synthesised texture')
      : (gen.text || '').replace(/\s+/g, ' ');
    const project = gen.projectId ? getProject(gen.projectId) : null;
    return `<div class="history-row" data-id="${esc(gen.id)}">
      <button class="gen-play js-play" type="button" data-id="${esc(gen.id)}" aria-label="Play ${esc(gen.title)}" title="Play">${icon('play', 12)}</button>
      <div style="min-width:0">
        <div class="history-title">${esc(gen.title)}</div>
        <div class="history-sub">
          <span class="history-kind">${isSfx ? 'Sound' : 'Speech'}</span>
          <span class="gen-sub" style="margin-top:0;min-width:0">${esc(snippet.slice(0, 110))}</span>
          ${project ? `<span class="tag" style="flex:none" title="${esc(project.name)}">${esc(project.name.length > 20 ? project.name.slice(0, 19) + '…' : project.name)}</span>` : ''}
        </div>
      </div>
      <div class="history-voice">${esc(voiceName)}</div>
      <div class="history-num dur">${fmtDuration(gen.seconds)}</div>
      <div class="history-num chars">${fmtInt(gen.credits)} cr</div>
      <div class="history-actions">
        ${isSfx ? '' : `<button class="icon-mini js-dl" type="button" data-id="${esc(gen.id)}" title="Download MP3" aria-label="Download ${esc(gen.title)} as MP3">${icon('download', 14)}</button>
        <button class="icon-mini js-save" type="button" data-id="${esc(gen.id)}" title="Save MP3 to Music\\Deepvoice &amp; show in File Explorer" aria-label="Save ${esc(gen.title)} to folder">${icon('save', 14)}</button>`}
        <button class="icon-mini js-reuse" type="button" data-id="${esc(gen.id)}" title="Open in Studio" aria-label="Open in Studio">${icon('arrowUpRight', 14)}</button>
        <button class="icon-mini js-project" type="button" data-id="${esc(gen.id)}" title="${project ? 'Move to another project' : 'Save to project'}" aria-label="Save to project">${icon('folderPlus', 14)}</button>
        <button class="icon-mini js-del" type="button" data-id="${esc(gen.id)}" title="Delete take" aria-label="Delete take">${icon('trash', 14)}</button>
      </div>
    </div>`;
  }

  function paintList() {
    player.reset();
    const s = getState();
    const all = sortedGenerations(s);
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = all.filter((g) => {
      if (filter !== 'All' && g.kind !== filter) return false;
      if (!terms.length) return true;
      const project = g.projectId ? getProject(g.projectId) : null;
      const hay = `${g.title} ${g.text || ''} ${g.voiceName || ''} ${g.presetName || ''} ${project ? project.name : ''} ${g.kind}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });

    if (!all.length) {
      listEl.innerHTML = emptyState({
        iconName: 'clock',
        title: 'Nothing here yet.',
        text: `Every speech take and sound effect you generate is kept here ${isCloud() ? 'in your private cloud workspace' : 'on this machine'}. Start with a line in the Studio.`,
        action: `<a class="btn btn-dark btn-sm" href="#/studio">${icon('wave', 13)} Open the Studio</a>`,
      });
      return;
    }

    if (!filtered.length) {
      listEl.innerHTML = `<div class="panel empty-state">
        <span class="empty-icon">${icon('search', 22)}</span>
        <div class="empty-title">No takes match.</div>
        <div class="empty-text">Try a shorter search, or switch the filter back to All.</div>
        <button class="btn btn-ghost btn-sm" id="btnClearFilters" type="button">Clear filters</button>
      </div>`;
      return;
    }

    const groups = [];
    const byKey = new Map();
    filtered.forEach((gen) => {
      const key = dayKey(gen.createdAt);
      if (!byKey.has(key)) {
        const group = { key, items: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      byKey.get(key).items.push(gen);
    });

    const note = (filter !== 'All' || terms.length)
      ? `<p class="count-note" style="margin:0 4px 8px">Showing ${fmtInt(filtered.length)} of ${fmtInt(all.length)} takes</p>`
      : `<p class="count-note" style="margin:0 4px 8px">${fmtInt(all.length)} ${all.length === 1 ? 'take' : 'takes'} · newest first</p>`;

    listEl.innerHTML = `${note}
      <div class="history-wrap">
        ${groups.map((group) => `<section class="history-group">
          <div class="history-date">${esc(dayLabel(group.key))}</div>
          ${group.items.map(rowHtml).join('')}
        </section>`).join('')}
      </div>`;
  }

  function paint() {
    paintSummary();
    syncChips();
    paintList();
  }

  root.onclick = async (e) => {
    const chip = e.target.closest('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter;
      syncChips();
      paintList();
      return;
    }
    if (e.target.closest('#btnClearFilters')) {
      filter = 'All';
      query = '';
      searchEl.value = '';
      syncChips();
      paintList();
      return;
    }

    if (e.target.closest('#btnExportHistory')) {
      const s = getState();
      const all = sortedGenerations(s);
      if (!all.length) return;
      const payload = {
        app: 'Deepvoice',
        exportedAt: new Date().toISOString(),
        count: all.length,
        generations: all.map((g) => ({ ...g, projectName: g.projectId && getProject(g.projectId) ? getProject(g.projectId).name : null })),
      };
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(`deepvoice-history-${stamp}.json`, JSON.stringify(payload, null, 2));
      toast(`Exported ${all.length} ${all.length === 1 ? 'take' : 'takes'} as JSON.`, { kind: 'ok' });
      return;
    }

    if (e.target.closest('#btnClearHistory')) {
      const count = getState().generations.length;
      if (!count) return;
      const ok = await confirmDialog({
        title: 'Clear all history?',
        message: `All ${count} ${count === 1 ? 'take' : 'takes'} will be removed for good. Projects, custom voices and your usage total stay as they are.`,
        confirmLabel: 'Clear history',
      });
      if (!ok) return;
      player.reset();
      clearHistory();
      paint();
      toast('History cleared. Your projects are untouched.', { kind: 'ok' });
      return;
    }

    if (takeAudioAction(e, (id) => getState().generations.find((g) => g.id === id))) return;

    const playBtn = e.target.closest('.js-play');
    if (playBtn) {
      const gen = getState().generations.find((g) => g.id === playBtn.dataset.id);
      if (gen) { e.preventDefault(); player.toggle(playBtn, gen); }
      return;
    }

    const reuse = e.target.closest('.js-reuse');
    if (reuse) {
      const gen = getState().generations.find((g) => g.id === reuse.dataset.id);
      if (!gen) return;
      const mode = gen.kind === 'sfx' ? 'sound' : 'speech';
      try {
        sessionStorage.setItem('deepvoice.draft', JSON.stringify(
          gen.kind === 'sfx'
            ? { presetId: gen.presetId, params: gen.params, mode }
            : { text: gen.text, voiceId: gen.voiceId, mode }
        ));
      } catch {}
      player.reset();
      const target = mode === 'sound' ? '#/studio/sound' : '#/studio';
      if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
      return;
    }

    const projBtn = e.target.closest('.js-project');
    if (projBtn) {
      const gen = getState().generations.find((g) => g.id === projBtn.dataset.id);
      if (gen) openProjectPicker(gen, () => { paintList(); });
      return;
    }

    const delBtn = e.target.closest('.js-del');
    if (delBtn) {
      const gen = getState().generations.find((g) => g.id === delBtn.dataset.id);
      if (!gen) return;
      const ok = await confirmDialog({
        title: 'Delete this take?',
        message: `“${gen.title}” will be removed from History for good. Credits already spent stay counted in this cycle’s usage.`,
        confirmLabel: 'Delete take',
      });
      if (!ok) return;
      player.reset();
      deleteGeneration(gen.id);
      paint();
      toast('Take deleted.', { kind: 'ok' });
    }
  };

  searchEl.addEventListener('input', () => {
    query = searchEl.value;
    paintList();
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

  paint();

  return () => {
    player.reset();
    try { stopSpeech(); } catch {}
    document.removeEventListener('keydown', onKey);
  };
}
