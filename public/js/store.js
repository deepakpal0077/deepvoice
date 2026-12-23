/* Deepvoice — local-first store: state, seed data, persistence, actions. */

import { isCloud, cloudLoadWorkspace, cloudSaveWorkspace } from './cloud.js';

const LS_KEY = 'deepvoice.state.v1';
const THEME_KEY = 'deepvoice.theme';
const MOTION_KEY = 'deepvoice.motion';
const VERSION = 1;
const DAY = 86400000;

const DEFAULT_PROFILE = { name: 'Aarav', email: 'aarav@deepvoice.local' };
const DEFAULT_SETTINGS = {
  theme: 'paper',
  defaultVoiceId: 'aarav',
  speed: 1,
  autoPlay: true,
  reduceMotion: false,
};

function isoAgo(mins) {
  return new Date(Date.now() - mins * 60000).toISOString();
}

function makeGen({ id, kind = 'tts', title, text = '', voiceId = null, voiceName = null, presetId = null, presetName = null, seconds = 0, credits = null, minsAgo = 0, projectId = null, params = null }) {
  return {
    id,
    kind,
    title,
    text,
    voiceId,
    voiceName,
    presetId,
    presetName,
    model: 'Deepvoice v2',
    seconds,
    chars: text ? text.length : 0,
    credits: credits == null ? (text ? text.length : 0) : credits,
    createdAt: isoAgo(minsAgo),
    projectId,
    params,
    audio: null,
  };
}

export function seedState() {
  const now = new Date().toISOString();
  const generations = [
    makeGen({
      id: 'g-aurora', title: 'Aurora — brand film narration', minsAgo: 42, seconds: 34, projectId: 'p-aurora',
      voiceId: 'aarav', voiceName: 'Aarav',
      text: 'Some places are not found on a map. They are remembered in the quiet between words — in the hum of a night train, in the light that stays on a kitchen table. Aurora is a film about the distances we carry, and the ones we choose to close.',
    }),
    makeGen({
      id: 'g-monsoon', kind: 'sfx', title: 'Monsoon window — room tone', minsAgo: 190, seconds: 4,
      presetId: 'air', presetName: 'Vinyl air', credits: 160,
      params: { duration: 4, tone: 0.42, motion: 0.6 },
    }),
    makeGen({
      id: 'g-night', title: 'Night drive — podcast intro', minsAgo: 1540, seconds: 24, projectId: 'p-quiet',
      voiceId: 'mira', voiceName: 'Mira',
      text: 'It is two in the morning, and the city has finally stopped performing. Tonight we drive with the windows down and talk about the sounds we never noticed before.',
    }),
    makeGen({
      id: 'g-impact', kind: 'sfx', title: 'Deep impact — teaser hit', minsAgo: 2880, seconds: 2.2,
      presetId: 'impact', presetName: 'Deep impact', credits: 90,
      params: { duration: 2.2, tone: 0.32, motion: 0.7 },
    }),
    makeGen({
      id: 'g-walkthrough', title: 'Product walkthrough — opening', minsAgo: 4320, seconds: 17,
      voiceId: 'noor', voiceName: 'Noor',
      text: 'Welcome to Deepvoice. In the next two minutes we will write a script, choose a voice, and shape a take you can keep — all without leaving this machine.',
    }),
    makeGen({
      id: 'g-chime', kind: 'sfx', title: 'Glass chime — notification', minsAgo: 5800, seconds: 3.6,
      presetId: 'chime', presetName: 'Glass chime', credits: 144,
      params: { duration: 3.6, tone: 0.62, motion: 0.5 },
    }),
  ];

  return {
    version: VERSION,
    createdAt: now,
    updatedAt: now,
    profile: { ...DEFAULT_PROFILE },
    settings: { ...DEFAULT_SETTINGS },
    usage: { used: 3420, limit: 10000, cycleStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString() },
    generations,
    projects: [
      { id: 'p-aurora', name: 'Aurora — brand film', description: 'A 60-second monochrome film for a slow-travel brand.', createdAt: isoAgo(12 * 1440), updatedAt: isoAgo(42) },
      { id: 'p-quiet', name: 'The Quiet Hour — podcast', description: 'A late-night interview series about sound and silence.', createdAt: isoAgo(9 * 1440), updatedAt: isoAgo(1540) },
      { id: 'p-monsoon', name: 'Monsoon — sound pack', description: 'Six textures for rain, rooms and distant thunder.', createdAt: isoAgo(5 * 1440), updatedAt: isoAgo(2880) },
    ],
    favorites: ['mira', 'kabir', 'anaya'],
    customVoices: [],
    ui: { activeProjectId: null },
  };
}

