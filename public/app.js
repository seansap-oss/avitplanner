import {
  checkpoint, createProject, decodeBackup, distance, doorAnchor, encodeBackup, fitAttachedDoors, isoNow,
  mmText, moveWallJoint, readWorkspace, restore, SCHEMA, STORAGE_KEY, uid, units, validateDrawing, wallProjection
} from './model.js';
import { addPilotSystems, createPilot } from './pilot.js';
import { escapeHtml as h, icon, objectOrigin, renderCanvasNote, renderObject, svg } from './graphics.js';
import { circularArc, completeLayerCatalogue, detachEngineering, library, objectVisibleInView, resolveEngineering, systems, wallPath, worldPoint } from './engineering.js';
import { applyEngineeringFields, choices, createEquipment, engineeringFields, nextReference, scheduleCsv, scheduleRows } from './engineering-ui.js';
import { exportDxf, importDxf } from './dxf.js';
import { createTeam } from './team.js';
import { anchorAt, defaultText, noteColors, resizeProportion, resolveAnchor, textStyles } from './markups.js';
import { configureFullscreen, configureWorkspaceLayout } from './layout.js';
import { createMediaLibrary } from './media.js';
import { drawingPng, showScreenshot } from './screenshot.js';
import { canRotate, objectBounds, resizeObjectCorner, rotateObject, toLocal, toWorld } from './transforms.js';
import { productionSettings, reflectBend } from './production.js';
import { createStageDemo } from './stage-demo.js';

const $ = selector => document.querySelector(selector);
const canvas = $('#canvas');
const stage = $('#canvas-wrap');
const objectsElement = $('#drawing-objects');
const previewElement = $('#drawing-preview');
const menu = $('#context-menu');
const dialog = $('#dialog');
const dialogForm = $('#dialog-form');
const tools = {
  select: ['Select', 'V', 'Drag one item. Shift-drag moves the selected group.'],
  'select-zone': ['Select zones', '', 'Click a zone to edit the background boundary.'],
  pan: ['Pan', 'H', 'Drag to pan. Scroll to zoom at the pointer.'],
  wall: ['Wall', 'W', 'Click a start and an end point. Snaps to nearby wall joints.'],
  arc: ['Curve', 'A', 'Click the start, a point on the curve, and the end.'],
  rect: ['Rectangle', 'R', 'Click two corners to draw a rectangle.'],
  circle: ['Ellipse', 'E', 'Click two corners to draw an ellipse.'],
  door: ['Door', 'D', 'Click a straight wall to attach a door.'],
  window: ['Window', '', 'Click a straight wall to attach a window.'],
  zone: ['Zone boundary', '', 'Click the corners of a zone. Press Enter to finish.'],
  route: ['Cable route', 'L', 'Click successive waypoints. Press Enter to finish.'],
  truss: ['Straight truss', '', 'Click both ends. For an offset truss, select an existing wall.'],
  'curved-truss': ['Curved truss', '', 'Click the start, a point on the curve, and the end.'],
  'audience-point': ['Set audience viewpoint', '', 'Click a standing position, then click the direction to face.'],
  'aim-fixture': ['Aim fixture', '', 'Click the point where the fixture should aim.'],
  dimension: ['Measure', 'M', 'Click two points to add a distance dimension.'],
  label: ['Text', 'T', 'Click the floor or click an object to attach a label.'],
  pin: ['Pin', '', 'Click the drawing or an object to place a linked pin.'],
  sticky: ['Sticky note', '', 'Click the drawing or an object to place a colour-coded note.'],
  calibrate: ['Calibrate scale', '', 'Click two points with a known real-world distance.']
};
let workspace;
let rawOnDisk = null;
let storageProblem = '';
try {
  rawOnDisk = localStorage.getItem(STORAGE_KEY);
  if (rawOnDisk) workspace = readWorkspace(rawOnDisk);
} catch {
  storageProblem = 'Saved data could not be read. Export a backup before editing.';
}
if (!workspace) {
  const pilot = checkpoint(createPilot(), 'Initial provisional layout');
  workspace = { schema: SCHEMA, activeId: pilot.id, projects: [pilot] };
}
workspace.projects = workspace.projects.map(item => ({ ...item, drawing: completeLayerCatalogue(item.drawing) }));

const localProject = () => workspace.projects.find(item => item.id === workspace.activeId);
const team = createTeam({
  local: localProject,
  status,
  saveDirectory(directory) {
    updateProject({ ...localProject(), directory });
  },
  saveProgress(progressLog) { updateProject({ ...localProject(), progressLog }); },
  changed() {
    selection.clear();
    undoStack.length = redoStack.length = 0;
    view = 'plan';
    activeTool('select');
    render();
    fit();
  },
  onVersion: renderHeader,
  onNotes: paint,
  placeNote(kind) { chooseTool(kind); }
});
const project = () => team.active?.project ?? localProject();
const drawing = () => project().drawing;
const selection = new Set();
const undoStack = [];
const redoStack = [];
let clipboard = [];
let tool = 'select';
let panel = 'layers';
let inspector = 'properties';
let view = 'plan';
let layerId = 'walls';
let unit = 'm';
let gridVisible = true;
let snapping = true;
let firstPoint = null;
let pathPoints = [];
let gesture = null;
let previewDrawing = null;
let placingAsset = null;
let placingMedia = null;
let space = false;
let camera = { x: 0, y: 0, scale: 0.04 };
let fitScale = 0.04;
let viewer = null;
let viewerLoad = null;
let pendingMediaFocus = null;
let pendingAudience = false;
const audienceViews = new Map();
let showEffects = true;
let fullWalls = false;
let textMode = 'straight';
const media = createMediaLibrary((id, ready) => {
  if (ready) {
    if (selection.size === 1 && drawing().objects.some(item => selection.has(item.id) && (item.media?.id === id || item.production?.media === id))) renderInspector();
    paint();
    return;
  }
  const poster = media.peek(id)?.poster;
  if (poster) canvas.querySelectorAll('[data-media-frame="' + id + '"]').forEach(node => node.setAttribute('href', poster));
  if (view === '3d') viewer?.render(true);
});
const templates = () => [...library, ...(drawing().symbols ?? [])];

function hasDraftChanges() {
  const revision = project().revisions.at(-1);
  return revision && JSON.stringify(completeLayerCatalogue(revision.drawing)) !== JSON.stringify(drawing());
}

function status(message, error = false) {
  $('#save-status').textContent = message;
  $('#save-status').classList.toggle('error', error);
}

function persist() {
  if (storageProblem) {
    status(storageProblem, true);
    return;
  }
  try {
    if (localStorage.getItem(STORAGE_KEY) !== rawOnDisk) {
      status('Another tab saved changes. Export this draft and reopen the planner.', true);
      return;
    }
    const encoded = JSON.stringify(workspace);
    localStorage.setItem(STORAGE_KEY, encoded);
    rawOnDisk = encoded;
    status(hasDraftChanges() ? 'Draft saved locally' : 'Saved locally');
  } catch {
    status('Local save failed. Export a backup before closing.', true);
  }
}

function updateProject(next) {
  if (team.active) {
    team.updateDrawing(next);
    return;
  }
  workspace.projects = workspace.projects.map(item => item.id === next.id ? next : item);
  persist();
}

function setDrawing(next, previous = drawing()) {
  if (!team.canEdit()) {
    status('Start a working copy before editing this version.', true);
    return;
  }
  const candidate = { ...next, objects: fitAttachedDoors(next.objects) };
  try {
    validateDrawing(candidate);
    const engineering = resolveEngineering(candidate);
    if ([...engineering.values()].some(item => item.kind === 'truss' && item.centerline.length < 2)) throw new Error('That offset collapses the truss path. Use a smaller offset or change sides.');
  } catch (error) {
    status(error.message, true);
    render();
    return;
  }
  undoStack.push(previous);
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
  updateProject({ ...project(), drawing: candidate, modifiedAt: isoNow() });
  render();
}

function traverseHistory(from, to) {
  if (!from.length || !team.canEdit()) return;
  to.push(drawing());
  updateProject({ ...project(), drawing: from.pop(), modifiedAt: isoNow() });
  selection.clear();
  render();
}

function dateText(value) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata'
  }).format(new Date(value)) + ' IST';
}

function field(label, name, value, attributes = '') {
  return '<label>' + h(label) + '<input name="' + name + '" value="' + h(value) + '" ' + attributes + '></label>';
}

function openDialog(title, body, action, callback) {
  dialogForm.innerHTML = '<h2>' + h(title) + '</h2>' + body + '<p id="drawing-dialog-status" role="status" class="team-notice" hidden></p><div class="dialog-actions"><button type="button" id="cancel-dialog">Cancel</button><button class="primary" type="submit">' + h(action) + '</button></div>';
  dialogForm.onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(dialogForm));
    try {
      const result = callback(values);
      if (!result?.then) {
        dialog.close();
        return;
      }
      const submit = dialogForm.querySelector('[type="submit"]');
      submit.disabled = true;
      result.then(() => dialog.close()).catch(error => {
        const line = $('#drawing-dialog-status');
        line.hidden = false;
        line.textContent = error.message;
        line.classList.add('error');
      }).finally(() => { submit.disabled = false; });
    } catch (error) {
      const line = $('#drawing-dialog-status');
      line.hidden = false;
      line.textContent = error.message;
      line.classList.add('error');
    }
  };
  $('#cancel-dialog').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}

