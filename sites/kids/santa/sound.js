const synth = window.speechSynthesis;
const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
let context;
let speaking;
let recognition;
let speechTimer;
let listenTimer;
let voiceName;
let enabled = true;

export function voices() {
  return (synth?.getVoices() ?? []).filter(voice => /^en\b/i.test(voice.lang));
}

export function selectVoice(name) {
  voiceName = name;
}

function bestVoice() {
  const list = voices();
  const selected = list.find(voice => voice.name === voiceName);
  if (selected) return selected;
  const score = voice => {
    let points = voice.localService ? 4 : 0;
    if (/\b(daniel|arthur|alex|tom|aaron|fred|bruce|george|david|ryan|oliver|guy|james|male)\b/i.test(voice.name)) points += 3;
    if (/natural|premium|enhanced/i.test(voice.name)) points += 2;
    return points;
  };
  return list.sort((a, b) => score(b) - score(a))[0];
}

export function mute(off) {
  enabled = !off;
  if (off) {
    hush();
    stopChimes();
  }
}

export function stopChimes() {
  context?.close().catch(() => {});
  context = null;
}

export function hush() {
  clearTimeout(speechTimer);
  if (speaking) {
    speaking = null;
    synth.cancel();
  }
}

export function speak(text, done = () => {}) {
  hush();
  if (!enabled) return done();
  if (!synth || !window.SpeechSynthesisUtterance) return done("unavailable");
  const speech = new SpeechSynthesisUtterance(text);
  const voice = bestVoice();
  if (voice) speech.voice = voice;
  speech.lang = voice?.lang || "en-US";
  speech.pitch = 0.79;
  speech.rate = 0.89;
  const finish = event => {
    if (speaking !== speech) return;
    clearTimeout(speechTimer);
    speaking = null;
    done(event?.error);
  };
  speaking = speech;
  speech.onend = speech.onerror = finish;
  speechTimer = setTimeout(() => {
    finish({ error: "timeout" });
    synth.cancel();
  }, 24000);
  try {
    synth.speak(speech);
  } catch {
    finish({ error: "unavailable" });
  }
}

export function stopListening() {
  clearTimeout(listenTimer);
  const active = recognition;
  recognition = null;
  active?.abort();
}

export function listen(complete) {
  hush();
  stopListening();
  const retry = "I didn’t hear that. Try again or type instead.";
  const unavailable = "Voice input isn’t available here. Please type instead.";
  if (!Recognizer) return complete("", unavailable);
  try {
    const mic = new Recognizer();
    recognition = mic;
    mic.lang = "en-US";
    mic.continuous = false;
    mic.interimResults = false;
    const finish = (text = "", error = "") => {
      if (recognition !== mic) return;
      stopListening();
      complete(text, error);
    };
    mic.onresult = event => finish(event.results[0][0].transcript.trim());
    mic.onerror = event => {
      const denied = ["not-allowed", "service-not-allowed"].includes(event.error);
      finish("", denied ? "Microphone access is off. You can type instead." :
        event.error === "no-speech" ? retry : unavailable);
    };
    mic.onend = () => finish("", retry);
    listenTimer = setTimeout(() => finish("", retry), 13000);
    mic.start();
  } catch {
    stopListening();
    complete("", unavailable);
  }
}

// Gentle bells made from a fundamental and two slightly detuned overtones.
export function chime(notes, beat = 0.17) {
  if (!enabled) return;
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === "suspended") context.resume().catch(() => {});
    notes.forEach((note, i) => {
      if (note === null) return;
      const start = context.currentTime + i * beat;
      for (const [factor, volume] of [[1, 0.09], [2.01, 0.035], [3.98, 0.012]]) {
        const tone = context.createOscillator();
        const amp = context.createGain();
        tone.frequency.value = 523.25 * 2 ** (note / 12) * factor;
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(volume, start + 0.013);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.8);
        tone.connect(amp).connect(context.destination);
        tone.start(start);
        tone.stop(start + 0.82);
      }
    });
  } catch { /* The screen still works when audio is unavailable. */ }
}
