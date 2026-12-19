// The home page: one painting that fills the screen, and a camera that travels through it as
// you scroll. The first half is plain math, so tests/stage.test.js can check it. The second
// half puts the answers on the page. painting.js makes the painting live, and threads.js is
// the strings that the words hang on.

import { cutIntoWords } from "./hover.js";
import { PEAR, wakePainting } from "./painting.js";
import { drawThreads, makeString, wordArrival } from "./threads.js";

export const PAINTING = { width: 2800, height: 2064 };
const EDGE = 0.007; // the scan has a thin dark border. Never show it.

// Every stop. touch: the spot in the painting the loose thread reaches for.
// wide and tall: what the camera looks at on a wide screen and on a phone.
//   x and y are places in the painting, from 0 to 1. zoom 1 is the whole painting, cropped.
//   at: where on the screen that place should sit, clear of the words.
// tag: on a wide screen, the bare spot in the painting where the paper tag hangs, so it never
//   covers a face or the thing the words are about.
export const STOPS = [
  { name: "the whole field", touch: [0.726, 0.33], tag: [0.375, 0.3],
    wide: { x: 0.5, y: 0.3, zoom: 1.03, at: [0.5, 0.3] },
    tall: { x: 0.22, y: 0.5, zoom: 1.03, at: [0.5, 0.5] } },
  { name: "ships in the bay", touch: [0.367, 0.345],
    wide: { x: 0.39, y: 0.36, zoom: 2.5, at: [0.64, 0.5] },
    tall: { x: 0.385, y: 0.36, zoom: 1.8, at: [0.5, 0.3] } },
  { name: "a game on the green", touch: [0.407, 0.491], tag: [0.433, 0.518],
    wide: { x: 0.41, y: 0.485, zoom: 3.3, at: [0.35, 0.45] },
    tall: { x: 0.4, y: 0.488, zoom: 2.2, at: [0.5, 0.3] } },
  { name: "the church", touch: [0.726, 0.33], tag: [0.66, 0.365],
    wide: { x: 0.72, y: 0.335, zoom: 3.0, at: [0.66, 0.45] },
    tall: { x: 0.725, y: 0.335, zoom: 2.1, at: [0.5, 0.28] } },
  { name: "cutting the wheat", touch: [0.221, 0.929], tag: [0.247, 0.852],
    wide: { x: 0.21, y: 0.79, zoom: 2.2, at: [0.3, 0.55] },
    tall: { x: 0.205, y: 0.8, zoom: 1.4, at: [0.5, 0.78] } },
  { name: "carrying the sheaves", touch: [0.194, 0.604], tag: [0.15, 0.648],
    wide: { x: 0.205, y: 0.615, zoom: 3.3, at: [0.66, 0.45] },
    tall: { x: 0.21, y: 0.612, zoom: 2.3, at: [0.5, 0.3] } },
  { name: "the man with two jugs", touch: [0.327, 0.726], tag: [0.373, 0.75],
    wide: { x: 0.344, y: 0.7, zoom: 3.2, at: [0.32, 0.55] },
    tall: { x: 0.344, y: 0.7, zoom: 2.1, at: [0.5, 0.76] } },
  { name: "the pear tree", touch: [0.454, 0.131], pear: true, tag: [0.34, 0.239],
    wide: { x: 0.47, y: 0.15, zoom: 2.3, at: [0.7, 0.45] },
    tall: { x: 0.46, y: 0.14, zoom: 1.7, at: [0.5, 0.28] } },
  { name: "the man asleep", touch: [0.608, 0.822], tag: [0.455, 0.849],
    wide: { x: 0.565, y: 0.86, zoom: 2.5, at: [0.66, 0.58] },
    tall: { x: 0.55, y: 0.87, zoom: 1.6, at: [0.5, 0.78] } },
  { name: "lunch", touch: [0.736, 0.709],
    wide: { x: 0.77, y: 0.8, zoom: 2.4, at: [0.67, 0.55] },
    tall: { x: 0.77, y: 0.8, zoom: 1.4, at: [0.5, 0.76] } },
  { name: "the bread", touch: [0.675, 0.902], tag: [0.599, 0.88],
    wide: { x: 0.69, y: 0.896, zoom: 3.4, at: [0.71, 0.6] },
    tall: { x: 0.69, y: 0.9, zoom: 2.1, at: [0.5, 0.8] } },
  { name: "tying the wheat", touch: [0.775, 0.663], tag: [0.783, 0.689],
    wide: { x: 0.76, y: 0.62, zoom: 2.8, at: [0.3, 0.5] },
    tall: { x: 0.785, y: 0.63, zoom: 1.7, at: [0.5, 0.3] } },
  { name: "the far mower", touch: [0.69, 0.541], tag: [0.704, 0.568],
    wide: { x: 0.676, y: 0.545, zoom: 3.3, at: [0.32, 0.5] },
    tall: { x: 0.68, y: 0.545, zoom: 2.1, at: [0.5, 0.3] } },
  { name: "the stacks", touch: [0.882, 0.644], tag: [0.801, 0.691],
    wide: { x: 0.88, y: 0.68, zoom: 2.6, at: [0.66, 0.5] },
    tall: { x: 0.88, y: 0.68, zoom: 1.7, at: [0.5, 0.3] } },
  { name: "the picker in the tree", touch: [0.961, 0.333], tag: [0.864, 0.403],
    wide: { x: 0.93, y: 0.42, zoom: 2.5, at: [0.7, 0.5] },
    tall: { x: 0.93, y: 0.41, zoom: 1.6, at: [0.55, 0.36] } },
  { name: "the whole field again",
    wide: { x: 0.5, y: 0.7, zoom: 1.03, at: [0.5, 0.7] },
    tall: { x: 0.72, y: 0.75, zoom: 1.03, at: [0.5, 0.75] } },
];

