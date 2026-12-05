import { calibratedLength, doorAnchor, mmText } from './model.js';
import { circularArc, systems } from './engineering.js';
import { displayColor, labelPath, resolveAnchor, wrapText } from './markups.js';
import { beamGeometry, productionSettings } from './production.js';

const paths = {
  select: 'M4 3l14 10-7 1-3 6z', pan: 'M8 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a5 5 0 0 1-5 5h-2c-2 0-3-1-4-3l-4-5a1.5 1.5 0 0 1 2-2l2 2',
  wall: 'M3 19L21 5M4 15v5h5M16 4h5v5', arc: 'M3 18a15 15 0 0 1 18-12M3 18h3m15-12h-3', rect: 'M4 5h16v14H4z', circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  door: 'M5 21V3h13v18M5 3l9 3v15l-9-2m5-6h1', label: 'M4 6h16M12 6v13m-4 0h8', dimension: 'M3 16 16 3l5 5L8 21zM7 12l3 3m1-7 3 3m1-7 3 3',
  layers: 'm12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5', history: 'M3 12a9 9 0 1 1 3 7M3 12V6m0 6h6m3-5v5l4 2',
  save: 'M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-7h8v7', chevron: 'm6 9 6 6 6-6', grid: 'M4 4h16v16H4zM4 9h16M4 15h16M9 4v16M15 4v16',
  snap: 'M5 5v9a7 7 0 0 0 14 0V5h-4v9a3 3 0 0 1-6 0V5zM5 9h4m6 0h4', eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hidden: 'M3 3l18 18M9 6l3-.2c6 0 10 6 10 6a15 15 0 0 1-3 3M6 7a16 16 0 0 0-4 5s4 6 10 6c1 0 3 0 4-1',
  lock: 'M6 10h12v10H6zM8 10V7a4 4 0 1 1 8 0v3', unlock: 'M6 10h12v10H6zM8 10V7a4 4 0 0 1 7-3',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  undo: 'm8 5-5 5 5 5M3 10h11a5 5 0 0 1 0 10', redo: 'm16 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', upload: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  folder: 'M3 6h7l2 2h9v11H3z', more: 'M5 12h.01M12 12h.01M19 12h.01',
  cube: 'm12 3 8 4v10l-8 4-8-4V7zm0 8 8-4m-8 4L4 7m8 4v10',
  route: 'M5 6h10v12h4M7 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0m14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  window: 'M4 5h16v14H4zM4 10h16m-8 0v9m0-14v5',
  truss: 'M3 6h18v12H3zm0 0 6 12L15 6l6 12',
  pin: 'M12 22s6-7 6-13a6 6 0 1 0-12 0c0 6 6 13 6 13zm2-13a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  sticky: 'M4 4h16v11l-5 5H4zm11 16v-5h5M8 8h8m-8 4h7',
  chat: 'M4 4h16v12H9l-5 4zM8 8h8m-8 4h5',
  people: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-4M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0m3-4a4 4 0 0 1 0 8',
  fullscreen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  layout: 'M3 4h18v16H3zM8 4v16m8-16v16M11 10h2m-2 4h2',
  media: 'M3 4h18v13H3zm7 4 4 2.5-4 2.5zm-1 12h6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zm13 6.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  progress: 'M3 20h18M6 17v-4m6 4V9m6 8V4M4 8l5-3 4 1 6-4',
  screen: 'M3 4h18v13H3zm5 16h8m-4-3v3',
  light: 'M7 5h10v8H7zm3 8-3 7m7-7 3 7m-5-7v8',
  speaker: 'M7 3h10v18H7zm7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 7h4',
  deck: 'M3 8h18v8H3zm2 8v4m14-4v4M8 8v8m8-8v8',
  ramp: 'M3 18h18V7zm6 0v2m10-2v2',
  projector: 'M3 7h18v11H3zm10 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0m4 0h2',
  rack: 'M5 4h14v16H5zm3 5h8m-8 5h8',
  fog: 'M3 11h10v7H3zm12 2c4-1 4-4 6-4m-6 6c3-1 5 0 7-2',
  computer: 'M4 4h16v12H4zm5 16h6m-3-4v4'
};

