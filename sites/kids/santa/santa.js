import { cleanName, validName } from "./conversation.js";
import { Dialogue } from "./dialogue.js";
import { LocalModel } from "./model.js";
import { OnlineAccess } from "./access.js";
import { CallLifecycle } from "./call-lifecycle.js";
import { processTurn } from "./turn.js";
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
const calls = new CallLifecycle({ allowed: attempt => attempt.mode === model.mode && !document.hidden });
let sessionChannel;
let accessNoticeEpoch = 0;
let cookieUncertain = false;
const access = new OnlineAccess({
  // Serialize Set-Cookie responses across cooperating tabs, not just this tab.
  // Unsupported browsers retain local mode; online unlock fails closed.
  coordination: {
    readPending: () => localStorage.getItem("melo.santa.cookie-pending") || "",
    writePending: value => localStorage.setItem("melo.santa.cookie-pending", value),
    readIntent: () => localStorage.getItem("melo.santa.logout-intent") || "initial",
    writeIntent: value => localStorage.setItem("melo.santa.logout-intent", value),
    read: () => JSON.parse(localStorage.getItem("melo.santa.cookie-barrier") || '{"epoch":"initial","phase":"locked"}'),
    write: state => localStorage.setItem("melo.santa.cookie-barrier", JSON.stringify(state)),
  },
  markUncertain: () => { try { localStorage.setItem("melo.santa.cookie-uncertain", "1"); } catch { /* In-memory flag below remains conservative. */ } cookieUncertain = true; },
  isUncertain: () => { try { return cookieUncertain || (localStorage.getItem("melo.santa.cookie-uncertain") === "1" || !!localStorage.getItem("melo.santa.cookie-pending")); } catch { return true; } },
  withCookieLock: (task, signal) => window.navigator?.locks?.request
    ? window.navigator.locks.request("melo-santa-cookie-mutations-v1", { signal }, task)
    : Promise.reject(new Error("Online access requires browser tab coordination. Use local mode.")),
  notify: message => sessionChannel?.postMessage(message), invalidate: reason => {
  $("online-consent").checked = false;
  const safetyReply = call?.safetyTerminal && call.safetyReply;
  const active = !!call || screen === "calling" || screen === "live";
  clearCall();
  model.cancel();
  if (safetyReply) { finishSafety(safetyReply); return; }
  if (!active && reason === "another-tab") $("access-notice").textContent = "Another tab changed online access. Logout is no longer confirmed; retry Lock online calls.";
  if (active) {
    showDialer();
    if (["expired", "status-unavailable", "session-changed", "another-tab"].includes(reason)) {
      if (!settings.open) openSettings();
      $("access-notice").textContent = "The online session is no longer authorized. Ask a grown-up to unlock and consent again.";
    }
  }
} });

try {
  if (window.BroadcastChannel) {
    sessionChannel = new window.BroadcastChannel("melo-santa-session-v1");
    sessionChannel.onmessage = event => access.receive(event.data);
  }
} catch { /* Generation checks still reject cross-tab replacement. */ }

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
    remote: "Online AI replies are on. Santa uses Google Gemini.",
    native: "Santa uses this browser’s on-device language model.",
    qwen: "Santa uses Qwen on this device.",
    loading: "Downloading local AI… " + progress + "%",
    failed: "Local AI couldn’t load. Use online AI or retry the download.",
  }[mode];
  $("mode").textContent = mode === "remote" ? "✦ Online AI" : busy ? "Setting up local AI…" : mode === "failed" ? "AI settings · setup failed" : "✦ On-device AI";
  $("progress").hidden = !busy;
  $("progress").value = progress;
  $("enable-ai").hidden = busy || ["native", "qwen"].includes(mode) || !(builtIn || canDownload);
  $("enable-ai").textContent = builtIn ? "Use browser AI" : "Download local AI · 353 MB";
  $("disable-ai").hidden = mode === "remote";
  $("disable-ai").textContent = busy ? "Cancel & use online AI" : "Use online AI";
  $("model-details").textContent = mode === "remote"
    ? "Call text is sent to Google Gemini for each reply. Use a nickname and avoid private details."
    : "Local AI runs on this device. Downloads come from Hugging Face and jsDelivr. Browser speech may still use online services.";
  if (["remote", "native", "qwen"].includes(mode)) save("ai", mode);
}

