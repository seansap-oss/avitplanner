import { productionLibrary, stageLayers } from './production.js';

export const systems = [
  { id: 'signal', name: 'AV signal', color: '#7547bb', dash: '10 4' },
  { id: 'data', name: 'Data / network', color: '#1765b0', dash: '4 4' },
  { id: 'power', name: 'Normal power', color: '#b52a39', dash: '' },
  { id: 'ups', name: 'UPS', color: '#b95416', dash: '10 3 2 3' },
  { id: 'speaker', name: 'Speaker cable', color: '#26714e', dash: '2 4' },
  { id: 'control', name: 'Lighting control', color: '#8b6c0b', dash: '8 5' },
  { id: 'fibre', name: 'Fibre', color: '#85573b', dash: '2 3 9 3' },
  { id: 'security', name: 'CCTV / security', color: '#ac3979', dash: '6 4' },
  { id: 'spare', name: 'Spare conduit', color: '#667687', dash: '3 6' }
];

export const engineeringLayers = [
  ...stageLayers,
  { id: 'media', name: 'Images & display screens', color: '#427396', views: ['plan', 'ceiling'], category: 'Documentation' },
  { id: 'notes', name: 'Pins & sticky notes', color: '#ab7618', views: ['plan', 'ceiling'], category: 'Documentation' },
  { id: 'site', name: 'Columns, stairs & plan elements', color: '#596779', views: ['plan', 'ceiling'] },
  { id: 'structural', name: 'Truss & suspension', color: '#8f6910', views: ['ceiling'] },
  { id: 'hvac', name: 'HVAC equipment', color: '#16818e', views: ['ceiling'] },
  ...systems.map(({ id, name, color }) => ({ id, name, color, views: ['plan', 'ceiling'] }))
].map(layer => ({ ...layer, category: layer.category ?? (layer.id === 'site' ? 'Base architecture' : 'Engineering systems'), visible: true, locked: false }));

export const routeStatuses = ['Proposed', 'For review', 'Approved', 'Installed', 'Tested'];
export const containments = ['Conduit', 'Cable tray', 'Surface trunking', 'Open run', 'Undecided'];

const symbol = (code, name, category, layer, width, height, z, depth, kind = 'rect') =>
  ({ code, name, category, layer, width, height, z, depth, kind });

export const library = [
  symbol('COL', 'Structural column', 'Building elements', 'site', 420, 420, 0, 3000),
  symbol('STP', 'Stair flight', 'Building elements', 'site', 1200, 2400, 0, 1200),
  symbol('PC', 'Pedestal', 'Building elements', 'fixtures', 550, 550, 0, 1000),
  symbol('DC', 'Display case', 'Furniture & exhibits', 'fixtures', 1200, 650, 0, 1100),
  symbol('REC', 'Reception desk', 'Furniture & exhibits', 'fixtures', 1800, 750, 0, 1050),
  symbol('ST', 'Theatre chair', 'Furniture & exhibits', 'fixtures', 520, 510, 0, 940),
  symbol('BK', 'Living Book', 'Furniture & exhibits', 'fixtures', 1250, 950, 0, 1000),
  symbol('DK', 'Tablet dock', 'Furniture & exhibits', 'fixtures', 900, 450, 0, 1050),
  symbol('PJ', 'Projector', 'AV & IT', 'av', 420, 320, 2750, 140),
  symbol('SCR', 'Projection screen', 'AV & IT', 'av', 2400, 120, 900, 1350),
  symbol('DS', 'Digital display', 'AV & IT', 'av', 1250, 100, 1100, 720),
  symbol('KS', 'Touchscreen kiosk', 'AV & IT', 'av', 580, 480, 0, 1420),
  symbol('SP', 'Ceiling speaker', 'AV & IT', 'av', 310, 310, 2800, 140, 'circle'),
  symbol('MIC', 'Wireless mic receiver', 'AV & IT', 'av', 480, 250, 1000, 45),
  symbol('RK', 'Equipment rack', 'AV & IT', 'av', 650, 850, 0, 1850),
  symbol('SW', 'Network switch', 'AV & IT', 'av', 475, 300, 1100, 45),
  symbol('AP', 'Wi-Fi access point', 'AV & IT', 'data', 230, 230, 2750, 40, 'circle'),
  symbol('DAT', 'Data outlet', 'AV & IT', 'data', 120, 70, 350, 90),
  symbol('CAM', 'CCTV camera', 'Electrical & ceiling', 'security', 150, 150, 2750, 100, 'circle'),
  symbol('LGT', 'Ceiling light', 'Electrical & ceiling', 'ceiling', 320, 320, 2800, 80, 'circle'),
  symbol('LT', 'Lighting track', 'Electrical & ceiling', 'ceiling', 1600, 85, 2820, 75),
  symbol('PWR', 'Power outlet', 'Electrical & ceiling', 'power', 120, 70, 350, 90),
  symbol('UPS', 'UPS unit', 'Electrical & ceiling', 'ups', 440, 560, 0, 240),
  symbol('AC', 'HVAC cassette', 'HVAC', 'hvac', 840, 840, 2690, 220),
  symbol('GR', 'Supply grille', 'HVAC', 'hvac', 580, 300, 2850, 75),
  symbol('DUCT', 'Duct section', 'HVAC', 'hvac', 1600, 400, 2670, 240),
  ...productionLibrary
];

