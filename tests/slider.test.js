// The sliding selector's math in slider.js, and its markup.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeUnder, thumbAt } from "../slider.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const boxes = [{ left: 4, width: 60 }, { left: 64, width: 56 }, { left: 120, width: 140 }];

test("the thumb sits exactly on a choice, and glides and widens between two", () => {
  boxes.forEach((box, i) => assert.deepEqual(thumbAt(boxes, i), box));
  assert.deepEqual(thumbAt(boxes, 1.5), { left: 92, width: 98 });
  assert.deepEqual(thumbAt(boxes, -3), boxes[0]); // a fast spring can overshoot
  assert.deepEqual(thumbAt(boxes, 9), boxes[2]);
});

test("a finger on the middle of a choice means that choice, and past the ends means the last one", () => {
  boxes.forEach(({ left, width }, i) => assert.equal(placeUnder(boxes, left + width / 2), i));
  assert.equal(placeUnder(boxes, -50), 0);
  assert.equal(placeUnder(boxes, 900), 2);
  for (let x = 0; x < 260; x++) assert.ok(placeUnder(boxes, x + 1) >= placeUnder(boxes, x));
});

test("every sliding selector is a labeled group of radio buttons", () => {
  const groups = html.match(/<fieldset[^]*?<\/fieldset>/g);
  assert.equal(groups.length, 2);
  for (const group of groups) {
    assert.match(group, /<legend/);
    assert.match(group, /class="thumb" aria-hidden="true"/);
    assert.ok(group.match(/<label><input type="radio"/g).length >= 2);
  }
});
