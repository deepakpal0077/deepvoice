/* Deepvoice — voice library: 10 curated studio voices + 300+ neural catalog voices,
   custom voices and browser system voices. */

import { CATALOG } from './voice-catalog.js';

const IN_META = {
  language: 'en', langName: 'English', langLabel: 'English (India)', accentLabel: 'Indian',
};

export const CURATED = [
  {
    id: 'aarav', name: 'Aarav', tagline: 'Warm narrator', accent: 'en-IN', glyph: 'A', variant: 'bars',
    gender: 'Male', styles: ['narration', 'storytelling'], ...IN_META,
    desc: 'A grounded Indian English voice with a slow, deliberate cadence. Made for brand films and long-form narration.',
    tags: ['Narration', 'Warm'], pitch: 0.92, rate: 0.96, engine: 'Ravi', hints: ['Google UK English Male', 'Microsoft Ravi', 'Microsoft Prabhat'],
    sample: 'Some places are not found on a map. They are remembered in the quiet between words.',
  },
  {
    id: 'mira', name: 'Mira', tagline: 'Calm conversational', accent: 'en-IN', glyph: 'M', variant: 'rings',
    gender: 'Female', styles: ['conversational', 'calm'], ...IN_META,
    desc: 'Close-mic intimacy with a patient, unforced rhythm. A natural fit for explainers and support flows.',
    tags: ['Conversational', 'Calm'], pitch: 1.06, rate: 1.0, engine: 'Heera', hints: ['Google UK English Female', 'Microsoft Heera', 'Microsoft Neerja'],
    sample: 'Take a breath. We have time — let us walk through it together, one step at a time.',
  },
  {
    id: 'kabir', name: 'Kabir', tagline: 'Deep documentary', accent: 'en-IN', glyph: 'K', variant: 'grid',
    gender: 'Male', styles: ['narration', 'storytelling'], ...IN_META,
    desc: 'Low, unhurried and cinematic. Reads like a camera slowly pushing into a wide landscape.',
    tags: ['Documentary', 'Cinematic'], pitch: 0.78, rate: 0.9, engine: 'Ravi', hints: ['Microsoft Ravi', 'Google UK English Male'],
    sample: 'The ocean does not hurry, and yet it shapes the entire coast.',
  },
  {
    id: 'noor', name: 'Noor', tagline: 'Bright assistant', accent: 'en-IN', glyph: 'N', variant: 'bars',
    gender: 'Female', styles: ['conversational', 'commercial'], ...IN_META,
    desc: 'Crisp, friendly and efficient. Built for product walkthroughs, onboarding and everyday assistance.',
    tags: ['Assistant', 'Friendly'], pitch: 1.16, rate: 1.06, engine: 'Heera', hints: ['Microsoft Neerja', 'Google UK English Female'],
    sample: 'Here is what I found. Three options, and one clear recommendation.',
  },
  {
    id: 'ishaan', name: 'Ishaan', tagline: 'Cinematic trailer', accent: 'en-IN', glyph: 'I', variant: 'rings',
    gender: 'Male', styles: ['character', 'narration'], ...IN_META,
    desc: 'A slow-burn trailer voice. Pauses in the right places, lands the last word like a door closing.',
    tags: ['Trailer', 'Dramatic'], pitch: 0.84, rate: 0.86, engine: 'Ravi', hints: ['Microsoft Ravi', 'Google UK English Male'],
    sample: 'In a world of noise, one signal remains.',
  },
  {
    id: 'tara', name: 'Tara', tagline: 'Soft storyteller', accent: 'en-IN', glyph: 'T', variant: 'grid',
    gender: 'Female', styles: ['storytelling', 'calm'], ...IN_META,
    desc: 'A gentle, slightly breathy voice for fiction, meditations and anything that needs room to breathe.',
    tags: ['Storytelling', 'Gentle'], pitch: 1.1, rate: 0.92, engine: 'Heera', hints: ['Google UK English Female', 'Microsoft Heera'],
    sample: 'Once, in a town with no clocks, a girl kept time by the sound of the trains.',
  },
  {
    id: 'dev', name: 'Dev', tagline: 'Energetic host', accent: 'en-IN', glyph: 'D', variant: 'bars',
    gender: 'Male', styles: ['commercial', 'conversational'], ...IN_META,
    desc: 'Fast, bright and ready for the next segment. Perfect for promos, reels and show opens.',
    tags: ['Promo', 'Energetic'], pitch: 1.0, rate: 1.13, engine: 'Ravi', hints: ['Microsoft Prabhat', 'Google UK English Male'],
    sample: 'Welcome back to the show — and today, the story is a strange one.',
  },
  {
    id: 'anaya', name: 'Anaya', tagline: 'Gentle guide', accent: 'en-IN', glyph: 'A', variant: 'rings',
    gender: 'Female', styles: ['calm', 'conversational'], ...IN_META,
    desc: 'A soft-spoken guide for wellness, breathing and slow product moments. Never rushes.',
    tags: ['Wellness', 'Calm'], pitch: 1.08, rate: 0.9, engine: 'Heera', hints: ['Microsoft Heera', 'Google UK English Female'],
    sample: 'Let your shoulders drop. Nothing needs solving in this moment.',
  },
  {
    id: 'rohan', name: 'Rohan', tagline: 'Crisp explainer', accent: 'en-IN', glyph: 'R', variant: 'grid',
    gender: 'Male', styles: ['narration', 'conversational'], ...IN_META,
    desc: 'Clear, neutral and structured. Leads with the answer, then shows the work.',
    tags: ['Explainer', 'Clear'], pitch: 0.98, rate: 1.02, engine: 'Ravi', hints: ['Microsoft Prabhat', 'Google UK English Male'],
    sample: 'First, the result. Then, exactly how we got there.',
  },
  {
    id: 'zoya', name: 'Zoya', tagline: 'Playful character', accent: 'en-IN', glyph: 'Z', variant: 'bars',
    gender: 'Female', styles: ['character', 'commercial'], ...IN_META,
    desc: 'A brighter, animated read with a wink. Good for characters, kids and anything with a pulse.',
    tags: ['Character', 'Playful'], pitch: 1.24, rate: 1.1, engine: 'Heera', hints: ['Microsoft Neerja', 'Google UK English Female'],
    sample: 'Okay, okay, okay — wait until you hear this part.',
  },
];

