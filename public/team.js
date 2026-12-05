import { escapeHtml as h } from './graphics.js';
import { choices } from './engineering-ui.js';
import { completeLayerCatalogue } from './engineering.js';
import { isoNow, uid } from './model.js';
import { displayColor, noteColors } from './markups.js';
import { acceptanceReport, reviewChecks, reviewStatuses, validatePilotReview } from './pilot-review.js';
import { currentProgress, progressCsv, progressDisciplines, progressInput, progressStatuses, teamDisciplines as disciplines } from './progress.js';

const emojis = ['👍', '✅', '👀', '🎉', '❤️', '🔧'];
const roleOptions = [['editor', 'Editor'], ['reviewer', 'Reviewer']];
const choiceList = values => values.map(value => [value, value]);
const label = (caption, input, value = '', options = '') =>
  '<label>' + h(caption) + '<input name="' + input + '" value="' + h(value) + '" maxlength="500" ' + options + '></label>';
const area = (caption, input, value = '', maximum = 4000, options = '') =>
  '<label>' + h(caption) + '<textarea name="' + input + '" rows="3" maxlength="' + maximum + '" ' + options + '>' + h(value) + '</textarea></label>';
const date = time => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(time));
const defaultDirectory = () => ({ number: '', manager: '', siteAddress: '', mapUrl: '', hours: '', accessNotes: '', generalNotes: '', contacts: [], sites: [], pilotReview: {} });

async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The team workspace is unavailable.');
  return result;
}

