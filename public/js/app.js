/* Deepvoice — application entry: boot, shell chrome, account menu, command palette, shortcuts. */

import {
  initStore, getState, subscribe, setTheme, flushSave, exportState, remaining,
} from './store.js';
import { resolveVoices, onVoicesChanged } from './voices.js';
import { isCloud, cloudConfig } from './cloud.js';
import { initRouter, navigate } from './router.js';
import {
  icon, esc, fmtInt, initials, toast, openPalette, openShortcuts, openModal,
  downloadFile, $,
} from './ui.js';

const THEME_META = { paper: '#f1efe9', ink: '#0a0a09' };

let appliedTheme = null;
let appliedMotion = null;
let bellSeen = false;

/* ------------------------------- shell sync ------------------------------- */

function syncVisuals(s) {
  if (s.settings.theme !== appliedTheme) {
    appliedTheme = s.settings.theme;
    document.documentElement.dataset.theme = appliedTheme;
    const meta = document.getElementById('metaTheme');
    if (meta) meta.setAttribute('content', THEME_META[appliedTheme] || THEME_META.paper);
  }
  const reduced = !!s.settings.reduceMotion;
  if (reduced !== appliedMotion) {
    appliedMotion = reduced;
    if (reduced) document.documentElement.dataset.motion = 'reduced';
    else document.documentElement.removeAttribute('data-motion');
  }
}

function syncShell() {
  const s = getState();
  if (!s) return;
  syncVisuals(s);
  const voices = resolveVoices(s.customVoices);
  const pct = Math.min(100, Math.round((s.usage.used / s.usage.limit) * 100));

  const bar = $('#usageBar');
  if (bar) bar.style.width = `${pct}%`;
  const pctEl = $('#usagePct');
  if (pctEl) pctEl.textContent = `${pct}%`;
  const used = $('#usageUsed');
  if (used) used.textContent = fmtInt(s.usage.used);
  const limit = $('#usageLimit');
  if (limit) limit.textContent = fmtInt(s.usage.limit);
  const left = $('#creditsLeft');
  if (left) left.textContent = `${fmtInt(remaining())} left`;
  const vc = $('#navVoiceCount');
  if (vc) vc.textContent = String(voices.length);
  const pc = $('#navProjectCount');
  if (pc) pc.textContent = String(s.projects.length);

  const ini = initials(s.profile.name);
  const ua = $('#userAvatar');
  if (ua) ua.textContent = ini;
  const un = $('#userName');
  if (un) un.textContent = s.profile.name;
  const ba = $('#btnAvatar');
  if (ba) ba.textContent = ini;
  const wm = $('#workspaceBtn .workspace-mark');
  if (wm) wm.textContent = (String(s.profile.name || 'P').trim()[0] || 'P').toUpperCase();
  const ws = $('#workspaceBtn .workspace-sub');
  if (ws) ws.textContent = isCloud() ? 'Cloud workspace' : 'Local workspace';
  const up = $('#userPlan');
  if (up) up.textContent = isCloud() ? 'Studio · Cloud' : 'Studio · Local';

  const bellDot = $('#btnBell .bell-dot');
  if (bellDot) bellDot.style.display = bellSeen || pct < 80 ? 'none' : '';
}

function wireSaveStatus() {
  const line = $('#syncLine');
  const cloud = isCloud();
  const label = line && line.querySelector('span');
  if (label) label.textContent = cloud ? 'Saved to your cloud workspace' : 'All changes saved locally';
  window.addEventListener('deepvoice:save', (e) => {
    if (!line) return;
    const status = e.detail && e.detail.status;
    const detail = (e.detail && e.detail.detail) || '';
    line.classList.toggle('is-saving', status === 'saving');
    line.classList.toggle('is-error', status === 'error');
    if (label) {
      if (cloud) {
        label.textContent =
          status === 'saving' ? 'Saving to your cloud workspace…' :
          status === 'error' ? 'Kept in this browser only — cloud sync failed' :
          'Saved to your cloud workspace';
      } else {
        label.textContent =
          status === 'saving' ? 'Saving to this machine…' :
          status === 'error' ? 'Saved in browser only — server not reached' :
          'All changes saved locally';
      }
    }
    if (status === 'error' && detail) line.title = detail;
    else line.removeAttribute('title');
  });
}

