import { escapeHtml as h } from './graphics.js';
import { circularArc, containments, resolveEngineering, routeLength, routeStatuses, systems, worldPoint } from './engineering.js';
import { mmText, units } from './model.js';
import { beamGeometry, productionSettings, validProduction } from './production.js';

export function nextReference(code, drawing, position) {
  const zone = position && drawing.objects.find(item => {
    if (item.kind !== 'zone' || !item.code) return false;
    const points = item.points.map(([x, y]) => worldPoint(item, { x, y }));
    let inside = false;
    for (let index = 0, before = points.length - 1; index < points.length; before = index++) {
      const a = points[index], b = points[before];
      if ((a.y > position.y) !== (b.y > position.y) && position.x < (b.x - a.x) * (position.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  });
  const prefix = (zone ? zone.code + '-' : '') + code + '-';
  const existing = new Set(drawing.objects.map(item => (item.equipment?.ref ?? item.ref ?? '').toUpperCase()));
  let sequence = 1;
  while (existing.has(prefix.toUpperCase() + String(sequence).padStart(2, '0'))) sequence++;
  return prefix + String(sequence).padStart(2, '0');
}

export function createEquipment(template, drawing, point) {
  const scale = drawing.scale?.factor ?? 1;
  const equipment = {
    ...point, kind: template.kind, name: template.name, width: template.width / scale, height: template.height / scale,
    elevation: template.z, depth: template.depth, layer: template.layer, symbolCode: template.code,
    equipment: {
      ref: nextReference(template.code, drawing, point), manufacturer: '', model: '', datasheet: '', notes: '',
      status: 'Proposed', weight: 0, power: 0, price: 0, tilt: 0, physicalWidth: template.width, physicalHeight: template.height
    }
  };
  const profile = productionSettings(equipment);
  if (profile) equipment.production = profile;
  return equipment;
}

export function choices(label, key, items, selected) {
  return '<label>' + h(label) + '<select name="' + key + '">' + items.map(([value, name]) => '<option value="' + h(value) + '"' +
    (value === selected ? ' selected' : '') + '>' + h(name) + '</option>').join('') + '</select></label>';
}

export function engineeringFields(item, drawing, unit, field) {
  const number = (label, key, value, extras = '') => field(label, key, value, 'type="number" step="any" required ' + extras);
  const physical = (label, key, value, extras = '') => number(label + ' (' + unit + ')', key, value / units[unit], extras);
  const text = (label, key, value) => field(label, key, value ?? '', 'maxlength="250"');
  const list = array => array.map(value => [value, value]);
  if (item.equipment) {
    const data = item.equipment;
    const trusses = drawing.objects.filter(candidate => candidate.kind === 'truss');
    return productionFields(item, drawing, unit, field) + '<details' + (productionSettings(item) ? '' : ' open') + '><summary>Equipment</summary>' + text('Equipment reference', 'equipmentRef', data.ref) +
      '<div class="field-grid">' + physical('Mount elevation', 'elevation', item.elevation ?? 0) + physical('Body height', 'depth', item.depth ?? 100, 'min="0.000001"') +
      physical('Physical width', 'physicalWidth', data.physicalWidth, 'min="0"') + physical('Physical depth', 'physicalHeight', data.physicalHeight, 'min="0"') +
      number('Weight (kg)', 'weight', data.weight, 'min="0"') + number('Power (W)', 'power', data.power, 'min="0"') +
      number('Price', 'price', data.price, 'min="0"') + number('Tilt (°)', 'tilt', data.tilt, 'min="-90" max="90"') + '</div>' +
      choices('Status', 'equipmentStatus', list(routeStatuses), data.status) + text('Manufacturer', 'manufacturer', data.manufacturer) +
      text('Model', 'equipmentModel', data.model) + text('Datasheet URL', 'datasheet', data.datasheet) + text('Notes', 'equipmentNotes', data.notes) +
      choices('Truss mounting', 'mount', [['', 'Free standing / manual position'], ...trusses.map(truss => [truss.id, truss.ref + ' · ' + truss.name])], item.mount ?? '') +
      '<div class="field-grid">' + number('Along truss (%)', 'mountAt', (item.mountAt ?? 0.5) * 100, 'min="0" max="100"') +
      physical('Mount offset', 'mountDrop', item.mountDrop ?? 0) + '</div></details>';
  }
  if (item.kind === 'route') {
    const equipment = drawing.objects.filter(object => object.equipment).map(object => [object.id, object.equipment.ref + ' · ' + object.name]);
    const routePoints = item.nodes.map((node, index) => '<div class="route-node"><b>Waypoint ' + (index + 1) + '</b><div class="field-grid">' +
      physical('Elevation', 'nodeZ' + index, node.z ?? item.elevation) +
      (index > 0 && index < item.nodes.length - 1 ? '<button type="button" data-remove-node="' + index + '">Remove</button>' : '') +
      '</div></div>').join('');
    return '<details open><summary>Cable route</summary>' + text('Cable reference', 'routeRef', item.ref) +
      choices('System', 'system', systems.map(({ id, name }) => [id, name]), item.system) +
      choices('Containment', 'containment', list(containments), item.containment) +
      choices('Status', 'routeStatus', list(routeStatuses), item.routeStatus) +
      text('Cable type', 'cableType', item.cableType) + text('Assigned to', 'assigned', item.assigned) +
      physical('Installation allowance', 'allowance', item.allowance, 'min="0"') +
      choices('Source equipment', 'source', [['', 'Free endpoint'], ...equipment], item.source ?? '') +
      choices('Destination equipment', 'target', [['', 'Free endpoint'], ...equipment], item.target ?? '') +
      choices('Line pattern', 'pattern', [['', 'System default'], ['solid', 'Solid'], ['10 4', 'Dashed'], ['2 4', 'Dotted']], item.pattern === '' ? 'solid' : item.pattern ?? '') +
      text('Line colour (hex, optional)', 'routeColor', item.fill) +
      '<details><summary>Waypoint elevations</summary>' + routePoints + '<button type="button" data-add-node>Add waypoint</button></details></details>';
  }
  if (item.kind === 'truss') {
    const walls = drawing.objects.filter(object => ['wall', 'arc'].includes(object.kind));
    const arc = item.curve && circularArc(item.curve.end, item.curve.bend);
    return '<details open><summary>Truss</summary>' + text('Truss reference', 'trussRef', item.ref) +
      physical('Truss width', 'trussWidth', item.width, 'min="0.000001"') +
      physical('Mount elevation', 'elevation', item.elevation) +
      choices('Follow wall', 'wall', [['', 'Independent path'], ...walls.map(wall => [wall.id, wall.name])], item.wall ?? '') +
      physical('Signed wall offset', 'offset', item.offset) +
      (arc ? '<p class="muted">Radius ' + h(mmText(arc.radius * (drawing.scale?.factor ?? 1), unit)) + ' · Sweep ' + Math.round(Math.abs(arc.sweep * 180 / Math.PI)) + '°</p>' : '') +
      (item.wall || item.curve ? '<button type="button" data-invert-truss>' + (item.wall ? 'Flip to other side of wall' : 'Invert curve') + '</button> ' : '') +
      '<button type="button" data-space-mounts>Space mounted equipment evenly</button></details>';
  }
  if (item.kind === 'window' || item.kind === 'door') {
    return '<div class="field-grid">' + physical('Opening height', 'depth', item.depth ?? (item.kind === 'window' ? 1300 : 2100), 'min="0.000001"') +
      physical('Sill height', 'sill', item.sill ?? (item.kind === 'window' ? 900 : 0), 'min="0"') + '</div>';
  }
  if (item.kind === 'wall' || item.kind === 'arc') {
    const arc = item.bend && circularArc({ x: item.width, y: item.height }, item.bend);
    return physical('Wall height', 'depth', item.depth ?? 3000, 'min="0.000001"') +
      (arc ? '<p class="muted">Radius ' + h(mmText(arc.radius * (drawing.scale?.factor ?? 1), unit)) + ' · Sweep ' + Math.round(Math.abs(arc.sweep * 180 / Math.PI)) + '°</p>' : '') +
      '<button type="button" data-offset-truss>Create offset truss…</button>';
  }
  return '';
}

function productionFields(item, drawing, unit, field) {
  const settings = productionSettings(item);
  if (!settings) return '';
  const { profile } = settings;
  const adjustable = ['light', 'projector', 'screen', 'fog', 'mirror'].includes(profile);
  if (!adjustable) return '';
  const number = (label, key, value, limits = '') => field(label, key, value, 'type="number" step="any" required ' + limits);
  const active = '<label class="check-label"><input type="checkbox" name="productionEnabled" value="yes"' + (settings.enabled ? ' checked' : '') + '>Show effect in preview</label>';
  const color = field(profile === 'light' ? 'RGB colour' : profile === 'screen' ? 'Display frame colour' : 'Preview colour', 'productionColor', settings.color, 'type="color"');
  const heading = ['light', 'projector'].includes(profile) ? '<div class="field-grid">' +
    number('Pan offset (°)', 'productionPan', settings.pan, 'min="-360" max="360"') +
    number('Downward tilt (°)', 'productionTilt', settings.tilt, 'min="-89" max="89"') +
    number((profile === 'projector' ? 'Throw distance' : 'Beam reach') + ' (' + unit + ')', 'productionDistance', settings.distance / units[unit], 'min="0.0001"') +
    (profile === 'light' ? number('Beam angle (°)', 'productionBeam', settings.beam, 'min="4" max="110"') +
      number('Intensity (%)', 'productionLevel', settings.level, 'min="0" max="100"') :
      number('Throw ratio', 'throwRatio', settings.throwRatio, 'min="0.1" max="25"') +
      number('Image aspect ratio', 'productionAspect', settings.aspect, 'min="0.5" max="6"')) + '</div>' : '';
  const sources = drawing.objects.filter(object => object.kind === 'media').map(object => [object.media.id, object.name]);
  if (settings.media && !sources.some(([id]) => id === settings.media)) sources.push([settings.media, 'Current attached file']);
  const display = ['screen', 'projector'].includes(profile) ? choices('Display content', 'productionMedia', [['', 'Built-in AV test pattern'], ...sources], settings.media) : '';
  const beam = profile === 'projector' ? beamGeometry(item) : null;
  const coverage = beam ? '<p class="muted">Estimated image ' + h(mmText(beam.width, unit)) + ' × ' + h(mmText(beam.height, unit)) + '</p>' : '';
  const pitch = profile === 'screen' && item.symbolCode === 'LED' ? number('LED pixel pitch (mm)', 'pixelPitch', settings.pixelPitch, 'min="0.1" max="50"') +
    '<p class="muted">Estimated raster ' + Math.round(item.width * (drawing.scale?.factor ?? 1) / settings.pixelPitch) + ' × ' +
    Math.round((item.depth ?? 1000) / settings.pixelPitch) + ' px</p>' : '';
  return '<details open><summary>' + ({ light: 'Lighting focus', projector: 'Projection', screen: 'Display setup', fog: 'Atmosphere', mirror: 'Mirror ball' }[profile]) +
    '</summary><input type="hidden" name="productionProfile" value="' + profile + '">' + active + color + heading + display + pitch + coverage +
    (['projector', 'light'].includes(profile) ? '<button type="button" data-aim-fixture>Aim on plan…</button>' : '') + '</details>';
}

export function applyEngineeringFields(next, changes, unit, drawing) {
  for (const key of ['elevation', 'depth', 'sill', 'offset', 'allowance', 'mountDrop']) {
    if (key in changes) {
      const value = Number(changes[key]) * units[unit];
      if (!Number.isFinite(value) || Math.abs(value) > 1e12) throw new Error('Enter a valid engineering dimension.');
      next[key] = value;
    }
  }
  if (next.equipment) {
    let ref = changes.equipmentRef.trim();
    if (!ref) ref = next.equipment.ref;
    assertUniqueReference(ref, next, drawing);
    next.equipment = {
      ref, manufacturer: changes.manufacturer, model: changes.equipmentModel, datasheet: changes.datasheet, notes: changes.equipmentNotes, status: changes.equipmentStatus,
      physicalWidth: Number(changes.physicalWidth) * units[unit], physicalHeight: Number(changes.physicalHeight) * units[unit],
      weight: Number(changes.weight), power: Number(changes.power), price: Number(changes.price), tilt: Number(changes.tilt)
    };
    if (next.mount && !changes.mount) {
      const resolved = resolveEngineering(drawing).get(next.id);
      Object.assign(next, { x: resolved.x, y: resolved.y, angle: resolved.angle, elevation: resolved.elevation });
    }
    next.mount = changes.mount;
    next.mountAt = Number(changes.mountAt) / 100;
    if (changes.productionProfile) {
      const settings = { ...productionSettings(next), enabled: changes.productionEnabled === 'yes', color: changes.productionColor };
      for (const [field, key] of [['productionPan', 'pan'], ['productionTilt', 'tilt'], ['productionBeam', 'beam'], ['productionLevel', 'level'],
        ['throwRatio', 'throwRatio'], ['productionAspect', 'aspect'], ['pixelPitch', 'pixelPitch']]) if (field in changes) settings[key] = Number(changes[field]);
      if ('productionDistance' in changes) settings.distance = Number(changes.productionDistance) * units[unit];
      if ('productionMedia' in changes) settings.media = changes.productionMedia;
      if (!validProduction(settings)) throw new Error('Check the fixture colour, aiming, and size values.');
      next.production = settings;
    }
  }
  if (next.kind === 'route') {
    next.ref = changes.routeRef.trim() || next.ref;
    assertUniqueReference(next.ref, next, drawing);
    for (const key of ['system', 'containment', 'routeStatus', 'cableType', 'assigned', 'source', 'target']) next[key] = changes[key];
    if (changes.pattern === '') delete next.pattern;
    else next.pattern = changes.pattern === 'solid' ? '' : changes.pattern;
    const color = changes.routeColor.trim();
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Enter a six-digit hex colour such as #1765b0.');
    if (color) next.fill = color;
    else delete next.fill;
    next.nodes = next.nodes.map((node, index) => ({ ...node, z: Number(changes['nodeZ' + index]) * units[unit] }));
  }
  if (next.kind === 'truss') {
    next.ref = changes.trussRef.trim() || next.ref;
    assertUniqueReference(next.ref, next, drawing);
    next.width = Number(changes.trussWidth) * units[unit];
    if (next.wall && !changes.wall) {
      const points = resolveEngineering(drawing).get(next.id).centerline;
      if (points.length < 2) throw new Error('Choose a valid truss offset before detaching it.');
      next.nodes = points.map(point => ({ x: point.x - next.x, y: point.y - next.y }));
      delete next.curve;
    }
    next.wall = changes.wall;
  }
  return next;
}

function assertUniqueReference(ref, item, drawing) {
  if (drawing.objects.some(candidate => candidate.id !== item.id && (candidate.equipment?.ref ?? candidate.ref)?.toUpperCase() === ref.toUpperCase())) {
    throw new Error('That reference already exists in this drawing.');
  }
}

export function scheduleRows(drawing) {
  const factor = drawing.scale?.factor ?? 1;
  const byId = resolveEngineering(drawing);
  const routes = [];
  const equipment = [];
  for (const item of byId.values()) {
    if (item.kind === 'route') {
      const length = routeLength(item.centerline, factor, item.allowance);
      routes.push({ ...item, length, sourceName: byId.get(item.source)?.equipment?.ref ?? '', targetName: byId.get(item.target)?.equipment?.ref ?? '' });
    }
    if (item.equipment) equipment.push(item);
  }
  return { routes, equipment };
}

export function scheduleCsv(drawing, type) {
  const { routes, equipment } = scheduleRows(drawing);
  const state = drawing.scale ? 'Calibrated' : 'Provisional';
  const rows = type === 'cables'
    ? [['Reference', 'Name', 'System', 'Cable', 'Source', 'Destination', 'Containment', 'Status', 'Assigned to', 'Horizontal mm', 'Vertical mm', 'Allowance mm', 'Total mm', 'Scale status'],
      ...routes.map(item => [item.ref, item.name, item.system, item.cableType, item.sourceName, item.targetName, item.containment, item.routeStatus, item.assigned, ...Object.values(item.length).map(value => Number(value.toFixed(2))), state])]
    : [['Reference', 'Name', 'Manufacturer', 'Model', 'Datasheet', 'Status', 'Width mm', 'Depth mm', 'Height mm', 'Weight kg', 'Power W', 'Price', 'Elevation mm', 'Notes', 'Scale status'],
      ...equipment.map(item => [item.equipment.ref, item.name, item.equipment.manufacturer, item.equipment.model, item.equipment.datasheet, item.equipment.status,
        item.equipment.physicalWidth, item.equipment.physicalHeight, item.depth, item.equipment.weight, item.equipment.power, item.equipment.price, item.elevation, item.equipment.notes, state])];
  return rows.map(row => row.map(value => {
    const cell = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
