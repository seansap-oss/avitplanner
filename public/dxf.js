import { circularArc, objectVisibleInView, resolveEngineering, wallPath, worldPoint } from './engineering.js';
import { uid } from './model.js';

const degrees = radians => radians * 180 / Math.PI;
const radians = angle => angle * Math.PI / 180;
const normalized = angle => (angle % 360 + 360) % 360;
const cleanLayer = name => name.replace(/[^\w -]/g, '_').trim().slice(0, 110) || 'Layer';
const unitsToMm = new Map([[1, 25.4], [2, 304.8], [4, 1], [5, 10], [6, 1000]]);

export function exportDxf(drawing, view = 'plan') {
  const output = [];
  const pair = (code, value) => output.push(code, value);
  const layerNames = new Map();
  const names = new Set();
  const visible = drawing.layers.filter(layer => layer.visible && (view === '3d' || layer.views.includes(view)));
  const layersById = new Map(visible.map(layer => [layer.id, layer]));
  for (const layer of visible) {
    const base = cleanLayer(layer.name);
    let name = base;
    for (let suffix = 2; names.has(name.toLowerCase()); suffix++) name = base + '_' + suffix;
    layerNames.set(layer.id, name);
    names.add(name.toLowerCase());
  }
  const scale = drawing.scale?.factor ?? 1;
  const entity = (kind, layer, subclass) => {
    pair(0, kind);
    pair(100, 'AcDbEntity');
    pair(8, layer);
    pair(100, subclass);
  };
  const polyline = (layer, points, closed = false) => {
    if (points.length < 2) return;
    entity('LWPOLYLINE', layer, 'AcDbPolyline');
    pair(90, points.length);
    pair(70, Number(closed));
    for (const point of points) {
      pair(10, point.x * scale);
      pair(20, -point.y * scale);
    }
  };
  const archArc = (item, layer) => {
    const arc = item.bend && circularArc({ x: item.width, y: item.height }, item.bend);
    if (!arc) return polyline(layer, wallPath(item));
    const center = worldPoint(item, arc.center);
    const start = -(degrees(arc.start) + item.angle);
    const end = start - degrees(arc.sweep);
    entity('ARC', layer, 'AcDbCircle');
    pair(10, center.x * scale);
    pair(20, -center.y * scale);
    pair(30, 0);
    pair(40, arc.radius * scale);
    pair(100, 'AcDbArc');
    pair(50, normalized(arc.sweep > 0 ? end : start));
    pair(51, normalized(arc.sweep > 0 ? start : end));
  };
  pair(0, 'SECTION');
  pair(2, 'HEADER');
  pair(9, '$ACADVER');
  pair(1, 'AC1015');
  pair(9, '$INSUNITS');
  pair(70, drawing.scale ? 4 : 0);
  if (!drawing.scale) pair(999, 'AVITPlanner provisional drawing. Confirm the scale before using dimensions.');
  pair(0, 'ENDSEC');
  pair(0, 'SECTION');
  pair(2, 'TABLES');
  pair(0, 'TABLE');
  pair(2, 'LAYER');
  pair(70, visible.length);
  for (const item of visible) {
    pair(0, 'LAYER');
    pair(100, 'AcDbSymbolTableRecord');
    pair(100, 'AcDbLayerTableRecord');
    pair(2, layerNames.get(item.id));
    pair(70, 0);
    pair(62, 7);
    pair(6, 'CONTINUOUS');
  }
  pair(0, 'ENDTAB');
  pair(0, 'ENDSEC');
  pair(0, 'SECTION');
  pair(2, 'ENTITIES');
  for (const item of resolveEngineering(drawing).values()) {
    const layer = layerNames.get(item.layer);
    if (!layer || !objectVisibleInView(item, layersById.get(item.layer), view)) continue;
    const points = values => values.map(([x, y]) => worldPoint(item, { x, y }));
    if (item.kind === 'arc') archArc(item, layer);
    if (item.kind === 'wall' || item.kind === 'dimension') polyline(layer, points([[0, 0], [item.width, item.height]]));
    if (item.kind === 'zone') polyline(layer, points(item.points), true);
    if (item.kind === 'path') polyline(layer, item.nodes.map(point => worldPoint(item, point)), item.closed);
    if (item.kind === 'route' || item.kind === 'truss') polyline(layer, item.centerline.filter((node, index, list) => !index || node.x !== list[index - 1].x || node.y !== list[index - 1].y));
    if (item.kind === 'rect') polyline(layer, points([[0, 0], [item.width, 0], [item.width, item.height], [0, item.height]]), true);
    if (item.kind === 'circle') polyline(layer, Array.from({ length: 32 }, (_, index) => {
      const angle = index * Math.PI * 2 / 32;
      return worldPoint(item, { x: item.width * (1 + Math.cos(angle)) / 2, y: item.height * (1 + Math.sin(angle)) / 2 });
    }), true);
  }
  pair(0, 'ENDSEC');
  pair(0, 'EOF');
  return output.join('\r\n') + '\r\n';
}