/* Custom-voice accent choices (used by the "Create a voice" form). */
export const ACCENT_OPTIONS = [
  { code: 'en-IN', label: 'English (India) · Indian', accentLabel: 'Indian', language: 'en', langName: 'English' },
  { code: 'en-GB', label: 'English (UK) · British', accentLabel: 'British', language: 'en', langName: 'English' },
  { code: 'en-US', label: 'English (US) · American', accentLabel: 'American', language: 'en', langName: 'English' },
  { code: 'en-AU', label: 'English (Australia) · Australian', accentLabel: 'Australian', language: 'en', langName: 'English' },
  { code: 'en-CA', label: 'English (Canada) · Canadian', accentLabel: 'Canadian', language: 'en', langName: 'English' },
  { code: 'en-IE', label: 'English (Ireland) · Irish', accentLabel: 'Irish', language: 'en', langName: 'English' },
  { code: 'en-NZ', label: 'English (New Zealand) · Kiwi', accentLabel: 'New Zealand', language: 'en', langName: 'English' },
  { code: 'en-ZA', label: 'English (South Africa) · South African', accentLabel: 'South African', language: 'en', langName: 'English' },
  { code: 'en-SG', label: 'English (Singapore) · Singaporean', accentLabel: 'Singaporean', language: 'en', langName: 'English' },
  { code: 'en-NG', label: 'English (Nigeria) · Nigerian', accentLabel: 'Nigerian', language: 'en', langName: 'English' },
  { code: 'en-KE', label: 'English (Kenya) · Kenyan', accentLabel: 'Kenyan', language: 'en', langName: 'English' },
  { code: 'hi-IN', label: 'Hindi (India)', accentLabel: 'Hindi', language: 'hi', langName: 'Hindi' },
];

export const STYLE_OPTIONS = [
  { id: 'conversational', label: 'Conversational' },
  { id: 'narration', label: 'Narration' },
  { id: 'storytelling', label: 'Storytelling' },
  { id: 'character', label: 'Character' },
  { id: 'calm', label: 'Calm' },
  { id: 'commercial', label: 'Commercial' },
  { id: 'news', label: 'News' },
];

export const EN_ACCENT_ORDER = [
  'Indian', 'British', 'American', 'Australian', 'Canadian', 'Irish', 'New Zealand',
  'South African', 'Singaporean', 'Hong Kong', 'Kenyan', 'Nigerian', 'Filipino', 'Tanzanian',
];

