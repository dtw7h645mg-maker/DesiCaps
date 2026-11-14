// DesiCaps web: whisper.cpp compiled to WebAssembly (runs inside a Web Worker).
// Same JSON as the phone apps (transcription[].tokens[] with offsets + t_dtw).
// API (C, called with Module.ccall):
//   dc_init(buf, size, preset)      -> 1 ok / 0 failed   (model bytes already copied into wasm memory)
//   dc_start(pcm, n, lang, prompt, beam, threads) -> starts a background thread
//   dc_progress() -> 0..100, dc_state() -> 0 running, 1 done, 2 failed, dc_result() -> JSON, dc_abort()
#include <string>
#include <vector>
#include <cstring>
#include <cstdio>
#include <thread>
#include <atomic>
#include <emscripten.h>
#include "whisper.h"

static std::atomic<bool> g_abort(false);
static std::atomic<int> g_progress(0);
static std::atomic<int> g_state(1);
static std::string g_result;
static whisper_context *g_ctx = nullptr;

static whisper_alignment_heads_preset preset_from(const std::string &s) {
    if (s == "base") return WHISPER_AHEADS_BASE;
    if (s == "small") return WHISPER_AHEADS_SMALL;
    if (s == "medium") return WHISPER_AHEADS_MEDIUM;
    if (s == "large-v3") return WHISPER_AHEADS_LARGE_V3;
    if (s == "large-v3-turbo") return WHISPER_AHEADS_LARGE_V3_TURBO;
    return WHISPER_AHEADS_NONE;
}

// length of the longest prefix of s that is complete UTF-8
static size_t valid_utf8_prefix(const std::string &s) {
    size_t i = 0, n = s.size(), ok = 0;
    while (i < n) {
        unsigned char c = (unsigned char) s[i];
        size_t len = c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : (c >> 3) == 0x1E ? 4 : 0;
        if (len == 0) { i++; ok = i; continue; }          // stray byte: skip it
        if (i + len > n) break;                             // incomplete sequence at the end
        bool good = true;
        for (size_t k = 1; k < len; k++) if ((((unsigned char) s[i + k]) >> 6) != 0x2) { good = false; break; }
        if (!good) { i++; ok = i; continue; }
        i += len; ok = i;
    }
    return ok;
}

static void json_escape(std::string &out, const std::string &s) {
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); out += b; }
                else out += (char) c;
        }
    }
}

// keep only well-formed UTF-8 (drops stray bytes that can't be completed)
static std::string clean_utf8(const std::string &s) {
    std::string out;
    size_t i = 0, n = s.size();
    while (i < n) {
        unsigned char c = (unsigned char) s[i];
        size_t len = c < 0x80 ? 1 : (c >> 5) == 0x6 ? 2 : (c >> 4) == 0xE ? 3 : (c >> 3) == 0x1E ? 4 : 0;
        bool good = len > 0 && i + len <= n;
        for (size_t k = 1; good && k < len; k++) if ((((unsigned char) s[i + k]) >> 6) != 0x2) good = false;
        if (good) { out.append(s, i, len); i += len; } else i++;
    }
    return out;
}


static void progress_cb(struct whisper_context *, struct whisper_state *, int progress, void *) { g_progress = progress; }
static bool abort_cb(void *) { return g_abort.load(); }

