import { startAudio } from "./audio-context.js";

const denied = "Ask a grown-up to allow microphone access in the browser, then try again.";
const unavailable = "The microphone isn’t available. Check your device’s microphone and browser settings.";
const failed = "Voice input couldn’t start. Check your connection or try a different browser.";
let Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;

function browserSpeech(signal, status) {
  return new Promise((resolve, reject) => {
    const mic = new Recognizer();
    let transcript = "";
    let timer, ending = false, stopping = false;
    function finish(error) {
      if (ending) return;
      ending = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      try { mic.abort(); } catch { /* Already stopped. */ }
      if (error) reject(error);
      else resolve(transcript);
    }
    const abort = () => finish(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    mic.lang = "en-US";
    mic.continuous = false;
    mic.interimResults = true;
    // Prefer the engine's native end-of-speech decision. If only interim
    // words arrive, allow a pause and ask for a final result before sending.
    function endSpeech() {
      if (ending || stopping) return;
      stopping = true;
      clearTimeout(timer);
      timer = setTimeout(finish, 1400);
      try { mic.stop(); } catch { finish(); }
    }
    // Some embedded browsers expose recognition but never start its service.
    timer = setTimeout(() => finish(new Error(failed)), 4000);
    mic.onstart = () => {
      if (ending) return;
      clearTimeout(timer);
      status("listening");
      timer = setTimeout(endSpeech, 12000);
    };
    mic.onspeechend = endSpeech;
    mic.onresult = event => {
      if (ending) return;
      const results = Array.from(event.results);
      transcript = results.map(result => result[0].transcript.trim()).join(" ").trim();
      if (results.every(result => result.isFinal !== false)) finish();
      else if (!stopping) {
        clearTimeout(timer);
        timer = setTimeout(endSpeech, 1350);
      }
    };
    mic.onerror = event => {
      if (event.error === "no-speech") finish();
      else if (event.error === "not-allowed") finish(new Error(denied));
      else if (event.error === "audio-capture") finish(new Error(unavailable));
      else finish(new Error(failed));
    };
    mic.onend = () => finish();
    try { mic.start(); } catch { finish(new Error(failed)); }
  });
}

let decoder;
let id = 0;
// Load only the decoder while the phone rings. Opening the microphone
// waits until the end of Santa's turn.
export async function prepareListening() {
  if (Recognizer || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) return;
  try { await getDecoder(); }
  catch { /* The first turn will retry and report an error if needed. */ }
}

function getDecoder() {
  if (decoder) return decoder;
  const worker = new Worker(new URL("./transcribe.js", import.meta.url), { type: "module" });
  decoder = new Promise((resolve, reject) => {
    const timeout = setTimeout(fail, 90000);
    function fail() {
      clearTimeout(timeout);
      worker.terminate();
      decoder = null;
      reject(new Error(failed));
    }
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (!data.ready) return fail();
      clearTimeout(timeout);
      resolve(worker);
    };
  });
  return decoder;
}

async function capture(signal, status) {
  const context = new AudioContext();
  let stream;
  const close = () => {
    stream?.getTracks().forEach(track => track.stop());
    if (context.state !== "closed") context.close().catch(() => {});
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    status("permission");
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    signal.throwIfAborted();
    await context.audioWorklet.addModule(new URL("./detect.js", import.meta.url));
    signal.throwIfAborted();
    await startAudio(context);
    signal.throwIfAborted();
    const input = context.createMediaStreamSource(stream);
    const detector = new AudioWorkletNode(context, "utterance");
    const sampleRate = context.sampleRate;
    status("listening");
    const samples = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(unavailable)), 17000);
      signal.addEventListener("abort", () => {
        clearTimeout(timeout);
        reject(signal.reason);
      }, { once: true });
      detector.port.onmessage = ({ data }) => {
        clearTimeout(timeout);
        resolve(data);
      };
      // The processor writes no output, so the child won't hear an echo.
      input.connect(detector).connect(context.destination);
    });
    return { sampleRate, samples };
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new Error(error.name === "NotAllowedError" ? denied : unavailable);
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}

async function localSpeech(signal, status) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error(unavailable);
  status("loading");
  const worker = await getDecoder();
  signal.throwIfAborted();
  const { samples, sampleRate } = await capture(signal, status);
  if (!samples.length) return "";
  status("thinking");
  const output = new OfflineAudioContext(1, Math.ceil(samples.length * 16000 / sampleRate), 16000);
  const source = output.createBufferSource();
  source.buffer = output.createBuffer(1, samples.length, sampleRate);
  source.buffer.copyToChannel(samples, 0);
  source.connect(output.destination);
  source.start();
  const audio = (await output.startRendering()).getChannelData(0).slice();
  signal.throwIfAborted();
  const current = ++id;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish({ error: true }), 15000);
    const abort = () => finish({ error: true });
    function finish(data) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      worker.onmessage = null;
      if (data.error) reject(new Error(failed));
      else resolve(data.text.replace(/\[.*?\]|\(.*?\)/g, "").trim());
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.id === current) finish(data);
    };
    worker.postMessage({ id: current, audio }, [audio.buffer]);
  });
}

export async function listen(signal, status) {
  signal.throwIfAborted();
  if (Recognizer) {
    status("permission");
    try {
      return await browserSpeech(signal, status);
    } catch (error) {
      if (signal.aborted || error.message !== failed) throw error;
      Recognizer = null;
    }
  }
  return localSpeech(signal, status);
}
