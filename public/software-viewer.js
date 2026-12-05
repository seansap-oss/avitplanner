import { Vector3 } from 'three';

function textureTriangle(context, image, [a, b, c]) {
  const width = image.videoWidth || image.naturalWidth || image.width;
  const height = image.videoHeight || image.naturalHeight || image.height;
  if (!width || !height || ('readyState' in image && image.readyState < 2)) return;
  const [u0, u1, u2] = [a.u * width, b.u * width, c.u * width];
  const [v0, v1, v2] = [(1 - a.v) * height, (1 - b.v) * height, (1 - c.v) * height];
  const determinant = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
  if (!determinant) return;
  const xx = ((b.x - a.x) * (v2 - v0) - (c.x - a.x) * (v1 - v0)) / determinant;
  const xy = ((b.y - a.y) * (v2 - v0) - (c.y - a.y) * (v1 - v0)) / determinant;
  const yx = ((c.x - a.x) * (u1 - u0) - (b.x - a.x) * (u2 - u0)) / determinant;
  const yy = ((c.y - a.y) * (u1 - u0) - (b.y - a.y) * (u2 - u0)) / determinant;
  context.save();
  context.clip();
  context.transform(xx, xy, yx, yy, a.x - xx * u0 - yx * v0, a.y - xy * u0 - yy * v0);
  context.drawImage(image, 0, 0);
  context.restore();
}

export function createSoftwareRenderer(contents) {
  const domElement = document.createElement('canvas');
  const context = domElement.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas rendering unavailable.');
  let pixels = 1;
  return {
    domElement,
    setPixelRatio(value) { pixels = value; },
    setSize(width, height) {
      const w = Math.round(width * pixels), h = Math.round(height * pixels);
      if (domElement.width !== w) domElement.width = w;
      if (domElement.height !== h) domElement.height = h;
    },
    render(scene, camera) {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const width = domElement.width, height = domElement.height;
      context.fillStyle = '#' + scene.background.getHexString();
      context.fillRect(0, 0, width, height);
      const faces = [];
      const point = new Vector3();
      for (const mesh of contents.children) {
        const geometry = mesh.geometry;
        const { position, uv } = geometry.attributes;
        const vertices = Array.from({ length: position.count }, (_, index) => {
          point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).project(camera);
          return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, z: point.z, u: uv?.getX(index), v: uv?.getY(index) };
        });
        const total = geometry.index?.count ?? vertices.length;
        const color = '#' + mesh.material.color.getHexString();
        const image = mesh.material.map?.image;
        const opacity = mesh.material.transparent ? mesh.material.opacity : 1;
        for (let index = 0; index + 2 < total; index += 3) {
          const points = [0, 1, 2].map(offset => vertices[geometry.index?.getX(index + offset) ?? index + offset]);
          if (points.some(vertex => !Number.isFinite(vertex.x) || vertex.z <= -1 || vertex.z >= 1)) continue;
          faces.push({ points, depth: points.reduce((sum, vertex) => sum + vertex.z, 0) / 3, color, image, opacity });
        }
      }
      faces.sort((a, b) => b.depth - a.depth);
      for (const face of faces) {
        context.globalAlpha = face.opacity;
        const [a, b, c] = face.points;
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.lineTo(c.x, c.y);
        context.closePath();
        context.fillStyle = face.image ? '#101e2c' : face.color;
        context.fill();
        if (face.image) textureTriangle(context, face.image, face.points);
        else {
          context.strokeStyle = '#20364a15';
          context.stroke();
        }
      }
      context.globalAlpha = 1;
    }
  };
}
