// Words that move under the mouse. The word you touch lifts and leans the way you're going,
// and its neighbors follow, less and less, like a row of things hanging on one string.
// The first half is the physics, which tests/hover.test.js checks. The second half listens.
// Only for a mouse: a finger would cover the words. And never for people who asked for less motion.

import { makeSpring } from "./threads.js";

const HZ = 1.2;
const STIFF = (Math.PI * 2 * HZ) ** 2;
const REACH = [1, 0.58, 0.3, 0.12]; // how much the word itself moves, then its neighbors
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

const SOFT = 0.07; // seconds. A push spreads out over this long, so nothing jerks into motion.
export const makeWord = () => ({ x: makeSpring(HZ, 8.5), y: makeSpring(HZ, 8.5), lift: 0, push: [0, 0] });

// The mouse passed over word number `index`, moving dx and dy pixels. size: the letters' height.
export function stir(words, index, dx, dy, size) {
  const strength = clamp(size / 44, 0.35, 1.2); // small text moves less, so it stays readable
  words.forEach((word, i) => {
    const part = REACH[Math.abs(i - index)] ?? 0;
    word.lift = -0.13 * size * part;
    word.push[0] += clamp(dx, -24, 24) * 6.5 * strength * part;
    word.push[1] += clamp(dy, -24, 24) * 4.5 * strength * part;
  });
}

export const letGo = (words) => words.forEach((word) => (word.lift = 0));

// One frame. Returns false once everything has come to rest.
export function settle(words, seconds) {
  let moving = false;
  const part = 1 - Math.exp(-seconds / SOFT);
  for (const word of words) {
    for (const [i, spring] of [word.x, word.y].entries()) {
      spring.speed += word.push[i] * part;
      word.push[i] *= 1 - part;
    }
    word.x.step(seconds);
    word.y.step(seconds, STIFF * word.lift);
    const left = Math.abs(word.x.at) + Math.abs(word.y.at - word.lift) + (Math.abs(word.x.speed) + Math.abs(word.y.speed) + Math.abs(word.push[0]) + Math.abs(word.push[1])) / 20;
    if (left > 0.08) moving = true;
  }
  return moving;
}

// ---------- on the page ----------

// Cuts an element's text into words that can move one by one. Screen readers get the sentence
// in one piece, because some of them would stop at every cut-out word.
export function cutIntoWords(document, el) {
  if (el.dataset.words === "cut") return; // stage.js has done the home page's already
  const pieces = el.textContent.trim().split(/\s+/);
  const span = (className, textContent) => Object.assign(document.createElement("span"), { className, textContent });
  const seen = span("seen", "");
  seen.setAttribute("aria-hidden", "true");
  seen.append(...pieces.flatMap((text, i) => (i ? [" ", span("word", text)] : [span("word", text)])));
  el.replaceChildren(span("spoken", pieces.join(" ")), seen);
  el.dataset.words = "cut";
}

export function startHover({ document, window }) {
  for (const el of document.querySelectorAll("[data-words]")) cutIntoWords(document, el);

  const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const groups = new Map(); // a line of text -> its words, only while it moves
  let current = null;
  let running = false;
  let before = 0;

  function tick(now) {
    const seconds = Math.min(now - before, 50) / 1000;
    before = now;
    for (const [el, { spans, words }] of groups) {
      const moving = settle(words, seconds);
      const done = !moving && el !== current;
      spans.forEach((span, i) => {
        const { x, y } = words[i];
        // Not `transform`: on the home page the strings already use that one.
        span.style.translate = done ? "" : `${x.at.toFixed(2)}px ${y.at.toFixed(2)}px`;
        span.style.rotate = done ? "" : `${clamp(x.at * 0.16, -2.5, 2.5).toFixed(2)}deg`;
      });
      if (done) groups.delete(el);
    }
    running = groups.size > 0;
    if (running) window.requestAnimationFrame(tick);
  }

  document.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || lessMotion.matches || !event.target.closest) return;

    // The glass catches the light where the mouse is.
    const glass = event.target.closest(".glass");
    if (glass) {
      const box = glass.getBoundingClientRect();
      glass.style.setProperty("--x", `${Math.round(event.clientX - box.left)}px`);
      glass.style.setProperty("--y", `${Math.round(event.clientY - box.top)}px`);
    }

    const el = event.target.closest("[data-words]");
    if (current && current !== el && groups.has(current)) letGo(groups.get(current).words);
    current = el;
    if (!el) return;
    if (!groups.has(el)) {
      const spans = [...el.querySelectorAll(".word")];
      groups.set(el, { spans, words: spans.map(makeWord), size: parseFloat(window.getComputedStyle(el).fontSize) });
    }
    const { spans, words, size } = groups.get(el);
    let index = spans.indexOf(event.target.closest(".word"));
    if (index < 0) {
      // Between two words, or on the edge of a button: take the nearest word.
      const away = spans.map((span) => {
        const box = span.getBoundingClientRect();
        return Math.hypot(event.clientX - (box.left + box.right) / 2, event.clientY - (box.top + box.bottom) / 2);
      });
      index = away.indexOf(Math.min(...away));
    }
    stir(words, index, event.movementX, event.movementY, size);
    if (running) return;
    running = true;
    before = window.performance.now();
    window.requestAnimationFrame(tick);
  }, { passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    if (current && groups.has(current)) letGo(groups.get(current).words);
    current = null;
  });
}