export const WIDE = STOPS.map((stop) => stop.wide);
export const TALL = STOPS.map((stop) => stop.tall);
export const TREE = STOPS.findIndex((stop) => stop.pear); // where the pear is still on its branch

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const mix = (a, b, t) => a * (1 - t) + b * t;

// Drift slowly while someone reads, travel in the middle, and slow down at both ends.
export function ease(t) {
  const moving = clamp((t - 0.3) / 0.4, 0, 1);
  return 0.9 * moving * moving * (3 - 2 * moving) + 0.1 * t;
}

// progress 0 is the first stop, 1 the second, and 1.5 is halfway from the second to the third.
export function shotAt(shots, progress) {
  const p = clamp(progress, 0, shots.length - 1);
  const i = Math.min(Math.floor(p), shots.length - 2);
  const t = ease(p - i);
  const [a, b] = [shots[i], shots[i + 1]];
  return {
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    zoom: Math.exp(mix(Math.log(a.zoom), Math.log(b.zoom), t)),
    at: [mix(a.at[0], b.at[0], t), mix(a.at[1], b.at[1], t)],
  };
}

// The painting's size and place, in pixels, for a screen of this size. It always fills it.
export function placePainting(shot, screen) {
  const scale = Math.max(screen.width / PAINTING.width, screen.height / PAINTING.height) * shot.zoom;
  const width = PAINTING.width * scale;
  const height = PAINTING.height * scale;
  const put = (size, room, where, at) => clamp(room * at - size * where, room - size * (1 - EDGE), -size * EDGE);
  return { width, height, left: put(width, screen.width, shot.x, shot.at[0]), top: put(height, screen.height, shot.y, shot.at[1]) };
}

// ---------- the end: the painting hangs inside itself ----------

const BEHIND = { x: 0.3, y: 0.6, zoom: 1.2, at: [0.5, 0.5] }; // the part of the big one you see

// Where the small framed painting ends up.
export function framedPlace(screen) {
  const ratio = PAINTING.width / PAINTING.height;
  const isWide = screen.width > screen.height;
  const width = isWide
    ? Math.min(screen.width * 0.46, screen.height * 0.66 * ratio)
    : Math.min(screen.width * 0.78, screen.height * 0.25 * ratio);
  const height = width / ratio;
  return {
    width,
    height,
    left: isWide ? screen.width * 0.94 - width - width * 0.04 : (screen.width - width) / 2,
    top: isWide ? (screen.height - height) / 2 : screen.height * 0.115,
  };
}

// t goes from 0 (the whole screen is the painting) to 1 (it hangs small, in its frame).
// Both paintings shrink together, as if the camera were walking backward out of the picture.
export function endingAt(t, full, screen) {
  if (t <= 0) return { place: full, ending: null };
  const small = framedPlace(screen);
  const big = placePainting(BEHIND, screen);
  const most = full.width / small.width;
  const size = Math.exp(mix(Math.log(most), 0, t)); // how many times bigger than at the end
  const back = (size - 1) / (most - 1);
  const place = {
    width: small.width * size,
    height: small.height * size,
    left: mix(small.left, full.left, back),
    top: mix(small.top, full.top, back),
  };
  const around = {
    width: big.width * size,
    height: big.height * size,
    left: place.left - ((small.left - big.left) / small.width) * place.width,
    top: place.top - ((small.top - big.top) / small.height) * place.height,
  };
  return { place, ending: { around, rim: place.width * 0.038, night: t } };
}

