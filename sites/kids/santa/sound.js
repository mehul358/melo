import { prepare, speakSanta } from "./voice/santa-voice.js";
import { startAudio } from "./voice/audio-context.js";

const synth = window.speechSynthesis;
let context;
const chimes = new Set();
let speaking;
let speechTimer;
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
    let points = voice.localService ? 2 : 0;
    if (/\b(daniel|arthur|alex|tom|aaron|bruce|george|david|ryan|oliver|guy|james|lee|rishi|nathan|evan|male)\b/i.test(voice.name)) points += 7;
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
  // Keep the context unlocked for automatic turns on mobile.
  for (const tone of chimes) tone.stop();
  chimes.clear();
}

export function hush() {
  clearTimeout(speechTimer);
  if (speaking) {
    speaking.abort();
    speaking = null;
  }
}

function speaker() {
  context ??= new (window.AudioContext || window.webkitAudioContext)();
  return context;
}

export function prepareVoice() {
  if (!voiceName && enabled) {
    try { prepare(speaker()); }
    catch { /* Device speech is still available. */ }
  }
}

export async function speak(text, done = () => {}) {
  hush();
  if (!enabled) return done();
  const controller = new AbortController();
  speaking = controller;
  const finish = error => {
    if (controller.signal.aborted) return;
    hush();
    done(error);
  };
  speechTimer = setTimeout(() => finish("timeout"), 30000);
  if (!voiceName) {
    try {
      const device = speaker();
      await startAudio(device);
      if (!controller.signal.aborted && await speakSanta(device, text, controller.signal)) {
        finish();
        return;
      }
    } catch { /* Use the installed speech service below. */ }
  }
  if (controller.signal.aborted) return;
  if (!synth || !window.SpeechSynthesisUtterance) return finish("unavailable");
  const speech = new SpeechSynthesisUtterance(text.replace(/ho,? ho,? ho!/gi, "Ho! Ho! Ho!"));
  const voice = bestVoice();
  if (voice) speech.voice = voice;
  speech.lang = voice?.lang || "en-US";
  speech.pitch = 0.74;
  speech.rate = 0.86;
  controller.signal.addEventListener("abort", () => synth.cancel(), { once: true });
  speech.onend = () => finish();
  speech.onerror = event => finish(event.error || "unavailable");
  try { synth.speak(speech); }
  catch { finish("unavailable"); }
}

// Gentle bells made from a fundamental and two slightly detuned overtones.
export function chime(notes, beat = 0.17) {
  if (!enabled) return;
  try {
    startAudio(speaker()).catch(stopChimes);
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
        chimes.add(tone);
        tone.onended = () => chimes.delete(tone);
        tone.start(start);
        tone.stop(start + 0.82);
      }
    });
  } catch { /* The screen still works when audio is unavailable. */ }
}
