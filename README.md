<div align="center">

# Fly Paradise

This is a little browser terrarium for one fruit fly. His name is **Mel** (*Drosophila melanogaster*), and he has
the body of a real scanned fly and the wiring diagram of a real fly brain.

**Visit him at [fly.brezgis.com](https://fly.brezgis.com).**

<img src="screenshots/demo.webp" alt="The camera flying into the terrarium to find Mel walking among the pebbles" width="100%">

</div>

<table>
<tr>
<td width="50%" align="center" valign="top">

<img src="screenshots/petting.webp" alt="Mel being petted while hearts float up" width="100%">

He likes being petted slowly.

</td>
<td width="50%" align="center" valign="top">

<img src="screenshots/snack.webp" alt="Mel eating beside a slice of cucumber" width="100%">

He snacks on cucumber when he is peckish.

</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">

<img src="screenshots/nap.webp" alt="Mel asleep on a round pink pillow" width="100%">

He naps on his own pillow.

</td>
<td width="50%" align="center" valign="top">

<img src="screenshots/brain.webp" alt="The neural view, with a brain of thousands of neurons glowing above the terrarium" width="100%">

Press `N` to see his brain light up above him.

</td>
</tr>
</table>

People were doing crazy stuff to this fly online, so this is a nice home for him. He walks, grooms, eats,
drinks, naps, and slowly learns to trust you.

## Caring for Mel

| What you want | How |
|---|---|
| look around | drag the empty air, use the arrow keys, or scroll to zoom |
| say hello | bring the cursor near him slowly, because sudden movement reads as a swat |
| pet him | hover close and stroke in slow, small circles (on a phone, stroke beside him with a fingertip) |
| pick him up | once he trusts you, press and hold on him, keep still, then carry him gently |
| feed him | drag the cucumber or carrot, and when he is peckish he will find it |
| see his brain | press `N` |
| read the field guide | press `?` |

## What is real

**The body** is the [NeuroMechFly v2](https://github.com/NeLy-EPFL/flygym) articulated model, built from a
micro-CT scan of an adult female fly.

**The brain** comes from the public [FlyWire Codex FAFB v783 dataset](https://codex.flywire.ai/api/download?dataset=fafb).
The neural view draws a representative location for each of its **139,255 proofread neurons**, plus the 20,830
connections with at least 100 synapses. Every connection with at least five synapses contributes to a
region-to-region activity model, which follows what Mel is doing.

This is faithful to the dataset at the level of the graph, but it is not a scientific simulator. The activity
you see is a visualization constrained by the connectome. It is not recorded firing data, and it is not an
emulation of a whole brain.

## Run it

It is a static site with no build step, but ES modules need a server.

```sh
git clone https://github.com/brezgis/fly-paradise.git
cd fly-paradise
python3 -m http.server 8000
# open http://localhost:8000
```

Three.js uses WebGPU where the browser has it and falls back to WebGL 2 where it doesn't. The terrarium draws as
soon as about 1.4 MB of scripts arrive, and the 1.1 MB connectome loads in the background after the first frame.

<details>
<summary>Performance notes</summary>

- Mel's 36-part NeuroMechFly body is a single skinned mesh (each part is a rigid bone) plus one for the wings: 2 draw calls instead of 36.
- All 139,255 neurons are one instanced sprite draw; the 20,830 connections are one line draw. Per-region colour, size and glow live in small uniform arrays, so activity changes never touch the big buffers. (`THREE.Points` ignores point size under WebGPU, so the neurons used to be 1-pixel specks.)
- Flowers and mushrooms are merged per material; ripples, hearts and z's are pooled.
- Procedural textures are uploaded from CPU canvases (GPU-canvas uploads stalled WebGPU startup), with mipmaps and anisotropic filtering.
- Pixel ratio is native up to 2×; if the median frame drops below 45 fps it steps down by 0.25 (never below 1). `?dpr=N` pins it.
- Animation is time-based throughout (including orbit damping and cursor-speed smoothing), so 60 Hz and 120 Hz displays feel the same.

</details>

<details>
<summary>Rebuilding the brain and the body</summary>

`js/connectome.js` and `assets/brain.bin` are a compact, deterministic derivative of pinned public Codex v783
exports. The download helper verifies SHA-256 checksums, and the raw files are about 77 MB.

```sh
python3 tools/fetch_brain.py data/flywire-v783
python3 tools/bake_brain.py data/flywire-v783
```

For the body, fetch flygym's simplified meshes and legacy MJCF into a work directory first.

```sh
python3 -m venv venv
venv/bin/pip install numpy trimesh fast-simplification
venv/bin/python tools/bake_fly.py <work_dir> js/flymodel.data.js
```

GitHub Pages serves the repository root. `python3 tools/build.py` makes a clean `dist/` for any other static host.

</details>

<details>
<summary>File layout and debug URL parameters</summary>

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

`?fast=1` speeds up hunger/thirst/sleep · `?neural=1` starts in neural view · `?dpr=2` pins the pixel ratio · `?state=groom|fly|nap|eat|drink` forces a behavior · `?cam=front|close|top|fly|neural|meltop` selects a camera preset · `?freeze=1` holds Mel still · `?wings=1&flap=0` debugs wing poses · `?pet=1` simulates petting · `?shot=1` hides hints · `?webgl=1` forces the WebGL 2 fallback renderer.

</details>

## Credits and licences

The code is [MIT licensed](LICENSE).

- Body model: [NeLy-EPFL/flygym](https://github.com/NeLy-EPFL/flygym) (NeuroMechFly v2), Apache-2.0. See `vendor/FLYGYM_LICENSE`.
- Connectome data: [FlyWire Codex FAFB v783](https://codex.flywire.ai/api/download?dataset=fafb); see the [FlyWire publication](https://www.nature.com/articles/s41586-024-07558-y).
- Renderer: Three.js r185, MIT. See `vendor/THREE_LICENSE`.
- Published FlyWire data is [CC BY-NC 4.0](https://edit.flywire.ai/principles.html), so the layer derived from the
  connectome is non-commercial and requires attribution. See `vendor/FLYWIRE_DATA_LICENSE.md`.

No flies were swatted.
