import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { languages, lessons } from "../words.js";

const french = {
  Hello: "Bonjour", "Thank you": "Merci", Goodbye: "Au revoir", "See you tomorrow": "À demain",
  Cat: "Chat", Dog: "Chien", Elephant: "Éléphant", Rabbit: "Lapin",
  Apple: "Pomme", Banana: "Banane", Orange: "Orange", Grapes: "Raisins",
};

test("seven languages share the same lesson slots and keep existing locale IDs", async () => {
  assert.deepEqual(languages.map(({ locale }) => locale),
    ["hi-IN", "es-MX", "pt-BR", "zh-CN", "ja-JP", "ko-KR", "fr-FR"]);
  assert.deepEqual(lessons.map(({ words }) => words.length), [4, 4, 4]);
  for (const language of languages) {
    assert.equal(language.cards.length, 12, language.name);
    for (const [word] of language.cards) assert.ok(word.trim(), language.name);
  }
  const launcher = await readFile(new URL("../../index.html", import.meta.url), "utf8");
  assert.match(launcher, /seven languages/);
});

test("French follows the English prompts in every lesson", () => {
  const language = languages.find(({ locale }) => locale === "fr-FR");
  assert.equal(language.name, "French");
  assert.equal(language.native, "Français");
  const prompts = lessons.flatMap(({ words }) => words);
  assert.deepEqual(language.cards.map(([word]) => word), prompts.map(word => french[word]));
});

// Exercise the real app handlers without a browser or a speech service.
function element() {
  return {
    children: [], options: [], dataset: {}, classList: { toggle() {} },
    add(option) { this.options.push(option); },
    append(...items) { this.children.push(...items); },
    replaceChildren() { this.children = []; },
    querySelector() { return this.children.find(child => !child.disabled); },
    setAttribute() {}, focus() {},
  };
}

const key = "melo-word-post-stamps-v1";
const voice = { lang: "fr_FR" };

let loadCount = 0;

async function openApp(t, saved = []) {
  const storage = new Map([[key, JSON.stringify(saved)]]);
  let nodes;
  const spoken = [];
  const globals = {
    document: {
      getElementById: id => nodes[id] ??= element(),
      createElement: element,
      querySelectorAll: () => [],
    },
    Option: class { constructor(text, value) { this.textContent = text; this.value = value; } },
    matchMedia: () => ({ addEventListener() {} }),
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: {
      cancel() {},
      getVoices: () => [{ lang: "en-US" }, voice],
      speak(utterance) {
        spoken.push(utterance);
        utterance.onstart();
        utterance.onend({ type: "end" });
      },
    },
    addEventListener() {},
    window: globalThis,
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }

  // A new module instance simulates a reload with the same storage.
  async function load() {
    nodes = {};
    await import(`../app.js?load=${++loadCount}`);
    return nodes;
  }
  return { ui: await load(), load, spoken, storage };
}

function selectFrench(ui) {
  const option = ui.languages.options.find(o => o.textContent === "French · Français");
  ui.languages.onchange({ target: option });
}

function play(ui, activity) {
  ui.activities.children.find(button => button.dataset.activity === activity).onclick();
}

test("postcards and listening use the French text, locale and voice", async t => {
  const { ui, spoken } = await openApp(t);
  selectFrench(ui);
  assert.equal(ui.word.textContent, "Bonjour");
  for (const [index, lesson] of lessons.entries()) {
    ui.lessons.onchange({ target: { value: index } });
    for (const [i, prompt] of lesson.words.entries()) {
      if (i) ui.next.onclick();
      ui.listen.onclick();
      const utterance = spoken.at(-1);
      assert.equal(utterance.text, french[prompt]);
      assert.equal(utterance.lang, "fr-FR");
      assert.equal(utterance.voice, voice);
    }
  }
  play(ui, "listening");
  ui.listen.onclick();
  ui.hint.onclick();
  assert.equal(ui.word.textContent, spoken.at(-1).text);
  assert.equal(ui.word.lang, "fr-FR");
  window.speechSynthesis = undefined;
  ui.listen.onclick();
  assert.match(ui.voiceStatus.textContent, /Audio unavailable.*French/);
});

test("picture hunt and memory pairs show French spellings", async t => {
  const { ui } = await openApp(t);
  selectFrench(ui);
  play(ui, "pictures");
  const correct = ui.answers.children.find(button => button.textContent === french[ui.word.textContent]);
  assert.equal(correct.lang, "fr-FR");
  correct.onclick();
  assert.equal(ui.next.disabled, false);

  // Keep the four French tiles followed by their English partners.
  t.mock.method(Math, "random", () => 0.999);
  play(ui, "memory");
  assert.equal(ui.tiles.children.length, 8);
  for (const [i, prompt] of lessons[0].words.entries()) {
    ui.tiles.children[i].onclick();
    assert.equal(ui.tiles.children[i].lang, "fr-FR");
    assert.equal(ui.tiles.children[i].textContent, french[prompt]);
    ui.tiles.children[i + 4].onclick();
  }
  assert.equal(ui.counter.textContent, "4 / 4 pairs");
});

test("quiz stamps survive reload without replacing or duplicating progress", async t => {
  const saved = ["hi-IN/0", "es-MX/1", "pt-BR/2", "zh-CN/0", "ja-JP/1", "ko-KR/2"];
  const { ui, storage, load } = await openApp(t, saved);
  assert.equal(ui.stampCount.textContent, "6 stamps");
  selectFrench(ui);
  assert.equal(ui.lessons.options[0].textContent, "Say hello");
  play(ui, "quiz");
  for (const lesson of [0, 1, 2, 0]) {
    ui.lessons.onchange({ target: { value: lesson } });
    for (let i = 0; i < 4; i++) {
      const answer = ui.answers.children.find(button => french[button.textContent] === ui.word.textContent);
      assert.ok(answer, ui.word.textContent);
      answer.onclick();
      assert.equal(ui.next.disabled, false);
      ui.next.onclick();
    }
  }
  assert.deepEqual(JSON.parse(storage.get(key)), [...saved, "fr-FR/0", "fr-FR/1", "fr-FR/2"]);
  const reloaded = await load();
  assert.equal(reloaded.stampCount.textContent, "9 stamps");
  selectFrench(reloaded);
  assert.deepEqual(reloaded.lessons.options.map(o => o.textContent), lessons.map(l => l.name + " ✓"));
});
