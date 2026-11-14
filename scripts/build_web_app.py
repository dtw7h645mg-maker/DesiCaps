"""Builds the browser version of DesiCaps into website/app/ (served at klyn.in/app/).

It reuses the phone app's web UI (android/app/src/main/assets/www) and swaps the native bridge for
web-bridge.js (WebAssembly speech + WebCodecs export). Run scripts/sync_android_web.py first so the
UI has the shared engine, presets, fonts and emoji.

    python scripts/build_web_app.py [--wasm DIR] [--models DIR]

--wasm   folder with whisper.js / whisper.wasm (built by web/wasm/build.sh)
--models folder with ggml model files to split into <=24 MB parts (Cloudflare Pages file limit)
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "android", "app", "src", "main", "assets", "www")
WEB = os.path.join(ROOT, "web", "app")
OUT = os.path.join(ROOT, "website", "app")
PART = 24 * 1024 * 1024
MODELS = {  # id -> source file name
    "hinglish": "ggml-hinglish-swift-q8_0.bin",
    "hinglish-best": "ggml-hinglish-apex-q5_0.bin",
}
SKIP = {"mock.js", "ios-bridge.js"}


def copytree(src, dst):
    for root, dirs, files in os.walk(src):
        rel = os.path.relpath(root, src)
        os.makedirs(os.path.join(dst, rel), exist_ok=True)
        for f in files:
            if f in SKIP and root == src:
                continue
            shutil.copy2(os.path.join(root, f), os.path.join(dst, rel, f))


def split_model(src, dst_dir):
    os.makedirs(dst_dir, exist_ok=True)
    size = os.path.getsize(src)
    parts = []
    with open(src, "rb") as f:
        i = 0
        while True:
            b = f.read(PART)
            if not b:
                break
            name = f"part{i:03d}.bin"
            with open(os.path.join(dst_dir, name), "wb") as o:
                o.write(b)
            parts.append(name)
            i += 1
    h = hashlib.sha1()
    with open(src, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    json.dump({"file": os.path.basename(src), "size": size, "partSize": PART, "parts": parts, "sha1": h.hexdigest()},
              open(os.path.join(dst_dir, "manifest.json"), "w"), indent=1)
    print(f"  {os.path.basename(src)}: {size >> 20} MB -> {len(parts)} parts")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wasm")
    ap.add_argument("--models")
    ap.add_argument("--version", default=os.environ.get("APP_VERSION", "web"))
    a = ap.parse_args()

    keep_models = os.path.join(OUT, "models")
    if os.path.isdir(OUT):
        for n in os.listdir(OUT):
            p = os.path.join(OUT, n)
            if p == keep_models and not a.models:
                continue
            shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    os.makedirs(OUT, exist_ok=True)
    copytree(WWW, OUT)
    copytree(WEB, OUT)

    # index.html: web bridge instead of the native ones, browser wording
    p = os.path.join(OUT, "index.html")
    h = open(p, encoding="utf-8").read()
    h = h.replace('<script src="ios-bridge.js"></script>\n', "").replace('<script src="mock.js"></script>\n', "")
    h = h.replace('<script src="engine.js"></script>',
                  f'<script>window.DESICAPS_WEB_VERSION = {json.dumps(a.version.lstrip("v"))};</script>\n'
                  '<script src="lib/mp4box.all.min.js"></script>\n<script src="lib/mp4-muxer.js"></script>\n'
                  '<script src="web-export.js"></script>\n<script src="web-bridge.js"></script>\n'
                  '<script src="engine.js"></script>')
    h = h.replace("100% on your phone", "100% in your browser · nothing is uploaded")
    h = h.replace('<p class="hint ios-hide">Tip: you can also <b>Share</b> a video to DesiCaps from your gallery.</p>',
                  '<p class="hint">Works in Chrome or Edge on a computer or Android. Your video never leaves this device.</p>')
    h = h.replace("<title>DesiCaps</title>", "<title>DesiCaps for Web — free Hinglish captions in your browser</title>")
    h = h.replace("</head>", '<link rel="stylesheet" href="web.css">\n</head>')
    # Cache-busting: the web host lets browsers keep .js/.css for hours, so after an update people
    # could run a mix of old and new files. A per-build ?v= on every script/style/worker URL avoids that.
    build = a.version.lstrip("v") + "-" + (os.environ.get("GITHUB_SHA", "")[:7] or str(int(time.time())))
    h = re.sub(r'(<script src="|<link rel="stylesheet" href=")(?!https?:|//)([^"?]+\.(?:js|css))"',
               lambda m: f'{m.group(1)}{m.group(2)}?v={build}"', h)
    h = h.replace("<script>window.DESICAPS_WEB_VERSION", f"<script>window.DESICAPS_BUILD = {json.dumps(build)};</script>\n<script>window.DESICAPS_WEB_VERSION", 1)
    open(p, "w", encoding="utf-8").write(h)

    if a.wasm:
        os.makedirs(os.path.join(OUT, "whisper"), exist_ok=True)
        for f in os.listdir(a.wasm):
            if f.startswith("whisper."):
                shutil.copy2(os.path.join(a.wasm, f), os.path.join(OUT, "whisper", f))
    if a.models:
        for mid, fname in MODELS.items():
            src = os.path.join(a.models, fname)
            if os.path.exists(src):
                split_model(src, os.path.join(OUT, "models", mid))
            else:
                print("  (missing model)", fname)
    print("web app ->", OUT)


if __name__ == "__main__":
    main()