export function completeLayerCatalogue(drawing) {
  const existing = new Set(drawing.layers.map(layer => layer.id));
  return { ...drawing, layers: [...drawing.layers, ...engineeringLayers.filter(layer => !existing.has(layer.id))] };
}

export function objectVisibleInView(item, layer, view) {
  if (!layer?.visible || (view !== '3d' && !layer.views.includes(view))) return false;
  return !(view === 'ceiling' && item.layer === 'av' && item.equipment && (item.elevation ?? 0) <= 0 && !item.mount);
}

export function circularArc(end, bend) {
  const determinant = 2 * (end.x * bend.y - end.y * bend.x);
  if (Math.abs(determinant) < 0.001) return null;
  const e2 = end.x ** 2 + end.y ** 2;
  const b2 = bend.x ** 2 + bend.y ** 2;
  const center = { x: (e2 * bend.y - b2 * end.y) / determinant, y: (end.x * b2 - bend.x * e2) / determinant };
  const start = Math.atan2(-center.y, -center.x);
  const forward = angle => (angle - start + Math.PI * 4) % (Math.PI * 2);
  const endAngle = forward(Math.atan2(end.y - center.y, end.x - center.x));
  const bendAngle = forward(Math.atan2(bend.y - center.y, bend.x - center.x));
  const sweep = bendAngle < endAngle ? endAngle : endAngle - Math.PI * 2;
  return { center, start, sweep, radius: Math.hypot(center.x, center.y) };
}

const rotate = (point, angle) => {
  const theta = angle * Math.PI / 180;
  return { x: point.x * Math.cos(theta) - point.y * Math.sin(theta), y: point.x * Math.sin(theta) + point.y * Math.cos(theta) };
};

export const worldPoint = (item, point) => {
  const rotated = rotate(point, item.angle || 0);
  return { x: item.x + rotated.x, y: item.y + rotated.y };
};

export function wallPath(wall, offset = 0) {
  if (wall.kind === 'wall') {
    const length = Math.hypot(wall.width, wall.height);
    if (length < 1) return [];
    const x = -wall.height * offset / length;
    const y = wall.width * offset / length;
    return [worldPoint(wall, { x, y }), worldPoint(wall, { x: x + wall.width, y: y + wall.height })];
  }
  const arc = wall.bend && circularArc({ x: wall.width, y: wall.height }, wall.bend);
  if (arc) {
    const radius = arc.radius - Math.sign(arc.sweep) * offset;
    if (radius <= 1) return [];
    const segments = Math.max(8, Math.ceil(Math.abs(arc.sweep) * 18));
    return Array.from({ length: segments + 1 }, (_, index) => {
      const angle = arc.start + arc.sweep * index / segments;
      return worldPoint(wall, { x: arc.center.x + radius * Math.cos(angle), y: arc.center.y + radius * Math.sin(angle) });
    });
  }
  const w = wall.width;
  const h = wall.height;
  return Array.from({ length: 49 }, (_, index) => {
    const t = index / 48;
    const left = 1 - t;
    const dx = 2 * (left * w * 0.24 + t * w * 0.76);
    const dy = 2 * (left * -h * 1.35 + t * h * 0.35);
    const length = Math.hypot(dx, dy) || 1;
    return worldPoint(wall, { x: 2 * left * t * w * 0.24 + t * t * w - dy * offset / length, y: left ** 2 * h - 0.7 * left * t * h + dx * offset / length });
  });
}

