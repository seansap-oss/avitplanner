import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorAt, defaultText, labelPath, resizeProportion, resolveAnchor, wrapText } from '../public/markups.js';

test('a centered label follows movement and preserves its relative position after resize', () => {
  const item = { kind: 'rect', id: 'box', x: 20, y: 40, width: 80, height: 40, angle: 0 };
  const anchor = anchorAt({ x: 50, y: 60 }, item, new Map([[item.id, item]]), true);
  assert.deepEqual(resolveAnchor(anchor, new Map([[item.id, item]])), { x: 60, y: 60 });
  assert.deepEqual(resolveAnchor(anchor, new Map([[item.id, { ...item, x: 30, width: 120 }]])), { x: 90, y: 60 });
  assert.deepEqual(resolveAnchor(anchor, new Map()), { x: 60, y: 60 });
});

test('wrapping and curve styles are independent of drawing zoom', () => {
  const measure = text => text.length * 5;
  assert.deepEqual(wrapText('wide box\nLongword', 20, measure, true), ['wide', 'box', 'Long', 'word']);
  const text = defaultText();
  assert.equal(labelPath(text), null);
  assert.match(labelPath({ ...text, mode: 'curve' }), /,-810 /);
  assert.match(labelPath({ ...text, mode: 'reverse' }), /,810 /);
});

test('proportional resize keeps the chosen dimension', () => {
  const shape = { width: 5000, height: 3000 };
  const golden = resizeProportion(shape, 3500, 3000, 'width', 'golden');
  assert.equal(golden.width, 3500);
  assert.ok(Math.abs(golden.width / golden.height - 1.61803398875) < 1e-9);
  const locked = resizeProportion(shape, 5000, 2100, 'height', 'locked');
  assert.equal(locked.height, 2100);
  assert.equal(locked.width, 3500);
});
