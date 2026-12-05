import * as THREE from 'three';
import { OrbitControls } from '/vendor/OrbitControls.js';
import { systems, wallPath, worldPoint } from './engineering.js';

export function createViewer(container, select) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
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
  const contents = new THREE.Group();
  scene.add(contents);
  let fitted = false;

  function render() {
    if (!container.hidden) renderer.render(scene, camera);
  }
  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height);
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

  function update(drawing, resolved, selected, fullWalls) {
    for (const child of [...contents.children]) {
      child.geometry.dispose();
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
          path(item, item.centerline, item.width / 1000, item.elevation / 1000, (item.depth ?? 180) / 1000, layerColor);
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
        case 'rect':
        case 'circle': {
          const height = (item.depth ?? (item.layer === 'fixtures' ? 850 : 120)) / 1000;
          const horizontal = item.width * factor;
          const vertical = item.height * factor;
          const geometry = item.kind === 'rect' ? new THREE.BoxGeometry(horizontal, height, vertical)
            : new THREE.CylinderGeometry(horizontal / 2, horizontal / 2, height, 20).scale(1, 1, vertical / horizontal);
          const mesh = install(item, new THREE.Mesh(geometry, material(item, item.fill ?? layerColor)));
          const center = worldPoint(item, { x: item.width / 2, y: item.height / 2 });
          mesh.rotation.y = -item.angle * Math.PI / 180;
          mesh.rotation.x = (item.equipment?.tilt ?? 0) * Math.PI / 180;
          mesh.position.set(center.x * factor, (item.elevation ?? (item.layer === 'ceiling' ? 2700 : 0)) / 1000 + height / 2, center.y * factor);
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
  return { update, fit };
}
