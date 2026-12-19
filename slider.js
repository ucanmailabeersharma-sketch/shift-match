// The sliding selector: a glass thumb that glides to the choice you pick. Tap a choice, drag
// the thumb, or use the arrow keys. Underneath it's a plain group of radio buttons, so screen
// readers and keyboards already know how to use it. This file only moves the thumb.
// The first half is math, which tests/slider.test.js checks. The second half listens.

import { makeSpring } from "./threads.js";

const HZ = 2.1;
const STIFF = (Math.PI * 2 * HZ) ** 2;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const mix = (a, b, t) => a + (b - a) * t;

// boxes: where each choice is, as { left, width }. at: 0 is the first choice, 1 the second, and
// 0.5 is halfway between them. The choices differ in width, so the thumb changes width as it goes.
export function thumbAt(boxes, at) {
  const i = clamp(Math.floor(at), 0, boxes.length - 2);
  const t = clamp(at, 0, boxes.length - 1) - i;
  return { left: mix(boxes[i].left, boxes[i + 1].left, t), width: mix(boxes[i].width, boxes[i + 1].width, t) };
}

// The other way around: which place belongs to this spot on the track, in pixels?
export function placeUnder(boxes, x) {
  const middles = boxes.map((box) => box.left + box.width / 2);
  if (x <= middles[0]) return 0;
  for (let i = 1; i < middles.length; i++) if (x < middles[i]) return i - 1 + (x - middles[i - 1]) / (middles[i] - middles[i - 1]);
  return middles.length - 1;
}

// ---------- on the page ----------

export function startSliders({ document, window }) {
  const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  for (const choices of document.querySelectorAll(".choices")) makeSlider(choices, lessMotion, window);
}

function makeSlider(choices, lessMotion, window) {
  const thumb = choices.querySelector(".thumb");
  const radios = [...choices.querySelectorAll("input")];
  const labels = radios.map((radio) => radio.closest("label"));
  const spring = makeSpring(HZ, 19);
  const picked = () => Math.max(0, radios.findIndex((radio) => radio.checked));
  let boxes = [];
  let target = 0;
  let running = false;
  let before = 0;
  let press = null; // { x, from, moved } while a finger or the mouse is down

  function draw() {
    const { left, width } = thumbAt(boxes, spring.at);
    const stretch = lessMotion.matches ? 0 : Math.min(10, Math.abs(spring.speed) * 1.1); // it stretches a little when it's fast
    thumb.style.width = `${(width + stretch).toFixed(2)}px`;
    thumb.style.translate = `${(left - stretch / 2).toFixed(2)}px`;
  }

  function tick(now) {
    const seconds = Math.min(now - before, 50) / 1000;
    before = now;
    spring.step(seconds, STIFF * target);
    if (!press && Math.abs(spring.at - target) < 0.002 && Math.abs(spring.speed) < 0.02) rest();
    draw();
    running = !!press || spring.at !== target;
    if (running) window.requestAnimationFrame(tick);
  }

  function rest() {
    spring.at = target;
    spring.speed = 0;
  }

  function goTo(place) {
    target = place;
    if (!boxes.length) return;
    if (lessMotion.matches) { rest(); return draw(); }
    if (running) return;
    running = true;
    before = window.performance.now();
    window.requestAnimationFrame(tick);
  }

  // Also runs when the selector first shows up, because a hidden one has no size.
  function measure() {
    if (!choices.offsetWidth) return;
    boxes = labels.map((label) => ({ left: label.offsetLeft, width: label.offsetWidth }));
    if (!press && !running) { target = picked(); rest(); }
    draw();
    choices.dataset.ready = "";
  }
  new window.ResizeObserver(measure).observe(choices);
  choices.addEventListener("change", () => goTo(picked()));

  choices.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    const from = thumbAt(boxes, spring.at);
    const x = event.clientX - choices.getBoundingClientRect().left;
    // Grabbing the thumb moves it from where you hold it. Starting elsewhere brings it to you.
    const onThumb = x >= from.left && x <= from.left + from.width;
    press = { x: event.clientX, hold: onThumb ? x - (from.left + from.width / 2) : 0, moved: false };
  });
  choices.addEventListener("pointermove", (event) => {
    if (!press) return;
    if (!press.moved && Math.abs(event.clientX - press.x) < 4) return;
    if (!press.moved) choices.setPointerCapture(event.pointerId);
    press.moved = true;
    goTo(placeUnder(boxes, event.clientX - choices.getBoundingClientRect().left - press.hold));
  });
  for (const end of ["pointerup", "pointercancel"]) choices.addEventListener(end, (event) => {
    const { moved } = press ?? {};
    press = null;
    if (!moved) return; // a plain tap: the radio button handles it
    if (end === "pointercancel") return goTo(picked());
    const radio = radios[Math.round(target)];
    // The click that follows a drag would pick whatever is under the finger. Skip it.
    const skip = (click) => { click.preventDefault(); click.stopPropagation(); };
    choices.addEventListener("click", skip, { capture: true, once: true });
    window.setTimeout(() => choices.removeEventListener("click", skip, { capture: true }), 0);
    radio.focus({ preventScroll: true }); // so the arrow keys carry on from here
    if (radio.checked) return goTo(picked());
    radio.checked = true;
    radio.dispatchEvent(new window.Event("change", { bubbles: true }));
    event.preventDefault();
  });
  window.addEventListener("pointerup", () => { if (press && !press.moved) press = null; });
}
