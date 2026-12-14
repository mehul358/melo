import { cleanName, validName, opening, safeguard, starters, conversationTurn } from "./conversation.js";
import { LocalModel } from "./model.js";
import * as audio from "./sound.js";

const $ = id => document.getElementById(id);
const model = new LocalModel(updateModel);
const settings = $("settings");
const permission = $("permission");
let screen = "welcome";
let digits = "";
let call;
let currentName = "";
let micAllowed = false;
let listening = false;
let listenAfterSpeech;
let muted = false;
let ringTimer;
let thinking = false;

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
    ? "Replies run locally. A slow or unsuitable reply switches to a prepared line for that turn."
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
  $("voices").replaceChildren(new Option("Automatic", ""), ...names.map(name => new Option(name, name)));
  $("voices").value = names.includes(selection) ? selection : "";
  audio.selectVoice(selection);
}
window.speechSynthesis?.addEventListener?.("voiceschanged", listVoices);
$("voices").onchange = () => {
  save("voice", $("voices").value);
  audio.selectVoice($("voices").value);
};
$("sample").onclick = () => {
  if (muted) toggleSound();
  audio.speak("Ho, ho, ho! Merry Christmas, my little friend!");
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
function openSettings() {
  endHandsFree();
  audio.hush();
  readyStatus();
  $("forgotten").textContent = "";
  listVoices();
  settings.showModal();
  settings.scrollTop = 0;
}
$("parents").onclick = $("mode").onclick = openSettings;
settings.onclose = () => audio.hush();

function toggleSound() {
  muted = !muted;
  audio.mute(muted);
  $("sound").setAttribute("aria-label", muted ? "Turn on sound" : "Mute sound");
  $("sound").querySelector("use").setAttribute("href", muted ? "#muted" : "#volume");
  if (muted) endHandsFree();
  else if (screen === "live" && !thinking && !listening) replay();
  else audio.chime([4, 7]);
}
$("sound").onclick = toggleSound;

function readyStatus() {
  if (screen === "live" && !thinking && !listening) $("status").textContent = "Your turn";
}
function endHandsFree() {
  $("hands-free").checked = false;
  stopMic();
}
function stopMic() {
  clearTimeout(listenAfterSpeech);
  listening = false;
  audio.stopListening();
  for (const [id, label] of [["say-name", "Say my name"], ["talk", "Tap to talk"]]) {
    $(id).classList.remove("listening");
    $(id).querySelector("span").textContent = label;
  }
  readyStatus();
}
function useMic() {
  if (listening) return endHandsFree();
  if (thinking || !["welcome", "live"].includes(screen)) return;
  audio.hush();
  readyStatus();
  if (!micAllowed) return permission.showModal();
  const naming = screen === "welcome";
  const button = naming ? $("say-name") : $("talk");
  const notice = naming ? $("name-notice") : $("call-notice");
  notice.textContent = "";
  listening = true;
  button.classList.add("listening");
  button.querySelector("span").textContent = "Listening… Tap to stop";
  if (!naming) $("status").textContent = "Santa is listening";
  audio.listen((text, error) => {
    stopMic();
    if (error) {
      endHandsFree();
      notice.textContent = error;
    } else if (naming) {
      const name = cleanName(text.replace(/^(?:my name is|i am|i['’]m|it['’]s|call me)\s+/i, "").replace(/[.!?]+$/, ""));
      $("name").value = name;
      if (!validName(name)) notice.textContent = "Try just a first name or nickname.";
    } else {
      send(text);
    }
  });
}
$("say-name").onclick = $("talk").onclick = useMic;
$("allow").onclick = () => {
  micAllowed = true;
  permission.close();
  useMic();
};
$("decline").onclick = () => {
  permission.close();
  $(screen === "welcome" ? "name" : "message").focus();
};

function showDialer() {
  $("farewell").textContent = "";
  $("hello").textContent = "Hi, " + (currentName || "friend") + "!";
  digits = "";
  updateDisplay();
  show("dialer");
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

function replay() {
  if (thinking) return;
  stopMic();
  if (muted) return toggleSound();
  $("call-notice").textContent = "";
  $("status").textContent = "Santa is talking";
  audio.speak($("reply").textContent, error => {
    readyStatus();
    if (error) {
      endHandsFree();
      $("call-notice").textContent = "Read Santa’s words above or try another voice in Grown-ups.";
    } else if ($("hands-free").checked && micAllowed && !document.hidden && !settings.open) {
      listenAfterSpeech = setTimeout(useMic, 500);
    }
  });
}
$("replay").onclick = replay;

function say(reply, choices) {
  thinking = false;
  $("talk").disabled = $("replay").disabled = $("message-form").querySelector("button").disabled = false;
  $("reply").textContent = reply;
  $("choices").replaceChildren(...choices.map(label => {
    const choice = document.createElement("button");
    choice.textContent = label;
    choice.onclick = () => send(label);
    return choice;
  }));
  if (muted || settings.open || document.hidden) readyStatus();
  else replay();
}

$("dial").onclick = () => {
  show("calling");
  audio.chime([4, 4, 4, null, 4, 4, 4, null, 4, 7, 0, 2, 4], 0.15);
  ringTimer = setTimeout(() => {
    call = { controller: new AbortController(), history: [], turn: 0 };
    show("live");
    say("Ho, ho, ho! Hello, " + (currentName || "friend") + "! " + opening, starters);
  }, 2350);
};

async function send(value) {
  const text = value.trim().slice(0, 160);
  if (thinking || !call || !text) return;
  stopMic();
  audio.hush();
  if (/^(?:bye|bye bye|goodbye|good night|hang up|end call)( santa)?[.! ]*$/i.test(text)) return hangUp();
  $("message").value = "";
  $("call-notice").textContent = "";
  $("choices").replaceChildren();
  const safeResponse = safeguard(text);
  $("heard").textContent = safeResponse ? "" : "You: " + text;
  const turn = call.turn++;
  if (safeResponse) {
    endHandsFree();
    return say(safeResponse, []);
  }
  thinking = true;
  $("talk").disabled = $("replay").disabled = $("message-form").querySelector("button").disabled = true;
  $("status").textContent = "Santa is thinking…";
  const { controller, history } = call;
  history.push({ role: "user", content: text });
  if (history.length > 15) history.splice(0, 10);
  const generated = await model.respond(history, controller.signal);
  if (controller.signal.aborted) return;
  const { reply, choices } = conversationTurn(generated, text, turn, history);
  history.push({ role: "assistant", content: reply });
  say(reply, choices);
}

$("message-form").onsubmit = event => {
  event.preventDefault();
  send($("message").value);
};
$("message").oninput = endHandsFree;

function clearCall() {
  clearTimeout(ringTimer);
  audio.stopChimes();
  call?.controller.abort();
  call = null;
  thinking = false;
  micAllowed = false;
  model.clear();
  endHandsFree();
  audio.hush();
  $("message").value = "";
  for (const id of ["heard", "reply", "choices", "call-notice", "hello"]) $(id).replaceChildren();
}
function hangUp() {
  const cancelled = screen === "calling";
  clearCall();
  if (cancelled) return showDialer();
  show("goodbye");
  $("farewell").textContent = "Thanks for calling, " + (currentName || "friend") + "!";
  audio.speak("Merry Christmas! " + $("farewell").textContent);
}
for (const button of document.querySelectorAll(".hangup")) button.onclick = hangUp;
$("again").onclick = showDialer;
window.addEventListener("pagehide", clearCall);
window.addEventListener("pageshow", event => {
  if (event.persisted) show("welcome");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    endHandsFree();
    audio.stopChimes();
    audio.hush();
    readyStatus();
  }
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