// ---------- the words ----------

// How visible a stop's words are: all there while you're near it, gone before the next arrive.
// The last words wait until the painting has shrunk into its frame.
export function wordsOpacity(index, progress) {
  if (index === STOPS.length) return clamp((progress - index + 0.32) / 0.2, 0, 1);
  return clamp((0.48 - Math.abs(progress - index)) / 0.2, 0, 1);
}

// The pear falls in step with the camera, so it stays in view all the way down.
export function pearAt(progress) {
  const t = ease(clamp(progress - TREE, 0, 1));
  return {
    x: mix(PEAR.branch[0], PEAR.ground[0], t),
    y: mix(PEAR.branch[1], PEAR.ground[1], t),
    turn: t * 9.1, // a turn and a half, so it ends lying on its side
    size: mix(1, 2.2, t),
  };
}

// ---------- on the page ----------

const MIN_HEIGHT = 440; // a phone on its side is too short for the moving version
const MOST_PIXELS = 3.4e6; // draw a little softer on huge screens, so it stays smooth
const INK = "#12110f";
const CREAM = "#fffaf0";

export const stage = {}; // what's running, so it can be checked from the browser's console

export function startStage({ document, window }) {
  const scenes = document.getElementById("scenes");
  const picture = scenes.querySelector(".picture");
  const still = picture.querySelector("img");
  const canvas = picture.querySelector("canvas");
  const threads = scenes.querySelector(".threads");
  const pen = threads.getContext("2d");
  const blocks = [...scenes.querySelectorAll(".scene")].map((el) => ({ el, words: [], visible: true, note: el.querySelector(".hang") }));
  const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const last = blocks.length - 1; // the ending
  const upright = makeString();
  const level = makeString();
  let drawFrame = null;
  let waking = null;
  let shown = 0; // where the camera is now. It glides toward where the scroll bar is.
  let running = false;
  let before = 0;
  let pointer = null;

  const isLive = () => scenes.classList.contains("is-live");
  const room = () => scenes.offsetHeight - window.innerHeight;
  const wanted = () => clamp(-scenes.getBoundingClientRect().top / room(), 0, 1) * last;
  const screenNow = () => ({ width: picture.clientWidth, height: picture.clientHeight });

  // Cut the text into words, so each one can hang on the strings by itself.
  for (const block of blocks) {
    for (const el of block.el.querySelectorAll("h1, h2, .say p")) cutIntoWords(document, el);
  }

  // Remember where every word rests. Reading this during scrolling would be slow.
  function measure() {
    for (const [n, block] of blocks.entries()) {
      const moving = [...block.el.querySelectorAll(":is(h1, h2, .say) .word, .actions, .events, .small-print")];
      for (const el of moving) el.style.transform = "";
      const base = picture.getBoundingClientRect();
      block.words = moving.map((el) => {
        const box = el.getBoundingClientRect();
        return { el, x: box.left - base.left, y: box.top - base.top + box.height / 2, light: el.classList.contains("word") };
      });
      // Where the strings cross. On a wide screen: beside the words, just under the headline.
      // On a phone: between the words and the picture, above them or below them.
      const head = block.el.querySelector("h1, h2").getBoundingClientRect();
      const text = block.el.querySelector(".say").getBoundingClientRect();
      const button = n === last ? null : block.el.querySelector(".actions");
      const end = (button ?? block.el.querySelector(".say")).getBoundingClientRect();
      const under = end.height ? end.bottom : head.bottom; // tiny phones hide the last text
      const isWide = base.width > base.height;
      const y = isWide ? head.bottom + 20 : block.el.classList.contains("low") ? head.top - 18 : under + 18;
      block.cross = { x: head.left - base.left - (isWide ? 24 : 10), y: y - base.top };
      // Where the loose thread leaves the level string, on its way to the picture
      const toLeft = block.el.classList.contains("right");
      const own = block.el.getBoundingClientRect();
      block.corner = { x: own.left - base.left, y: own.top - base.top }; // the notes are placed from here
      block.leave = isWide ? (toLeft ? block.cross.x : text.right - base.left + 12) : base.width * 0.7;
      // The paper tag has to fit between these two, clear of the words and the window's edge.
      const size = block.note?.offsetWidth ?? 0;
      block.tagFrom = toLeft ? 24 : block.leave + 24;
      block.tagTo = (toLeft ? block.cross.x - 20 : base.width - 48) - size;
    }
  }

  // Pick the moving or the still version. Runs at the start and when the window changes.
  function setUp() {
    const live = !lessMotion.matches && window.innerHeight >= MIN_HEIGHT;
    scenes.classList.toggle("is-live", live);
    if (!live) {
      // Only what this file moved. The bars in the list of events keep their places.
      for (const el of scenes.querySelectorAll("[style]")) if (!el.closest(".event-row")) el.removeAttribute("style");
    } else if (scenes.offsetHeight) {
      for (const block of blocks) block.visible = true; // so the next frame hides all but one
      measure();
      if (!running) shown = wanted();
      waking ??= wake().catch((error) => console.warn("The painting will move without its people.", error));
    }
    run();
  }

  function draw(now) {
    const screen = screenNow();
    const isWide = screen.width > screen.height;
    const time = now / 1000;
    const full = placePainting(shotAt(isWide ? WIDE : TALL, shown), screen);
    const { place, ending } = endingAt(ease(clamp(shown - (last - 1), 0, 1)), full, screen);
    const i = clamp(Math.round(shown), 0, last);
    const sharpness = Math.min(window.devicePixelRatio || 1, 2);

    const shade = [0, 0, 0, 0]; // left, right, top, bottom
    const mist = [0, 0]; // left, top
    blocks.forEach((block, n) => {
      const opacity = wordsOpacity(n, shown);
      const side = ["left", "right", "top", "bottom"].indexOf(block.el.dataset[isWide ? "wide" : "tall"]);
      if (side >= 0) shade[side] = Math.max(shade[side], opacity);
      if (hasDarkWords(block, isWide)) mist[isWide ? 0 : 1] = Math.max(mist[isWide ? 0 : 1], opacity);
      if (!opacity && !block.visible) return;
      block.visible = opacity > 0;
      if (block.note) block.note.style.opacity = 0; // drawStrings shows the right one
      block.el.style.setProperty("--shade", opacity.toFixed(3));
      block.el.style.pointerEvents = opacity > 0.5 ? "auto" : "none";
      hangWords(block, opacity, n, screen);
    });

    if (drawFrame) {
      const soft = Math.min(sharpness, Math.sqrt(MOST_PIXELS / (screen.width * screen.height)));
      drawFrame({ time, place, ...screen, sharpness: soft, shade, mist, pear: pearAt(shown), ending });
    } else {
      still.style.width = `${place.width}px`;
      still.style.transform = `translate(${place.left}px, ${place.top}px)`;
      still.style.outline = ending ? `${ending.rim}px solid #a67c34` : "";
      picture.style.background = ending ? "#1a150d" : "";
    }
    drawStrings(i, { screen, isWide, time, place, ending, sharpness });
  }

  const hasDarkWords = ({ el }, isWide) => el.classList.contains("ink") || (isWide && el.classList.contains("ink-wide"));

  // Each word follows the strings, a little later the further away it is.
  function hangWords({ words }, opacity, n, screen) {
    words.forEach((word, k) => {
      const here = wordArrival(opacity, k, words.length);
      const cross = blocks[n].cross;
      const far = Math.max(0, word.x - cross.x);
      const [across, down] = [clamp(word.x / screen.width, 0, 1), clamp(word.y / screen.height, 0, 1)];
      // Sideways a line moves almost as one, so the spaces between words stay even.
      const dx = upright.bend(down, far / 5000) * 0.55;
      // Up and down the movement travels along the line, like a wave along a rope.
      const dy = level.bend(across, far / 900) * 0.55 + upright.bend(down, far / 900) * 0.3;
      const drop = (1 - here) ** 2 * (shown < n ? -56 : 56); // they fall in, and fall on out
      word.el.style.opacity = clamp(here * 2.5 - 1.5, 0, 1); // only close to its place, so lines never pile up
      word.el.style.transform = `translate(${dx.toFixed(2)}px, ${(dy + drop).toFixed(2)}px)${word.light ? ` rotate(${(dx * 0.05).toFixed(2)}deg)` : ""}`;
    });
  }

  function drawStrings(i, { screen, isWide, time, place, ending, sharpness }) {
    const [w, h] = [Math.round(screen.width * sharpness), Math.round(screen.height * sharpness)];
    if (threads.width !== w || threads.height !== h) Object.assign(threads, { width: w, height: h });
    const block = blocks[i];
    const opacity = wordsOpacity(i, shown);
    // The knot glides from one stop's words to the next.
    const [a, b] = [blocks[Math.floor(shown)], blocks[Math.min(Math.floor(shown) + 1, last)]];
    const t = ease(shown - Math.floor(shown));
    const cross = { x: mix(a.cross.x, b.cross.x, t), y: mix(a.cross.y, b.cross.y, t) };
    const stop = STOPS[i];
    const pear = pearAt(shown);
    const touch = stop?.pear ? [pear.x, pear.y] : stop?.touch; // the pear takes its thread along
    const anchor = touch && { x: place.left + touch[0] * place.width, y: place.top + touch[1] * place.height };
    const bare = block.note && stop?.tag;
    const tag = bare && isWide && {
      x: clamp(place.left + bare[0] * place.width, block.tagFrom, Math.max(block.tagFrom, block.tagTo)) + upright.bend(0.5, 0.2) * 0.8,
      y: place.top + bare[1] * place.height,
    };
    const onSky = hasDarkWords(block, isWide);
    document.body.dataset.tone = onSky ? "ink" : "cream"; // the top bar stays, so it has to match
    const hang = drawThreads(pen, {
      ...screen, sharpness, time,
      color: onSky ? INK : CREAM,
      upright, level, cross,
      travel: clamp(shown - i + 0.5, 0, 1),
      leave: mix(a.leave, b.leave, t),
      // At the end the level string stops at the frame instead of crossing the small painting.
      levelTo: ending && isWide ? mix(screen.width, place.left - ending.rim, ending.night) : screen.width,
      anchor,
      tag,
      reach: opacity,
      rail: isWide ? { stops: blocks.length, at: shown } : null,
    });
    if (!hang) return;
    const swing = upright.bend(0.5, 0.2) * 0.25 - 1.5;
    block.note.style.opacity = hang.shown;
    block.note.style.transform = `translate(${(hang.x - block.corner.x).toFixed(1)}px, ${(hang.y - block.corner.y).toFixed(1)}px) rotate(${swing.toFixed(2)}deg)`;
  }

  function tick(now) {
    const box = scenes.getBoundingClientRect();
    running = isLive() && box.height > 0 && box.bottom > 0 && !document.hidden;
    if (!running) return;
    const passed = Math.min(now - before, 100);
    before = now;
    const was = shown;
    shown += (wanted() - shown) * (1 - Math.exp(-passed / 200));
    // Scrolling pulls the strings: the faster, the harder.
    const pull = clamp((shown - was) / Math.max(passed, 1), -0.004, 0.004);
    upright.pull(pull * 9000);
    level.pull(pull * -7000);
    upright.step(now / 1000, passed / 1000);
    level.step(now / 1000, passed / 1000);
    draw(now);
    window.requestAnimationFrame(tick);
  }

  function run() {
    if (running) return;
    running = true;
    before = window.performance.now();
    window.requestAnimationFrame(tick);
  }

  for (const event of ["scroll", "pagechange"]) window.addEventListener(event, run, { passive: true });
  window.addEventListener("pagechange", () => scenes.offsetHeight && setUp());
  window.addEventListener("resize", setUp);
  document.addEventListener("visibilitychange", run);
  lessMotion.addEventListener("change", setUp);
  document.fonts?.ready.then(() => isLive() && measure());

  // Move the mouse across a string and it twangs.
  scenes.addEventListener("pointermove", (event) => {
    const cross = blocks[clamp(Math.round(shown), 0, last)].cross;
    if (pointer && cross) {
      if ((pointer.x - cross.x) * (event.clientX - cross.x) < 0) upright.pull(clamp((event.clientX - pointer.x) * 9, -260, 260));
      if ((pointer.y - cross.y) * (event.clientY - cross.y) < 0) level.pull(clamp((event.clientY - pointer.y) * 9, -260, 260));
    }
    pointer = { x: event.clientX, y: event.clientY };
  }, { passive: true });

  // Keyboard: tabbing to something in a stop that's out of view scrolls to that stop.
  blocks.forEach(({ el }, n) => el.addEventListener("focusin", () => {
    if (isLive() && Math.abs(wanted() - n) > 0.2) window.scrollTo(0, scenes.offsetTop + (room() * n) / last);
  }));

  // The still picture shows until the big one has loaded. Without WebGL it stays, and moves.
  async function wake() {
    const big = new window.Image();
    big.src = `art/harvesters-${window.innerWidth > 700 ? 3800 : 2800}.jpg`;
    await big.decode();
    drawFrame = wakePainting(canvas, big);
    picture.classList.add("is-awake");
  }
  // The graphics chip can drop the painting, for example after the laptop sleeps.
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault(); // ask for it back
    drawFrame = null;
    picture.classList.remove("is-awake");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    waking = wake().catch((error) => console.warn("The painting will move without its people.", error));
  });

  setUp();
  Object.assign(stage, {
    jump: (p) => { window.scrollTo(0, scenes.offsetTop + (room() * p) / last); shown = p; draw(window.performance.now()); },
    awake: () => !!drawFrame,
    measure,
  });
}
