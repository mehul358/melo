import { languages, lessons } from "./words.js";

const byId = (id) => document.getElementById(id);
const stampsKey = "melo-word-post-stamps-v1";
let stamps = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(stampsKey));
  if (Array.isArray(saved))
    stamps = new Set(
      saved.filter((id) =>
        languages.some((language) =>
          lessons.some((_, i) => id === language.locale + "/" + i),
        ),
      ),
    );
} catch {
  /* Storage can be unavailable in private browsing. */
}
let activeSpeech;
let speechTimer;

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stopSpeech() {
  clearTimeout(speechTimer);
  activeSpeech = null;
  window.speechSynthesis?.cancel();
  byId("voiceStatus").textContent = "";
}

const activities = [
  ["cards", "✉", "Postcards"],
  ["quiz", "?", "Word quiz"],
  ["pictures", "☀", "Picture hunt"],
  ["listening", "♫", "Listening game"],
  ["memory", "✿", "Memory pairs"],
];
let language = languages[0];
let lesson = lessons[0];
let activity = "cards";
let position, order, answered, complete, deck, flipped, matched;
const indices = [0, 1, 2, 3];
const lessonIndex = () => lessons.indexOf(lesson);
const translation = (i) => language.cards[lessonIndex() * 4 + i];
const currentWord = () => translation(order[position]);

function setGameWord(button, i) {
  const [word, reading] = translation(i);
  const useReading = language.readingLang && reading;
  button.textContent = useReading ? reading : word;
  button.lang = useReading ? language.readingLang : language.locale;
}

for (const item of languages)
  byId("languages").add(
    new Option(item.name + " · " + item.native, item.locale),
  );
for (const [i, item] of lessons.entries())
  byId("lessons").add(new Option(item.name, i));

function reset(id = activity) {
  stopSpeech();
  activity = id;
  position = 0;
  order = activity === "cards" ? indices : shuffle(indices);
  answered = complete = false;
  deck = shuffle([...indices, ...indices.map((i) => i + 4)]);
  flipped = [];
  matched = new Set();
  render();
}
function closeDrawer() {
  byId("drawer").close();
}
byId("open").onclick = () => byId("drawer").showModal();
byId("close").onclick = closeDrawer;
byId("drawer").onclick = (e) => {
  if (
    e.target === byId("drawer") &&
    e.clientX > e.target.getBoundingClientRect().right
  )
    closeDrawer();
};
for (const nav of [byId("activities"), byId("mobileActivities")]) {
  activities.forEach(([id, icon, name]) => {
    const button = document.createElement("button");
    const mark = document.createElement("span");
    mark.textContent = icon;
    mark.setAttribute("aria-hidden", "true");
    button.append(mark, name);
    button.dataset.activity = id;
    button.onclick = () => {
      if (byId("drawer").open) closeDrawer();
      reset(id);
      byId("title").focus();
    };
    nav.append(button);
  });
}
byId("languages").onchange = (e) => {
  language = languages.find((item) => item.locale === e.target.value);
  reset();
};
byId("lessons").onchange = (e) => {
  lesson = lessons[Number(e.target.value)];
  reset();
};

