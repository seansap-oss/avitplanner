import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { validateDrawing } from './public/model.js';
import { validatePilotReview } from './public/pilot-review.js';
import { currentProgress, progressInput, teamDisciplines } from './public/progress.js';

const roles = new Set(['editor', 'reviewer']);
const colors = new Set(['amber', 'blue', 'green', 'rose', 'violet']);
const icons = new Set(['👍', '✅', '👀', '🎉', '❤️', '🔧']);
const disciplines = new Set(teamDisciplines);
const sessionAge = 7 * 86400;
const stamp = () => new Date().toISOString();
const randomToken = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const id = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, maximum, required = false) {
  if (typeof value !== 'string' || value.length > maximum || (required && !value.trim())) throw new ApiError(400, 'Check the required fields and their lengths.');
  return value.trim();
}

function email(value) {
  const normalized = text(value, 254, true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new ApiError(400, 'Enter a valid email address.');
  return normalized;
}

function secret(password, salt) {
  return scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
}

function drawingJson(drawing) {
  try {
    validateDrawing(drawing);
  } catch (error) {
    throw new ApiError(400, error.message);
  }
  if (drawing.objects.some(item => item.kind === 'media' || item.production?.media)) {
    throw new ApiError(400, 'This drawing contains browser-local media. Share a working copy after removing the media from that copy.');
  }
  if (drawing.objects.some(item => item.kind === 'media')) {
    throw new ApiError(400, 'This drawing contains browser-local media. Share a working copy after removing the media from that copy.');
  }
  return JSON.stringify(drawing);
}

const defaultDirectory = () => ({
  number: '', manager: '', siteAddress: '', mapUrl: '', hours: '', accessNotes: '', generalNotes: '',
  contacts: [], sites: [], pilotReview: {}
});

function directory(body) {
  const result = defaultDirectory();
  for (const key of ['number', 'manager', 'siteAddress', 'hours', 'accessNotes', 'generalNotes', 'mapUrl']) {
    result[key] = text(body[key] ?? '', ['accessNotes', 'generalNotes'].includes(key) ? 4000 : 500);
  }
  if (result.mapUrl) {
    let link;
    try { link = new URL(result.mapUrl); } catch { throw new ApiError(400, 'Enter a complete site map URL.'); }
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) throw new ApiError(400, 'Enter a public-facing HTTP or HTTPS map URL.');
  }
  if (!Array.isArray(body.contacts) || body.contacts.length > 50 || !Array.isArray(body.sites) || body.sites.length > 100) throw new ApiError(400, 'The directory accepts up to 50 contacts and 100 site points.');
  result.contacts = body.contacts.map(contact => ({
    name: text(contact.name, 120, true),
    discipline: disciplines.has(contact.discipline) ? contact.discipline : 'General',
    phone: text(contact.phone ?? '', 60), email: contact.email ? email(contact.email) : '',
    hours: text(contact.hours ?? '', 150), notes: text(contact.notes ?? '', 500)
  }));
  result.sites = body.sites.map(site => {
    if (!Number.isFinite(site.x) || !Number.isFinite(site.y) || site.x < 0 || site.x > 1 || site.y < 0 || site.y > 1) throw new ApiError(400, 'Site points must be inside the sketch.');
    return { x: site.x, y: site.y, name: text(site.name, 120, true), notes: text(site.notes ?? '', 500) };
  });
  try { result.pilotReview = validatePilotReview(body.pilotReview); } catch (error) { throw new ApiError(400, error.message); }
  return result;
}

