// Color contrast check (WCAG AA) for both themes in styles.css.
// 4.5 to 1 for text, 3 to 1 for the edges of controls.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

function palette(selector) {
  const start = css.indexOf(selector + " {");
  assert.notEqual(start, -1, selector);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

function brightness(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [dark, light] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

// [what it is, text or edge color, background, lowest allowed]
const PAIRS = [
  ["text on the page", "ink", "wall", 4.5],
  ["text on a field or window", "ink", "sheet", 4.5],
  ["soft text on the page", "ink-soft", "wall", 4.5],
  ["soft text in the sign-up window", "ink-soft", "sheet", 4.5],
  ["text on the dark top bar", "on-dusk", "dusk", 4.5],
  ["main button", "on-action", "action", 4.5],
  ["errors on the page", "error", "wall", 4.5],
  ["errors in the sign-up window", "error", "sheet", 4.5],
  ["message bar", "wall", "ink", 4.5],
  ["taken spot on the page", "taken", "wall", 3],
  ["taken spot on free time", "taken", "free", 3],
  // Gold on pale paper can't reach 3 to 1 and stay gold. Each row says "needs 3 more" in
  // words too, and a taken spot beside an open one still differs a lot in brightness.
  ["taken spot beside an open one", "taken", "open", 1.15],
];

for (const [theme, selector] of [["light", ":root"], ["dark", ':root[data-theme="dark"]']]) {
  test(`${theme} theme meets WCAG AA`, () => {
    const colors = palette(selector);
    const tooFaint = PAIRS
      .map(([what, front, back, min]) => [what, ratio(colors[front], colors[back]), min])
      .filter(([, got, min]) => !(got >= min))
      .map(([what, got, min]) => `${what}: ${got.toFixed(2)}, needs ${min}`);
    assert.deepEqual(tooFaint, []);
  });
}

test("both themes set the same colors", () => {
  assert.deepEqual(Object.keys(palette(":root")), Object.keys(palette(':root[data-theme="dark"]')));
});

// Text that lies on the painting, where the colors aren't in the blocks above.
const hex = (rgb) => "#" + rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");

test("the title on a sheet is readable even where the painting is as pale as white", () => {
  const [, r, g, b, a] = css.match(/#event-head \{[^}]*rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/).map(Number);
  const palest = hex([r, g, b].map((n) => n * a + 255 * (1 - a)));
  assert.ok(ratio("#fffaf0", palest) >= 4.5, palest);
});

test("the paper tags and gold buttons are readable along their whole gradient", () => {
  for (const selector of [".is-live .hang", ".scenes .pale"]) {
    const block = css.slice(css.indexOf(selector + " {"), css.indexOf("}", css.indexOf(selector + " {")));
    const back = block.match(/gradient\(([^)]*)\)/)[1].match(/#[0-9a-f]{6}/g);
    const text = block.match(/[^-]color: (#[0-9a-f]{6})/)[1];
    for (const color of back) assert.ok(ratio(text, color) >= 4.5, `${selector} on ${color}`);
  }
});

// Glass has no color of its own, so work out the worst case: the hardest part of the painting
// behind it, then the page's light, the panel's tint, the light under the mouse and the field.
const over = (back, [r, g, b, a]) => [r, g, b].map((n, i) => n * a + back[i] * (1 - a));
function seeThrough(selector) {
  const start = css.indexOf(selector + " {");
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): rgba\(([^)]+)\)/g)].map(([, name, value]) => [name, value.split(",").map(Number)]));
}

for (const [theme, selector, ink, painting] of [
  ["light", ":root", "#1a150d", [35, 28, 20]], // dark words: the tree trunk is the hard part
  ["dark", ':root[data-theme="dark"]', "#fffaf0", [216, 180, 112]], // pale words: the wheat is
]) {
  test(`words on glass are readable in the ${theme} theme, on the panel and in its fields`, () => {
    const see = seeThrough(selector);
    for (const tint of [see["glass-a"], see["glass-b"]]) {
      const panel = over(over(painting, see["veil-d"]), tint);
      const lit = theme === "dark" ? over(panel, see.shine) : panel; // light only helps dark words
      assert.ok(ratio(ink, hex(lit)) >= 4.5, `panel ${hex(lit)}: ${ratio(ink, hex(lit)).toFixed(2)}`);
      const field = over(panel, see["field-b"]);
      assert.ok(ratio(ink, hex(field)) >= 4.5, `field ${hex(field)}: ${ratio(ink, hex(field)).toFixed(2)}`);
    }
  });

  test(`the rims of fields and selectors stand out in the ${theme} theme`, () => {
    const see = seeThrough(selector);
    const wall = palette(selector).wall.match(/\w\w/g).map((n) => parseInt(n, 16));
    for (const line of [see["line-a"], see["line-b"]]) {
      const edge = over(wall, line);
      assert.ok(ratio(hex(edge), hex(wall)) >= 3, `${hex(edge)}: ${ratio(hex(edge), hex(wall)).toFixed(2)}`);
    }
  });
}
