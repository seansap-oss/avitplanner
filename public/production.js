const asset = (code, name, category, layer, width, height, z, depth, profile, kind = 'rect') =>
  ({ code, name, category, layer, width, height, z, depth, profile, kind });
const stage = (...args) => asset(args[0], args[1], 'Stage & scenic', 'stage-deck', ...args.slice(2));
const video = (...args) => asset(args[0], args[1], 'Video & projection', 'stage-video', ...args.slice(2));
const lighting = (...args) => asset(args[0], args[1], 'Show lighting', 'stage-light', ...args.slice(2));
const audio = (...args) => asset(args[0], args[1], 'Show audio', 'stage-audio', ...args.slice(2));
const tech = (...args) => asset(args[0], args[1], 'IT & control', 'stage-it', ...args.slice(2));
const effect = (...args) => asset(args[0], args[1], 'Show effects', 'stage-effects', ...args.slice(2));

export const productionLibrary = [
  stage('DECK', 'Stage deck module', 2400, 1200, 0, 600, 'deck'),
  stage('RISER', 'Drum or choir riser', 2200, 1600, 0, 350, 'deck'),
  stage('RUN', 'Runway / catwalk extension', 2300, 4500, 0, 600, 'deck'),
  stage('RAMP', 'Sloped stage access ramp', 1300, 3200, 0, 600, 'ramp'),
  stage('STEP', 'Stage stairs', 1050, 1050, 0, 600, 'stairs'),
  stage('WING', 'Stage wing / scenic flat', 1700, 150, 0, 2700, 'curtain'),
  stage('DRAPE', 'Backdrop / stage drape', 5900, 155, 0, 3200, 'curtain'),
  stage('BAR', 'Crowd barrier section', 2000, 250, 0, 1100, 'barrier'),
  stage('SEAT', 'Audience seat', 510, 505, 0, 850, 'seat'),
  video('LED', 'Modular LED wall', 4800, 150, 850, 2700, 'screen'),
  video('LCD', 'LCD confidence display', 1280, 100, 550, 720, 'screen'),
  video('SCRN', 'Stage projection screen', 4200, 125, 850, 2360, 'screen'),
  video('UPJ', 'Ultra-short-throw projector', 485, 400, 450, 160, 'projector'),
  video('SPJ', 'Short-throw projector', 430, 360, 2800, 155, 'projector'),
  video('LPJ', 'Long-throw show projector', 650, 570, 2850, 230, 'projector'),
  video('VCAM', 'PTZ production camera', 230, 245, 1400, 210, 'camera'),
  video('VSW', 'Video switcher', 470, 300, 1000, 80, 'console'),
  lighting('SPOT', 'Moving-head spotlight', 395, 390, 3650, 530, 'light', 'circle'),
  lighting('FOL', 'Followspot', 510, 770, 1300, 390, 'light'),
  lighting('PAR', 'RGB PAR uplight', 255, 235, 0, 230, 'light', 'circle'),
  lighting('WASH', 'RGBW moving wash', 375, 350, 3500, 415, 'light', 'circle'),
  lighting('FR', 'Fresnel stage light', 290, 385, 3300, 300, 'light'),
  lighting('BEAM', 'Narrow beam fixture', 320, 330, 3650, 440, 'light', 'circle'),
  lighting('STR', 'LED batten / strip light', 1200, 95, 250, 105, 'light'),
  lighting('STROBE', 'Show strobe fixture', 350, 160, 3200, 180, 'light'),
  lighting('LXC', 'Lighting console', 850, 530, 960, 120, 'console'),
  audio('ARR', 'Flown line array', 810, 550, 2300, 1700, 'array'),
  audio('TOP', 'Point-source PA speaker', 410, 400, 1400, 645, 'speaker'),
  audio('SUB', 'Stage subwoofer', 850, 720, 0, 670, 'speaker'),
  audio('MON', 'Stage wedge monitor', 575, 455, 0, 345, 'wedge'),
  audio('MIX', 'Digital audio console', 680, 555, 960, 120, 'console'),
  audio('MICST', 'Microphone and stand', 370, 370, 0, 1350, 'mic', 'circle'),
  audio('STA', 'Digital stage box', 460, 285, 0, 128, 'rack'),
  audio('DL', 'Delay / fill speaker', 365, 360, 2100, 560, 'speaker'),
  tech('WS', 'Production workstation', 660, 300, 730, 485, 'computer'),
  tech('LAP', 'Show-control laptop', 360, 260, 850, 120, 'console'),
  tech('MSRV', 'Playback / media server', 482, 650, 850, 180, 'rack'),
  tech('CTRL', 'LED wall processor', 482, 460, 950, 90, 'rack'),
  tech('NX', 'Managed PoE network switch', 482, 380, 1040, 44, 'rack'),
  tech('RACK', 'Production rack on wheels', 650, 720, 0, 1290, 'rack'),
  tech('DMX', 'Network to DMX node', 230, 170, 450, 75, 'rack'),
  tech('FOH', 'FOH control position', 1900, 900, 0, 950, 'desk'),
  tech('UPS2', 'Rack UPS / power distribution', 480, 590, 100, 130, 'rack'),
  tech('FIB', 'Fibre distribution box', 390, 280, 400, 95, 'rack'),
  effect('FOG', 'Smoke / fog machine', 480, 275, 0, 240, 'fog'),
  effect('HAZ', 'Atmospheric hazer', 505, 315, 0, 340, 'fog'),
  effect('MIR', 'Mirror ball', 470, 470, 3200, 470, 'mirror', 'circle'),
  effect('FXF', 'Effects fan', 325, 325, 0, 265, 'fan', 'circle')
];