function toolbarButton(id, title, options = {}) {
  const { label = '', pressed, disabled = false } = options;
  return '<button type="button" data-action="' + id + '" title="' + h(title) + '" aria-label="' + h(title) + '"' +
    (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + (disabled ? ' disabled' : '') + '>' + icon(tools[id] ? id : id === 'shapes' ? 'rect' : id) + (label ? '<span>' + h(label) + '</span>' : '') + '</button>';
}

function activeTool(id) {
  tool = id;
  placingAsset = null;
  placingMedia = null;
  firstPoint = null;
  pathPoints = [];
  previewElement.replaceChildren();
  renderTools();
}

function renderTools() {
  const button = (id, label) => toolbarButton(id, tools[id][0] + (tools[id][1] ? ' (' + tools[id][1] + ')' : ''), { label, pressed: tool === id });
  const editing = team.canEdit();
  const shapeName = ['rect', 'circle', 'label', 'window', 'zone', 'truss', 'curved-truss'].includes(tool) ? tools[tool][0] : 'Shapes';
  $('#toolbar').innerHTML = view === '3d' ? '<span class="toolbar-title">Shared coordination model</span>' : !editing ?
    button('select', 'Select') + button('pan', 'Pan') + '<i></i><span class="toolbar-title">Read-only snapshot</span>' :
    button('select', 'Select') + button('pan', 'Pan') + '<i></i>' +
    button('wall', 'Wall') + button('arc', 'Curve') + button('door', 'Door') +
    toolbarButton('shapes', 'More drawing tools', { label: shapeName + ' ▾', pressed: shapeName !== 'Shapes' }) +
    button('dimension', 'Measure') + button('route', 'Route') + (['route', 'zone'].includes(tool) && pathPoints.length ? '<button data-action="finish-path">Finish</button>' : '') + '<i></i>' +
    toolbarButton('undo', 'Undo', { disabled: !undoStack.length }) + toolbarButton('redo', 'Redo', { disabled: !redoStack.length }) +
    '<div class="toolbar-spacer"></div>' + toolbarButton('grid', 'Toggle grid', { pressed: gridVisible }) +
    toolbarButton('snap', 'Toggle snapping', { label: 'Snap', pressed: snapping });
  $('#tool-help').textContent = view === '3d' ? 'Drag to orbit. Right-drag to pan. Scroll to zoom. Click an element for properties.'
    : placingMedia ? 'Click the plan to place the media. For a screen, click a wall to align it.' :
    placingAsset ? 'Click the drawing to place ' + placingAsset.name.toLowerCase() + '.' : tools[tool][2];
  canvas.dataset.tool = placingAsset || placingMedia ? 'place' : tool;
  const palette = $('#tool-palette');
  if (palette) {
    palette.hidden = view === '3d';
    $('#palette-tools').innerHTML = button('select') + button('pan') + '<i></i>' +
      (editing ? button('wall') + button('arc') + button('rect') + '<button data-action="text-menu" aria-label="Text tools" title="Text tools">' + icon('label') + '<small>▸</small></button>' : '') +
      button('pin') + button('sticky') + '<i></i>' + toolbarButton('fit', 'Fit plan') +
      (editing ? toolbarButton('undo', 'Undo edit', { disabled: !undoStack.length }) : '');
  }
}

const visible = (layer, currentView = view) => layer?.visible && (currentView === '3d' || layer.views.includes(currentView));
const objectVisible = (item, layer, currentView = view) => objectVisibleInView(item, layer, currentView);
function layerFor(id) {
  return drawing().layers.find(layer => layer.id === id);
}

function renderSidebar() {
  document.querySelectorAll('[data-panel]').forEach(button => button.setAttribute('aria-pressed', button.dataset.panel === panel));
  const search = $('#layer-search').value.trim().toLowerCase();
  $('#list-title').textContent = panel === 'layers' ? 'Drawing layers' : 'Symbol library';
  $('#layer-search').placeholder = panel === 'layers' ? 'Find a layer…' : 'Find a symbol…';
  $('#add-layer').hidden = panel !== 'layers';
  $('#add-symbol').hidden = panel !== 'assets';
  if (panel === 'assets') {
    const terms = search.split(/[\s‐‑–-]+/).filter(Boolean);
    const groups = Map.groupBy(templates().map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const keywords = [item.name, item.code, item.category].join(' ').toLowerCase();
        return terms.every(term => keywords.includes(term));
      }), row => row.item.category);
    $('#layers').innerHTML = [...groups].map(([name, rows]) => '<section class="layer-group"><h2>' + h(name) + '</h2>' +
      rows.map(({ item, index }) => '<button class="asset" draggable="true" data-asset="' + index + '">' + icon(item.profile ?? item.kind) +
        '<span>' + h(item.name) + '</span>' + icon('plus') + '</button>').join('') + '</section>').join('') ||
      '<p class="muted">No symbols match this search.</p>';
    return;
  }
  const categories = Map.groupBy(drawing().layers.filter(layer => layer.name.toLowerCase().includes(search)), layer => layer.category);
  $('#layers').innerHTML = [...categories].map(([category, layers]) => '<section class="layer-group"><h2>' + h(category) + '</h2>' +
    layers.map(layer => '<div class="layer-row' + (layer.id === layerId ? ' current' : '') + (!visible(layer) ? ' muted' : '') + '">' +
      '<button class="layer-name" title="' + h(layer.name) + '" data-layer="' + layer.id + '"><i style="--layer-color:' + layer.color + '"></i><span>' + h(layer.name) + '</span></button>' +
      '<button data-toggle-layer="' + layer.id + '" title="' + (layer.visible ? 'Hide layer' : 'Show layer') + '" aria-label="' + (layer.visible ? 'Hide ' : 'Show ') + h(layer.name) + '">' + icon(layer.visible ? 'eye' : 'hidden') + '</button>' +
      '<button data-lock-layer="' + layer.id + '" title="' + (layer.locked ? 'Unlock layer' : 'Lock layer') + '" aria-label="' + (layer.locked ? 'Unlock ' : 'Lock ') + h(layer.name) + '">' + icon(layer.locked ? 'lock' : 'unlock') + '</button></div>').join('') +
    '</section>').join('');
}

function renderInspector() {
  const node = $('#inspector');
  document.querySelectorAll('[data-inspector]').forEach(button => button.setAttribute('aria-pressed', button.dataset.inspector === inspector));
  if (inspector === 'versions') {
    if (team.active) {
      node.innerHTML = '<div class="section-head"><h2>Shared drawing versions</h2></div><p class="muted">Open the project history to view, branch or submit a version.</p><button class="outline" data-team-history>Open drawing history</button>';
      return;
    }
    node.innerHTML = '<div class="section-head"><h2>Drawing checkpoints</h2></div><p class="muted">Checkpoints stay in this browser. Restoring a checkpoint first preserves your current draft.</p>' +
      [...project().revisions].reverse().map(revision => '<article class="revision"><strong>v' + revision.number + ' · ' + h(revision.label) + '</strong><time>' + h(dateText(revision.createdAt)) + '</time><button data-restore="' + revision.id + '">Restore</button></article>').join('');
    return;
  }
  if (inspector === 'schedule') {
    const { routes, equipment } = scheduleRows(drawing());
    node.innerHTML = '<div class="section-head"><h2>Engineering schedules</h2></div>' +
      (!drawing().scale ? '<p class="provisional-note">Horizontal lengths are provisional until you calibrate the drawing.</p>' : '') +
      (drawing().objects.some(item => item.kind === 'arc' && item.name.startsWith('C1')) && !drawing().objects.some(item => item.pilotSystem)
        ? '<button class="outline" data-pilot-systems>Add INA systems example</button>' : '') +
      '<div class="schedule-section"><h3>Cable routes</h3>' + (routes.length ? routes.map(item => '<button data-show-object="' + item.id + '"><strong>' + h(item.ref) +
        '</strong><span>' + h(mmText(item.length.total, unit)) + '</span><small>' + h(item.cableType || item.system) + ' · ' + h(item.routeStatus) + '</small></button>').join('')
        : '<p class="muted">Draw a cable route to calculate its length.</p>') +
      '<button class="outline" data-download-schedule="cables"' + (routes.length ? '' : ' disabled') + '>Export cable CSV</button></div>' +
      '<div class="schedule-section"><h3>Equipment</h3>' + (equipment.length ? equipment.map(item => '<button data-show-object="' + item.id + '"><strong>' +
        h(item.equipment.ref) + '</strong><small>' + h(item.name) + '</small></button>').join('') : '<p class="muted">Place equipment from the Assets panel.</p>') +
      '<button class="outline" data-download-schedule="equipment"' + (equipment.length ? '' : ' disabled') + '>Export equipment CSV</button></div>';
    return;
  }
  const selected = drawing().objects.filter(item => selection.has(item.id));
  if (selected.length !== 1) {
    node.innerHTML = '<div class="section-head"><h2>' + (selected.length ? selected.length + ' objects selected' : 'Drawing properties') + '</h2></div><dl class="summary">' +
      '<dt>Building</dt><dd>' + h(project().building) + '</dd><dt>Floor</dt><dd>' + h(project().floor) + '</dd><dt>Objects</dt><dd>' + drawing().objects.length + '</dd><dt>Scale</dt><dd>' +
      (drawing().scale ? 'Calibrated' : 'Provisional') + '</dd></dl><button class="outline" data-calibrate>' + icon('dimension') + 'Calibrate scale…</button>' +
      (selected.length ? '<button class="outline" data-duplicate>Duplicate selection</button>' : '<p class="muted">Select an object to edit its geometry and layer.</p>');
    return;
  }
  const item = selected[0];
  const layer = layerFor(item.layer);
  const locked = layer.locked || !team.canEdit();
  if (item.kind === 'markup') {
    node.innerHTML = '<div class="object-header">' + icon(item.markupType) + '<div><strong>' + h(item.name) + '</strong><small>' +
      h(item.category ?? 'Drawing note') + '</small></div></div><p class="note-body">' + h(item.body) + '</p>' +
      (!locked ? '<button class="outline" data-edit-markup>Edit note</button>' : '');
    return;
  }
  const isOpening = ['door', 'window'].includes(item.kind);
  const position = isOpening ? doorAnchor(drawing().objects.find(object => object.id === item.parent), item.t) : item;
  const measurementFields = [];
  if (!isOpening && !item.anchor && !item.mount && !(item.kind === 'truss' && item.wall)) measurementFields.push(['X', 'x', item.x], ['Y', 'y', item.y]);
  if (!['label', 'zone', 'route', 'truss', 'path'].includes(item.kind)) {
    measurementFields.push([item.kind === 'wall' || item.kind === 'dimension' ? 'Δ X' : 'Width', 'width', item.width]);
    if (!isOpening) measurementFields.push([item.kind === 'wall' || item.kind === 'dimension' || item.bend ? 'Δ Y' : 'Depth on plan', 'height', item.height]);
  }
  if (item.kind === 'wall' || item.kind === 'arc') measurementFields.push(['Thickness', 'thickness', item.thickness ?? 180]);
  const factor = drawing().scale?.factor ?? 1;
  const fields = measurementFields.map(([label, name, value]) => field(label + ' (' + unit + ')', name, +(value * factor / units[unit]).toFixed(6), 'type="number" step="any" required'));
  if (isOpening) fields.unshift(field('Position on wall (%)', 't', +(item.t * 100).toFixed(2), 'type="number" step="any" min="0" max="100" required'));
  if (!['wall', 'door', 'window', 'dimension', 'route', 'truss'].includes(item.kind)) fields.push(field('Rotation (°)', 'angle', item.angle, 'type="number" step="any" required'));
  const route = item.kind === 'route' && scheduleRows(drawing()).routes.find(route => route.id === item.id);
  const ratio = ['rect', 'circle', 'media'].includes(item.kind) ? choices('Resize proportion', 'ratioMode', [['free', 'Free resize'], ['locked', 'Lock current proportion'], ['golden', 'Golden ratio · 1.618']], item.ratioMode ?? 'free') : '';
  const mediaFields = item.kind === 'media' ?
    choices('Media surface', 'mediaSurface', [['floor', 'Flat on plan'], ['wall', 'Wall display']], item.media.surface) +
    '<div class="field-grid">' + field('Bottom elevation (' + unit + ')', 'mediaElevation', item.elevation / units[unit], 'type="number" min="0" step="any" required') +
    field('Screen height (' + unit + ')', 'mediaScreenHeight', item.media.screenHeight / units[unit], 'type="number" min="0.000001" step="any" required') + '</div>' : '';
  node.innerHTML = '<div class="object-header">' + icon(item.kind === 'zone' ? 'rect' : item.kind) + '<div><strong>' + h(item.name) + '</strong><small>' + h(item.kind) + (locked ? ' · Read-only' : '') + '</small></div></div>' +
    '<form id="object-form"><fieldset' + (locked ? ' disabled' : '') + '><legend>Object settings</legend>' + field('Name', 'name', item.name, 'required maxlength="150"') +
    '<label>Layer<select name="layer">' + drawing().layers.map(layer => '<option value="' + layer.id + '"' + (layer.id === item.layer ? ' selected' : '') + (layer.locked && layer.id !== item.layer ? ' disabled' : '') + '>' + h(layer.name) + '</option>').join('') + '</select></label>' +
    '<div class="field-grid">' + fields.join('') + '</div>' + ratio + mediaFields + engineeringFields(item, drawing(), unit, field) +
    (route ? '<dl class="summary"><dt>Horizontal</dt><dd>' + h(mmText(route.length.horizontal, unit)) + '</dd><dt>Vertical</dt><dd>' + h(mmText(route.length.vertical, unit)) + '</dd><dt>Allowance</dt><dd>' + h(mmText(route.length.allowance, unit)) + '</dd><dt>Total</dt><dd>' + h(mmText(route.length.total, unit)) + '</dd></dl>' : '') +
    '<button class="primary" type="submit">Apply changes</button></fieldset></form>' +
    (isOpening ? '<p class="muted">Attached at X ' + h(mmText(position.x * factor, unit)) + ' · Y ' + h(mmText(position.y * factor, unit)) + '</p>' : '') +
    '<div class="object-actions">' + (!locked ? (item.kind === 'label' ? '<button data-format-label>Style text</button>' : '<button data-add-object-label>Add text</button>') : '') +
    (ratio && !locked ? '<button data-golden-ratio title="Apply the golden ratio to this size">φ Golden ratio</button>' : '') +
    '<button data-duplicate' + (locked ? ' disabled' : '') + '>Duplicate</button><button data-delete class="danger"' + (locked ? ' disabled' : '') + '>' +
    (team.active ? 'Remove in copy' : 'Delete') + '</button></div>';
  if (item.kind === 'media') {
    const section = document.createElement('section');
    section.className = 'media-inspector';
    const entry = media.peek(item.media.id);
    if (entry) {
      if (entry.video) {
        entry.element.controls = true;
        section.append(entry.element);
      } else {
        section.append(entry.element);
      }
      if (view !== '3d' && item.media.surface === 'wall') {
        const show = document.createElement('button');
        show.type = 'button';
        show.dataset.view = '3d';
        show.dataset.focusMedia = item.id;
        show.textContent = 'See display in 3D';
        section.append(show);
      } else if (view === '3d') {
        const focus = document.createElement('button');
        focus.type = 'button';
        focus.dataset.focusMedia = item.id;
        focus.textContent = 'Focus display';
        section.append(focus);
      }
    } else {
      section.textContent = 'Media loads from this browser.';
      void media.get(item.media.id);
    }
    node.prepend(section);
  }
  const sourceClip = media.peek(item.production?.media);
  if (sourceClip?.video) {
    const section = document.createElement('section');
    section.className = 'media-inspector';
    sourceClip.element.controls = true;
    section.append(sourceClip.element);
    node.append(section);
  }
}