function freshState() {
  const now = new Date().toISOString();
  return {
    version: VERSION,
    createdAt: now,
    updatedAt: now,
    profile: { ...DEFAULT_PROFILE },
    settings: { ...DEFAULT_SETTINGS },
    usage: { used: 0, limit: 10000, cycleStart: now },
    generations: [],
    projects: [],
    favorites: [],
    customVoices: [],
    ui: { activeProjectId: null },
  };
}

function str(v, fallback = '') {
  return typeof v === 'string' ? v : fallback;
}
function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalize(input) {
  const src = input && typeof input === 'object' ? input : {};
  const base = freshState();
  const settings = { ...base.settings, ...(src.settings && typeof src.settings === 'object' ? src.settings : {}) };
  settings.theme = settings.theme === 'ink' ? 'ink' : 'paper';
  settings.speed = Math.min(1.5, Math.max(0.6, num(settings.speed, 1)));
  settings.defaultVoiceId = str(settings.defaultVoiceId, 'aarav');
  settings.autoPlay = settings.autoPlay !== false;
  settings.reduceMotion = !!settings.reduceMotion;

  const usageSrc = src.usage && typeof src.usage === 'object' ? src.usage : {};
  const usage = {
    used: Math.max(0, num(usageSrc.used, 0)),
    limit: Math.max(1, num(usageSrc.limit, 10000)),
    cycleStart: str(usageSrc.cycleStart, base.usage.cycleStart),
  };

  const generations = (Array.isArray(src.generations) ? src.generations : [])
    .filter((g) => g && typeof g === 'object' && typeof g.id === 'string')
    .slice(0, 600)
    .map((g) => ({
      id: g.id,
      kind: g.kind === 'sfx' ? 'sfx' : 'tts',
      title: str(g.title, 'Untitled take').slice(0, 160),
      text: str(g.text).slice(0, 8000),
      voiceId: str(g.voiceId) || null,
      voiceName: str(g.voiceName) || null,
      presetId: str(g.presetId) || null,
      presetName: str(g.presetName) || null,
      model: str(g.model, 'Deepvoice v2'),
      seconds: Math.max(0, num(g.seconds, 0)),
      chars: Math.max(0, num(g.chars, 0)),
      credits: Math.max(0, num(g.credits, 0)),
      createdAt: str(g.createdAt, new Date().toISOString()),
      projectId: str(g.projectId) || null,
      params: g.params && typeof g.params === 'object' ? g.params : null,
      audio: g.audio && typeof g.audio === 'object'
        ? {
            engine: str(g.audio.engine).slice(0, 80),
            engineVoice: str(g.audio.engineVoice).slice(0, 40),
            duration: Math.max(0, num(g.audio.duration, 0)),
            size: Math.max(0, num(g.audio.size, 0)),
            format: 'mp3',
          }
        : null,
    }));

  const projects = (Array.isArray(src.projects) ? src.projects : [])
    .filter((p) => p && typeof p === 'object' && typeof p.id === 'string')
    .slice(0, 120)
    .map((p) => ({
      id: p.id,
      name: str(p.name, 'Untitled project').slice(0, 120),
      description: str(p.description).slice(0, 400),
      createdAt: str(p.createdAt, new Date().toISOString()),
      updatedAt: str(p.updatedAt, str(p.createdAt, new Date().toISOString())),
    }));

  const customVoices = (Array.isArray(src.customVoices) ? src.customVoices : [])
    .filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && typeof v.name === 'string')
    .slice(0, 40)
    .map((v) => {
      const pitch = Math.min(1.6, Math.max(0.5, num(v.pitch, 1)));
      const accent = str(v.accent, 'en-IN');
      const lang = str(v.language, accent.split('-')[0] || 'en');
      return {
        id: v.id,
        name: v.name.slice(0, 60),
        tagline: str(v.tagline, 'Custom studio voice').slice(0, 80),
        desc: str(v.desc, 'A voice you designed in this studio.').slice(0, 300),
        accent,
        accentLabel: str(v.accentLabel, 'Custom').slice(0, 40),
        langLabel: str(v.langLabel, accent).slice(0, 60),
        language: lang.slice(0, 8),
        langName: str(v.langName, lang === 'hi' ? 'Hindi' : 'English').slice(0, 40),
        gender: ['Female', 'Male'].includes(v.gender) ? v.gender : (pitch < 1.02 ? 'Male' : 'Female'),
        glyph: str(v.glyph, v.name[0] || 'V').slice(0, 1).toUpperCase(),
        variant: ['bars', 'rings', 'grid'].includes(v.variant) ? v.variant : 'rings',
        tags: Array.isArray(v.tags) ? v.tags.filter((t) => typeof t === 'string').slice(0, 4) : ['Custom'],
        styles: Array.isArray(v.styles) ? v.styles.filter((t) => typeof t === 'string').slice(0, 3) : ['conversational'],
        pitch,
        rate: Math.min(1.5, Math.max(0.6, num(v.rate, 1))),
        engine: str(v.engine, pitch < 1.02 ? 'Ravi' : 'Heera').slice(0, 20),
        hints: Array.isArray(v.hints) ? v.hints.filter((h) => typeof h === 'string').slice(0, 5) : [],
        sample: str(v.sample, 'This is how I sound.'),
        source: 'custom',
      };
    });

  const profile = {
    name: str(src.profile && src.profile.name, DEFAULT_PROFILE.name).slice(0, 60) || DEFAULT_PROFILE.name,
    email: str(src.profile && src.profile.email, DEFAULT_PROFILE.email).slice(0, 120),
  };

  const favorites = Array.isArray(src.favorites) ? [...new Set(src.favorites.filter((f) => typeof f === 'string'))].slice(0, 80) : [];
  const activeProjectId = src.ui && typeof src.ui.activeProjectId === 'string' && projects.some((p) => p.id === src.ui.activeProjectId)
    ? src.ui.activeProjectId
    : null;

  return {
    version: VERSION,
    createdAt: str(src.createdAt, base.createdAt),
    updatedAt: str(src.updatedAt, base.updatedAt),
    profile,
    settings,
    usage,
    generations,
    projects,
    favorites,
    customVoices,
    ui: { activeProjectId },
  };
}

