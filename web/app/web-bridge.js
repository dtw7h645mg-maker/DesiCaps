// DesiCaps in the browser: implements the same window.Android API the phone UI uses,
// with everything running locally in the browser (no uploads):
//   speech -> whisper.cpp compiled to WebAssembly (whisper-worker.js), models cached in Cache Storage
//   export -> WebCodecs decode + canvas compositing + WebCodecs encode + MP4 muxing (web-export.js)
(function () {
  "use strict";
  if (window.Android) return;
  document.documentElement.classList.add("web");

  const emit = o => setTimeout(() => window.__native && window.__native(JSON.stringify(o)), 0);
  const VERSION = window.DESICAPS_WEB_VERSION || "web";
  const CACHE = "desicaps-models-v1";

  // ---------------------------------------------------------------- speech models
  // Each model is split into ≤24 MB parts (the web host's per-file limit) listed in models/<id>/manifest.json.
  const ENGINES = {
    hinglish: { label: "Hinglish · Fast", note: "Writes Hindi speech in Roman letters. Good on most computers.",
                sizeMb: 80, dir: "models/hinglish", lang: "en", dtw: "base" },
    "hinglish-best": { label: "Hinglish · Best", note: "Most accurate (same as the PC app). Big download, slower — needs a strong PC.",
                sizeMb: 575, dir: "models/hinglish-best", lang: "en", dtw: "large-v3-turbo" },
  };
  const ready = {};
  async function manifest(id) {
    const e = ENGINES[id];
    if (!e.man) e.man = await fetch(e.dir + "/manifest.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error("model list missing"); return r.json(); });
    return e.man;
  }
  async function checkReady(id) {
    try {
      const m = await manifest(id), c = await caches.open(CACHE);
      for (const part of m.parts) if (!(await c.match(ENGINES[id].dir + "/" + part))) return (ready[id] = false);
      return (ready[id] = true);
    } catch (e) { return (ready[id] = false); }
  }
  Object.keys(ENGINES).forEach(checkReady);

  let dlAbort = null;
  async function download(id, onProgress) {
    const e = ENGINES[id], m = await manifest(id), c = await caches.open(CACHE);
    const ctl = new AbortController(); dlAbort = ctl;
    let got = 0;
    for (const part of m.parts) {
      const url = e.dir + "/" + part;
      const hit = await c.match(url);
      if (hit) { got += +(hit.headers.get("content-length") || 0) || m.partSize || 0; onProgress(Math.min(got, m.size), m.size); continue; }
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error("download failed (" + r.status + ")");
      const reader = r.body.getReader(), bufs = [];
      let n = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bufs.push(value); n += value.length;
        onProgress(Math.min(got + n, m.size), m.size);
      }
      const blob = new Blob(bufs);
      await c.put(url, new Response(blob, { headers: { "content-length": String(blob.size) } }));
      got += blob.size;
    }
    dlAbort = null;
    ready[id] = true;
  }

  // ---------------------------------------------------------------- whisper worker
  let worker = null, loadedId = null, jobCb = null;
  function getWorker() {
    if (worker) return worker;
    worker = new Worker("whisper-worker.js" + (window.DESICAPS_BUILD ? "?v=" + encodeURIComponent(window.DESICAPS_BUILD) : ""));
    worker.onmessage = ev => jobCb && jobCb(ev.data);
    worker.onerror = ev => {
      ev.preventDefault && ev.preventDefault();
      try { worker.terminate(); } catch (e) {}
      worker = null; loadedId = null;   // start fresh next time
      jobCb && jobCb({ type: "error", message: "The speech engine stopped unexpectedly. Reload the page and try again." });
    };
    return worker;
  }
  const call = (msg, onMsg) => new Promise((res, rej) => {
    jobCb = d => {
      if (d.type === "error") { jobCb = null; rej(new Error(d.message)); }
      else if (d.type === "done") { jobCb = null; res(d); }
      else onMsg && onMsg(d);
    };
    getWorker().postMessage(msg);
  });

  // ---------------------------------------------------------------- media
  const files = {};          // id -> { file, url, info }
  let picker = null;
  async function probe(file) {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata"; v.muted = true; v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("This browser can't open this video format. Try an MP4 or MOV.")); });
    const info = { width: v.videoWidth, height: v.videoHeight, duration: v.duration, fps: 30, codec: "" };
    try { Object.assign(info, await window.DCExport.probeMp4(file)); } catch (e) { /* not an mp4/mov: preview only */ }
    return { url, info };
  }
  async function decodeAudio16k(file, onProgress) {
    onProgress(0.02, "Reading audio");
    const buf = await file.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    let ac;
    try { ac = new Ctx({ sampleRate: 16000 }); } catch (e) { ac = new Ctx(); }
    let ab;
    try { ab = await ac.decodeAudioData(buf); }
    catch (e) { throw new Error("This video has no sound we can read — pick a video with speech in it."); }
    finally { ac.close && ac.close(); }
    let pcm;
    if (ab.sampleRate === 16000) {
      pcm = new Float32Array(ab.length);
      for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < d.length; i++) pcm[i] += d[i] / ab.numberOfChannels; }
    } else {   // resample with an offline context
      const off = new OfflineAudioContext(1, Math.ceil(ab.duration * 16000), 16000);
      const src = off.createBufferSource(); src.buffer = ab; src.connect(off.destination); src.start();
      pcm = (await off.startRendering()).getChannelData(0);
    }
    onProgress(0.08, "Reading audio");
    return pcm;
  }

  // ---------------------------------------------------------------- export state
  let frames = {}, exporting = null;

  function saveBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    return a.href;
  }

  window.Android = {
    platform: () => "web",
    version: () => VERSION,
    cpu: () => `${navigator.hardwareConcurrency || 4} CPU threads · in your browser`,
    engines: () => JSON.stringify(Object.fromEntries(Object.entries(ENGINES).map(([id, e]) =>
      [id, { label: e.label, note: e.note, sizeMb: e.sizeMb, ready: !!ready[id], builtIn: false }]))),
    hasVideo: f => !!files[f],
    mediaUrl: f => files[f] ? files[f].url : "",
    openUrl: url => window.open(url, "_blank", "noopener"),
    kvGet: null, kvSet: null,

    pickVideo() {
      if (!picker) {
        picker = document.createElement("input");
        picker.type = "file"; picker.accept = "video/*,.mp4,.mov,.m4v"; picker.style.display = "none";
        document.body.appendChild(picker);
        picker.onchange = async () => {
          const file = picker.files && picker.files[0]; picker.value = "";
          if (!file) return emit({ type: "pickCancelled" });
          emit({ type: "importing" });
          try {
            const { url, info } = await probe(file);
            const id = "v" + Date.now() + "_" + file.name.replace(/[^\w.-]+/g, "_");
            files[id] = { file, url, info };
            emit(Object.assign({ type: "picked", name: file.name.replace(/\.[^.]+$/, ""), file: id, url }, info));
          } catch (e) { emit({ type: "pickError", message: e.message }); }
        };
      }
      picker.click();
    },

    downloadModel(id) {
      download(id, (got, total) => emit({ type: "downloadProgress", id, got, total }))
        .then(() => emit({ type: "downloadDone", id }))
        .catch(e => emit({ type: "downloadError", id, message: e.name === "AbortError" ? "cancelled" : e.message }));
    },
    cancelDownload() { if (dlAbort) dlAbort.abort(); },
    async deleteModel(id) {
      try { const m = await manifest(id), c = await caches.open(CACHE); for (const p of m.parts) await c.delete(ENGINES[id].dir + "/" + p); } catch (e) {}
      ready[id] = false; if (loadedId === id) loadedId = null;
    },
    cancel() {
      if (dlAbort) dlAbort.abort();
      if (worker) worker.postMessage({ type: "abort" });
      if (exporting) exporting.cancel();
    },

    async transcribe(file, engineId, prompt, accurate) {
      const prog = (p, message) => emit({ type: "transcribeProgress", progress: p, message });
      const t0 = performance.now();
      try {
        const f = files[file];
        if (!f) throw new Error("Open the video again (the browser forgot it after a reload).");
        const id = ENGINES[engineId] ? engineId : "hinglish", e = ENGINES[id];
        if (!ready[id] && !(await checkReady(id))) {
          await download(id, (got, total) => prog(0.01 + 0.09 * got / total,
            `Downloading the speech model (one time) ${Math.round(got / 1048576)} / ${Math.round(total / 1048576)} MB`));
        }
        const pcm = await decodeAudio16k(f.file, prog);
        if (pcm.length < 16000 * 0.3) throw new Error("No speech found (the sound track is empty).");
        if (loadedId !== id) {
          prog(0.1, "Loading the speech model");
          const m = await manifest(id);
          await call({ type: "load", dir: e.dir, parts: m.parts, size: m.size, dtw: e.dtw, cache: CACHE },
            d => d.type === "loadProgress" && prog(0.1 + 0.04 * d.p, "Loading the speech model"));
          loadedId = id;
        }
        const res = await call({ type: "run", pcm, lang: e.lang, prompt: prompt || "", beam: accurate === false ? 1 : 5 },
          d => d.type === "progress" && prog(0.15 + 0.83 * d.p / 100, "Listening"));
        if (res.aborted) return emit({ type: "cancelled" });
        emit({ type: "transcribed", result: JSON.parse(res.json), seconds: pcm.length / 16000, ms: Math.round(performance.now() - t0) });
      } catch (err) {
        emit({ type: "transcribeError", message: err.message || String(err) });
      }
    },

    makePreview() { /* the browser plays the original file */ },
    beginExport() { frames = {}; },
    putFrame(id, x, y, url) {
      frames[id] = { x, y, url, bmp: null };
      return true;
    },
    async finishExport(file, planJson) {
      const f = files[file];
      if (!f) return emit({ type: "exportError", message: "Open the video again (the browser forgot it after a reload)." });
      const plan = JSON.parse(planJson);
      try {
        for (const fr of Object.values(frames)) fr.bmp = await createImageBitmap(await (await fetch(fr.url)).blob());
        exporting = window.DCExport.run(f.file, plan, frames, p => emit({ type: "exportProgress", progress: p }));
        const out = await exporting.promise;
        exporting = null;
        if (!out) return emit({ type: "cancelled" });
        const name = (plan.name || "DesiCaps").replace(/[^\w\- ]+/g, "") + "_captions.mp4";
        const uri = saveBlob(out.blob, name);
        emit({ type: "exported", uri, note: `Downloaded “${name}” — check your Downloads folder.${out.note ? " " + out.note : ""}` });
      } catch (err) {
        exporting = null;
        emit({ type: "exportError", message: err.message || String(err) });
      }
    },
    share: async uri => {
      try {
        const blob = await (await fetch(uri)).blob();
        const fl = new File([blob], "DesiCaps.mp4", { type: "video/mp4" });
        if (navigator.canShare && navigator.canShare({ files: [fl] })) return navigator.share({ files: [fl] });
      } catch (e) {}
      saveBlob(await (await fetch(uri)).blob(), "DesiCaps.mp4");
    },
    openVideo: uri => window.open(uri, "_blank"),
    shareText: text => saveBlob(new Blob([text], { type: "text/plain" }), "DesiCaps.txt"),
    saveText(name, text) {
      saveBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), name);
      emit({ type: "textSaved", where: "your Downloads folder" });
    },
  };
})();
