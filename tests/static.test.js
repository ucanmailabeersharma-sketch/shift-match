// Checks on the files themselves: JavaScript parses, ids exist, nothing loads from another
// website in local mode, and the design rules hold.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(ROOT + file, "utf8");
const html = read("index.html");
const css = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const scripts = readdirSync(ROOT).filter((f) => f.endsWith(".js"));

test("node --check passes on every JavaScript file", () => {
  for (const file of [...scripts, ...readdirSync(ROOT + "tests").map((f) => "tests/" + f)]) {
    const result = spawnSync(process.execPath, ["--check", ROOT + file], { encoding: "utf8" });
    assert.equal(result.status, 0, file + result.stderr);
  }
});

test("ids are unique, and every id app.js, labels and aria attributes use exists", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const drawnLater = ["event-title", "problem", "match-result-title"];
  const used = [
    ...[...read("app.js").matchAll(/\$\("([\w-]+)"\)/g)].map((m) => m[1]).filter((id) => !drawnLater.includes(id)),
    ...[...html.matchAll(/\sfor="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g)].flatMap((m) => m[1].split(" ")),
  ];
  for (const id of used) assert.ok(ids.includes(id), id);
});

test("every input, select and textarea has a label", () => {
  for (const [tag, id] of html.matchAll(/<(?:input|select|textarea)(?=[^>]*\sid="([^"]+)")[^>]*>/g)) {
    assert.ok(html.includes(`for="${id}"`) || html.includes(`<label>${tag}`), tag); // a separate label, or one around it
  }
});

test("only store-firebase.js names another website, and nothing imports it at startup", () => {
  assert.doesNotMatch(html, /https?:/);
  assert.doesNotMatch(css, /url\((?!"art\/)|@import/);
  for (const file of scripts.filter((f) => f !== "store-firebase.js")) assert.doesNotMatch(read(file), /https?:\/\//, file);
  for (const file of scripts) assert.doesNotMatch(read(file), /from "\.\/store-firebase\.js"/, file);
});

test("design rules: no shadows, gradients only for gold, paper and the painting, and motion only when it's wanted", () => {
  assert.doesNotMatch(css, /box-shadow|text-shadow/);
  for (const [, selector] of css.matchAll(/([^{}]+)\{[^{}]*gradient\(/g)) assert.match(selector, /\.pale|\.events|\.day|\.hang|#event-head|\.glass|\.choices|\.thumb|\.band \.button|"edit"\]\)::before/, selector.trim());
  assert.ok(css.indexOf("animation:") > css.indexOf("prefers-reduced-motion: no-preference"));
  assert.ok(css.indexOf("transition") > css.indexOf("prefers-reduced-motion: no-preference"));
});
