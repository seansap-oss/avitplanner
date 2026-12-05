import { createProject, defaultLayers, uid } from './model.js';
import { library, wallPath } from './engineering.js';
import { createEquipment, nextReference } from './engineering-ui.js';

const SIZE = 30;
const object = (kind, layer, name, x, y, width, height, extras = {}) => ({
  id: uid(), kind, layer, name, x: x * SIZE, y: y * SIZE,
  width: width * SIZE, height: height * SIZE, angle: 0, ...extras
});

export function createPilot() {
  const objects = [];
  const add = (...args) => {
    const item = object(...args);
    objects.push(item);
    return item;
  };
  const wall = (name, x1, y1, x2, y2, thickness = 6) =>
    add('wall', 'walls', name, x1, y1, x2 - x1, y2 - y1, { thickness: thickness * SIZE });
  const rect = (name, x, y, w, h, fill, layer = 'fixtures') => add('rect', layer, name, x, y, w, h, { fill });
  const label = (name, x, y) => add('label', 'annotations', name, x, y, 0, 0);
  const zone = (code, name, fill, [labelX, labelY], [[x, y], ...vertices]) =>
    add('zone', 'zones', name, x, y, 0, 0, {
      code, fill, labelX: (labelX - x) * SIZE, labelY: (labelY - y) * SIZE,
      points: [[0, 0], ...vertices.map(([px, py]) => [(px - x) * SIZE, (py - y) * SIZE])]
    });

  zone('A', 'Entrance Lobby', '#e1eef2', [477, 332], [[340, 262], [616, 262], [616, 405], [340, 405]]);
  zone('B', 'Heroes & Personalities', '#f1e2e4', [556, 251], [[501, 129], [616, 129], [616, 262], [501, 262]]);
  zone('C', 'Immersive History', '#e7ecd8', [400, 202], [[255, 133], [501, 133], [501, 262], [255, 262]]);
  zone('D', 'Moirang 1944', '#f3e7cb', [375, 92], [[262, 28], [538, 28], [538, 129], [501, 129], [501, 133], [262, 133]]);
  zone('E', 'Artifact Discovery', '#e7e9dc', [148, 101], [[38, 28], [262, 28], [262, 133], [38, 133]]);
  zone('F', 'Blue Glass Gallery', '#daeeed', [201, 170], [[38, 133], [255, 133], [255, 262], [38, 262]]);
  zone('G', 'Freedom Theatre', '#e5e3f0', [176, 306], [[38, 262], [288, 262], [288, 405], [38, 405]]);

  wall('Exterior north', 38, 28, 538, 28, 10);
  wall('Exterior east upper', 538, 28, 538, 129, 10);
  wall('Exterior east return', 538, 129, 616, 129, 10);
  wall('Exterior east', 616, 129, 616, 405, 10);
  wall('Exterior south west', 38, 405, 616, 405, 10);
  wall('Exterior west gallery', 38, 28, 38, 262, 10);
  const exitWall = wall('G2 · Left exterior wall', 38, 262, 38, 405, 10);
  wall('E1 · Gallery partition', 262, 28, 262, 102);
  wall('D3 · Timeline gallery', 279, 44, 479, 44);
  wall('B2 · Main display', 501, 129, 501, 224);
  wall('B3 · Opposing wall', 598, 147, 598, 244);
  wall('C2 · Supporting wall', 255, 211, 255, 262);
  wall('F3 · Gallery partition', 38, 262, 222, 262);
  wall('G1 · Screen wall', 82, 262, 288, 262);
  const theatreWall = wall('G3 · Auditorium right', 288, 262, 288, 405);
  wall('A1 · Lobby left', 340, 294, 340, 405);
  wall('A2 · Flag and tiger display', 340, 262, 537, 262, 9);
  add('arc', 'walls', 'C1 · Main curved wall', 249, 131, 248, 105, { thickness: 260 });
  const southWall = objects.find(item => item.name === 'Exterior south west');
  add('door', 'openings', 'Main entrance', 0, 0, 1220 / SIZE, 0, { parent: southWall.id, t: 0.79 });
  add('door', 'openings', 'G-DR01 · Auditorium access', 0, 0, 910 / SIZE, 0, { parent: theatreWall.id, t: 0.66 });
  add('door', 'openings', 'G-DR02 · Proposed left exit', 0, 0, 980 / SIZE, 0, { parent: exitWall.id, t: 0.69 });

  for (let i = 0; i < 5; i++) rect('E cabinet ' + (i + 1), 57 + i * 35, 43, 28, 16, '#ddcbb0');
  for (let i = 0; i < 3; i++) rect('Exhibit pedestal ' + (i + 1), 54, 87 + i * 19, 13, 12, '#ddcbb0');
  rect('F-DC01 · Blue glass case', 90, 159, 51, 76, '#77c1d5');
  rect('Blue glass plinth', 104, 179, 24, 34, '#d0ebf2');
  rect('Supporting artifact case', 154, 175, 16, 45, '#cbd8cf');
  rect('E artifact cabinet', 216, 57, 27, 48, '#ddcbb0');
  rect('D2 · Timeline display', 458, 61, 26, 43, '#dcb998');
  rect('B2A · Main exhibit', 516, 146, 62, 21, '#c9a9ab');
  rect('B display cabinet', 575, 182, 16, 51, '#c9a9ab');
  rect('A-EX01 · Flag and tiger', 383, 269, 122, 21, '#c6b39a');
  rect('A-REC01 · Reception', 555, 353, 45, 33, '#c9b295');
  rect('A-BK01 · Living Book', 362, 339, 32, 25, '#dac5a8');
  rect('G-SCR01 · Theatre screen', 114, 271, 129, 7, '#454156');
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 7; column++) {
      rect('Illustrative seat', 119 + column * 18, 316 + row * 18, 13, 11, '#a39db6');
    }
  }
  rect('G-PJ01 · Projector position', 171, 292, 15, 9, '#a185cb', 'ceiling');
  for (const [x, y] of [[70, 77], [195, 79], [100, 148], [190, 214], [360, 69], [454, 97], [564, 211], [390, 307], [550, 308], [122, 299], [230, 299]]) {
    add('circle', 'ceiling', 'Illustrative ceiling light', x, y, 11, 11, { fill: '#dfb952' });
  }

  label('ENTRANCE', 495, 424);
  label('PROPOSED EXIT', 14, 348);
  return createProject('INA Museum – Moirang', 'INA Museum', 'Ground floor', { layers: defaultLayers(), objects, scale: null });
}

