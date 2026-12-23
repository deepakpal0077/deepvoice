/* Deepvoice — one-at-a-time playback for take lists (History, Projects). */

import { getState } from './store.js';
import { getVoice } from './voices.js';
import { renderSfx, playAudioUrl, trackUrl, releaseUrl } from './speech.js';
import { playTake } from './audio.js';
import { icon, toast } from './ui.js';

export function createListPlayer({ pauseSize = 12 } = {}) {
  let active = null;

  function reset() {
    if (!active) return;
    const a = active;
    active = null;
    a.btn.classList.remove('is-playing');
    a.btn.innerHTML = a.html;
    try { a.stop(); } catch {}
  }

  async function toggle(btn, gen) {
    if (active && active.id === gen.id && active.btn === btn) {
      reset();
      return;
    }
    reset();
    const state = getState();
    const html = btn.innerHTML;

    if (gen.kind !== 'sfx' && !String(gen.text || '').trim()) {
      toast('This take has no script text saved to preview.');
      return;
    }

    const entry = { id: gen.id, btn, html, stop: () => {} };
    const pauseHtml = icon('pause', pauseSize, 'icon-pause');
    const loadHtml = icon('rotate', pauseSize, 'icon-spin');
    btn.classList.add('is-playing');
    btn.innerHTML = gen.kind === 'sfx' ? pauseHtml : loadHtml;
    active = entry;

    const done = () => {
      if (active !== entry) return;
      active = null;
      btn.classList.remove('is-playing');
      btn.innerHTML = html;
    };

    if (gen.kind === 'sfx') {
      try {
        const res = await renderSfx(gen.presetId || 'bloom', gen.params || {});
        if (active !== entry) { releaseUrl(res.url); return; }
        trackUrl(res.url);
        const audio = playAudioUrl(res.url, {
          onEnd: () => { releaseUrl(res.url); done(); },
        });
        entry.stop = () => { audio.stop(); releaseUrl(res.url); };
      } catch (err) {
        console.warn('Deepvoice: could not preview sound effect', err);
        done();
        toast('Could not render this sound effect in your browser.', { kind: 'warn' });
      }
    } else {
      const voice = getVoice(gen.voiceId, state.customVoices);
      const started = () => { if (active === entry) btn.innerHTML = pauseHtml; };
      const handle = playTake(gen, { voice, onReady: started, onFallback: started, onEnd: done });
      entry.stop = () => handle.stop();
    }
  }

  return { toggle, reset, activeId: () => (active ? active.id : null) };
}
