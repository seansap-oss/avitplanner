import * as THREE from 'three';
import { beamGeometry, productionSettings } from './production.js';

const up = new THREE.Vector3(0, 1, 0);
const vectors = values => new THREE.Vector3(values.x, values.y, values.z);
const bars = ['#cfdeee', '#f4db5f', '#5dd7ed', '#75d397', '#e170cd', '#fa8978', '#6798ff'];

function testPattern() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const context = canvas.getContext('2d');
  context.fillStyle = '#111a2b';
  context.fillRect(0, 0, 512, 288);
  for (const [index, color] of bars.entries()) {
    context.fillStyle = color;
    context.fillRect(index * 512 / bars.length, 0, 74, 190);
  }
  context.fillStyle = '#f5f8ff';
  context.font = 'bold 25px system-ui';
  context.textAlign = 'center';
  context.fillText('AVITPlanner · Preview', 256, 245);
  return canvas;
}

function pictureMaterial(entry, tint) {
  const texture = entry ? (entry.video ? new THREE.VideoTexture(entry.element) : new THREE.Texture(entry.element)) : new THREE.CanvasTexture(testPattern());
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: texture, color: tint, side: THREE.DoubleSide });
}

function sloped(width, length, height, bottom = 0) {
  const x = width / 2, z = length / 2;
  const vertices = [
    -x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z,
    -x, height, -z, x, height, -z, x, bottom, z, -x, bottom, z
  ];
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shape.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]);
  shape.computeVertexNormals();
  return shape;
}

