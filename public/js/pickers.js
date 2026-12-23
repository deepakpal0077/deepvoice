/* Deepvoice — shared pickers used by lists (assign a take to a project). */

import { getState, updateGeneration, getProject } from './store.js';
import { icon, openModal, esc, toast } from './ui.js';

export function openProjectPicker(gen, onDone) {
  const st = getState();
  const items = st.projects.map((p) => {
    const count = st.generations.filter((g) => g.projectId === p.id).length;
    return `<button class="pick-item" type="button" data-project="${esc(p.id)}">
      ${icon('folder', 16)}
      <span class="pick-item-text">
        <span class="pick-item-name">${esc(p.name)}</span>
        <span class="pick-item-meta">${count} ${count === 1 ? 'take' : 'takes'}</span>
      </span>
      ${gen.projectId === p.id ? icon('check', 15) : ''}
    </button>`;
  }).join('');

  openModal({
    title: 'Save to project',
    subtitle: gen.title || 'This take',
    body: `<div class="pick-list">
      <button class="pick-item" type="button" data-project="">
        ${icon('x', 16)}
        <span class="pick-item-text">
          <span class="pick-item-name">No project</span>
          <span class="pick-item-meta">Keep it loose in History</span>
        </span>
        ${!gen.projectId ? icon('check', 15) : ''}
      </button>
      ${items || `<div class="modal-note">${icon('info', 14)}<span>No projects yet. Create one on the Projects page — this take stays safe in History either way.</span></div>`}
    </div>`,
    actions: [{ label: 'Cancel' }],
    onMount(modal, close) {
      modal.addEventListener('click', (e) => {
        const b = e.target.closest('[data-project]');
        if (!b) return;
        const pid = b.dataset.project || null;
        updateGeneration(gen.id, { projectId: pid });
        gen.projectId = pid;
        close();
        const p = pid ? getProject(pid) : null;
        toast(pid ? `Saved to ${p ? p.name : 'project'}.` : 'Removed from project.', { kind: 'ok' });
        if (onDone) onDone(pid);
      });
    },
  });
}