export const stageLayers = [
  ['stage-deck', 'Stage decks & scenic', '#425b76', ['plan']],
  ['stage-video', 'LED, media & projection', '#30698d', ['plan', 'ceiling']],
  ['stage-light', 'Show lighting', '#a15a1d', ['plan', 'ceiling']],
  ['stage-audio', 'Stage audio', '#315a72', ['plan', 'ceiling']],
  ['stage-it', 'IT, FOH & control', '#327776', ['plan', 'ceiling']],
  ['stage-effects', 'Show effects', '#684798', ['plan', 'ceiling']]
].map(([id, name, color, views]) => ({ id, name, color, views, category: 'Stage production' }));

export const profileByCode = Object.fromEntries([
  ...productionLibrary.map(item => [item.code, item.profile]),
  ['PJ', 'projector'], ['SCR', 'screen'], ['DS', 'screen'], ['SP', 'speaker'], ['LGT', 'light'], ['SW', 'rack'], ['RK', 'rack']
]);
const profiles = new Set(Object.values(profileByCode));
const rgb = /^#[a-f0-9]{6}$/i;
const range = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

export function productionSettings(item) {
  const profile = item.production?.profile ?? (item.symbolCode && Object.hasOwn(profileByCode, item.symbolCode) ? profileByCode[item.symbolCode] : undefined);
  if (!profile) return null;
  return {
    profile, enabled: !['fog', 'projector'].includes(profile),
    color: profile === 'light' ? '#ffbd7e' : profile === 'screen' ? '#1b2a39' : '#78b5fe',
    pan: 90, tilt: profile === 'light' ? 32 : 0,
    beam: item.symbolCode === 'BEAM' ? 12 : item.symbolCode === 'WASH' || item.symbolCode === 'PAR' ? 55 : 27,
    level: 65, distance: profile === 'light' ? 4500 : 6000, throwRatio: item.symbolCode === 'UPJ' ? 0.3 : item.symbolCode === 'SPJ' ? 0.8 : 1.5,
    aspect: 16 / 9, pixelPitch: 2.6, media: '', ...item.production
  };
}

export function validProduction(value) {
  return value && profiles.has(value.profile) && typeof value.enabled === 'boolean' && typeof value.color === 'string' && rgb.test(value.color) &&
    range(value.pan, -360, 360) && range(value.tilt, -89, 89) && range(value.beam, 4, 110) && range(value.level, 0, 100) &&
    range(value.distance, 1, 100000) && range(value.throwRatio, 0.1, 25) && range(value.aspect, 0.5, 6) && range(value.pixelPitch, 0.1, 50) &&
    typeof value.media === 'string' && /^([\w-]{1,100})?$/.test(value.media);
}

export function beamGeometry(item) {
  const settings = productionSettings(item);
  if (!settings || !['light', 'projector'].includes(settings.profile)) return null;
  const heading = ((item.angle ?? 0) + settings.pan) * Math.PI / 180;
  const pitch = settings.tilt * Math.PI / 180;
  const direction = { x: Math.cos(heading) * Math.cos(pitch), y: -Math.sin(pitch), z: Math.sin(heading) * Math.cos(pitch) };
  const width = settings.profile === 'projector' ? settings.distance / settings.throwRatio :
    2 * settings.distance * Math.tan(settings.beam * Math.PI / 360);
  return { direction, width, height: settings.profile === 'projector' ? width / settings.aspect : width, distance: settings.distance, settings };
}

export function reflectBend(end, bend) {
  const squared = end.x ** 2 + end.y ** 2;
  if (!squared) return bend;
  const ratio = (bend.x * end.x + bend.y * end.y) / squared;
  return { x: 2 * ratio * end.x - bend.x, y: 2 * ratio * end.y - bend.y };
}
