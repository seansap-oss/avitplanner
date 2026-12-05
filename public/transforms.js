import { resizeProportion } from './markups.js';

const angle = degrees => degrees * Math.PI / 180;
const rotate = (point, degrees) => {
  const rad = angle(degrees);
  return { x: point.x * Math.cos(rad) - point.y * Math.sin(rad), y: point.x * Math.sin(rad) + point.y * Math.cos(rad) };
};
export const toWorld = (origin, point) => {
  const moved = rotate(point, origin.angle ?? 0);
  return { x: origin.x + moved.x, y: origin.y + moved.y };
};
export const toLocal = (origin, point) => rotate({ x: point.x - origin.x, y: point.y - origin.y }, -(origin.angle ?? 0));

export function objectBounds(item) {
  let points;
  if (['rect', 'circle', 'media'].includes(item.kind)) points = [{ x: 0, y: 0 }, { x: item.width, y: item.height }];
  if (['wall', 'dimension', 'arc'].includes(item.kind)) points = [{ x: 0, y: 0 }, { x: item.width, y: item.height }, ...(item.bend ? [item.bend] : [])];
  if (item.kind === 'zone') points = item.points.map(([x, y]) => ({ x, y }));
  if (['path', 'route', 'truss'].includes(item.kind)) points = item.nodes;
  if (item.kind === 'truss' && item.curve && !item.wall) points = [{ x: 0, y: 0 }, item.curve.end, item.curve.bend];
  if (item.kind === 'label') {
    const width = item.text?.width ?? item.name.length * 150;
    const size = item.text?.size ?? 265;
    const start = item.text?.align === 'middle' ? -width / 2 : item.text?.align === 'end' ? -width : 0;
    points = [{ x: start, y: -size }, { x: start + width, y: size }];
  }
  if (!points?.length) return null;
  const minX = Math.min(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxX = Math.max(...points.map(point => point.x));
  const maxY = Math.max(...points.map(point => point.y));
  return { minX, minY, maxX, maxY, center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } };
}

export function canRotate(item) {
  return !['door', 'window', 'markup'].includes(item.kind) && !(item.kind === 'truss' && item.wall) &&
    !(item.kind === 'route' && (item.source || item.target));
}

export function rotateObject(item, current, degrees) {
  const bounds = objectBounds(item);
  if (!bounds || !canRotate(item)) return item;
  const round = value => Math.round(value * 1e8) / 1e8;
  const normalized = value => round(((value + 180) % 360 + 360) % 360 - 180);
  if (item.mount || item.anchor) return { ...item, angle: normalized(item.angle + degrees) };
  const center = toWorld(current, bounds.center);
  if (['wall', 'dimension', 'route', 'truss'].includes(item.kind)) {
    const start = toWorld({ ...center, angle: degrees }, { x: item.x - center.x, y: item.y - center.y });
    if (item.nodes) return { ...item, ...start, nodes: item.nodes.map(node => ({ ...node, ...rotate(node, degrees) })),
      ...(item.curve ? { curve: { end: rotate(item.curve.end, degrees), bend: rotate(item.curve.bend, degrees) } } : {}) };
    const vector = rotate({ x: item.width, y: item.height }, degrees);
    return { ...item, x: round(start.x), y: round(start.y), width: round(vector.x), height: round(vector.y) };
  }
  const rotation = normalized(item.angle + degrees);
  const offset = rotate(bounds.center, rotation);
  return { ...item, angle: rotation, x: round(center.x - offset.x), y: round(center.y - offset.y) };
}

export function resizeObjectCorner(item, origin, handle, point, proportional = false) {
  const bounds = objectBounds(item);
  if (!bounds) return item;
  const positiveX = handle.includes('e');
  const positiveY = handle.includes('s');
  const anchor = { x: positiveX ? bounds.minX : bounds.maxX, y: positiveY ? bounds.minY : bounds.maxY };
  const target = toLocal(origin, point);
  const widthWas = bounds.maxX - bounds.minX;
  const heightWas = bounds.maxY - bounds.minY;
  let width = Math.max(1, (target.x - anchor.x) * (positiveX ? 1 : -1));
  let height = Math.max(1, (target.y - anchor.y) * (positiveY ? 1 : -1));
  const axis = Math.abs(width / Math.max(1, widthWas) - 1) >= Math.abs(height / Math.max(1, heightWas) - 1) ? 'width' : 'height';
  if (['rect', 'circle', 'media'].includes(item.kind)) {
    let resize = resizeProportion(item, width, height, axis);
    if (proportional && (!item.ratioMode || item.ratioMode === 'free')) {
      resize = { ...resizeProportion({ ...item, ratioMode: 'locked', ratio: item.width / item.height }, width, height, axis), ratioMode: 'free' };
    }
    const next = toWorld(origin, { x: positiveX ? 0 : item.width - resize.width, y: positiveY ? 0 : item.height - resize.height });
    if (item.media?.surface === 'wall') resize.media = { ...item.media, screenHeight: item.media.screenHeight * resize.width / item.width };
    return { ...item, ...resize, ...(item.mount ? {} : next) };
  }
  if (proportional && widthWas > 0 && heightWas > 0) {
    if (axis === 'width') height = width * heightWas / widthWas;
    else width = height * widthWas / heightWas;
  }
  const scaleX = widthWas > 0 ? width / widthWas : 1;
  const scaleY = heightWas > 0 ? height / heightWas : 1;
  const move = (x, y) => ({ x: anchor.x + (x - anchor.x) * scaleX, y: anchor.y + (y - anchor.y) * scaleY });
  if (item.kind === 'zone') {
    const points = item.points.map(([x, y]) => { const next = move(x, y); return [next.x, next.y]; });
    const label = move(item.labelX ?? bounds.center.x, item.labelY ?? bounds.center.y);
    return { ...item, points, labelX: label.x, labelY: label.y };
  }
  if (item.curve) {
    const zero = move(0, 0);
    const adjustedOrigin = toWorld(origin, zero);
    const shift = point => { const shifted = move(point.x, point.y); return { x: shifted.x - zero.x, y: shifted.y - zero.y }; };
    const curve = { end: shift(item.curve.end), bend: shift(item.curve.bend) };
    return { ...item, ...adjustedOrigin, curve, nodes: [{ x: 0, y: 0 }, curve.end] };
  }
  if (item.nodes) return { ...item, nodes: item.nodes.map(node => ({ ...node, ...move(node.x, node.y) })) };
  return item;
}
