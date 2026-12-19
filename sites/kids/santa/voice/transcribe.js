// Fallback for browsers without working Web Speech recognition. Load only
// public model files. Microphone samples stay on the device.
async function load() {
  const response = await fetch("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js", {
    integrity: "sha384-ypqDKlGaciPzMZFxk0iPx9blYGxbZIWTqZX7f6BuiicO9rTfnXfprLBev5KE5OfK",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  const url = URL.createObjectURL(await response.blob());
  const { env, pipeline } = await import(url).finally(() => URL.revokeObjectURL(url));
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  return pipeline("automatic-speech-recognition", "onnx-community/whisper-tiny.en", {
    dtype: "q8", device: "wasm", revision: "794207fec2761281fe63a23a94b7e9f53a4efbc1",
  });
}

load().then(recognize => {
  self.onmessage = async ({ data: { id, audio } }) => {
    try {
      const { text } = await recognize(audio, { max_new_tokens: 60 });
      self.postMessage({ id, text: text.trim() });
    } catch {
      self.postMessage({ id, error: true });
    }
  };
  self.postMessage({ ready: true });
}).catch(() => self.postMessage({ error: true }));
