/* Deepvoice — Projects: grid, project detail, create / edit / duplicate / delete. */

import {
  getState, getProject, addProject, renameProject, duplicateProject, deleteProject,
  setActiveProject, updateGeneration, deleteGeneration,
} from '../store.js';
import { isCloud } from '../cloud.js';
import { stopSpeech } from '../speech.js';
import { createListPlayer } from '../player.js';
import { takeAudioAction } from '../audio.js';
import { openProjectPicker } from '../pickers.js';
import {
  icon, esc, artSvg, fmtInt, fmtDate, fmtDuration, timeAgo, toast, openModal,
  confirmDialog, emptyState, $,
} from '../ui.js';

const VARIANTS = ['rings', 'bars', 'grid'];

function coverHtml(project, index, count) {
  const variant = VARIANTS[index % VARIANTS.length];
  return `<button class="project-cover art art-${variant} js-open" type="button" data-id="${esc(project.id)}" aria-label="Open ${esc(project.name)}">
    ${artSvg(project.id, variant)}
    <span class="project-initial">${esc((project.name.match(/[A-Za-z]/) || ['P'])[0].toUpperCase())}</span>
    <span class="project-cover-meta">${count} ${count === 1 ? 'take' : 'takes'}</span>
  </button>`;
}

function openProjectForm({ project = null, onSaved } = {}) {
  const editing = !!project;
  openModal({
    title: editing ? 'Edit project' : 'New project',
    subtitle: editing ? 'Rename the project or update its description.' : 'Give this body of work a name. You can file takes into it from the Studio or History.',
    body: `
      <div class="field">
        <label class="field-label" for="pjName"><span>Name</span></label>
        <input class="input" id="pjName" type="text" maxlength="80" placeholder="e.g. Winter campaign" autocomplete="off" value="${editing ? esc(project.name) : ''}">
      </div>
      <div class="field">
        <label class="field-label" for="pjDesc"><span>Description</span><span>Optional</span></label>
        <textarea class="textarea" id="pjDesc" rows="3" maxlength="300" placeholder="What is this project for?">${editing ? esc(project.description || '') : ''}</textarea>
      </div>`,
    actions: [
      { label: 'Cancel' },
      {
        label: editing ? 'Save changes' : 'Create project', kind: 'primary',
        onClick(close, modal) {
          const nameEl = $('#pjName', modal);
          const name = nameEl.value.trim();
          if (!name) {
            nameEl.focus();
            toast('A project needs a name.');
            return false;
          }
          const description = $('#pjDesc', modal).value.trim();
          let saved;
          if (editing) {
            renameProject(project.id, name, description);
            saved = getProject(project.id);
            toast('Project updated.', { kind: 'ok' });
          } else {
            saved = addProject({ name, description });
            toast(`“${saved.name}” created.`, { kind: 'ok' });
          }
          if (onSaved) onSaved(saved);
          return true;
        },
      },
    ],
    onMount(modal) {
      const nameEl = $('#pjName', modal);
      nameEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const saveBtn = modal.querySelector('[data-action="1"]');
          if (saveBtn) saveBtn.click();
        }
      });
    },
  });
}

/* ---------------------------------- Grid ---------------------------------- */

