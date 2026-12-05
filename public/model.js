import { circularArc, completeLayerCatalogue, containments, routeStatuses, systems } from './engineering.js';
import { textStyles } from './markups.js';
import { validProduction } from './production.js';

export const SCHEMA = 1;
export const STORAGE_KEY = 'avitplanner.workspace.v1';
export const units = { mm: 1, cm: 10, m: 1000, ft: 304.8, in: 25.4 };
export const uid = () => globalThis.crypto.randomUUID();
export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const mmText = (mm, unit) => new Intl.NumberFormat('en', { maximumFractionDigits: unit === 'mm' ? 1 : 3 }).format(mm / units[unit]) + ' ' + unit;
export const isoNow = () => new Date().toISOString();

export function defaultLayers() {
  return [
    { id: 'zones', name: 'Exhibition zones', category: 'Base architecture', color: '#72a79b', views: ['plan'] },
    { id: 'walls', name: 'Walls & partitions', category: 'Base architecture', color: '#414c56', views: ['plan', 'ceiling'] },
    { id: 'openings', name: 'Doors & openings', category: 'Base architecture', color: '#587284', views: ['plan', 'ceiling'] },
    { id: 'fixtures', name: 'Furniture & exhibits', category: 'Interior & exhibition', color: '#9a7454', views: ['plan'] },
    { id: 'av', name: 'AV equipment', category: 'Engineering systems', color: '#7547bb', views: ['plan', 'ceiling'] },
    { id: 'ceiling', name: 'Lighting & ceiling', category: 'Engineering systems', color: '#bd8a14', views: ['ceiling'] },
    { id: 'annotations', name: 'Labels & dimensions', category: 'Documentation', color: '#526a87', views: ['plan', 'ceiling'] }
  ].map(layer => ({ ...layer, visible: true, locked: false }));
}

export function createProject(name, building = 'Main building', floor = 'Ground floor', drawing = null) {
  return {
    id: uid(), name, building, floor, modifiedAt: isoNow(), revisions: [],
    drawing: completeLayerCatalogue(drawing ?? { layers: defaultLayers(), objects: [], scale: null })
  };
}

export function checkpoint(project, label, now = isoNow()) {
  const revision = { id: uid(), number: (project.revisions.at(-1)?.number ?? 0) + 1, label, createdAt: now, drawing: structuredClone(project.drawing) };
  return { ...project, modifiedAt: now, revisions: [...project.revisions, revision] };
}

export function restore(project, revisionId, now = isoNow()) {
  const revision = project.revisions.find(item => item.id === revisionId);
  if (!revision) throw new Error('Checkpoint unavailable');
  const preserved = checkpoint(project, 'Before restoring drawing v' + revision.number, now);
  return checkpoint({ ...preserved, drawing: completeLayerCatalogue(structuredClone(revision.drawing)) }, 'Restored from drawing v' + revision.number, now);
}

export function doorAnchor(wall, t) {
  const { x, y, width, height } = wall;
  return { x: x + width * t, y: y + height * t, angle: Math.atan2(height, width) * 180 / Math.PI };
}

export function wallProjection(wall, point) {
  const lengthSquared = wall.width ** 2 + wall.height ** 2;
  const t = lengthSquared ? ((point.x - wall.x) * wall.width + (point.y - wall.y) * wall.height) / lengthSquared : 0;
  return Math.max(0, Math.min(1, t));
}

export function moveWallJoint(objects, wallId, end, point, join, editable = () => true) {
  const wall = objects.find(object => object.id === wallId);
  if (!wall || wall.kind !== 'wall') return objects;
  const previous = end === 'start' ? { x: wall.x, y: wall.y } : { x: wall.x + wall.width, y: wall.y + wall.height };
  return objects.map(object => {
    if (object.kind !== 'wall' || !editable(object) || (!join && object.id !== wallId)) return object;
    const start = { x: object.x, y: object.y };
    const finish = { x: object.x + object.width, y: object.y + object.height };
    const nextStart = distance(start, previous) < 0.001 ? point : start;
    const nextFinish = distance(finish, previous) < 0.001 ? point : finish;
    if (distance(nextStart, nextFinish) < 1) return object;
    return { ...object, ...nextStart, width: nextFinish.x - nextStart.x, height: nextFinish.y - nextStart.y };
  });
}

export function fitAttachedDoors(objects) {
  const walls = new Map(objects.filter(item => item.kind === 'wall').map(item => [item.id, item]));
  return objects.map(item => {
    if (item.kind !== 'door' && item.kind !== 'window') return item;
    const wall = walls.get(item.parent);
    if (!wall) return item;
    const length = Math.hypot(wall.width, wall.height);
    if (length < 1) return item;
    const width = Math.min(item.width, length);
    const t = Math.min(item.t, 1 - width / length);
    return t !== item.t || width !== item.width ? { ...item, t, width } : item;
  });
}

