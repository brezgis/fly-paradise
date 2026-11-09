/* main.js — boot, renderer, camera, lights, HUD, sound, the loop. */
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.module.js';
import { params, flags } from './flags.js';
import { MAX_ANISOTROPY } from './gfx.js';
import { buildWorld } from './world.js';
import { createFly } from './fly.js';
import { createInteraction } from './interact.js';
import { createActivity } from './activity.js';

const $ = (id) => document.getElementById(id);
const errbox = $('errbox');
let booted = false;
function showError(msg) {
  errbox.style.display = 'block';
  errbox.textContent = 'something broke in the terrarium:\n' + msg;
  document.title = 'ERR · Fly Paradise';
}
window.addEventListener('error', e => showError(e.message + '\n' + (e.filename || '') + ':' + (e.lineno || '')));
// Rejections after boot are logged, not shown: some browsers reject stray
// GPU error-scope promises while rendering carries on perfectly well.
window.addEventListener('unhandledrejection', e => {
  if (!booted) showError(String(e.reason && e.reason.message || e.reason));
  else console.warn('unhandled rejection:', e.reason);
});

// ---------- renderer / camera ----------
const canvas = $('stage');
// ?webgl=1 forces Three's WebGL 2 backend (the path browsers without WebGPU take)
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true, forceWebGL: params.has('webgl') });
try {
  await renderer.init();
} catch (err) {
  showError('This browser could not start WebGPU or WebGL 2, so the terrarium cannot be drawn.\n' +
    'Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration enabled.\n\n' + (err && err.message || err));
  throw err;
}
renderer.onDeviceLost = (info) => {
  showError('The graphics device was lost' + (info && info.message ? ' (' + info.message + ')' : '') +
    '. Reload the page to wake the terrarium back up.');
};
MAX_ANISOTROPY.value = Math.min(8, renderer.getMaxAnisotropy ? renderer.getMaxAnisotropy() : 1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

// Pixel ratio: native up to 2× (crisp on Retina), stepped down only if the
// GPU can't keep up (fill-rate), never below 1. ?dpr=N pins it.
const pinnedDpr = params.has('dpr') ? parseFloat(params.get('dpr')) : null;
let dprCap = 2;
let viewW = window.innerWidth, viewH = window.innerHeight;
function applySize() {
  viewW = window.innerWidth; viewH = window.innerHeight;
  renderer.setPixelRatio(pinnedDpr || Math.min(dprCap, window.devicePixelRatio || 1));
  renderer.setSize(viewW, viewH);
  camera.aspect = viewW / viewH;
  camera.updateProjectionMatrix();
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, viewW / viewH, 0.1, 220);
const CAMS = {
  default: [[12.5, 9.5, 23.0], [0, 2.4, 0]],
  front:   [[0.5, 4.5, 24.0], [0, 1.5, 0]],
  close:   [[4.0, 3.2, 9.0],  [-1, 0.8, -0.5]],
  fly:     [[2.2, 2.6, 3.6],  [-1.5, 0.7, -0.8]],
  meltop:  [[-1.45, 7.0, -0.5], [-1.5, 0.4, -0.8]],
  top:     [[0.5, 26.0, 10.0], [0, 0, 0]],
  neural:  [[13.0, 11.0, 25.0], [0, 7.6, 0]],
};
const camPreset = CAMS[params.get('cam')] || CAMS.default;
camera.position.fromArray(camPreset[0]);
// portrait phones: back the default view off so the whole bowl fits
if (!params.get('cam') && camera.aspect < 0.95) {
  // (only partly: fitting the whole glass left Mel a few pixels tall)
  const k = Math.min(1.7, Math.pow(0.95 / camera.aspect, 0.6));
  const target = new THREE.Vector3().fromArray(camPreset[1]);
  camera.position.sub(target).multiplyScalar(k).add(target);
}
applySize();

const controls = new OrbitControls(camera, canvas);
controls.target.fromArray(camPreset[1]);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 7;
controls.maxDistance = 55;
controls.maxPolarAngle = 1.52;
controls.update();

// ---------- lights ----------
const sun = new THREE.DirectionalLight(0xffe2b0, 1.25);
sun.position.set(14, 22, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xeaf2dd, 0x5c4a30, 0.85));
const fill = new THREE.DirectionalLight(0xcfe0ff, 0.28);
fill.position.set(-16, 8, -8);
scene.add(fill);

// ---------- build ----------
const world = buildWorld(scene);
const fly = createFly(scene, world);
const model = createActivity();
const interact = createInteraction(canvas, camera, controls, world, fly);
const FP = window.FP = { scene, fly, world, renderer, camera, controls, interact, brain: null };
FP.debug = FP;                                   // headless checks read FP.debug.*
FP.rendererBackend = renderer.backend && renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl2-fallback';