export function createCollaboration(databasePath, { hosted = false, sendInvitation = null, bootstrapEmail, bootstrapToken } = {}) {
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      salt TEXT NOT NULL, password TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expiry INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, building TEXT NOT NULL, floor TEXT NOT NULL,
      directory TEXT NOT NULL, directory_version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS members (
      project_id TEXT NOT NULL REFERENCES projects(id), user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL CHECK(role IN ('owner', 'editor', 'reviewer')), discipline TEXT NOT NULL,
      PRIMARY KEY(project_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS invites (
      token TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), email TEXT NOT NULL,
      role TEXT NOT NULL, discipline TEXT NOT NULL, expiry INTEGER NOT NULL, redeemed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS revisions (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      author_id TEXT NOT NULL REFERENCES users(id), parent_id TEXT REFERENCES revisions(id),
      number INTEGER NOT NULL, visibility TEXT NOT NULL CHECK(visibility IN ('draft', 'review', 'issued')),
      label TEXT NOT NULL, created_at TEXT NOT NULL, content TEXT NOT NULL, digest TEXT NOT NULL,
      client_save TEXT, UNIQUE(project_id, number), UNIQUE(project_id, author_id, client_save)
    );
    CREATE TRIGGER IF NOT EXISTS revisions_no_update BEFORE UPDATE ON revisions
      BEGIN SELECT RAISE(ABORT, 'Revisions are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS revisions_no_delete BEFORE DELETE ON revisions
      BEGIN SELECT RAISE(ABORT, 'Revisions are immutable'); END;
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), author_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL, color TEXT NOT NULL, category TEXT NOT NULL, body TEXT NOT NULL, anchor TEXT NOT NULL, created_at TEXT NOT NULL,
      resolved_at TEXT, resolved_by TEXT REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), author_id TEXT NOT NULL REFERENCES users(id),
      note_id TEXT REFERENCES notes(id), parent_id TEXT REFERENCES messages(id), channel TEXT NOT NULL,
      body TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reactions (
      message_id TEXT NOT NULL REFERENCES messages(id), user_id TEXT NOT NULL REFERENCES users(id), emoji TEXT NOT NULL,
      PRIMARY KEY(message_id,user_id,emoji)
    );
    CREATE TABLE IF NOT EXISTS audit (
      project_id TEXT NOT NULL REFERENCES projects(id), user_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS progress_updates (
      sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE,
      project_id TEXT NOT NULL REFERENCES projects(id), author_id TEXT NOT NULL REFERENCES users(id),
      discipline TEXT NOT NULL, status TEXT NOT NULL, percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100),
      visibility TEXT NOT NULL CHECK(visibility IN ('team', 'reviewers')), note TEXT NOT NULL, due TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS progress_scope ON progress_updates(project_id, discipline, sequence DESC);
    CREATE TRIGGER IF NOT EXISTS progress_no_update BEFORE UPDATE ON progress_updates
      BEGIN SELECT RAISE(ABORT, 'Progress entries are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS progress_no_delete BEFORE DELETE ON progress_updates
      BEGIN SELECT RAISE(ABORT, 'Progress entries are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit
      BEGIN SELECT RAISE(ABORT, 'Audit events are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit
      BEGIN SELECT RAISE(ABORT, 'Audit events are immutable'); END;
    CREATE INDEX IF NOT EXISTS revisions_scope ON revisions(project_id, visibility, author_id, number);
    CREATE INDEX IF NOT EXISTS messages_scope ON messages(project_id, channel, note_id, created_at);
  `);

  const one = (query, ...params) => db.prepare(query).get(...params);
  const all = (query, ...params) => db.prepare(query).all(...params);
  const write = (query, ...params) => db.prepare(query).run(...params);
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function audit(project, user, action, detail) {
    write('INSERT INTO audit VALUES(?,?,?,?,?)', project, user, action, detail, stamp());
  }

  function requireMember(project, user, permission) {
    const member = one('SELECT role, discipline FROM members WHERE project_id=? AND user_id=?', project, user.id);
    if (!member) throw new ApiError(404, 'Project unavailable.');
    if (permission === 'owner' && member.role !== 'owner') throw new ApiError(403, 'Only the project owner can do that.');
    if (permission === 'edit' && member.role === 'reviewer') throw new ApiError(403, 'Reviewers can comment and annotate. Drawing changes need editor access.');
    return member;
  }

  function revisionFor(project, revision, user) {
    const row = one("SELECT r.*, u.name AS author FROM revisions r JOIN users u ON u.id=r.author_id WHERE r.project_id=? AND r.id=? AND (r.visibility!='draft' OR r.author_id=?)", project, revision, user.id);
    if (!row) throw new ApiError(404, 'Drawing version unavailable.');
    return row;
  }

  function revisionInfo(row) {
    return {
      id: row.id, number: row.number, parentId: row.parent_id, visibility: row.visibility, label: row.label,
      createdAt: row.created_at, digest: row.digest, author: row.author, authorId: row.author_id
    };
  }

  function appendRevision(project, user, { parent = null, visibility, label, content, clientSave = null }) {
    const revision = randomUUID();
    const { number } = one('SELECT COALESCE(MAX(number),0)+1 AS number FROM revisions WHERE project_id=?', project);
    write('INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?,?,?,?)', revision, project, user.id, parent, number, visibility, label, stamp(), content, hash(content), clientSave);
    if (visibility !== 'draft') audit(project, user.id, visibility, revision);
    return revisionInfo(revisionFor(project, revision, user));
  }

  function safeUser(row) {
    return { id: row.id, email: row.email, name: row.name };
  }

  const cookieName = hosted ? '__Host-avit_session' : 'avit_session';
  const cookieFlags = '; HttpOnly; SameSite=Strict; Path=/' + (hosted ? '; Secure' : '');
  const sessionStatus = user => ({ user, hosted, emailInvites: Boolean(sendInvitation) });
  function cookieToken(request) {
    const token = (request.headers.cookie ?? '').split(';').map(pair => pair.trim()).find(pair => pair.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  }

  function authenticate(request) {
    const token = cookieToken(request);
    if (!token) return null;
    return one('SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token=? AND s.expiry>?', hash(token), Date.now()) ?? null;
  }

  function startSession(request, response, user) {
    const token = randomToken();
    const previous = cookieToken(request);
    if (previous) write('DELETE FROM sessions WHERE token=?', hash(previous));
    write('DELETE FROM sessions WHERE expiry<=?', Date.now());
    write('INSERT INTO sessions VALUES(?,?,?)', hash(token), user.id, Date.now() + sessionAge * 1000);
    response.setHeader('Set-Cookie', cookieName + '=' + token + cookieFlags + '; Max-Age=' + sessionAge);
    return safeUser(user);
  }

  const attempts = new Map();
  function rateLimit(request) {
    const address = request.socket.remoteAddress ?? 'local';
    const now = Date.now();
    for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key);
    const record = attempts.get(address) ?? { count: 0, expires: now + 60000 };
    if (record.count >= 30) throw new ApiError(429, 'Wait a minute before attempting to sign in again.');
    record.count++;
    attempts.set(address, record);
  }

  function findInvite(token, address) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    return one('SELECT * FROM invites WHERE token=? AND email=? AND redeemed=0 AND expiry>?', hash(token), address, Date.now()) ?? null;
  }

  function claimInvite(invite, user) {
    write('INSERT OR IGNORE INTO members VALUES(?,?,?,?)', invite.project_id, user.id, invite.role, invite.discipline);
    write('UPDATE invites SET redeemed=1 WHERE token=?', invite.token);
    audit(invite.project_id, user.id, 'accept-invite', invite.role);
    return invite.project_id;
  }

  function redeem(token, user) {
    return transaction(() => {
      const invite = findInvite(token, user.email);
      if (!invite) throw new ApiError(403, 'This invitation is expired, already used, or assigned to another email.');
      return { projectId: claimInvite(invite, user) };
    });
  }

  function projectInfo(project, user, member) {
    const record = one('SELECT * FROM projects WHERE id=?', project);
    const members = all('SELECT u.id,u.name,u.email,m.role,m.discipline FROM members m JOIN users u ON u.id=m.user_id WHERE m.project_id=? ORDER BY u.name', project);
    const revisions = all("SELECT r.id,r.number,r.parent_id,r.visibility,r.label,r.created_at,r.digest,r.author_id,u.name AS author FROM revisions r JOIN users u ON u.id=r.author_id WHERE project_id=? AND (visibility!='draft' OR author_id=?) ORDER BY number DESC", project, user.id).map(revisionInfo);
    return { id: project, name: record.name, building: record.building, floor: record.floor, role: member.role, discipline: member.discipline,
      directory: JSON.parse(record.directory), directoryVersion: record.directory_version, members, revisions };
  }

  function appendProgress(project, user, update) {
    const entry = randomUUID();
    write('INSERT INTO progress_updates(id,project_id,author_id,discipline,status,percent,visibility,note,due,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      entry, project, user.id, update.discipline, update.status, update.percent, update.visibility, update.note, update.due, stamp());
    audit(project, user.id, 'progress-update', entry);
    return entry;
  }

  function noteInfo(project, note) {
    if (!note) return null;
    const row = one('SELECT id FROM notes WHERE project_id=? AND id=?', project, note);
    if (!row) throw new ApiError(404, 'Note unavailable.');
    return row.id;
  }

  async function handle(method, segments, url, body, request, response) {
    const [area, project, section, target, extra] = segments;
    if (segments.length > 5) throw new ApiError(404, 'Action unavailable.');
    if (area === 'session' && !project) {
      if (method === 'GET') return sessionStatus(authenticate(request));
      if (method === 'POST') {
        rateLimit(request);
        const address = email(body.email);
        const password = text(body.password, 128, true);
        let user = one('SELECT * FROM users WHERE email=?', address);
        let projectId = null;
        if (body.mode === 'register') {
          if (password.length < 10) throw new ApiError(400, 'Use a password with at least 10 characters.');
          if (user) throw new ApiError(409, 'That account already exists. Sign in to continue.');
          const salt = randomBytes(16).toString('hex');
          user = { id: randomUUID(), email: address, name: text(body.name, 120, true), salt };
          transaction(() => {
            const access = typeof body.token === 'string' && body.token.length < 200 ? body.token.trim() : '';
            const invite = findInvite(access, address);
            const bootstrap = hosted && address === bootstrapEmail && bootstrapToken && access &&
              timingSafeEqual(Buffer.from(hash(access), 'hex'), Buffer.from(hash(bootstrapToken), 'hex')) &&
              !one('SELECT 1 FROM users LIMIT 1');
            if ((hosted || access) && !invite && !bootstrap) throw new ApiError(403, 'Use a valid invitation for this email address.');
            write('INSERT INTO users VALUES(?,?,?,?,?)', user.id, user.email, user.name, salt, secret(password, salt).toString('hex'));
            if (invite) projectId = claimInvite(invite, user);
          });
        } else if (body.mode === 'login') {
          const actual = secret(password, user?.salt ?? 'a1b2c3d4e5f60000a1b2c3d4e5f60000');
          const expected = user ? Buffer.from(user.password, 'hex') : Buffer.alloc(64);
          if (!timingSafeEqual(actual, expected) || !user) throw new ApiError(401, 'Email or password is incorrect.');
        } else throw new ApiError(400, 'Choose sign in or create account.');
        return { ...sessionStatus(startSession(request, response, user)), projectId };
      }
      if (method === 'DELETE') {
        const token = cookieToken(request);
        if (token) write('DELETE FROM sessions WHERE token=?', hash(token));
        response.setHeader('Set-Cookie', cookieName + '=' + cookieFlags + '; Max-Age=0');
        return sessionStatus(null);
      }
    }
    const user = authenticate(request);
    if (!user) throw new ApiError(401, 'Sign in to use the team workspace.');
    if (area === 'redeem' && method === 'POST' && !project) return redeem(body.token, user);
    if (area !== 'projects') throw new ApiError(404, 'Action unavailable.');
    if (!project && method === 'GET') {
      return { projects: all('SELECT p.id,p.name,p.building,p.floor,m.role FROM projects p JOIN members m ON p.id=m.project_id WHERE m.user_id=? ORDER BY p.name', user.id) };
    }
    if (!project && method === 'POST') {
      const content = drawingJson(body.drawing);
      const projectId = randomUUID();
      let recent = [];
      if (body.progressLog !== undefined) {
        if (!Array.isArray(body.progressLog) || body.progressLog.length > 150) throw new ApiError(400, 'Share up to 150 recent progress updates at a time.');
        try { recent = body.progressLog.map(progressInput).reverse(); } catch (error) { throw new ApiError(400, error.message); }
      }
      return transaction(() => {
        write('INSERT INTO projects(id,name,building,floor,directory) VALUES(?,?,?,?,?)', projectId, text(body.name, 150, true),
          text(body.building, 150, true), text(body.floor, 150, true), JSON.stringify(directory(body.directory ?? defaultDirectory())));
        write('INSERT INTO members VALUES(?,?,?,?)', projectId, user.id, 'owner', 'Project management');
        appendRevision(projectId, user, { visibility: 'issued', label: 'Initial shared drawing', content });
        for (const update of recent) appendProgress(projectId, user, update);
        return projectInfo(projectId, user, { role: 'owner', discipline: 'Project management' });
      });
    }
    if (!id(project)) throw new ApiError(404, 'Project unavailable.');
    const member = requireMember(project, user);
    if (!section && method === 'GET') return projectInfo(project, user, member);
    if (section === 'progress' && !target && method === 'GET') {
      const columns = 'p.id,p.discipline,p.status,p.percent,p.visibility,p.note,p.due,p.created_at AS createdAt,u.name AS author';
      const scope = member.role === 'reviewer' ? " AND p.visibility='reviewers' AND (SELECT q.visibility FROM progress_updates q WHERE q.project_id=p.project_id AND q.discipline=p.discipline ORDER BY q.sequence DESC LIMIT 1)='reviewers'" : '';
      const base = ' FROM progress_updates p JOIN users u ON u.id=p.author_id WHERE p.project_id=?' + scope;
      const recent = all('SELECT ' + columns + base + ' ORDER BY p.sequence DESC LIMIT 150', project);
      const latest = all('SELECT ' + columns + base + ' AND p.sequence=(SELECT MAX(q.sequence) FROM progress_updates q WHERE q.project_id=p.project_id AND q.discipline=p.discipline' +
        ')', project);
      return { latest: currentProgress(latest), recent };
    }
    if (section === 'progress' && !target && method === 'POST') {
      requireMember(project, user, 'edit');
      let update;
      try { update = progressInput(body); } catch (error) { throw new ApiError(400, error.message); }
      const managesAll = member.role === 'owner' || member.discipline === 'Project management';
      if (!managesAll && member.discipline !== update.discipline) throw new ApiError(403, 'Post updates for your assigned discipline.');
      return transaction(() => ({ id: appendProgress(project, user, update) }));
    }
    if (section === 'directory' && method === 'PUT' && !target) {
      requireMember(project, user, 'owner');
      const next = directory(body.directory);
      return transaction(() => {
        if (!Number.isInteger(body.version) || !write('UPDATE projects SET directory=?,directory_version=directory_version+1 WHERE id=? AND directory_version=?', JSON.stringify(next), project, body.version).changes) {
          throw new ApiError(409, 'The directory changed in another session. Reopen it before saving.');
        }
        audit(project, user.id, 'directory', 'Updated site and contact details');
        return projectInfo(project, user, member);
      });
    }
    if (section === 'members' && !target && method === 'POST') {
      requireMember(project, user, 'owner');
      const role = roles.has(body.role) ? body.role : null;
      const discipline = disciplines.has(body.discipline) ? body.discipline : null;
      if (!role || !discipline) throw new ApiError(400, 'Choose a valid role and discipline.');
      const identifier = text(body.identifier, 254, true);
      if (id(identifier)) {
        const person = one('SELECT id FROM users WHERE id=?', identifier);
        if (!person) throw new ApiError(404, 'That user ID is unavailable.');
        return transaction(() => {
          if (!write('INSERT OR IGNORE INTO members VALUES(?,?,?,?)', project, person.id, role, discipline).changes) throw new ApiError(409, 'That person already has project access.');
          audit(project, user.id, 'grant', person.id);
          return { granted: true };
        });
      }
      const address = email(identifier);
      if (body.delivery === 'email' && !sendInvitation) throw new ApiError(400, 'Email delivery is unavailable on this server. Create a code to share manually.');
      const token = randomToken();
      write('INSERT INTO invites(token,project_id,email,role,discipline,expiry) VALUES(?,?,?,?,?,?)', hash(token), project, address, role, discipline, Date.now() + 48 * 3600000);
      audit(project, user.id, 'invite', role);
      if (body.delivery === 'email') {
        try {
          const info = one('SELECT name FROM projects WHERE id=?', project);
          await sendInvitation({ email: address, token, project: info.name, inviter: user.name });
          audit(project, user.id, 'invite-email', role);
          return { email: address, delivered: true };
        } catch (error) {
          console.error('Invitation delivery failed:', error.code ?? error.name);
          return { token, email: address, deliveryFailed: true };
        }
      }
      return { token, email: address };
    }
    if (section === 'members' && target && !extra && method === 'PATCH') {
      requireMember(project, user, 'owner');
      if (target === user.id) throw new ApiError(400, 'The owner must retain project access.');
      const role = roles.has(body.role) ? body.role : null;
      const discipline = disciplines.has(body.discipline) ? body.discipline : null;
      if (body.revoke === true) {
        if (!write('DELETE FROM members WHERE project_id=? AND user_id=?', project, target).changes) throw new ApiError(404, 'Member unavailable.');
        const person = one('SELECT email FROM users WHERE id=?', target);
        if (person) write('UPDATE invites SET redeemed=1 WHERE project_id=? AND email=?', project, person.email);
        audit(project, user.id, 'revoke', target);
      } else {
        if (!role || !discipline) throw new ApiError(400, 'Choose a valid role and discipline.');
        if (!write('UPDATE members SET role=?,discipline=? WHERE project_id=? AND user_id=?', role, discipline, project, target).changes) throw new ApiError(404, 'Member unavailable.');
        audit(project, user.id, 'update-member', target);
      }
      return { project: projectInfo(project, user, member) };
    }
    if (section === 'revisions' && target && method === 'GET' && !extra) {
      const row = revisionFor(project, target, user);
      return { revision: revisionInfo(row), drawing: JSON.parse(row.content) };
    }
    if (section === 'revisions' && !target && method === 'POST') {
      requireMember(project, user, 'edit');
      if (!id(body.parentId) || !id(body.saveId)) throw new ApiError(400, 'A valid base version and save ID are required.');
      return transaction(() => {
        const parent = revisionFor(project, body.parentId, user);
        const existing = one('SELECT id FROM revisions WHERE project_id=? AND author_id=? AND client_save=?', project, user.id, body.saveId);
        if (existing) return { revision: revisionInfo(revisionFor(project, existing.id, user)) };
        const content = drawingJson(body.drawing);
        const label = text(body.label ?? 'Autosave', 150, true);
        return { revision: appendRevision(project, user, { parent: parent.id, visibility: 'draft', content, label, clientSave: body.saveId }) };
      });
    }
    if (section === 'revisions' && target && ['issue', 'review'].includes(extra) && method === 'POST') {
      requireMember(project, user, extra === 'issue' ? 'owner' : 'edit');
      return transaction(() => {
        const parent = revisionFor(project, target, user);
        return { revision: appendRevision(project, user, { parent: parent.id, visibility: extra === 'issue' ? 'issued' : 'review',
          content: parent.content, label: text(body.label, 150, true) }) };
      });
    }
    if (section === 'notes' && !target && method === 'GET') {
      return { notes: all('SELECT n.*,u.name AS author FROM notes n JOIN users u ON u.id=n.author_id WHERE n.project_id=? ORDER BY n.created_at', project)
        .map(row => ({ ...row, anchor: JSON.parse(row.anchor) })) };
    }
    if (section === 'notes' && !target && method === 'POST') {
      const { anchor } = body;
      const coordinate = value => Number.isFinite(value) && Math.abs(value) <= 1e12;
      if (!anchor || !coordinate(anchor.x) || !coordinate(anchor.y) || (anchor.object && (typeof anchor.object !== 'string' || !/^[\w-]{1,100}$/.test(anchor.object) || !coordinate(anchor.dx) || !coordinate(anchor.dy)))) throw new ApiError(400, 'Choose a valid note position.');
      if (!['pin', 'sticky'].includes(body.type) || !colors.has(body.color) || !disciplines.has(body.category)) throw new ApiError(400, 'Choose a valid note type and colour.');
      const noteId = randomUUID();
      write('INSERT INTO notes(id,project_id,author_id,type,color,category,body,anchor,created_at) VALUES(?,?,?,?,?,?,?,?,?)', noteId, project,
        user.id, body.type, body.color, body.category, text(body.body, 2000, true),
        JSON.stringify({ x: anchor.x, y: anchor.y, ...(anchor.object ? { object: anchor.object, dx: anchor.dx, dy: anchor.dy } : {}) }), stamp());
      return { id: noteId };
    }
    if (section === 'notes' && target && !extra && method === 'PATCH') {
      const note = one('SELECT author_id FROM notes WHERE project_id=? AND id=?', project, target);
      if (!note) throw new ApiError(404, 'Note unavailable.');
      if (note.author_id !== user.id && member.role !== 'owner') throw new ApiError(403, 'The note author or project owner can change its status.');
      if (typeof body.resolved !== 'boolean') throw new ApiError(400, 'Choose a valid note status.');
      write('UPDATE notes SET resolved_at=?,resolved_by=? WHERE project_id=? AND id=?', body.resolved ? stamp() : null, body.resolved ? user.id : null, project, target);
      audit(project, user.id, body.resolved ? 'resolve-note' : 'reopen-note', target);
      return { resolved: body.resolved };
    }
    if (section === 'messages' && !target && ['GET', 'POST'].includes(method)) {
      const channel = method === 'GET' ? url.searchParams.get('channel') ?? 'General' : body.channel;
      if (!disciplines.has(channel)) throw new ApiError(400, 'Choose a valid discussion channel.');
      const note = noteInfo(project, method === 'GET' ? url.searchParams.get('note') : body.note);
      if (method === 'GET') {
        const rows = all('SELECT m.*,u.name AS author FROM messages m JOIN users u ON u.id=m.author_id WHERE m.project_id=? AND m.channel=? AND m.note_id IS ? ORDER BY m.created_at DESC,m.rowid DESC LIMIT 150', project, channel, note).reverse();
        return { messages: rows.map(row => ({ ...row, reactions: all('SELECT emoji,COUNT(*) AS count,MAX(user_id=?) AS mine FROM reactions WHERE message_id=? GROUP BY emoji', user.id, row.id) })) };
      }
      if (body.parent && !one('SELECT 1 FROM messages WHERE project_id=? AND id=? AND channel=? AND note_id IS ?', project, body.parent, channel, note)) throw new ApiError(404, 'Reply thread unavailable.');
      const messageId = randomUUID();
      write('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)', messageId, project, user.id, note, body.parent || null, channel, text(body.body, 3000, true), stamp());
      return { id: messageId };
    }
    if (section === 'messages' && target && extra === 'reaction' && method === 'PUT') {
      if (!icons.has(body.emoji) || typeof body.active !== 'boolean') throw new ApiError(400, 'Choose a supported reaction.');
      if (!one('SELECT 1 FROM messages WHERE project_id=? AND id=?', project, target)) throw new ApiError(404, 'Message unavailable.');
      if (body.active) write('INSERT OR IGNORE INTO reactions VALUES(?,?,?)', target, user.id, body.emoji);
      else write('DELETE FROM reactions WHERE message_id=? AND user_id=? AND emoji=?', target, user.id, body.emoji);
      return { ok: true };
    }
    throw new ApiError(404, 'Action unavailable.');
  }

  async function api(request, response, url) {
    try {
      let body = {};
      const method = request.method;
      if (method !== 'GET') {
        if (request.headers.origin !== url.origin) throw new ApiError(403, 'Submit this action from the planner.');
        if (method !== 'DELETE') {
          if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw new ApiError(415, 'This action requires JSON.');
          const chunks = [];
          let size = 0;
          for await (const chunk of request) {
            size += chunk.length;
            if (size > 8 * 1024 ** 2) throw new ApiError(413, 'This drawing exceeds the local team API size limit.');
            chunks.push(chunk);
          }
          try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new ApiError(400, 'Invalid request data.'); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Invalid request data.');
        }
      }
      const result = await handle(method, url.pathname.slice('/api/'.length).split('/'), url, body, request, response);
      return send(response, 200, result);
    } catch (error) {
      if (!(error instanceof ApiError)) console.error('Team workspace request failed:', error.code ?? error.name);
      return send(response, error.status ?? 500, { error: error.status ? error.message : 'The team workspace could not save this action.' });
    }
  }

  function send(response, status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    response.end(JSON.stringify(body));
  }

  return { api, ready: () => one('SELECT 1 AS alive').alive === 1, close: () => db.close() };
}