export function calibratedLength(a, b, scale) {
  return distance(a, b) * (scale?.factor ?? 1);
}

const kinds = new Set(['zone', 'wall', 'arc', 'door', 'window', 'rect', 'circle', 'label', 'dimension', 'route', 'truss', 'path', 'markup', 'media']);
const validId = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
const validText = value => typeof value === 'string' && value.length <= 300;
const validNumber = value => Number.isFinite(value) && Math.abs(value) <= 1e12;
const validColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const validNode = node => node && validNumber(node.x) && validNumber(node.y) && (node.z === undefined || validNumber(node.z));
const validEquipment = item => item && ['ref', 'manufacturer', 'model', 'datasheet', 'notes', 'status'].every(key => validText(item[key])) &&
  ['physicalWidth', 'physicalHeight', 'weight', 'power', 'price', 'tilt'].every(key => validNumber(item[key]));

export function validateDrawing(drawing) {
  if (!drawing || !Array.isArray(drawing.layers) || !Array.isArray(drawing.objects)) throw new Error('Invalid drawing');
  const layerIds = new Set();
  for (const layer of drawing.layers) {
    if (!layer || !validId(layer.id) || layerIds.has(layer.id) || !validText(layer.name) || !validText(layer.category) || !validColor(layer.color) || typeof layer.visible !== 'boolean' || typeof layer.locked !== 'boolean' || !Array.isArray(layer.views) || !layer.views.every(view => ['plan', 'ceiling'].includes(view))) throw new Error('Invalid layer');
    layerIds.add(layer.id);
  }
  const objects = new Map();
  for (const object of drawing.objects) {
    if (!object || !validId(object.id) || objects.has(object.id) || !kinds.has(object.kind) || !layerIds.has(object.layer) || !validText(object.name) || !['x', 'y', 'width', 'height', 'angle'].every(key => validNumber(object[key]))) throw new Error('Invalid drawing object');
    if (object.fill !== undefined && !validColor(object.fill)) throw new Error('Invalid object color');
    if (object.points !== undefined && (!Array.isArray(object.points) || !object.points.every(point => Array.isArray(point) && point.length === 2 && point.every(validNumber)))) throw new Error('Invalid polygon');
    if (object.kind === 'zone' && (!object.points || object.points.length < 3)) throw new Error('Invalid zone');
    if (object.kind === 'media' && (!object.media || !/^[a-f0-9-]{36}$/i.test(object.media.id) || !['image', 'video'].includes(object.media.type) ||
        !['floor', 'wall'].includes(object.media.surface) || !validNumber(object.media.screenHeight) || object.media.screenHeight <= 0 ||
        !validNumber(object.elevation) || object.elevation < 0 || object.width <= 0 || object.height <= 0)) throw new Error('Invalid drawing media');
    if (object.markupScale !== undefined && (!validNumber(object.markupScale) || object.markupScale < 0.35 || object.markupScale > 5)) throw new Error('Invalid note size');
    if (object.anchor && (!validNode(object.anchor) || !['dx', 'dy', 'u', 'v'].every(key => object.anchor[key] === undefined || validNumber(object.anchor[key])) || (object.anchor.object && !validId(object.anchor.object)))) throw new Error('Invalid drawing anchor');
    if (object.text && (object.kind !== 'label' || !textStyles.some(([mode]) => mode === object.text.mode) ||
        !['start', 'middle', 'end'].includes(object.text.align) || typeof object.text.wrap !== 'boolean' || !validColor(object.text.color) ||
        !validNumber(object.text.size) || object.text.size <= 0 || !validNumber(object.text.width) || object.text.width <= 0 ||
        !validNumber(object.text.bend) || Math.abs(object.text.bend) > 4)) throw new Error('Invalid text formatting');
    if (object.kind === 'markup' && (!['pin', 'sticky'].includes(object.markupType) || !['amber', 'blue', 'green', 'rose', 'violet'].includes(object.markupColor) ||
        typeof object.body !== 'string' || !object.body || object.body.length > 2000)) throw new Error('Invalid markup');
    if (object.ratioMode && (!['free', 'locked', 'golden'].includes(object.ratioMode) || (object.ratioMode !== 'free' && (!validNumber(object.ratio) || object.ratio <= 0)))) throw new Error('Invalid resize proportion');
    if (['labelX', 'labelY'].some(key => key in object && !validNumber(object[key]))) throw new Error('Invalid zone label');
    if (object.thickness !== undefined && (!validNumber(object.thickness) || object.thickness <= 0)) throw new Error('Invalid wall thickness');
    if (object.code !== undefined && !validText(object.code)) throw new Error('Invalid zone code');
    objects.set(object.id, object);
  }
  for (const object of objects.values()) {
    if (['door', 'window'].includes(object.kind)) {
      const parent = objects.get(object.parent);
      if (parent?.kind !== 'wall' || Math.hypot(parent.width, parent.height) < 1 || object.width <= 0 || !validNumber(object.t) || object.t < 0 || object.t > 1) throw new Error('Invalid door or window attachment');
    }
    if (object.bend && (!validNode(object.bend) || !circularArc({ x: object.width, y: object.height }, object.bend))) throw new Error('Invalid circular arc');
    if (object.kind === 'path' && (!Array.isArray(object.nodes) || object.nodes.length < 2 || !object.nodes.every(validNode) || typeof object.closed !== 'boolean')) throw new Error('Invalid linework');
    if (['elevation', 'depth', 'mountDrop', 'offset', 'sill'].some(key => key in object && !validNumber(object[key]))) throw new Error('Invalid elevation or offset');
    if (object.equipment && (!['rect', 'circle'].includes(object.kind) || !validEquipment(object.equipment))) throw new Error('Invalid equipment');
    if (object.production && (!object.equipment || !validProduction(object.production))) throw new Error('Invalid production configuration');
    if (object.mount && (!object.equipment || objects.get(object.mount)?.kind !== 'truss' || !validNumber(object.mountAt) || object.mountAt < 0 || object.mountAt > 1)) throw new Error('Invalid truss mount');
    if (object.kind === 'route') {
      if (!Array.isArray(object.nodes) || object.nodes.length < 2 || !object.nodes.every(validNode) ||
          !systems.some(system => system.id === object.system) || !containments.includes(object.containment) || !routeStatuses.includes(object.routeStatus) ||
          !validText(object.ref) || !validText(object.cableType) || !validText(object.assigned) || !validNumber(object.allowance) || object.allowance < 0) throw new Error('Invalid service route');
      if ([object.source, object.target].some(id => id && !objects.get(id)?.equipment)) throw new Error('Invalid route endpoint');
    }
    if (object.kind === 'truss') {
      if (!validNumber(object.width) || object.width <= 0 || !validNumber(object.offset) || !validNumber(object.elevation) ||
          (object.wall ? !['wall', 'arc'].includes(objects.get(object.wall)?.kind) : !Array.isArray(object.nodes) || object.nodes.length < 2 || !object.nodes.every(validNode))) throw new Error('Invalid truss');
      if (object.curve && (!validNode(object.curve.end) || !validNode(object.curve.bend) || !circularArc(object.curve.end, object.curve.bend))) throw new Error('Invalid truss arc');
    }
  }
  if (drawing.symbols !== undefined && (!Array.isArray(drawing.symbols) || !drawing.symbols.every(symbol => symbol && validText(symbol.name) && validText(symbol.category) && validText(symbol.code) &&
      layerIds.has(symbol.layer) && ['rect', 'circle'].includes(symbol.kind) && ['width', 'height', 'depth', 'z'].every(key => validNumber(symbol[key]))))) throw new Error('Invalid symbol library');
  if (drawing.scale !== null && (!drawing.scale || !validNumber(drawing.scale.factor) || drawing.scale.factor <= 0)) throw new Error('Invalid drawing scale');
  return drawing;
}

