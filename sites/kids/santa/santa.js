import { cleanName, validName, opening, helpReply } from "./conversation.js";
import { Dialogue } from "./dialogue.js";
import { LocalModel } from "./model.js";
import { listen, prepareListening } from "./voice/listen.js";
import * as audio from "./sound.js";

const $ = id => document.getElementById(id);
const model = new LocalModel(updateModel);
const settings = $("settings");
const permission = $("permission");
let screen = "welcome";
let digits = "";
let call;
let currentName = "";
let mic;
let listenAfterSpeech;
let muted = false;
let ringTimer;

function read(key) {
  try { return localStorage.getItem("melo.santa." + key) || ""; }
  catch { return ""; }
}

function save(key, value) {
  try {
    if (value) localStorage.setItem("melo.santa." + key, value);
    else localStorage.removeItem("melo.santa." + key);
  } catch { /* The call also works with storage blocked. */ }
}

function show(next) {
  stopMic();
  audio.hush();
  $(screen).hidden = true;
  screen = next;
  $(screen).hidden = false;
  $("mode").hidden = !["dialer", "live"].includes(next);
  $(screen).querySelector("h1, h2").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function updateModel() {
  const { mode, native, progress, canDownload } = model;
  const builtIn = ["available", "downloadable", "downloading"].includes(native);
  const busy = mode === "loading";
  $("model-state").textContent = {
    native: "On-device AI is ready. Santa uses this browser’s built-in language model.",
    qwen: "On-device AI is ready. Santa uses Qwen on this device.",
    story: "Story mode uses prepared replies. Turn on local AI for an open-ended conversation.",
    loading: progress === 100 ? "Getting Santa’s replies ready…" : "Setting up local AI… " + progress + "%",
    failed: "Couldn’t load local AI. Try again on Wi-Fi with free storage, or use story mode.",
  }[mode];
  $("mode").textContent = model.ready ? "✦  On-device AI" :
    busy ? (progress === 100 ? "Getting AI ready…" : "Setting up AI… " + progress + "%") : "Story mode · AI settings";
  $("progress").hidden = !busy;
  $("progress").value = progress;
  $("enable-ai").hidden = model.ready || busy || !(builtIn || canDownload);
  $("enable-ai").textContent = builtIn ? "Use browser AI" : "Download AI · 353 MB";
  $("disable-ai").hidden = !model.ready && !busy && mode !== "failed";
  $("disable-ai").textContent = busy ? "Cancel setup" :
    mode === "qwen" ? "Remove download & use story mode" : "Use story mode";
  $("model-details").textContent = model.ready || busy
    ? "Santa remembers the conversation until hang-up. If AI is slow or misses a turn, Santa can still follow the story."
    : builtIn ? "Your browser may download several GB for its model. Use Wi-Fi. There’s no fee per call."
    : canDownload ? "Optional Qwen model from Hugging Face with a player from jsDelivr. Use Wi-Fi and a recent device. No account or fee per call."
    : "This browser can only run story mode.";
  if (model.ready) save("ai", mode);
}

$("enable-ai").onclick = () => {
  const builtIn = ["available", "downloadable", "downloading"].includes(model.native);
  model.start(builtIn ? "native" : "qwen");
};
$("disable-ai").onclick = () => {
  save("ai", "story");
  model.disable();
};

function listVoices() {
  const names = audio.voices().map(voice => voice.name);
  const selection = read("voice");
  $("voices").replaceChildren(new Option("North Pole Santa", ""), new Option("Automatic device voice", "device"), ...names.map(name => new Option(name, name)));
  $("voices").value = (names.includes(selection) || selection === "device") ? selection : "";
  audio.selectVoice($("voices").value);
}
window.speechSynthesis?.addEventListener?.("voiceschanged", listVoices);
$("voices").onchange = () => {
  save("voice", $("voices").value);
  audio.selectVoice($("voices").value);
  if (call || screen === "dialer") audio.prepareVoice();
};
$("sample").onclick = () => {
  if (muted) toggleSound();
  $("sample-note").textContent = "Playing sample…";
  audio.speak("Ho, ho, ho! Merry Christmas, my little friend!", error => {
    $("sample-note").textContent = error ? "This voice is unavailable. Try another." : "";
  });
};
$("forget").onclick = () => {
  save("name", "");
  $("name").value = "";
  $("hello").textContent = "";
  $("farewell").textContent = "";
  currentName = "";
  if (screen === "dialer") $("hello").textContent = "Hello, friend!";
  if (screen === "goodbye") $("farewell").textContent = "Thanks for calling!";
  if (screen === "live") $("reply").textContent = $("reply").textContent.replace(/Hello, .+! What’s/, "Hello, friend! What’s");
  $("forgotten").textContent = "Saved name removed.";
};
const replySources = {
  ai: "The last reply used on-device AI.",
  local: "Santa answered directly using this call’s context.",
  safety: "Santa used a prepared response for a sensitive topic or gift request.",
  story: "The last reply used story mode.",
  prepared: "Santa used the story because the AI repeated itself or missed the topic.",
  loading: "Santa used the story while AI was loading.",
  busy: "Santa used the story while AI finished the previous turn.",
  slow: "Santa used the story because AI took too long.",
  screened: "Santa used the story because the AI response didn’t pass the reply checks.",
  failed: "Santa used the story because AI was unavailable.",
};

function openSettings() {
  pause();
  const source = call?.dialogue.source;
  $("reply-source").hidden = !source;
  $("reply-source").textContent = replySources[source] || "";
  $("forgotten").textContent = "";
  $("sample-note").textContent = "";
  listVoices();
  settings.showModal();
  settings.scrollTop = 0;
}
$("parents").onclick = $("mode").onclick = openSettings;
settings.onclose = () => {
  audio.hush();
  resume();
};

function toggleSound() {
  muted = !muted;
  audio.mute(muted);
  $("sound").setAttribute("aria-label", muted ? "Turn on sound" : "Mute sound");
  $("sound").querySelector("use").setAttribute("href", muted ? "#muted" : "#volume");
  $("dial").querySelector("span").textContent = muted ? "Call with sound" : "Call Santa";
  if (muted) pause();
  else {
    audio.prepareVoice();
    if (call) resume();
    else audio.chime([4, 7]);
  }
}
$("sound").onclick = toggleSound;

function paused() {
  return muted || settings.open || document.hidden;
}

function pause() {
  stopMic();
  audio.hush();
  audio.stopChimes();
  if (call) phase("paused");
}

function resume() {
  if (!call || paused()) return;
  if (call.thinking) phase("thinking");
  else speakTurn();
}

const phases = {
  speaking: ["Santa is talking", "volume"],
  listening: ["Santa is listening…", "mic"],
  loading: ["Getting the microphone ready…", "snow"],
  permission: ["Starting the microphone…", "mic"],
  thinking: ["Santa is thinking…", "star"],
  paused: ["Call paused", "muted"],
  error: ["Ask a grown-up for help", "muted"],
};
function phase(key) {
  const [label, icon] = phases[key];
  $("live").dataset.phase = key;
  $("status").textContent = label;
  $("live").querySelector("use").setAttribute("href", "#" + icon);
}

function stopMic() {
  clearTimeout(listenAfterSpeech);
  mic?.abort();
  mic = null;
  $("say-name").classList.remove("listening");
  $("say-name").querySelector("span").textContent = "Say my name";
}

async function hear(naming) {
  if (!naming && (!call || call.thinking || paused())) return;
  stopMic();
  audio.hush();
  const request = new AbortController();
  mic = request;
  const notice = naming ? $("name-notice") : $("call-notice");
  notice.textContent = "";
  const status = key => {
    if (request.signal.aborted) return;
    if (!naming) return phase(key);
    $("say-name").classList.toggle("listening", key === "listening");
    $("say-name").querySelector("span").textContent = key === "loading" ? "Getting ready…" :
      key === "thinking" ? "One moment…" : key === "permission" ? "Starting mic…" : "Listening…";
  };
  let text;
  try {
    text = await listen(request.signal, status);
  } catch (error) {
    if (request.signal.aborted) return;
    if (!naming) phase("error");
    notice.textContent = error.message + (naming ? " You can type your name." : "");
    return;
  } finally {
    if (mic === request) stopMic();
  }
  if (naming) {
    const name = cleanName(text.replace(/^(?:my name is|i am|i['’]m|it['’]s|call me)\s+/i, "").replace(/[.!?]+$/, ""));
    if (validName(name)) $("name").value = name;
    else notice.textContent = "Try saying just your first name or nickname.";
    return;
  }
  if (!call || paused()) return;
  if (!text) {
    if (++call.silences === 1) return say("Take your time, little one. I’m listening!");
    return say("I can’t hear you, little friend. Let’s try again later!", true);
  }
  call.silences = 0;
  send(text);
}
$("say-name").onclick = () => {
  if (mic) return stopMic();
  permission.showModal();
};
$("allow").onclick = () => {
  permission.close();
  hear(true);
};
$("decline").onclick = () => {
  permission.close();
  $("name").focus();
};

function showDialer() {
  $("farewell").textContent = "";
  $("hello").textContent = "Hi, " + (currentName || "friend") + "!";
  digits = "";
  updateDisplay();
  show("dialer");
  audio.prepareVoice();
  audio.chime([0, 4, 7]);
  audio.speak("Tap the green button to call Santa!");
}
$("name-form").onsubmit = event => {
  event.preventDefault();
  stopMic();
  const name = cleanName($("name").value);
  if (!validName(name)) {
    $("name-notice").textContent = name ? "Try just a first name or nickname." : "Type your name or tap the microphone.";
    $("name").focus();
    return;
  }
  currentName = name;
  $("name").value = name;
  save("name", name);
  $("name-notice").textContent = "";
  showDialer();
};
$("name").oninput = () => {
  stopMic();
  $("name-notice").textContent = "";
};
$("change-name").onclick = $("another").onclick = () => {
  show("welcome");
  $("name").select();
};

function updateDisplay() {
  $("number").textContent = digits || "North Pole";
  $("erase-digit").hidden = !digits;
  $("spark").hidden = !!digits;
}
const notes = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, -5, 19];
for (const [i, key] of [..."123456789❄0★"].entries()) {
  const button = document.createElement("button");
  const special = { "❄": "snow", "★": "star" }[key];
  if (special) {
    button.setAttribute("aria-label", special === "star" ? "Star" : "Snowflake");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#" + special);
    svg.append(use);
    button.append(svg);
  } else button.textContent = key;
  button.onclick = () => {
    audio.hush();
    audio.chime([notes[i]]);
    digits = (digits + key).slice(-6);
    updateDisplay();
  };
  $("keys").append(button);
}
$("erase-digit").onclick = () => {
  digits = digits.slice(0, -1);
  updateDisplay();
  audio.chime([-7]);
};

