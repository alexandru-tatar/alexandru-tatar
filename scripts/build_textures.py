#!/usr/bin/env python3
"""Fetches the CC0 photo textures and sky for the game from Poly Haven.

    uv run --with pillow --with numpy --with opencv-python-headless scripts/build_textures.py
"""
import json
import os
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ["OPENCV_IO_ENABLE_OPENEXR"] = "0"
import cv2
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "docs" / "textures"
SKY = "belfast_sunset_puresky"
TEXTURES = {  # file name -> (asset, maps, size)
    "asphalt": ("asphalt_02", ("Diffuse", "nor_gl", "Rough"), 1024),
    "paving": ("rectangular_paving", ("Diffuse", "nor_gl"), 1024),
    "grass": ("leafy_grass", ("Diffuse", "nor_gl"), 1024),
    "brick": ("brick_wall_10", ("Diffuse",), 512),
    "plaster": ("grey_plaster_02", ("Diffuse",), 512),
}


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
    return urllib.request.urlopen(request, timeout=120).read()


def files(asset):
    return json.loads(get(f"https://api.polyhaven.com/files/{asset}"))


def texture(item):
    name, (asset, maps, size) = item
    info = files(asset)
    for kind in maps:
        pixels = np.frombuffer(get(info[kind]["1k"]["jpg"]["url"]), np.uint8)
        image = Image.fromarray(cv2.cvtColor(cv2.imdecode(pixels, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB))
        suffix = {"Diffuse": "", "nor_gl": "-normal", "Rough": "-rough"}[kind]
        image.resize((size, size), Image.LANCZOS).save(OUT / f"{name}{suffix}.webp", quality=80, method=6)


def sky():
    with tempfile.NamedTemporaryFile(suffix=".hdr") as f:
        f.write(get(files(SKY)["hdri"]["4k"]["hdr"]["url"]))
        f.flush()
        hdr = cv2.imread(f.name, cv2.IMREAD_UNCHANGED)
    # small HDR for lighting, detailed low range image (upper half) for the eye
    cv2.imwrite(str(OUT / "sky.hdr"), cv2.resize(np.minimum(hdr, 60), (256, 128), interpolation=cv2.INTER_AREA))
    top = hdr[: hdr.shape[0] // 2 + 40, :, ::-1]
    top = top * 0.42  # dusk exposure
    top = top / (1 + top.max(axis=2, keepdims=True) * 0.8) * 1.5  # soft shoulder around the sun
    Image.fromarray((np.clip(top, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(OUT / "sky.webp", quality=82, method=6)
    peak = np.unravel_index(cv2.GaussianBlur(hdr.max(axis=2), (0, 0), 9).argmax(), hdr.shape[:2])
    print("sun at u, v:", peak[1] / hdr.shape[1], peak[0] / hdr.shape[0], "mean", hdr.mean())


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        jobs = [pool.submit(sky)] + [pool.submit(texture, item) for item in TEXTURES.items()]
        for job in jobs:
            job.result()
    for path in sorted(OUT.iterdir()):
        print(f"{path.name:22}{path.stat().st_size / 1024:6.0f} KB")
