/* Deepvoice — optional cloud mode (Supabase): anonymous sign-in, cloud workspace sync and neural TTS.
   Activated only when public/config.js contains a Supabase URL + anon key. No third-party JS libraries. */

const SESSION_KEY = 'deepvoice.cloud.session';
let session = null;
let authPromise = null;

export function cloudConfig() {
  const c = (typeof window !== 'undefined' && window.DEEPVOICE_CONFIG) || {};
  const url = String(c.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = String(c.supabaseAnonKey || '').trim();
  if (!url || !key || !/^https?:\/\//i.test(url)) return null;
  const fn = String(c.ttsFunction || 'tts').trim().replace(/^\/+/, '') || 'tts';
  return { url, key, ttsFunction: fn };
}

export function isCloud() {
  return !!cloudConfig();
}

/** fetch with a hard timeout so a dead network never leaves the UI on "Saving…". */
async function fetchT(url, opts = {}, ms = 12000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => { try { ctl.abort(); } catch {} }, ms);
  const ext = opts.signal;
  const onExtAbort = () => { try { ctl.abort(); } catch {} };
  if (ext) {
    if (ext.aborted) ctl.abort();
    else ext.addEventListener('abort', onExtAbort, { once: true });
  }
  try {
    return await fetch(url, { ...opts, signal: ctl.signal });
  } catch (e) {
    if (ext && ext.aborted) {
      const err = new Error('Aborted'); err.name = 'AbortError'; throw err;
    }
    if (e && e.name === 'AbortError') throw new Error('Request timed out — check your internet connection.');
    throw e;
  } finally {
    clearTimeout(timer);
    if (ext) { try { ext.removeEventListener('abort', onExtAbort); } catch {} }
  }
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || !s.access_token || !s.userId) return null;
    return s;
  } catch { return null; }
}

function storeSession(s) {
  session = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
  return s;
}

function persistAuth(data, prev = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = Number(data.expires_at) || (nowSec + Number(data.expires_in || 3600));
  const userId = (data.user && data.user.id) || prev.userId || null;
  if (!data.access_token || !userId) throw new Error('Supabase did not return a session.');
  return storeSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token || prev.refresh_token || null,
    expires_at: expiresAt,
    userId,
  });
}

async function readError(res) {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      detail = j.error_description || j.msg || j.message || j.error || j.hint || text;
    } catch { detail = text; }
  } catch {}
  detail = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (res.status === 401) {
    if (/invalid api key|no api key/i.test(detail)) return 'Supabase anon key looks wrong — check public/config.js.';
    return 'Supabase sign-in failed — check the anon key and that Anonymous sign-ins are enabled.';
  }
  if (/relation .*workspaces.* does not exist|schema cache|could not find the table/i.test(detail)) {
    return 'Cloud table missing — run supabase/schema.sql in the Supabase SQL editor.';
  }
  return detail || `Supabase request failed (${res.status})`;
}