// Only one side owns the microphone at a time. Leave a short gap so that
// the recognizer doesn't pick up the tail of the speaker audio.
function speakTurn() {
  stopMic();
  $("call-notice").textContent = "";
  if (paused()) return phase("paused");
  phase("speaking");
  audio.speak($("reply").textContent, error => {
    if (!call || paused()) return;
    if (error) {
      phase("error");
      $("call-notice").textContent = "Santa’s voice couldn’t play. Choose another voice in Grown-ups.";
      return;
    }
    if (call.lastTurn) return hangUp(false);
    listenAfterSpeech = setTimeout(() => hear(false), 350);
  });
}

function say(reply, lastTurn = false) {
  call.thinking = false;
  call.lastTurn = lastTurn;
  $("reply").textContent = reply;
  speakTurn();
}

$("dial").onclick = () => {
  if (muted) toggleSound();
  audio.prepareVoice();
  prepareListening();
  show("calling");
  audio.chime([4, 4, 4, null, 4, 4, 4, null, 4, 7, 0, 2, 4], 0.15);
  ringTimer = setTimeout(() => {
    call = { controller: new AbortController(), dialogue: new Dialogue(), silences: 0 };
    show("live");
    say("Ho, ho, ho! Hello, " + (currentName || "my little friend") + "! " + opening);
  }, 2350);
};