let systemCache = [];
let systemLoaded = false;
const voiceListeners = new Set();

function readSystemVoices() {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const list = window.speechSynthesis.getVoices() || [];
    return list.filter((v) => /^en(-|_|$)/i.test(v.lang || ''));
  } catch {
    return [];
  }
}

function refreshSystem() {
  const raw = readSystemVoices();
  if (!raw.length) return false;
  systemCache = raw.map((v, i) => {
    const lang = (v.lang || 'en').replace('_', '-');
    const clean = (v.name || 'System voice').replace(/\s*\(.*?\)\s*/g, ' ').trim();
    return {
      id: `sys-${i}`,
      name: clean,
      tagline: 'Browser voice',
      accent: lang,
      accentLabel: 'Browser',
      langLabel: lang,
      language: lang.split('-')[0].toLowerCase(),
      langName: 'Browser',
      gender: 'Auto',
      glyph: (clean.match(/[A-Za-z]/) || ['S'])[0].toUpperCase(),
      variant: i % 3 === 0 ? 'rings' : i % 3 === 1 ? 'bars' : 'grid',
      desc: 'Rendered by your browser on this machine. Nothing is uploaded anywhere.',
      tags: ['System', lang],
      styles: ['conversational'],
      pitch: 1, rate: 1, hints: [v.name], systemName: v.name, source: 'system',
      sample: 'The quick brown fox jumps over the lazy dog, then pauses for effect.',
    };
  });
  systemLoaded = true;
  voiceListeners.forEach((fn) => { try { fn(); } catch {} });
  return true;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshSystem();
  try { window.speechSynthesis.addEventListener('voiceschanged', refreshSystem); } catch {}
}

export function onVoicesChanged(fn) {
  voiceListeners.add(fn);
  return () => voiceListeners.delete(fn);
}

/* --------------------------- cloud voice mapping -------------------------- */

const CLOUD_EDGE_MAP = {
  'en-IN': ['en-IN-PrabhatNeural', 'en-IN-NeerjaNeural'],
  'en-GB': ['en-GB-RyanNeural', 'en-GB-SoniaNeural'],
  'en-US': ['en-US-AndrewNeural', 'en-US-AvaNeural'],
  'en-AU': ['en-AU-WilliamMultilingualNeural', 'en-AU-NatashaNeural'],
  'en-CA': ['en-CA-LiamNeural', 'en-CA-ClaraNeural'],
  'en-IE': ['en-IE-ConnorNeural', 'en-IE-EmilyNeural'],
  'en-NZ': ['en-NZ-MitchellNeural', 'en-NZ-MollyNeural'],
  'en-ZA': ['en-ZA-LukeNeural', 'en-ZA-LeahNeural'],
  'en-SG': ['en-SG-WayneNeural', 'en-SG-LunaNeural'],
  'en-HK': ['en-HK-SamNeural', 'en-HK-YanNeural'],
  'en-KE': ['en-KE-ChilembaNeural', 'en-KE-AsiliaNeural'],
  'en-NG': ['en-NG-AbeoNeural', 'en-NG-EzinneNeural'],
  'en-PH': ['en-PH-JamesNeural', 'en-PH-RosaNeural'],
  'en-TZ': ['en-TZ-ElimuNeural', 'en-TZ-ImaniNeural'],
  'hi-IN': ['hi-IN-MadhurNeural', 'hi-IN-SwaraNeural'],
};

/** Edge neural ShortName for any voice — catalog voices use theirs, curated/custom/system map by accent + gender. */
export function cloudVoiceFor(voice) {
  if (voice && typeof voice.edge === 'string' && /^[a-z]{2,3}-[A-Za-z]{2,4}(?:-[A-Za-z]+)?-[A-Za-z0-9]+Neural$/.test(voice.edge)) {
    return voice.edge;
  }
  const map = CLOUD_EDGE_MAP[(voice && voice.accent) || 'en-IN'] || CLOUD_EDGE_MAP['en-IN'];
  const hint = `${(voice && voice.gender) || ''} ${(voice && voice.engine) || ''} ${(voice && voice.name) || ''}`.toLowerCase();
  const female = /female|woman|heera|zira/.test(hint);
  return female ? map[1] : map[0];
}

/* --------------------------------- catalog -------------------------------- */