export function positionOnPath(points, fraction) {
  const legs = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  if (!legs.length) return null;
  let remaining = fraction * legs.reduce((sum, length) => sum + length, 0);
  for (const [index, length] of legs.entries()) {
    if (length && (remaining <= length || index === legs.length - 1)) {
      const a = points[index];
      const b = points[index + 1];
      const t = Math.min(1, remaining / length);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
    }
    remaining -= length;
  }
  return null;
}

export function routePoints(route, byId) {
  const nodes = route.nodes.map(node => ({ x: route.x + node.x, y: route.y + node.y, z: node.z ?? route.elevation ?? 0 }));
  const attach = (id, index, source) => {
    const asset = byId.get(id);
    if (!asset) return;
    const point = worldPoint(asset, { x: asset.width / 2, y: asset.height / 2 });
    const riser = { ...point, z: nodes[index].z };
    nodes[index] = riser;
    const end = { ...point, z: asset.elevation ?? 0 };
    if (source) nodes.unshift(end);
    else nodes.push(end);
  };
  attach(route.target, nodes.length - 1, false);
  attach(route.source, 0, true);
  return nodes;
}

export function routeLength(points, calibration = 1, allowance = 0) {
  let horizontal = 0;
  let vertical = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1];
    const b = points[index];
    horizontal += Math.hypot(b.x - a.x, b.y - a.y) * calibration;
    vertical += Math.abs((b.z ?? 0) - (a.z ?? 0));
  }
  return { horizontal, vertical, allowance, total: horizontal + vertical + allowance };
}

export function resolveEngineering(drawing) {
  const byId = new Map(drawing.objects.map(item => [item.id, item]));
  const factor = drawing.scale?.factor ?? 1;
  for (const item of drawing.objects) {
    if (item.kind !== 'truss') continue;
    const wall = byId.get(item.wall);
    const curvePath = item.curve && wallPath({ ...item, kind: 'arc', width: item.curve.end.x, height: item.curve.end.y, bend: item.curve.bend });
    const centerline = wall ? wallPath(wall, item.offset / factor) : curvePath || item.nodes.map(node => ({ x: item.x + node.x, y: item.y + node.y }));
    byId.set(item.id, { ...item, centerline });
  }
  for (const item of drawing.objects) {
    if (!item.mount) continue;
    const truss = byId.get(item.mount);
    const position = truss?.centerline && positionOnPath(truss.centerline, item.mountAt);
    if (!position) continue;
    const angle = position.angle + item.angle;
    const half = rotate({ x: item.width / 2, y: item.height / 2 }, angle);
    byId.set(item.id, { ...item, x: position.x - half.x, y: position.y - half.y, angle, elevation: truss.elevation + (item.mountDrop ?? 0) });
  }
  for (const item of drawing.objects) {
    if (item.kind === 'route') byId.set(item.id, { ...item, centerline: routePoints(item, byId) });
  }
  return byId;
}

export function detachEngineering(objects, removed, resolved) {
  return objects.filter(item => !removed.has(item.id)).map(item => {
    if (item.mount && removed.has(item.mount)) {
      const { x, y, angle, elevation } = resolved.get(item.id);
      return { ...item, x, y, angle, elevation, mount: '', mountAt: 0 };
    }
    if (item.kind === 'truss' && removed.has(item.wall)) {
      const nodes = resolved.get(item.id).centerline.map(point => ({ x: point.x - item.x, y: point.y - item.y }));
      const { curve: _curve, ...remaining } = item;
      return { ...remaining, wall: '', nodes };
    }
    if (item.kind !== 'route' || (!removed.has(item.source) && !removed.has(item.target))) return item;
    const path = resolved.get(item.id).centerline;
    const nodes = item.nodes.slice();
    const next = { ...item, nodes };
    if (removed.has(item.source)) {
      const first = path[0];
      nodes[0] = { x: first.x - item.x, y: first.y - item.y, z: nodes[0].z };
      next.source = '';
    }
    if (removed.has(item.target)) {
      const last = path.at(-1);
      nodes[nodes.length - 1] = { x: last.x - item.x, y: last.y - item.y, z: nodes.at(-1).z };
      next.target = '';
    }
    return next;
  });
}
