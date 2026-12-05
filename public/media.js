import { uid } from './model.js';

const FORMATS = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp'], ['gif', 'image/gif'],
  ['mp4', 'video/mp4'], ['webm', 'video/webm'], ['ogg', 'video/ogg'], ['ogv', 'video/ogg']
]);
const accepted = new Set(FORMATS.values());
const MAX_FILE = 30 * 1024 ** 2;
const MAX_BACKUP = 100 * 1024 ** 2;
const mediaId = /^[a-f0-9-]{36}$/i;

function readAsData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the media file.'));
    reader.readAsDataURL(blob);
  });
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('avitplanner-media', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('media', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Browser media storage is unavailable.'));
  });
}

function loadElement(element, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 12000);
    function finish(ok) {
      clearTimeout(timer);
      element.removeEventListener(event, success);
      element.removeEventListener('error', failure);
      if (ok) resolve();
      else reject(new Error('This browser could not decode the selected image or video.'));
    }
    const success = () => finish(true);
    const failure = () => finish(false);
    element.addEventListener(event, success, { once: true });
    element.addEventListener('error', failure, { once: true });
  });
}

function pixelDimensions(element) {
  return { width: element.videoWidth || element.naturalWidth, height: element.videoHeight || element.naturalHeight };
}

function picture(element, maxEdge = 640) {
  const { width, height } = pixelDimensions(element);
  if (!width || !height || ('readyState' in element && element.readyState < 2)) return '';
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const frame = document.createElement('canvas');
  frame.width = Math.max(1, Math.round(width * scale));
  frame.height = Math.max(1, Math.round(height * scale));
  frame.getContext('2d').drawImage(element, 0, 0, frame.width, frame.height);
  return frame.toDataURL('image/png');
}

function referencedIds(project) {
  return [...new Set([project.drawing, ...project.revisions.map(revision => revision.drawing)]
    .flatMap(drawing => drawing.objects.flatMap(item => [item.media?.id, item.production?.media].filter(Boolean))))];
}

export function createMediaLibrary(onChange) {
  let database;
  const loaded = new Map();
  const waiting = new Map();
  const unavailable = new Set();

  async function access(mode, input, storeMethod) {
    database ??= openDatabase();
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('media', mode);
      const request = tx.objectStore('media')[storeMethod](input);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(new Error('The browser could not save or read the media file.'));
      tx.onerror = () => reject(new Error('Media storage is unavailable or full.'));
    });
  }

  async function decode(record) {
    const video = record.mime.startsWith('video/');
    const element = document.createElement(video ? 'video' : 'img');
    const url = URL.createObjectURL(record.blob);
    if (video) {
      element.muted = true;
      element.loop = true;
      element.playsInline = true;
      element.preload = 'auto';
    }
    try {
      const reply = loadElement(element, video ? 'loadeddata' : 'load');
      element.src = url;
      await reply;
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    const entry = { ...record, element, url, video, poster: picture(element), ...pixelDimensions(element) };
    if (video) {
      let frameToken = null;
      let lastUpdate = 0;
      const onFrame = now => {
        frameToken = null;
        if (now - lastUpdate >= 140) {
          entry.poster = picture(element, 360);
          lastUpdate = now;
          onChange(record.id, false);
        }
        if (!element.paused) frameToken = requestAnimationFrame(onFrame);
      };
      element.addEventListener('play', () => { if (frameToken === null) frameToken = requestAnimationFrame(onFrame); });
      for (const event of ['seeked', 'pause']) {
        element.addEventListener(event, () => {
          entry.poster = picture(element);
          onChange(record.id, false);
        });
      }
    }
    return entry;
  }

  async function get(id) {
    if (loaded.has(id)) return loaded.get(id);
    if (!waiting.has(id) && !unavailable.has(id)) {
      waiting.set(id, access('readonly', id, 'get').then(record => record ? decode(record) : null).then(entry => {
        if (entry) loaded.set(id, entry);
        else unavailable.add(id);
        onChange(id, true);
        return entry;
      }).catch(() => {
        unavailable.add(id);
        onChange(id, true);
        return null;
      }).finally(() => waiting.delete(id)));
    }
    return waiting.get(id) ?? null;
  }

  async function importFile(file) {
    const mime = accepted.has(file.type) ? file.type : FORMATS.get(file.name.split('.').at(-1).toLowerCase());
    if (!accepted.has(mime)) throw new Error('Choose a PNG, JPEG, WebP, GIF, MP4, WebM or Ogg video.');
    if (!file.size || file.size > MAX_FILE) throw new Error('Choose a media file no larger than 30 MB.');
    const record = { id: uid(), name: file.name.slice(0, 200), mime, blob: file.slice(0, file.size, mime) };
    const entry = await decode(record);
    try { await access('readwrite', record, 'add'); }
    catch (error) { URL.revokeObjectURL(entry.url); throw error; }
    loaded.set(record.id, entry);
    return entry;
  }

  async function exportFiles(project) {
    const files = [];
    let size = 0;
    for (const id of referencedIds(project)) {
      const record = await access('readonly', id, 'get');
      if (!record) throw new Error('A media file is missing in this browser. Restore or replace it before exporting the project backup.');
      size += record.blob.size;
      if (size > MAX_BACKUP) throw new Error('This project has more than 100 MB of media. Export drawings with fewer attachments.');
      files.push({ id, mime: record.mime, name: record.name, data: await readAsData(record.blob) });
    }
    return files;
  }

  async function importFiles(project, files) {
    const ids = referencedIds(project);
    if (files === undefined && !ids.length) return project;
    if (!Array.isArray(files)) throw new Error('Invalid or missing media attachments in the backup.');
    const inputs = new Map();
    let size = 0;
    for (const file of files) {
      if (!file || !mediaId.test(file.id) || !accepted.has(file.mime) || typeof file.data !== 'string' ||
          !file.data.startsWith('data:' + file.mime + ';base64,') || file.data.length > MAX_FILE * 1.34 + 120 || inputs.has(file.id)) {
        throw new Error('Invalid media attachment in the backup.');
      }
      const raw = Uint8Array.from(atob(file.data.split(',')[1]), character => character.charCodeAt(0));
      size += raw.byteLength;
      if (!raw.byteLength || raw.byteLength > MAX_FILE || size > MAX_BACKUP) throw new Error('The backup exceeds the media size limit.');
      inputs.set(file.id, { id: uid(), mime: file.mime, name: String(file.name || 'Imported media').slice(0, 200), blob: new Blob([raw], { type: file.mime }) });
    }
    for (const id of ids) if (!inputs.has(id)) throw new Error('The backup does not include a media file referenced by the drawing.');
    for (const record of inputs.values()) await access('readwrite', record, 'add');
    const replace = drawing => ({ ...drawing, objects: drawing.objects.map(item => {
      if (item.kind === 'media') return { ...item, media: { ...item.media, id: inputs.get(item.media.id).id } };
      if (item.production?.media) return { ...item, production: { ...item.production, media: inputs.get(item.production.media).id } };
      return item;
    }) });
    return { ...project, drawing: replace(project.drawing), revisions: project.revisions.map(revision => ({ ...revision, drawing: replace(revision.drawing) })) };
  }

  return {
    importFile, get, exportFiles, importFiles,
    peek(id) { return loaded.get(id); },
    pauseExcept(ids) { for (const [id, entry] of loaded) if (entry.video && !ids.has(id)) entry.element.pause(); },
    frame(id) { const entry = loaded.get(id); return entry ? picture(entry.element, 1200) || entry.poster : ''; }
  };
}
