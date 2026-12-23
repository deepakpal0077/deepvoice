/* Deepvoice — shared UI helpers: formatting, art, toast, modal, palette. */

import { icon } from './icons.js';

export { icon };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const fmtInt = (n) => Number(n || 0).toLocaleString('en-IN');
export const fmtNum = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 1 });

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function clock(sec) {
  const s = Math.max(0, Number(sec) || 0);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export function timeAgo(ts) {
  const t = new Date(ts).getTime();
  if (!Number.isFinite(t)) return '—';
  const diff = Math.max(0, Date.now() - t);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function fmtDate(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtLongDate(d = new Date()) {
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function safeFilename(name, fallback = 'deepvoice') {
  return (String(name || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 70)) || fallback;
}

/* ------------------------------ Deterministic art ----------------------- */

export function rng(seedStr) {
  let h = 2166136261;
  const s = String(seedStr);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedBars(seed, count = 64) {
  const rand = rng(String(seed) + ':wave');
  const out = [];
  for (let i = 0; i < count; i++) {
    const env = 0.4 + 0.6 * Math.pow(Math.sin((i / Math.max(1, count - 1)) * Math.PI), 0.65);
    const v = (0.22 + rand() * 0.78) * env + 0.08;
    out.push(Math.round(Math.max(0.1, Math.min(1, v)) * 100) / 100);
  }
  return out;
}

export function barsHtml(heights) {
  return heights.map((h, i) => `<i class="wave-bar" style="height:${Math.round(h * 100)}%;--delay:-${((i * 41) % 950) / 1000}s"></i>`).join('');
}

export function artSvg(seed, variant = 'bars') {
  const rand = rng(String(seed) + ':' + variant);
  let inner = '';
  let par = 'none';
  if (variant === 'rings') {
    par = 'xMidYMid slice';
    const cx = 208 + (rand() - 0.5) * 46;
    const cy = 60;
    for (let i = 0; i < 6; i++) {
      const r = 14 + i * 17 + rand() * 3;
      inner += `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="currentColor" stroke-width="${i === 2 ? 2 : 1}" opacity="${(0.7 - i * 0.09).toFixed(2)}"${i % 2 ? ' stroke-dasharray="2 6"' : ''}/>`;
    }
    inner += `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="4.5" fill="currentColor"/>`;
    inner += `<path d="M14 84 C 64 66, 104 98, 150 79 S 198 60, 250 71" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.4"/>`;
    inner += `<circle cx="30" cy="28" r="2.2" fill="currentColor" opacity="0.55"/>`;
  } else if (variant === 'grid') {
    for (let i = -2; i < 14; i++) {
      inner += `<path d="M${i * 26} 120 L${i * 26 + 72} 0" stroke="currentColor" stroke-width="1" opacity="0.14"/>`;
    }
    let d = 'M10 64';
    for (let i = 1; i <= 17; i++) {
      const x = 10 + i * 16.5;
      const env = 0.4 + 0.6 * Math.sin((i / 17) * Math.PI);
      const y = 60 - (rand() * 2 - 1) * 44 * env;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    inner += `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" opacity="0.86" stroke-linejoin="round"/>`;
    inner += `<circle cx="34" cy="26" r="3" fill="currentColor" opacity="0.8"/><circle cx="264" cy="94" r="2.2" fill="currentColor" opacity="0.6"/>`;
  } else {
    const n = 25;
    for (let i = 0; i < n; i++) {
      const env = 0.4 + 0.6 * Math.sin((i / (n - 1)) * Math.PI);
      const h = 10 + rand() * 78 * env + 8;
      const x = 12 + i * 11.2;
      inner += `<rect x="${x.toFixed(1)}" y="${(112 - h).toFixed(1)}" width="5.6" height="${h.toFixed(1)}" rx="2.8" fill="currentColor" opacity="${(0.32 + rand() * 0.56).toFixed(2)}"/>`;
    }
  }
  return `<svg class="art-svg" viewBox="0 0 300 120" preserveAspectRatio="${par}" aria-hidden="true">${inner}</svg>`;
}

export function waveArt(seed, variant = 'bars', extra = '') {
  return `<div class="art art-${variant} ${extra}">${artSvg(seed, variant)}</div>`;
}

/* --------------------------------- Toasts ------------------------------- */

export function toast(message, { kind = 'info', action = null, timeout = 3600 } = {}) {
  const host = $('#toastHost');
  if (!host) return () => {};
  while (host.children.length >= 4) host.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  const ic = kind === 'ok' ? 'check' : kind === 'warn' ? 'info' : 'wave';
  el.innerHTML = `<span class="toast-icon">${icon(ic, 11)}</span><div class="toast-body"><div class="toast-text">${esc(message)}</div>${action ? '<button class="toast-action" type="button">' + esc(action.label) + '</button>' : ''}</div>`;
  host.appendChild(el);
  let timer = timeout ? setTimeout(dismiss, timeout) : null;
  function dismiss() {
    if (timer) clearTimeout(timer);
    if (!el.isConnected) return;
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 280);
  }
  if (action && action.onClick) {
    el.querySelector('.toast-action').addEventListener('click', (e) => { try { action.onClick(e); } finally { dismiss(); } });
  }
  return dismiss;
}

/* --------------------------------- Modals ------------------------------- */

let activeModalClose = null;

function trapFocus(e, root) {
  const f = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
    .filter((el) => el.offsetParent !== null);
  if (!f.length) return;
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function openModal({ title, subtitle = '', body = '', actions = [], size = '', className = '', onMount, onClose, dismissible = true }) {
  const root = $('#modalRoot');
  if (!root) return () => {};
  if (activeModalClose) { try { activeModalClose(true); } catch {} }
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const sizeCls = size === 'wide' ? 'is-wide' : size === 'narrow' ? 'is-narrow' : '';
  overlay.innerHTML = `<div class="modal ${sizeCls} ${className}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <button class="icon-btn modal-close" type="button" aria-label="Close" data-close>${icon('x', 16)}</button>
    <div class="modal-head"><h2 class="modal-title">${esc(title)}</h2>${subtitle ? `<p class="modal-sub">${esc(subtitle)}</p>` : ''}</div>
    <div class="modal-body">${body}</div>
    ${actions.length ? `<div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.kind === 'primary' ? 'btn-dark' : a.kind === 'soft' ? 'btn-soft' : 'btn-ghost'}" data-action="${i}" type="button">${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  const modalEl = overlay.querySelector('.modal');
  const prevFocus = document.activeElement;
  let closed = false;
  let cleanup = null;

  function close(silent = false) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    if (activeModalClose === close) activeModalClose = null;
    if (!silent && prevFocus && prevFocus.focus && document.contains(prevFocus)) {
      try { prevFocus.focus({ preventScroll: true }); } catch {}
    }
    if (typeof cleanup === 'function') { try { cleanup(); } catch {} }
    if (typeof onClose === 'function') { try { onClose(silent); } catch (e) { console.error(e); } }
  }

  function onKey(e) {
    if (e.key === 'Escape' && dismissible) { e.stopPropagation(); e.preventDefault(); close(); return; }
    if (e.key === 'Tab') trapFocus(e, modalEl);
  }

  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && dismissible) close(); });
  const closeBtn = overlay.querySelector('[data-close]');
  if (closeBtn) closeBtn.addEventListener('click', () => close());

  actions.forEach((a, i) => {
    const btn = overlay.querySelector(`[data-action="${i}"]`);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (btn.dataset.busy === '1') return;
      if (a.onClick) {
        btn.dataset.busy = '1';
        try {
          const res = await a.onClick(close, modalEl, btn);
          btn.dataset.busy = '';
          if (res === false) return;
        } catch (e) {
          btn.dataset.busy = '';
          console.error(e);
          toast(e && e.message ? e.message : 'Something went wrong.', { kind: 'warn' });
          return;
        }
      }
      close();
    });
  });

  root.appendChild(overlay);
  document.addEventListener('keydown', onKey, true);
  activeModalClose = close;
  if (onMount) {
    try {
      const res = onMount(modalEl, close);
      if (typeof res === 'function') cleanup = res;
    } catch (e) { console.error(e); }
  }
  const target = modalEl.querySelector('[autofocus]') || modalEl.querySelector('input:not([type="hidden"]), textarea, select') || modalEl.querySelector('.modal-close');
  setTimeout(() => { try { if (target && document.contains(target)) target.focus({ preventScroll: true }); } catch {} }, 30);
  return close;
}

