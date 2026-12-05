import assert from 'node:assert/strict';
import test from 'node:test';
import { canRotate, objectBounds, resizeObjectCorner, rotateObject, toWorld } from '../public/transforms.js';

test('box rotation preserves its center and leaves other objects untouched', () => {
  const object = { kind: 'rect', x: 10, y: 20, width: 80, height: 20, angle: 0 };
  const result = rotateObject(object, object, 90);
  assert.equal(result.angle, 90);
  assert.deepEqual(toWorld(result, objectBounds(result).center), { x: 50, y: 30 });
  assert.equal(object.x, 10);
});

test('an opposite corner stays in place while a rotated box is resized', () => {
  const object = { kind: 'rect', x: 40, y: 60, width: 80, height: 40, angle: 90 };
  const fixed = toWorld(object, { x: object.width, y: object.height });
  const result = resizeObjectCorner(object, object, 'nw', toWorld(object, { x: -20, y: -10 }));
  assert.equal(result.width, 100);
  assert.equal(result.height, 50);
  assert.deepEqual(toWorld(result, { x: result.width, y: result.height }), fixed);
});

test('wall and screen transforms respect attachments and screen proportions', () => {
  const wall = { kind: 'wall', x: 0, y: 0, width: 10, height: 0, angle: 0 };
  const moved = rotateObject(wall, wall, 90);
  assert.deepEqual([moved.x, moved.y, moved.width, moved.height], [5, -5, 0, 10]);
  assert.equal(canRotate({ kind: 'door' }), false);
  const screen = { kind: 'media', x: 0, y: 0, width: 1200, height: 150, angle: 0, media: { surface: 'wall', screenHeight: 675 } };
  const wider = resizeObjectCorner(screen, screen, 'se', { x: 2400, y: 150 });
  assert.equal(wider.media.screenHeight, 1350);
});
