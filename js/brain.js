/* brain.js — FlyWire-backed connectome hologram (loaded on demand).
   Anatomy: FAFB v783 representative neuron coordinates (assets/brain.bin).
   Glow: the activity model in activity.js, not a neural recording.

   Draw cost: one instanced draw for all 139,255 neurons, one for the 20,830
   strong connections, one for the glowing junctions of lit pathways and two
   for the projection beam.
   Per-region colour, size and opacity are uniform arrays indexed by each
   neuron's region, so activity changes never touch the big buffers. */
import * as THREE from 'three';
import { CONNECTOME } from './connectome.js';
import { spriteCloud, softDot } from './gfx.js';

const { attribute, uniform, uniformArray, int, float, vec3, min, mix, smoothstep, positionLocal } = THREE.TSL;

const REGIONS = {
  optic:    { color: 0x6fd6ff, label: 'optic lobes' },
  antennal: { color: 0xffd166, label: 'antennal + olfactory' },
  mushroom: { color: 0xc79bff, label: 'mushroom bodies' },
  cx:       { color: 0x7dffc4, label: 'central complex' },
  sez:      { color: 0xff9e7a, label: 'gustatory (SEZ)' },
  ammc:     { color: 0xffa8d4, label: 'mechanosensory (AMMC)' },
  motor:    { color: 0x8fa8ff, label: 'ascending + descending' },
  bg:       { color: 0x51688f, label: null },
};
const LABEL_OFFSETS = {
  optic: [-125, -20], antennal: [-125, 42], mushroom: [5, -62],
  cx: [8, -26], sez: [5, 58], ammc: [125, 38], motor: [125, -26],
};

let dataPromise = null;
// Fetch (once) the packed neuron + edge buffers; safe to call early to prefetch.
export function loadBrainData() {
  if (!dataPromise) {
    dataPromise = fetch(new URL('../assets/brain.bin', import.meta.url))
      .then(r => { if (!r.ok) throw new Error(`brain.bin: HTTP ${r.status}`); return r.arrayBuffer(); });
    dataPromise.catch(() => { dataPromise = null; });   // allow a retry later
  }
  return dataPromise;
}

