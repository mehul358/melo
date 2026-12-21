// Ready-made phrases keep story mode instant. The same voice runs in a
// worker for names and new model replies. Never cache personalized audio.
let bank;
let worker;
let ready;
let sequence = 0;
const pending = new Map();

function loadBank(context) {
  bank ??= Promise.all([
    fetch("./voice/cues.json").then(r => r.json()),
    fetch("./voice/north-pole.mp3").then(r => r.arrayBuffer()).then(b => context.decodeAudioData(b)),
  ]).catch(() => null);
  return bank;
}

export function prepare(context) {
  loadBank(context);
  if (ready || !window.Worker || !window.WebAssembly || navigator.connection?.saveData) return;
  ready = new Promise(resolve => {
    const fail = () => {
      worker?.terminate();
      worker = null;
      resolve(false);
      for (const finish of pending.values()) finish(null);
      pending.clear();
    };
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onerror = fail;
      worker.onmessage = ({ data }) => {
        if (data.ready) resolve(true);
        else if (data.failed) fail();
        else pending.get(data.id)?.(data.samples);
      };
    } catch { fail(); }
  });
}

async function generate(context, text, signal) {
  const id = ++sequence;
  const samples = await new Promise(resolve => {
    const finish = result => {
      clearTimeout(timer);
      pending.delete(id);
      signal.removeEventListener("abort", abort);
      resolve(result);
    };
    const abort = () => finish(null);
    const timer = setTimeout(abort, 4800);
    signal.addEventListener("abort", abort, { once: true });
    pending.set(id, finish);
    Promise.resolve(ready).then(ok => {
      if (!pending.has(id)) return;
      if (ok && worker) worker.postMessage({ id, text });
      else finish(null);
    });
  });
  if (!samples || signal.aborted) return null;
  const buffer = context.createBuffer(1, samples.length, 24000);
  buffer.copyToChannel(samples, 0);
  return buffer;
}

function play(context, buffer, signal, cue, pause) {
  if (signal.aborted) return;
  return new Promise(resolve => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    // A gentle downward shift gives the live voice the same register as the clips.
    source.playbackRate.value = cue ? 1 : 0.925;
    const warmth = context.createBiquadFilter();
    warmth.type = "lowshelf";
    warmth.frequency.value = 215;
    warmth.gain.value = 2.5;
    source.connect(warmth).connect(context.destination);
    const stop = () => source.stop();
    source.onended = () => {
      signal.removeEventListener("abort", stop);
      source.disconnect();
      warmth.disconnect();
      resolve();
    };
    source.start(context.currentTime + pause, ...(cue || []));
    signal.addEventListener("abort", stop, { once: true });
  });
}

export async function speakSanta(context, text, signal) {
  const loaded = await loadBank(context);
  if (!loaded || signal.aborted) return false;
  const [cues, audio] = loaded;
  // Match whole lines first, then join a story response and its next question.
  const lines = [];
  let rest = text;
  while (rest) {
    const phrase = Object.keys(cues).find(key => rest === key || rest.startsWith(key + " "));
    if (phrase) {
      lines.push(phrase);
      rest = rest.slice(phrase.length).trim();
    } else {
      const greeting = rest.match(/^Hello, [^!]+!/u)?.[0];
      lines.push(greeting || rest);
      rest = greeting ? rest.slice(greeting.length).trim() : "";
    }
  }
  // Resolve every exact line before playing anything. If synthesis fails,
  // device speech can read the whole reply without repeating a partial clip
  // or substituting different words for the nickname shown on screen.
  const clips = await Promise.all(lines.map(async line => ({
    clip: cues[line] ? audio : await generate(context, line, signal),
    cue: cues[line],
  })));
  if (signal.aborted || clips.some(({ clip }) => !clip)) return false;
  for (const [index, { clip, cue }] of clips.entries()) {
    if (signal.aborted) return false;
    await play(context, clip, signal, cue, index ? 0.16 : 0);
  }
  return true;
}