function paint() {
  const data = previewDrawing ?? drawing();
  const layers = new Map(data.layers.map(layer => [layer.id, layer]));
  const byId = resolveEngineering(data);
  const mediaIds = new Set();
  for (const item of data.objects) {
    const id = item.media?.id || item.production?.media;
    if (!id || !objectVisible(item, layers.get(item.layer))) continue;
    mediaIds.add(id);
    if (!media.peek(id)) void media.get(id);
  }
  media.pauseExcept(mediaIds);
  if (view === '3d') {
    viewer?.update(data, byId, selection, fullWalls, showEffects);
    return;
  }
  const order = { zone: 0, path: 1, rect: 2, circle: 2, arc: 3, wall: 3, door: 4, window: 4, truss: 5, route: 6, label: 7, dimension: 7, markup: 8 };
  const orderOf = item => item.kind === 'media' ? (item.media.surface === 'floor' ? 1 : 6) : order[item.kind];
  const nodes = [...byId.values()].filter(item => objectVisible(item, layers.get(item.layer)))
    .sort((a, b) => orderOf(a) - orderOf(b))
    .map(item => item.kind === 'markup'
      ? renderCanvasNote(item, objectOrigin(item, byId), camera.scale, false)
      : renderObject(item, layers.get(item.layer), byId, data, unit, selection.has(item.id), media.peek(item.media?.id)?.poster));
  for (const item of data.objects) {
    if (!team.canEdit() || selection.size !== 1 || !selection.has(item.id) || !objectVisible(byId.get(item.id), layers.get(item.layer)) || layers.get(item.layer).locked) continue;
    const origin = objectOrigin(byId.get(item.id), byId);
    const transform = 'translate(' + origin.x + ' ' + origin.y + ') rotate(' + origin.angle + ')';
    const bounds = objectBounds(item);
    const square = ['rect', 'circle', 'media', 'zone', 'path', 'route', 'truss'].includes(item.kind) && !(item.kind === 'truss' && item.wall);
    if (item.kind === 'wall' || item.kind === 'dimension') {
      for (const [end, x, y] of [['start', item.x, item.y], ['finish', item.x + item.width, item.y + item.height]]) {
        nodes.push(svg('circle', { cx: x, cy: y, r: 5 / camera.scale, class: 'handle', 'data-object': item.id, 'data-end': end }));
      }
    }
    if (square && bounds && bounds.maxX > bounds.minX && bounds.maxY > bounds.minY) {
      nodes.push(svg('rect', { x: bounds.minX, y: bounds.minY, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY, class: 'transform-outline', transform }));
      const corners = [['nw', bounds.minX, bounds.minY], ['ne', bounds.maxX, bounds.minY], ['sw', bounds.minX, bounds.maxY], ['se', bounds.maxX, bounds.maxY]];
      for (const [corner, x, y] of corners) {
        nodes.push(svg('rect', { x: x - 4.5 / camera.scale, y: y - 4.5 / camera.scale, width: 9 / camera.scale, height: 9 / camera.scale,
          class: 'handle corner-handle corner-' + corner, 'data-object': item.id, 'data-end': 'corner', 'data-corner': corner, transform }));
      }
    }
    if (item.kind === 'arc' && !item.bend) nodes.push(svg('circle', { cx: item.width, cy: item.height, r: 5 / camera.scale, class: 'handle', 'data-object': item.id, 'data-end': 'resize', transform }));
    if (['door', 'window'].includes(item.kind)) nodes.push(svg('circle', { cx: item.width, r: 5 / camera.scale, class: 'handle', 'data-object': item.id, 'data-end': 'opening-resize', transform }));
    if (item.kind === 'markup') nodes.push(svg('circle', { cx: origin.x + 26 * (item.markupScale ?? 1) / camera.scale, cy: origin.y - 27 * (item.markupScale ?? 1) / camera.scale,
      r: 5 / camera.scale, class: 'handle', 'data-object': item.id, 'data-end': 'note-resize' }));
    if (bounds && canRotate(item)) {
      const x = bounds.center.x;
      const top = bounds.minY - 26 / camera.scale;
      const anchor = svg('g', { transform, class: 'transform-outline' });
      anchor.append(svg('line', { x1: x, y1: top + 8 / camera.scale, x2: x, y2: bounds.minY }));
      nodes.push(anchor);
      const button = svg('g', { class: 'rotation-handle', 'data-object': item.id, 'data-end': 'rotate',
        transform: transform + ' translate(' + x + ' ' + top + ') scale(' + (1 / camera.scale) + ')' });
      button.append(svg('title', {}, 'Rotate item. Hold Shift for 15 degree increments.'));
      button.append(svg('circle', { r: 10, class: 'rotation-knob' }), svg('path', { d: 'M4 2a5 5 0 1 1-.6-6M3-7l1 4-4 1', fill: 'none', stroke: '#0668dd', 'stroke-width': 1.5, 'pointer-events': 'none' }));
      nodes.push(button);
    }
    if (item.kind === 'label') {
      const style = item.text ?? { ...defaultText(), width: bounds.maxX - bounds.minX, size: 265, align: 'start', wrap: false };
      const span = style.align === 'start' ? style.width : style.align === 'middle' ? style.width / 2 : -style.width;
      const vertical = ['vertical', 'verticalCurve'].includes(style.mode);
      nodes.push(svg('circle', { cx: vertical ? 0 : span, cy: vertical ? span : 0, r: 6 / camera.scale,
        class: 'handle text-handle', 'data-object': item.id, 'data-end': 'text-resize',
        transform: 'translate(' + origin.x + ' ' + origin.y + ') rotate(' + origin.angle + ')' }));
    }
    const coordinates = item.kind === 'truss' && !item.wall && item.curve ? [{ x: 0, y: 0 }, item.curve.bend, item.curve.end]
      : item.kind === 'zone' ? item.points.map(([x, y]) => ({ x, y })) : item.kind === 'arc' && item.bend
      ? [{ x: 0, y: 0 }, item.bend, { x: item.width, y: item.height }] : ['route', 'path'].includes(item.kind) || (item.kind === 'truss' && !item.wall) ? item.nodes : [];
    for (const [index, point] of coordinates.entries()) {
      if (item.kind === 'route' && ((index === 0 && item.source) || (index === coordinates.length - 1 && item.target))) continue;
      nodes.push(svg('circle', { cx: point.x, cy: point.y, r: 4 / camera.scale, class: 'handle',
        transform, 'data-object': item.id, 'data-end': 'node', 'data-node': index }));
    }
  }
  if (visible(layers.get('notes'))) {
    for (const note of team.notes) nodes.push(renderCanvasNote(note, resolveAnchor(note.anchor, byId), camera.scale, true));
  }
  objectsElement.replaceChildren(...nodes);
}

function renderHeader() {
  const work = team.active;
  const number = project().directory?.number;
  $('#projects').innerHTML = icon('folder') + '<span>' + (number ? h(number) + ' · ' : '') + h(project().name) + '</span>' + icon('chevron');
  $('#revision-status').textContent = work ? (work.editing ? 'Personal copy' : (work.base.visibility === 'issued' ? 'Issued snapshot' : 'Read-only version')) + ' · v' + work.base.number
    : 'Drawing v' + (project().revisions.at(-1)?.number ?? 0) + (hasDraftChanges() ? ' · Draft' : '');
  $('#save').disabled = !team.canEdit();
  $('#save').querySelector('span').textContent = work ? 'Save version' : 'Save checkpoint';
  $('#chat').classList.toggle('active', Boolean(work));
}

function render() {
  renderHeader();
  document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', button.dataset.view === view));
  $('#drawing-title').textContent = project().floor + ' · ' + ({ plan: 'Plan', ceiling: 'Ceiling / MEP', '3d': '3D coordination' }[view]);
  $('#scale-badge').textContent = drawing().scale ? 'Scale calibrated' : 'Provisional · Not to scale';
  $('#scale-badge').classList.toggle('calibrated', Boolean(drawing().scale));
  renderTools();
  renderSidebar();
  renderInspector();
  const inModel = view === '3d';
  $('#viewer').hidden = !inModel;
  $('#viewer-actions').hidden = !inModel;
  $('.zoom-controls').hidden = inModel;
  canvas.toggleAttribute('hidden', inModel);
  if (inModel && !viewerLoad) {
    viewerLoad = import('./viewer.js').then(({ createViewer }) => {
      viewer = createViewer($('#viewer'), id => {
        selection.clear();
        if (id) selection.add(id);
        inspector = 'properties';
        renderInspector();
        paint();
      }, media);
      if (view === '3d') {
        paint();
        if (pendingMediaFocus) { viewer.focusMedia(pendingMediaFocus); pendingMediaFocus = null; }
        if (pendingAudience) { viewer.audience(audienceViews.get(project().id)); pendingAudience = false; }
      }
    }).catch(error => {
      console.warn('3D viewer unavailable', error);
      $('#viewer').textContent = 'The 3D canvas could not start in this window. Open AVITPlanner in its Windows app window.';
      $('#viewer-actions').hidden = true;
    });
  }
  paint();
}

function frame() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const { x, y, scale } = camera;
  canvas.setAttribute('viewBox', [x, y, width / scale, height / scale].join(' '));
  const grid = $('#grid');
  grid.setAttribute('x', x);
  grid.setAttribute('y', y);
  grid.setAttribute('width', width / scale);
  grid.setAttribute('height', height / scale);
  let spacing = 500;
  while (spacing * scale < 12) spacing *= 5;
  while (spacing * scale > 82) spacing /= 5;
  const pattern = $('#grid-pattern');
  pattern.setAttribute('width', spacing);
  pattern.setAttribute('height', spacing);
  pattern.firstElementChild.setAttribute('d', 'M ' + spacing + ' 0 L 0 0 0 ' + spacing);
  grid.style.display = gridVisible ? '' : 'none';
  $('#zoom-value').textContent = Math.round(scale / fitScale * 1000) / 10 + '%';
}

function fit() {
  const { width, height } = canvas.getBoundingClientRect();
  if (view === '3d') {
    viewer?.fit();
    return;
  }
  const byId = resolveEngineering(drawing());
  const points = [...byId.values()].filter(item => objectVisible(item, layerFor(item.layer))).flatMap(item => {
    if (item.centerline) return item.centerline;
    if (item.kind === 'path') return item.nodes.map(point => worldPoint(item, point));
    if (item.kind === 'arc') return wallPath(item);
    const { x, y, angle } = objectOrigin(item, byId);
    const rad = angle * Math.PI / 180;
    const vertices = item.points ?? [[0, 0], [item.width, 0], [item.width, item.height], [0, item.height]];
    return vertices.map(([px, py]) => ({ x: x + px * Math.cos(rad) - py * Math.sin(rad), y: y + px * Math.sin(rad) + py * Math.cos(rad) }));
  });
  let x0 = 0, y0 = 0, x1 = 16000, y1 = 10000;
  if (points.length) {
    x0 = y0 = Infinity;
    x1 = y1 = -Infinity;
    for (const item of points) {
      x0 = Math.min(x0, item.x);
      x1 = Math.max(x1, item.x);
      y0 = Math.min(y0, item.y);
      y1 = Math.max(y1, item.y);
    }
  }
  fitScale = Math.min(width * 0.83 / Math.max(1000, x1 - x0), height * 0.78 / Math.max(1000, y1 - y0));
  camera = { scale: fitScale, x: (x0 + x1 - width / fitScale) / 2, y: (y0 + y1 - height / fitScale) / 2 };
  frame();
  paint();
}