/* --------------------------------- actions -------------------------------- */

function toggleTheme() {
  const s = getState();
  const next = s.settings.theme === 'ink' ? 'paper' : 'ink';
  setTheme(next);
  toast(next === 'ink' ? 'Ink theme on — lights low.' : 'Paper theme on — warm and bright.', { kind: 'ok', timeout: 1800 });
}

function exportBackup() {
  const stamp = new Date().toISOString().slice(0, 10);
  downloadFile(`deepvoice-backup-${stamp}.json`, exportState());
  toast('Backup exported as JSON.', { kind: 'ok' });
}

function useVoiceInStudio(voiceId) {
  try { sessionStorage.setItem('deepvoice.draft', JSON.stringify({ text: '', voiceId, mode: 'speech' })); } catch {}
  navigate('#/studio');
}

function closeSidebar() {
  const app = $('#app');
  if (app) app.classList.remove('sidebar-open');
}

/* ---------------------------------- modals -------------------------------- */

function openAccountModal() {
  const s = getState();
  const pct = Math.min(100, Math.round((s.usage.used / s.usage.limit) * 100));
  openModal({
    title: s.profile.name,
    subtitle: `${s.profile.email || 'No email set'} · Studio plan · ${isCloud() ? 'cloud workspace' : 'local workspace'}`,
    body: `
      <div class="profile-row" style="padding:0 0 4px">
        <span class="profile-avatar">${esc(initials(s.profile.name))}</span>
        <div>
          <div style="font-size:15px;font-weight:650;letter-spacing:-.015em">${esc(s.profile.name)}</div>
          <div class="profile-meta">${fmtInt(s.generations.length)} takes · ${fmtInt(s.projects.length)} projects · member since ${esc(new Date(s.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }))}</div>
        </div>
      </div>
      <div class="usage-settings" style="padding:0 0 4px">
        <div class="usage-settings-top">
          <div><b>${fmtInt(s.usage.used)}</b> <span>/ ${fmtInt(s.usage.limit)} characters used</span></div>
          <span>${pct}% · ${fmtInt(remaining())} left</span>
        </div>
        <div class="usage-bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="pick-list">
        <button class="pick-item" type="button" data-go="#/settings">${icon('sliders', 16)}<span class="pick-item-text"><span class="pick-item-name">Profile &amp; settings</span><span class="pick-item-meta">Name, theme, studio defaults, backups</span></span>${icon('chevronRight', 15)}</button>
        <button class="pick-item" type="button" data-act="export">${icon('download', 16)}<span class="pick-item-text"><span class="pick-item-name">Export backup</span><span class="pick-item-meta">Download the whole workspace as JSON</span></span>${icon('chevronRight', 15)}</button>
        <button class="pick-item" type="button" data-act="shortcuts">${icon('keyboard', 16)}<span class="pick-item-text"><span class="pick-item-name">Keyboard shortcuts</span><span class="pick-item-meta">Press ? anywhere to open this list</span></span>${icon('chevronRight', 15)}</button>
      </div>`,
    actions: [{ label: 'Close' }],
    onMount(modal, close) {
      modal.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]');
        if (go) { close(); navigate(go.dataset.go); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const kind = act.dataset.act;
        close();
        if (kind === 'export') exportBackup();
        if (kind === 'shortcuts') setTimeout(openShortcuts, 20);
      });
    },
  });
}

