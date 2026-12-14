// Run KittenTTS 2 Nano on-device. Only static assets leave the origin as
// requests. Neither the nickname nor the text to synthesize goes in a URL.
const modelBase = "https://huggingface.co/KittenML/kitten-tts-2-nano/resolve/0843ae614780b04e4260c91b601e374c4b81250d/";
const ortBase = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";

async function asset(url, hash) {
  const response = await fetch(url, {
    credentials: "omit", referrerPolicy: "no-referrer", cache: "force-cache",
    integrity: hash ? "sha384-" + hash : "",
  });
  if (!response.ok) throw Error("Voice asset unavailable");
  return response;
}

async function moduleURL(file, hash) {
  const js = await asset(ortBase + file, hash);
  return URL.createObjectURL(await js.blob());
}

async function init() {
  const [script, glue, wasm, weights, words, vocabulary, style] = await Promise.all([
    moduleURL("ort.wasm.min.mjs", "gnybD0DbcdbgochNJEKfs1JeM+0iPWzSESNavtMDLT/E34RAPtXngFE4AVdlcScw"),
    moduleURL("ort-wasm-simd-threaded.mjs", "LXMGGJ76ujT3yGw+OWQZVB6vBmJ7lqTO957Fh6ov3385aw3EncleBNFfYFAl3vXW"),
    asset(ortBase + "ort-wasm-simd-threaded.wasm", "Eu/XUdOA62yl+TueG792KtrQlAGAMW3g10sY4G3LBYyYZUtM126Z4Gr3ljTlXUGG").then(r => r.arrayBuffer()),
    asset(modelBase + "kitten_tts_2_nano_en.onnx", "QGISrrTwDKQ/d+uPUarBDXlOfrHxpGCCby+B1cfwFL6jR6eXqvAyWF5gYmrNEqEa").then(r => r.arrayBuffer()),
    asset(modelBase + "g2p/cmu_misaki_us.json", "o4bHHvD0eHrfAC7y6aGsxV1lbjFpgiAG/uHViJf324RNWZhdyPMRkI5etvwAwlaW").then(r => r.json()),
    asset("./vocab.json").then(r => r.json()),
    asset("./santa.bin").then(r => r.arrayBuffer()),
  ]);
  const wasmURL = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
  try {
    const ort = await import(script);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = { mjs: glue, wasm: wasmURL };
    const session = await ort.InferenceSession.create(new Uint8Array(weights));
    // Unstress short connecting words to match the prepared lines.
    Object.assign(words, {
      the: "ðə", to: "tə", for: "fɔɹ", should: "ʃʊd", our: "ˈaʊɹ", my: "mI",
      and: "ənd", your: "jɔɹ", you: "ju", what: "wʌt", i: "I", is: "ɪz",
      we: "wi", on: "ɑn", it: "ɪt", like: "lIk", of: "əv", are: "ɑɹ",
    });
    return { ort, session, words, vocabulary, style };
  } finally {
    URL.revokeObjectURL(wasmURL);
    URL.revokeObjectURL(script);
    URL.revokeObjectURL(glue);
  }
}

async function render({ ort, session, words, vocabulary, style }, text) {
  // The caller substitutes a friendly greeting for unfamiliar names.
  const plain = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("’", "'").replaceAll("-", " ");
  if (!/^[a-z ,.'!?]+$/.test(plain)) throw Error("Unknown pronunciation");
  const sounds = plain.replace(/[a-z']+/g, word => {
    if (!Object.hasOwn(words, word)) throw Error("Unknown word");
    return words[word];
  });
  const ids = [0, ...Array.from(sounds, c => vocabulary[c]).filter(Boolean), 10, 0];
  const row = Math.min(ids.length - 1, 255);
  const result = await session.run({
    input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
    style: new ort.Tensor("float32", new Float32Array(style, row * 256 * 4, 256), [1, 256]),
    speed: new ort.Tensor("float32", Float32Array.of(0.98), [1]),
  });
  const samples = result.waveform.data;
  let start = 0, end = samples.length;
  while (start < end && Math.abs(samples[start]) < 0.006) start++;
  while (end > start && Math.abs(samples[end - 1]) < 0.006) end--;
  if (end - start < 2400) throw Error("No speech");
  return samples.slice(Math.max(0, start - 900), end + 1400);
}

init().then(engine => {
  self.onmessage = async ({ data: { id, text } }) => {
    try {
      const samples = await render(engine, text);
      self.postMessage({ id, samples }, [samples.buffer]);
    } catch {
      self.postMessage({ id });
    }
  };
  self.postMessage({ ready: true });
}).catch(() => self.postMessage({ failed: true }));
