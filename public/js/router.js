/* Deepvoice — hash router: maps #/route/sub to views, updates chrome, stops audio on leave. */

import { renderHome } from './views/home.js';
import { renderStudio } from './views/studio.js';
import { renderVoices } from './views/library.js';
import { renderProjects } from './views/projects.js';
import { renderHistory } from './views/history.js';
import { renderSettings } from './views/settings.js';
import { stopAllAudio, releaseAllUrls } from './speech.js';
import { closePalette, closeModal } from './ui.js';

const ROUTES = {
  home: 'Home',
  studio: 'Studio',
  voices: 'Voices',
  projects: 'Projects',
  history: 'History',
  settings: 'Settings',
};

let cleanup = null;

export function parseRoute() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const clean = raw.split('?')[0];
  const segs = clean.split('/').filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  return { page: segs[0] || 'home', sub: segs[1] || '' };
}

export function setCrumbs(page, sub) {
  const p = document.getElementById('crumbPage');
  if (p) p.textContent = page;
  const s = document.getElementById('crumbSub');
  if (s) s.textContent = sub || '';
}

function subFor(route) {
  switch (route.page) {
    case 'studio': return route.sub === 'sound' ? 'Sound effects' : 'Text to speech';
    case 'voices': return 'Voice library';
    case 'projects': return route.sub ? 'Project' : 'All projects';
    case 'history': return 'All generations';
    case 'settings': return 'Preferences';
    default: return 'Overview';
  }
}

function closeSidebar() {
  const app = document.getElementById('app');
  if (app) app.classList.remove('sidebar-open');
}

export function handleRoute() {
  const route = parseRoute();
  if (!ROUTES[route.page]) {
    location.hash = '#/home';
    return;
  }

  // Tear down the previous view, overlays and any audio it started.
  if (cleanup) {
    try { cleanup(); } catch (e) { console.error('Deepvoice: view cleanup failed', e); }
    cleanup = null;
  }
  closePalette();
  closeModal(true);
  stopAllAudio();
  releaseAllUrls();

  const view = document.getElementById('view');
  if (!view) return;
  view.onclick = null;
  view.onkeydown = null;
  view.oninput = null;
  view.onchange = null;
  view.onsubmit = null;
  closeSidebar();

  // Chrome: crumbs, title, nav state.
  const pageName = ROUTES[route.page];
  setCrumbs(pageName, subFor(route));
  document.title = `${pageName} — Deepvoice`;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === route.page;
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  let result;
  try {
    switch (route.page) {
      case 'home': result = renderHome(view); break;
      case 'studio': result = renderStudio(view, route.sub); break;
      case 'voices': result = renderVoices(view); break;
      case 'projects': result = renderProjects(view, route.sub); break;
      case 'history': result = renderHistory(view); break;
      case 'settings': result = renderSettings(view); break;
    }
  } catch (e) {
    console.error('Deepvoice: view failed to render', e);
    view.innerHTML = `<div class="panel empty-state">
      <span class="empty-icon"><svg class="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v5M12 16h.01"/></svg></span>
      <div class="empty-title">This view stumbled.</div>
      <div class="empty-text">Something went wrong while drawing the page. Try another section, or reload Deepvoice.</div>
      <a class="btn btn-dark btn-sm" href="#/home">Back to Home</a>
    </div>`;
    result = null;
  }
  cleanup = typeof result === 'function' ? result : null;

  // Replay the entrance animation.
  view.classList.remove('view-enter');
  void view.offsetWidth;
  view.classList.add('view-enter');
  window.scrollTo(0, 0);
}

export function navigate(hash) {
  if (location.hash === hash) handleRoute();
  else location.hash = hash;
}

export function initRouter() {
  window.addEventListener('hashchange', handleRoute);
  if (!location.hash || location.hash === '#' || location.hash === '#/') {
    history.replaceState(null, '', location.pathname + location.search + '#/home');
  }
  handleRoute();
}