export function closeModal(silent = true) {
  if (activeModalClose) {
    const f = activeModalClose;
    activeModalClose = null;
    try { f(silent); } catch {}
  }
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', onConfirm }) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (v) => { if (!settled) { settled = true; resolve(v); } };
    openModal({
      title,
      size: 'narrow',
      body: `<p style="font-size:12.5px;line-height:1.65;color:var(--muted)">${esc(message)}</p>`,
      actions: [
        { label: cancelLabel, onClick: () => { settle(false); } },
        {
          label: confirmLabel, kind: 'primary',
          onClick: async (close) => {
            if (onConfirm) { const res = await onConfirm(); if (res === false) { settle(false); return false; } }
            settle(true);
          },
        },
      ],
      onClose: () => settle(false),
    });
  });
}

/* ------------------------------ Command palette ------------------------- */

let paletteClose = null;

export function closePalette() {
  if (paletteClose) { const f = paletteClose; paletteClose = null; try { f(); } catch {} }
}

export function openPalette({ items, placeholder = 'Search pages, voices and actions…' }) {
  closePalette();
  const root = $('#paletteRoot');
  if (!root) return () => {};
  const overlay = document.createElement('div');
  overlay.className = 'palette-overlay';
  overlay.innerHTML = `<div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
    <div class="palette-search">${icon('search', 17)}<input id="paletteInput" type="text" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}"><kbd>Esc</kbd></div>
    <div class="palette-results" id="paletteResults"></div>
    <div class="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> select</span><span><kbd>Esc</kbd> close</span></div>
  </div>`;
  root.appendChild(overlay);
  const input = overlay.querySelector('#paletteInput');
  const results = overlay.querySelector('#paletteResults');
  let flat = [];
  let active = 0;

  function close() {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
    if (paletteClose === close) paletteClose = null;
  }
  paletteClose = close;

  function filtered() {
    const q = input.value.trim().toLowerCase();
    if (!q) return items;
    const terms = q.split(/\s+/);
    return items.filter((it) => {
      const hay = `${it.label} ${it.keywords || ''} ${it.group || ''} ${it.hint || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }

  function render() {
    const list = filtered();
    flat = list;
    if (active >= flat.length) active = flat.length ? 0 : -1;
    if (!list.length) {
      results.innerHTML = '<div class="palette-empty"><div class="display">Nothing found.</div><span>Try “studio”, “voice”, “theme” or “project”.</span></div>';
      return;
    }
    let html = '';
    let lastGroup = '';
    list.forEach((it, i) => {
      if (it.group !== lastGroup) {
        lastGroup = it.group;
        html += `<div class="palette-group">${esc(it.group)}</div>`;
      }
      html += `<button class="palette-item ${i === active ? 'is-active' : ''}" data-idx="${i}" type="button">${icon(it.icon || 'arrowRight', 16)}<span class="palette-label">${esc(it.label)}</span>${it.hint ? `<span class="palette-hint">${esc(it.hint)}</span>` : ''}</button>`;
    });
    results.innerHTML = html;
    const act = results.querySelector('.palette-item.is-active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }

  function run(i) {
    const it = flat[i];
    if (!it) return;
    close();
    setTimeout(() => { try { if (it.action) it.action(); } catch (e) { console.error(e); } }, 10);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); if (flat.length) { active = (active + 1) % flat.length; render(); } return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (flat.length) { active = (active - 1 + flat.length) % flat.length; render(); } return; }
    if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) run(active); }
  }

  input.addEventListener('input', () => { active = 0; render(); });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('.palette-item');
    if (b) run(Number(b.dataset.idx));
  });
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  render();
  setTimeout(() => { try { input.focus(); } catch {} }, 20);
  return close;
}

/* --------------------------------- Misc --------------------------------- */

export function downloadFile(filename, data, mime = 'application/json') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function openInStudio({ text = '', voiceId = null, mode = 'speech' } = {}) {
  try { sessionStorage.setItem('deepvoice.draft', JSON.stringify({ text, voiceId, mode })); } catch {}
  const target = mode === 'sound' ? '#/studio/sound' : '#/studio';
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

export function readDraft() {
  try {
    const raw = sessionStorage.getItem('deepvoice.draft');
    if (!raw) return null;
    sessionStorage.removeItem('deepvoice.draft');
    const d = JSON.parse(raw);
    return d && typeof d === 'object' ? d : null;
  } catch { return null; }
}

export function emptyState({ iconName = 'wave', title, text, action = '' }) {
  return `<div class="panel empty-state">
    <span class="empty-icon">${icon(iconName, 22)}</span>
    <div class="empty-title">${esc(title)}</div>
    <div class="empty-text">${esc(text)}</div>
    ${action}
  </div>`;
}

export const SHORTCUTS = [
  ['Command palette', ['Ctrl', 'K']],
  ['Jump to Home · Studio · Voices · Projects · History · Settings', ['Alt', '1–6']],
  ['New generation (opens Studio)', ['N']],
  ['Generate speech (in Studio)', ['Ctrl', '↵']],
  ['Find a voice or take (in lists)', ['/']],
  ['Keyboard shortcuts', ['?']],
  ['Close dialog or menu', ['Esc']],
  ['Move through palette results', ['↑', '↓']],
  ['Open the highlighted result', ['↵']],
];

export function openShortcuts() {
  const rows = SHORTCUTS.map(([label, keys]) => `<div class="shortcut-row"><span>${esc(label)}</span><span class="shortcut-keys">${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('')}</span></div>`).join('');
  openModal({
    title: 'Keyboard shortcuts',
    subtitle: 'Small keys, quick hands. Everything here works without reaching for the mouse.',
    body: `<div class="shortcut-list">${rows}</div>`,
    actions: [{ label: 'Done', kind: 'primary' }],
  });
}