function zoomAt(factor, screenX = canvas.clientWidth / 2, screenY = canvas.clientHeight / 2) {
  const scale = Math.max(0.00008, Math.min(12, camera.scale * factor));
  camera = { scale, x: camera.x + screenX * (1 / camera.scale - 1 / scale), y: camera.y + screenY * (1 / camera.scale - 1 / scale) };
  frame();
  paint();
}

function pointer(event, snap = false) {
  const bounds = canvas.getBoundingClientRect();
  const x = camera.x + (event.clientX - bounds.left) / camera.scale;
  const y = camera.y + (event.clientY - bounds.top) / camera.scale;
  if (!snap || !snapping) return { x, y };
  let nearest;
  let gap = 10 / camera.scale;
  for (const item of drawing().objects) {
    if (item.kind !== 'wall' || !visible(layerFor(item.layer))) continue;
    for (const point of [item, { x: item.x + item.width, y: item.y + item.height }]) {
      const delta = distance({ x, y }, point);
      if (delta < gap) {
        nearest = { x: point.x, y: point.y };
        gap = delta;
      }
    }
  }
  return nearest ?? { x: Math.round(x / 250) * 250, y: Math.round(y / 250) * 250 };
}

function updateLayer(id, update) {
  selection.clear();
  setDrawing({ ...drawing(), layers: drawing().layers.map(layer => layer.id === id ? { ...layer, ...update(layer) } : layer) });
}

function place(item, preferredLayer) {
  const preferred = layerFor(preferredLayer);
  const candidates = [layerFor(layerId), ...drawing().layers];
  const layer = preferred ?? candidates.find(layer => visible(layer) && !layer.locked);
  if (!visible(layer) || layer.locked) {
    status('Show and unlock a layer before drawing.', true);
    return;
  }
  const object = { id: uid(), angle: 0, width: 0, height: 0, ...item, layer: layer.id };
  selection.clear();
  selection.add(object.id);
  inspector = 'properties';
  setDrawing({ ...drawing(), objects: [...drawing().objects, object] });
}

function chooseTool(id) {
  if (!team.canEdit() && !['select', 'pan', 'pin', 'sticky', 'audience-point'].includes(id)) {
    status('Start a working copy before editing this version.', true);
    return;
  }
  if (id === 'truss' || id === 'curved-truss') view = 'ceiling';
  if (id === 'zone' || id === 'audience-point') view = 'plan';
  if (['pin', 'sticky', 'label'].includes(id) && view === '3d') view = 'plan';
  activeTool(id);
  render();
}

function textDialog(point, attached = null, existing = null) {
  if (!team.canEdit()) return;
  const configuration = existing?.text ?? { ...defaultText(), mode: textMode };
  const factor = drawing().scale?.factor ?? 1;
  const sizeField = (caption, key, value) => field(caption + ' (' + unit + ')', key, +(value * factor / units[unit]).toFixed(6), 'type="number" min="0.000001" step="any" required');
  openDialog(existing ? 'Style drawing text' : 'Add drawing text', '<label>Text<textarea name="name" rows="3" maxlength="300" required autofocus>' +
    h(existing?.name ?? '') + '</textarea></label>' + choices('Text style', 'mode', textStyles, configuration.mode) +
    '<div class="field-grid">' + sizeField('Text height', 'size', configuration.size) + sizeField('Wrap width', 'width', configuration.width) +
    field('Curve strength (%)', 'bend', configuration.bend * 100, 'type="number" min="-400" max="400" step="1" required') +
    field('Text colour', 'color', configuration.color, 'type="color"') + '</div>' +
    choices('Alignment', 'align', [['start', 'Start'], ['middle', 'Centre'], ['end', 'End']], configuration.align) +
    '<label class="check-label"><input type="checkbox" name="wrap" value="yes"' + (configuration.wrap ? ' checked' : '') + '>Wrap text to its width</label>',
  existing ? 'Apply text style' : 'Add text', values => {
    const text = {
      mode: values.mode, size: Number(values.size) * units[unit] / factor, width: Number(values.width) * units[unit] / factor,
      bend: Number(values.bend) / 100, align: values.align, color: values.color, wrap: values.wrap === 'yes'
    };
    if (existing) {
      setDrawing({ ...drawing(), objects: drawing().objects.map(item => item.id === existing.id ? { ...item, name: values.name, text } : item) });
      return;
    }
    const anchor = anchorAt(point, attached, resolveEngineering(drawing()), Boolean(attached));
    place({ kind: 'label', name: values.name, x: anchor.x, y: anchor.y, ...(anchor.object ? { anchor } : {}), text }, 'annotations');
    activeTool('select');
  });
}

function noteDialog(type, point, attached = null, existing = null) {
  const fields = existing ? '<label>Note<textarea name="body" rows="5" maxlength="2000" required autofocus>' + h(existing.body) + '</textarea></label>' +
    choices('Colour', 'color', Object.entries(noteColors).map(([key, colors]) => [key, colors[0]]), existing.markupColor) +
    field('Discipline', 'category', existing.category ?? 'General', 'required maxlength="100"') : team.noteFields();
  openDialog((existing ? 'Edit ' : 'Add ') + (type === 'pin' ? 'drawing pin' : 'sticky note'), fields, existing ? 'Save note' : 'Place note', values => {
    if (existing) {
      setDrawing({ ...drawing(), objects: drawing().objects.map(item => item.id === existing.id ?
        { ...item, body: values.body, category: values.category, markupColor: values.color } : item) });
    } else {
      const anchor = anchorAt(point, attached, resolveEngineering(drawing()));
      if (team.active) return team.addNote(type, anchor, values).then(() => {
        status('Project note saved');
        activeTool('select');
      });
      else place({ kind: 'markup', name: type === 'pin' ? 'Drawing pin' : 'Sticky note', x: anchor.x, y: anchor.y, anchor,
        markupType: type, markupColor: values.color, category: values.category, body: values.body }, 'notes');
    }
    activeTool('select');
  });
}

function newTruss(nodes, wall = '', offset = 0, elevation = 2800, width = 300) {
  const anchor = nodes[0];
  return {
    kind: 'truss', name: wall ? 'Offset truss' : 'Straight truss', ...anchor,
    nodes: nodes.map(point => ({ x: point.x - anchor.x, y: point.y - anchor.y })),
    wall, offset, elevation, width, depth: 180, ref: nextReference('TR', drawing(), anchor)
  };
}

function finishPath() {
  if (tool === 'zone' && pathPoints.length >= 3) {
    const points = pathPoints;
    const anchor = points[0];
    openDialog('Add zone', field('Zone name', 'name', '', 'required maxlength="150" autofocus') + field('Zone code', 'code', '', 'maxlength="10"'), 'Add zone', ({ name, code }) => {
      place({ kind: 'zone', name, code, fill: '#d6e8e5', ...anchor, points: points.map(point => [point.x - anchor.x, point.y - anchor.y]) }, 'zones');
    });
  } else if (tool === 'route' && pathPoints.length >= 2) {
    const points = pathPoints;
    const anchor = points[0];
    openDialog('Create cable route',
      field('Route name', 'name', 'Cable route', 'required maxlength="150"') + choices('System', 'system', systems.map(item => [item.id, item.name]), 'signal'),
      'Create route', ({ name, system }) => {
        const elevation = view === 'ceiling' ? 2750 : 0;
        place({ kind: 'route', name, ...anchor, nodes: points.map(point => ({ x: point.x - anchor.x, y: point.y - anchor.y, z: elevation })),
          elevation, system, ref: nextReference('CB', drawing(), anchor), allowance: 0, cableType: '', source: '', target: '', containment: 'Undecided', routeStatus: 'Proposed', assigned: '' }, system);
      });
  } else {
    status('Add ' + (tool === 'zone' ? 'three corners' : 'at least two waypoints') + ' before finishing.', true);
    return;
  }
  activeTool('select');
}

function draftShape(kind, a, b) {
  const dragBox = ['rect', 'circle', 'arc'].includes(kind);
  return {
    kind, name: tools[kind][0], x: dragBox ? Math.min(a.x, b.x) : a.x, y: dragBox ? Math.min(a.y, b.y) : a.y,
    width: dragBox ? Math.max(1, Math.abs(b.x - a.x)) : b.x - a.x,
    height: dragBox ? Math.max(1, Math.abs(b.y - a.y)) : b.y - a.y
  };
}

function clickDraw(event) {
  const position = pointer(event, true);
  const hit = drawing().objects.find(item => item.id === event.target.closest('[data-object]')?.dataset.object);
  if (tool === 'aim-fixture') {
    const original = drawing().objects.find(item => selection.has(item.id));
    const settings = original && productionSettings(original);
    if (!settings || !team.canEdit() || layerFor(original.layer).locked) return;
    const fixture = resolveEngineering(drawing()).get(original.id);
    const origin = worldPoint(fixture, { x: fixture.width / 2, y: fixture.height / 2 });
    const target = pointer(event);
    const factor = drawing().scale?.factor ?? 1;
    const dx = (target.x - origin.x) * factor;
    const dz = (target.y - origin.y) * factor;
    const run = Math.hypot(dx, dz);
    if (run < 25) { status('Pick a more distant aiming point.', true); return; }
    const onWall = ['wall', 'arc'].includes(hit?.kind);
    const surface = hit?.media?.surface === 'wall' ? hit.elevation + hit.media.screenHeight / 2
      : productionSettings(hit ?? {})?.profile === 'screen' ? (hit.elevation ?? 0) + (hit.depth ?? 0) / 2
      : onWall ? (hit.elevation ?? 0) + (hit.depth ?? 3000) / 2 : 0;
    const drop = (fixture.elevation ?? 0) + (fixture.depth ?? 120) * 0.62 - surface;
    const delta = Math.atan2(dz, dx) * 180 / Math.PI - fixture.angle;
    const heading = ((delta + 180) % 360 + 360) % 360 - 180;
    const distance = Math.min(100000, Math.max(25, Math.hypot(run, drop) - (onWall ? (hit.thickness ?? 180) * factor / 2 + 15 : 0)));
    const production = { ...settings, pan: heading, tilt: Math.max(-89, Math.min(89, Math.atan2(drop, run) * 180 / Math.PI)), distance, enabled: true };
    activeTool('select');
    setDrawing({ ...drawing(), objects: drawing().objects.map(item => item.id === original.id ? { ...item, production } : item) });
    return;
  }
  if (placingMedia) {
    const mediaObject = placingMedia;
    const walls = document.elementsFromPoint(event.clientX, event.clientY).map(node => node.closest('[data-object]')?.dataset.object);
    const wall = mediaObject.media.surface === 'wall' && drawing().objects.find(item => item.kind === 'wall' && walls.includes(item.id));
    let center = position;
    let angle = 0;
    if (wall) {
      const location = pointer(event);
      const t = Math.max(0, Math.min(1, wallProjection(wall, location)));
      const anchor = doorAnchor(wall, t);
      const radians = anchor.angle * Math.PI / 180;
      const side = Math.sign((location.x - anchor.x) * -Math.sin(radians) + (location.y - anchor.y) * Math.cos(radians)) || 1;
      const offset = side * ((wall.thickness ?? 180) / 2 + mediaObject.height / 2 + 6);
      center = { x: anchor.x - Math.sin(radians) * offset, y: anchor.y + Math.cos(radians) * offset };
      angle = anchor.angle + (side < 0 ? 180 : 0);
    }
    const origin = toWorld({ ...center, angle }, { x: -mediaObject.width / 2, y: -mediaObject.height / 2 });
    activeTool('select');
    place({ ...mediaObject, ...origin, angle }, 'media');
    return;
  }
  if (placingAsset) {
    const asset = placingAsset;
    activeTool('select');
    place(createEquipment(asset, drawing(), position), asset.layer);
    return;
  }
  if (tool === 'door' || tool === 'window') {
    const wall = drawing().objects.find(item => item.id === event.target.closest('[data-object]')?.dataset.object);
    if (wall?.kind !== 'wall') {
      status('Select a straight wall for the opening.', true);
      return;
    }
    const length = Math.hypot(wall.width, wall.height);
    const isWindow = tool === 'window';
    const width = Math.min((isWindow ? 1200 : 900) / (drawing().scale?.factor ?? 1), length);
    place({ kind: tool, name: tools[tool][0], x: 0, y: 0, width, depth: isWindow ? 1300 : 2100, sill: isWindow ? 900 : 0,
      parent: wall.id, t: Math.min(1 - width / length, wallProjection(wall, pointer(event))) }, 'openings');
    return;
  }
  if (tool === 'label') {
    if (hit?.kind === 'label') textDialog(position, null, hit);
    else textDialog(pointer(event), hit);
    return;
  }
  if (tool === 'pin' || tool === 'sticky') {
    noteDialog(tool, pointer(event), hit);
    return;
  }
  if (tool === 'audience-point') {
    if (!firstPoint) { firstPoint = position; return; }
    if (distance(firstPoint, position) < 1) return;
    audienceViews.set(project().id, { from: firstPoint, to: position });
    view = '3d';
    activeTool('select');
    pendingAudience = !viewer;
    render();
    viewer?.audience(audienceViews.get(project().id));
    return;
  }
  if (['zone', 'route', 'arc', 'curved-truss'].includes(tool)) {
    if (pathPoints.at(-1) && distance(pathPoints.at(-1), position) < 1) return;
    if (!['arc', 'curved-truss'].includes(tool) || pathPoints.length < 2) {
      pathPoints.push(position);
      renderTools();
      return;
    }
    const [start, middle] = pathPoints;
    const bend = { x: middle.x - start.x, y: middle.y - start.y };
    const end = { x: position.x - start.x, y: position.y - start.y };
    if (!circularArc(end, bend)) {
      status('Choose an end point away from the straight line.', true);
      return;
    }
    const truss = tool === 'curved-truss';
    activeTool('select');
    if (truss) place({ ...newTruss([start, position]), name: 'Curved truss', curve: { end, bend } }, 'structural');
    else place({ ...start, kind: 'arc', name: 'Curved wall', width: end.x, height: end.y, bend, thickness: 180 }, 'walls');
    return;
  }
  if (!firstPoint) {
    firstPoint = position;
    return;
  }
  const start = firstPoint;
  const length = distance(start, position);
  if (length < 1) return;
  firstPoint = null;
  previewElement.replaceChildren();
  if (tool === 'calibrate') {
    openDialog('Calibrate drawing scale', field('Known distance (' + unit + ')', 'length', '', 'type="number" step="any" min="0.000001" max="1000000000" required autofocus'), 'Apply scale', values => {
      setDrawing({ ...drawing(), scale: { factor: Number(values.length) * units[unit] / length } });
      activeTool('select');
    });
    return;
  }
  if (tool === 'truss') {
    activeTool('select');
    place(newTruss([start, position]), 'structural');
    return;
  }
  const preferred = { wall: 'walls', arc: 'walls', dimension: 'annotations' };
  place(draftShape(tool, start, position), preferred[tool] ?? layerId);
}