// trust persists between visits
try {
  const saved = parseFloat(localStorage.getItem('fp_trust'));
  if (!isNaN(saved)) fly.trust = Math.max(fly.trust, Math.min(1, saved));
} catch (e) { /* private windows are fine */ }
if (flags.pet) fly.trust = 0.9;
function saveTrust() {
  try { localStorage.setItem('fp_trust', fly.trust.toFixed(3)); } catch (e) { /* ok */ }
}
setInterval(saveTrust, 10000);
window.addEventListener('pagehide', saveTrust);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveTrust(); });

// ---------- HUD ----------
const moodText = $('mood-text'), moodDot = $('mood-dot'), heartsEl = $('hearts');
const hintEl = $('hint'), neuroCaption = $('neuro-caption'), neuroLine = $('neuro-line'), neuroCount = $('neuro-count');

const HEART_PATH = 'M6 10.6C1.1 7.2 1.7 2.7 4.4 3.5c.9.3 1.4 1 1.6 1.4.2-.4.7-1.1 1.6-1.4 2.7-.8 3.3 3.7-1.6 7.1Z';
const heartFills = [];
for (let i = 0; i < 3; i++) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.innerHTML = `<path class="h-bg" d="${HEART_PATH}"/><path class="h-fill" d="${HEART_PATH}"/>`;
  heartsEl.appendChild(svg);
  heartFills.push(svg.querySelector('.h-fill'));
}

const MOOD_DOT = {
  'startled!': '#c96a4a', 'enjoying pets': '#c98a2d', 'riding along happily': '#c98a2d',
  'fast asleep': '#8f9cc0', 'sleepy': '#8f9cc0', 'curious about you': '#c98a2d',
  'snacking': '#d89a52', 'having a sip': '#76aec2', 'peckish': '#d89a52', 'thirsty': '#76aec2',
};

// one short hint at a time, each shown once
const hintQueue = [], shownHints = new Set();
let hintT = 0;
function hint(id, text, dur = 4.5) {
  if (shownHints.has(id) || flags.shot) return;
  shownHints.add(id);
  hintQueue.push({ text, dur });
}
const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
setTimeout(() => hint('hello', coarse ? 'stroke slowly beside Mel · he’s shy' : 'move slowly near Mel · he’s shy'), 1200);

const CAPTIONS = {
  rest:    ['resting state', 'sparse spontaneous spiking'],
  walk:    ['central complex → descending neurons', 'steering a six-legged stroll'],
  groom:   ['gnathal + leg motor circuits', 'running the grooming routine'],
  taste:   ['gustatory neurons at the proboscis', 'sugar detected'],
  drink:   ['SEZ gustatory circuits', 'clean water, approved'],
  touch:   ['bristle mechanosensors → AMMC', 'a gentle, welcome pressure'],
  carried: ['mechanosensory + wind-sensing antennae', 'riding an unfamiliar breeze'],
  flight:  ['wing motor + haltere gyroscopes', '≈200 wingbeats a second'],
  escape:  ['looming detectors → giant fiber', 'ESCAPE reflex fired'],
  looming: ['optic lobes', 'something large is moving fast'],
  curious: ['antennal + optic streams converging', 'investigating the giant visitor'],
  nap:     ['dorsal fan-shaped body', 'sleep switch engaged'],
};
let captionKey = '', captionCooldown = 0;

// ---------- neural view (loaded on demand, prefetched when idle) ----------
const btnNeural = $('btn-neural');
let neural = false, targetExposure = 1.05, lookShift = 0, lookShiftNow = 0;
let brainPromise = null;
function loadBrain() {
  if (!brainPromise) {
    brainPromise = import('./brain.js')
      .then(m => m.createBrain(scene, camera))
      .then(b => { FP.brain = b; if (neural) b.setVisible(true); return b; })
      .catch(err => {
        brainPromise = null;
        if (neural) neuroCount.textContent = 'the connectome could not load — check your connection';
        console.error(err);
      });
  }
  return brainPromise;
}
function setNeural(v) {
  neural = v;
  document.body.classList.toggle('neural', v);
  btnNeural.classList.toggle('active', v);
  btnNeural.setAttribute('aria-pressed', v);
  neuroCaption.classList.toggle('show', v);
  targetExposure = v ? 0.34 : 1.05;
  lookShift = v ? 4.4 : 0;           // tilt the view up so the brain hologram is in frame
  world.setDust(!v);
  if (FP.brain) FP.brain.setVisible(v);
  else if (v) loadBrain();
}
btnNeural.addEventListener('click', () => setNeural(!neural));
neuroCount.textContent = `flywire fafb v783 · ${model.connectome.neuron_count.toLocaleString('en-US')} neurons`;

