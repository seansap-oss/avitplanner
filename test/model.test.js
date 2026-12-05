import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calibratedLength, checkpoint, decodeBackup, doorAnchor, encodeBackup, fitAttachedDoors,
  moveWallJoint, readWorkspace, restore, SCHEMA, validateDrawing
} from '../public/model.js';
import { createPilot } from '../public/pilot.js';

test('pilot has one theatre screen, attached doors, and provisional geometry', () => {
  const { drawing } = createPilot();
  validateDrawing(drawing);
  assert.equal(drawing.scale, null);
  assert.equal(drawing.objects.filter(item => item.name.includes('Theatre screen')).length, 1);
  const exit = drawing.objects.find(item => item.name.includes('Proposed left exit'));
  assert.equal(drawing.objects.find(item => item.id === exit.parent).name, 'G2 · Left exterior wall');
});

test('restoring checkpoints preserves the draft, old snapshot, and version sequence', () => {
  const initial = checkpoint(createPilot(), 'Original');
  const original = initial.revisions[0];
  const edited = { ...initial, drawing: { ...initial.drawing, objects: initial.drawing.objects.slice(1) } };
  const restored = restore(edited, original.id);
  assert.equal(restored.revisions.length, 3);
  assert.equal(restored.revisions[1].drawing.objects.length, edited.drawing.objects.length);
  assert.deepEqual(restored.drawing, original.drawing);
  assert.notEqual(restored.drawing, original.drawing);
  assert.equal(restored.revisions[2].number, 3);
});

test('joined wall edits update wall anchors and keep a door within a shortened wall', () => {
  const wall = { id: 'one', kind: 'wall', x: 0, y: 0, width: 10, height: 0 };
  const next = { id: 'two', kind: 'wall', x: 10, y: 0, width: 0, height: 10 };
  const door = { id: 'door', kind: 'door', parent: wall.id, t: 0.4, width: 7 };
  const updated = fitAttachedDoors(moveWallJoint([wall, next, door], wall.id, 'finish', { x: 8, y: 0 }, true));
  assert.equal(updated[0].width, 8);
  assert.equal(updated[1].x, 8);
  assert.equal(updated[1].x + updated[1].width, 10);
  assert.equal(doorAnchor(updated[0], updated[2].t).x, 1);
  const locked = moveWallJoint([wall, next], wall.id, 'finish', { x: 12, y: 2 }, true, object => object.id !== next.id);
  assert.deepEqual(locked[1], next);
});

test('backup round trips drawing and history and validates missing door parents', () => {
  const project = checkpoint(createPilot(), 'Original');
  const imported = decodeBackup(encodeBackup(project));
  assert.notEqual(imported.id, project.id);
  assert.deepEqual(imported.drawing, project.drawing);
  assert.deepEqual(imported.revisions, project.revisions);
  const workspace = { schema: SCHEMA, activeId: imported.id, projects: [imported] };
  assert.deepEqual(readWorkspace(JSON.stringify(workspace)), workspace);
  const door = imported.drawing.objects.find(item => item.kind === 'door');
  door.parent = 'unknown';
  assert.throws(() => validateDrawing(imported.drawing), /window attachment/i);
});

test('distance uses calibration and preserves provisional distance before calibration', () => {
  const origin = { x: 0, y: 0 };
  const point = { x: 3000, y: 4000 };
  assert.equal(calibratedLength(origin, point, null), 5000);
  assert.equal(calibratedLength(origin, point, { factor: 1.2 }), 6000);
});