export const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' + (paths[name] ?? paths.more) + '"/></svg>';
export const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function svg(tag, attributes = {}, content = '') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (content) node.textContent = content;
  return node;
}

export function objectOrigin(object, byId) {
  if (object.anchor) return { ...resolveAnchor(object.anchor, byId), angle: object.angle };
  return ['door', 'window'].includes(object.kind) ? doorAnchor(byId.get(object.parent), object.t) : object;
}

let textCanvas;
function formattedLabel(group, item, byId, selected) {
  const style = item.text;
  const host = byId.get(item.anchor?.object);
  const width = style.wrap && host && ['rect', 'circle'].includes(host.kind) ? Math.min(style.width, host.width * 0.9) : style.width;
  textCanvas ??= document.createElement('canvas').getContext('2d');
  textCanvas.font = '650 100px Segoe UI, sans-serif';
  const measure = content => textCanvas.measureText(content).width * style.size / 100;
  const lines = wrapText(item.name, width, measure, style.wrap);
  const paint = { 'font-size': style.size, 'font-weight': 650, fill: selected ? '#0668dd' : style.color, 'text-anchor': style.align };
  const path = labelPath(style, width);
  for (const [index, line] of lines.entries()) {
    const offset = index * style.size * 1.22;
    if (path) {
      const pathId = 'label-path-' + item.id;
      if (!index) group.append(svg('path', { id: pathId, d: path, fill: 'none', 'pointer-events': 'none' }));
      const text = svg('text', { ...paint, transform: style.mode === 'verticalCurve' ? 'translate(' + offset + ' 0)' : 'translate(0 ' + offset + ')' });
      const anchor = { start: '0%', middle: '50%', end: '100%' }[style.align];
      text.append(svg('textPath', { href: '#' + pathId, startOffset: anchor }, line));
      group.append(text);
    } else {
      const vertical = style.mode === 'vertical';
      group.append(svg('text', { ...paint, x: vertical ? offset : 0, y: vertical ? 0 : offset,
        ...(vertical ? { 'writing-mode': 'vertical-rl', 'text-orientation': 'upright' } : {}) }, line));
    }
  }
}

export function renderCanvasNote(note, position, scale, shared) {
  const [, color, pale] = displayColor(note.markupColor ?? note.color);
  const attributes = shared ? { 'data-note': note.id } : { 'data-object': note.id };
  const group = svg('g', { ...attributes, class: 'canvas-note', transform: 'translate(' + position.x + ' ' + position.y + ') scale(' + ((note.markupScale ?? 1) / scale) + ')' });
  const type = note.markupType ?? note.type;
  group.append(svg('title', {}, note.body));
  if (type === 'sticky') {
    group.append(svg('rect', { x: 9, y: -44, width: 133, height: 42, rx: 5, fill: pale, stroke: color, 'stroke-width': 1.4 }));
    const preview = note.body.replace(/\s+/g, ' ').trim();
    group.append(svg('text', { x: 17, y: -27, fill: '#26394e', 'font-size': 11, 'font-weight': 650 }, (preview.match(/^.{0,20}(?:\s|$)/u)?.[0].trim() ?? preview.slice(0, 19)) + (preview.length > 20 ? '…' : '')));
    group.append(svg('text', { x: 17, y: -12, fill: '#4a5e70', 'font-size': 9 }, (note.category ?? 'Drawing note').slice(0, 22)));
  }
  group.append(svg('path', { d: 'M 0 0 C -4 -4 -10 -9 -10 -15 A 10 10 0 1 1 10 -15 C 10 -9 4 -4 0 0 Z',
    fill: note.resolved_at ? '#c5ced9' : color, stroke: '#2b4058', 'stroke-width': 1 }));
  group.append(svg('circle', { cx: 0, cy: -15, r: 3, fill: '#ffffff' }));
  return group;
}