function openWorkspaceModal() {
  const s = getState();
  const active = s.ui.activeProjectId ? s.projects.find((p) => p.id === s.ui.activeProjectId) : null;
  const cloud = isCloud();
  const cfg = cloudConfig();
  openModal({
    title: 'Personal studio',
    subtitle: cloud
      ? 'One private cloud workspace synced through Supabase (anonymous account), mirrored in this browser.'
      : 'One local workspace on this machine. Scripts, takes, projects and voices are saved to the Deepvoice data folder.',
    body: `
      <div class="pick-list">
        ${cloud
          ? `<div class="modal-note">${icon('lock', 14)}<span>Cloud workspace: your takes, projects and custom voices sync to your own row in Supabase, protected by row-level security. Neural voices render through the Supabase Edge Function <code>${esc((cfg && cfg.ttsFunction) || 'tts')}</code>.</span></div>`
          : `<div class="modal-note">${icon('lock', 14)}<span>Private by default: no account, no cloud sync, no uploads. Your workspace lives in the server’s data file, with browser storage as a mirror.</span></div>`}
        <button class="pick-item" type="button" data-go="#/projects">${icon('folder', 16)}<span class="pick-item-text"><span class="pick-item-name">Projects</span><span class="pick-item-meta">${fmtInt(s.projects.length)} projects${active ? ' · active: ' + esc(active.name) : ' · no active project'}</span></span>${icon('chevronRight', 15)}</button>
        <button class="pick-item" type="button" data-go="#/settings">${icon('sliders', 16)}<span class="pick-item-text"><span class="pick-item-name">Workspace settings</span><span class="pick-item-meta">Profile, theme, defaults &amp; backups</span></span>${icon('chevronRight', 15)}</button>
        <button class="pick-item" type="button" data-act="export">${icon('download', 16)}<span class="pick-item-text"><span class="pick-item-name">Export backup</span><span class="pick-item-meta">Snapshot this workspace as JSON</span></span>${icon('chevronRight', 15)}</button>
        <button class="pick-item" type="button" data-act="shortcuts">${icon('keyboard', 16)}<span class="pick-item-text"><span class="pick-item-name">Keyboard shortcuts</span><span class="pick-item-meta">Every key the studio listens for</span></span>${icon('chevronRight', 15)}</button>
      </div>`,
    actions: [{ label: 'Done', kind: 'primary' }],
    onMount(modal, close) {
      modal.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]');
        if (go) { close(); navigate(go.dataset.go); return; }
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const kind = act.dataset.act;
        close();
        if (kind === 'export') exportBackup();
        if (kind === 'shortcuts') setTimeout(openShortcuts, 20);
      });
    },
  });
}

function openNotifications() {
  bellSeen = true;
  syncShell();
  const s = getState();
  const pct = Math.round((s.usage.used / s.usage.limit) * 100);
  const items = [];
  if (s.generations.length) {
    items.push({ icon: 'wave', title: `${s.generations.length} ${s.generations.length === 1 ? 'take is' : 'takes are'} ready in History`, text: 'Replay a take, file it into a project, or open it back up in the Studio.', go: '#/history' });
  } else {
    items.push({ icon: 'wave', title: 'The studio is quiet', text: 'Generate your first take and it will show up here, on Home and in History.', go: '#/studio' });
  }
  if (pct >= 80) {
    items.push({ icon: 'info', title: `${pct}% of this cycle used`, text: `${fmtInt(remaining())} characters left. Reset usage any time from Settings — it is instant and local.`, go: '#/settings' });
  } else {
    items.push({ icon: 'info', title: `${fmtInt(remaining())} characters left this cycle`, text: `You have used ${fmtInt(s.usage.used)} of ${fmtInt(s.usage.limit)}. Usage resets whenever you like in Settings.`, go: '#/settings' });
  }
  items.push({ icon: 'keyboard', title: 'Work faster with the keyboard', text: 'Press Ctrl K for the command palette and ? for every shortcut.', act: 'shortcuts' });
  const body = `<div class="pick-list">${items.map((it, i) => `<button class="pick-item" type="button" data-idx="${i}">${icon(it.icon, 16)}<span class="pick-item-text"><span class="pick-item-name">${esc(it.title)}</span><span class="pick-item-meta" style="font-family:var(--font-ui);font-size:10.5px;letter-spacing:0;text-transform:none;line-height:1.45;white-space:normal">${esc(it.text)}</span></span>${icon('chevronRight', 15)}</button>`).join('')}</div>`;
  openModal({
    title: 'Notifications',
    subtitle: isCloud() ? 'Helpful nudges from your cloud workspace.' : 'Helpful nudges from your local workspace.',
    body,
    actions: [{ label: 'Close' }],
    onMount(modal, close) {
      modal.addEventListener('click', (e) => {
        const b = e.target.closest('[data-idx]');
        if (!b) return;
        const it = items[Number(b.dataset.idx)];
        close();
        if (!it) return;
        if (it.go) navigate(it.go);
        if (it.act === 'shortcuts') setTimeout(openShortcuts, 20);
      });
    },
  });
}

