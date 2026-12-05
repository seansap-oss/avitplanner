import { worldPoint } from './engineering.js';

export const noteColors = {
  amber: ['Amber', '#f3cc69', '#fff1b9'], blue: ['Blue', '#73b8fa', '#dceeff'],
  green: ['Green', '#77d0a1', '#ddf7e8'], rose: ['Rose', '#f09ba6', '#ffe5e8'], violet: ['Violet', '#bd9bed', '#f0e6ff']
};
export const displayColor = color => noteColors[color] ?? noteColors.amber;

export const textStyles = [
  ['straight', 'Horizontal'], ['vertical', 'Vertical'], ['curve', 'Curve up'],
  ['reverse', 'Curve down'], ['verticalCurve', 'Vertical curve'], ['wave', 'Wave']
];

export const defaultText = () => ({ mode: 'straight', size: 300, width: 2700, bend: 0.3, wrap: true, align: 'middle', color: '#263d52' });
const phi = (1 + Math.sqrt(5)) / 2;

export function resizeProportion(item, width, height, axis, mode = item.ratioMode ?? 'free') {
  if (mode === 'free') return { width, height, ratioMode: mode };
  const ratio = mode === 'golden' ? phi : item.ratioMode === 'locked' && item.ratio > 0 ? item.ratio : item.width / item.height;
  return axis === 'height' ? { width: height * ratio, height, ratioMode: mode, ratio }
    : { width, height: width / ratio, ratioMode: mode, ratio };
}

export function resolveAnchor(anchor, byId) {
  const object = byId.get(anchor?.object);
  if (!object) return { x: anchor.x, y: anchor.y };
  if (object.centerline?.length) {
    const point = object.centerline[Math.floor(object.centerline.length / 2)];
    return { x: point.x + (anchor.dx ?? 0), y: point.y + (anchor.dy ?? 0) };
  }
  if (['door', 'window'].includes(object.kind)) {
    const wall = byId.get(object.parent);
    if (wall) return { x: wall.x + wall.width * object.t + (anchor.dx ?? 0), y: wall.y + wall.height * object.t + (anchor.dy ?? 0) };
  }
  return worldPoint(object, {
    x: (anchor.u ?? 0) * object.width + (anchor.dx ?? 0),
    y: (anchor.v ?? 0) * object.height + (anchor.dy ?? 0)
  });
}

export function anchorAt(point, object, byId, centered = false) {
  const anchor = { x: point.x, y: point.y };
  if (!object || ['label', 'markup'].includes(object.kind)) return anchor;
  const item = byId.get(object.id) ?? object;
  anchor.object = item.id;
  anchor.dx = 0;
  anchor.dy = 0;
  if (centered && ['rect', 'circle'].includes(item.kind)) {
    anchor.u = anchor.v = 0.5;
    return { ...anchor, ...resolveAnchor(anchor, byId) };
  }
  const origin = resolveAnchor(anchor, byId);
  const angle = item.centerline || ['door', 'window'].includes(item.kind) ? 0 : -item.angle * Math.PI / 180;
  anchor.dx = (point.x - origin.x) * Math.cos(angle) - (point.y - origin.y) * Math.sin(angle);
  anchor.dy = (point.x - origin.x) * Math.sin(angle) + (point.y - origin.y) * Math.cos(angle);
  return anchor;
}

export function labelPath(text, span = text.width) {
  const half = span / 2;
  const bend = span * text.bend;
  const lead = text.align === 'start' ? 0 : text.align === 'end' ? -span : -half;
  const finish = lead + span;
  if (text.mode === 'curve') return 'M' + lead + ',0 Q' + (lead + half) + ',' + -bend + ' ' + finish + ',0';
  if (text.mode === 'reverse') return 'M' + lead + ',0 Q' + (lead + half) + ',' + bend + ' ' + finish + ',0';
  if (text.mode === 'verticalCurve') return 'M0,' + lead + ' Q' + bend + ',' + (lead + half) + ' 0,' + finish;
  if (text.mode === 'wave') return 'M' + lead + ',0 C' + (lead + span / 3) + ',' + -bend + ' ' + (lead + span * 2 / 3) + ',' + bend + ' ' + finish + ',0';
  return null;
}

export function wrapText(source, maxWidth, measure, wrap) {
  if (!wrap) return source.split('\n');
  return source.split('\n').flatMap(paragraph => {
    const lines = [];
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? line + ' ' + word : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word)) {
        if (line && measure(line + char.segment) > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += char.segment;
      }
    }
    return [...lines, line];
  });
}
