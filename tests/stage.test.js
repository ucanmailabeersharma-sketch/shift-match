// The home page's camera math: where the painting goes for each scroll position, and the
// promises the moving version makes (it fills the screen, one set of words at a time).

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { PAINTING, STOPS, TALL, TREE, WIDE, ease, endingAt, framedPlace, pearAt, placePainting, shotAt, wordsOpacity } from "../stage.js";
import { FIGURES, PEAR } from "../painting.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const LAST = WIDE.length - 1;
const SCREENS = [
  ["narrow pane", TALL, 278, 814], ["phone", TALL, 375, 812], ["small phone", TALL, 320, 568],
  ["tablet", TALL, 768, 1024], ["laptop", WIDE, 1280, 860], ["wide screen", WIDE, 2560, 1080],
];
const steps = Array.from({ length: LAST * 20 + 1 }, (_, i) => i / 20);

// The scan's border is at most 0.65% of the painting, measured on the museum's file.
test("the painting always covers the whole screen, and its dark border never shows", () => {
  for (const [name, shots, width, height] of SCREENS) {
    for (const p of steps) {
      const place = placePainting(shotAt(shots, p), { width, height });
      const where = `${name} at ${p}`;
      assert.ok(place.left <= -place.width * 0.0069, where + " left");
      assert.ok(place.top <= -place.height * 0.0069, where + " top");
      assert.ok(place.left + place.width * 0.9931 >= width, where + " right");
      assert.ok(place.top + place.height * 0.9931 >= height, where + " bottom");
      assert.ok(Math.abs(place.width / place.height - PAINTING.width / PAINTING.height) < 1e-9, where + " stretched");
    }
  }
});

test("there's one set of words for every stop, plus the ending", () => {
  const scenes = [...html.matchAll(/<div class="scene[ "][^>]*>/g)];
  assert.equal(scenes.length, STOPS.length + 1);
});

test("the camera is on each stop when it gets there, and only drifts while you read", () => {
  for (const shots of [WIDE, TALL]) {
    shots.forEach((shot, i) => {
      const here = shotAt(shots, i);
      for (const key of ["x", "y", "zoom"]) assert.ok(Math.abs(here[key] - shot[key]) < 1e-9, key);
      if (i) assert.ok(Math.abs(shotAt(shots, i - 0.25).x - shot.x) < 0.03 * Math.abs(shots[i - 1].x - shot.x) + 1e-9);
    });
    assert.deepEqual(shotAt(shots, -5), shotAt(shots, 0));
    assert.deepEqual(shotAt(shots, 99), shotAt(shots, LAST));
  }
  assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-9 && ease(0) === 0 && Math.abs(ease(1) - 1) < 1e-9);
});

test("only one stop's words show at a time, and they stay for most of the way", () => {
  for (const p of steps) {
    const visible = [...WIDE, 0].filter((_, i) => wordsOpacity(i, p) > 0);
    assert.ok(visible.length <= 1, String(p));
  }
  for (let i = 0; i < WIDE.length; i++) for (const off of [-0.27, 0, 0.27]) assert.equal(wordsOpacity(i, i + off), 1);
  // The last words wait for the frame, and are all there before the page ends.
  assert.equal(wordsOpacity(WIDE.length, WIDE.length - 0.33), 0);
  assert.equal(wordsOpacity(WIDE.length, WIDE.length - 0.11), 1);
});

test("the spot each thread reaches for is on the screen", () => {
  for (const [name, shots, width, height] of [["laptop", WIDE, 1280, 860], ["another laptop", WIDE, 1440, 800], ["monitor", WIDE, 1920, 1000]]) {
    STOPS.forEach(({ name: stop, touch }, i) => {
      if (!touch) return;
      const place = placePainting(shotAt(shots, i), { width, height });
      const [x, y] = [place.left + touch[0] * place.width, place.top + touch[1] * place.height];
      assert.ok(x > 0 && x < width && y > 0 && y < height, `${stop} on a ${name}: ${Math.round(x)}, ${Math.round(y)}`);
    });
  }
});

test("every stop with a paper tag has a place for it, on the screen", () => {
  const scenes = html.split(/<div class="scene(?=[ "])/).slice(1);
  STOPS.forEach(({ name, tag }, i) => {
    assert.equal((scenes[i].match(/class="hang"/g) ?? []).length, tag ? 1 : 0, name);
    if (!tag) return;
    const place = placePainting(shotAt(WIDE, i), { width: 1280, height: 860 });
    const [x, y] = [place.left + tag[0] * place.width, place.top + tag[1] * place.height];
    assert.ok(x > 0 && x < 1200 && y > 64 && y < 820, `${name}: ${Math.round(x)}, ${Math.round(y)}`);
  });
});

test("at the end the painting shrinks into its frame, and the big one always fills the screen", () => {
  for (const [name, shots, width, height] of SCREENS) {
    const screen = { width, height };
    const full = placePainting(shotAt(shots, LAST), screen);
    assert.deepEqual(endingAt(0, full, screen), { place: full, ending: null });
    let before = Infinity;
    for (let t = 0.02; t <= 1.0001; t += 0.02) {
      const { place, ending: { around } } = endingAt(Math.min(t, 1), full, screen);
      const where = `${name} at ${t.toFixed(2)}`;
      assert.ok(place.width < before, where + " keeps shrinking");
      before = place.width;
      assert.ok(around.left <= 0.5 && around.top <= 0.5, where + " top left");
      assert.ok(around.left + around.width >= width - 0.5 && around.top + around.height >= height - 0.5, where + " bottom right");
    }
    const { place } = endingAt(1, full, screen);
    const small = framedPlace(screen);
    for (const key of ["left", "top", "width", "height"]) assert.ok(Math.abs(place[key] - small[key]) < 0.5, `${name} ${key}`);
    const rim = small.width * 0.038;
    assert.ok(small.left - rim > 0 && small.left + small.width + rim < width && small.top - rim > 0, name + ": the frame fits");
  }
});

test("the pear hangs on its branch, falls, stays down, and is in view the whole way", () => {
  assert.deepEqual([pearAt(0).x, pearAt(0).y], PEAR.branch);
  assert.deepEqual([pearAt(LAST).x, pearAt(LAST).y], PEAR.ground);
  for (const [name, shots, width, height] of SCREENS) {
    for (let p = TREE; p <= TREE + 1; p += 0.05) {
      const place = placePainting(shotAt(shots, p), { width, height });
      const pear = pearAt(p);
      const [x, y] = [place.left + pear.x * place.width, place.top + pear.y * place.height];
      assert.ok(x > 0 && x < width && y > 0 && y < height, `${name} at ${p.toFixed(2)}: ${Math.round(x)}, ${Math.round(y)}`);
    }
  }
});

test("everyone who moves is inside the painting and moves only a little", () => {
  for (const { who, at, size, turn = 0, grow = 0, every } of FIGURES) {
    assert.ok(at.every((n) => n > 0 && n < 1) && size.every((n) => n > 0 && n < 0.15), who);
    assert.ok(turn <= 0.12 && grow <= 0.06 && turn + grow > 0, who);
    assert.ok(every >= 2.5, who + " would look frantic");
  }
});

test("the painting files are there, and the page credits it", () => {
  for (const size of [1600, 2800, 3800]) assert.ok(existsSync(new URL(`../art/harvesters-${size}.jpg`, import.meta.url)));
  assert.match(html, /Pieter Bruegel the Elder, 1565/);
});
