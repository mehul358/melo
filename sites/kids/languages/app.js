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
let language = languages[0];
let lessonIndex = 0;
let cardIndex = 0;
let mode = "learn";
let order = [];
let answered = false;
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

function selectLesson(index) {
  stopSpeech();
  lessonIndex = index;
  cardIndex = 0;
  mode = "learn";
  render();
}

languages.forEach((item) => {
  const button = document.createElement("button");
  const native = document.createElement("small");
  native.lang = item.locale;
  native.textContent = item.native;
  button.append(item.name, native);
  button.onclick = () => {
    language = item;
    selectLesson(0);
  };
  byId("languages").append(button);
});
lessons.forEach((lesson, index) => {
  const button = document.createElement("button");
  button.onclick = () => selectLesson(index);
  byId("lessons").append(button);
});

function render() {
  const lesson = lessons[lessonIndex];
  const quiz = mode === "quiz";
  const done = mode === "done";
  const idx = quiz ? order[cardIndex] : cardIndex;
  const [word, reading] = language.cards[lessonIndex * 4 + idx];
  [...byId("languages").children].forEach((button, i) =>
    button.setAttribute("aria-pressed", languages[i] === language),
  );
  [...byId("lessons").children].forEach((button, i) => {
    button.textContent =
      lessons[i].icon +
      " " +
      lessons[i].name +
      (stamps.has(language.locale + "/" + i) ? " ✓" : "");
    button.setAttribute("aria-pressed", i === lessonIndex);
  });
  byId("stampCount").textContent =
    stamps.size + (stamps.size === 1 ? " stamp" : " stamps");
  byId("picture").textContent = done
    ? "💌"
    : quiz
      ? "📬"
      : lesson.pictures[idx];
  byId("counter").textContent =
    language.name +
    " · " +
    (done
      ? lesson.name
      : (quiz ? "Quiz " : "Card ") + (cardIndex + 1) + " of 4");
  byId("word").textContent = done ? "Stamp earned!" : word;
  byId("word").lang = done ? "en" : language.locale;
  byId("reading").textContent = done ? "" : reading || "";
  byId("meaning").textContent = done
    ? "You matched all four postcards."
    : quiz
      ? "What does this mean?"
      : lesson.words[idx];
  byId("listen").hidden = done;
  byId("prev").disabled = mode === "learn" && !cardIndex;
  byId("prev").textContent = quiz
    ? "← Review cards"
    : done
      ? "Review lesson"
      : "← Back";
  byId("dots").textContent = done
    ? "✦"
    : lesson.words.map((_, i) => (i === cardIndex ? "●" : "○")).join("");
  byId("next").disabled = quiz && !answered;
  byId("next").textContent = done
    ? lessonIndex === lessons.length - 1
      ? "Choose language ↑"
      : "Next lesson →"
    : cardIndex < 3
      ? quiz
        ? "Next question →"
        : "Next card →"
      : quiz
        ? "Collect stamp →"
        : "Try the quiz →";
  byId("feedback").textContent = "";
  byId("answers").replaceChildren();
  if (quiz)
    shuffle(lesson.words).forEach((choice) => {
      const button = document.createElement("button");
      button.textContent = choice;
      button.onclick = () => {
        if (answered) return;
        answered = choice === lesson.words[idx];
        byId("feedback").textContent = answered
          ? "That’s right! " + word + " means “" + choice + "”."
          : "Try another meaning. You can hear the word again.";
        button.disabled = true;
        byId("next").disabled = !answered;
        if (answered) {
          for (const option of byId("answers").children) option.disabled = true;
          byId("next").focus();
        }
      };
      byId("answers").append(button);
    });
}

byId("next").onclick = () => {
  stopSpeech();
  answered = false;
  if (mode === "done") {
    if (lessonIndex === lessons.length - 1) {
      byId("languages").querySelector('[aria-pressed="true"]').focus();
      return;
    }
    selectLesson(lessonIndex + 1);
  } else if (cardIndex < 3) cardIndex++;
  else if (mode === "learn") {
    mode = "quiz";
    order = shuffle([0, 1, 2, 3]);
    cardIndex = 0;
  } else {
    mode = "done";
    stamps.add(language.locale + "/" + lessonIndex);
    try {
      localStorage.setItem(stampsKey, JSON.stringify([...stamps]));
    } catch {
      /* Keep this session's stamps. */
    }
  }
  render();
  byId("word").focus();
};

byId("prev").onclick = () => {
  stopSpeech();
  if (mode === "learn") cardIndex--;
  else selectLesson(lessonIndex);
  render();
  byId("word").focus();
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
  const utterance = new SpeechSynthesisUtterance(byId("word").textContent);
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
    status.textContent = "Listen, then try saying it!";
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
  }, 5000);
  synth.speak(utterance);
};
window.addEventListener("pagehide", stopSpeech);
render();