const keysHeld = {};
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'n' || e.key === 'N') setNeural(!neural);
  if (e.key === '?') setHelp(!helpEl.classList.contains('open'));
  if (e.key === 'Escape') setHelp(false);
  if (e.key.startsWith('Arrow')) { keysHeld[e.key] = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => { delete keysHeld[e.key]; });
window.addEventListener('blur', () => { for (const k in keysHeld) delete keysHeld[k]; });

// arrow keys orbit the terrarium
const sph = new THREE.Spherical(), orbitOff = new THREE.Vector3();
function keyOrbit(dt) {
  const az = (keysHeld.ArrowLeft ? 1 : 0) - (keysHeld.ArrowRight ? 1 : 0);
  const pol = (keysHeld.ArrowUp ? 1 : 0) - (keysHeld.ArrowDown ? 1 : 0);
  if (!az && !pol) return;
  sph.setFromVector3(orbitOff.copy(camera.position).sub(controls.target));
  sph.theta += az * dt * 1.5;
  sph.phi = THREE.MathUtils.clamp(sph.phi - pol * dt * 1.1, 0.15, controls.maxPolarAngle);
  camera.position.copy(controls.target).add(orbitOff.setFromSpherical(sph));
}

// ---------- help ----------
const helpEl = $('help'), btnHelp = $('btn-help');
function setHelp(open) {
  const was = helpEl.classList.contains('open');
  helpEl.classList.toggle('open', open);
  if (open && !was) $('help-close').focus();
  else if (!open && was) btnHelp.focus();
}
btnHelp.addEventListener('click', () => setHelp(true));
$('help-close').addEventListener('click', () => setHelp(false));
helpEl.addEventListener('click', e => { if (e.target === helpEl) setHelp(false); });

