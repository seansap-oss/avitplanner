import assert from 'node:assert/strict';
import test from 'node:test';
import { exportDxf, importDxf } from '../public/dxf.js';
import { circularArc, completeLayerCatalogue, detachEngineering, library, resolveEngineering, routeLength, wallPath } from '../public/engineering.js';
import { createEquipment, scheduleCsv } from '../public/engineering-ui.js';
import { checkpoint, createProject, restore, validateDrawing } from '../public/model.js';
import { addPilotSystems, createPilot } from '../public/pilot.js';

test('a circular truss offset maintains its signed radial clearance along the wall', () => {
  const wall = { kind: 'arc', x: 100, y: 200, width: 8000, height: 0, bend: { x: 4000, y: -4000 }, angle: 0 };
  const arc = circularArc({ x: wall.width, y: wall.height }, wall.bend);
  assert.equal(arc.radius, 4000);
  const path = wallPath(wall, 914.4);
  for (const point of path) assert.ok(Math.abs(Math.hypot(point.x - 4100, point.y - 200) - (4000 - 914.4)) < 0.0001);
  assert.equal(wallPath(wall, 5000).length, 0);
});

test('mounted assets follow their truss and cable lengths account for calibration, risers, and allowance', () => {
  const drawing = createProject('Engineering fixture').drawing;
  const wall = { id: 'wall', layer: 'walls', name: 'Wall', kind: 'wall', x: 0, y: 0, width: 10000, height: 0, angle: 0 };
  const truss = { id: 'truss', layer: 'structural', name: 'Truss', kind: 'truss', x: 0, y: 0, width: 300, height: 0, angle: 0, offset: 914.4, elevation: 3000, wall: wall.id, ref: 'TR-01' };
  const asset = { id: 'projector', angle: 0, ...createEquipment(library.find(item => item.code === 'PJ'), drawing, { x: 0, y: 0 }), mount: truss.id, mountAt: 0.5, mountDrop: -100 };
  const route = { id: 'route', layer: 'signal', kind: 'route', name: '_Example', x: 0, y: 0, angle: 0, width: 0, height: 0, source: '', target: asset.id,
    nodes: [{ x: 0, y: 457.2 }, { x: 5000, y: 457.2 }], system: 'signal', elevation: 2750, allowance: 1250, ref: 'CB-01',
    containment: 'Cable tray', routeStatus: 'Proposed', cableType: '=HYPERLINK("x")', assigned: '' };
  Object.assign(drawing, { scale: { factor: 2 }, objects: [wall, truss, asset, route] });
  validateDrawing(drawing);
  const resolved = resolveEngineering(drawing);
  assert.equal(resolved.get(asset.id).elevation, 2900);
  assert.deepEqual(routeLength(resolved.get(route.id).centerline, 2, route.allowance), { horizontal: 10000, vertical: 150, allowance: 1250, total: 11400 });
  const moved = resolveEngineering({ ...drawing, objects: drawing.objects.map(item => item.id === wall.id ? { ...item, y: 100 } : item) });
  assert.ok(Math.abs(moved.get(asset.id).y - resolved.get(asset.id).y - 100) < 1e-7);
  assert.ok(Math.abs(moved.get(route.id).centerline.at(-1).y - resolved.get(route.id).centerline.at(-1).y - 100) < 1e-7);
  assert.match(scheduleCsv(drawing, 'cables'), /"'=HYPERLINK/);
  const remaining = detachEngineering(drawing.objects, new Set([truss.id, asset.id]), resolved);
  assert.equal(remaining.find(item => item.id === route.id).target, '');
  validateDrawing({ ...drawing, objects: remaining });
});

test('previous drawing checkpoints remain intact as new engineering layers become available', () => {
  const project = createPilot();
  project.drawing.layers = project.drawing.layers.filter(layer => layer.id !== 'structural');
  const old = checkpoint(project, 'Legacy');
  const active = { ...old, drawing: completeLayerCatalogue(old.drawing) };
  const restored = restore(active, old.revisions[0].id);
  assert.equal(restored.revisions[0].drawing.layers.some(layer => layer.id === 'structural'), false);
  assert.equal(restored.drawing.layers.some(layer => layer.id === 'structural'), true);
  const sample = addPilotSystems(restored.drawing);
  validateDrawing(sample);
  assert.ok(sample.objects.some(item => item.kind === 'route' && item.source && item.target));
  assert.equal(addPilotSystems(sample), sample);
});

test('ASCII DXF exchange preserves units, origin, layers, and provisional scale', () => {
  const fixture = '0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nARCH\n10\n2\n20\n1\n11\n12\n21\n-5\n0\nINSERT\n8\nARCH\n0\nENDSEC\n0\nEOF\n';
  const imported = importDxf(fixture);
  assert.deepEqual(imported.skipped, ['INSERT']);
  assert.deepEqual(imported.drawing.scale, { factor: 1 });
  const line = imported.drawing.objects[0];
  assert.equal(line.x, 50.8);
  assert.equal(line.y, -25.4);
  const returned = importDxf(exportDxf(imported.drawing)).drawing;
  assert.equal(returned.layers[0].name, 'ARCH');
  assert.deepEqual(returned.objects[0].nodes, line.nodes);
  const provisional = exportDxf({ ...imported.drawing, scale: null });
  assert.equal(importDxf(provisional).drawing.scale, null);
});