export function addPilotSystems(drawing) {
  const wall = drawing.objects.find(item => item.kind === 'arc' && item.name.startsWith('C1'));
  if (!wall || drawing.objects.some(item => item.pilotSystem)) return drawing;
  const factor = drawing.scale?.factor ?? 1;
  const candidates = [914.4, -914.4];
  const offset = candidates.find(value => wallPath(wall, value / factor).length > 1);
  if (offset === undefined) return drawing;
  const origin = wallPath(wall, offset / factor)[0];
  const truss = {
    id: uid(), kind: 'truss', layer: 'structural', name: 'Illustrative C1 coordination truss',
    ...origin, angle: 0, width: 300, height: 0, depth: 160, elevation: 2800, offset, wall: wall.id, nodes: [],
    ref: nextReference('TR', drawing, { x: 11700, y: 6100 }), pilotSystem: true
  };
  const objects = [...drawing.objects, truss];
  const install = (code, x, y, extra = {}, referencePosition) => {
    const template = library.find(item => item.code === code);
    const data = { ...drawing, objects };
    const item = { id: uid(), angle: 0, ...createEquipment(template, data, { x, y }), ...extra, pilotSystem: true };
    if (referencePosition) item.equipment.ref = nextReference(code, data, referencePosition);
    objects.push(item);
    return item;
  };
  const projectors = [0.25, 0.5, 0.75].map(mountAt => install('PJ', wall.x, wall.y, { mount: truss.id, mountAt, mountDrop: -120, angle: 90 }, { x: 11700, y: 6100 }));
  const rack = install('RK', 8600, 10950);
  install('AC', 13400, 8650);
  install('AP', 16030, 7980);
  install('CAM', 17100, 10550);
  const route = {
    id: uid(), kind: 'route', name: 'Illustrative projector signal', layer: 'signal', x: 8850, y: 11200, width: 0, height: 0, angle: 0,
    nodes: [{ x: 0, y: 0 }, { x: 720, y: 0 }, { x: 720, y: -3400 }, { x: 1900, y: -3400 }],
    elevation: 2750, system: 'signal', ref: nextReference('CB', { ...drawing, objects }, { x: 8850, y: 11200 }), cableType: 'AV signal (example)',
    source: rack.id, target: projectors[1].id, allowance: 1500, containment: 'Cable tray', routeStatus: 'Proposed', assigned: '', pilotSystem: true
  };
  return { ...drawing, objects: [...objects, route] };
}