$("enable-ai").onclick = () => {
  const builtIn = ["available", "downloadable", "downloading"].includes(model.native);
  const kind = builtIn ? "native" : "qwen";
  $("lock-online").onclick();
  clearCall(); model.cancel(); save("ai", kind);
  model.start(kind);
};
$("disable-ai").onclick = () => {
  $("lock-online").onclick();
  clearCall(); model.cancel();
  save("ai", "remote");
  model.disable();
};

function listVoices() {
  const names = audio.voices().map(voice => voice.name);
  const selection = read("voice");
  $("voices").replaceChildren(new Option("Automatic Santa voice", "device"), ...names.map(name => new Option(name, name)));
  $("voices").value = (names.includes(selection) || selection === "device") ? selection : "device";
  audio.selectVoice($("voices").value);
}
window.speechSynthesis?.addEventListener?.("voiceschanged", listVoices);
$("voices").onchange = () => {
  save("voice", $("voices").value);
  audio.selectVoice($("voices").value);
  if (!document.hidden && (call || screen === "dialer")) audio.prepareVoice();
};
$("sample").onclick = () => {
  if (document.hidden) return;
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
  remote: "The last reply used Google Gemini.",
  safety: "Santa used a reviewed safety or privacy notice without contacting a model.",
};

function openSettings() {
  if (calls.pending) { clearCall(); showDialer(); }
  pause();
  const source = call?.dialogue.source;
  $("reply-source").hidden = !source;
  $("reply-source").textContent = replySources[source] || "";
  $("forgotten").textContent = "";
  $("sample-note").textContent = "";
  listVoices();
  $("access-code").value = "";
  settings.showModal();
  settings.scrollTop = 0;
}
$("access-form").onsubmit = async event => {
  event.preventDefault();
  const epoch = ++accessNoticeEpoch;
  const code = $("access-code").value;
  const consent = $("online-consent").checked;
  $("access-code").value = "";
  $("access-notice").textContent = "Unlocking…";
  try {
    const authorized = await access.unlock(code, consent);
    if (epoch !== accessNoticeEpoch) return;
    $("access-notice").textContent = authorized ? "Online calls unlocked for 30 minutes. Start a new call." : "Couldn’t unlock online calls. Check the code, consent choice and browser tab-coordination support. If cookie state is uncertain, online access stays disabled until the site owner resolves it.";
  } catch { if (epoch !== accessNoticeEpoch) return; $("access-notice").textContent = "Couldn’t unlock online calls. Please try again."; }
};
$("lock-online").onclick = async () => {
  const epoch = ++accessNoticeEpoch;
  $("online-consent").checked = false;
  const active = !!call || screen === "calling" || screen === "live";
  const safetyReply = call?.safetyTerminal && call.safetyReply;
  $("access-notice").textContent = "Online calls stopped. Server logout is pending and unconfirmed.";
  const locking = access.lock(); // Synchronously aborts the call before network.
  if (active && !safetyReply) showDialer();
  try {
    const locked = await locking;
    if (epoch !== accessNoticeEpoch) return;
    $("access-notice").textContent = locked ? "Online calls locked." : access.isUncertain() ? "Online calls stopped. A cookie request had an uncertain outcome. Logout cannot be confirmed; ask the site owner to revoke access and recover browser site data. Retrying Lock still attempts cookie deletion." : "Online calls stopped. Server logout is unconfirmed; the cookie may remain valid. Retry Lock online calls. Closing the browser may not clear it.";
  } catch { if (epoch !== accessNoticeEpoch) return; $("access-notice").textContent = "Online calls stopped. Server logout is unconfirmed; the cookie may remain valid. Retry Lock online calls. Closing the browser may not clear it."; }
};
$("parents").onclick = $("mode").onclick = openSettings;
settings.onclose = () => {
  $("access-code").value = "";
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
  else if (!document.hidden) {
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
  if (calls.pending) calls.cancel();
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
  if (document.hidden) return;
  const active = call;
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
  if (!call || call !== active || !calls.valid(active.attempt) || paused()) return;
  if (!text) {
    if (++call.silences === 1) {
      listenAfterSpeech = setTimeout(() => { if (call === active && calls.valid(active.attempt)) hear(false); }, 350);
      return;
    }
    phase("error");
    $("call-notice").textContent = "No speech was detected. Tap Try again when you’re ready.";
    return;
  }
  call.silences = 0;
  send(text);
}
$("retry-turn").onclick = () => {
  if (!call || paused()) return;
  if (!call.dialogue.history.length) send("Hello Santa! Please greet me warmly and start our pretend Christmas call.");
  else hear(false);
};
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
  if (document.hidden) return;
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
  const active = call;
  if (!active || !calls.valid(active.attempt)) return;
  stopMic();
  $("call-notice").textContent = "";
  if (paused()) return phase("paused");
  phase("speaking");
  audio.speak($("reply").textContent, error => {
    if (!call || call !== active || !calls.valid(active.attempt) || paused()) return;
    if (active.safetyTerminal) return finishSafety(active.safetyReply);
    if (error) {
      phase("error");
      $("call-notice").textContent = "Santa’s voice couldn’t play. Choose another voice in Grown-ups.";
      return;
    }
    if (call.lastTurn) return hangUp(false);
    listenAfterSpeech = setTimeout(() => { if (call === active && calls.valid(active.attempt)) hear(false); }, 350);
  });
}

