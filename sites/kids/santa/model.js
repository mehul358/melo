import { prompts, checkedReply } from "./conversation.js";

// No hosted inference. Only fetch the large model after a grown-up opts in.
// Version-pin both the runtime and the quantized weights. Browser Cache Storage
// is scoped to this site and contains static files, never prompts or replies.
const runtime = "https://cdn.jsdelivr.net/npm/@wllama/wllama@2.3.7/esm/";
const weights = "https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/41ba88dbac95fed2528c92514c131d73eb5a174b/Qwen2.5-0.5B-Instruct-Q4_0.gguf";
const cacheName = "melo-santa-qwen-v1";
const options = { expectedOutputs: [{ type: "text", languages: ["en"] }] };

async function loadFile(cache, url, integrity, download, signal, progress) {
  const stored = await cache.match(url);
  if (stored) return stored.blob();
  if (!download) throw new Error("Model is no longer cached");
  const response = await fetch(url, { signal, integrity, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Download failed");
  let bytes = 0;
  const measured = response.body.pipeThrough(new TransformStream({
    transform(chunk, out) {
      bytes += chunk.length;
      progress?.(Math.min(99, Math.round(bytes / 352972352 * 100)));
      out.enqueue(chunk);
    },
  }));
  const file = await new Response(measured, { headers: response.headers }).blob();
  if (url === weights && file.size !== 352972352) throw new Error("Incomplete download");
  await cache.put(url, new Response(file));
  return file;
}

async function loadQwen(download, signal, progress) {
  const cache = await caches.open(cacheName);
  const js = await loadFile(cache, runtime + "index.js",
    "sha384-U1pgPytbOtin+iY7IVTpmstPKwc//TDMzaSO0ZDEp/HmpVwtF0f1DItMaHeevo4T", download, signal);
  const wasm = await loadFile(cache, runtime + "single-thread/wllama.wasm",
    "sha384-lTFTQBnNESuGBGlLKgvQwMjIOfLze+rkddHsbPjPCgMqcvX/bsrH3yqVnzru6rJp", download, signal);
  const model = await loadFile(cache, weights, "", download, signal, progress);
  progress(100);
  signal.throwIfAborted();
  const jsURL = URL.createObjectURL(js);
  const wasmURL = URL.createObjectURL(wasm);
  let engine;
  try {
    const { Wllama } = await import(jsURL);
    const quiet = () => {};
    engine = new Wllama({ "single-thread/wllama.wasm": wasmURL }, {
      suppressNativeLog: true,
      logger: { debug: quiet, log: quiet, warn: quiet, error: quiet },
    });
    await engine.loadModel([model], { n_ctx: 1024, n_threads: 1 });
    // Cache the static instruction prefix while the child dials.
    await warm(engine, [], signal);
    signal.throwIfAborted();
    return engine;
  } catch (error) {
    await engine?.exit().catch(() => {});
    throw error;
  } finally {
    URL.revokeObjectURL(jsURL);
    URL.revokeObjectURL(wasmURL);
  }
}

// Prepare the next request while the child hears Santa. The cached prefix
// must contain the actual spoken reply, including any local follow-up.
async function warm(engine, history, signal) {
  const prompt = await engine.formatChat(prompts(history), false);
  if (!signal.aborted) await engine.createCompletion(prompt, {
    useCache: true, nPredict: 0, abortSignal: signal,
  });
}

export class LocalModel {
  constructor(update) {
    this.update = update;
    this.progress = 0;
    this.mode = "story";
    this.canDownload = !!(window.caches && window.WebAssembly && window.TransformStream);
  }

  async init(preference) {
    if (preference === "qwen") return this.start("qwen", false);
    try {
      this.native = await window.LanguageModel?.availability(options);
    } catch { /* No built-in model here. */ }
    if (this.mode === "story" && preference !== "story" && this.native === "available") {
      this.mode = "native";
    }
    this.update();
  }

  async start(kind, download = true) {
    this.setup?.abort();
    const controller = new AbortController();
    this.setup = controller;
    this.mode = "loading";
    this.progress = 0;
    this.update();
    const progress = value => {
      if (controller.signal.aborted || this.progress === value) return;
      this.progress = value;
      this.update();
    };
    try {
      if (kind === "native") {
        const session = await window.LanguageModel.create({
          ...options, signal: controller.signal,
          monitor: m => m.addEventListener("downloadprogress", e => progress(Math.round(e.loaded * 100))),
        });
        session.destroy();
        this.native = "available";
      } else {
        this.engine = await loadQwen(download, controller.signal, progress);
      }
      if (controller.signal.aborted) return;
      this.mode = kind;
    } catch {
      if (controller.signal.aborted) return;
      this.mode = "failed";
      this.native = "unavailable";
    }
    this.update();
  }

  async disable() {
    this.setup?.abort();
    this.active?.abort();
    this.mode = "story";
    const previous = this.engine;
    this.engine = null;
    this.update();
    await previous?.exit().catch(() => {});
    await window.caches?.delete(cacheName).catch(() => {});
  }

  get ready() {
    return this.mode === "native" || this.mode === "qwen";
  }

  prepare(history, signal) {
    if (this.mode !== "qwen" || this.active || this.warming || signal.aborted) return;
    const engine = this.engine;
    this.warming = warm(engine, history, signal)
      .catch(() => {}) // A cold request can still run normally.
      .finally(() => {
        this.warming = null;
        if (signal.aborted && engine === this.engine) this.clear();
      });
  }

  async respond(history, signal, prefix = "") {
    this.reason = !this.ready ? this.mode : this.active ? "busy" : "";
    if (!this.ready || this.active || signal.aborted) return "";
    const controller = new AbortController();
    this.active = controller;
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => {
      this.reason = "slow";
      abort();
    }, 12000);
    // WASM can take time to notice an abort during prompt processing. Never
    // run two generations on one engine or lose the whole cache on timeout.
    let complete = "";
    const stopped = new Promise(resolve => {
      controller.signal.addEventListener("abort", () => resolve(signal.aborted ? "" : complete), { once: true });
    });
    const generation = this.generate(prompts(history), controller.signal, prefix, text => {
      complete = checkedReply(text);
    })
      .then(raw => {
        if (controller.signal.aborted) return "";
        const reply = checkedReply(raw);
        if (!reply) this.reason = "screened";
        return reply;
      })
      .catch(() => {
        if (!controller.signal.aborted) this.reason = "failed";
        return "";
      })
      .finally(() => {
        this.active = null;
        if (signal.aborted) this.clear();
      });
    try {
      return await Promise.race([generation, stopped]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }

  async generate(messages, signal, prefix, onSentence) {
    if (this.mode === "native") {
      if (prefix) messages[0].content += ' Begin with "' + prefix + '".';
      const session = await window.LanguageModel.create({
        ...options, signal, initialPrompts: messages.slice(0, -1),
      });
      try {
        return await session.prompt(messages.at(-1).content, { signal });
      } finally {
        session.destroy();
      }
    }
    await this.warming;
    signal.throwIfAborted();
    // Complete a short, trusted sentence opening. This anchors small models
    // on the current subject without rewriting the child's actual words.
    const prompt = await this.engine.formatChat(messages, true);
    signal.throwIfAborted();
    const continuation = await this.engine.createCompletion(prompt + prefix, {
      useCache: true, nPredict: 34, abortSignal: signal,
      sampling: { temp: 0.48, top_k: 20, top_p: 0.9 },
      onNewToken(token, piece, text, stop) {
        if (!/[.!?]$/.test(text)) return;
        const sentence = prefix + text;
        onSentence(sentence);
        if (sentence.length > 14 || text.endsWith("?")) stop.abortSignal();
      },
    });
    return prefix + continuation;
  }

  clear() {
    if (!this.active && !this.warming) this.engine?.kvClear().catch(() => {});
  }
}