/* --------------------------------- state -------------------------------- */

let state = null;
let saveTimer = null;
const listeners = new Set();

function readLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return normalize(parsed);
  } catch {
    return null;
  }
}

function writeLocal() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    localStorage.setItem(THEME_KEY, state.settings.theme);
    localStorage.setItem(MOTION_KEY, state.settings.reduceMotion ? 'reduced' : 'full');
  } catch (e) {
    console.warn('Deepvoice: could not write local state', e);
  }
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) {
    try { fn(state); } catch (e) { console.error(e); }
  }
}

function saveStatus(status, detail = '') {
  try {
    window.dispatchEvent(new CustomEvent('deepvoice:save', { detail: { status, detail } }));
  } catch {}
}

export async function flushSave() {
  if (!state) return;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  const snapshot = state;
  saveStatus('saving');
  if (isCloud()) {
    try {
      await cloudSaveWorkspace(snapshot);
      cloudError = null;
      saveStatus('saved', 'cloud');
    } catch (e) {
      cloudError = e && e.message ? e.message : 'Cloud save failed.';
      console.warn('Deepvoice: cloud save failed — kept in this browser.', e);
      saveStatus('error', cloudError);
    }
    return;
  }
  try {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    saveStatus('saved');
  } catch (e) {
    console.warn('Deepvoice: server save failed — kept locally.', e);
    saveStatus('error', e.message);
  }
}

