// Runs whisper.cpp (WebAssembly, multi-threaded) off the page's main thread.
// messages in:  {type:"load", dir, parts, size, dtw, cache} | {type:"run", pcm, lang, prompt, beam} | {type:"abort"}
// messages out: {type:"loadProgress", p} | {type:"progress", p} | {type:"done", ...} | {type:"error", message}
"use strict";
// self.location.search carries the build id (?v=...) so a new release never mixes with cached old files
const WHISPER_JS = new URL("whisper/whisper.js" + self.location.search, self.location.href).href;
importScripts(WHISPER_JS);

let M = null, abortReq = false;
// mainScriptUrlOrBlob: inside a worker emscripten can't find its own URL, so the helper threads
// it starts would load "undefined" — tell it where whisper.js lives.
const ready = createWhisper({
  locateFile: f => new URL("whisper/" + f + self.location.search, self.location.href).href,
  mainScriptUrlOrBlob: WHISPER_JS,
}).then(m => (M = m));
const post = o => self.postMessage(o);

async function load(msg) {
  await ready;
  const c = await caches.open(msg.cache);
  const ptr = M._malloc(msg.size);
  if (!ptr) throw new Error("Not enough memory for this model — close other tabs or use Hinglish · Fast.");
  let off = 0;
  try {
    for (let i = 0; i < msg.parts.length; i++) {
      const url = msg.dir + "/" + msg.parts[i];
      let r = await c.match(url);
      if (!r) r = await fetch(url);
      if (!r.ok) throw new Error("model part missing: " + msg.parts[i]);
      const b = new Uint8Array(await r.arrayBuffer());
      M.HEAPU8.set(b, ptr + off); off += b.length;
      post({ type: "loadProgress", p: (i + 1) / msg.parts.length * 0.8 });
    }
    const ok = M.ccall("dc_init", "number", ["number", "number", "string"], [ptr, off, msg.dtw || ""]);
    if (!ok) throw new Error("The speech model could not be loaded (file damaged?). Delete it in Speech model and download again.");
  } finally {
    M._free(ptr);
  }
  post({ type: "done" });
}

async function run(msg) {
  await ready;
  abortReq = false;
  const pcm = msg.pcm, n = pcm.length;
  const ptr = M._malloc(n * 4);
  if (!ptr) throw new Error("Not enough memory for this video's audio.");
  M.HEAPF32.set(pcm, ptr >> 2);
  const threads = Math.max(1, Math.min(8, (self.navigator.hardwareConcurrency || 4) - 1));
  const started = M.ccall("dc_start", "number", ["number", "number", "string", "string", "number", "number"],
    [ptr, n, msg.lang || "en", msg.prompt || "", msg.beam || 1, threads]);
  M._free(ptr);   // dc_start copied the audio
  if (!started) throw new Error("The speech engine is busy — try again in a moment.");
  for (;;) {
    await new Promise(r => setTimeout(r, 400));
    const st = M._dc_state();
    post({ type: "progress", p: M._dc_progress() });
    if (st === 1) return post({ type: "done", json: M.UTF8ToString(M._dc_result()) });
    if (st === 2) {
      if (abortReq) return post({ type: "done", aborted: true });
      throw new Error("Speech recognition failed on this video. Try again, or switch Best accuracy off.");
    }
  }
}

self.onmessage = ev => {
  const msg = ev.data;
  if (msg.type === "abort") { abortReq = true; if (M) M._dc_abort(); return; }
  const job = msg.type === "load" ? load(msg) : msg.type === "run" ? run(msg) : null;
  if (job) job.catch(e => post({ type: "error", message: e.message || String(e) }));
};
