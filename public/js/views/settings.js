/* Deepvoice — Settings: profile, appearance, studio defaults, usage, data, about. */

import {
  getState, setTheme, setReducedMotion, updateProfile, updateSettings, resetUsage,
  loadDemo, eraseAll, exportState, importState, remaining, getCloudError,
} from '../store.js';
import { resolveVoices } from '../voices.js';
import { isCloud, cloudConfig, cloudStatus } from '../cloud.js';
import { getAudioInfo, openAudioFolder } from '../audio.js';
import { logoSvg } from '../icons.js';
import {
  icon, esc, fmtInt, fmtDate, toast, confirmDialog, downloadFile, openShortcuts, initials, $,
} from '../ui.js';

function rerender() {
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function paintRange(el) {
  if (!el) return;
  const min = Number(el.min);
  const max = Number(el.max);
  const v = Number(el.value);
  el.style.setProperty('--fill', `${((v - min) / Math.max(0.0001, max - min)) * 100}%`);
}

function themePreview(kind) {
  return `<span class="theme-preview ${kind}" aria-hidden="true">
    <span class="tp-side"></span>
    <span class="tp-line a"></span>
    <span class="tp-line b"></span>
    <span class="tp-line c"></span>
    <span class="tp-block"></span>
  </span>`;
}

export function renderSettings(root) {
  const s = getState();
  const voices = resolveVoices(s.customVoices);
  const selectedVoice = voices.find((v) => v.id === s.settings.defaultVoiceId) || voices[0];
  const pct = Math.min(100, Math.round((s.usage.used / s.usage.limit) * 100));
  const isPaper = s.settings.theme === 'paper';
  const speedPct = Math.round(Number(s.settings.speed) * 100);
  const cloud = isCloud();
  const cfg = cloudConfig();
  const ttsFn = (cfg && cfg.ttsFunction) || 'tts';

  root.innerHTML = `
  <div class="page-head">
    <div class="page-head-row">
      <div>
        <p class="eyebrow">Account</p>
        <h1 class="page-title">Settings</h1>
        <p class="page-sub">${cloud
          ? 'Make the studio feel like yours. Profile, appearance, defaults, usage, cloud sync and backups.'
          : 'Make the studio feel like yours. Profile, appearance, defaults, usage and backups — all stored locally on this machine.'}</p>
      </div>
    </div>
  </div>

  <div class="settings-wrap">
    <section class="panel settings-section" aria-labelledby="setHProfile">
      <div class="settings-head">
        <h2 id="setHProfile">Profile</h2>
        <p>${cloud
          ? 'How the studio addresses you. In cloud mode this profile is saved with your private Supabase workspace.'
          : 'How the studio addresses you. Nothing here leaves this machine — it only labels this local workspace.'}</p>
      </div>
      <div class="settings-body">
        <div class="profile-row">
          <span class="profile-avatar" id="setAvatar">${esc(initials(s.profile.name))}</span>
          <div>
            <div id="setProfileName" style="font-size:15px;font-weight:650;letter-spacing:-.015em">${esc(s.profile.name)}</div>
            <div class="profile-meta">Studio plan · ${cloud ? 'cloud workspace' : 'local workspace'} · since ${esc(fmtDate(s.createdAt))}</div>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Display name</div>
            <div class="setting-hint">Used for the greeting on Home and for the avatar initials.</div>
          </div>
          <div class="setting-control">
            <input class="input input-name" id="setName" type="text" maxlength="60" value="${esc(s.profile.name)}" autocomplete="off" spellcheck="false" aria-label="Display name">
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Email</div>
            <div class="setting-hint">Just a label for your own records. Deepvoice never emails you.</div>
          </div>
          <div class="setting-control">
            <input class="input input-name" id="setEmail" type="email" maxlength="120" value="${esc(s.profile.email)}" autocomplete="off" spellcheck="false" aria-label="Email">
          </div>
        </div>
      </div>
    </section>

    <section class="panel settings-section" aria-labelledby="setHLook">
      <div class="settings-head">
        <h2 id="setHLook">Appearance</h2>
        <p>Two strictly monochrome moods. Paper is a warm gallery off-white; Ink is a dark room with the lights turned low.</p>
      </div>
      <div class="settings-body">
        <div class="setting-row stack">
          <div>
            <div class="setting-label">Theme</div>
            <div class="setting-hint">Switch any time — the half-moon button in the top bar does the same thing.</div>
          </div>
          <div class="theme-cards" role="group" aria-label="Theme">
            <button class="theme-card ${isPaper ? 'is-active' : ''}" type="button" data-theme-set="paper" aria-pressed="${isPaper}">
              ${themePreview('paper')}
              <span class="theme-card-label">Paper ${icon('check', 14, 'check')}</span>
            </button>
            <button class="theme-card ${!isPaper ? 'is-active' : ''}" type="button" data-theme-set="ink" aria-pressed="${!isPaper}">
              ${themePreview('ink')}
              <span class="theme-card-label">Ink ${icon('check', 14, 'check')}</span>
            </button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Reduce motion</div>
            <div class="setting-hint">Calms page transitions, the rotating hero orbit and pulsing waveforms.</div>
          </div>
          <div class="setting-control">
            <label class="switch"><input type="checkbox" id="setMotion" ${s.settings.reduceMotion ? 'checked' : ''} aria-label="Reduce motion"><span class="track"></span></label>
          </div>
        </div>
      </div>
    </section>

    <section class="panel settings-section" aria-labelledby="setHStudio">
      <div class="settings-head">
        <h2 id="setHStudio">Studio defaults</h2>
        <p>The starting point every time you open the Studio or replay a take from a list.</p>
      </div>
      <div class="settings-body">
        <div class="setting-row">
          <div>
            <div class="setting-label">Default voice</div>
            <div class="setting-hint">Pre-selected in the Studio whenever no other voice is carried over.</div>
          </div>
          <div class="setting-control">
            <select class="select" id="setVoice" aria-label="Default voice">
              ${voices.map((v) => `<option value="${esc(v.id)}"${selectedVoice && v.id === selectedVoice.id ? ' selected' : ''}>${esc(v.name)} — ${esc(v.tagline)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Preview speed</div>
            <div class="setting-hint">Playback pace for takes replayed from Home, History and Projects.</div>
          </div>
          <div class="setting-control" style="width:240px;max-width:100%">
            <input type="range" id="setSpeed" min="60" max="150" step="5" value="${speedPct}" aria-label="Preview speed" style="flex:1">
            <output class="mono" id="setSpeedOut" style="font-size:11px;color:var(--muted);min-width:44px;text-align:right">${Number(s.settings.speed).toFixed(2)}×</output>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Auto-play new takes</div>
            <div class="setting-hint">Start playing a speech take the moment it is generated in the Studio.</div>
          </div>
          <div class="setting-control">
            <label class="switch"><input type="checkbox" id="setAutoPlay" ${s.settings.autoPlay ? 'checked' : ''} aria-label="Auto-play new takes"><span class="track"></span></label>
          </div>
        </div>
      </div>
    </section>

    <section class="panel settings-section" aria-labelledby="setHUsage">
      <div class="settings-head">
        <h2 id="setHUsage">Plan &amp; usage</h2>
        <p>Deepvoice is free to run here. The character allowance is a gentle budget so you can see how much you have made this cycle.</p>
      </div>
      <div class="settings-body">
        <div class="usage-settings">
          <div class="usage-settings-top">
            <div><b>${fmtInt(s.usage.used)}</b> <span>/ ${fmtInt(s.usage.limit)} characters</span></div>
            <span>${pct}% used · ${fmtInt(remaining())} left</span>
          </div>
          <div class="usage-bar"><i style="width:${pct}%"></i></div>
          <p class="usage-settings-note">Cycle started ${esc(fmtDate(s.usage.cycleStart))}. Speech takes cost one credit per character; sound effects cost about forty credits per second. Resetting is instant and local.</p>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Reset cycle usage</div>
            <div class="setting-hint">Sets the counter back to zero. Takes, projects and voices are not touched.</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnResetUsage" type="button" ${s.usage.used === 0 ? 'disabled' : ''}>${icon('rotate', 13)} Reset usage</button>
          </div>
        </div>
      </div>
    </section>

    ${cloud ? `<section class="panel settings-section" aria-labelledby="setHCloud">
      <div class="settings-head">
        <h2 id="setHCloud">Cloud sync &amp; neural voices</h2>
        <p>Deepvoice is running in cloud mode through Supabase. Your workspace is saved to a private anonymous account in your Supabase project and mirrored in this browser, so it comes back when you reopen the site on this browser.</p>
      </div>
      <div class="settings-body">
        <div class="setting-row">
          <div>
            <div class="setting-label">Cloud status</div>
            <div class="setting-hint" id="cloudStatusLine">Checking your Supabase connection…</div>
          </div>
          <div class="setting-control"><span class="tag" id="cloudStatusTag">Checking…</span></div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Neural voice function</div>
            <div class="setting-hint">Speech takes are rendered to MP3 by the Supabase Edge Function <code>${esc(ttsFn)}</code> — 300+ neural voices across English accents, Hindi and 70+ languages. No API key needed on the visitor side.</div>
          </div>
        </div>
      </div>
    </section>` : ''}

    <section class="panel settings-section" aria-labelledby="setHData">
      <div class="settings-head">
        <h2 id="setHData">Data &amp; backups</h2>
        <p>${cloud
          ? 'Your workspace is stored in your Supabase row (and mirrored in this browser). Export a JSON copy whenever you like.'
          : 'Your workspace lives in a single JSON file inside this project folder, and the server keeps rolling backups of recent saves. Export a copy whenever you like.'}</p>
      </div>
      <div class="settings-body">
        <div class="setting-row">
          <div>
            <div class="setting-label">MP3 voice folder</div>
            <div class="setting-hint" id="audioFolderHint">${cloud
              ? 'In cloud mode, “Save to folder” opens your browser’s Save dialog (or downloads to the Downloads folder): <code id="audioFolderPath">Downloads / Save dialog</code>'
              : 'Takes saved with “Save to folder” are copied here as real MP3 files: <code id="audioFolderPath">Music\\Deepvoice</code>'}</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnOpenAudioFolder" type="button">${icon('folderOpen', 13)} ${cloud ? 'How saving works' : 'Open folder'}</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Export backup</div>
            <div class="setting-hint">Download profile, settings, takes, projects and custom voices as one JSON file.</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnExport" type="button">${icon('download', 13)} Export JSON</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Import backup</div>
            <div class="setting-hint">Replace this workspace with a Deepvoice backup file you exported earlier.</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnImport" type="button">${icon('upload', 13)} Import JSON</button>
            <input type="file" id="importFile" accept="application/json,.json" hidden>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Load demo workspace</div>
            <div class="setting-hint">Restore the starter profile, three projects and six sample takes. Custom voices are cleared; theme and name stay.</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnDemo" type="button">${icon('sparkles', 13)} Load demo</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">Erase everything</div>
            <div class="setting-hint">Clears takes, projects, favourites and custom voices, and resets usage. Name, theme and defaults stay.</div>
          </div>
          <div class="setting-control">
            <button class="btn btn-ghost btn-sm" id="btnErase" type="button">${icon('trash', 13)} Erase all data</button>
          </div>
        </div>
      </div>
    </section>

    <section class="panel about-card" aria-label="About Deepvoice">
      <div class="about-brand">
        <span class="about-mark" style="background:transparent;border-color:transparent;color:var(--ink)">${logoSvg(38)}</span>
        <div>
          <div class="about-name">Deepvoice</div>
          <div class="about-version">Version 1.2 · Online + offline voice studio · 300+ neural voices · MP3 export · black &amp; white</div>
        </div>
      </div>
      <div class="about-links">
        <button class="text-btn js-shortcuts" type="button">${icon('keyboard', 14)} Keyboard shortcuts</button>
        <a class="text-btn" href="#/voices">${icon('mic', 14)} Voices</a>
        <a class="text-btn" href="#/studio">${icon('wave', 14)} Open Studio</a>
      </div>
    </section>

    <div class="local-note" style="margin-top:0"><i></i> ${cloud ? 'Cloud mode — workspace synced to your private Supabase account' : 'Everything on this page is stored on this machine only'}</div>
  </div>`;

  const nameEl = $('#setName', root);
  const emailEl = $('#setEmail', root);
  const speedEl = $('#setSpeed', root);
  paintRange(speedEl);

  getAudioInfo().then((info) => {
    if (!info) return;
    const pathEl = $('#audioFolderPath', root);
    if (pathEl) pathEl.textContent = info.cloud ? (info.folderLabel || 'Downloads / Save dialog') : (info.folder || info.folderLabel || 'Music\\Deepvoice');
    if (info.cloud) return;
    if (info.engine && !info.engine.ffmpeg) {
      const hint = $('#audioFolderHint', root);
      if (hint) hint.textContent = 'ffmpeg was not found on this PC — install it (winget install Gyan.FFmpeg) to render MP3 takes.';
    }
  });

  if (cloud) {
    cloudStatus().then((st) => {
      const line = $('#cloudStatusLine', root);
      const tag = $('#cloudStatusTag', root);
      if (!st) return;
      if (st.ok) {
        if (tag) tag.textContent = 'Connected';
        if (line) line.textContent = `Signed in with a private anonymous account · workspace ID ${String(st.userId).slice(0, 8)}… · changes sync automatically.`;
      } else {
        if (tag) tag.textContent = 'Needs attention';
        if (line) line.textContent = st.error || getCloudError() || 'Cloud connection failed — changes are kept in this browser.';
      }
    });
  }

  root.onclick = async (e) => {
    const themeBtn = e.target.closest('[data-theme-set]');
    if (themeBtn) {
      const next = themeBtn.dataset.themeSet === 'ink' ? 'ink' : 'paper';
      if (next === getState().settings.theme) return;
      setTheme(next);
      root.querySelectorAll('[data-theme-set]').forEach((b) => {
        const on = b.dataset.themeSet === next;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      toast(next === 'ink' ? 'Switched to Ink — lights low.' : 'Switched to Paper — warm and bright.', { kind: 'ok', timeout: 2000 });
      return;
    }

    if (e.target.closest('.js-shortcuts')) {
      openShortcuts();
      return;
    }

    if (e.target.closest('#btnOpenAudioFolder')) {
      if (cloud) {
        toast('In cloud mode, “Save to folder” opens your browser’s Save dialog — or downloads the MP3 to your Downloads folder.', { kind: 'ok', timeout: 5200 });
        return;
      }
      try {
        const res = await openAudioFolder();
        if (res && res.opened === false) toast('Could not open File Explorer.', { kind: 'warn' });
        else toast(`Opened ${(res && res.folderLabel) || 'Music\\Deepvoice'} in File Explorer.`, { kind: 'ok' });
      } catch (err) {
        toast('Could not open the folder: ' + (err && err.message ? err.message : 'unknown error'), { kind: 'warn' });
      }
      return;
    }

    if (e.target.closest('#btnResetUsage')) {
      if (getState().usage.used === 0) return;
      resetUsage();
      rerender();
      toast('Usage reset — you have the full allowance again.', { kind: 'ok' });
      return;
    }

    if (e.target.closest('#btnExport')) {
      const stamp = new Date().toISOString().slice(0, 10);
      downloadFile(`deepvoice-backup-${stamp}.json`, exportState());
      toast('Backup exported as JSON.', { kind: 'ok' });
      return;
    }

    if (e.target.closest('#btnImport')) {
      const fileEl = $('#importFile', root);
      if (fileEl) fileEl.click();
      return;
    }

    if (e.target.closest('#btnDemo')) {
      const ok = await confirmDialog({
        title: 'Load the demo workspace?',
        message: 'Your current takes, projects, favourites and custom voices will be replaced with the starter workspace: profile Aarav, three projects and six sample takes. Your theme and name stay.',
        confirmLabel: 'Load demo',
      });
      if (!ok) return;
      loadDemo();
      rerender();
      toast('Demo workspace restored. Six takes are ready in History.', { kind: 'ok' });
      return;
    }

    if (e.target.closest('#btnErase')) {
      const ok = await confirmDialog({
        title: 'Erase all data?',
        message: 'All takes, projects, favourites and custom voices will be removed from this workspace, and usage resets to zero. This cannot be undone — export a backup first if you might want them back.',
        confirmLabel: 'Erase everything',
      });
      if (!ok) return;
      eraseAll();
      rerender();
      toast('Workspace cleared. A clean page.', { kind: 'ok' });
    }
  };

  root.oninput = (e) => {
    if (e.target.id === 'setSpeed') {
      const v = Number(e.target.value) / 100;
      paintRange(e.target);
      const out = $('#setSpeedOut', root);
      if (out) out.textContent = `${v.toFixed(2)}×`;
    }
  };

  root.onchange = async (e) => {
    const t = e.target;

    if (t.id === 'setName' || t.id === 'setEmail') {
      const before = getState().profile;
      if (t.id === 'setName' && nameEl.value.trim() === before.name && emailEl.value.trim() === before.email) {
        nameEl.value = before.name;
        return;
      }
      updateProfile({ name: nameEl.value, email: emailEl.value });
      const st = getState();
      nameEl.value = st.profile.name;
      emailEl.value = st.profile.email;
      const pn = $('#setProfileName', root);
      if (pn) pn.textContent = st.profile.name;
      const av = $('#setAvatar', root);
      if (av) av.textContent = initials(st.profile.name);
      toast('Profile saved.', { kind: 'ok', timeout: 1800 });
      return;
    }

    if (t.id === 'setMotion') {
      setReducedMotion(t.checked);
      toast(t.checked ? 'Reduced motion is on.' : 'Full motion restored.', { kind: 'ok', timeout: 1800 });
      return;
    }

    if (t.id === 'setVoice') {
      updateSettings({ defaultVoiceId: t.value });
      const v = resolveVoices(getState().customVoices).find((x) => x.id === t.value);
      toast(`Default voice set to ${v ? v.name : 'voice'}.`, { kind: 'ok', timeout: 1800 });
      return;
    }

    if (t.id === 'setSpeed') {
      const v = Number(t.value) / 100;
      updateSettings({ speed: v });
      const out = $('#setSpeedOut', root);
      if (out) out.textContent = `${Number(getState().settings.speed).toFixed(2)}×`;
      toast(`Preview speed set to ${v.toFixed(2)}×.`, { kind: 'ok', timeout: 1800 });
      return;
    }

    if (t.id === 'setAutoPlay') {
      updateSettings({ autoPlay: t.checked });
      toast(t.checked ? 'New takes will play automatically.' : 'New takes will wait for you to press play.', { kind: 'ok', timeout: 1800 });
      return;
    }

    if (t.id === 'importFile') {
      const file = t.files && t.files[0];
      t.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        let parsed;
        try { parsed = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
        importState(parsed);
        rerender();
        toast('Backup imported — welcome back.', { kind: 'ok' });
      } catch (err) {
        toast(err && err.message ? err.message : 'Could not import that file.', { kind: 'warn' });
      }
    }
  };

  return () => {};
}
