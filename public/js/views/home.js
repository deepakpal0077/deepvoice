/* Deepvoice — Home dashboard */

import { getState, remaining } from '../store.js';
import { isCloud } from '../cloud.js';
import { resolveVoices, getVoice } from '../voices.js';
import { playSpeech, renderSfx, playAudioUrl, trackUrl, releaseUrl } from '../speech.js';
import { playTake, takeAudioAction } from '../audio.js';
import {
  icon, fmtInt, fmtDuration, timeAgo, fmtLongDate, greeting, esc, waveArt, toast,
} from '../ui.js';

const ORBIT_BARS = [18, 30, 44, 26, 58, 74, 40, 88, 64, 104, 120, 96, 132, 108, 84, 94, 70, 110, 76, 56, 68, 42, 52, 30, 22];

function heroArt() {
  const bars = ORBIT_BARS.map((h, i) => {
    const x = 62 + i * 12.2;
    const y = 210 - h / 2;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="4.4" height="${h}" rx="2.2" fill="currentColor"/>`;
  }).join('');
  return `<div class="hero-art" aria-hidden="true">
    <svg viewBox="0 0 420 420" fill="none">
      <g class="orbit-spin">
        <circle cx="210" cy="210" r="190" stroke="currentColor" stroke-width="1.1" class="orbit-dash"/>
        <circle cx="210" cy="18" r="3.2" fill="currentColor"/>
        <circle cx="372" cy="210" r="2.2" fill="currentColor"/>
      </g>
      <circle cx="210" cy="210" r="152" stroke="currentColor" stroke-width="1" class="orbit-line"/>
      <circle cx="210" cy="210" r="116" stroke="currentColor" stroke-width="1" class="orbit-line"/>
      <circle cx="210" cy="210" r="80" stroke="currentColor" stroke-width="1" class="orbit-line"/>
      <path d="M210 20v380M20 210h380" stroke="currentColor" stroke-width="1" class="orbit-line"/>
      <path d="M58 210h34M328 210h34" stroke="currentColor" stroke-width="1.2" opacity="0.5"/>
      <g class="orbit-wave">${bars}</g>
      <circle cx="210" cy="210" r="172" stroke="currentColor" stroke-width="1" opacity="0.28" stroke-dasharray="1 5"/>
      <text x="210" y="404" text-anchor="middle" class="orbit-caption">DEEPVOICE · SIDE A · MONO · 24 KHZ</text>
    </svg>
    <span class="hero-tag t1"><i></i> Studio voices</span>
    <span class="hero-tag t2">Local engine · <span>v2</span></span>
  </div>`;
}

function quickCard({ n, href, iconName, title, desc, invert = false }) {
  return `<a class="quick-card ${invert ? 'quick-card--invert' : ''}" href="${href}">
    <span class="quick-num">${n}</span>
    <span class="quick-icon">${icon(iconName, 18)}</span>
    <span class="quick-title">${esc(title)}</span>
    <span class="quick-desc">${esc(desc)}</span>
    <span class="quick-arrow">${icon('arrowUpRight', 18)}</span>
  </a>`;
}

function genRow(gen) {
  const sub = gen.kind === 'sfx'
    ? `Sound effect · ${gen.presetName || 'Texture'}`
    : (gen.text ? gen.text.replace(/\s+/g, ' ').slice(0, 74) : 'Speech take');
  const downloadBtn = gen.kind === 'sfx'
    ? '<span class="gen-more is-empty" aria-hidden="true"></span>'
    : `<button class="gen-more js-dl" type="button" data-id="${esc(gen.id)}" aria-label="Download ${esc(gen.title)} as MP3" title="Download MP3">${icon('download', 14)}</button>`;
  return `<div class="gen-row" data-id="${esc(gen.id)}">
    <button class="gen-play js-gen-play" type="button" data-id="${esc(gen.id)}" aria-label="Play ${esc(gen.title)}" title="Play">${icon('play', 13)}</button>
    <div style="min-width:0">
      <div class="gen-title">${esc(gen.title)}</div>
      <div class="gen-sub">${esc(sub)}</div>
    </div>
    <div class="gen-voice">${esc(gen.kind === 'sfx' ? 'Sound effect' : (gen.voiceName || 'Studio'))}</div>
    <div class="gen-meta">${fmtDuration(gen.seconds)}</div>
    <div class="gen-time">${timeAgo(gen.createdAt)}</div>
    ${downloadBtn}
    <button class="gen-more js-reuse" type="button" data-id="${esc(gen.id)}" aria-label="Open in Studio" title="Open in Studio">${icon('arrowUpRight', 14)}</button>
  </div>`;
}

function lastSevenDays(generations) {
  const days = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const start = new Date(today.getTime() - i * 86400000);
    const end = start.getTime() + 86400000;
    const value = generations.reduce((sum, g) => {
      const t = new Date(g.createdAt).getTime();
      return t >= start.getTime() && t < end ? sum + (Number(g.credits) || 0) : sum;
    }, 0);
    days.push({ start, value, label: start.toLocaleDateString('en-GB', { weekday: 'narrow' }), long: start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) });
  }
  return days;
}

export function renderHome(root) {
  const s = getState();
  const voices = resolveVoices(s.customVoices);
  const favs = s.favorites.map((id) => voices.find((v) => v.id === id)).filter(Boolean);
  const miniVoices = (favs.length ? favs : voices).slice(0, 3);
  const recent = s.generations.slice(0, 5);
  const projects = s.projects.slice(0, 3);
  const chart = lastSevenDays(s.generations);
  const chartMax = Math.max(1, ...chart.map((d) => d.value));
  const ttsCount = s.generations.filter((g) => g.kind === 'tts').length;
  const sfxCount = s.generations.filter((g) => g.kind === 'sfx').length;
  const firstName = (s.profile.name || 'there').split(/\s+/)[0];
  const left = remaining();

  root.innerHTML = `
  <div class="home">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">${esc(fmtLongDate(new Date()))} · Personal studio</p>
        <h1 class="display">${esc(greeting())}, <em>${esc(firstName)}</em>.</h1>
        <p class="hero-sub">A quiet studio for loud ideas. Write a line, pick a voice, and hear it come alive — ${isCloud() ? 'every take stays in your private cloud workspace.' : 'every take stays on this machine.'}</p>
        <div class="hero-actions">
          <a class="btn btn-dark btn-lg" href="#/studio">${icon('wave', 16)} Start a generation</a>
          <a class="btn btn-ghost btn-lg" href="#/voices">Browse voices ${icon('arrowRight', 15)}</a>
        </div>
        <div class="hero-meta">
          <span>${fmtInt(voices.length)} voices</span>
          <span>${fmtInt(s.generations.length)} takes kept</span>
          <span>${fmtInt(left)} characters left</span>
        </div>
      </div>
      ${heroArt()}
    </section>

    <section class="quick-grid" aria-label="Quick actions">
      ${quickCard({ n: '01', href: '#/studio', iconName: 'wave', title: 'Text to speech', desc: 'Turn a script into a voice take in seconds.', invert: true })}
      ${quickCard({ n: '02', href: '#/studio/sound', iconName: 'sound', title: 'Sound design', desc: 'Shape textures, hits and chimes as WAV.' })}
      ${quickCard({ n: '03', href: '#/voices', iconName: 'mic', title: 'Voice library', desc: '300+ neural voices across accents and languages.' })}
      ${quickCard({ n: '04', href: '#/projects', iconName: 'folder', title: 'Projects', desc: 'Collect takes into a tidy body of work.' })}
    </section>

    <div class="home-cols">
      <section class="panel" aria-label="Recent generations">
        <div class="panel-head">
          <div class="panel-title">Recent generations</div>
          <a class="panel-link" href="#/history">View all ${icon('arrowRight', 13)}</a>
        </div>
        ${recent.length
          ? `<div class="gen-list">${recent.map(genRow).join('')}</div>`
          : `<div class="empty-state" style="padding:38px 20px 44px">
              <span class="empty-icon">${icon('wave', 20)}</span>
              <div class="empty-title">The studio is quiet.</div>
              <div class="empty-text">Generate your first take and it will show up here, ready to replay.</div>
              <a class="btn btn-dark btn-sm" href="#/studio">Open the studio</a>
            </div>`}
      </section>

      <aside class="home-side">
        <section class="panel" aria-label="Your voices">
          <div class="panel-head">
            <div class="panel-title">Your voices</div>
            <a class="panel-link" href="#/voices">Library ${icon('arrowRight', 13)}</a>
          </div>
          <div class="voice-mini">
            ${miniVoices.map((v) => `<div class="voice-mini-row">
              ${waveArt(v.id, v.variant)}
              <div class="voice-mini-text">
                <div class="voice-mini-name">${esc(v.name)}</div>
                <div class="voice-mini-tag">${esc(v.tagline)}</div>
              </div>
              <button class="voice-mini-play js-voice-play" type="button" data-id="${esc(v.id)}" aria-label="Preview ${esc(v.name)}" title="Preview">${icon('play', 11)}</button>
            </div>`).join('')}
          </div>
        </section>

        <section class="panel usage-panel" aria-label="Usage this cycle">
          <div class="row-between">
            <div class="panel-title mono-label">This cycle</div>
            <a class="panel-link" href="#/settings">Usage ${icon('arrowRight', 13)}</a>
          </div>
          <div class="usage-big">
            <b>${fmtInt(s.usage.used)}</b>
            <span>of ${fmtInt(s.usage.limit)} characters used</span>
          </div>
          <div class="chart" role="img" aria-label="Credits used over the last seven days">
            ${chart.map((d) => `<div class="chart-col" title="${esc(d.long)} · ${fmtInt(d.value)} credits">
              <div class="chart-bar" style="height:${d.value > 0 ? Math.max(12, Math.round((d.value / chartMax) * 100)) : 4}%"></div>
            </div>`).join('')}
          </div>
          <div class="chart-labels">${chart.map((d) => `<span>${esc(d.label)}</span>`).join('')}</div>
          <p class="chart-note">${fmtInt(ttsCount)} speech takes · ${fmtInt(sfxCount)} sound effects · last 7 days</p>
        </section>
      </aside>
    </div>

    <section class="project-strip" aria-label="Projects">
      <div class="project-strip-head">
        <div class="panel-title">Projects</div>
        <a class="panel-link" href="#/projects">All projects ${icon('arrowRight', 13)}</a>
      </div>
      ${projects.length
        ? `<div class="project-strip-grid">${projects.map((p, i) => {
            const count = s.generations.filter((g) => g.projectId === p.id).length;
            const variant = ['rings', 'bars', 'grid'][i % 3];
            return `<a class="mini-project" href="#/projects">
              <div class="mini-project-cover">
                ${waveArt(p.id, variant, 'cover')}
                <span class="mini-project-initial">${esc((p.name.match(/[A-Za-z]/) || ['P'])[0].toUpperCase())}</span>
              </div>
              <div class="mini-project-body">
                <div class="mini-project-text">
                  <div class="mini-project-name">${esc(p.name)}</div>
                  <div class="mini-project-meta">${count} ${count === 1 ? 'take' : 'takes'} · updated ${esc(timeAgo(p.updatedAt))}</div>
                </div>
                <span class="mini-project-arrow">${icon('arrowUpRight', 16)}</span>
              </div>
            </a>`;
          }).join('')}</div>`
        : `<div class="panel empty-state" style="padding:30px 20px 34px">
            <div class="empty-title">No projects yet.</div>
            <div class="empty-text">Group takes by film, episode or client so they are easy to find later.</div>
            <a class="btn btn-ghost btn-sm" href="#/projects">Create a project</a>
          </div>`}
    </section>

    <div class="local-note"><i></i> ${isCloud() ? 'Deepvoice runs in your private cloud workspace · synced through Supabase' : 'Deepvoice runs on this machine · scripts and takes stay in this folder'}</div>
  </div>`;

  let activePlay = null;
  let activeSample = null;

  function resetPlay() {
    if (!activePlay) return;
    const a = activePlay;
    activePlay = null;
    a.btn.classList.remove('is-playing');
    a.btn.innerHTML = a.html;
  }
  function resetSample() {
    if (!activeSample) return;
    const a = activeSample;
    activeSample = null;
    a.btn.classList.remove('is-playing');
    a.btn.innerHTML = a.html;
  }

  function toggleSample(btn, voice) {
    if (activeSample && activeSample.btn === btn) {
      const a = activeSample;
      activeSample = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = a.html;
      try { a.stop(); } catch {}
      return;
    }
    if (activeSample) {
      const a = activeSample;
      activeSample = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = a.html;
      try { a.stop(); } catch {}
    }
    if (activePlay) {
      const html = activePlay.html;
      const a = activePlay;
      activePlay = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = html;
      try { a.stop(); } catch {}
    }
    const html = btn.innerHTML;
    btn.classList.add('is-playing');
    btn.innerHTML = icon('pause', 11);
    const handle = playSpeech({
      text: voice.sample, voice, rate: 1,
      onEnd: () => { if (activeSample && activeSample.btn === btn) { activeSample = null; btn.classList.remove('is-playing'); btn.innerHTML = html; } },
    });
    activeSample = { btn, html, stop: () => handle.stop() };
  }

  async function toggleGen(btn, gen) {
    if (activePlay && activePlay.id === gen.id) {
      const a = activePlay;
      activePlay = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = a.html;
      try { a.stop(); } catch {}
      return;
    }
    if (activePlay) {
      const a = activePlay;
      activePlay = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = a.html;
      try { a.stop(); } catch {}
    }
    if (activeSample) {
      const a = activeSample;
      activeSample = null;
      a.btn.classList.remove('is-playing');
      a.btn.innerHTML = a.html;
      try { a.stop(); } catch {}
    }
    const html = btn.innerHTML;
    const pauseHtml = icon('pause', 13, 'icon-pause');
    const loadHtml = icon('rotate', 13, 'icon-spin');
    btn.classList.add('is-playing');
    const entry = { id: gen.id, btn, html, stop: () => {} };
    activePlay = entry;
    const done = () => {
      if (activePlay === entry) {
        activePlay = null;
        btn.classList.remove('is-playing');
        btn.innerHTML = html;
      }
    };
    if (gen.kind === 'sfx') {
      btn.innerHTML = pauseHtml;
      try {
        const res = await renderSfx(gen.presetId, gen.params || {});
        if (activePlay !== entry) { releaseUrl(res.url); return; }
        trackUrl(res.url);
        const audio = playAudioUrl(res.url, { onEnd: () => { releaseUrl(res.url); done(); } });
        entry.stop = () => { audio.stop(); releaseUrl(res.url); };
      } catch (e) {
        console.warn(e);
        done();
        toast('Could not render this sound effect in your browser.', { kind: 'warn' });
      }
    } else {
      btn.innerHTML = loadHtml;
      const voice = getVoice(gen.voiceId, getState().customVoices);
      const started = () => { if (activePlay === entry) btn.innerHTML = pauseHtml; };
      const handle = playTake(gen, { voice, onReady: started, onFallback: started, onEnd: done });
      entry.stop = () => handle.stop();
    }
  }

  root.onclick = (e) => {
    if (takeAudioAction(e, (id) => s.generations.find((g) => g.id === id))) return;
    const playBtn = e.target.closest('.js-gen-play');
    if (playBtn) {
      const gen = s.generations.find((g) => g.id === playBtn.dataset.id);
      if (gen) { e.preventDefault(); toggleGen(playBtn, gen); }
      return;
    }
    const reuse = e.target.closest('.js-reuse');
    if (reuse) {
      const gen = s.generations.find((g) => g.id === reuse.dataset.id);
      if (!gen) return;
      e.preventDefault();
      try { sessionStorage.setItem('deepvoice.draft', JSON.stringify({ text: gen.text, voiceId: gen.voiceId, mode: gen.kind === 'sfx' ? 'sound' : 'speech', presetId: gen.presetId, params: gen.params })); } catch {}
      const target = gen.kind === 'sfx' ? '#/studio/sound' : '#/studio';
      if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
      return;
    }
    const vPlay = e.target.closest('.js-voice-play');
    if (vPlay) {
      const voice = voices.find((v) => v.id === vPlay.dataset.id);
      if (voice) { e.preventDefault(); toggleSample(vPlay, voice); }
    }
  };
}