function say(reply, lastTurn = false) {
  call.thinking = false;
  call.lastTurn = lastTurn;
  $("reply").textContent = reply;
  speakTurn();
}

$("dial").onclick = () => calls.dial({
  mode: model.mode,
  pending: () => show("calling"),
  authorize: attempt => model.mode === "remote" ? access.check({ signal: attempt.controller.signal }) : model.ready,
  denied: () => {
    showDialer(); openSettings();
    $("access-notice").textContent = "Ask a grown-up to unlock online calls or choose a ready local model.";
  },
  ringing: () => {
    if (model.mode === "remote") { model.onlineConsent = access.ready; model.onlineGeneration = access.generation; }
    if (muted) toggleSound();
    audio.prepareVoice(); prepareListening();
    audio.chime([4, 4, 4, null, 4, 4, 4, null, 4, 7, 0, 2, 4], 0.15);
  },
  start: attempt => {
    if (!calls.valid(attempt)) return;
    call = { attempt, controller: attempt.controller, dialogue: new Dialogue(), silences: 0 };
    show("live");
    send("Hello Santa! Please greet me warmly and start our pretend Christmas call.");
  },
});

function finishSafety(reply) {
  clearCall(); show("goodbye");
  $("bye-title").textContent = "Please tell a grown-up";
  $("farewell").textContent = reply;
}
async function send(value) {
  const active = call;
  if (!active || !calls.valid(active.attempt)) return;
  const text = value.trim();
  if (/^(?:bye|bye bye|goodbye|good night|hang up|end call)(?:,? santa)?[.! ]*$/i.test(text)) return hangUp();
  call.thinking = true; phase("thinking");
  try {
    const result = await processTurn({ text, dialogue: active.dialogue, model, signal: active.controller.signal,
      authorize: async signal => {
        const allowed = await access.check({ signal });
        if (allowed) { model.onlineConsent = access.ready; model.onlineGeneration = access.generation; }
        return allowed;
      },
    });
    if (call !== active || !calls.valid(active.attempt)) return;
    active.safetyTerminal = result.safety && result.terminal;
    active.safetyReply = result.reply;
    say(result.reply, result.terminal);
  } catch (error) {
    if (call !== active || !calls.valid(active.attempt)) return;
    call.thinking = false; phase("error");
    $("call-notice").textContent = error.message;
  }
}

function clearCall() {
  calls.cancel();
  call?.controller.abort();
  call = null;
  pause();
  model.clear();
  for (const id of ["reply", "call-notice", "hello"]) $(id).replaceChildren();
}
function hangUp(goodbye = true) {
  $("bye-title").textContent = "Merry Christmas!";
  const cancelled = screen === "calling";
  clearCall();
  if (cancelled) return showDialer();
  show("goodbye");
  $("farewell").textContent = "Thanks for calling, " + (currentName || "friend") + "!";
  if (goodbye && !document.hidden) audio.speak("Merry Christmas! Thanks for calling!");
}
for (const button of document.querySelectorAll(".hangup")) button.onclick = () => hangUp();
$("again").onclick = showDialer;
window.addEventListener("storage", event => {
  if (["melo.santa.cookie-barrier", "melo.santa.cookie-uncertain", "melo.santa.logout-intent", "melo.santa.cookie-pending"].includes(event.key)) {
    if (!access.ready) access.reset("another-tab");
  }
});
window.addEventListener("pagehide", clearCall);
window.addEventListener("pageshow", event => {
  if (event.persisted) show("welcome");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    const safetyReply = call?.safetyTerminal && call.safetyReply;
    const active = !!call || !!calls.pending || screen === "calling";
    clearCall();
    if (safetyReply) finishSafety(safetyReply);
    else if (active) showDialer();
  } else resume();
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

// No online requests on initialization. An adult explicitly unlocks, and each
// online call checks the server before sending any conversation.