function removeSelection() {
  if (!team.canEdit()) return;
  const removable = new Set(drawing().objects.filter(item => selection.has(item.id) && !layerFor(item.layer).locked).map(item => item.id));
  for (const item of drawing().objects) {
    if (removable.has(item.parent) && layerFor(item.layer).locked) removable.delete(item.parent);
  }
  if (!removable.size) return;
  selection.clear();
  const data = drawing();
  setDrawing({ ...data, objects: detachEngineering(data.objects, removable, resolveEngineering(data)).filter(item => !removable.has(item.parent)) });
}

function copySelection() {
  clipboard = drawing().objects.filter(item => selection.has(item.id));
}

function pasteSelection() {
  if (!team.canEdit()) return;
  const existing = new Map(drawing().objects.map(item => [item.id, item]));
  const source = clipboard.filter(item => {
    const layer = layerFor(item.layer);
    return visible(layer) && !layer.locked && (!item.parent || existing.has(item.parent));
  });
  if (!source.length) return;
  const ids = new Map(source.map(item => [item.id, uid()]));
  const newCopies = [];
  const added = source.map(item => {
    const copy = { ...item, id: ids.get(item.id), x: item.x + 300, y: item.y + 300 };
    for (const key of ['parent', 'mount', 'wall', 'source', 'target']) if (item[key]) copy[key] = ids.get(item[key]) ?? item[key];
    if (item.anchor) {
      if (ids.has(item.anchor.object)) copy.anchor = { ...item.anchor, object: ids.get(item.anchor.object), x: item.anchor.x + 300, y: item.anchor.y + 300 };
      else if (item.anchor.object) copy.anchor = { ...item.anchor, dx: (item.anchor.dx ?? 0) + 300, dy: (item.anchor.dy ?? 0) + 300 };
      else copy.anchor = { x: item.anchor.x + 300, y: item.anchor.y + 300 };
    }
    const current = { ...drawing(), objects: [...drawing().objects, ...newCopies] };
    if (item.equipment) copy.equipment = { ...item.equipment, ref: nextReference(item.symbolCode ?? 'EQ', current, copy) };
    if (item.ref) copy.ref = nextReference(item.kind === 'route' ? 'CB' : 'TR', current, copy);
    if (['door', 'window'].includes(item.kind) && !ids.has(item.parent)) {
      const wall = existing.get(item.parent);
      const length = Math.hypot(wall.width, wall.height);
      const limit = Math.max(0, 1 - item.width / length);
      copy.t = item.t + item.width / length <= limit ? item.t + item.width / length : Math.max(0, item.t - item.width / length);
    }
    newCopies.push(copy);
    return copy;
  });
  selection.clear();
  added.forEach(item => selection.add(item.id));
  setDrawing({ ...drawing(), objects: [...drawing().objects, ...added] });
}

function duplicate() {
  copySelection();
  pasteSelection();
}

canvas.addEventListener('pointerdown', event => {
  if (![0, 1].includes(event.button)) return;
  if (event.button === 1 || tool === 'pan' || space) {
    gesture = { mode: 'pan', start: { x: event.clientX, y: event.clientY }, camera: { ...camera } };
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  if (!['select', 'select-zone'].includes(tool) || placingAsset || placingMedia) {
    clickDraw(event);
    return;
  }
  const note = event.target.closest('[data-note]')?.dataset.note;
  if (note) {
    team.showNote(note);
    return;
  }
  let hit = event.target.closest('[data-object]');
  if (tool === 'select-zone' && !hit?.dataset.end) {
    hit = document.elementsFromPoint(event.clientX, event.clientY).map(node => node.closest('.zone-background')).find(Boolean);
  }
  const item = drawing().objects.find(object => object.id === hit?.dataset.object);
  const toggle = event.shiftKey && item && selection.has(item.id) && !hit.dataset.end;
  if (!event.shiftKey) selection.clear();
  if (!item) {
    gesture = { mode: 'marquee', start: pointer(event), additive: event.shiftKey };
    canvas.setPointerCapture(event.pointerId);
    render();
    return;
  }
  selection.add(item.id);
  inspector = 'properties';
  if (team.canEdit() && !layerFor(item.layer).locked) {
    const byId = resolveEngineering(drawing());
    const origin = objectOrigin(byId.get(item.id), byId);
    gesture = { mode: 'edit', item, origin, end: hit.dataset.end, corner: hit.dataset.corner, toggle, node: Number(hit.dataset.node),
      start: pointer(event), startScreen: { x: event.clientX, y: event.clientY }, current: drawing() };
    canvas.setPointerCapture(event.pointerId);
  } else if (toggle) selection.delete(item.id);
  render();
});

canvas.addEventListener('pointermove', event => {
  const current = pointer(event);
  const factor = drawing().scale?.factor ?? 1;
  $('#coordinates').textContent = 'X ' + mmText(current.x * factor, unit) + ' · Y ' + mmText(current.y * factor, unit);
  if (gesture?.mode === 'pan') {
    const { start, camera: initial } = gesture;
    camera = { ...initial, x: initial.x - (event.clientX - start.x) / initial.scale, y: initial.y - (event.clientY - start.y) / initial.scale };
    frame();
    return;
  }
  if (gesture?.mode === 'marquee') {
    const { start } = gesture;
    const box = { x: Math.min(start.x, current.x), y: Math.min(start.y, current.y), width: Math.abs(start.x - current.x), height: Math.abs(start.y - current.y) };
    previewElement.replaceChildren(svg('rect', { ...box, class: 'marquee' }));
    gesture.box = box;
    return;
  }
  if (gesture?.mode === 'edit') {
    const { start, end, node, item, origin, corner, current: original, startScreen } = gesture;
    if (distance(startScreen, { x: event.clientX, y: event.clientY }) < 3 && !previewDrawing) return;
    const editable = candidate => !layerFor(candidate.layer).locked;
    let next;
    if (end === 'rotate') {
      const pivot = item.anchor ? origin : toWorld(origin, objectBounds(item).center);
      const theta = point => Math.atan2(point.y - pivot.y, point.x - pivot.x);
      const delta = (theta(current) - theta(start)) * 180 / Math.PI;
      const adjusted = event.shiftKey ? Math.round(delta / 15) * 15 : delta;
      next = original.objects.map(object => object.id === item.id ? rotateObject(item, origin, adjusted) : object);
    } else if (end === 'corner') {
      next = original.objects.map(object => object.id === item.id ? resizeObjectCorner(item, origin, corner, pointer(event, true), event.shiftKey) : object);
    } else if (end === 'opening-resize') {
      const parent = original.objects.find(object => object.id === item.parent);
      const max = Math.hypot(parent.width, parent.height) * (1 - item.t);
      const width = Math.max(1, Math.min(max, toLocal(origin, pointer(event, true)).x));
      next = original.objects.map(object => object.id === item.id ? { ...item, width } : object);
    } else if (end === 'note-resize') {
      const before = Math.hypot(start.x - origin.x, start.y - origin.y);
      const after = Math.hypot(current.x - origin.x, current.y - origin.y);
      const markupScale = Math.max(0.35, Math.min(5, (item.markupScale ?? 1) * after / Math.max(1, before)));
      next = original.objects.map(object => object.id === item.id ? { ...item, markupScale } : object);
    } else if (end === 'node') {
      const world = pointer(event, true);
      const rad = -item.angle * Math.PI / 180;
      const x = world.x - item.x;
      const y = world.y - item.y;
      const point = { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) };
      let updated = item;
      if (item.kind === 'zone') updated = { ...item, points: item.points.map((old, index) => node === index ? [point.x, point.y] : old) };
      if (['path', 'route', 'truss'].includes(item.kind)) updated = { ...item, nodes: item.nodes.map((old, index) => node === index ? { ...old, ...point } : old) };
      if (item.kind === 'truss' && item.curve && !item.wall) {
        const curve = { end: { ...item.curve.end }, bend: { ...item.curve.bend } };
        const origin = node === 0 ? world : item;
        if (node === 0) {
          for (const key of ['end', 'bend']) curve[key] = { x: curve[key].x - point.x, y: curve[key].y - point.y };
        } else if (node === 1) curve.bend = point;
        else curve.end = point;
        if (!circularArc(curve.end, curve.bend)) return;
        updated = { ...item, x: origin.x, y: origin.y, curve, nodes: [{ x: 0, y: 0 }, curve.end] };
      }
      if (item.kind === 'arc') {
        if (node === 0) updated = { ...item, ...world, width: item.width - point.x, height: item.height - point.y, bend: { x: item.bend.x - point.x, y: item.bend.y - point.y } };
        if (node === 1) updated = { ...item, bend: point };
        if (node === 2) updated = { ...item, width: point.x, height: point.y };
        if (!circularArc({ x: updated.width, y: updated.height }, updated.bend)) return;
      }
      next = original.objects.map(object => object.id === item.id ? updated : object);
    } else if ((end === 'start' || end === 'finish') && item.kind === 'wall') {
      const endpoint = pointer(event, true);
      next = moveWallJoint(original.objects, item.id, end, endpoint, snapping, editable);
    } else if ((end === 'start' || end === 'finish') && item.kind === 'dimension') {
      const point = pointer(event, true);
      const from = end === 'start' ? point : item;
      const finish = end === 'finish' ? point : { x: item.x + item.width, y: item.y + item.height };
      const dimension = { ...item, x: from.x, y: from.y, width: finish.x - from.x, height: finish.y - from.y };
      next = original.objects.map(object => object.id === item.id ? dimension : object);
    } else if (end === 'text-resize') {
      const origin = objectOrigin(item, resolveEngineering(original));
      const point = pointer(event);
      const rad = -item.angle * Math.PI / 180;
      const x = point.x - origin.x;
      const y = point.y - origin.y;
      const actual = item.text ?? { ...defaultText(), width: objectBounds(item).maxX, size: 265, align: 'start', wrap: false };
      const vertical = ['vertical', 'verticalCurve'].includes(actual.mode);
      const span = Math.abs(vertical ? x * Math.sin(rad) + y * Math.cos(rad) : x * Math.cos(rad) - y * Math.sin(rad));
      const width = Math.max(50, span * (actual.align === 'middle' ? 2 : 1));
      const style = { ...actual, width, size: Math.max(10, actual.size * width / Math.max(1, actual.width)) };
      next = original.objects.map(object => object.id === item.id ? { ...object, text: style } : object);
    } else if (end === 'resize') {
      const point = pointer(event, true);
      const rad = -item.angle * Math.PI / 180;
      const dx = point.x - item.x;
      const dy = point.y - item.y;
      const width = Math.max(1, dx * Math.cos(rad) - dy * Math.sin(rad));
      const height = Math.max(1, dx * Math.sin(rad) + dy * Math.cos(rad));
      const axis = Math.abs(width / item.width - 1) >= Math.abs(height / item.height - 1) ? 'width' : 'height';
      const size = ['rect', 'circle'].includes(item.kind) ? resizeProportion(item, width, height, axis) : { width, height };
      next = original.objects.map(object => object.id === item.id ? { ...object, ...size } : object);
    } else {
      const deltaX = current.x - start.x;
      const deltaY = current.y - start.y;
      const dx = snapping ? Math.round(deltaX / 250) * 250 : deltaX;
      const dy = snapping ? Math.round(deltaY / 250) * 250 : deltaY;
      const walls = new Map(original.objects.filter(object => object.kind === 'wall').map(object => [object.id, object]));
      next = original.objects.map(object => {
        if (!selection.has(object.id) || !editable(object) || object.mount || (object.kind === 'truss' && object.wall)) return object;
        if (['door', 'window'].includes(object.kind)) {
          const wall = walls.get(object.parent);
          if (selection.has(wall.id) && editable(wall)) return object;
          const anchor = doorAnchor(wall, object.t);
          const limit = Math.max(0, 1 - object.width / Math.hypot(wall.width, wall.height));
          return { ...object, t: Math.min(limit, wallProjection(wall, { x: anchor.x + dx, y: anchor.y + dy })) };
        }
        if (object.anchor) {
          const host = original.objects.find(item => item.id === object.anchor.object);
          if (host && selection.has(host.id)) return object;
          const radians = host && !['door', 'window', 'route', 'truss'].includes(host.kind) ? -host.angle * Math.PI / 180 : 0;
          return { ...object, x: object.x + dx, y: object.y + dy, anchor: { ...object.anchor, x: object.anchor.x + dx, y: object.anchor.y + dy,
            dx: (object.anchor.dx ?? 0) + dx * Math.cos(radians) - dy * Math.sin(radians), dy: (object.anchor.dy ?? 0) + dx * Math.sin(radians) + dy * Math.cos(radians) } };
        }
        return { ...object, x: object.x + dx, y: object.y + dy };
      });
    }
    previewDrawing = { ...original, objects: next };
    paint();
    return;
  }
  if (pathPoints.length) {
    const current = pointer(event, true);
    const line = [...pathPoints, current];
    if (['arc', 'curved-truss'].includes(tool) && pathPoints.length === 2) {
      const [start, middle] = pathPoints;
      const candidate = { ...start, id: 'preview', kind: 'arc', angle: 0, width: current.x - start.x, height: current.y - start.y, bend: { x: middle.x - start.x, y: middle.y - start.y } };
      if (circularArc({ x: candidate.width, y: candidate.height }, candidate.bend)) {
        previewElement.replaceChildren(renderObject(candidate, { color: '#0373df' }, new Map(), drawing(), unit, true));
        return;
      }
    }
    const polyline = svg(tool === 'zone' && pathPoints.length >= 2 ? 'polygon' : 'polyline', { points: line.map(point => point.x + ',' + point.y).join(' '), class: 'calibration-line', fill: 'none' });
    previewElement.replaceChildren(polyline);
    return;
  }
  if (!firstPoint) return;
  const point = pointer(event, true);
  if (tool === 'calibrate' || tool === 'truss' || tool === 'audience-point') {
    previewElement.replaceChildren(svg('line', { x1: firstPoint.x, y1: firstPoint.y, x2: point.x, y2: point.y, class: 'calibration-line' }));
    return;
  }
  const draft = { ...draftShape(tool, firstPoint, point), id: 'preview', angle: 0 };
  previewElement.replaceChildren(renderObject(draft, { color: '#0373df' }, new Map(), drawing(), unit, true));
});