export function createTeam(hooks) {
  const dialog = document.querySelector('#team-dialog');
  const body = document.querySelector('#team-body');
  let user = null;
  let context = null;
  let tab = 'projects';
  let list = [];
  let notes = [];
  let messages = [];
  let progress = { latest: [], recent: [] };
  let progressDiscipline = 'AV';
  let parent = '';
  let threadNote = '';
  let channel = 'General';
  let draftDirectory = null;
  let directoryVersion = null;
  let mappedPoint = null;
  let authMode = 'login';
  let hosted = false;
  let browserOnly = false;
  let emailInvites = false;
  let pendingInvitation = '';
  let invite = null;
  let timer;
  let submitting = false;
  const openProjectKey = 'avitplanner.team.active';
  const recoveryKey = work => 'avitplanner.team.recovery.' + work.userId + '.' + work.info.id;
  const prefix = work => 'projects/' + work.info.id;
  let showNotes = true;

  function recall(key) {
    try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  }
  function remember(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // The in-memory draft and beforeunload prompt remain available.
    }
  }

  function notice(message, error = false) {
    const line = document.querySelector('#team-notice');
    if (line) {
      line.textContent = message;
      line.classList.toggle('error', error);
    }
    if (error) hooks.status(message, true);
  }

  function canEdit() { return !context || (context.editing && context.info.role !== 'reviewer'); }
  function dirty(work) { return work && work.serial !== work.saved; }

  function recover(work) {
    remember(recoveryKey(work), dirty(work) ? {
      parent: work.base.id, drawing: work.project.drawing, pending: work.pending
    } : null);
  }

  function updateDrawing(next) {
    const work = context;
    if (!work || !canEdit()) return;
    work.project = next;
    work.serial++;
    recover(work);
    hooks.status('Saving personal version…');
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(work).catch(() => {}); }, 1100);
  }

  async function flush(work = context, label = 'Autosave', explicit = false) {
    if (!work || !work.editing) return;
    clearTimeout(timer);
    if (work.saving) await work.saving;
    if (!dirty(work) && !explicit) return;
    const started = work.serial;
    const pending = work.pending ?? {
      parentId: work.base.id, saveId: uid(), label, drawing: work.project.drawing, serial: started
    };
    work.pending = pending;
    recover(work);
    work.saving = (async () => {
      try {
        const { revision } = await api(prefix(work) + '/revisions', 'POST', pending);
        work.base = revision;
        work.saved = pending.serial;
        work.pending = null;
        recover(work);
        if (work === context) {
          hooks.status('Personal v' + revision.number + ' saved');
          hooks.onVersion();
          if (tab === 'versions' && dialog.open) await refreshInfo();
        }
      } catch (error) {
        hooks.status('Personal save paused. ' + error.message + ' Your current drawing is still open.', true);
        throw error;
      } finally {
        work.saving = null;
      }
    })();
    await work.saving;
    if (dirty(work)) return flush(work, label);
  }

  async function leave() {
    if (context) await flush();
    context = null;
    notes = [];
    invite = null;
    draftDirectory = null;
    remember(openProjectKey, null);
    hooks.changed();
  }

  async function refreshInfo() {
    const work = context;
    if (!work) return;
    const info = await api(prefix(work));
    if (work !== context) return;
    work.info = info;
    if (info.role === 'reviewer') work.editing = false;
    if (dialog.open && ['members', 'versions'].includes(tab)) render();
    hooks.onVersion();
  }

  async function openProject(projectId, restoreSession = false) {
    if (context) await flush();
    const info = await api('projects/' + projectId);
    const base = info.revisions.find(item => item.visibility === 'draft') ?? info.revisions.find(item => item.visibility === 'issued');
    const saved = recall('avitplanner.team.recovery.' + user.id + '.' + projectId);
    const recoverable = saved && info.role !== 'reviewer' && info.revisions.some(item => item.id === saved.parent);
    const { revision, drawing } = await api('projects/' + projectId + '/revisions/' + (recoverable ? saved.parent : base.id));
    context = {
      userId: user.id, info, base: revision, editing: info.role !== 'reviewer', serial: recoverable ? 1 : 0, saved: 0,
      pending: recoverable && saved.pending ? { ...saved.pending, serial: 0 } : null, saving: null,
      project: { id: info.id, name: info.name, building: info.building, floor: info.floor, directory: info.directory,
        drawing: completeLayerCatalogue(recoverable ? saved.drawing : drawing), revisions: [], modifiedAt: revision.createdAt }
    };
    tab = 'projects';
    draftDirectory = null;
    notes = [];
    messages = [];
    threadNote = parent = '';
    invite = null;
    remember(openProjectKey, { id: projectId, userId: user.id });
    hooks.changed();
    hooks.status(context.editing ? 'Personal working copy' : 'Reviewer access');
    if (recoverable) void flush().catch(() => {});
    await refreshNotes();
    if (!restoreSession && dialog.open) render();
  }

  async function openVersion(id, edit) {
    const work = context;
    if (!work || (edit && work.info.role === 'reviewer')) return;
    await flush();
    const { revision, drawing } = await api(prefix(work) + '/revisions/' + id);
    work.base = revision;
    work.editing = edit;
    work.serial = work.saved = 0;
    work.project = { ...work.project, drawing: completeLayerCatalogue(drawing), modifiedAt: revision.createdAt };
    if (edit) {
      await flush(work, 'Working copy of v' + revision.number, true);
      hooks.status('Working copy started');
    } else hooks.status(revision.visibility === 'issued' ? 'Issued snapshot · read-only' : 'Version preview · read-only');
    dialog.close();
    hooks.changed();
  }

  async function refreshNotes() {
    const work = context;
    if (!work) return;
    const result = await api(prefix(work) + '/notes');
    if (work !== context) return;
    const changed = JSON.stringify(notes) !== JSON.stringify(result.notes);
    notes = result.notes;
    if (changed) {
      hooks.onNotes();
      if (dialog.open && tab === 'notes') render();
    }
  }

  async function refreshMessages() {
    const work = context;
    if (!work) return;
    const selection = { channel, threadNote };
    const query = new URLSearchParams({ channel });
    if (threadNote) query.set('note', threadNote);
    const result = await api(prefix(work) + '/messages?' + query.toString());
    if (work !== context || selection.channel !== channel || selection.threadNote !== threadNote) return;
    if (JSON.stringify(messages) !== JSON.stringify(result.messages)) {
      messages = result.messages;
      renderFeed();
    }
  }

  async function activateTab(next) {
    tab = next;
    if (next === 'directory' || next === 'pilot') {
      draftDirectory = structuredClone({ ...defaultDirectory(), ...(context?.info.directory ?? hooks.local().directory) });
      directoryVersion = context?.info.directoryVersion ?? 0;
      mappedPoint = null;
    }
    if (next === 'chat') {
      messages = [];
      parent = '';
      threadNote = '';
    }
    if (next === 'progress') {
      if (!context) {
        const recent = hooks.local().progressLog ?? [];
        progress = { recent, latest: currentProgress(recent) };
      } else {
        const initial = context;
        progress = { latest: [], recent: [] };
        const report = await api(prefix(initial) + '/progress');
        if (context !== initial || tab !== 'progress') return;
        progress = report;
        if (initial.info.role === 'editor' && progressDisciplines.includes(initial.info.discipline)) progressDiscipline = initial.info.discipline;
      }
    }
    render();
    if (next === 'projects' && user) {
      list = (await api('projects')).projects;
      if (tab === next && dialog.open) render();
    }
    if (next === 'members' || next === 'versions') await refreshInfo();
    if (next === 'notes') await refreshNotes();
    if (next === 'chat') await refreshMessages();
  }

  function open(next = 'projects') {
    if (!dialog.open) dialog.showModal();
    void activateTab(next).catch(error => notice(error.message, true));
  }

  async function start(localDeployment = false) {
    browserOnly = localDeployment;
    if (browserOnly) {
      render();
      return;
    }
    try {
      const session = await api('session');
      user = session.user;
      hosted = session.hosted;
      emailInvites = session.emailInvites;
      const invitation = new URLSearchParams(location.hash.slice(1)).get('invite');
      if (invitation && /^[A-Za-z0-9_-]{43}$/.test(invitation)) {
        pendingInvitation = invitation;
        history.replaceState(null, '', location.pathname + location.search);
        open('projects');
        return;
      }
      const last = recall(openProjectKey);
      if (user && last?.userId === user.id) await openProject(last.id, true);
    } catch (error) { notice(error.message, true); }
  }

  function form(id, html, action) {
    return '<form id="' + id + '">' + html + '<button type="submit" class="primary">' + h(action) + '</button></form>';
  }

  function page(label, title, content) {
    return '<section class="team-page"><span class="team-kicker">' + h(label) + '</span><h2>' + h(title) + '</h2>' + content + '</section>';
  }

  function projects() {
    if (browserOnly) {
      return page('Project workspace', 'Browser workspace',
        '<p>Drawings and progress are saved in this browser. Shared accounts and team chat require a collaboration server. Use Export backup to move a drawing to another device.</p>');
    }
    if (!user) {
      const register = authMode === 'register';
      return page('Team workspace', register ? 'Create your planner account' : 'Sign in to your team',
        (pendingInvitation ? '<p>You have a project invitation. Use the email address that received it.</p>' : '') +
        form('team-auth', (register ? label('Name', 'name', '', 'required autocomplete="name"') : '') +
          label('Email', 'email', '', 'type="email" required autocomplete="username"') +
          label('Password', 'password', '', 'type="password" required maxlength="128" autocomplete="' + (register ? 'new-password' : 'current-password') + '"') +
          (register && (hosted || pendingInvitation) ? label('Invitation or setup code', 'token', pendingInvitation, 'required maxlength="199" autocomplete="off"') : ''),
        register ? 'Create account' : 'Sign in') +
        '<button class="team-link" data-team-action="auth-mode">' + (register ? 'Use an existing account' : 'Create an account') + '</button>');
    }
    const local = hooks.local();
    return page('Project access', 'Open a project',
      '<div class="team-account"><b>' + h(user.name) + '</b><span>' + h(user.email) + '</span><label>User ID<input readonly value="' + h(user.id) + '" aria-label="Your user ID"></label><button data-team-action="logout">Sign out</button></div>' +
      '<div class="team-grid">' + list.map(item => '<button class="team-card" data-team-open="' + h(item.id) + '"><b>' + h(item.name) + '</b><span>' + h(item.building) + ' / ' + h(item.floor) + '</span><small>' + h(item.role) + '</small></button>').join('') +
      '<button class="team-card" data-team-action="local"><b>Browser-local drawing</b><span>' + h(local.name) + '</span></button></div>' +
      (context ? '' : '<p>Start the team project from a copy of the current drawing.</p><button class="primary" data-team-action="share">Create shared project</button>') +
      '<details' + (pendingInvitation ? ' open' : '') + '><summary>Accept an invitation</summary>' +
      form('team-redeem', label('Invitation code', 'token', pendingInvitation, 'required'), 'Accept invitation') + '</details>');
  }

  function members() {
    const work = context;
    const owner = work.info.role === 'owner';
    return page('Project access', 'People',
      '<div class="team-list">' + work.info.members.map(member =>
        '<article><b>' + h(member.name) + '</b><span>' + h(member.email) + ' · ' + h(member.role) + ' · ' + h(member.discipline) + '</span>' +
        (owner && member.role !== 'owner' ? '<button data-team-member="' + h(member.id) + '">Manage</button>' : '') + '</article>').join('') + '</div>' +
      (owner ? '<h3>Invite or grant access</h3>' + form('team-invite', '<div class="team-fields">' +
        label('Email address or user ID', 'identifier', '', 'required') + choices('Access role', 'role', roleOptions, 'editor') +
        choices('Discipline', 'discipline', choiceList(disciplines), 'General') +
        (emailInvites ? choices('Email invitation delivery', 'delivery', [['manual', 'Create a code to share'], ['email', 'Send one invitation email']], 'manual') : '') +
        '</div>', emailInvites ? 'Grant access or invite' : 'Grant access or create invite') : '') +
      (invite ? '<div class="team-invite"><b>Invitation for ' + h(invite.email) + '</b><p>Share this one-time code with the recipient. It expires in 48 hours.</p><input readonly value="' +
        h(invite.token) + '" aria-label="Invitation code"><button data-team-action="copy-invite">Copy code</button></div>' : ''));
  }

  function versions() {
    const work = context;
    return page('Drawing history', 'Versions',
      '<p>Issued and submitted versions are read-only. Personal saves append to the version you started from.</p><div class="team-list">' +
      work.info.revisions.map(item => '<article><b>v' + item.number + ' · ' + h(item.label) + '</b><span>' +
        h(item.author) + ' · ' + h(date(item.createdAt)) + ' · ' + h({ draft: 'Personal', issued: 'Issued', review: 'For review' }[item.visibility]) + '</span>' +
        '<div class="row-actions"><button data-team-version="' + item.id + '">View</button>' +
        (work.info.role === 'reviewer' ? '' : '<button data-team-fork="' + item.id + '">Start working copy</button>') +
        (item.parentId && work.info.revisions.some(candidate => candidate.id === item.parentId) ? '<button data-team-compare="' + item.id + '">Compare</button>' : '') +
        (work.info.role !== 'reviewer' && item.visibility === 'draft' ? '<button data-team-publish="' + item.id + '" data-mode="review">Submit for review</button>' : '') +
        (work.info.role === 'owner' && item.visibility !== 'issued' ? '<button data-team-publish="' + item.id + '" data-mode="issue">Issue snapshot</button>' : '') + '</div></article>').join('') + '</div>');
  }

  function map(directory, editable) {
    return '<div class="site-sketch" id="site-sketch" ' + (editable ? 'data-site-sketch="true"' : '') + ' aria-label="Site sketch">' +
      '<div class="site-outline">' + (context?.project.building ? h(context.project.building) : h(hooks.local().building)) + '</div>' +
      directory.sites.map((site, index) => '<button class="site-marker" type="button" style="--map-x:' + Math.max(0, Math.min(100, site.x * 100)) + '%;--map-y:' +
        Math.max(0, Math.min(100, site.y * 100)) + '%" data-site-marker="' + index + '" aria-label="' + h(site.name) + '" title="' + h(site.name) + '">' + (index + 1) + '</button>').join('') +
      (mappedPoint ? '<span class="site-marker preview" style="--map-x:' + (mappedPoint.x * 100) + '%;--map-y:' + (mappedPoint.y * 100) + '%">+</span>' : '') + '</div>';
  }

  function directoryPage() {
    const info = context?.info;
    const directory = draftDirectory ?? info?.directory ?? hooks.local().directory ?? defaultDirectory();
    const editable = !info || info.role === 'owner';
    const contacts = directory.contacts.map((contact, index) => '<div class="team-contact">' +
      '<div class="team-fields">' + label('Contact name', 'contactName' + index, contact.name, 'required') +
      choices('Discipline', 'contactDiscipline' + index, choiceList(disciplines), contact.discipline) +
      label('Phone', 'contactPhone' + index, contact.phone, 'type="tel"') + label('Email', 'contactEmail' + index, contact.email, 'type="email"') +
      label('Working hours', 'contactHours' + index, contact.hours) + label('Notes', 'contactNotes' + index, contact.notes) + '</div>' +
      (editable ? '<button data-remove-contact="' + index + '" type="button">Remove contact</button>' : '') + '</div>').join('');
    const sites = directory.sites.map((site, index) => '<div class="team-contact"><b>Site point ' + (index + 1) + '</b><div class="team-fields">' +
      label('Site point name', 'siteName' + index, site.name, 'required') + label('Notes', 'siteNotes' + index, site.notes) + '</div>' +
      (editable ? '<button data-remove-site="' + index + '" type="button">Remove point</button>' : '') + '</div>').join('');
    let url = '';
    try { const address = new URL(directory.mapUrl); if (['http:', 'https:'].includes(address.protocol)) url = address.href; } catch {}
    return page('Project directory', info?.name ?? hooks.local().name, '<form id="team-directory"><fieldset' + (editable ? '' : ' disabled') + '>' +
      '<div class="team-fields">' + label('Project number', 'number', directory.number) + label('Project manager', 'manager', directory.manager) +
      label('Site address', 'siteAddress', directory.siteAddress) + label('Working hours', 'hours', directory.hours) + label('Site map URL', 'mapUrl', directory.mapUrl, 'type="url"') + '</div>' +
      area('Site access instructions', 'accessNotes', directory.accessNotes) + area('General site notes', 'generalNotes', directory.generalNotes) +
      '<h3>Discipline contacts</h3>' + contacts + (editable ? '<button data-team-action="add-contact" type="button">Add contact</button>' : '') +
      '<h3>Site sketch</h3><p>Schematic view for meeting points, delivery access and site notes.</p>' +
      map(directory, editable) + sites +
      (editable ? '<button data-team-action="add-site" type="button">Add site point</button>' : '') + '</fieldset>' +
      (url ? '<a href="' + h(url) + '" target="_blank" rel="noreferrer">Open site map</a>' : '') +
      (editable ? '<button class="primary" type="submit">Save project details</button>' : '') + '</form>');
  }

  function notesPage() {
    return page('Drawing discussion', 'Pins & sticky notes',
      '<div class="row-actions"><button data-team-action="pin">Place a pin</button><button data-team-action="sticky">Place a sticky note</button>' +
      '<button data-team-action="notes-toggle" aria-pressed="' + showNotes + '">Canvas notes</button></div>' +
      '<div class="team-list">' + notes.map(note => '<article class="team-note" style="--note-color:' + displayColor(note.color)[1] + '"><b>' +
        h(note.category) + ' · ' + h(note.type) + (note.resolved_at ? ' · Resolved' : '') + '</b><p>' + h(note.body) + '</p><span>' + h(note.author) +
        ' · ' + h(date(note.created_at)) + '</span><div class="row-actions"><button data-team-note="' + h(note.id) + '">Open discussion</button>' +
        ((note.author_id === user.id || context.info.role === 'owner') ? '<button data-team-resolve="' + h(note.id) + '">' + (note.resolved_at ? 'Reopen' : 'Resolve') + '</button>' : '') + '</div></article>').join('') +
      (notes.length ? '' : '<p>Place a note on the drawing to start a discussion.</p>') + '</div>');
  }

  function progressPage() {
    const member = context?.info;
    const all = !member || member.role === 'owner' || (member.role === 'editor' && member.discipline === 'Project management');
    const mine = all ? progressDisciplines : member.role === 'editor' ? progressDisciplines.filter(name => name === member.discipline) : [];
    const summary = progress.latest.length;
    const average = summary ? Math.round(progress.latest.reduce((sum, entry) => sum + entry.percent, 0) / summary) : 0;
    const latest = new Map(progress.latest.map(entry => [entry.discipline, entry]));
    const report = progressDisciplines.map(name => {
      const row = latest.get(name);
      if (!row && member?.role === 'reviewer') return '';
      return '<article class="progress-card"><header><b>' + h(name) + '</b><strong>' + (row ? row.percent + '%' : '—') + '</strong></header>' +
        (row ? '<progress max="100" value="' + row.percent + '" aria-label="' + h(name) + ' progress"></progress><span>' + h(row.status) + (row.due ? ' · Target ' + h(row.due) : '') +
          '</span><p>' + h(row.note) + '</p><small>' + h(row.author) + ' · ' + h(date(row.createdAt)) + (member?.role === 'reviewer' ? '' : row.visibility === 'reviewers' ? ' · Shared with reviewers' : ' · Team only') + '</small>'
          : '<span>No progress recorded</span>') +
        '<div class="row-actions">' + (mine.includes(name) ? '<button data-progress-update="' + name + '">Update</button>' : '') +
        (member ? '<button data-progress-discuss="' + name + '">Open chat</button>' : '') + '</div></article>';
    }).join('');
    const formBlock = mine.length ? '<details id="progress-editor"><summary>Post a progress update</summary>' +
      form('team-progress', '<div class="team-fields">' +
        choices('Discipline', 'discipline', choiceList(mine), mine.includes(progressDiscipline) ? progressDiscipline : mine[0]) +
        choices('Status', 'status', choiceList(progressStatuses), 'In progress') +
        label('Progress (%)', 'percent', '0', 'type="number" min="0" max="100" step="1" required') +
        label('Target date', 'due', '', 'type="date"') +
        (browserOnly ? '<input type="hidden" name="visibility" value="team">' :
          choices('Visibility', 'visibility', [['team', 'Team only'], ['reviewers', 'Share with invited reviewers']], 'team')) +
        '</div>' + (browserOnly ? '' : '<p>The latest Team-only update hides that discipline from reviewers.</p>') +
        area('Update or blocker', 'note', '', 2000, 'required'), 'Post update') + '</details>' : '';
    return page('Project delivery', 'Discipline progress',
      (summary ? '<p><strong>' + average + '%</strong> average across ' + summary + ' reporting disciplines.</p>' : '<p>No progress has been published for this view.</p>') +
      (!member ? '<p>Updates in this drawing are saved in the current browser.</p>' : '') +
      formBlock + (summary ? '<button data-team-action="export-progress">Export progress CSV</button>' : '') +
      '<div class="progress-grid">' + report + '</div>' +
      (progress.recent.length ? '<details><summary>Recent updates</summary><div class="team-list">' +
        progress.recent.map(row => '<article><b>' + h(row.discipline) + ' · ' + row.percent + '% · ' + h(row.status) + '</b><span>' +
          h(row.author) + ' · ' + h(date(row.createdAt)) + '</span><p>' + h(row.note) + '</p></article>').join('') + '</div></details>' : ''));
  }

  function pilotPage() {
    const info = context?.info;
    const directory = draftDirectory ?? info?.directory ?? hooks.local().directory ?? defaultDirectory();
    const reviewed = Object.values(directory.pilotReview ?? {}).filter(entry => entry?.status === 'verified').length;
    const editable = !info || info.role === 'owner';
    return page('Release readiness', 'Pilot acceptance',
      '<p>' + reviewed + ' of ' + reviewChecks.length + ' checks have evidence marked as reviewed.</p>' +
      '<form id="team-pilot"><fieldset' + (editable ? '' : ' disabled') + '>' +
      reviewChecks.map(item => {
        const saved = directory.pilotReview?.[item.id];
        return '<div class="team-contact"><b>' + h(item.title) + '</b><p>' + h(item.evidence) + '</p>' +
          choices(item.title + ' status', 'status-' + item.id, reviewStatuses, saved?.status ?? 'pending') +
          area('Evidence reference', 'evidence-' + item.id, saved?.evidence ?? '', 2000) + '</div>';
      }).join('') + '</fieldset>' +
      (editable ? '<button type="submit" class="primary">Save pilot review</button>' : '') +
      ' <button type="button" data-team-action="export-pilot">Export review report</button></form>');
  }

  function chat() {
    const note = notes.find(note => note.id === threadNote);
    return page('Team chat', note ? 'Note discussion' : 'Project chat',
      (note ? '<div class="team-thread"><b>' + h(note.category) + ' · ' + h(note.author) + '</b><p>' + h(note.body) + '</p>' +
        '<button data-team-tab="notes">Back to notes</button></div>' : choices('Channel', 'chatChannel', choiceList(disciplines), channel)) +
      '<div id="team-feed" class="team-feed" aria-live="polite"></div><div id="team-reply"></div>' +
      form('team-message', area('Message', 'body', '', 3000, 'required') + '<div class="emoji-tools">' +
        emojis.map(emoji => '<button type="button" data-insert-emoji="' + emoji + '" aria-label="Insert ' + emoji + '">' + emoji + '</button>').join('') +
        '</div>', 'Send message'));
  }

  function renderFeed() {
    const feed = document.querySelector('#team-feed');
    if (!feed) return;
    const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 70;
    feed.innerHTML = messages.map(message => {
      const quoted = messages.find(item => item.id === message.parent_id);
      const reactions = new Map(message.reactions.map(item => [item.emoji, item]));
      return '<article class="team-message"><b>' + h(message.author) + '</b><time>' + h(date(message.created_at)) + '</time>' +
        (message.parent_id ? '<small>Reply to ' + h(quoted?.author ?? 'earlier message') + '</small>' : '') + '<p>' + h(message.body) + '</p>' +
        '<div class="emoji-tools"><button data-team-reply="' + h(message.id) + '">Reply</button>' +
        emojis.map(emoji => '<button data-team-react="' + h(message.id) + '" data-emoji="' + emoji + '" aria-pressed="' + Boolean(reactions.get(emoji)?.mine) +
          '" aria-label="React ' + emoji + '">' + emoji + (reactions.has(emoji) ? ' ' + reactions.get(emoji).count : '') + '</button>').join('') + '</div></article>';
    }).join('') || '<p>No messages in this discussion yet.</p>';
    if (nearBottom) feed.scrollTop = feed.scrollHeight;
  }

  function render() {
    if (!dialog.open) return;
    const tabs = [['projects', 'Projects'], ['directory', 'Directory'], ['pilot', 'Pilot acceptance'], ['progress', 'Progress']];
    if (context) tabs.push(['members', 'People'], ['notes', 'Pins & notes'], ['chat', 'Chat'], ['versions', 'Versions']);
    const content = { projects, directory: directoryPage, pilot: pilotPage, progress: progressPage, members, notes: notesPage, chat, versions };
    if (!tabs.some(([key]) => key === tab)) tab = 'projects';
    body.innerHTML = '<nav class="team-nav" aria-label="Team workspace sections">' + tabs.map(([id, title]) =>
      '<button data-team-tab="' + id + '" aria-current="' + (tab === id ? 'page' : 'false') + '">' + h(title) + '</button>').join('') +
      '</nav><div class="team-main">' + content[tab]() + '<p id="team-notice" class="team-notice" role="status"></p></div>';
    if (tab === 'chat') renderFeed();
  }

  function showNote(id) {
    const note = notes.find(item => item.id === id);
    if (!note) return;
    threadNote = id;
    channel = note.category;
    parent = '';
    messages = [];
    tab = 'chat';
    if (!dialog.open) dialog.showModal();
    render();
    void refreshMessages().catch(error => notice(error.message, true));
  }

  function readDirectory(form) {
    const values = Object.fromEntries(new FormData(form));
    const next = defaultDirectory();
    next.pilotReview = draftDirectory.pilotReview ?? {};
    for (const key of ['number', 'manager', 'siteAddress', 'mapUrl', 'hours', 'accessNotes', 'generalNotes']) next[key] = values[key] ?? '';
    next.contacts = draftDirectory.contacts.map((contact, index) => ({
      name: values['contactName' + index], discipline: values['contactDiscipline' + index], phone: values['contactPhone' + index],
      email: values['contactEmail' + index], hours: values['contactHours' + index], notes: values['contactNotes' + index]
    }));
    next.sites = draftDirectory.sites.map((site, index) => ({ ...site, name: values['siteName' + index], notes: values['siteNotes' + index] }));
    return next;
  }

  async function saveDirectory(next) {
    if (context) {
      const details = await api(prefix(context) + '/directory', 'PUT', { directory: next, version: directoryVersion });
      context.info = details;
      context.project = { ...context.project, directory: details.directory };
      draftDirectory = structuredClone(details.directory);
      directoryVersion = details.directoryVersion;
    } else {
      hooks.saveDirectory(next);
      draftDirectory = next;
    }
    hooks.onVersion();
    render();
  }

  async function submit(event) {
    const element = event.target;
    const values = Object.fromEntries(new FormData(element));
    switch (element.id) {
      case 'team-auth': {
        const result = await api('session', 'POST', { ...values, mode: authMode });
        user = result.user;
        if (result.projectId) {
          pendingInvitation = '';
          await openProject(result.projectId);
          notice('Project access granted.');
        } else await activateTab('projects');
        break;
      }
      case 'team-redeem': {
        const { projectId } = await api('redeem', 'POST', { token: values.token.trim() });
        pendingInvitation = '';
        await openProject(projectId);
        notice('Project access granted.');
        break;
      }
      case 'team-invite': {
        invite = await api(prefix(context) + '/members', 'POST', values);
        const message = invite.delivered ? 'Invitation emailed to ' + invite.email + '.'
          : invite.deliveryFailed ? 'Email delivery failed. You can share this code manually.'
            : invite.token ? 'One-time code created.' : 'Project access granted.';
        if (!invite.token) invite = null;
        await refreshInfo();
        notice(message);
        break;
      }
      case 'team-directory': {
        await saveDirectory(readDirectory(element));
        notice('Project details saved.');
        break;
      }
      case 'team-pilot': {
        const review = Object.fromEntries(reviewChecks.map(({ id }) => [id, { status: values['status-' + id], evidence: values['evidence-' + id] }]));
        await saveDirectory({ ...draftDirectory, pilotReview: validatePilotReview(review) });
        notice('Pilot review saved.');
        break;
      }
      case 'team-progress': {
        const entry = progressInput({ ...values, percent: Number(values.percent) });
        progressDiscipline = entry.discipline;
        if (context) await api(prefix(context) + '/progress', 'POST', entry);
        else hooks.saveProgress([{ ...entry, id: uid(), author: user?.name ?? 'Local project manager', createdAt: isoNow() },
          ...(hooks.local().progressLog ?? [])]);
        await activateTab('progress');
        notice('Progress update posted.');
        break;
      }
      case 'team-message':
        await api(prefix(context) + '/messages', 'POST', { body: values.body, channel, note: threadNote, parent });
        element.reset();
        parent = '';
        document.querySelector('#team-reply').textContent = '';
        await refreshMessages();
        break;
    }
  }

  function prompt(title, html, action, callback) {
    const smallDialog = document.querySelector('#team-task');
    const task = smallDialog.querySelector('form');
    task.innerHTML = '<h2>' + h(title) + '</h2>' + html + '<p id="team-task-error" class="team-notice" role="status"></p><div class="dialog-actions"><button id="team-task-cancel" type="button">Cancel</button><button type="submit" class="primary">' + h(action) + '</button></div>';
    task.querySelector('#team-task-cancel').onclick = () => smallDialog.close();
    task.onsubmit = event => {
      event.preventDefault();
      const button = task.querySelector('[type=submit]');
      button.disabled = true;
      Promise.resolve().then(() => callback(Object.fromEntries(new FormData(task)))).then(() => smallDialog.close())
        .catch(error => { task.querySelector('#team-task-error').textContent = error.message; })
        .finally(() => { button.disabled = false; });
    };
    smallDialog.showModal();
  }

  async function compare(id) {
    const work = context;
    const chosen = work.info.revisions.find(revision => revision.id === id);
    const [old, next] = await Promise.all([chosen.parentId, id].map(item => api(prefix(work) + '/revisions/' + item)));
    const before = new Map(old.drawing.objects.map(item => [item.id, item]));
    const after = new Map(next.drawing.objects.map(item => [item.id, item]));
    const added = [...after.values()].filter(item => !before.has(item.id));
    const removed = [...before.values()].filter(item => !after.has(item.id));
    const changed = [...after.values()].filter(item => before.has(item.id) && JSON.stringify(item) !== JSON.stringify(before.get(item.id)));
    const lists = [['Added', added], ['Removed from this drawing', removed], ['Changed', changed]];
    prompt('Compare v' + old.revision.number + ' with v' + next.revision.number,
      lists.map(([title, entries]) => '<h3>' + title + ' · ' + entries.length + '</h3>' +
        (entries.length ? '<ul>' + entries.slice(0, 30).map(item => '<li>' + h(item.name) + '</li>').join('') + '</ul>' : '')).join(''), 'Done', () => {});
  }

  async function click(event) {
    const button = event.target.closest('button');
    if (!button) {
      const sketch = event.target.closest('[data-site-sketch]');
      if (sketch && tab === 'directory') {
        const bounds = sketch.getBoundingClientRect();
        mappedPoint = { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
        draftDirectory = readDirectory(document.querySelector('#team-directory'));
        render();
        notice('Choose Add site point to label this position.');
      }
      return;
    }
    const data = button.dataset;
    if (data.teamTab) await activateTab(data.teamTab);
    if (data.progressUpdate) {
      progressDiscipline = data.progressUpdate;
      render();
      const editor = document.querySelector('#progress-editor');
      editor.open = true;
      editor.querySelector('[name="percent"]').focus();
    }
    if (data.progressDiscuss) {
      channel = data.progressDiscuss;
      await activateTab('chat');
    }
    if (data.teamOpen) { await openProject(data.teamOpen); dialog.close(); }
    if (data.teamVersion) await openVersion(data.teamVersion, false);
    if (data.teamFork) await openVersion(data.teamFork, true);
    if (data.teamCompare) await compare(data.teamCompare);
    if (data.teamPublish) {
      const work = context;
      const mode = data.mode;
      prompt(mode === 'issue' ? 'Issue read-only snapshot' : 'Submit drawing for review',
        label('Version description', 'label', '', 'required maxlength="150"'), mode === 'issue' ? 'Issue new version' : 'Submit new version', async ({ label }) => {
          const { revision } = await api(prefix(work) + '/revisions/' + data.teamPublish + '/' + mode, 'POST', { label });
          await refreshInfo();
          notice('Saved as v' + revision.number + '.');
        });
    }
    if (data.teamMember) {
      const member = context.info.members.find(person => person.id === data.teamMember);
      prompt('Manage ' + member.name, choices('Access role', 'role', [...roleOptions, ['revoke', 'Revoke project access']], member.role) +
        choices('Discipline', 'discipline', choiceList(disciplines), member.discipline), 'Save access', async values => {
        await api(prefix(context) + '/members/' + member.id, 'PATCH', { ...values, revoke: values.role === 'revoke' });
        await refreshInfo();
      });
    }
    if (data.teamNote) showNote(data.teamNote);
    if (data.teamResolve) {
      const note = notes.find(item => item.id === data.teamResolve);
      await api(prefix(context) + '/notes/' + note.id, 'PATCH', { resolved: !note.resolved_at });
      await refreshNotes();
    }
    if (data.teamReply) {
      parent = data.teamReply;
      const original = messages.find(item => item.id === parent);
      document.querySelector('#team-reply').innerHTML = 'Replying to ' + h(original.author) + ' <button data-team-action="cancel-reply">Clear</button>';
      document.querySelector('#team-message textarea').focus();
    }
    if (data.teamReact) {
      const active = button.getAttribute('aria-pressed') !== 'true';
      await api(prefix(context) + '/messages/' + data.teamReact + '/reaction', 'PUT', { emoji: data.emoji, active });
      await refreshMessages();
    }
    if (data.insertEmoji) {
      const field = document.querySelector('#team-message textarea');
      field.setRangeText(data.insertEmoji, field.selectionStart, field.selectionEnd, 'end');
      field.focus();
    }
    if (data.siteMarker !== undefined) {
      const index = Number(data.siteMarker);
      notice(draftDirectory.sites[index].name + (draftDirectory.sites[index].notes ? ' · ' + draftDirectory.sites[index].notes : ''));
    }
    if (data.removeContact !== undefined || data.removeSite !== undefined) {
      draftDirectory = readDirectory(document.querySelector('#team-directory'));
      if (data.removeContact !== undefined) draftDirectory.contacts.splice(Number(data.removeContact), 1);
      else draftDirectory.sites.splice(Number(data.removeSite), 1);
      render();
    }
    switch (data.teamAction) {
      case 'export-progress': {
        const blob = URL.createObjectURL(new Blob([progressCsv(progress.latest)], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = blob;
        link.download = 'avitplanner-progress.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(blob), 1000);
        break;
      }
      case 'export-pilot': {
        const current = context?.project ?? hooks.local();
        const folder = context?.base.number ?? current.revisions.at(-1)?.number ?? 0;
        const report = acceptanceReport(current, 'v' + folder);
        const blob = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = blob;
        link.download = 'avitplanner-pilot-review.txt';
        link.click();
        setTimeout(() => URL.revokeObjectURL(blob), 1000);
        notice('Exported the saved review.');
        break;
      }
      case 'auth-mode': authMode = authMode === 'login' ? 'register' : 'login'; render(); break;
      case 'local': await leave(); dialog.close(); break;
      case 'logout': await leave(); await api('session', 'DELETE'); user = null; list = []; await activateTab('projects'); break;
      case 'share': {
        const local = hooks.local();
        const info = await api('projects', 'POST', { name: local.name, building: local.building, floor: local.floor, drawing: local.drawing, directory: local.directory, progressLog: local.progressLog });
        await openProject(info.id);
        dialog.close();
        break;
      }
      case 'copy-invite':
        try {
          await navigator.clipboard.writeText(invite.token);
          notice('Invitation code copied.');
        } catch {
          document.querySelector('[aria-label="Invitation code"]').select();
          notice('Invitation code selected.');
        }
        break;
      case 'add-contact':
        draftDirectory = readDirectory(document.querySelector('#team-directory'));
        draftDirectory.contacts.push({ name: '', discipline: 'General', phone: '', email: '', hours: '', notes: '' });
        render();
        break;
      case 'add-site':
        draftDirectory = readDirectory(document.querySelector('#team-directory'));
        draftDirectory.sites.push({ ...(mappedPoint ?? { x: 0.5, y: 0.5 }), name: '', notes: '' });
        mappedPoint = null;
        render();
        break;
      case 'notes-toggle': showNotes = !showNotes; hooks.onNotes(); render(); break;
      case 'pin':
      case 'sticky': dialog.close(); hooks.placeNote(data.teamAction); break;
      case 'cancel-reply': parent = ''; document.querySelector('#team-reply').textContent = ''; break;
    }
  }

  body.addEventListener('submit', event => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    void submit(event).catch(error => notice(error.message, true)).finally(() => { submitting = false; });
  });
  body.addEventListener('click', event => {
    if (event.target.closest('button[type="submit"]')) return;
    void click(event).catch(error => notice(error.message, true));
  });
  body.addEventListener('change', event => {
    if (event.target.name !== 'chatChannel') return;
    channel = event.target.value;
    messages = [];
    parent = '';
    document.querySelector('#team-reply').textContent = '';
    renderFeed();
    void refreshMessages().catch(error => notice(error.message, true));
  });
  document.querySelector('#close-team').onclick = () => dialog.close();
  setInterval(() => {
    if (!context || document.hidden) return;
    if (showNotes || (dialog.open && tab === 'notes')) void refreshNotes().catch(() => {});
    if (dialog.open && tab === 'chat') void refreshMessages().catch(() => {});
  }, 2800);
  window.addEventListener('beforeunload', event => {
    if (dirty(context)) { event.preventDefault(); event.returnValue = ''; }
  });

  return {
    open, start, leave, flush, updateDrawing, canEdit, showNote, get active() { return context; },
    get notes() { return showNotes ? notes : []; }, get showNotes() { return showNotes; },
    async addNote(type, anchor, { body, color, category }) {
      await api(prefix(context) + '/notes', 'POST', { type, anchor, body, color, category });
      await refreshNotes();
    },
    noteFields() {
      return area('Note', 'body', '', 2000, 'required autofocus') +
        choices('Colour', 'color', Object.entries(noteColors).map(([name, settings]) => [name, settings[0]]), 'amber') +
        choices('Discipline', 'category', choiceList(disciplines), context?.info.discipline ?? 'General');
    }
  };
}