function renderProjectGrid(root) {
  function paint() {
    const s = getState();
    const activeId = s.ui.activeProjectId;
    const list = s.projects;

    root.innerHTML = `
    <div class="page-head">
      <div class="page-head-row">
        <div>
          <p class="eyebrow">Workspace</p>
          <h1 class="page-title">Projects</h1>
          <p class="page-sub">Folders for a film, an episode or a client. Set one as active and new takes from the Studio land straight inside it.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-dark" id="btnNewProject" type="button">${icon('plus', 15)} New project</button>
        </div>
      </div>
    </div>
    ${!list.length
      ? emptyState({
          iconName: 'folder',
          title: 'No projects yet.',
          text: 'Projects keep related takes together — one for each film, episode or campaign. Create the first one and start filing.',
          action: `<button class="btn btn-dark btn-sm" id="btnEmptyNew" type="button">${icon('plus', 14)} New project</button>`,
        })
      : `<div class="projects-grid">
          ${list.map((p, i) => {
            const count = s.generations.filter((g) => g.projectId === p.id).length;
            const isActive = activeId === p.id;
            return `<article class="project-card" data-id="${esc(p.id)}">
              ${coverHtml(p, i, count)}
              <div class="project-body" style="cursor:pointer" data-open="${esc(p.id)}">
                <div class="row-between" style="gap:8px">
                  <span class="project-name" title="${esc(p.name)}">${esc(p.name)}</span>
                  ${isActive ? `<span class="tag" style="flex:none">Active</span>` : ''}
                </div>
                <div class="project-desc">${esc(p.description || 'No description yet.')}</div>
                <div class="project-meta">${count} ${count === 1 ? 'take' : 'takes'} · updated ${esc(timeAgo(p.updatedAt))}</div>
              </div>
              <div class="project-actions">
                <button class="icon-mini js-open" type="button" data-id="${esc(p.id)}" title="Open project" aria-label="Open ${esc(p.name)}">${icon('arrowRight', 14)}</button>
                <button class="icon-mini js-edit" type="button" data-id="${esc(p.id)}" title="Edit project" aria-label="Edit ${esc(p.name)}">${icon('pencil', 14)}</button>
                <button class="icon-mini js-dup" type="button" data-id="${esc(p.id)}" title="Duplicate project" aria-label="Duplicate ${esc(p.name)}">${icon('copy', 14)}</button>
                <button class="icon-mini js-del" type="button" data-id="${esc(p.id)}" title="Delete project" aria-label="Delete ${esc(p.name)}">${icon('trash', 14)}</button>
                <span style="flex:1"></span>
                <span class="mono" style="font-size:8px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint)">${esc(fmtDate(p.createdAt))}</span>
              </div>
            </article>`;
          }).join('')}
        </div>`}
    <div class="local-note"><i></i> ${fmtInt(list.length)} ${list.length === 1 ? 'project' : 'projects'} · stored in this workspace</div>`;

    const btn = $('#btnNewProject', root);
    if (btn) btn.addEventListener('click', () => openProjectForm({ onSaved: () => paint() }));
    const emptyBtn = $('#btnEmptyNew', root);
    if (emptyBtn) emptyBtn.addEventListener('click', () => openProjectForm({ onSaved: () => paint() }));
  }

  root.onclick = async (e) => {
    const openEl = e.target.closest('.js-open, [data-open]');
    if (openEl) {
      const id = openEl.dataset.id || openEl.dataset.open;
      if (id) location.hash = '#/projects/' + encodeURIComponent(id);
      return;
    }
    const editBtn = e.target.closest('.js-edit');
    if (editBtn) {
      const project = getProject(editBtn.dataset.id);
      if (project) openProjectForm({ project, onSaved: () => paint() });
      return;
    }
    const dupBtn = e.target.closest('.js-dup');
    if (dupBtn) {
      const copy = duplicateProject(dupBtn.dataset.id);
      if (copy) {
        paint();
        toast(`Duplicated as “${copy.name}”.`, { kind: 'ok' });
      }
      return;
    }
    const delBtn = e.target.closest('.js-del');
    if (delBtn) {
      const project = getProject(delBtn.dataset.id);
      if (!project) return;
      const count = getState().generations.filter((g) => g.projectId === project.id).length;
      const ok = await confirmDialog({
        title: `Delete “${project.name}”?`,
        message: count
          ? `The project folder is removed. Its ${count} ${count === 1 ? 'take stays' : 'takes stay'} in History, just no longer filed under a project.`
          : 'The project folder is removed. No takes were filed in it.',
        confirmLabel: 'Delete project',
      });
      if (!ok) return;
      deleteProject(project.id);
      paint();
      toast('Project deleted. Takes were kept in History.', { kind: 'ok' });
    }
  };

  const onNewProject = () => openProjectForm({ onSaved: () => paint() });
  window.addEventListener('deepvoice:new-project', onNewProject);
  paint();
  return () => window.removeEventListener('deepvoice:new-project', onNewProject);
}