canvas.addEventListener('pointerup', () => {
  const completed = gesture;
  gesture = null;
  if (previewDrawing) {
    const next = previewDrawing;
    previewDrawing = null;
    setDrawing(next);
  } else if (completed?.mode === 'edit' && completed.toggle) {
    selection.delete(completed.item.id);
    render();
  }
  if (completed?.mode === 'marquee' && completed.box) {
    const { x, y, width, height } = completed.box;
    const byId = new Map(drawing().objects.map(item => [item.id, item]));
    for (const item of drawing().objects) {
      if (item.kind === 'zone' || !objectVisible(item, layerFor(item.layer))) continue;
      const origin = objectOrigin(item, byId);
      if (origin.x >= x && origin.x <= x + width && origin.y >= y && origin.y <= y + height) selection.add(item.id);
    }
    previewElement.replaceChildren();
    render();
  }
});

canvas.addEventListener('pointercancel', () => {
  gesture = null;
  previewDrawing = null;
  previewElement.replaceChildren();
  paint();
});
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  const bounds = canvas.getBoundingClientRect();
  const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
  zoomAt(Math.exp(-Math.max(-900, Math.min(900, pixels)) * 0.002), event.clientX - bounds.left, event.clientY - bounds.top);
}, { passive: false });

function showMenu(x, y, actions) {
  menu.innerHTML = actions.map(([id, label]) => '<button type="button" data-command="' + id + '">' + h(label) + '</button>').join('');
  menu.hidden = false;
  menu.style.left = Math.max(4, Math.min(window.innerWidth - menu.offsetWidth - 4, x)) + 'px';
  menu.style.top = Math.max(4, Math.min(window.innerHeight - menu.offsetHeight - 4, y)) + 'px';
  menu.querySelector('button')?.focus({ preventScroll: true });
}

canvas.addEventListener('contextmenu', event => {
  event.preventDefault();
  const hit = event.target.closest('[data-object]')?.dataset.object;
  if (hit && !selection.has(hit)) {
    selection.clear();
    selection.add(hit);
    render();
  }
  showMenu(event.clientX, event.clientY, selection.size
    ? [['properties', 'Properties'], ['copy', 'Copy'], ['duplicate', 'Duplicate'], ['delete', 'Delete']]
    : [['fit', 'Fit drawing'], ['calibrate', 'Calibrate scale']]);
});

function switchProject(id) {
  if (team.active) {
    void team.leave().then(() => switchProject(id)).catch(error => status(error.message, true));
    return;
  }
  workspace.activeId = id;
  undoStack.length = redoStack.length = 0;
  selection.clear();
  clipboard = [];
  view = 'plan';
  layerId = layerFor('walls') ? 'walls' : drawing().layers[0]?.id ?? '';
  activeTool('select');
  persist();
  render();
  fit();
}

function openProjects() {
  if (team.active) {
    void team.leave().then(openProjects).catch(error => status(error.message, true));
    return;
  }
  const options = workspace.projects.map(item => '<option value="' + item.id + '"' + (item.id === workspace.activeId ? ' selected' : '') + '>' + h(item.name) + '</option>').join('');
  openDialog('Projects', '<label>Open a drawing<select name="project">' + options + '</select></label><button id="new-project" type="button" class="outline">New project</button>', 'Open drawing', ({ project }) => switchProject(project));
  $('#new-project').onclick = () => openDialog('New project',
    field('Project', 'name', '', 'required maxlength="150" autofocus') + field('Building', 'building', 'Main building', 'required maxlength="150"') + field('Floor', 'floor', 'Ground floor', 'required maxlength="150"'),
    'Create project', values => {
      const newProject = checkpoint(createProject(values.name, values.building, values.floor), 'Initial drawing');
      workspace.projects.push(newProject);
      switchProject(newProject.id);
    });
}

async function exportBackup() {
  try {
    const current = project();
    const attachments = await media.exportFiles(current);
    const encoded = encodeBackup(current);
    const contents = attachments.length ? JSON.stringify({ ...JSON.parse(encoded), attachments }) : encoded;
    download(contents, 'application/json', '.avitplanner.json', current);
  } catch (error) { status(error.message, true); }
}

function fileName(current) {
  return current.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/g, '') || 'drawing';
}

function download(content, type, suffix, current = project()) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(current) + suffix;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('#backup-file').addEventListener('change', async event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  try {
    if (file.size > 138 * 1024 ** 2) throw new Error('This project backup is too large.');
    const raw = await file.text();
    const imported = await media.importFiles(decodeBackup(raw), JSON.parse(raw).attachments);
    workspace.projects.push(imported);
    switchProject(imported.id);
  } catch (error) {
    status('Could not import: ' + error.message, true);
  }
});

$('#media-file').addEventListener('change', async event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  if (team.active) {
    status('Media files use browser-local projects. Open a local drawing to insert them.', true);
    return;
  }
  const target = project().id;
  try {
    status('Loading media…');
    const entry = await media.importFile(file);
    if (project().id !== target || team.active) throw new Error('The project changed while the media was loading. Reopen it and choose the file again.');
    openDialog('Insert image or video', field('Name', 'name', entry.name.slice(0, 150), 'required maxlength="150"') +
      choices('Placement', 'surface', [['floor', 'Flat on plan'], ['wall', 'TV or projector surface']], entry.video ? 'wall' : 'floor'),
      'Place on drawing', values => {
        if (project().id !== target || team.active) return;
        const factor = drawing().scale?.factor ?? 1;
        const wall = values.surface === 'wall';
        const width = 1800;
        const height = width * entry.height / entry.width;
        view = 'plan';
        activeTool('select');
        placingMedia = { kind: 'media', name: values.name, width: width / factor, height: (wall ? 180 : height) / factor, elevation: wall ? 1050 : 0,
          media: { id: entry.id, type: entry.video ? 'video' : 'image', surface: values.surface, screenHeight: height } };
        render();
      });
  } catch (error) { status(error.message, true); }
});

async function exportScreenshot() {
  const captureView = view;
  const name = fileName(project());
  try {
    if (view === '3d' && !viewer) throw new Error('Wait for the 3D model to finish loading.');
    const image = view === '3d' ? await viewer.screenshot() : await drawingPng(canvas, media);
    showScreenshot(image, name, captureView === '3d' ? '3D' : captureView);
  } catch (error) { status(error.message, true); }
}

$('#dxf-file').addEventListener('change', async event => {
  const file = event.currentTarget.files[0];
  event.currentTarget.value = '';
  if (!file) return;
  try {
    if (file.size > 20 * 1024 ** 2) throw new Error('Use an ASCII DXF smaller than 20 MB.');
    const { drawing: imported, skipped, hasKnownUnits } = importDxf(await file.text());
    const message = '<p>' + imported.objects.length + ' editable paths will be imported at their file origin. ' +
      (hasKnownUnits ? 'The file provides drawing units.' : 'This file has no supported units. Calibrate it before relying on dimensions.') + '</p>' +
      (skipped.length ? '<p>Skipped entities: ' + h(skipped.join(', ')) + '.</p>' : '');
    openDialog('Import DXF linework', message + choices('Open in', 'target', [['new', 'New project'], ['current', 'Current drawing']], 'new'), 'Import DXF', ({ target }) => {
      if (target === 'new') {
        const next = checkpoint(createProject(file.name.replace(/\.dxf$/i, '').slice(0, 150), 'Imported CAD', 'Ground floor', imported), 'Imported linework');
        workspace.projects.push(next);
        switchProject(next.id);
        return;
      }
      const current = drawing();
      if (current.scale && !hasKnownUnits) {
        status('Import the unitless DXF as a separate project and calibrate it before overlaying it.', true);
        return;
      }
      const factor = current.scale?.factor ?? 1;
      const objects = imported.objects.map(item => ({ ...item, x: item.x / factor, y: item.y / factor,
        nodes: item.nodes.map(point => ({ x: point.x / factor, y: point.y / factor })) }));
      view = 'plan';
      selection.clear();
      setDrawing({ ...current, layers: [...current.layers, ...imported.layers], objects: [...current.objects, ...objects] });
      fit();
    });
  } catch (error) {
    status('Could not import DXF: ' + error.message, true);
  }
});