export function renderObject(object, layer, byId, drawing, unit, selected, poster) {
  const origin = objectOrigin(object, byId);
  const { width: w, height: h, kind } = object;
  const color = selected ? '#0668dd' : layer.color;
  if (kind === 'route' || kind === 'truss') {
    const group = svg('g', { 'data-object': object.id, class: selected ? 'object selected' : 'object' });
    const system = systems.find(system => system.id === object.system);
    const points = object.centerline.map(point => point.x + ',' + point.y).join(' ');
    group.append(svg('polyline', { points, fill: 'none', stroke: 'transparent', 'stroke-width': 11, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'stroke' }));
    const color = selected ? '#0668dd' : object.fill ?? system?.color ?? layer.color;
    const width = kind === 'truss' ? object.width / (drawing.scale?.factor ?? 1) : selected ? 3 : 2;
    group.append(svg('polyline', { points, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-dasharray': object.pattern ?? system?.dash ?? '', ...(kind === 'route' ? { 'vector-effect': 'non-scaling-stroke' } : {}), 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (kind === 'truss') group.append(svg('polyline', { points, fill: 'none', stroke: '#fff4cf', 'stroke-width': 1.5, 'stroke-dasharray': '4 4', 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none' }));
    return group;
  }
  const group = svg('g', { 'data-object': object.id, transform: 'translate(' + origin.x + ' ' + origin.y + ') rotate(' + (origin.angle || 0) + ')',
    class: 'object' + (selected ? ' selected' : '') + (kind === 'zone' ? ' zone-background' : '') });
  const line = (x1, y1, x2, y2, extras = {}) => group.append(svg('line', { x1, y1, x2, y2, stroke: color, ...extras }));
  if (kind === 'zone') {
    const x = object.labelX ?? object.points.reduce((sum, point) => sum + point[0], 0) / object.points.length;
    const y = object.labelY ?? object.points.reduce((sum, point) => sum + point[1], 0) / object.points.length;
    group.append(svg('polygon', { points: object.points.map(point => point.join(',')).join(' '), fill: object.fill ?? '#dce8e9', stroke: selected ? color : '#ffffff', 'stroke-width': selected ? 2 : 0.7, 'vector-effect': 'non-scaling-stroke', class: 'zone-fill' }));
    if (object.code) {
      group.append(svg('circle', { cx: x, cy: y - 570, r: 270, fill: '#384b54', 'pointer-events': 'none' }));
      group.append(svg('text', { x, y: y - 470, 'text-anchor': 'middle', 'font-size': 285, 'font-weight': 700, fill: '#ffffff', 'pointer-events': 'none' }, object.code));
    }
    group.append(svg('text', { x, y: y - 95, 'text-anchor': 'middle', 'font-size': 260, 'font-weight': 650, fill: '#293d49', 'pointer-events': 'none' }, object.name));
  } else if (kind === 'wall') {
    line(0, 0, w, h, { 'stroke-width': object.thickness ?? 180, 'stroke-linecap': 'square' });
  } else if (kind === 'arc') {
    const arc = object.bend && circularArc({ x: w, y: h }, object.bend);
    const path = arc ? 'M 0 0 A ' + arc.radius + ' ' + arc.radius + ' 0 ' + Number(Math.abs(arc.sweep) > Math.PI) + ' ' + Number(arc.sweep > 0) + ' ' + w + ' ' + h
      : 'M 0 ' + h + ' Q ' + w * 0.24 + ' ' + -h * 0.35 + ' ' + w + ' 0';
    group.append(svg('path', { d: path, fill: 'none', stroke: color, 'stroke-width': object.thickness ?? 180, 'stroke-linecap': 'round' }));
  } else if (kind === 'door') {
    line(0, 0, w, 0, { stroke: '#f9fafc', 'stroke-width': byId.get(object.parent)?.thickness ?? 180 });
    group.append(svg('path', { d: 'M0 0V' + -w + ' A ' + w + ' ' + w + ' 0 0 1 ' + w + ' 0', fill: 'none', stroke: color, 'stroke-width': 32 }));
  } else if (kind === 'window') {
    const thickness = byId.get(object.parent)?.thickness ?? 180;
    line(0, 0, w, 0, { stroke: '#b9dce7', 'stroke-width': thickness });
    line(0, 0, w, 0, { 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' });
  } else if (kind === 'media') {
    group.append(svg('rect', { width: w, height: h, fill: '#152b3e', stroke: color, 'vector-effect': 'non-scaling-stroke', 'stroke-width': selected ? 2 : 1 }));
    if (object.media.surface === 'floor') {
      group.append(svg('image', { x: 0, y: 0, width: w, height: h, ...(poster ? { href: poster } : {}),
        preserveAspectRatio: 'xMidYMid meet', 'data-media-frame': object.media.id, 'pointer-events': 'none' }));
    } else {
      group.append(svg('path', { d: 'M0 ' + (h + 140) + 'V' + h + 'H' + w + 'v140', stroke: '#427396', 'stroke-width': 1.5, fill: 'none', 'vector-effect': 'non-scaling-stroke' }));
    }
  } else if (kind === 'rect' || kind === 'circle') {
    const profile = productionSettings(object)?.profile;
    const fill = ({ deck: '#7688a0', ramp: '#a3b3c6', screen: '#263b56', curtain: '#435470', speaker: '#89a2b9', array: '#526b82', light: '#ffdfba' })[profile];
    const paint = { fill: object.layer === 'hvac' ? 'url(#hvac-hatch)' : object.fill ?? fill ?? 'none', stroke: color, 'stroke-width': selected ? 2 : 1, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'all' };
    if (kind === 'rect') group.append(svg('rect', { x: 0, y: 0, width: w, height: h, rx: 35, ...paint }));
    else group.append(svg('ellipse', { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, ...paint }));
    if (profile && object.layer.startsWith('stage-')) {
      const mark = ({ ramp: '▲', screen: '▤', speaker: '◉', array: '▦', light: '✦', fog: '≈', projector: '▷', rack: '▥', computer: '▣' })[profile];
      if (mark) group.append(svg('text', { x: w / 2, y: h / 2, 'dominant-baseline': 'middle', 'text-anchor': 'middle',
        'font-size': Math.max(50, Math.min(Math.min(h, w) * 0.6, 520)), fill: ['array', 'screen'].includes(profile) ? '#e6f4ff' : '#2a4258', 'pointer-events': 'none' }, mark));
    }
    if (selected && ['projector', 'light'].includes(profile)) {
      const beam = beamGeometry(object);
      if (beam?.settings.enabled) {
        const theta = beam.settings.pan * Math.PI / 180;
        const extent = beam.distance / (drawing.scale?.factor ?? 1) * Math.cos(beam.settings.tilt * Math.PI / 180);
        const span = beam.width / (drawing.scale?.factor ?? 1) * 0.5;
        group.append(svg('polygon', { points: '0,0 ' + extent + ',' + -span + ' ' + extent + ',' + span, transform: 'translate(' + (w / 2) + ' ' + (h / 2) + ') rotate(' + (theta * 180 / Math.PI) + ')',
          fill: beam.settings.color, 'fill-opacity': 0.14, stroke: beam.settings.color, 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none' }));
      }
    }
    if (object.equipment?.ref.startsWith('STP-')) {
      for (let step = 1; step < 8; step++) line(0, h * step / 8, w, h * step / 8, { 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' });
    }
  } else if (kind === 'label') {
    if (object.text) formattedLabel(group, object, byId, selected);
    else group.append(svg('text', { 'font-size': 265, 'font-weight': 700, fill: color }, object.name));
  } else if (kind === 'dimension') {
    const length = calibratedLength({ x: 0, y: 0 }, { x: w, y: h }, drawing.scale);
    line(0, 0, w, h, { 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' });
    group.append(svg('circle', { r: 60, fill: color }), svg('circle', { cx: w, cy: h, r: 60, fill: color }));
    group.append(svg('text', { x: w / 2, y: h / 2 - 120, 'text-anchor': 'middle', 'font-size': 250, 'font-weight': 700, fill: color }, (drawing.scale ? '' : '≈ ') + mmText(length, unit)));
  } else if (kind === 'path') {
    const points = object.nodes.map(point => point.x + ',' + point.y).join(' ');
    const node = object.closed ? 'polygon' : 'polyline';
    group.append(svg(node, { points, fill: 'none', stroke: 'transparent', 'stroke-width': 8, 'vector-effect': 'non-scaling-stroke' }));
    group.append(svg(node, { points, fill: 'none', stroke: color, 'stroke-width': selected ? 2 : 1.25, 'vector-effect': 'non-scaling-stroke' }));
  }
  return group;
}