/* --------------------------------- Detail --------------------------------- */

function renderProjectDetail(root, id) {
  const player = createListPlayer({ pauseSize: 12 });

  root.onclick = async (e) => {
    if (takeAudioAction(e, (id) => getState().generations.find((g) => g.id === id))) return;
    const playBtn = e.target.closest('.js-play');
    if (playBtn) {
      const gen = getState().generations.find((g) => g.id === playBtn.dataset.id);
      if (gen) { e.preventDefault(); player.toggle(playBtn, gen); }
      return;
    }
    const reuse = e.target.closest('.js-reuse');
    if (reuse) {
      const gen = getState().generations.find((g) => g.id === reuse.dataset.id);
      if (!gen) return;
      const mode = gen.kind === 'sfx' ? 'sound' : 'speech';
      try {
        sessionStorage.setItem('deepvoice.draft', JSON.stringify(
          gen.kind === 'sfx'
            ? { presetId: gen.presetId, params: gen.params, mode }
            : { text: gen.text, voiceId: gen.voiceId, mode }
        ));
      } catch {}
      player.reset();
      const target = mode === 'sound' ? '#/studio/sound' : '#/studio';
      if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
      return;
    }
    const removeBtn = e.target.closest('.js-remove');
    if (removeBtn) {
      const gen = getState().generations.find((g) => g.id === removeBtn.dataset.id);
      if (!gen) return;
      player.reset();
      updateGeneration(gen.id, { projectId: null });
      paint();
      toast('Removed from this project — still in History.', { kind: 'ok' });
      return;
    }
    const assign = e.target.closest('.js-assign');
    if (assign) {
      const gen = getState().generations.find((g) => g.id === assign.dataset.id);
      if (gen) openProjectPicker(gen, () => { player.reset(); paint(); });
      return;
    }
    const delBtn = e.target.closest('.js-del-take');
    if (delBtn) {
      const gen = getState().generations.find((g) => g.id === delBtn.dataset.id);
      if (!gen) return;
      const ok = await confirmDialog({
        title: 'Delete this take?',
        message: `“${gen.title}” will be removed from History for good.`,
        confirmLabel: 'Delete take',
      });
      if (!ok) return;
      player.reset();
      deleteGeneration(gen.id);
      paint();
      toast('Take deleted.', { kind: 'ok' });
      return;
    }

    if (e.target.closest('#btnToggleActive')) {
      const p = getProject(id);
      if (!p) return;
      const s = getState();
      const turningOn = s.ui.activeProjectId !== id;
      setActiveProject(turningOn ? id : null);
      paint();
      toast(turningOn ? `New takes will be saved to “${p.name}”.` : 'Project unset as active.', { kind: 'ok' });
      return;
    }
    if (e.target.closest('#btnOpenStudio')) {
      const target = getState().ui.activeProjectId === id ? '#/studio' : '#/studio';
      if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
      return;
    }
    if (e.target.closest('#btnEdit')) {
      const p = getProject(id);
      if (p) openProjectForm({ project: p, onSaved: () => paint() });
      return;
    }
    if (e.target.closest('#btnDup')) {
      const copy = duplicateProject(id);
      if (copy) {
        location.hash = '#/projects/' + encodeURIComponent(copy.id);
        toast(`Duplicated as “${copy.name}”.`, { kind: 'ok' });
      }
      return;
    }
    if (e.target.closest('#btnDel')) {
      const p = getProject(id);
      if (!p) return;
      const count = getState().generations.filter((g) => g.projectId === id).length;
      const ok = await confirmDialog({
        title: `Delete “${p.name}”?`,
        message: count
          ? `The project folder is removed. Its ${count} ${count === 1 ? 'take stays' : 'takes stay'} in History, just no longer filed under a project.`
          : 'The project folder is removed. No takes were filed in it.',
        confirmLabel: 'Delete project',
      });
      if (!ok) return;
      player.reset();
      deleteProject(id);
      location.hash = '#/projects';
      toast('Project deleted. Takes were kept in History.', { kind: 'ok' });
      return;
    }
    if (e.target.closest('#btnEmptyStudio, #btnActiveStudio')) {
      const target = getState().ui.activeProjectId === id ? '#/studio' : '#/studio';
      if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
    }
  };

  function paint() {
    player.reset();
    const s = getState();
    const p = getProject(id);
    if (!p) {
      root.innerHTML = `
      <a class="text-btn" href="#/projects" style="margin-bottom:16px">${icon('arrowLeft', 13)} All projects</a>
      ${emptyState({
        iconName: 'folder',
        title: 'Project not found.',
        text: 'It may have been deleted, or the link is out of date. Your other projects are waiting.',
        action: `<a class="btn btn-dark btn-sm" href="#/projects">Back to projects</a>`,
      })}`;
      return;
    }

    const active = s.ui.activeProjectId === id;
    const takes = s.generations.filter((g) => g.projectId === id);
    const credits = takes.reduce((sum, g) => sum + (Number(g.credits) || 0), 0);
    const chars = takes.reduce((sum, g) => sum + (Number(g.chars) || 0), 0);
    const speechCount = takes.filter((g) => g.kind === 'tts').length;
    const sfxCount = takes.length - speechCount;

    const crumbSub = document.getElementById('crumbSub');
    if (crumbSub) crumbSub.textContent = p.name;
    document.title = `${p.name} — Deepvoice`;

    root.innerHTML = `
    <a class="text-btn" href="#/projects" style="margin-bottom:14px">${icon('arrowLeft', 13)} All projects</a>
    <div class="page-head">
      <div class="page-head-row">
        <div style="max-width:100%">
          <p class="eyebrow">Project ${active ? '· Active' : ''}</p>
          <h1 class="page-title" style="overflow-wrap:anywhere">${esc(p.name)}</h1>
          <p class="page-sub">${esc(p.description || 'No description yet — add one so future-you remembers what this was for.')}</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-ghost ${active ? 'is-on' : ''}" id="btnToggleActive" type="button" aria-pressed="${active}" title="${active ? 'New takes are being filed here' : 'File new takes from the Studio into this project'}">
            ${icon(active ? 'check' : 'folderPlus', 15)} ${active ? 'Active project' : 'Set as active'}
          </button>
          <button class="btn btn-dark" id="btnOpenStudio" type="button">${icon('wave', 15)} Open Studio</button>
          <button class="icon-btn" id="btnEdit" type="button" aria-label="Edit project" title="Edit project">${icon('pencil', 16)}</button>
          <button class="icon-btn" id="btnDup" type="button" aria-label="Duplicate project" title="Duplicate project">${icon('copy', 16)}</button>
          <button class="icon-btn" id="btnDel" type="button" aria-label="Delete project" title="Delete project">${icon('trash', 16)}</button>
        </div>
      </div>
    </div>

    <div class="history-summary">
      <div class="history-stat"><b>${fmtInt(takes.length)}</b><span>${takes.length === 1 ? 'take' : 'takes'}</span></div>
      <div class="history-stat"><b>${fmtInt(speechCount)}</b><span>speech</span></div>
      <div class="history-stat"><b>${fmtInt(sfxCount)}</b><span>sound</span></div>
      <div class="history-stat"><b>${fmtInt(chars)}</b><span>characters</span></div>
      <div class="history-stat"><b>${fmtInt(credits)}</b><span>credits</span></div>
      <div class="history-stat"><b>${esc(fmtDate(p.createdAt))}</b><span>created</span></div>
    </div>

    <section class="panel" aria-label="Takes in this project">
      <div class="panel-head">
        <div>
          <div class="panel-title">Takes in this project</div>
          ${active ? `<div class="fine-print" style="margin-top:3px">Active project — new generations from the Studio are filed here automatically.</div>` : ''}
        </div>
        <span class="count-note">Updated ${esc(timeAgo(p.updatedAt))}</span>
      </div>
      ${takes.length
        ? `<div class="history-wrap project-takes">
            ${takes.map((gen) => {
              const meta = gen.kind === 'sfx' ? (gen.presetName || 'Sound effect') : (gen.voiceName || 'Studio voice');
              const snippet = gen.kind === 'sfx'
                ? (gen.params ? `${Number(gen.params.duration || 0).toFixed(1)}s render · tone ${Math.round((gen.params.tone || 0) * 100)}` : 'Synthesised texture')
                : (gen.text || '').replace(/\s+/g, ' ');
              return `<div class="history-row" data-id="${esc(gen.id)}">
                <button class="gen-play js-play" type="button" data-id="${esc(gen.id)}" aria-label="Play ${esc(gen.title)}" title="Play">${icon('play', 12)}</button>
                <div style="min-width:0">
                  <div class="history-title">${esc(gen.title)}</div>
                  <div class="history-sub">
                    <span class="history-kind">${gen.kind === 'sfx' ? 'Sound' : 'Speech'}</span>
                    <span class="gen-sub" style="margin-top:0;min-width:0">${esc(snippet.slice(0, 96))}</span>
                  </div>
                </div>
                <div class="history-voice">${esc(meta)}</div>
                <div class="history-num dur">${fmtDuration(gen.seconds)}</div>
                <div class="history-num chars">${fmtInt(gen.credits)} cr</div>
                <div class="history-actions">
                  ${gen.kind === 'sfx' ? '' : `<button class="icon-mini js-dl" type="button" data-id="${esc(gen.id)}" title="Download MP3" aria-label="Download ${esc(gen.title)} as MP3">${icon('download', 14)}</button>
                  <button class="icon-mini js-save" type="button" data-id="${esc(gen.id)}" title="Save MP3 to Music\\Deepvoice &amp; show in File Explorer" aria-label="Save ${esc(gen.title)} to folder">${icon('save', 14)}</button>`}
                  <button class="icon-mini js-reuse" type="button" data-id="${esc(gen.id)}" title="Open in Studio" aria-label="Open in Studio">${icon('arrowUpRight', 14)}</button>
                  <button class="icon-mini js-assign" type="button" data-id="${esc(gen.id)}" title="Move to another project" aria-label="Move to another project">${icon('folder', 14)}</button>
                  <button class="icon-mini js-remove" type="button" data-id="${esc(gen.id)}" title="Remove from project" aria-label="Remove from project">${icon('x', 14)}</button>
                  <button class="icon-mini js-del-take" type="button" data-id="${esc(gen.id)}" title="Delete take" aria-label="Delete take">${icon('trash', 14)}</button>
                </div>
              </div>`;
            }).join('')}
          </div>`
        : `<div class="empty-state" style="padding:38px 20px 44px">
            <span class="empty-icon">${icon('wave', 20)}</span>
            <div class="empty-title">This folder is empty.</div>
            <div class="empty-text">Open the Studio, write a line, and either set this project as active — or file a take here from History afterwards.</div>
            <button class="btn btn-dark btn-sm" id="btnEmptyStudio" type="button">${icon('wave', 13)} Open the Studio</button>
          </div>`}
    </section>
    <div class="local-note"><i></i> ${isCloud() ? 'Project files live in your private cloud workspace · synced through Supabase' : 'Project files live only in this workspace · nothing leaves this machine'}</div>`;
  }

  paint();

  return () => {
    player.reset();
    try { stopSpeech(); } catch {}
  };
}

export function renderProjects(root, sub = '') {
  if (sub) return renderProjectDetail(root, sub);
  return renderProjectGrid(root);
}