export function importDxf(source) {
  const lines = source.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines[0]?.includes('AutoCAD Binary DXF') || lines.length % 2 || lines.length > 500000) throw new Error('Choose a supported ASCII DXF file.');
  const groups = [];
  for (let index = 0; index < lines.length; index += 2) {
    if (!/^\s*\d+\s*$/.test(lines[index])) throw new Error('Invalid DXF group code.');
    groups.push([Number(lines[index]), lines[index + 1].trim()]);
  }
  const units = groups.findIndex(([code, value]) => code === 9 && value === '$INSUNITS');
  const unitsCode = groups[units + 1]?.[0] === 70 && units >= 0 ? Number(groups[units + 1][1]) : 0;
  const factor = unitsToMm.get(unitsCode) ?? 1;
  const hasKnownUnits = unitsToMm.has(unitsCode);
  const layers = new Map();
  const objects = [];
  const skipped = new Set();
  const start = groups.findIndex(([code, value], index) => code === 2 && value === 'ENTITIES' && groups[index - 1]?.[1] === 'SECTION');
  if (start === -1) throw new Error('This DXF has no ENTITIES section.');

  for (let index = start + 1; index < groups.length;) {
    const [code, kind] = groups[index++];
    if (code !== 0) continue;
    if (kind === 'ENDSEC') break;
    const data = [];
    while (index < groups.length && groups[index][0] !== 0) data.push(groups[index++]);
    const get = key => data.find(([code]) => code === key)?.[1];
    const value = key => Number(get(key));
    const point = (x, y) => ({ x: x * factor, y: -y * factor });
    let points;
    let closed = false;
    if (kind === 'LINE') points = [point(value(10), value(20)), point(value(11), value(21))];
    if (kind === 'LWPOLYLINE' && !data.some(([code, entry]) => [40, 41, 42].includes(code) && Number(entry) !== 0)) {
      closed = (value(70) & 1) !== 0;
      points = data.flatMap(([code, x], index) => code === 10 && data[index + 1]?.[0] === 20 ? [point(Number(x), Number(data[index + 1][1]))] : []);
    }
    if (kind === 'ARC' || kind === 'CIRCLE') {
      const radius = value(40);
      const first = kind === 'CIRCLE' ? 0 : value(50);
      const sweep = kind === 'CIRCLE' ? 360 : normalized(value(51) - first);
      const at = fraction => {
        const angle = radians(first + fraction * sweep);
        return point(value(10) + radius * Math.cos(angle), value(20) + radius * Math.sin(angle));
      };
      if (sweep > 0 && radius > 0) {
        closed = kind === 'CIRCLE';
        const segments = Math.ceil(sweep / 5);
        points = Array.from({ length: segments + (closed ? 0 : 1) }, (_, index) => at(index / segments));
      }
    }
    const supportedNormal = [210, 220, 230].every((code, index) => get(code) === undefined || value(code) === (index === 2 ? 1 : 0));
    const inModelSpace = get(67) !== '1' && (!get(410) || get(410).toLowerCase() === 'model');
    if (!points || !supportedNormal || !inModelSpace || points.length < 2 || points.some(node => !Number.isFinite(node.x) || !Number.isFinite(node.y))) {
      skipped.add(kind);
      continue;
    }
    const name = cleanLayer(get(8) || '0');
    if (!layers.has(name)) layers.set(name, { id: uid(), category: 'DXF linework', name, color: '#56718c', locked: false, visible: true, views: ['plan', 'ceiling'] });
    const first = points[0];
    objects.push({ id: uid(), kind: 'path', name: kind + ' · ' + name, layer: layers.get(name).id, ...first, width: 0, height: 0, angle: 0, closed,
      nodes: points.map(node => ({ x: node.x - first.x, y: node.y - first.y })) });
  }
  if (!objects.length) throw new Error('No supported DXF geometry was found.');
  return { drawing: { layers: [...layers.values()], objects, scale: hasKnownUnits ? { factor: 1 } : null }, skipped: [...skipped], hasKnownUnits };
}