const STUDIO = [...CURATED.map((v) => ({ ...v, source: 'studio' })), ...CATALOG.map((v) => ({ ...v, source: 'neural' }))];

export function resolveVoices(custom = []) {
  if (!systemLoaded) refreshSystem();
  const seen = new Set(CURATED.map((v) => v.name.toLowerCase()));
  const customClean = (custom || []).map((v) => ({ ...v, source: 'custom' }));
  customClean.forEach((v) => seen.add(v.name.toLowerCase()));
  const systems = systemCache.filter((v) => !seen.has(v.name.toLowerCase()));
  return [...STUDIO, ...customClean, ...systems];
}

export function getVoice(id, custom = []) {
  const all = resolveVoices(custom);
  return all.find((v) => v.id === id) || all[0];
}

export function pickSystemVoice(voice) {
  try {
    if (!voice || typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;
    if (voice.systemName) {
      const exact = voices.find((v) => v.name === voice.systemName);
      if (exact) return exact;
    }
    for (const hint of voice.hints || []) {
      const found = voices.find((v) => v.name && v.name.includes(hint));
      if (found) return found;
    }
    const lang = (voice.accent || 'en').toLowerCase();
    return (
      voices.find((v) => (v.lang || '').toLowerCase().startsWith(lang)) ||
      voices.find((v) => (v.lang || '').toLowerCase().startsWith(lang.split('-')[0])) ||
      voices.find((v) => (v.lang || '').toLowerCase().startsWith('en')) ||
      voices[0]
    );
  } catch {
    return null;
  }
}

export function customVoiceFromForm({ name, tagline, desc, pitch, rate, accent = 'en-IN', gender = 'Auto', style = 'conversational' }) {
  const clean = name.trim();
  const info = ACCENT_OPTIONS.find((a) => a.code === accent) || ACCENT_OPTIONS[0];
  const p = Number(pitch) || 1;
  const g = gender === 'Female' ? 'Female' : gender === 'Male' ? 'Male' : (p < 1.02 ? 'Male' : 'Female');
  const styleLabel = (STYLE_OPTIONS.find((s) => s.id === style) || STYLE_OPTIONS[0]).label;
  return {
    id: 'cv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    name: clean,
    tagline: tagline.trim() || 'Custom studio voice',
    accent: info.code,
    accentLabel: info.accentLabel,
    langLabel: `${info.langName} (${info.code.split('-')[1]})`,
    language: info.language,
    langName: info.langName,
    gender: g,
    glyph: (clean.match(/[A-Za-z]/) || ['V'])[0].toUpperCase(),
    variant: ['bars', 'rings', 'grid'][Math.floor(Math.random() * 3)],
    desc: desc.trim() || 'A voice you designed in this studio.',
    tags: ['Custom', styleLabel, info.accentLabel],
    styles: [style],
    pitch: p,
    rate: Number(rate) || 1,
    engine: g === 'Female' ? 'Heera' : 'Ravi',
    hints: [],
    source: 'custom',
    sample: 'This is how I sound. Adjust the pitch, pace and style until I feel right.',
  };
}

export function voiceLanguages(voices) {
  const counts = new Map();
  for (const v of voices) {
    if (v.source === 'system') continue;
    const key = v.language || 'en';
    if (!counts.has(key)) counts.set(key, { code: key, label: v.langName || key, count: 0 });
    counts.get(key).count += 1;
  }
  const order = (code) => (code === 'en' ? 0 : code === 'hi' ? 1 : 2);
  return [...counts.values()].sort((a, b) => order(a.code) - order(b.code) || a.label.localeCompare(b.label));
}

export function voiceAccentLabels(voices, language) {
  const set = new Set();
  for (const v of voices) {
    if (v.source === 'system') continue;
    if (language !== 'all' && (v.language || 'en') !== language) continue;
    if (language === 'all' && (v.language || 'en') !== 'en') continue;
    set.add(v.accentLabel || v.accent || 'Other');
  }
  const arr = [...set];
  if (language === 'all' || language === 'en') {
    arr.sort((a, b) => {
      const ai = EN_ACCENT_ORDER.indexOf(a); const bi = EN_ACCENT_ORDER.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
    });
  } else arr.sort((a, b) => a.localeCompare(b));
  return arr;
}

export const ACCENTS = ['All', 'Narration', 'Conversational', 'Character', 'Calm', 'Custom', 'System', 'Favorites'];