export function drawProductionFixture({ item, base, yaw, width, length, height, install, solid, media, videos, effects }) {
  const config = productionSettings(item);
  if (!config) return false;
  const rotation = new THREE.Quaternion().setFromAxisAngle(up, yaw);
  const at = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(rotation).add(base);
  const add = (geometry, material, x, y, z) => {
    const mesh = install(item, new THREE.Mesh(geometry, material));
    mesh.position.copy(at(x, y, z));
    mesh.quaternion.copy(rotation);
    return mesh;
  };
  const block = (w, h, d, x, y, z, color) => add(new THREE.BoxGeometry(w, h, d), solid(item, color), x, y, z);
  const lens = (radius, length, position, direction, color) => {
    const mesh = install(item, new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.73, length, 16), solid(item, color)));
    mesh.position.copy(position);
    mesh.quaternion.setFromUnitVectors(up, direction);
  };
  const preview = config.enabled && effects;
  const profile = config.profile;
  if (profile === 'deck') {
    block(width, height, length, 0, height / 2, 0, '#263a54');
    block(width, Math.min(height * 0.2, 0.07), length, 0, height, 0, '#56667d');
  } else if (profile === 'ramp' || profile === 'wedge') {
    add(sloped(width, length, height, Math.min(height * 0.12, 0.05)),
      new THREE.MeshStandardMaterial({ color: profile === 'ramp' ? '#637891' : '#283b50', side: THREE.DoubleSide }), 0, 0, 0);
  } else if (profile === 'stairs') {
    for (let step = 0; step < 5; step++) {
      const riser = (step + 1) * height / 5;
      block(width, riser, length / 5, 0, riser / 2, length * (0.4 - step * 0.2), '#5a6d88');
    }
  } else if (profile === 'screen') {
    block(width, height, length, 0, height / 2, 0, config.color);
    if (config.enabled) {
      const clip = media.peek(config.media);
      if (clip?.video) videos.push(clip.element);
      add(new THREE.PlaneGeometry(width * 0.985, height * 0.97), pictureMaterial(clip, '#ffffff'), 0, height / 2, length / 2 + 0.006);
    }
  } else if (profile === 'projector' || profile === 'light') {
    const beam = beamGeometry(item);
    const direction = vectors(beam.direction);
    const origin = at(0, height * 0.62, 0);
    if (profile === 'light') {
      block(width * 0.92, height * 0.22, length * 0.9, 0, height * 0.11, 0, '#273345');
      lens(Math.min(width, length) * 0.31, height * 0.48, origin, direction, '#3f4a59');
      lens(Math.min(width, length) * 0.25, 0.035, origin.clone().addScaledVector(direction, height * 0.27), direction, preview ? config.color : '#2a3139');
    } else {
      block(width, height, length, 0, height / 2, 0, '#c7ced7');
      lens(Math.min(width, height) * 0.3, 0.08, origin.clone().addScaledVector(direction, Math.max(width, length) / 2), direction, '#34445d');
    }
    if (preview && (profile !== 'light' || config.level > 0)) {
      const reach = beam.distance / 1000;
      const end = origin.clone().addScaledVector(direction, reach);
      const sceneColor = new THREE.MeshBasicMaterial({ color: config.color, side: THREE.DoubleSide, transparent: true,
        opacity: profile === 'light' ? 0.08 + config.level / 500 : 0.12, depthWrite: false });
      if (profile === 'light') {
        const cast = install(item, new THREE.Mesh(new THREE.ConeGeometry(beam.width / 2000, reach, 24, 1, true), sceneColor));
        cast.position.copy(origin).addScaledVector(direction, reach / 2);
        cast.quaternion.setFromUnitVectors(up, direction.clone().negate());
        if (direction.y < -0.02) {
          const floorDistance = (0.026 - origin.y) / direction.y;
          if (floorDistance > 0 && floorDistance <= reach) {
            const radius = beam.width * floorDistance / reach / 2000;
            const circle = install(item, new THREE.Mesh(new THREE.CircleGeometry(radius, 28), sceneColor.clone()));
            circle.position.copy(origin).addScaledVector(direction, floorDistance);
            circle.rotation.x = -Math.PI / 2;
          }
        }
      } else {
        const clip = media.peek(config.media);
        if (clip?.video) videos.push(clip.element);
        const surface = install(item, new THREE.Mesh(new THREE.PlaneGeometry(beam.width / 1000, beam.height / 1000), pictureMaterial(clip, '#ffffff')));
        surface.position.copy(end);
        surface.lookAt(origin);
        const points = [origin, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) =>
          new THREE.Vector3(x * beam.width / 2000, y * beam.height / 2000, 0).applyQuaternion(surface.quaternion).add(end))];
        const frustum = new THREE.BufferGeometry().setFromPoints(points);
        frustum.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
        install(item, new THREE.Mesh(frustum, sceneColor));
      }
    }
  } else if (profile === 'array' || profile === 'speaker') {
    const cabinets = profile === 'array' ? 6 : 1;
    for (let index = 0; index < cabinets; index++) {
      const progress = (index + 0.5) / cabinets;
      const box = block(width, height / cabinets * 0.96, length, 0, height * progress, (1 - progress) ** 2 * length * 0.35, '#273645');
      box.rotateX(profile === 'array' ? (1 - progress) * 0.36 : 0);
      block(width * 0.83, height / cabinets * 0.74, Math.max(0.01, length * 0.04), 0, height * progress,
        length / 2 + (1 - progress) ** 2 * length * 0.35, '#52657a');
    }
  } else if (profile === 'fog') {
    block(width, height, length, 0, height / 2, 0, '#3b4e5d');
    if (preview) {
      for (let index = 0; index < 5; index++) {
        const volume = new THREE.MeshBasicMaterial({ color: config.color, transparent: true, opacity: 0.11, depthWrite: false });
        const puff = add(new THREE.SphereGeometry(0.19 + index * 0.101, 12, 10), volume, Math.sin(index) * 0.12, height + 0.11 * index, length + 0.46 * index);
        puff.scale.set(1.5, 0.48, 1.8);
      }
    }
  } else if (profile === 'mirror') {
    add(new THREE.SphereGeometry(Math.min(width, length, height) / 2, 14, 10),
      new THREE.MeshStandardMaterial({ color: '#c7d4df', flatShading: true, metalness: 0.3 }), 0, height / 2, 0);
    if (preview) for (let index = 0; index < 7; index++) {
      const theta = index * Math.PI * 2 / 7;
      const glint = add(new THREE.CircleGeometry(0.085, 8), new THREE.MeshBasicMaterial({ color: config.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
        2.1 * Math.cos(theta), 0.04 - base.y, 2.1 * Math.sin(theta));
      glint.rotation.x = -Math.PI / 2;
    }
  } else if (profile === 'computer') {
    block(width, height * 0.89, length * 0.25, 0, height * 0.57, -length * 0.19, '#293549');
    block(width * 0.92, height * 0.78, length * 0.052, 0, height * 0.57, -length * 0.046, '#5091b3');
    block(width * 0.69, height * 0.13, length * 0.66, 0, height * 0.067, length * 0.13, '#50637c');
  } else if (profile === 'rack') {
    block(width, height, length, 0, height / 2, 0, '#32475a');
    const rows = Math.min(10, Math.max(1, Math.round(height * 13)));
    for (let index = 0; index < rows; index++) block(width * 0.83, height / rows * 0.66, 0.02, 0, height * (index + 0.5) / rows, length / 2, '#617891');
  } else if (profile === 'curtain') {
    block(width, height, length, 0, height / 2, 0, '#28344d');
    for (let index = 0; index < 8; index++) block(width * 0.023, height, length * 0.35, width * (index / 8 - 0.44), height / 2, length / 2, '#394662');
  } else if (profile === 'barrier') {
    block(width, height * 0.08, length, 0, height * 0.9, 0, '#8b9aab');
    for (let index = -3; index <= 3; index++) block(width * 0.024, height, length * 0.34, index * width / 7, height * 0.48, 0, '#657b90');
  } else if (profile === 'seat') {
    block(width, height * 0.51, length, 0, height * 0.25, 0, '#4b6079');
    block(width, height * 0.49, length * 0.19, 0, height * 0.75, -length * 0.4, '#607c97');
  } else if (profile === 'mic') {
    lens(0.016, height, at(0, height / 2, 0), up, '#3d4f61');
    lens(width * 0.4, 0.04, at(0, 0.02, 0), up, '#3a4b5f');
    add(new THREE.SphereGeometry(width * 0.083, 12, 8), solid(item, '#1d2c39'), 0, height, 0);
  } else if (profile === 'camera' || profile === 'fan' || profile === 'console' || profile === 'desk') {
    block(width, height, length, 0, height / 2, 0, '#3d5167');
    if (profile === 'camera' || profile === 'fan') lens(Math.min(width, height) * 0.29, 0.08, at(0, height / 2, length / 2), at(0, 0, 1).sub(base), '#7189a4');
    else block(width * 0.84, 0.02, length * 0.72, 0, height, 0, '#607f9a');
  } else return false;
  return true;
}
