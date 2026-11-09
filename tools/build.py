#!/usr/bin/env python3
"""Build the static deployable bundle in dist/.

The site is plain ES modules, so the build is a clean copy of exactly the
files the page loads (dist/ is wiped first, so nothing stale survives).
"""

import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist"
FILES = (
    "index.html",
    "js/main.js",
    "js/flags.js",
    "js/gfx.js",
    "js/world.js",
    "js/fly.js",
    "js/flymodel.data.js",
    "js/interact.js",
    "js/activity.js",
    "js/connectome.js",
    "js/brain.js",
    "assets/brain.bin",
    "vendor/three.webgpu.min.js",
    "vendor/three.core.min.js",
    "vendor/OrbitControls.module.js",
    "vendor/THREE_LICENSE",
    "vendor/FLYGYM_LICENSE",
    "vendor/FLYWIRE_DATA_LICENSE.md",
)

if OUT.exists():
    shutil.rmtree(OUT)
for relative in FILES:
    target = OUT / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / relative, target)

size = sum((OUT / relative).stat().st_size for relative in FILES)
print(f"{OUT}/index.html + assets ({size / 1024 / 1024:.2f} MB)")
