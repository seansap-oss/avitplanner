import assert from 'node:assert/strict';
import test from 'node:test';
import { circularArc, library, resolveEngineering, worldPoint } from '../public/engineering.js';
import { beamGeometry, productionLibrary, reflectBend } from '../public/production.js';
import { validateDrawing } from '../public/model.js';
import { createStageDemo } from '../public/stage-demo.js';
import { currentProgress, progressCsv, progressInput } from '../public/progress.js';

test('production catalogue and stage example validate and place true curved truss mounts', () => {
  assert.ok(productionLibrary.length >= 45);
  const codes = library.map(item => item.code);
  assert.equal(new Set(codes).size, codes.length);
  const { drawing } = createStageDemo();
  validateDrawing(drawing);
  assert.ok(drawing.objects.some(item => item.production?.profile === 'ramp'));
  const truss = drawing.objects.find(item => item.kind === 'truss');
  const lamp = drawing.objects.find(item => item.mount === truss.id && item.mountAt === 0.5);
  const first = resolveEngineering(drawing).get(lamp.id);
  const modified = { ...truss, curve: { ...truss.curve, bend: reflectBend(truss.curve.end, truss.curve.bend) } };
  const other = resolveEngineering({ ...drawing, objects: drawing.objects.map(item => item.id === truss.id ? modified : item) }).get(lamp.id);
  assert.equal(first.elevation, truss.elevation + lamp.mountDrop);
  const before = worldPoint(first, { x: first.width / 2, y: first.height / 2 });
  const after = worldPoint(other, { x: other.width / 2, y: other.height / 2 });
  assert.ok(before.y < truss.y && after.y > truss.y);
  assert.ok(Math.abs(circularArc(truss.curve.end, truss.curve.bend).radius - circularArc(modified.curve.end, modified.curve.bend).radius) < 1e-6);
});

test('projector image size follows throw ratio and light aiming uses the mounted orientation', () => {
  const lens = beamGeometry({ symbolCode: 'SPJ', angle: 0 });
  assert.equal(lens.width, 7500);
  assert.equal(lens.height, 4218.75);
  const lighting = beamGeometry({ symbolCode: 'SPOT', angle: 90 });
  assert.ok(lighting.direction.x < -0.8);
  assert.ok(lighting.direction.y < -0.5);
  assert.ok(lighting.width > 2000 && lighting.width < 2300);
});

test('progress validates evidence, percentages and dates, and exports the latest update safely', () => {
  const entry = { discipline: 'HSE', status: 'In progress', percent: 42, visibility: 'team', due: '2026-12-15', note: '=bad()' };
  assert.deepEqual(progressInput(entry), entry);
  assert.throws(() => progressInput({ ...entry, due: '2026-02-30' }), /target date/);
  assert.throws(() => progressInput({ ...entry, status: 'Complete' }), /100%/);
  assert.throws(() => progressInput({ ...entry, note: ' ' }), /add an update/);
  assert.equal(currentProgress([entry, { ...entry, percent: 20 }])[0].percent, 42);
  assert.match(progressCsv([entry]), /"'=bad\(\)"/);
});