$('#inspector').addEventListener('submit', event => {
  if (event.target.id !== 'object-form') return;
  event.preventDefault();
  const item = drawing().objects.find(item => selection.has(item.id));
  const changes = Object.fromEntries(new FormData(event.target));
  const factor = drawing().scale?.factor ?? 1;
  if (!team.canEdit() || !item || layerFor(item.layer).locked || layerFor(changes.layer)?.locked) return;
  const next = { ...item, name: changes.name, layer: changes.layer };
  for (const key of ['x', 'y', 'width', 'height', 'thickness']) {
    if (!(key in changes)) continue;
    const current = item[key] ?? 180;
    if (Number(changes[key]) !== +(current * factor / units[unit]).toFixed(6)) {
      next[key] = Number(changes[key]) * units[unit] / factor;
    }
  }
  if ('angle' in changes) next.angle = Number(changes.angle);
  if ('t' in changes && Number(changes.t) !== +(item.t * 100).toFixed(2)) next.t = Number(changes.t) / 100;
  if (((['rect', 'circle', 'media'].includes(item.kind) || (item.kind === 'arc' && !item.bend)) && (next.width <= 0 || next.height <= 0)) ||
      (['door', 'window'].includes(item.kind) && next.width <= 0) ||
      (['wall', 'dimension'].includes(item.kind) && Math.hypot(next.width, next.height) < 1) || next.thickness <= 0 ||
      ['x', 'y', 'width', 'height', 'angle', 'thickness'].filter(key => key in next).some(key => !Number.isFinite(next[key]) || Math.abs(next[key]) > 1e12)) {
    status('Enter valid drawing dimensions.', true);
    return;
  }
  if (['door', 'window'].includes(item.kind)) {
    const parent = drawing().objects.find(object => object.id === item.parent);
    const length = Math.hypot(parent.width, parent.height);
    if (next.t * length + next.width > length + 0.1) {
      status('The opening must fit within its wall.', true);
      return;
    }
  }
  if (changes.ratioMode) {
    const axis = next.height !== item.height && next.width === item.width ? 'height' : 'width';
    Object.assign(next, resizeProportion(item, next.width, next.height, axis, changes.ratioMode));
  }
  if (item.kind === 'media') {
    next.elevation = Number(changes.mediaElevation) * units[unit];
    next.media = { ...item.media, surface: changes.mediaSurface, screenHeight: Number(changes.mediaScreenHeight) * units[unit] };
  }
  try {
    applyEngineeringFields(next, changes, unit, drawing());
  } catch (error) {
    status(error.message, true);
    return;
  }
  setDrawing({ ...drawing(), objects: drawing().objects.map(object => object.id === item.id ? next : object) });
});

$('#projects').onclick = event => {
  const bounds = event.currentTarget.getBoundingClientRect();
  showMenu(bounds.left, bounds.bottom + 5, [['project-directory', 'Project directory & site map'], ['project-progress', 'Discipline progress'],
    ['stage-demo', 'Open stage production example'], ['pilot-review', 'Pilot acceptance review'], ['team-projects', 'Team projects & access'], ['local-projects', 'Browser-local projects']]);
};
$('#save').onclick = () => {
  if (!team.canEdit()) return;
  const work = team.active;
  const name = work ? 'Version' : 'Checkpoint';
  openDialog('Save drawing ' + name.toLowerCase(), field(name + ' name', 'label', '', 'required maxlength="150" autofocus'),
    work ? 'Save personal version' : 'Save checkpoint', ({ label }) => {
      if (work) {
        return team.flush(work, label, true);
      } else {
        updateProject(checkpoint(project(), label));
        inspector = 'versions';
        render();
      }
    });
};
$('#versions').onclick = () => {
  if (team.active) {
    team.open('versions');
    return;
  }
  inspector = 'versions';
  renderInspector();
};
$('#team').onclick = () => team.open(team.active ? 'members' : 'projects');
$('#chat').onclick = () => team.open(team.active ? 'chat' : 'projects');
$('#progress').onclick = () => team.open('progress');
$('#file-menu').onclick = event => {
  const bounds = event.currentTarget.getBoundingClientRect();
  showMenu(bounds.left, bounds.bottom + 4, [['open-drawing', 'Open drawing backup…'], ['import-dxf', 'Import DXF linework…'],
    ['insert-media', 'Insert image or video…'], ['capture', 'Export screenshot…'], ['backup-drawing', 'Export drawing backup']]);
};
$('#backup').onclick = exportBackup;
$('#load').onclick = () => $('#backup-file').click();
$('#add-layer').onclick = () => openDialog('Add layer', field('Layer name', 'name', '', 'required maxlength="150" autofocus'), 'Add layer', ({ name }) => {
  layerId = uid();
  const layer = { id: layerId, name, category: 'Custom layers', color: '#426c8b', views: ['plan', 'ceiling'], visible: true, locked: false };
  setDrawing({ ...drawing(), layers: [...drawing().layers, layer] });
});
$('#add-symbol').onclick = () => {
  const scale = drawing().scale?.factor ?? 1;
  const selected = drawing().objects.find(item => selection.has(item.id) && ['rect', 'circle'].includes(item.kind));
  const size = (label, key, mm, extras = '') => field(label + ' (' + unit + ')', key, mm / units[unit], 'type="number" step="any" required ' + extras);
  openDialog('Create reusable symbol',
    field('Symbol name', 'name', selected?.name ?? '', 'required maxlength="100" autofocus') + field('Reference prefix', 'code', selected?.symbolCode ?? 'EQ', 'required maxlength="8" pattern="[A-Za-z0-9]+"') +
    choices('Shape', 'kind', [['rect', 'Rectangle'], ['circle', 'Ellipse']], selected?.kind ?? 'rect') +
    choices('Layer', 'layer', drawing().layers.map(layer => [layer.id, layer.name]), selected?.layer ?? 'av') +
    '<div class="field-grid">' + size('Width', 'width', (selected?.width ?? 500) * scale, 'min="0.000001"') + size('Depth', 'height', (selected?.height ?? 350) * scale, 'min="0.000001"') +
    size('Height', 'depth', selected?.depth ?? 150, 'min="0.000001"') + size('Elevation', 'z', selected?.elevation ?? 0) + '</div>',
    'Save symbol', values => {
      const symbol = { ...values, code: values.code.toUpperCase(), category: 'Custom symbols' };
      for (const key of ['width', 'height', 'depth', 'z']) symbol[key] = Number(values[key]) * units[unit];
      setDrawing({ ...drawing(), symbols: [...(drawing().symbols ?? []), symbol] });
    });
};
$('#layer-search').oninput = renderSidebar;
$('#units').onchange = event => {
  unit = event.currentTarget.value;
  renderInspector();
  paint();
};
$('#zoom-in').onclick = () => zoomAt(1.3);
$('#zoom-out').onclick = () => zoomAt(1 / 1.3);
$('#fit').onclick = fit;
$('#fit-model').onclick = () => viewer?.fit();
$('#top-camera').onclick = () => viewer?.fit(true);
$('#audience-camera').onclick = () => viewer?.audience(audienceViews.get(project().id));
$('#show-effects').onclick = event => {
  showEffects = !showEffects;
  event.currentTarget.setAttribute('aria-pressed', String(showEffects));
  paint();
};
$('#wall-height').onclick = event => {
  fullWalls = !fullWalls;
  event.currentTarget.setAttribute('aria-pressed', fullWalls);
  paint();
};

function chooseAsset(index) {
  if (!team.canEdit()) {
    status('Start a working copy before placing equipment.', true);
    return;
  }
  const asset = templates()[index];
  if (!asset) return;
  activeTool('select');
  placingAsset = asset;
  const layer = layerFor(asset.layer);
  if (view === '3d' || !layer?.views.includes(view)) view = layer?.views[0] ?? 'plan';
  render();
}

$('#layers').addEventListener('dragstart', event => {
  const index = event.target.closest('[data-asset]')?.dataset.asset;
  if (index === undefined) return;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData('application/x-avitplanner-symbol', index);
});
canvas.addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('application/x-avitplanner-symbol')) event.preventDefault();
});
canvas.addEventListener('drop', event => {
  const index = event.dataTransfer.getData('application/x-avitplanner-symbol');
  if (index === '') return;
  event.preventDefault();
  const point = pointer(event, true);
  chooseAsset(Number(index));
  const asset = placingAsset;
  if (asset) {
    activeTool('select');
    place(createEquipment(asset, drawing(), point), asset.layer);
  }
});

function createOffsetTruss(wall) {
  const input = (name, key, value, extra = '') => field(name + ' (' + unit + ')', key, value / units[unit], 'type="number" step="any" required ' + extra);
  openDialog('Create offset truss', '<p>Offset from the selected wall centreline. Use a negative value for the opposite side.</p>' +
    input('Signed offset', 'offset', 914.4) + input('Truss width', 'width', 300, 'min="0.000001"') + input('Mount elevation', 'elevation', 2800),
  'Create truss', values => {
    const offset = Number(values.offset) * units[unit];
    const path = wallPath(wall, offset / (drawing().scale?.factor ?? 1));
    if (path.length < 2) {
      status('This offset collapses the curve. Enter a smaller offset or change sides.', true);
      return;
    }
    view = 'ceiling';
    activeTool('select');
    place(newTruss(path, wall.id, offset, Number(values.elevation) * units[unit], Number(values.width) * units[unit]), 'structural');
  });
}

function editRouteNodes(item, remove) {
  if (item?.kind !== 'route' || layerFor(item.layer).locked) return;
  const nodes = [...item.nodes];
  if (remove !== undefined) {
    const index = Number(remove);
    if (index <= 0 || index >= nodes.length - 1) return;
    nodes.splice(index, 1);
  } else {
    const path = resolveEngineering(drawing()).get(item.id).centerline.slice(item.source ? 1 : 0, item.target ? -1 : undefined);
    const legs = path.slice(1).map((point, index) => ({ length: distance(point, path[index]), index }));
    const index = legs.reduce((longest, current) => current.length > longest.length ? current : longest).index;
    const [a, b] = path.slice(index, index + 2);
    nodes.splice(index + 1, 0, { x: (a.x + b.x) / 2 - item.x, y: (a.y + b.y) / 2 - item.y, z: (a.z + b.z) / 2 });
  }
  setDrawing({ ...drawing(), objects: drawing().objects.map(object => object.id === item.id ? { ...item, nodes } : object) });
}

