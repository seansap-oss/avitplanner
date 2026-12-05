import { createProject, uid } from './model.js';
import { createEquipment } from './engineering-ui.js';
import { library } from './engineering.js';

export function createStageDemo() {
  const project = createProject('Stage production example', 'Event hall', 'Show floor');
  project.stageDemo = true;
  project.drawing.scale = { factor: 1 };
  const drawing = project.drawing;
  const stage = (code, x, y, overrides = {}, settings = {}) => {
    const template = { ...library.find(asset => asset.code === code), ...overrides };
    const fixture = createEquipment(template, drawing, { x, y });
    const object = { id: uid(), angle: 0, ...fixture, ...(fixture.production ? { production: { ...fixture.production, ...settings } } : {}) };
    drawing.objects.push(object);
    return object;
  };
  drawing.objects.push({ id: uid(), kind: 'zone', name: 'Event floor', layer: 'zones', x: -1000, y: -1500, width: 0, height: 0, angle: 0,
    fill: '#b7c5d4', labelX: 1150, labelY: 11200, points: [[0, 0], [15000, 0], [15000, 17500], [0, 17500]] });
  stage('DECK', 900, 200, { width: 11000, height: 5200, depth: 800 });
  stage('RUN', 5250, 5400, { width: 2300, height: 4200, depth: 800 });
  stage('RAMP', 10600, 5400, { width: 1300, height: 3000, depth: 800 });
  stage('STEP', 850, 5400, { depth: 800 });
  stage('LED', 3300, 600, { width: 6200, depth: 3100, z: 1000 });
  stage('WING', 1400, 1800, { width: 1400 });
  stage('WING', 10000, 1800, { width: 1400 });
  stage('ARR', 400, 3030);
  stage('ARR', 11900, 3030);
  stage('SUB', 490, 4340);
  stage('SUB', 12000, 4340);
  stage('MON', 3500, 4500, { z: 800 });
  stage('MON', 8100, 4500, { z: 800 });
  stage('FOG', 8400, 3600, { z: 800 }, { enabled: true, color: '#c2ddf5' });
  stage('MIR', 6100, 2600);
  stage('FOH', 5400, 14600);
  stage('MIX', 5650, 14810);
  stage('WS', 6500, 14830);
  const end = { x: 10000, y: 0 }, bend = { x: 5000, y: -1350 };
  const truss = { id: uid(), kind: 'truss', name: 'Front curved lighting truss', layer: 'structural', x: 1450, y: 4450, width: 320,
    height: 0, angle: 0, elevation: 4370, depth: 245, wall: '', offset: 0, ref: 'TR-FRONT-01', nodes: [{ x: 0, y: 0 }, end], curve: { end, bend } };
  drawing.objects.push(truss);
  for (const [index, color] of ['#69a7ff', '#aa82ff', '#ffab75', '#78d7fa', '#ca98ff'].entries()) {
    const light = stage('SPOT', 2000 + index * 1700, 3600, {}, { color, pan: 85, tilt: 59, beam: 33, distance: 5400 });
    Object.assign(light, { mount: truss.id, mountAt: (index + 1) / 6, mountDrop: -240 });
  }
  for (const [index, color] of ['#8979ef', '#5ca7ff', '#f1ae7c', '#60d9d2'].entries()) {
    stage('PAR', 3300 + index * 1900, 1150, { z: 800 }, { color, tilt: -45, pan: -90, beam: 42, distance: 2300, level: 45 });
  }
  stage('VCAM', 8800, 11800);
  for (let row = 0; row < 4; row++) {
    for (const x of [2100, 2840, 3580, 4320, 7580, 8320, 9060, 9800]) stage('SEAT', x, 10150 + row * 850, {});
  }
  return project;
}
