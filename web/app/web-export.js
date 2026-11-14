// Browser export: MP4/MOV in -> captions burned in -> MP4 out, all inside the browser.
//   demux: mp4box.js · decode/encode: WebCodecs (GPU when available) · mux: mp4-muxer
//   The audio track is copied as-is (no quality loss).
(function () {
  "use strict";
  const DS = () => (window.MP4Box && MP4Box.DataStream) || window.DataStream;

  // read the whole file through mp4box; keeps compressed samples in memory (fine for Reels / Shorts)
  function demux(file, wantSamples, onReadProgress) {
    return new Promise((resolve, reject) => {
      const mp4 = MP4Box.createFile();
      let info = null;
      const samples = {};
      mp4.onError = e => reject(new Error("Couldn't read this video (" + e + "). Try an MP4 or MOV file."));
      mp4.onReady = i => {
        info = i;
        if (!wantSamples) return;
        for (const t of i.tracks) {
          if (t.type !== "video" && t.type !== "audio") continue;
          samples[t.id] = [];
          mp4.setExtractionOptions(t.id, null, { nbSamples: 500 });
        }
        mp4.start();
      };
      mp4.onSamples = (id, user, list) => {
        for (const s of list) samples[id].push({ data: s.data, cts: s.cts, dts: s.dts, duration: s.duration, sync: s.is_sync, timescale: s.timescale });
        mp4.releaseUsedSamples(id, list[list.length - 1].number + 1);
      };
      (async () => {
        const CH = 8 << 20;
        let off = 0;
        while (off < file.size) {
          const buf = await file.slice(off, off + CH).arrayBuffer();
          buf.fileStart = off;
          off += buf.byteLength;
          mp4.appendBuffer(buf);
          onReadProgress && onReadProgress(off / file.size);
          if (!wantSamples && info) break;
        }
        mp4.flush();
        if (!info) return reject(new Error("This file has no MP4/MOV structure the browser can read."));
        resolve({ mp4, info, samples });
      })().catch(reject);
    });
  }

  const rotationOf = track => {
    const m = track.matrix;
    if (!m) return 0;
    const deg = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI);
    return ((deg % 360) + 360) % 360;
  };

  async function probeMp4(file) {
    const { info } = await demux(file, false);
    const v = info.videoTracks[0];
    if (!v) throw new Error("no video track");
    const rot = rotationOf(v), w = v.track_width || v.video.width, h = v.track_height || v.video.height;
    const dur = v.movie_duration / (info.timescale || 1) || v.duration / v.timescale;
    const fps = v.nb_samples && v.duration ? v.nb_samples / (v.duration / v.timescale) : 30;
    return {
      width: rot % 180 ? h : w, height: rot % 180 ? w : h, duration: dur, fps: Math.round(fps * 100) / 100,
      codec: v.codec, hdr: /^(hvc1|hev1)\.2/.test(v.codec || ""), rotation: rot,
    };
  }

  function boxDescription(trak) {
    const e = trak.mdia.minf.stbl.stsd.entries[0];
    const box = e.avcC || e.hvcC || e.vpcC || e.av1C;
    if (!box) return undefined;
    const D = DS(), s = new D(undefined, 0, D.BIG_ENDIAN);
    box.write(s);
    return new Uint8Array(s.buffer, 8);   // skip the box header
  }
  function audioSpecificConfig(trak) {
    try {
      const e = trak.mdia.minf.stbl.stsd.entries[0];
      const d = e.esds.esd.descs[0].descs[0];
      return d && d.data ? new Uint8Array(d.data) : undefined;
    } catch (err) { return undefined; }
  }

  function h264Codec(w, h, fps) {
    const px = w * h, rate = px * fps;
    if (px <= 1920 * 1088 && rate <= 1920 * 1088 * 30) return "avc1.640028";   // 4.0
    if (px <= 2048 * 1088 && rate <= 2048 * 1088 * 60) return "avc1.64002a";   // 4.2
    if (rate <= 4096 * 2304 * 30) return "avc1.640033";                        // 5.1
    return "avc1.640034";                                                       // 5.2
  }

  async function pickEncoder(OW, OH, fps, bitrate, wantHevc) {
    const base = { width: OW, height: OH, bitrate, framerate: fps, latencyMode: "quality" };
    const tries = [];
    if (wantHevc) tries.push({ ...base, codec: "hvc1.1.6.L153.B0", hevc: { format: "hevc" }, kind: "hevc" });
    tries.push({ ...base, codec: h264Codec(OW, OH, fps), avc: { format: "avc" }, kind: "avc" });
    tries.push({ ...base, codec: "avc1.640034", avc: { format: "avc" }, kind: "avc" });
    // last resort for browsers without an H.264 encoder: VP9 / AV1 in MP4 (plays in Chrome, Android, YouTube)
    tries.push({ ...base, codec: "vp09.00.40.08", kind: "vp9" });
    tries.push({ ...base, codec: "av01.0.08M.08", kind: "av1" });
    for (const t of tries) {
      const { kind, ...cfg } = t;
      for (const hw of ["prefer-hardware", "no-preference"]) {
        try {
          const r = await VideoEncoder.isConfigSupported({ ...cfg, hardwareAcceleration: hw });
          if (r.supported) return { config: { ...cfg, hardwareAcceleration: hw }, kind };
        } catch (e) {}
      }
    }
    throw new Error(`This browser can't encode ${OW}×${OH} video. Try Full HD or a newer Chrome / Edge.`);
  }

  function run(file, plan, frames, onProgress) {
    let cancelled = false, decoder = null, encoder = null;
    const promise = (async () => {
      if (!("VideoEncoder" in window) || !("VideoDecoder" in window))
        throw new Error("Exporting needs Chrome or Edge (version 94 or newer) on a computer or Android.");
      onProgress(0.01);
      const { mp4, info, samples } = await demux(file, true, p => onProgress(0.08 * p));
      const vt = info.videoTracks[0], at = info.audioTracks[0];
      if (!vt) throw new Error("This file has no video track.");
      const vs = samples[vt.id] || [];
      if (!vs.length) throw new Error("Couldn't read the video frames.");
      const rot = rotationOf(vt);
      const OW = plan.width, OH = plan.height;
      const fps = Math.max(1, Math.min(60, plan.fps || 30)), srcFps = plan.srcFps || fps;
      const bpp = ({ standard: 0.12, max: 0.35 }[plan.quality] || 0.2) * (plan.codec === "hevc" ? 0.6 : 1);
      const bitrate = Math.round(Math.min(120e6, Math.max(3e6, OW * OH * Math.min(60, fps) * bpp)));
      const enc = await pickEncoder(OW, OH, fps, bitrate, plan.codec === "hevc");

      // audio: copy AAC samples straight through
      let audio = null;
      if (at && /^mp4a/.test(at.codec) && (samples[at.id] || []).length) {
        audio = { track: at, list: samples[at.id], asc: audioSpecificConfig(mp4.getTrackById(at.id)) };
      }
      const muxer = new Mp4Muxer.Muxer({
        target: new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: enc.kind, width: OW, height: OH, frameRate: fps },
        audio: audio ? { codec: "aac", numberOfChannels: at.audio.channel_count, sampleRate: at.audio.sample_rate } : undefined,
        fastStart: "in-memory",
        firstTimestampBehavior: "offset",
      });

      let encErr = null;
      encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { encErr = e; } });
      encoder.configure(enc.config);

      // compositing canvases
      const cv = new OffscreenCanvas(OW, OH), ctx = cv.getContext("2d");
      const lay = new OffscreenCanvas(OW, OH), lctx = lay.getContext("2d");
      const times = plan.times || [], ids = plan.ids || [], masks = plan.masks || null;
      const lookup = us => {
        let lo = 0, hi = times.length - 1, idx = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= us) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
        return idx;
      };
      const drawSource = (c, frame) => {
        c.save();
        if (rot === 90) { c.translate(OW, 0); c.rotate(Math.PI / 2); c.drawImage(frame, 0, 0, OH, OW); }
        else if (rot === 270) { c.translate(0, OH); c.rotate(-Math.PI / 2); c.drawImage(frame, 0, 0, OH, OW); }
        else if (rot === 180) { c.translate(OW, OH); c.rotate(Math.PI); c.drawImage(frame, 0, 0, OW, OH); }
        else c.drawImage(frame, 0, 0, OW, OH);
        c.restore();
      };

      const first = vs.reduce((m, s) => Math.min(m, s.cts), Infinity);
      const step = 1e6 / fps;
      let nextKeep = 0, done = 0, kept = 0, decErr = null;
      const total = vs.length;
      decoder = new VideoDecoder({
        output: frame => {
          try {
            const t = frame.timestamp;   // µs from the first frame
            if (fps < srcFps - 0.5 && t + 500 < nextKeep) { frame.close(); return; }
            nextKeep = (Math.floor(t / step) + 1) * step;
            drawSource(ctx, frame);
            const idx = lookup(t);
            if (idx >= 0) {
              const mid = masks ? masks[idx] : -1;
              const m = mid >= 0 ? frames[mid] : null;
              if (m && m.bmp) {   // negative text: inverted video inside the text
                lctx.globalCompositeOperation = "source-over"; lctx.clearRect(0, 0, OW, OH);
                drawSource(lctx, frame);
                lctx.globalCompositeOperation = "difference"; lctx.fillStyle = "#fff"; lctx.fillRect(0, 0, OW, OH);
                lctx.globalCompositeOperation = "destination-in"; lctx.drawImage(m.bmp, m.x, m.y);
                ctx.drawImage(lay, 0, 0);
              }
              const c = ids[idx] >= 0 ? frames[ids[idx]] : null;
              if (c && c.bmp) ctx.drawImage(c.bmp, c.x, c.y);
            }
            const out = new VideoFrame(cv, { timestamp: t, duration: Math.round(step) });
            encoder.encode(out, { keyFrame: kept % Math.max(1, Math.round(fps * 2)) === 0 });
            out.close(); kept++;
          } catch (e) { decErr = e; }
          frame.close();
          done++;
          if (done % 5 === 0) onProgress(0.1 + 0.85 * done / total);
        },
        error: e => { decErr = e; },
      });
      const dcfg = { codec: vt.codec, codedWidth: vt.video.width, codedHeight: vt.video.height,
                     description: boxDescription(mp4.getTrackById(vt.id)) };
      const ds = await VideoDecoder.isConfigSupported(dcfg).catch(() => ({ supported: false }));
      if (!ds.supported) throw new Error(`This browser can't decode this video (${vt.codec}). iPhone HEVC videos need Chrome/Edge on Windows 10/11 or a Mac.`);
      decoder.configure(dcfg);

      const wait = () => new Promise(r => setTimeout(r, 4));
      for (const s of vs) {
        if (cancelled) break;
        if (decErr || encErr) throw decErr || encErr;
        while (decoder.decodeQueueSize > 6 || encoder.encodeQueueSize > 6) { await wait(); if (cancelled) break; }
        decoder.decode(new EncodedVideoChunk({
          type: s.sync ? "key" : "delta",
          timestamp: Math.round((s.cts - first) * 1e6 / s.timescale),
          duration: Math.round(s.duration * 1e6 / s.timescale),
          data: s.data,
        }));
      }
      if (cancelled) return null;
      await decoder.flush();
      await encoder.flush();
      if (decErr || encErr) throw decErr || encErr;

      if (audio) {
        const a0 = audio.list.reduce((m, s) => Math.min(m, s.cts), Infinity);
        audio.list.forEach((s, i) => {
          muxer.addAudioChunkRaw(new Uint8Array(s.data), "key",
            Math.round((s.cts - a0) * 1e6 / s.timescale), Math.round(s.duration * 1e6 / s.timescale),
            i === 0 ? { decoderConfig: { codec: "mp4a.40.2", sampleRate: at.audio.sample_rate,
                                         numberOfChannels: at.audio.channel_count, description: audio.asc } } : undefined);
        });
      }
      muxer.finalize();
      onProgress(1);
      const note = at && !audio ? "(This video's sound format couldn't be copied, so the export is silent.)" : "";
      return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), note };
    })().finally(() => {
      try { decoder && decoder.state !== "closed" && decoder.close(); } catch (e) {}
      try { encoder && encoder.state !== "closed" && encoder.close(); } catch (e) {}
    });
    return { promise, cancel() { cancelled = true; } };
  }

  window.DCExport = { probeMp4, run };
})();