static std::string to_json(whisper_context *ctx) {
    const whisper_token eot = whisper_token_eot(ctx);
    std::string js = "{\"transcription\":[";
    int nseg = whisper_full_n_segments(ctx);
    for (int i = 0; i < nseg; i++) {
        if (i) js += ",";
        long long s0 = whisper_full_get_segment_t0(ctx, i) * 10, s1 = whisper_full_get_segment_t1(ctx, i) * 10;
        js += "{\"offsets\":{\"from\":" + std::to_string(s0) + ",\"to\":" + std::to_string(s1) + "},\"tokens\":[";
        int nt = whisper_full_n_tokens(ctx, i);
        std::string pending;
        bool first = true;
        for (int j = 0; j < nt; j++) {
            whisper_token_data td = whisper_full_get_token_data(ctx, i, j);
            if (td.id >= eot) continue;                 // timestamps & special tokens
            const char *tx = whisper_full_get_token_text(ctx, i, j);
            std::string s = pending + (tx ? tx : "");
            size_t ok = valid_utf8_prefix(s);
            std::string text = s.substr(0, ok);
            pending = s.substr(ok);
            if (text.empty()) continue;                  // wait for the rest of the character
            if (!first) js += ",";
            first = false;
            js += "{\"text\":\"";
            json_escape(js, clean_utf8(text));
            js += "\",\"offsets\":{\"from\":" + std::to_string((long long) td.t0 * 10) +
                  ",\"to\":" + std::to_string((long long) td.t1 * 10) + "},\"t_dtw\":" +
                  std::to_string((long long) td.t_dtw) + ",\"p\":" + std::to_string(td.p) + "}";
        }
        js += "]}";
    }
    js += "]}";

    return js;
}

extern "C" {

EMSCRIPTEN_KEEPALIVE int dc_init(void *buf, int size, const char *preset) {
    if (g_ctx) { whisper_free(g_ctx); g_ctx = nullptr; }
    whisper_context_params cp = whisper_context_default_params();
    cp.use_gpu = false;
    cp.flash_attn = false;
    whisper_alignment_heads_preset ap = preset_from(preset ? preset : "");
    if (ap != WHISPER_AHEADS_NONE) { cp.dtw_token_timestamps = true; cp.dtw_aheads_preset = ap; }
    g_ctx = whisper_init_from_buffer_with_params(buf, (size_t) size, cp);
    if (!g_ctx && ap != WHISPER_AHEADS_NONE) {
        cp.dtw_token_timestamps = false; cp.dtw_aheads_preset = WHISPER_AHEADS_NONE;
        g_ctx = whisper_init_from_buffer_with_params(buf, (size_t) size, cp);
    }
    return g_ctx ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE int dc_start(const float *pcm, int n, const char *lang, const char *prompt, int beam, int threads) {
    if (!g_ctx || g_state == 0) return 0;
    std::vector<float> audio(pcm, pcm + n);
    std::string lang_s = lang ? lang : "en", prompt_s = prompt ? prompt : "";
    g_abort = false; g_progress = 0; g_state = 0; g_result.clear();
    std::thread([audio = std::move(audio), lang_s, prompt_s, beam, threads]() {
        whisper_full_params p = whisper_full_default_params(beam > 1 ? WHISPER_SAMPLING_BEAM_SEARCH : WHISPER_SAMPLING_GREEDY);
        if (beam > 1) { p.beam_search.beam_size = beam; p.greedy.best_of = beam; }
        p.n_threads = threads > 0 ? threads : 4;
        p.language = lang_s.c_str();
        p.translate = false;
        p.no_context = true;
        p.token_timestamps = true;
        p.suppress_nst = true;
        p.print_progress = false; p.print_realtime = false; p.print_timestamps = false; p.print_special = false;
        p.progress_callback = progress_cb;
        p.abort_callback = abort_cb;
        if (!prompt_s.empty()) p.initial_prompt = prompt_s.c_str();
        int rc = whisper_full(g_ctx, p, audio.data(), (int) audio.size());
        if (rc == 0 && !g_abort) { g_result = to_json(g_ctx); g_progress = 100; g_state = 1; }
        else g_state = 2;
    }).detach();
    return 1;
}

EMSCRIPTEN_KEEPALIVE int dc_progress() { return g_progress.load(); }
EMSCRIPTEN_KEEPALIVE int dc_state() { return g_state.load(); }
EMSCRIPTEN_KEEPALIVE const char *dc_result() { return g_result.c_str(); }
EMSCRIPTEN_KEEPALIVE void dc_abort() { g_abort = true; }
EMSCRIPTEN_KEEPALIVE const char *dc_info() { return whisper_print_system_info(); }

}