async function send(value) {
  const text = value.trim().slice(0, 160);
  if (/^(?:bye|bye bye|goodbye|good night|hang up|end call)(?:,? santa)?[.! ]*$/i.test(text)) return hangUp();
  call.thinking = true;
  phase("thinking");
  const { controller, dialogue } = call;
  const reply = await dialogue.reply(text, model, controller.signal);
  if (controller.signal.aborted) return;
  say(reply, reply === helpReply);
}

function clearCall() {
  clearTimeout(ringTimer);
  call?.controller.abort();
  call = null;
  pause();
  model.clear();
  for (const id of ["reply", "call-notice", "hello"]) $(id).replaceChildren();
}
function hangUp(goodbye = true) {
  const cancelled = screen === "calling";
  clearCall();
  if (cancelled) return showDialer();
  show("goodbye");
  $("farewell").textContent = "Thanks for calling, " + (currentName || "friend") + "!";
  if (goodbye) audio.speak("Merry Christmas! Thanks for calling!");
}
for (const button of document.querySelectorAll(".hangup")) button.onclick = () => hangUp();
$("again").onclick = showDialer;
window.addEventListener("pagehide", clearCall);
window.addEventListener("pageshow", event => {
  if (event.persisted) show("welcome");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  else resume();
});

for (let i = 0; i < 42; i++) {
  const snow = document.createElement("i");
  snow.style.left = Math.random() * 100 + "%";
  snow.style.setProperty("--size", 1 + Math.random() * 3 + "px");
  snow.style.animationDuration = 9 + Math.random() * 12 + "s";
  snow.style.animationDelay = -Math.random() * 21 + "s";
  $("snowfall").append(snow);
}
$("name").value = read("name");
listVoices();
model.init(read("ai"));
