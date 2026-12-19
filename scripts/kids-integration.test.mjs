import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { auditIntegration, CODE_QUEST_BASE } from "./audit-kids-integration.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
test("Home leads to Kids and all four launcher cards retain their routes and styling", async () => {
  const home = await read("sites/home/index.html");
  const kids = await read("sites/kids/index.html");
  const css = await read("sites/kids/styles.css");
  assert.match(home, /href="https:\/\/kids\.melo\.ink"/);
  const cards = [...kids.matchAll(/<a class="site-card ([^"]+)" href="([^"]+)"/g)].map(match => [match[1], match[2]]);
  assert.deepEqual(cards, [["code-quest", "code-quest/"], ["santa", "santa/"], ["hindi", "hindi/"], ["portugal", "portugal/"]]);
  for (const [name, href] of cards) {
    assert.ok((await read(`sites/kids/${href}index.html`)).includes("<title>"));
    assert.ok(css.includes(`.${name} .card-icon`));
  }
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?grid-template-columns: 1fr/);
  assert.match(css, /\.site-card:focus-visible/);
});

test("submission audit checks the supplied Code Quest base without freezing future feature CI", () => {
  let received;
  auditIntegration(args => { received = args; return ""; });
  assert.equal(received[0], "diff");
  assert.equal(received[1], CODE_QUEST_BASE);
  assert.ok(received.includes("sites/kids/code-quest"));
  assert.throws(() => auditIntegration(() => "sites/kids/code-quest/app.js\n"), /protected/);
});