// ---------- sound ----------
const btnSound = $('btn-sound');
let audio = null, soundOn = false, buzzGain = null;
function initAudio() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
  // A fruit fly's wingbeat is a light, narrow buzz around 200 Hz: a smooth
  // fundamental, a breath of harmonic, and a gently wandering pitch.
  const wing = audio.createOscillator();
  wing.type = 'triangle'; wing.frequency.value = 208;
  const harmonic = audio.createOscillator();
  harmonic.type = 'sine'; harmonic.frequency.value = 416;
  const wingGain = audio.createGain(); wingGain.gain.value = 0.72;
  const harmonicGain = audio.createGain(); harmonicGain.gain.value = 0.09;
  const lp = audio.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 920; lp.Q.value = 0.55;
  buzzGain = audio.createGain(); buzzGain.gain.value = 0;
  const flutter = audio.createOscillator(); flutter.type = 'sine'; flutter.frequency.value = 7.3;
  const flutterDepth = audio.createGain(); flutterDepth.gain.value = 3.2;
  flutter.connect(flutterDepth); flutterDepth.connect(wing.frequency);
  wing.connect(wingGain); wingGain.connect(lp);
  harmonic.connect(harmonicGain); harmonicGain.connect(lp);
  lp.connect(buzzGain); buzzGain.connect(audio.destination);
  wing.start(); harmonic.start(); flutter.start();
}
function blip(f0, f1, dur, vol) {
  if (!audio || !soundOn) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine';
  const t0 = audio.currentTime;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(audio.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
btnSound.addEventListener('click', () => {
  soundOn = !soundOn;
  if (soundOn) { initAudio(); audio.resume(); }
  else if (buzzGain) buzzGain.gain.setTargetAtTime(0, audio.currentTime, 0.05);
  btnSound.classList.toggle('active', soundOn);
  btnSound.setAttribute('aria-pressed', soundOn);
});

// ---------- debug states for screenshots ----------
const forceState = params.get('state');
if (forceState) {
  setTimeout(() => {
    if (forceState === 'nap') {
      fly.root.position.set(world.pillow.x, world.pillow.worldTop, world.pillow.z);
      fly.onPillow = true; fly.perchY = world.pillow.worldTop;
      fly.needs.energy = 0.3;
      fly.plantAll();
    }
    if (forceState === 'eat') fly.needs.hunger = 0.9;
    if (forceState === 'drink') fly.needs.thirst = 0.9;
    fly.setState(forceState === 'eat' ? 'seekFood' : forceState === 'drink' ? 'seekWater' : forceState);
  }, 600);
}

// ---------- loop ----------
let hudT = 0, elapsed = 0, last = -1;
const headPos = new THREE.Vector3();
const flyPose = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
const frameTimes = new Float32Array(120);
let frameN = 0;

// Fill-rate governor: if the median frame over ~2 s is slower than 45 fps,
// shed a quarter of the pixel ratio (down to 1). Never steps back up, so it
// can't oscillate.
function governor(rawDt) {
  if (pinnedDpr) return;
  frameTimes[frameN++ % frameTimes.length] = rawDt;
  if (frameN % frameTimes.length || frameN < frameTimes.length * 2) return;
  const sorted = Float32Array.from(frameTimes).sort();
  if (sorted[sorted.length >> 1] > 1 / 45 && renderer.getPixelRatio() > 1) {
    dprCap = Math.max(1, renderer.getPixelRatio() - 0.25);
    applySize();
  }
}

function frame(now) {
  const rawDt = last < 0 ? 1 / 60 : (now - last) / 1000;
  last = now;
  const dt = Math.min(0.05, rawDt);
  elapsed += dt;
  if (!document.hidden && rawDt < 0.25) governor(rawDt);

  const io = interact.update(dt);
  if (flags.pet) { io.petting = true; io.cursorDist = 1; io.cursorSpeed = 1; }
  const drive = model.step(dt, fly, io);
  io.neural = drive;
  fly.update(dt, elapsed, io);
  const fr = fly.root;
  flyPose.x = fr.position.x; flyPose.y = fr.position.y; flyPose.z = fr.position.z;
  flyPose.fx = Math.sin(fr.rotation.y); flyPose.fz = Math.cos(fr.rotation.y);
  world.update(dt, elapsed, flyPose);
  if (FP.brain) FP.brain.update(dt, elapsed, drive.activity, fly.headWorld(headPos), viewW, viewH);
  keyOrbit(dt);
  if (Math.abs(lookShift - lookShiftNow) > 1e-3 && !params.get('cam')) {
    const d = (lookShift - lookShiftNow) * Math.min(1, dt * 2.2);
    lookShiftNow += d;
    controls.target.y += d; camera.position.y += d;
  }
  // OrbitControls damps per call; scale it so inertia feels the same at 60 and 120 Hz
  controls.dampingFactor = 1 - Math.pow(1 - 0.06, dt * 60);
  controls.update();

  renderer.toneMappingExposure += (targetExposure - renderer.toneMappingExposure) * Math.min(1, dt * 2.5);

  // fly events -> sound
  for (const ev of fly.events) {
    if (ev === 'land' && buzzGain) buzzGain.gain.setTargetAtTime(0, audio.currentTime, 0.28);
    if (ev === 'heart') blip(680, 990, 0.14, 0.035);
    if (ev === 'sip') blip(300, 210, 0.1, 0.018);
  }
  fly.events.length = 0;
  if (buzzGain && soundOn) {
    const flying = fly.state === 'fly' || fly.state === 'land';
    const target = flying ? (fly.stress > 0.6 ? 0.017 : 0.013) : 0;
    buzzGain.gain.setTargetAtTime(target, audio.currentTime, flying ? 0.18 : 0.3);
  }

  // HUD at ~5 Hz
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    if (moodText.textContent !== fly.mood) {
      moodText.textContent = fly.mood;
      moodDot.style.background = MOOD_DOT[fly.mood] || '#7d9b62';
    }
    for (let i = 0; i < 3; i++) heartFills[i].style.opacity = Math.max(0, Math.min(1, fly.trust * 3 - i)).toFixed(2);
    if (fly.canCarry()) hint('carry', coarse ? 'he trusts you · touch and hold to carry him' : 'he trusts you · press and hold to carry him');

    if (neural) {
      captionCooldown -= 0.2;
      if (fly.dominant !== captionKey && captionCooldown <= 0) {
        captionKey = fly.dominant;
        captionCooldown = 1.6;
        const c = CAPTIONS[captionKey] || CAPTIONS.rest;
        neuroLine.innerHTML = '<span class="region">' + c[0] + '</span> — ' + c[1];
      }
    }
  }

  // hints
  if (hintQueue.length && hintT <= 0) {
    const h = hintQueue.shift();
    hintEl.textContent = h.text;
    hintEl.classList.add('show');
    hintT = h.dur;
  } else if (hintT > 0) {
    hintT -= dt;
    if (hintT <= 0) hintEl.classList.remove('show');
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', applySize);
// moving the window to a display with a different pixel density
(function watchDpr() {
  if (!window.matchMedia) return;
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { applySize(); watchDpr(); }, { once: true });
})();

if (params.has('neural')) setNeural(true);
renderer.setAnimationLoop(frame);
booted = true;

// After the terrarium is up, quietly fetch the connectome and warm its shaders
// so the first press of N is instant.
const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
setTimeout(() => idle(() => loadBrain().then(b => b && b.warm(renderer)).catch(() => {})), 1500);
