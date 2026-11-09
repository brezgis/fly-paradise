/* gfx.js — small rendering helpers shared by the terrarium modules. */
import * as THREE from 'three';

const { uv, float, instancedBufferAttribute, instancedDynamicBufferAttribute } = THREE.TSL;

export const MAX_ANISOTROPY = { value: 1 };     // set from the renderer at boot

// Procedural textures are painted on a CPU-backed 2D canvas and uploaded as
// plain pixel data. Uploading a GPU-backed canvas forces a synchronous
// readback (~25 ms per canvas under WebGPU), which used to stall startup.
export function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  draw(g, w, h);
  const src = g.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(src.length), row = w * 4;
  for (let y = 0; y < h; y++) data.set(src.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);  // canvas is top-down
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = MAX_ANISOTROPY.value;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Concatenate indexed/non-indexed geometries that share attribute layouts
// (position, normal, optional uv) into one, optionally painting a per-part
// vertex colour so differently coloured parts can share one material.
export function mergeGeometries(parts) {
  let vertexCount = 0, indexCount = 0;
  const withColor = parts.some(p => p.color);
  for (const { geometry: g } of parts) {
    vertexCount += g.attributes.position.count;
    indexCount += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(vertexCount * 3), nor = new Float32Array(vertexCount * 3);
  const col = withColor ? new Float32Array(vertexCount * 3) : null;
  const index = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(indexCount);
  let v = 0, i = 0;
  const color = new THREE.Color();
  for (const { geometry: src, matrix, color: c } of parts) {
    const g = matrix ? src.clone().applyMatrix4(matrix) : src;
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    if (col) {
      color.set(c === undefined ? 0xffffff : c);
      for (let k = (v * 3), end = (v + n) * 3; k < end; k += 3) { col[k] = color.r; col[k + 1] = color.g; col[k + 2] = color.b; }
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) index[i++] = g.index.array[k] + v;
    else for (let k = 0; k < n; k++) index[i++] = v + k;
    v += n;
    if (g !== src) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  return out;
}

// Soft round dot for camera-facing sprites (1 at the centre, 0 at the rim).
export function softDot(power = 1.5) {
  return float(1).sub(uv().sub(0.5).length().mul(2)).clamp(0, 1).pow(power);
}

// A cloud of camera-facing sprites drawn in ONE instanced draw call.
// (THREE.Points ignores point size under WebGPU, so a 139k-point cloud
// used to collapse to 1-pixel specks; instanced sprites size correctly on
// both the WebGPU and the WebGL 2 backends.)
export function spriteCloud(attribute, { dynamic = false, ...materialOptions } = {}) {
  const node = dynamic ? instancedDynamicBufferAttribute(attribute) : instancedBufferAttribute(attribute);
  const material = new THREE.PointsNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    ...materialOptions,
  });
  material.positionNode = node.xyz;
  const sprite = new THREE.Sprite(material);
  sprite.count = attribute.count;
  sprite.frustumCulled = false;
  return { sprite, material, node };
}
