import * as THREE from 'three';
import { OrbitControls } from '/vendor/OrbitControls.js';
import { systems, wallPath, worldPoint } from './engineering.js';
import { createSoftwareRenderer } from './software-viewer.js';
import { canvasPng } from './screenshot.js';
import { drawProductionFixture } from './production-view.js';
import { productionSettings } from './production.js';

export function createViewer(container, select, media) {
  const contents = new THREE.Group();
  const target = document.createElement('canvas');
  let renderer;
  try {
    const context = target.getContext('webgl2', { antialias: true, alpha: false });
    if (context) renderer = new THREE.WebGLRenderer({ canvas: target, context, antialias: true });
  } catch {}
  container.dataset.renderer = renderer ? 'webgl' : 'canvas';
  renderer ??= createSoftwareRenderer(contents);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Orbitable drawing model');
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dce6f0');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6c7f95, 2.1));
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(-8, 18, 8);
  scene.add(light);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 30000);
  camera.position.set(16, 18, 20);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2;
  controls.minDistance = 0.2;
  controls.enableDamping = false;
  scene.add(contents);
  let fitted = false;
  let videoElements = [];
  let lastDrawing = null;
  let scheduled = false;

  function render(onlyFrame = false) {
    if (container.hidden) return;
    renderer.render(scene, camera);
    if (onlyFrame === true || scheduled || !videoElements.some(video => !video.paused)) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      render();
    });
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    render();
  }
  controls.addEventListener('change', render);
  new ResizeObserver(resize).observe(container);

  function fit(top = false) {
    const bounds = new THREE.Box3().setFromObject(contents);
    const center = bounds.isEmpty() ? new THREE.Vector3() : bounds.getCenter(new THREE.Vector3());
    const size = bounds.isEmpty() ? 8 : bounds.getSize(new THREE.Vector3()).length();
    controls.target.copy(center);
    const direction = top ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(0.86, 1, 1.03).normalize();
    const field = Math.tan(Math.PI * camera.fov / 360) * Math.min(1, camera.aspect);
    camera.position.copy(center).addScaledVector(direction, Math.max(3, size * 0.57 / field));
    controls.update();
    render();
  }

  function update(drawing, resolved, selected, fullWalls, effects = true) {
    lastDrawing = drawing;
    videoElements = [];
    for (const child of [...contents.children]) {
      child.geometry.dispose();
      child.material.map?.dispose();
      child.material.dispose();
      child.removeFromParent();
    }
    const layers = new Map(drawing.layers.map(layer => [layer.id, layer]));
    const factor = (drawing.scale?.factor ?? 1) / 1000;
    const material = (item, color) => new THREE.MeshStandardMaterial({ color: selected.has(item.id) ? '#398fec' : color, roughness: 0.76 });
    const install = (item, mesh) => {
      mesh.userData.objectId = item.id;
      contents.add(mesh);
      return mesh;
    };
    function box(item, a, b, thickness, bottom, height, color) {
      const dx = (b.x - a.x) * factor;
      const dz = (b.y - a.y) * factor;
      const length = Math.hypot(dx, dz);
      if (length < 0.001 || height <= 0) return;
      const mesh = install(item, new THREE.Mesh(new THREE.BoxGeometry(length + 0.005, height, thickness), material(item, color)));
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.position.set((a.x + b.x) * factor / 2, bottom + height / 2, (a.y + b.y) * factor / 2);
    }
    function path(item, points, thickness, bottom, height, color) {
      for (let index = 1; index < points.length; index++) box(item, points[index - 1], points[index], thickness, bottom, height, color);
    }
    function lattice(item, color) {
      const points = item.centerline;
      const thickness = item.width / 1000;
      const height = (item.depth ?? 180) / 1000;
      const wire = Math.min(0.045, thickness * 0.2);
      const bar = (a, b) => {
        if (a.distanceToSquared(b) < 1e-8) return;
        const beam = install(item, new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b), wire, wire), material(item, color)));
        beam.position.copy(a).add(b).multiplyScalar(0.5);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.clone().sub(a).normalize());
      };
      for (let index = 1; index < points.length; index++) {
        const [a, b] = [points[index - 1], points[index]];
        const dx = (b.x - a.x) * factor, dz = (b.y - a.y) * factor;
        const length = Math.hypot(dx, dz);
        if (!length) continue;
        const at = (t, side, top) => new THREE.Vector3(a.x * factor + dx * t - dz / length * thickness * side / 2,
          item.elevation / 1000 + height * top, a.y * factor + dz * t + dx / length * thickness * side / 2);
        const segments = Math.max(1, Math.min(30, Math.ceil(length / 0.48)));
        for (const side of [-1, 1]) {
          bar(at(0, side, 0), at(1, side, 0));
          bar(at(0, side, 1), at(1, side, 1));
          for (let segment = 0; segment < segments; segment++) bar(at(segment / segments, side, segment % 2), at((segment + 1) / segments, side, (segment + 1) % 2));
        }
        bar(at(0, -1, 1), at(0, 1, 1));
        if (index === points.length - 1) bar(at(1, -1, 1), at(1, 1, 1));
      }
    }
    const openings = Map.groupBy(drawing.objects.filter(item => ['door', 'window'].includes(item.kind) && layers.get(item.layer)?.visible), item => item.parent);
    for (const item of resolved.values()) {
      if (!layers.get(item.layer)?.visible) continue;
      const layerColor = layers.get(item.layer).color;
      switch (item.kind) {
        case 'zone': {
          const shape = new THREE.Shape(item.points.map(([x, y]) => {
            const point = worldPoint(item, { x, y });
            return new THREE.Vector2(point.x * factor, -point.y * factor);
          }));
          const slab = install(item, new THREE.Mesh(new THREE.ShapeGeometry(shape), material(item, item.fill ?? layerColor)));
          slab.rotation.x = -Math.PI / 2;
          slab.position.y = -0.01;
          break;
        }
        case 'wall': {
          const startHeight = (item.elevation ?? 0) / 1000;
          const height = fullWalls ? (item.depth ?? 3000) / 1000 : 0.85;
          const thickness = (item.thickness ?? 180) * factor;
          const length = Math.hypot(item.width, item.height);
          const point = fraction => worldPoint(item, { x: item.width * fraction, y: item.height * fraction });
          let cursor = 0;
          for (const opening of (openings.get(item.id) ?? []).sort((a, b) => a.t - b.t)) {
            const first = Math.max(cursor, opening.t);
            const last = Math.min(1, opening.t + opening.width / length);
            if (last <= first) continue;
            if (first > cursor) box(item, point(cursor), point(first), thickness, startHeight, height, layerColor);
            const sill = Math.min(height, (opening.sill ?? (opening.kind === 'window' ? 650 : 0)) / 1000);
            const top = Math.min(height, sill + (opening.depth ?? (opening.kind === 'window' ? 1300 : 2100)) / 1000);
            box(item, point(first), point(last), thickness, startHeight, sill, layerColor);
            box(item, point(first), point(last), thickness, startHeight + top, height - top, layerColor);
            if (opening.kind === 'window') box(opening, point(first), point(last), thickness * 0.3, startHeight + sill, top - sill, '#84bdcc');
            cursor = last;
          }
          if (cursor < 1) box(item, point(cursor), point(1), thickness, startHeight, height, layerColor);
          break;
        }
        case 'arc':
          path(item, wallPath(item), (item.thickness ?? 180) * factor, (item.elevation ?? 0) / 1000, fullWalls ? (item.depth ?? 3000) / 1000 : 0.85, layerColor);
          break;
        case 'truss':
          lattice(item, layerColor);
          break;
        case 'path': {
          const points = item.nodes.map(point => worldPoint(item, point));
          path(item, item.closed ? [...points, points[0]] : points, 0.035, 0, 0.025, layerColor);
          break;
        }
        case 'route': {
          const color = item.fill ?? systems.find(system => system.id === item.system).color;
          const nodes = item.centerline;
          for (let index = 1; index < nodes.length; index++) {
            const a = nodes[index - 1];
            const b = nodes[index];
            box(item, a, b, 0.035, a.z / 1000, 0.04, color);
            if (a.z !== b.z) {
              const mesh = install(item, new THREE.Mesh(new THREE.BoxGeometry(0.04, Math.abs(a.z - b.z) / 1000, 0.04), material(item, color)));
              mesh.position.set(b.x * factor, (a.z + b.z) / 2000, b.y * factor);
            }
          }
          break;
        }
        case 'media': {
          const entry = media.peek(item.media.id);
          const width = item.width * factor;
          const wall = item.media.surface === 'wall';
          const height = wall ? item.media.screenHeight / 1000 : item.height * factor;
          const surface = new THREE.MeshBasicMaterial({ color: entry ? '#ffffff' : '#263c4e', side: THREE.DoubleSide });
          if (entry) {
            const map = entry.video ? new THREE.VideoTexture(entry.element) : new THREE.Texture(entry.element);
            map.colorSpace = THREE.SRGBColorSpace;
            map.needsUpdate = true;
            surface.map = map;
            if (entry.video) videoElements.push(entry.element);
          }
          const mesh = install(item, new THREE.Mesh(new THREE.PlaneGeometry(width, height), surface));
          mesh.userData.mediaSurface = item.media.surface;
          const center = worldPoint(item, { x: item.width / 2, y: item.height / 2 });
          mesh.rotation.order = 'YXZ';
          mesh.rotation.y = -item.angle * Math.PI / 180;
          mesh.rotation.x = wall ? 0 : -Math.PI / 2;
          mesh.position.set(center.x * factor, item.elevation / 1000 + (wall ? height / 2 : 0.015), center.y * factor);
          if (wall) {
            const frame = install(item, new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.045, 0.035),
              material(item, '#182b3c')));
            frame.rotation.y = mesh.rotation.y;
            frame.position.copy(mesh.position);
            frame.position.y -= height / 2;
          }
          break;
        }
        case 'rect':
        case 'circle': {
          const height = (item.depth ?? (item.layer === 'fixtures' ? 850 : 120)) / 1000;
          const horizontal = item.width * factor;
          const vertical = item.height * factor;
          const center = worldPoint(item, { x: item.width / 2, y: item.height / 2 });
          const elevation = (item.elevation ?? (item.layer === 'ceiling' ? 2700 : 0)) / 1000;
          if (productionSettings(item) && drawProductionFixture({ item, base: new THREE.Vector3(center.x * factor, elevation, center.y * factor),
            yaw: -item.angle * Math.PI / 180, width: horizontal, length: vertical, height, install, solid: material, media, videos: videoElements, effects })) break;
          const geometry = item.kind === 'rect' ? new THREE.BoxGeometry(horizontal, height, vertical)
            : new THREE.CylinderGeometry(horizontal / 2, horizontal / 2, height, 20).scale(1, 1, vertical / horizontal);
          const mesh = install(item, new THREE.Mesh(geometry, material(item, item.fill ?? layerColor)));
          mesh.rotation.y = -item.angle * Math.PI / 180;
          mesh.rotation.x = (item.equipment?.tilt ?? 0) * Math.PI / 180;
          mesh.position.set(center.x * factor, elevation + height / 2, center.y * factor);
          break;
        }
      }
    }
    resize();
    if (!fitted) {
      fit();
      fitted = true;
    }
    render();
  }

  const ray = new THREE.Raycaster();
  let start;
  renderer.domElement.addEventListener('pointerdown', event => {
    start = (event.button === 0) ? [event.clientX, event.clientY] : null;
  });
  renderer.domElement.addEventListener('pointerup', event => {
    if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 4) return;
    const bounds = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.x) * 2 / bounds.width - 1, 1 - (event.clientY - bounds.y) * 2 / bounds.height), camera);
    select(ray.intersectObjects(contents.children, false)[0]?.object.userData.objectId);
  });
  function focusMedia(id) {
    const mesh = contents.children.find(element => element.userData.objectId === id && element.userData.mediaSurface);
    if (!mesh) return;
    const distance = Math.max(1.5, mesh.geometry.parameters.width * 1.65);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    controls.target.copy(mesh.position);
    camera.position.copy(mesh.position).addScaledVector(front, distance);
    if (mesh.userData.mediaSurface === 'wall') camera.position.y += distance * 0.14;
    else camera.position.z += distance * 0.16;
    controls.update();
    render();
  }
  function audience(viewpoint) {
    if (!lastDrawing) return;
    const factor = (lastDrawing.scale?.factor ?? 1) / 1000;
    if (viewpoint) {
      camera.position.set(viewpoint.from.x * factor, 1.65, viewpoint.from.y * factor);
      controls.target.set(viewpoint.to.x * factor, 1.65, viewpoint.to.y * factor);
    } else {
      const stage = lastDrawing.objects.filter(item => productionSettings(item)?.profile === 'deck')
        .sort((a, b) => b.width - a.width)[0];
      const focus = stage ? worldPoint(stage, { x: stage.width / 2, y: stage.height * 0.32 }) : {
        x: controls.target.x / factor, y: controls.target.z / factor
      };
      const heading = (stage?.angle ?? 0) * Math.PI / 180;
      const distance = Math.max(4.5, stage ? stage.width * factor * 1.05 : 6);
      controls.target.set(focus.x * factor, 1.49, focus.y * factor);
      camera.position.set(focus.x * factor - Math.sin(heading) * distance, 1.65, focus.y * factor + Math.cos(heading) * distance);
    }
    controls.update();
    render();
  }
  return { update, fit, focusMedia, audience, render, screenshot() { render(true); return canvasPng(renderer.domElement); } };
}