/* ------------------------------ command palette --------------------------- */

function paletteItems() {
  const s = getState();
  const voices = resolveVoices(s.customVoices);
  const items = [];
  const pages = [
    ['home', 'Home', 'home', 'Dashboard, recent takes, usage overview'],
    ['studio', 'Studio — Text to speech', 'wave', 'Generate speech from a script'],
    ['studio/sound', 'Studio — Sound effects', 'sound', 'Synthesize textures, hits and chimes as WAV'],
    ['voices', 'Voices', 'mic', 'Voice library and custom voices'],
    ['projects', 'Projects', 'folder', 'Project folders and their takes'],
    ['history', 'History', 'clock', 'Every take you have kept'],
    ['settings', 'Settings', 'sliders', 'Profile, appearance, defaults, backups'],
  ];
  pages.forEach(([path, label, ic, hint]) => {
    items.push({
      group: 'Pages', icon: ic, label, hint: 'Go', keywords: `${hint} ${path}`,
      action: () => navigate('#/' + path),
    });
  });

  items.push({ group: 'Actions', icon: 'sparkles', label: 'New speech generation', hint: 'Studio', keywords: 'tts write create speak text', action: () => navigate('#/studio') });
  items.push({ group: 'Actions', icon: 'sound', label: 'Design a sound effect', hint: 'Studio', keywords: 'sfx wav synth texture preset', action: () => navigate('#/studio/sound') });
  items.push({
    group: 'Actions', icon: 'plus', label: 'Create a project', hint: 'Projects', keywords: 'folder new', action: () => {
      const open = () => window.dispatchEvent(new CustomEvent('deepvoice:new-project'));
      if (location.hash.startsWith('#/projects')) open();
      else { navigate('#/projects'); setTimeout(open, 160); }
    },
  });
  items.push({
    group: 'Actions', icon: 'plus', label: 'Create a custom voice', hint: 'Voices', keywords: 'new mic character pitch', action: () => {
      const open = () => window.dispatchEvent(new CustomEvent('deepvoice:new-voice'));
      if (location.hash.startsWith('#/voices')) open();
      else { navigate('#/voices'); setTimeout(open, 160); }
    },
  });
  const nextTheme = s.settings.theme === 'ink' ? 'paper' : 'ink';
  items.push({ group: 'Actions', icon: nextTheme === 'ink' ? 'moon' : 'sun', label: `Switch to ${nextTheme === 'ink' ? 'Ink' : 'Paper'} theme`, hint: 'Appearance', keywords: 'theme dark light monochrome colours', action: toggleTheme });
  items.push({ group: 'Actions', icon: 'download', label: 'Export backup', hint: 'JSON', keywords: 'save download data snapshot', action: exportBackup });
  items.push({ group: 'Actions', icon: 'keyboard', label: 'Keyboard shortcuts', hint: '?', keywords: 'keys help bindings', action: openShortcuts });

  voices.forEach((v) => {
    items.push({
      group: 'Voices', icon: 'mic', label: `Use ${v.name} in the Studio`, hint: v.tagline, keywords: `${v.name} ${v.tagline} ${v.accent} ${(v.tags || []).join(' ')} voice`,
      action: () => useVoiceInStudio(v.id),
    });
  });
  s.projects.forEach((p) => {
    const count = s.generations.filter((g) => g.projectId === p.id).length;
    items.push({
      group: 'Projects', icon: 'folder', label: p.name, hint: `${count} ${count === 1 ? 'take' : 'takes'}`, keywords: `project ${p.description || ''}`,
      action: () => navigate('#/projects/' + encodeURIComponent(p.id)),
    });
  });
  return items;
}

