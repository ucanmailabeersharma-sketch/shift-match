// The words that move under the mouse: the physics in hover.js.

import test from "node:test";
import assert from "node:assert/strict";
import { cutIntoWords, letGo, makeWord, settle, stir } from "../hover.js";

const line = () => Array.from({ length: 8 }, makeWord);
const run = (words, seconds) => { let moving; for (let t = 0; t < seconds; t += 1 / 60) moving = settle(words, 1 / 60); return moving; };

test("the touched word moves most, its neighbors less, and far words not at all", () => {
  const words = line();
  stir(words, 3, 12, 0, 44);
  run(words, 0.1);
  const moved = words.map((w) => Math.abs(w.x.at));
  assert.ok(moved[3] > 2);
  assert.ok(moved[3] > moved[4] && moved[4] > moved[5] && moved[5] > moved[6]);
  assert.equal(moved[7], 0);
  assert.equal(moved[2], moved[4]);
});

test("a word lifts while the mouse is on it, and everything comes to rest after", () => {
  const words = line();
  stir(words, 0, 0, 0, 80);
  run(words, 3);
  assert.ok(Math.abs(words[0].y.at + 10.4) < 0.2);
  stir(words, 0, 20, 20, 80);
  letGo(words);
  assert.equal(run(words, 4), false);
  for (const w of words) assert.ok(Math.hypot(w.x.at, w.y.at) < 0.1);
});

test("shaking the mouse can't throw words away, and small text moves less", () => {
  const wild = line();
  for (let i = 0; i < 200; i++) { stir(wild, 2, i % 2 ? 900 : -900, 900, 100); settle(wild, 1 / 60); }
  for (const w of wild) assert.ok(Math.abs(w.x.at) <= 52 && Math.abs(w.y.at) <= 52);
  const [small, big] = [line(), line()];
  stir(small, 0, 10, 0, 16); stir(big, 0, 10, 0, 60);
  run(small, 0.1); run(big, 0.1);
  assert.ok(small[0].x.at < big[0].x.at / 2);
});

test("text is cut into words once, however often it's asked for", () => {
  const element = () => ({
    dataset: {}, kids: [], text: "", attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...more) { this.kids.push(...more); },
    replaceChildren(...more) { this.kids = more; },
    get textContent() { return this.text + this.kids.map((k) => k.textContent ?? k).join(""); },
    set textContent(value) { this.text = value; },
  });
  const document = { createElement: element };
  const title = Object.assign(element(), { text: "Post an event" });
  cutIntoWords(document, title);
  cutIntoWords(document, title);
  const [spoken, seen] = title.kids;
  assert.equal(spoken.textContent, "Post an event");
  assert.equal(seen.attributes["aria-hidden"], "true");
  assert.deepEqual(seen.kids.map((k) => k.textContent ?? k), ["Post", " ", "an", " ", "event"]);
});
