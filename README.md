# Fly Paradise 🪰

A little browser terrarium for one fruit fly — **Mel** (*Drosophila melanogaster*) — built for static hosting with WebGPU.

![The terrarium](screenshots/terrarium.png)

Mel's body is the [NeuroMechFly v2](https://github.com/NeLy-EPFL/flygym) articulated body model (Apache-2.0), built from a micro-CT scan of an adult female fly and baked into compact quantized geometry. The original cozy terrarium, procedural tripod gait, leg IK, grooming, drinking, eating, sleeping, trust, petting, and carrying interactions are preserved.

| He likes being petted | The neural view |
| --- | --- |
| ![Petting Mel](screenshots/petting.png) | ![Neural view](screenshots/neural.png) |

Press **N** for the FlyWire view. It draws all **139,255 proofread neuron representative locations** from the public [FlyWire Codex FAFB v783 dataset](https://codex.flywire.ai/api/download?dataset=fafb), plus the 20,830 measured connections with at least 100 synapses. Every connection with at least five synapses contributes to the region-to-region activity model.

This is faithful at the dataset/graph level, but intentionally not a full scientific simulator: the static site does not ship multi-gigabyte neuron skeletons, and its animated activity is a connectome-constrained behavioral visualization—not recorded firing data or a biological whole-brain emulation. The implementation follows the published [FlyWire whole-brain connectome](https://www.nature.com/articles/s41586-024-07558-y) while retaining the original hologram aesthetic.

The projection from Mel is a real 3D cone aligned from his current head position to the brain, so it remains attached while he moves and while the camera changes depth.

## Run it

ES modules require HTTP rather than opening `index.html` directly:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Three.js r185 uses `WebGPURenderer`; browsers without WebGPU use its WebGL 2 fallback. No server code is required. The terrarium draws as soon as the ~1.4 MB of scripts arrive; the 1.1 MB connectome (`assets/brain.bin`) is fetched in the background after the first frame (or on the first press of **N**), so the neural view never delays startup.

## Performance notes

- Mel's 36-part NeuroMechFly body is a single skinned mesh (each part is a rigid bone) plus one for the wings: 2 draw calls instead of 36.
- All 139,255 neurons are one instanced sprite draw; the 20,830 connections are one line draw. Per-region colour, size and glow live in small uniform arrays, so activity changes never touch the big buffers. (`THREE.Points` ignores point size under WebGPU, so the neurons used to be 1-pixel specks.)
- Flowers and mushrooms are merged per material; ripples, hearts and z's are pooled.
- Procedural textures are uploaded from CPU canvases (GPU-canvas uploads stalled WebGPU startup), with mipmaps and anisotropic filtering.
- Pixel ratio is native up to 2×; if the median frame drops below 45 fps it steps down by 0.25 (never below 1). `?dpr=N` pins it.
- Animation is time-based throughout (including orbit damping and cursor-speed smoothing), so 60 Hz and 120 Hz displays feel the same.

## Controls

- **Look around** — drag the empty air, arrow keys, scroll to zoom
- **Say hello** — bring the cursor near him slowly; sudden movement reads as a swat
- **Pet him** — hover close and stroke in slow, small circles (on a phone: stroke beside him with a fingertip)
- **Pick him up** — once he trusts you, press and hold on him (keep still), then carry him gently
- **Feed him** — drag the cucumber or carrot; when he's peckish he'll find it
- **N** — neural view · **?** — field guide

## GitHub Pages

The repository root is already a deployable static site. In the repository's Pages settings, choose **Deploy from a branch**, select the desired branch, and use `/ (root)` as the folder.

To make a clean deployment directory for another static host:

```sh
python3 tools/build.py
# deploy dist/; its entry point is dist/index.html
```

## Regenerating the FlyWire overview

The checked-in `js/connectome.js` (region graph and metadata, loaded at startup) and `assets/brain.bin` (quantized neuron and edge positions, loaded on demand) are a compact, deterministic derivative of pinned public Codex v783 exports. Published FlyWire data is [CC BY-NC 4.0](https://edit.flywire.ai/principles.html), so the connectome-derived layer is non-commercial and requires attribution; see `vendor/FLYWIRE_DATA_LICENSE.md`. Rebuild it with:

```sh
python3 tools/fetch_brain.py data/flywire-v783
python3 tools/bake_brain.py data/flywire-v783
```

The download helper verifies SHA-256 checksums. Raw downloads are about 77 MB and are not needed by the deployed site.

## Layout

```text
index.html                  page, HUD, styles, import map, module preloads
js/main.js                  entry: renderer, camera, lights, HUD, sound, loop
js/flags.js                 debug URL parameters
js/gfx.js                   texture, geometry-merge and instanced-sprite helpers
js/world.js                 terrain, dish, flowers, food, pillow, glass
js/fly.js                   skinned model rig, gait IK, behavior state machine, moods
js/flymodel.data.js         generated NeuroMechFly geometry
js/interact.js              cursor presence, petting, carrying, food drag
js/activity.js              connectome-constrained activity model (always on)
js/connectome.js            generated FAFB v783 region graph + metadata
js/brain.js                 FlyWire hologram (loaded on demand)
assets/brain.bin            generated neuron + strong-edge positions
vendor/                     pinned Three.js r185 modules (webgpu + core + OrbitControls) and licenses
tools/bake_fly.py           rebuilds the NeuroMechFly geometry
tools/fetch_brain.py        downloads and verifies Codex v783 source CSVs
tools/bake_brain.py         rebuilds the compact neural data
tools/build.py              assembles the static dist/ tree
tools/shot.sh               HTTP-based headless visual check
```

## Regenerating the fly model

```sh
# Fetch flygym's simplified meshes + legacy MJCF into a work directory, then:
python3 -m venv venv
venv/bin/pip install numpy trimesh fast-simplification
venv/bin/python tools/bake_fly.py <work_dir> js/flymodel.data.js
```

## Debug URL parameters

`?fast=1` speeds up hunger/thirst/sleep · `?neural=1` starts in neural view · `?dpr=2` pins the pixel ratio · `?state=groom|fly|nap|eat|drink` forces a behavior · `?cam=front|close|top|fly|neural|meltop` selects a camera preset · `?freeze=1` holds Mel still · `?wings=1&flap=0` debugs wing poses · `?pet=1` simulates petting · `?shot=1` hides hints · `?webgl=1` forces the WebGL 2 fallback renderer.

## Credits

- Body model: [NeLy-EPFL/flygym](https://github.com/NeLy-EPFL/flygym) (NeuroMechFly v2), Apache-2.0. See `vendor/FLYGYM_LICENSE`.
- Connectome data: [FlyWire Codex FAFB v783](https://codex.flywire.ai/api/download?dataset=fafb); see the [FlyWire publication](https://www.nature.com/articles/s41586-024-07558-y).
- Renderer: Three.js r185, MIT. See `vendor/THREE_LICENSE`.

No flies were swatted.