function openSearch() {
  openPalette({ items: paletteItems(), placeholder: 'Search pages, voices, projects and actions…' });
}

/* ----------------------------------- shell -------------------------------- */

function wireShell() {
  const sidebarToggle = $('#btnSidebar');
  if (sidebarToggle) sidebarToggle.addEventListener('click', () => {
    const app = $('#app');
    if (app) app.classList.toggle('sidebar-open');
  });
  const scrim = $('#sidebarScrim');
  if (scrim) scrim.addEventListener('click', closeSidebar);
  document.querySelectorAll('.sidebar a[href^="#/"]').forEach((a) => a.addEventListener('click', closeSidebar));

  const bind = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('click', fn); };
  bind('#btnTheme', toggleTheme);
  bind('#btnSearch', openSearch);
  bind('#btnBell', openNotifications);
  bind('#btnAvatar', openAccountModal);
  bind('#userRow', openAccountModal);
  bind('#workspaceBtn', openWorkspaceModal);
  bind('#navShortcuts', openShortcuts);

  const newGen = document.querySelector('.new-gen');
  if (newGen) newGen.addEventListener('click', () => {
    if (location.hash.startsWith('#/studio/sound')) navigate('#/studio');
    else if (location.hash.startsWith('#/studio')) {
      const ta = $('#scriptInput');
      if (ta) ta.focus();
    }
  });
}

function bindGlobalKeys() {
  document.addEventListener('keydown', (e) => {
    const key = e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const mod = e.ctrlKey || e.metaKey;

    if (mod && key === 'k') {
      e.preventDefault();
      openSearch();
      return;
    }

    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

    if (e.altKey && !mod && !typing && /^[1-6]$/.test(e.key)) {
      e.preventDefault();
      const routes = ['home', 'studio', 'voices', 'projects', 'history', 'settings'];
      navigate('#/' + routes[Number(e.key) - 1]);
      return;
    }
    if (typing) return;
    if (document.querySelector('.modal-overlay, .palette-overlay')) return;
    if (mod || e.altKey) return;

    if (e.key === '?') {
      e.preventDefault();
      openShortcuts();
      return;
    }
    if (key === 'n') {
      e.preventDefault();
      if (location.hash.startsWith('#/studio/sound')) {
        navigate('#/studio');
      } else if (location.hash.startsWith('#/studio')) {
        const ta = $('#scriptInput');
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      } else {
        navigate('#/studio');
        // The route renders asynchronously on hashchange; focus the script once it exists.
        setTimeout(() => {
          const ta = $('#scriptInput');
          if (ta && location.hash.startsWith('#/studio')) ta.focus();
        }, 140);
      }
      return;
    }
    if (e.key === 'Escape') closeSidebar();
  });
}

/* ----------------------------------- boot --------------------------------- */

async function boot() {
  const bootEl = $('#boot');
  const appEl = $('#app');
  try {
    await initStore();
  } catch (err) {
    console.error('Deepvoice: failed to start', err);
    const line = document.querySelector('.boot-line');
    if (line) line.textContent = 'Could not load the workspace — refresh to try again';
    return;
  }

  wireSaveStatus();
  syncShell();
  subscribe(() => syncShell());
  onVoicesChanged(() => syncShell());

  if (appEl) appEl.hidden = false;
  wireShell();
  bindGlobalKeys();
  initRouter();

  requestAnimationFrame(() => {
    if (bootEl) bootEl.classList.add('is-done');
    setTimeout(() => { try { if (bootEl) bootEl.remove(); } catch {} }, 700);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { try { flushSave(); } catch {} }
  });
  window.addEventListener('beforeunload', () => { try { flushSave(); } catch {} });
  document.documentElement.dataset.ready = '1';
}

boot();