document.addEventListener('click', event => {
  if (event.target.closest('#team-dialog, #team-task, #screenshot-dialog, #projects, #file-menu')) return;
  const button = event.target.closest('button');
  if (!button) {
    menu.hidden = true;
    return;
  }
  const { action, command, view: nextView, panel: nextPanel, inspector: nextInspector, layer, toggleLayer, lockLayer, asset, restore: revisionId } = button.dataset;
  menu.hidden = true;
  if (action && tools[action]) chooseTool(action);
  if (action === 'finish-path') finishPath();
  if (action === 'fit') fit();
  if (action === 'text-menu') {
    const bounds = button.getBoundingClientRect();
    showMenu(bounds.right + 4, bounds.top, textStyles.map(([mode, name]) => ['text-' + mode, name]));
  }
  if (button.id === 'exchange') {
    const bounds = button.getBoundingClientRect();
    showMenu(bounds.left, bounds.top - 72, [['import-dxf', 'Import DXF linework'], ['export-dxf', 'Export visible 2D as DXF']]);
  }
  if (action === 'shapes') {
    const bounds = button.getBoundingClientRect();
    showMenu(bounds.left, bounds.bottom + 4, [['rect', 'Rectangle (R)'], ['circle', 'Ellipse (E)'], ['window', 'Window opening'], ['zone', 'Zone boundary'], ['select-zone', 'Select zones'], ['truss', 'Straight truss'], ['curved-truss', 'Curved truss'], ['audience-point', 'Set audience viewpoint'], ['text-straight', 'Text (T)'], ['pin', 'Place pin'], ['sticky', 'Place sticky note'], ['calibrate', 'Calibrate scale']]);
  }
  if (action === 'undo') traverseHistory(undoStack, redoStack);
  if (action === 'redo') traverseHistory(redoStack, undoStack);
  if (action === 'grid') {
    gridVisible = !gridVisible;
    frame();
    renderTools();
  }
  if (action === 'snap') {
    snapping = !snapping;
    renderTools();
  }
  if (command && tools[command]) chooseTool(command);
  if (command?.startsWith('text-')) {
    textMode = command.slice('text-'.length);
    const label = drawing().objects.find(item => selection.has(item.id) && item.kind === 'label');
    if (label && !layerFor(label.layer).locked && team.canEdit()) {
      setDrawing({ ...drawing(), objects: drawing().objects.map(item => item.id === label.id ? { ...item, text: { ...(item.text ?? defaultText()), mode: textMode } } : item) });
    } else chooseTool('label');
  }
  if (command === 'project-directory') team.open('directory');
  if (command === 'project-progress') team.open('progress');
  if (command === 'stage-demo') {
    let example = workspace.projects.find(item => item.stageDemo);
    if (!example) {
      example = checkpoint(createStageDemo(), 'Stage production example');
      workspace.projects.push(example);
    }
    switchProject(example.id);
  }
  if (command === 'pilot-review') team.open('pilot');
  if (command === 'team-projects') team.open('projects');
  if (command === 'local-projects') openProjects();
  if (command === 'open-drawing') $('#backup-file').click();
  if (command === 'backup-drawing') void exportBackup();
  if (command === 'capture') void exportScreenshot();
  if (command === 'insert-media') {
    if (team.active) status('Media uses browser-local storage. Open a local drawing to insert it.', true);
    else $('#media-file').click();
  }
  if (command === 'fit') fit();
  if (command === 'import-dxf') $('#dxf-file').click();
  if (command === 'export-dxf') download(exportDxf(drawing(), view), 'application/dxf', '.dxf');
  if (command === 'copy') copySelection();
  if (command === 'properties') {
    inspector = 'properties';
    renderInspector();
  }
  if (command === 'delete' || 'delete' in button.dataset) removeSelection();
  if (command === 'duplicate' || 'duplicate' in button.dataset) duplicate();
  if ('calibrate' in button.dataset) {
    if (view === '3d') view = 'plan';
    chooseTool('calibrate');
  }
  const selected = drawing().objects.find(item => selection.has(item.id));
  if ('teamHistory' in button.dataset) team.open('versions');
  if (selected && team.canEdit() && !layerFor(selected.layer).locked) {
    if ('aimFixture' in button.dataset) { view = 'plan'; chooseTool('aim-fixture'); }
    if ('formatLabel' in button.dataset) textDialog(selected, null, selected);
    if ('addObjectLabel' in button.dataset) {
      const resolved = resolveEngineering(drawing());
      const point = objectOrigin(resolved.get(selected.id), resolved);
      textDialog(point, selected);
    }
    if ('editMarkup' in button.dataset) noteDialog(selected.markupType, selected, null, selected);
    if ('goldenRatio' in button.dataset) {
      const form = $('#object-form');
      form.elements.ratioMode.value = 'golden';
      form.requestSubmit();
    }
  }
  if ('offsetTruss' in button.dataset && selected && !layerFor(selected.layer).locked) createOffsetTruss(selected);
  if ('spaceMounts' in button.dataset && selected?.kind === 'truss') {
    const placements = drawing().objects.filter(item => item.mount === selected.id).sort((a, b) => a.mountAt - b.mountAt);
    if (placements.some(item => layerFor(item.layer).locked)) {
      status('Unlock mounted equipment before spacing it.', true);
    } else if (placements.length) {
      const positions = new Map(placements.map((item, index) => [item.id, (index + 1) / (placements.length + 1)]));
      setDrawing({ ...drawing(), objects: drawing().objects.map(item => positions.has(item.id) ? { ...item, mountAt: positions.get(item.id) } : item) });
    }
  }
  if ('invertTruss' in button.dataset && selected?.kind === 'truss' && team.canEdit() && !layerFor(selected.layer).locked) {
    const next = selected.wall ? { ...selected, offset: -selected.offset } :
      { ...selected, curve: { ...selected.curve, bend: reflectBend(selected.curve.end, selected.curve.bend) } };
    setDrawing({ ...drawing(), objects: drawing().objects.map(item => item.id === next.id ? next : item) });
  }
  if ('addNode' in button.dataset || 'removeNode' in button.dataset) editRouteNodes(selected, button.dataset.removeNode);
  if (button.dataset.downloadSchedule) {
    const type = button.dataset.downloadSchedule;
    download(scheduleCsv(drawing(), type), 'text/csv;charset=utf-8', '-' + type + '.csv');
  }
  if ('pilotSystems' in button.dataset) {
    openDialog('Add INA systems example', '<p>Add illustrative equipment, a curved truss and a linked cable route as editable objects.</p>', 'Add example', () => {
      view = 'ceiling';
      setDrawing(addPilotSystems(drawing()));
    });
  }
  if (button.dataset.showObject) {
    const item = drawing().objects.find(object => object.id === button.dataset.showObject);
    const layer = layerFor(item.layer);
    if (view !== '3d' && !objectVisible(item, layer) && layer.visible) view = layer.views[0] ?? 'plan';
    selection.clear();
    selection.add(item.id);
    inspector = 'properties';
    render();
  }
  if (nextView && nextView !== view) {
    view = nextView;
    if (!drawing().objects.some(item => selection.has(item.id) && item.kind === 'media')) selection.clear();
    activeTool('select');
    render();
  }
  if (button.dataset.focusMedia && view === '3d') {
    if (viewer) viewer.focusMedia(button.dataset.focusMedia);
    else pendingMediaFocus = button.dataset.focusMedia;
  }
  if (nextPanel) {
    panel = nextPanel;
    $('#layer-search').value = '';
    renderSidebar();
  }
  if (nextInspector) {
    inspector = nextInspector;
    renderInspector();
  }
  if (layer) {
    layerId = layer;
    renderSidebar();
  }
  if (toggleLayer) updateLayer(toggleLayer, layer => ({ visible: !layer.visible }));
  if (lockLayer) updateLayer(lockLayer, layer => ({ locked: !layer.locked }));
  if (asset !== undefined) {
    chooseAsset(Number(asset));
  }
  if (revisionId) {
    const revision = project().revisions.find(item => item.id === revisionId);
    openDialog('Restore drawing v' + revision.number, '<p>Your current draft will be saved as a checkpoint first.</p>', 'Restore checkpoint', () => {
      undoStack.push(drawing());
      redoStack.length = 0;
      selection.clear();
      updateProject(restore(project(), revisionId));
      render();
      fit();
    });
  }
});

window.addEventListener('keydown', event => {
  if (dialog.open || $('#team-dialog').open || $('#team-task').open || $('#screenshot-dialog').open || event.target.matches?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  const modifier = event.ctrlKey || event.metaKey;
  if (modifier) {
    const actions = { z: () => event.shiftKey ? traverseHistory(redoStack, undoStack) : traverseHistory(undoStack, redoStack), y: () => traverseHistory(redoStack, undoStack), c: copySelection, v: pasteSelection, d: duplicate, s: () => $('#save').click() };
    if (actions[key] && (key !== 'c' || selection.size)) {
      event.preventDefault();
      actions[key]();
    }
    return;
  }
  if (key === ' ' && !event.target.closest?.('button')) {
    event.preventDefault();
    space = true;
  }
  if (key === 'escape') {
    menu.hidden = true;
    selection.clear();
    activeTool('select');
    render();
  }
  if (key === 'enter' && ['route', 'zone'].includes(tool) && !event.target.closest?.('button')) {
    event.preventDefault();
    finishPath();
  }
  if (key === 'delete') removeSelection();
  const toolMatch = Object.entries(tools).find(([, details]) => details[1].toLowerCase() === key);
  if (toolMatch && view !== '3d') chooseTool(toolMatch[0]);
  if (view !== '3d' && (key === '+' || key === '=')) zoomAt(1.3);
  if (view !== '3d' && key === '-') zoomAt(1 / 1.3);
  if (key === '0') fit();
});
window.addEventListener('keyup', event => { if (event.key === ' ') space = false; });
window.addEventListener('blur', () => { space = false; });
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY && event.newValue !== rawOnDisk) status('Another tab saved changes. Export this draft before reopening.', true);
});

for (const [id, image, label] of [
  ['plan', 'layers', 'Plan'], ['ceiling', 'grid', 'Ceiling / MEP'], ['model-view', 'cube', '3D'], ['team', 'people', 'Team'], ['chat', 'chat', 'Chat'], ['versions', 'history', 'Versions'],
  ['save', 'save', 'Save checkpoint'], ['backup', 'download', 'Export backup'], ['load', 'upload', 'Import'],
  ['exchange', 'more', ''],
  ['fullscreen', 'fullscreen', ''], ['reset-layout', 'layout', ''],
  ['capture-screen', 'camera', ''],
  ['progress', 'progress', ''],
  ['add-layer', 'plus', ''], ['add-symbol', 'plus', ''], ['zoom-in', 'plus', ''], ['zoom-out', 'minus', ''], ['fit', 'fit', '']
]) $('#' + id).innerHTML = icon(image) + (label ? '<span>' + label + '</span>' : '');
$('.layers-panel [data-restore-panel]').innerHTML = icon('layers');
$('.inspector-panel [data-restore-panel]').innerHTML = icon('layout');
$('#team').setAttribute('aria-label', 'Team');
$('#chat').setAttribute('aria-label', 'Chat');
$('#exchange').setAttribute('aria-label', 'CAD exchange');
$('#exchange').title = 'CAD exchange';

fetch('/release.json').then(response => {
  if (!response.ok) throw new Error('Release metadata unavailable');
  return response.json();
}).then(({ version, builtAt, browserOnly }) => {
  $('#release').textContent = 'App v' + version + ' · ' + dateText(builtAt);
  $('#release').dateTime = builtAt;
  return team.start(browserOnly === true);
}).catch(() => {
  $('#release').textContent = 'Release details unavailable';
  return team.start();
});

function configurePalette() {
  const palette = $('#tool-palette');
  const grip = $('#palette-grip');
  let position = { x: 9, y: 62 };
  let active;
  try { position = JSON.parse(localStorage.getItem('avitplanner.palette.position')) ?? position; } catch {}
  function move(next, save = false) {
    position = {
      x: Math.max(4, Math.min(stage.clientWidth - palette.offsetWidth - 4, Number(next.x) || 0)),
      y: Math.max(42, Math.min(stage.clientHeight - palette.offsetHeight - 4, Number(next.y) || 0))
    };
    palette.style.left = position.x + 'px';
    palette.style.top = position.y + 'px';
    if (save) {
      try { localStorage.setItem('avitplanner.palette.position', JSON.stringify(position)); } catch {}
    }
  }
  grip.addEventListener('pointerdown', event => {
    active = { x: event.clientX - position.x, y: event.clientY - position.y };
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => { if (active) move({ x: event.clientX - active.x, y: event.clientY - active.y }); });
  grip.addEventListener('pointerup', () => { active = null; move(position, true); });
  grip.addEventListener('pointercancel', () => { active = null; });
  grip.addEventListener('keydown', event => {
    const offsets = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] };
    if (!offsets[event.key]) return;
    event.preventDefault();
    const [x, y] = offsets[event.key];
    move({ x: position.x + x, y: position.y + y }, true);
  });
  new ResizeObserver(() => { if (!palette.hidden) move(position); }).observe(palette);
}

const workspaceLayout = configureWorkspaceLayout($('.workspace'));
configureFullscreen($('#fullscreen'), status);
$('#capture-screen').onclick = () => { void exportScreenshot(); };
$('#reset-layout').onclick = () => { workspaceLayout.reset(); fit(); };
new ResizeObserver(frame).observe(stage);
persist();
render();
fit();
configurePalette();