function scheduleSave(delay = 650) {
  saveStatus('saving');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { flushSave(); }, delay);
}

function commit(mutator) {
  mutator(state);
  state.updatedAt = new Date().toISOString();
  writeLocal();
  emit();
  scheduleSave();
}

let cloudError = null;
export function getCloudError() {
  return cloudError;
}

export async function initStore() {
  if (isCloud()) {
    let cloudState = null;
    cloudError = null;
    try {
      cloudState = await cloudLoadWorkspace();
    } catch (e) {
      cloudError = e && e.message ? e.message : 'Cloud sync unavailable.';
      console.warn('Deepvoice: cloud load failed — using this browser only.', e);
    }
    const local = readLocal();
    state = normalize(cloudState || local || seedState());
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'ink' || savedTheme === 'paper') state.settings.theme = savedTheme;
      const savedMotion = localStorage.getItem(MOTION_KEY);
      if (savedMotion === 'reduced') state.settings.reduceMotion = true;
    } catch {}
    if (!cloudState && !cloudError) scheduleSave(80);
    return state;
  }
  let serverState = null;
  let serverReachable = false;
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.ok) {
      serverReachable = true;
      const body = await res.json();
      serverState = body.state || null;
    }
  } catch {
    serverReachable = false;
  }
  const local = readLocal();
  const hadServerState = !!serverState;
  const hadLocalState = !!local;
  state = normalize(serverState || local || seedState());

  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'ink' || savedTheme === 'paper') state.settings.theme = savedTheme;
    const savedMotion = localStorage.getItem(MOTION_KEY);
    if (savedMotion === 'reduced') state.settings.reduceMotion = true;
  } catch {}

  if (!hadServerState) {
    // First run (or a fresh data folder): persist the starter workspace.
    scheduleSave(80);
  }
  return state;
}

/* -------------------------------- helpers ------------------------------- */

export function remaining() {
  return Math.max(0, state.usage.limit - state.usage.used);
}
export function canAfford(cost) {
  return state.usage.used + Math.max(0, cost) <= state.usage.limit;
}
export function getProject(id) {
  return state.projects.find((p) => p.id === id) || null;
}

/* -------------------------------- actions ------------------------------- */

export function setTheme(theme) {
  const next = theme === 'ink' ? 'ink' : 'paper';
  if (state.settings.theme === next) return;
  commit((s) => { s.settings.theme = next; });
}

export function setReducedMotion(on) {
  commit((s) => { s.settings.reduceMotion = !!on; });
}

export function updateProfile(patch) {
  commit((s) => {
    if (typeof patch.name === 'string') s.profile.name = patch.name.trim().slice(0, 60) || DEFAULT_PROFILE.name;
    if (typeof patch.email === 'string') s.profile.email = patch.email.trim().slice(0, 120);
  });
}

export function updateSettings(patch) {
  commit((s) => {
    if (patch.defaultVoiceId !== undefined) s.settings.defaultVoiceId = String(patch.defaultVoiceId);
    if (patch.speed !== undefined) s.settings.speed = Math.min(1.5, Math.max(0.6, Number(patch.speed) || 1));
    if (patch.autoPlay !== undefined) s.settings.autoPlay = !!patch.autoPlay;
  });
}

export function addGeneration(data) {
  const gen = {
    id: 'g-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    kind: data.kind === 'sfx' ? 'sfx' : 'tts',
    title: String(data.title || 'Untitled take').slice(0, 160),
    text: String(data.text || '').slice(0, 8000),
    voiceId: data.voiceId || null,
    voiceName: data.voiceName || null,
    presetId: data.presetId || null,
    presetName: data.presetName || null,
    model: data.model || 'Deepvoice v2',
    seconds: Math.max(0, Number(data.seconds) || 0),
    chars: Math.max(0, Number(data.chars) || 0),
    credits: Math.max(0, Number(data.credits) || 0),
    createdAt: new Date().toISOString(),
    projectId: data.projectId || null,
    params: data.params || null,
    audio: data.audio || null,
  };
  commit((s) => {
    s.generations.unshift(gen);
    s.generations = s.generations.slice(0, 600);
    s.usage.used = Math.min(s.usage.limit, s.usage.used + gen.credits);
    if (gen.projectId) {
      const project = s.projects.find((p) => p.id === gen.projectId);
      if (project) project.updatedAt = gen.createdAt;
    }
  });
  return gen;
}