function render() {
  const cards = activity === "cards";
  const memory = activity === "memory";
  const listening = activity === "listening";
  const pictures = activity === "pictures";
  const idx = order[position];
  const [word, reading] = currentWord();
  byId("title").textContent = activities.find(([id]) => id === activity)[2];
  document
    .querySelectorAll("[data-activity]")
    .forEach((btn) =>
      btn.setAttribute("aria-pressed", btn.dataset.activity === activity),
    );
  [...byId("lessons").options].forEach(
    (opt, i) =>
      (opt.textContent =
        lessons[i].name + (stamps.has(language.locale + "/" + i) ? " ✓" : "")),
  );
  byId("stampCount").textContent =
    stamps.size + (stamps.size === 1 ? " stamp" : " stamps");
  byId("counter").textContent = memory
    ? matched.size + " / 4 pairs"
    : position + 1 + " / 4";
  byId("play").classList.toggle("has-choices", !memory && !complete && !cards);
  byId("card").hidden = memory && !complete;
  byId("memory").hidden = !memory || complete;
  byId("picture").textContent = complete
    ? "💌"
    : listening
      ? "🎧"
      : activity === "quiz"
        ? "📬"
        : lesson.pictures[idx];
  byId("word").textContent = complete
    ? activity === "quiz"
      ? "Stamp earned!"
      : "Well played!"
    : listening
      ? "Listen closely"
      : pictures
        ? lesson.words[idx]
        : word;
  byId("word").lang =
    cards || activity === "quiz" ? (complete ? "en" : language.locale) : "en";
  byId("reading").textContent =
    !complete && (cards || activity === "quiz") ? reading || "" : "";
  byId("meaning").textContent = complete
    ? "You matched all four!"
    : cards
      ? lesson.words[idx]
      : pictures
        ? "Find the word in " + language.name + "."
        : listening
          ? "Hear the word. Pick its meaning."
          : "What does this mean?";
  byId("listen").hidden = complete || pictures;
  byId("hint").hidden = !listening || complete;
  byId("feedback").textContent = "";
  byId("prev").hidden = !cards;
  byId("prev").disabled = !position;
  byId("next").hidden = memory && !complete && flipped.length < 2;
  byId("next").disabled = !cards && !memory && !answered && !complete;
  byId("next").textContent = complete
    ? "Play again ↻"
    : memory
      ? "Flip back ↻"
      : position < 3
        ? cards
          ? "Next card →"
          : "Next →"
        : cards
          ? "Try the quiz →"
          : activity === "quiz"
            ? "Collect stamp →"
            : "Finish →";
  byId("answers").replaceChildren();
  if (!cards && !complete && !memory) {
    for (const i of shuffle(indices)) {
      const option = document.createElement("button");
      if (pictures) setGameWord(option, i);
      else option.textContent = lesson.words[i];
      option.onclick = () => {
        if (answered) return;
        answered = i === idx;
        byId("feedback").textContent = answered
          ? "✓ That’s right!"
          : "Try another match.";
        option.disabled = true;
        if (answered) {
          option.className = "correct";
          for (const btn of byId("answers").children) btn.disabled = true;
          byId("next").disabled = false;
          byId("next").focus();
        }
      };
      byId("answers").append(option);
    }
  }
  if (memory && !complete) renderTiles();
}
function renderTiles() {
  byId("tiles").replaceChildren();
  for (const [slot, value] of deck.entries()) {
    const i = value % 4;
    const visible = matched.has(i) || flipped.includes(slot);
    const button = document.createElement("button");
    if (visible && value < 4) setGameWord(button, i);
    else button.textContent = visible ? lesson.words[i] : "✉";
    button.setAttribute(
      "aria-label",
      visible ? button.textContent : "Flip stamp " + (slot + 1),
    );
    button.className = visible ? "revealed" : "sealed";
    button.disabled = visible || flipped.length === 2;
    button.onclick = () => {
      flipped.push(slot);
      let message = "Find its partner.";
      if (flipped.length === 2) {
        if (deck[flipped[0]] % 4 === i) {
          matched.add(i);
          flipped = [];
          complete = matched.size === 4;
          message = "✓ A pair!";
        } else message = "Look again, then flip them back.";
      }
      render();
      byId("feedback").textContent = message;
      (byId("tiles").querySelector("button:not(:disabled)") && !complete
        ? byId("tiles").querySelector("button:not(:disabled)")
        : byId("next")
      ).focus();
    };
    byId("tiles").append(button);
  }
}
byId("hint").onclick = () => {
  byId("word").textContent = currentWord()[0];
  byId("word").lang = language.locale;
  byId("reading").textContent = currentWord()[1] || "";
  byId("hint").hidden = true;
};
byId("prev").onclick = () => {
  stopSpeech();
  position--;
  render();
  byId("word").focus();
};
byId("next").onclick = () => {
  stopSpeech();
  if (complete) reset();
  else if (activity === "memory") {
    flipped = [];
    render();
  } else if (position < 3) {
    position++;
    answered = false;
    render();
  } else if (activity === "cards") reset("quiz");
  else {
    complete = true;
    if (activity === "quiz") {
      stamps.add(language.locale + "/" + lessonIndex());
      try {
        localStorage.setItem(stampsKey, JSON.stringify([...stamps]));
      } catch {
        /* Session-only storage. */
      }
    }
    render();
  }
  if (activity === "memory" && !complete)
    byId("tiles").querySelector("button:not(:disabled)").focus();
  else byId("word").focus();
};
byId("listen").onclick = () => {
  stopSpeech();
  const status = byId("voiceStatus");
  const synth = window.speechSynthesis;
  const fallback =
    "Audio unavailable. Check your device’s " +
    language.name +
    " voice and try again.";
  if (!synth || !window.SpeechSynthesisUtterance) {
    status.textContent = fallback;
    return;
  }
  const utterance = new SpeechSynthesisUtterance(currentWord()[0]);
  utterance.lang = language.locale;
  const voices = synth.getVoices();
  const voice = voices.find(
    (v) =>
      v.lang.replaceAll("_", "-").toLowerCase() ===
      language.locale.toLowerCase(),
  );
  if (voice) utterance.voice = voice;
  utterance.rate = 0.82;
  activeSpeech = utterance;
  status.textContent = "Loading voice…";
  utterance.onstart = () => {
    if (activeSpeech !== utterance) return;
    clearTimeout(speechTimer);
    status.textContent = "Playing…";
  };
  utterance.onend = utterance.onerror = (event) => {
    if (activeSpeech !== utterance) return;
    clearTimeout(speechTimer);
    status.textContent = event.type === "error" ? fallback : "";
    activeSpeech = null;
  };
  speechTimer = setTimeout(() => {
    if (activeSpeech === utterance) {
      stopSpeech();
      status.textContent = fallback;
    }
  }, 12000);
  synth.speak(utterance);
};
const compactLayout = matchMedia("(max-width:700px), (max-height:480px)");
compactLayout.addEventListener("change", () => {
  if (!compactLayout.matches && byId("drawer").open) closeDrawer();
});
// Start asynchronous voice discovery before the first listening prompt.
window.speechSynthesis?.getVoices();
window.addEventListener("pagehide", stopSpeech);
reset();
