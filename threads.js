// The threads: thin lines that behave like plucked strings, and the words that hang on them.
// Scrolling pulls the strings. They swing back, and every word follows a moment later, the
// ones further from the string later still, so a movement runs through the text like a wave.
// The first half is the physics, which tests/threads.test.js checks. The second half draws.

const TAU = Math.PI * 2;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const MOST = 52; // pixels. However hard someone scrolls, the words must stay readable.

// A weight on a spring. `hz` is how often it swings in a second, `damp` how soon it settles.
export function makeSpring(hz, damp) {
  const stiff = (TAU * hz) ** 2;
  return {
    at: 0,
    speed: 0,
    // Small steps keep it from blowing up after a slow frame.
    step(seconds, push = 0) {
      const steps = Math.max(1, Math.ceil(seconds / 0.008));
      const dt = seconds / steps;
      for (let i = 0; i < steps; i++) {
        this.speed += (push - stiff * this.at - damp * this.speed) * dt;
        this.at += this.speed * dt;
      }
      if (Math.abs(this.at) > MOST) {
        this.at = Math.sign(this.at) * MOST;
        this.speed = 0;
      }
      return this.at;
    },
  };
}

// A string fixed at both ends moves as a few simple waves added together: one belly, and an S.
// It remembers the last second, so things can follow it late.
export function makeString() {
  const belly = makeSpring(0.95, 2.6);
  const curl = makeSpring(1.9, 3.4);
  const past = []; // [time, belly, curl], newest last
  return {
    pull(push) {
      belly.speed += push;
      curl.speed -= push * 0.9;
    },
    step(now, seconds) {
      belly.step(seconds);
      curl.step(seconds);
      past.push([now, belly.at, curl.at]);
      while (past.length > 2 && past[0][0] < now - 1) past.shift();
    },
    // How far the string is from its resting place. along: 0 is one end, 1 the other.
    bend(along, late = 0) {
      if (!past.length) return 0;
      const when = past.at(-1)[0] - late;
      let i = past.length - 1;
      while (i > 0 && past[i][0] > when) i--;
      const [time, a, b] = past[i];
      const idle = 1.6 * Math.sin(time * 0.8 + along * 5); // never perfectly still
      return Math.sin(Math.PI * along) * (a + idle) + Math.sin(TAU * along) * b * 0.6;
    },
  };
}

// How far along one word is: 0 not here yet, 1 in place. The first words arrive first.
export function wordArrival(opacity, index, count) {
  const turn = (count > 1 ? index / (count - 1) : 0) * 0.6;
  return clamp((opacity - turn) / 0.4, 0, 1);
}

// A point on the loose thread between the words and something in the painting.
export function onThread(from, to, sag, t) {
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + sag };
  const u = 1 - t;
  return {
    x: u * u * from.x + 2 * u * t * middle.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * middle.y + t * t * to.y,
  };
}

// ---------- drawing ----------

// A four-pointed star, like a glint where two strings cross.
function star(pen, x, y, size) {
  pen.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? size * 0.2 : size;
    const a = (i * Math.PI) / 4;
    pen.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  pen.closePath();
  pen.fill();
}

// Everything is in page pixels. Returns where the paper tag's hole is, if this stop has one.
export function drawThreads(pen, {
  width, height, sharpness, time, color, upright, level, cross, leave, levelTo, travel, anchor, tag, reach, rail,
}) {
  pen.setTransform(sharpness, 0, 0, sharpness, 0, 0);
  pen.clearRect(0, 0, width, height);
  pen.strokeStyle = color;
  pen.fillStyle = color;
  pen.lineCap = "round";

  // The two strings the words hang on
  pen.globalAlpha = 0.42;
  pen.lineWidth = 1;
  pen.beginPath();
  for (let y = 0; y <= height + 24; y += 24) pen.lineTo(cross.x + upright.bend(y / height), y);
  pen.stroke();
  pen.beginPath();
  for (let x = 0; x < levelTo + 24; x += 24) pen.lineTo(Math.min(x, levelTo), cross.y + level.bend(Math.min(x, levelTo) / width) * 0.6);
  pen.stroke();

  // A brighter stretch that travels along the level one as you scroll through a stop
  const from = cross.x;
  const until = cross.x + (levelTo - cross.x) * travel;
  pen.globalAlpha = 0.95;
  pen.lineWidth = 1.5;
  pen.beginPath();
  for (let x = from; x < until; x += 12) pen.lineTo(x, cross.y + level.bend(x / width) * 0.6);
  pen.lineTo(until, cross.y + level.bend(until / width) * 0.6);
  pen.stroke();

  const knot = { x: cross.x + upright.bend(cross.y / height), y: cross.y + level.bend(cross.x / width) * 0.6 };
  pen.globalAlpha = 1;
  star(pen, knot.x, knot.y, 8 + 1.2 * Math.sin(time * 2.4));

  // The loose thread, from the end of the words to something in the painting
  let hang = null;
  if (anchor && reach > 0) {
    const start = { x: leave, y: cross.y + level.bend(leave / width) * 0.6 };
    const gap = Math.hypot(anchor.x - start.x, anchor.y - start.y);
    const sag = Math.min(90, gap * 0.16) + upright.bend(0.5, 0.1) * 1.4 + 5 * Math.sin(time * 1.1);
    pen.globalAlpha = 0.85;
    pen.lineWidth = 1.25;
    pen.beginPath();
    // It stops at the ring around the thing it points to, so it never covers it.
    const RING = 20;
    const whole = Math.max(0, 1 - RING / Math.max(gap, 1));
    for (let i = 0; i <= 40; i++) {
      const p = onThread(start, anchor, sag, (i / 40) * Math.min(reach, whole));
      pen.lineTo(p.x, p.y);
    }
    pen.stroke();
    const ring = clamp((reach - whole) / Math.max(1 - whole, 0.02), 0, 1);
    if (ring > 0) {
      pen.beginPath();
      pen.arc(anchor.x, anchor.y, RING + Math.sin(time * 1.7), -Math.PI / 2, -Math.PI / 2 + TAU * ring);
      pen.stroke();
    }
    // The tag hangs from the loose thread on a short thread of its own.
    if (tag) {
      const t = clamp((tag.x - start.x) / ((anchor.x - start.x) || 1), 0.12, 0.88);
      const knotted = onThread(start, anchor, sag, t);
      const hole = { x: tag.x, y: Math.max(tag.y, knotted.y + 14) };
      const grown = clamp((reach - t) / 0.12, 0, 1);
      pen.lineWidth = 1;
      pen.beginPath();
      pen.moveTo(knotted.x, knotted.y);
      pen.lineTo(knotted.x + (hole.x - knotted.x) * grown, knotted.y + (hole.y - knotted.y) * grown);
      pen.stroke();
      hang = { ...hole, shown: grown };
    }
  }

  // The little ruler at the side: one tick for every stop, longer near where you are
  if (rail) {
    const gapY = Math.min(26, (height * 0.5) / rail.stops);
    const top = height / 2 - ((rail.stops - 1) * gapY) / 2;
    pen.lineWidth = 1;
    for (let i = 0; i < rail.stops; i++) {
      const near = clamp(1 - Math.abs(rail.at - i) / 2.5, 0, 1);
      const y = top + i * gapY;
      pen.globalAlpha = (0.4 + 0.6 * near);
      pen.beginPath();
      pen.moveTo(width, y);
      pen.lineTo(width - 8 - 20 * near * near, y);
      pen.stroke();
    }
  }
  return hang;
}