/** Returns the anonymous Supabase session, creating (or refreshing) it when needed. */
export async function ensureSession(force = false) {
  const cfg = cloudConfig();
  if (!cfg) return null;
  if (!session) session = loadStoredSession();
  if (force && session) session.expires_at = 0;
  const nowSec = Math.floor(Date.now() / 1000);
  if (session && session.expires_at && session.expires_at - 45 > nowSec && !force) return session;
  if (authPromise) return authPromise;

  authPromise = (async () => {
    const prev = session;
    if (prev && prev.refresh_token) {
      try {
        const r = await fetchT(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: prev.refresh_token }),
        }, 10000);
        if (r.ok) {
          const data = await r.json();
          if (data && data.access_token) return persistAuth(data, prev);
        }
      } catch { /* fall through to a fresh anonymous sign-in */ }
    }
    let r;
    try {
      r = await fetchT(`${cfg.url}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }, 10000);
    } catch (e) {
      throw new Error('Could not reach Supabase — check your internet connection and the Project URL in config.js.');
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data || !data.access_token) {
      const msg = String(data.msg || data.error_description || data.error || data.message || `Sign-in failed (${r.status})`);
      if (/anonymous/i.test(msg)) {
        throw new Error('Anonymous sign-ins are disabled in Supabase. Enable Authentication → Sign In / Providers → Allow anonymous sign-ins, then reload.');
      }
      if (/invalid api key|no api key/i.test(msg)) throw new Error('Supabase anon key looks wrong — check public/config.js.');
      throw new Error(msg.slice(0, 200));
    }
    return persistAuth(data);
  })().finally(() => { authPromise = null; });
  return authPromise;
}

async function authedFetch(cfg, urlOrFn, opts = {}, retry = true) {
  const s = await ensureSession();
  const url = typeof urlOrFn === 'function' ? urlOrFn(s) : urlOrFn;
  const headers = {
    apikey: cfg.key,
    Authorization: `Bearer ${s.access_token}`,
    ...(opts.headers || {}),
  };
  const res = await fetchT(url, { ...opts, headers }, opts.timeout || 15000);
  if (res.status === 401 && retry) {
    await ensureSession(true);
    return authedFetch(cfg, urlOrFn, opts, false);
  }
  return res;
}

/* ------------------------------ Workspace REST --------------------------- */

function restPath(cfg, path) {
  return `${cfg.url}/rest/v1/${String(path).replace(/^\/+/, '')}`;
}

export async function cloudLoadWorkspace() {
  const cfg = cloudConfig();
  if (!cfg) return null;
  let res;
  try {
    res = await authedFetch(cfg, (s) => restPath(cfg, `workspaces?id=eq.${encodeURIComponent(s.userId)}&select=state,updated_at`), { method: 'GET', headers: { Accept: 'application/json' } });
  } catch (e) {
    throw new Error(e && e.message ? e.message : 'Could not reach Supabase — check your internet connection and config.js.');
  }
  if (!res.ok) throw new Error(await readError(res));
  const rows = await res.json().catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row && row.state && typeof row.state === 'object' ? row.state : null;
}

export async function cloudSaveWorkspace(state) {
  const cfg = cloudConfig();
  if (!cfg) return false;
  let res;
  try {
    const s = await ensureSession();
    res = await authedFetch(cfg, restPath(cfg, 'workspaces?on_conflict=id'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: s.userId, state, updated_at: new Date().toISOString() }),
    });
  } catch (e) {
    throw new Error(e && e.message ? e.message : 'Could not reach Supabase — check your internet connection and config.js.');
  }
  if (!res.ok) throw new Error(await readError(res));
  return true;
}

/* ------------------------------ Neural TTS ------------------------------- */

/** Calls the Supabase Edge Function that renders text to MP3. Returns a Blob. */
export async function cloudTts({ text, voice, ratePct = 0, pitchHz = 0, volumePct = 0, signal = null }) {
  const cfg = cloudConfig();
  if (!cfg) throw new Error('Cloud mode is not configured.');
  const url = `${cfg.url}/functions/v1/${cfg.ttsFunction}`;
  let res;
  try {
    res = await authedFetch(cfg, url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice, ratePct, pitchHz, volumePct }),
      signal,
      timeout: 40000,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    throw new Error('Could not reach the cloud voice function — check your connection and that the “tts” function is deployed.');
  }
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j.error || j.message || j.msg || '';
    } catch { try { detail = await res.text(); } catch {} }
    if (res.status === 404) detail = 'Cloud voice function was not found — deploy supabase/functions/tts and check config.js.';
    if (res.status === 401 || res.status === 403) detail = detail || 'Cloud voice function rejected the request — check that the “tts” function is deployed and the anon key is right.';
    if (res.status === 429) detail = detail || 'The free neural voice service is busy right now — try again in a moment.';
    throw new Error(String(detail || `Cloud voice request failed (${res.status})`).slice(0, 240));
  }
  const blob = await res.blob();
  if (!blob || blob.size < 200) throw new Error('Cloud voice function returned empty audio.');
  return blob;
}

/** Small non-secret status helper for the Settings page. */
export async function cloudStatus() {
  const cfg = cloudConfig();
  if (!cfg) return null;
  try {
    const s = await ensureSession();
    return { ok: true, url: cfg.url, userId: s.userId, ttsFunction: cfg.ttsFunction };
  } catch (e) {
    return { ok: false, url: cfg.url, userId: null, ttsFunction: cfg.ttsFunction, error: e && e.message ? e.message : 'Cloud sign-in failed.' };
  }
}

export function forgetCloudSession() {
  session = null;
  try { localStorage.removeItem(SESSION_KEY); } catch {}
}