export function validateProject(project) {
  if (!project || !validId(project.id) || !['name', 'building', 'floor'].every(key => validText(project[key])) || !Number.isFinite(Date.parse(project.modifiedAt)) || !Array.isArray(project.revisions)) throw new Error('Invalid project');
  validateDrawing(project.drawing);
  for (const [index, revision] of project.revisions.entries()) {
    if (!revision || !validId(revision.id) || revision.number !== index + 1 || !validText(revision.label) || !Number.isFinite(Date.parse(revision.createdAt))) throw new Error('Invalid checkpoint');
    validateDrawing(revision.drawing);
  }
  return project;
}

export function readWorkspace(raw) {
  const workspace = JSON.parse(raw);
  if (workspace?.schema !== SCHEMA || !Array.isArray(workspace.projects) || !workspace.projects.length || !workspace.projects.some(project => project?.id === workspace.activeId)) throw new Error('Invalid workspace');
  workspace.projects.forEach(validateProject);
  if (new Set(workspace.projects.map(project => project.id)).size !== workspace.projects.length) throw new Error('Duplicate project');
  return workspace;
}

export function encodeBackup(project) {
  return JSON.stringify({ schema: SCHEMA, project }, null, 2);
}

export function decodeBackup(raw) {
  const data = JSON.parse(raw);
  if (data?.schema !== SCHEMA) throw new Error('Unsupported drawing file');
  const project = validateProject(data.project);
  return { ...project, id: uid(), drawing: completeLayerCatalogue(project.drawing) };
}
