// The strings on the home page: they swing, they settle, and the words arrive in order.

import test from "node:test";
import assert from "node:assert/strict";
import { makeSpring, makeString, onThread, wordArrival } from "../threads.js";

const run = (thing, seconds, dt = 1 / 60, from = 0) => {
  for (let t = from; t < from + seconds; t += dt) thing.step(t, dt);
};

test("a spring swings past its resting place and then settles", () => {
  const spring = makeSpring(1, 2.6);
  spring.speed = 200;
  let [most, least] = [0, 0];
  for (let i = 0; i < 360; i++) {
    const at = spring.step(1 / 60);
    most = Math.max(most, at);
    least = Math.min(least, at);
  }
  assert.ok(most > 10 && least < -3, "it swings both ways");
  assert.ok(Math.abs(spring.at) < 0.1, "six seconds later it's still");
});

test("wild scrolling and slow frames can't throw the words off the screen", () => {
  for (const dt of [1 / 120, 1 / 60, 0.1]) {
    const string = makeString();
    for (let i = 0; i < 300; i++) {
      string.pull(i % 7 ? 36 : -36);
      string.step(i * dt, dt);
      for (const along of [0.2, 0.5, 0.8]) assert.ok(Math.abs(string.bend(along)) < 90, `${dt} ${along}`);
    }
  }
});

test("both ends of a string stay put, and words further away move later", () => {
  const string = makeString();
  run(string, 0.5);
  string.pull(300);
  run(string, 0.1, 1 / 60, 0.5);
  assert.ok(Math.abs(string.bend(0)) < 1e-9 && Math.abs(string.bend(1)) < 1e-9);
  assert.ok(Math.abs(string.bend(0.5)) > Math.abs(string.bend(0.5, 0.2)) + 3, "the wave hasn't reached the far words yet");
});

test("words arrive one after another, and all are there at the end", () => {
  const half = Array.from({ length: 10 }, (_, i) => wordArrival(0.5, i, 10));
  assert.ok(half.every((n, i) => !i || n <= half[i - 1]));
  assert.ok(half[0] === 1 && half[9] === 0);
  for (let i = 0; i < 10; i++) assert.equal(wordArrival(1, i, 10), 1);
  for (let i = 0; i < 10; i++) assert.equal(wordArrival(0, i, 10), 0);
  assert.equal(wordArrival(1, 0, 1), 1);
});

test("the loose thread starts at the words, ends at the painting, and sags between", () => {
  const [a, b] = [{ x: 10, y: 100 }, { x: 210, y: 100 }];
  assert.deepEqual(onThread(a, b, 40, 0), a);
  assert.deepEqual(onThread(a, b, 40, 1), b);
  assert.equal(onThread(a, b, 40, 0.5).y, 120);
});