export function updateGeneration(id, patch) {
  commit((s) => {
    const gen = s.generations.find((g) => g.id === id);
    if (!gen) return;
    if (patch.projectId !== undefined) gen.projectId = patch.projectId || null;
    if (patch.title !== undefined) gen.title = String(patch.title).slice(0, 160);
    if (patch.seconds !== undefined) gen.seconds = Math.max(0, Number(patch.seconds) || 0);
    if (patch.audio !== undefined) gen.audio = patch.audio || null;
  });
}

export function deleteGeneration(id) {
  commit((s) => { s.generations = s.generations.filter((g) => g.id !== id); });
}

export function clearHistory() {
  commit((s) => { s.generations = []; });
}

export function addProject({ name, description = '' }) {
  const project = {
    id: 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
    name: String(name || 'Untitled project').trim().slice(0, 120) || 'Untitled project',
    description: String(description || '').slice(0, 400),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  commit((s) => { s.projects.unshift(project); });
  return project;
}

export function renameProject(id, name, description) {
  commit((s) => {
    const project = s.projects.find((p) => p.id === id);
    if (!project) return;
    project.name = String(name || project.name).trim().slice(0, 120) || project.name;
    if (description !== undefined) project.description = String(description).slice(0, 400);
    project.updatedAt = new Date().toISOString();
  });
}

export function duplicateProject(id) {
  const src = getProject(id);
  if (!src) return null;
  const project = {
    ...src,
    id: 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
    name: src.name + ' copy',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  commit((s) => { s.projects.unshift(project); });
  return project;
}

export function deleteProject(id) {
  commit((s) => {
    s.projects = s.projects.filter((p) => p.id !== id);
    for (const gen of s.generations) if (gen.projectId === id) gen.projectId = null;
    if (s.ui.activeProjectId === id) s.ui.activeProjectId = null;
  });
}

export function setActiveProject(id) {
  commit((s) => { s.ui.activeProjectId = id || null; });
}

export function toggleFavorite(voiceId) {
  let added = false;
  commit((s) => {
    if (s.favorites.includes(voiceId)) {
      s.favorites = s.favorites.filter((f) => f !== voiceId);
    } else {
      s.favorites.push(voiceId);
      added = true;
    }
  });
  return added;
}

export function addCustomVoice(voice) {
  commit((s) => { s.customVoices.unshift(voice); });
  return voice;
}

export function deleteCustomVoice(id) {
  commit((s) => {
    s.customVoices = s.customVoices.filter((v) => v.id !== id);
    s.favorites = s.favorites.filter((f) => f !== id);
    if (s.settings.defaultVoiceId === id) s.settings.defaultVoiceId = 'aarav';
  });
}

export function resetUsage() {
  commit((s) => { s.usage.used = 0; });
}

export function loadDemo() {
  const demo = seedState();
  commit((s) => {
    s.profile = { ...s.profile };
    s.settings = { ...s.settings };
    s.createdAt = demo.createdAt;
    s.usage = demo.usage;
    s.generations = demo.generations;
    s.projects = demo.projects;
    s.favorites = demo.favorites;
    s.customVoices = [];
    s.ui = { activeProjectId: null };
  });
}

export function eraseAll() {
  const empty = freshState();
  commit((s) => {
    s.usage = empty.usage;
    s.generations = [];
    s.projects = [];
    s.favorites = [];
    s.customVoices = [];
    s.ui = { activeProjectId: null };
  });
}

export function exportState() {
  return JSON.stringify(state, null, 2);
}

export function importState(obj) {
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.generations) || !Array.isArray(obj.projects)) {
    throw new Error('This file is not a Deepvoice backup.');
  }
  const next = normalize(obj);
  state = next;
  state.updatedAt = new Date().toISOString();
  writeLocal();
  emit();
  scheduleSave(0);
  return state;
}

export function ensureDraftKey() {
  return 'deepvoice.draft';
}