export async function createBrain(scene, camera) {
  const buf = await loadBrainData();
  const data = CONNECTOME, order = data.region_order;
  const N = data.neuron_count, E = data.strong_edge_count;
  const bMin = data.bounds.min, bRange = data.bounds.range;
  const neuronQ = new Uint16Array(buf, 0, N * 3);
  const edgeQ = new Uint16Array(buf, N * 6, E * 6);
  const edgeRegion = new Uint8Array(buf, N * 6 + E * 12, E);
  const edgeWeight = new Uint8Array(buf, N * 6 + E * 12 + E, E);
  const dq = (q, axis) => bMin[axis] + (q / 65535) * bRange[axis];

  const group = new THREE.Group();
  group.position.set(0, 12.8, 0);
  group.scale.setScalar(1.18);
  group.visible = false;
  scene.add(group);

  // per-region uniforms: x = neuron opacity, y = neuron size, z = edge opacity
  const colors = order.map(k => new THREE.Color(REGIONS[k].color));
  const params = order.map(() => new THREE.Vector4());
  const regionColor = uniformArray(colors, 'color');
  const regionParams = uniformArray(params, 'vec4');

  // neurons near the clipped bounds fade out, so the robust-bounds clamp
  // doesn't draw a hard box around the brain
  const edgeFade = (p) => {
    const q = p.sub(vec3(...bMin)).div(vec3(...bRange));
    const e = min(q, q.oneMinus());
    return float(0.025).add(smoothstep(0, 0.15, min(e.x, min(e.y, e.z))).mul(0.975));
  };

  // ---- neurons: x, y, z, region ----
  const neurons = new Float32Array(N * 4);
  const anchors = {};
  {
    let i = 0;
    for (let r = 0; r < order.length; r++) {
      const count = data.regions[order[r]].count;
      const anchor = new THREE.Vector3();
      const stride = Math.max(1, Math.floor(count / 2000));
      let samples = 0;
      for (let k = 0; k < count; k++, i++) {
        const x = dq(neuronQ[i * 3], 0), y = dq(neuronQ[i * 3 + 1], 1), z = dq(neuronQ[i * 3 + 2], 2);
        neurons[i * 4] = x; neurons[i * 4 + 1] = y; neurons[i * 4 + 2] = z; neurons[i * 4 + 3] = r;
        if (k % stride === 0) { anchor.x += x; anchor.y += y; anchor.z += z; samples++; }
      }
      anchor.divideScalar(Math.max(1, samples));
      anchor.y += 0.35;
      anchors[order[r]] = anchor;
    }
  }
  // The hologram is light, not matter: it draws over the glass rim it floats
  // through instead of being sliced in half by it.
  const HOLO = { depthTest: false };
  const cloud = spriteCloud(new THREE.InstancedBufferAttribute(neurons, 4), HOLO);
  cloud.sprite.renderOrder = 10;
  {
    const region = int(cloud.node.w);
    const p = regionParams.element(region);
    cloud.material.colorNode = regionColor.element(region);
    cloud.material.opacityNode = p.x.mul(edgeFade(cloud.node.xyz)).mul(softDot(1.4));
    cloud.material.sizeNode = p.y;
  }
  group.add(cloud.sprite);

  // ---- strong measured connections, one LineSegments ----
  const allEdgePos = new Float32Array(E * 6);
  const edgeRegionVert = new Float32Array(E * 2);
  const regionEdgeIndices = order.map(() => []);
  for (let i = 0; i < E; i++) {
    for (let k = 0; k < 6; k++) allEdgePos[i * 6 + k] = dq(edgeQ[i * 6 + k], k % 3);
    edgeRegionVert[i * 2] = edgeRegionVert[i * 2 + 1] = edgeRegion[i];
    regionEdgeIndices[edgeRegion[i]].push(i);
  }
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(allEdgePos, 3));
  edgeGeo.setAttribute('region', new THREE.BufferAttribute(edgeRegionVert, 1));
  const edgeGlow = new Float32Array(E * 2);                // per vertex, both ends of an edge equal
  const edgeGlowAttr = new THREE.BufferAttribute(edgeGlow, 1).setUsage(THREE.DynamicDrawUsage);
  edgeGeo.setAttribute('glow', edgeGlowAttr);
  const glowFade = uniform(0);
  const edgeMat = new THREE.LineBasicNodeMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  {
    const region = int(attribute('region', 'float'));
    const glow = attribute('glow', 'float');
    edgeMat.colorNode = mix(regionColor.element(region), vec3(1), glow.mul(0.35));
    edgeMat.opacityNode = regionParams.element(region).z.add(glow.mul(glowFade).mul(0.6)).mul(edgeFade(positionLocal));
  }
  const edges = new THREE.LineSegments(edgeGeo, edgeMat);
  edges.frustumCulled = false;
  edges.renderOrder = 10;
  group.add(edges);

  // ---- lit pathways: real downstream subnetworks of the strong edges ----
  // The strong edges are directed neuron-to-neuron pairs. A pathway starts at
  // one edge in an active region and follows the edges its target neuron
  // feeds, a few synapses deep. It lights in a quick wave, hop by hop, and
  // fades; the neurons at its junctions glow softly while it is lit.
  const nodeOf = new Map(), outEdges = [];
  const edgeFrom = new Int32Array(E), edgeTo = new Int32Array(E);
  const node = (q0, q1, q2) => {
    const key = (q0 * 65536 + q1) * 65536 + q2;           // < 2^48, exact as a double
    let id = nodeOf.get(key);
    if (id === undefined) { id = outEdges.length; nodeOf.set(key, id); outEdges.push([]); }
    return id;
  };
  for (let i = 0; i < E; i++) {
    const q = i * 6;
    edgeFrom[i] = node(edgeQ[q], edgeQ[q + 1], edgeQ[q + 2]);
    edgeTo[i] = node(edgeQ[q + 3], edgeQ[q + 4], edgeQ[q + 5]);
    outEdges[edgeFrom[i]].push(i);
  }
  for (const list of outEdges) list.sort((a, b) => edgeWeight[b] - edgeWeight[a]);

  const HOPS = 4, FAN = 5, MAX_EDGES = 140, HOP_DELAY = 0.14, RISE = 0.12, HOLD = 0.35, DECAY = 1.4;
  function pathway(seed) {               // [edge, hop] pairs, breadth-first downstream
    const out = [[seed, 0]], seen = new Set([seed]);
    for (let k = 0; k < out.length && out.length < MAX_EDGES; k++) {
      const [e, hop] = out[k];
      if (hop >= HOPS) continue;
      const next = outEdges[edgeTo[e]];
      for (let j = 0; j < Math.min(FAN, next.length) && out.length < MAX_EDGES; j++) {
        if (!seen.has(next[j])) { seen.add(next[j]); out.push([next[j], hop + 1]); }
      }
    }
    return out;
  }
  const lit = [];                         // { edges, born }
  let litClock = 0, nextLight = 0.3;
  const JUNCTIONS = 900;
  const junctionAttr = new THREE.InstancedBufferAttribute(new Float32Array(JUNCTIONS * 4), 4);
  junctionAttr.setUsage(THREE.DynamicDrawUsage);
  const junctionBuf = junctionAttr.array;
  const junctions = spriteCloud(junctionAttr, { dynamic: true, ...HOLO });
  junctions.sprite.renderOrder = 11;
  junctions.material.colorNode = vec3(0.9, 0.96, 1);
  junctions.material.opacityNode = softDot(1.8).mul(junctions.node.w).mul(glowFade).mul(0.8);
  junctions.material.sizeNode = float(0.075);
  group.add(junctions.sprite);
  const envelope = (age) => age < 0 ? 0 : age < RISE ? age / RISE : age < RISE + HOLD ? 1
    : Math.max(0, 1 - (age - RISE - HOLD) / DECAY);

  // ---- projection beam up from Mel ----
  const beamOuterMat = new THREE.MeshBasicMaterial({
    color: 0x9fd8ff, transparent: true, opacity: 0, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const beamCoreMat = beamOuterMat.clone();
  beamCoreMat.color.setHex(0xc6edff);
  const beam = new THREE.Group();
  beam.add(
    new THREE.Mesh(new THREE.CylinderGeometry(1.65, 0.025, 1, 32, 1, true), beamOuterMat),
    new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.008, 1.002, 28, 1, true), beamCoreMat));
  beam.visible = false;
  scene.add(beam);

  // ---- region labels (DOM, so the text stays crisp) ----
  const labelEls = {};
  for (const [key, reg] of Object.entries(REGIONS)) {
    if (!reg.label) continue;
    const el = document.createElement('div');
    el.className = 'region-label';
    el.textContent = reg.label;
    el.style.color = `#${reg.color.toString(16).padStart(6, '0')}`;
    document.body.appendChild(el);
    labelEls[key] = el;
  }
  const labelList = Object.entries(labelEls);

  const B = { visible: false, group, ready: true };
  let fade = 0;
  const tmp = new THREE.Vector3(), beamDir = new THREE.Vector3();
  const beamUp = new THREE.Vector3(0, 1, 0), beamTopOffset = new THREE.Vector3(0, -1.4, 0);
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  B.setVisible = function (v) {
    B.visible = v;
    if (v) { group.visible = true; beam.visible = true; }
  };

  // Warm every pipeline the hologram needs without drawing it, so the first
  // press of N doesn't stall on shader compilation.
  B.warm = async function (renderer) {
    if (B.visible) return;
    group.visible = beam.visible = true;
    try { await renderer.compileAsync(group, camera, scene); await renderer.compileAsync(beam, camera, scene); }
    finally { if (!B.visible) group.visible = beam.visible = false; }
  };

  B.update = function (dt, t, activity, flyHead, width, height) {
    fade += ((B.visible ? 1 : 0) - fade) * Math.min(1, dt * 2.5);
    if (fade < 0.01 && !B.visible) {
      if (group.visible) {
        group.visible = beam.visible = false;
        for (const [, el] of labelList) el.style.opacity = 0;
          }
      return;
    }
    if (!reduceMotion) group.rotation.y = Math.sin(t * 0.12) * 0.34;

    for (let i = 0; i < order.length; i++) {
      const key = order[i], bg = key === 'bg';
      const act = bg ? 0.16 : (activity[key] || 0.08);
      const pulse = 1 + Math.sin(t * (5 + act * 5) + key.length) * 0.1 * act;
      params[i].set(
        fade * (bg ? 0.07 : 0.1 + act * 0.45) * pulse,
        (bg ? 0.034 : 0.04 + act * 0.035) * pulse,
        fade * (bg ? 0.006 : 0.009 + act * 0.045), 0);
    }

    // light new pathways from busy regions, more often when the brain is busier
    litClock += dt;
    if (litClock >= nextLight && lit.length < 7) {
      for (let tries = 0; tries < 10; tries++) {
        const region = (Math.random() * order.length) | 0;
        const candidates = regionEdgeIndices[region];
        if (!candidates.length || Math.random() > (activity[order[region]] || 0.05)) continue;
        const seed = candidates[(Math.random() * candidates.length) | 0];
        if (Math.random() > edgeWeight[seed] / 255 || !outEdges[edgeTo[seed]].length) continue;
        lit.push({ edges: pathway(seed), born: litClock });
        break;
      }
      let busy = 0;
      for (const key of order) busy += activity[key] || 0;
      nextLight = litClock + (0.5 + Math.random() * 0.9) / Math.max(0.4, busy / order.length * 4);
    }
    edgeGlow.fill(0);
    let nj = 0;
    for (let i = lit.length - 1; i >= 0; i--) {
      const { edges, born } = lit[i];
      const age = litClock - born;
      if (age > HOPS * HOP_DELAY + RISE + HOLD + DECAY) { lit.splice(i, 1); continue; }
      for (const [e, hop] of edges) {
        const g = envelope(age - hop * HOP_DELAY);
        if (g <= 0) continue;
        if (g > edgeGlow[e * 2]) edgeGlow[e * 2] = edgeGlow[e * 2 + 1] = g;
        if (nj < JUNCTIONS) {             // glow at the downstream neuron of each lit edge
          const at = e * 6 + 3, o = nj * 4;
          junctionBuf[o] = allEdgePos[at]; junctionBuf[o + 1] = allEdgePos[at + 1];
          junctionBuf[o + 2] = allEdgePos[at + 2]; junctionBuf[o + 3] = g;
          nj++;
        }
      }
    }
    edgeGlowAttr.needsUpdate = true;
    junctions.sprite.count = Math.max(1, nj);
    if (!nj) junctionBuf[3] = 0;
    junctionAttr.needsUpdate = true;
    glowFade.value = fade;

    if (flyHead) {
      const top = tmp.copy(group.position).add(beamTopOffset);
      beam.position.lerpVectors(flyHead, top, 0.5);
      const h = flyHead.distanceTo(top);
      beamDir.copy(top).sub(flyHead).normalize();
      beam.quaternion.setFromUnitVectors(beamUp, beamDir);
      beam.scale.set(0.88 + fade * 0.12, h * 0.98, 0.88 + fade * 0.12);
      beamOuterMat.opacity = fade * 0.024;
      beamCoreMat.opacity = fade * 0.052;
    }

    group.updateMatrixWorld(true);
    for (const [key, el] of labelList) {
      tmp.copy(anchors[key]).applyMatrix4(group.matrixWorld).project(camera);
      if (tmp.z > 1) { el.style.opacity = 0; continue; }
      const offset = LABEL_OFFSETS[key];
      el.style.opacity = (fade * (0.3 + (activity[key] || 0) * 0.7)).toFixed(3);
      // whole pixels keep the 9px labels sharp
      el.style.transform = `translate(${Math.round((tmp.x * 0.5 + 0.5) * width + offset[0])}px,` +
        `${Math.round((-tmp.y * 0.5 + 0.5) * height + offset[1])}px) translate(-50%,-120%)`;
    }
  };

  return B;
}
