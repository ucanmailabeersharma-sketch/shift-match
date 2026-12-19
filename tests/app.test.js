// The whole app, run as pretend browser tabs: real index.html, app.js, views.js, logic.js
// and store-local.js, with typing and clicking. Looks are not tested here.

import { boardView } from "../views.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { startApp } from "../app.js";
import { createLocalStore } from "../store-local.js";
import { createFirestoreStore } from "../store-firebase.js";
import { FakeStorage, idMaker, makeChannelHub } from "./helpers.js";
import { makeDocument } from "./mini-dom.js";
import { pretendFirebase } from "./pretend-firebase.js";

const HTML = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

// A pretend browser. browser.open("#/new") is a new tab in it.
function makeBrowser() {
  const storage = new FakeStorage();
  const openChannel = makeChannelHub();
  const newId = idMaker("id");
  let tick = 0;
  return {
    storage,
    async open(hash = "", { today = "2026-12-15", openFirebase = null, sharedDemoId = null, clipboard = [] } = {}) {
      const document = makeDocument(HTML);
      const $ = (id) => document.getElementById(id);
      let current = hash;
      const listeners = {};
      const window = {
        location: {
          get hash() { return current; },
          set hash(value) { current = value; listeners.hashchange?.(); },
          get href() { return "https://example.test/" + current; },
        },
        navigator: { clipboard: clipboard && { writeText: async (text) => void clipboard.push(text) } },
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        setTimeout: () => 0,
        clearTimeout() {},
        scrollTo() {},
        addEventListener: (type, listener) => (listeners[type] = listener),
      };
      startApp({
        document, window, storage, openFirebase, sharedDemoId, today: () => today,
        localStore: createLocalStore({ storage, channel: openChannel(), tabEvents: new EventTarget(), newId, now: () => ++tick, today: () => today }),
      });
      await settle();
      return {
        $, document, window, clipboard,
        text: (id) => $(id).textContent.replace(/\s+/g, " ").trim(),
        go: async (to) => { window.location.hash = to; await settle(); },
        click: async (id) => { $(id).fire("click"); await settle(); },
        fill: (values) => { for (const [id, value] of Object.entries(values)) $(id).value = value; },
        submit: async (id) => { $(id).fire("submit"); await settle(); },
      };
    },
  };
}

async function signUp(tab, shiftId, name) {
  await tab.click("claim-" + shiftId);
  tab.fill({ "claim-name": name });
  await tab.submit("claim-form");
}

test("core flow: organizer posts a shift, member signs up, both tabs update live", async () => {
  const browser = makeBrowser();
  const organizer = await browser.open("#/new");
  organizer.fill({ "event-name": "Food drive", "event-date": "2026-12-19", "event-place": "Gym" });
  await organizer.submit("event-form");
  assert.match(organizer.window.location.hash, /^#\/event\/local-id\d+\/edit$/);
  assert.equal(organizer.$("view-edit").hidden, false);
  assert.equal(organizer.$("edit-tools").hidden, false);
  assert.match(organizer.$("share-link").value, /^https:\/\/example\.test\/#\/event\/local-id\d+$/);

  // The member opens the link before any shift is there.
  const member = await browser.open(organizer.window.location.hash.replace("/edit", ""));
  assert.match(member.text("board"), /hasn't posted any shifts yet/);

  organizer.fill({ "shift-start": "09:00", "shift-end": "10:30", "shift-task": "Set up tables", "shift-slots": "2" });
  await organizer.submit("shift-form");
  assert.match(organizer.text("posted"), /9:00 to 10:30 AM Set up tables, 0 of 2 filled/);
  assert.match(member.text("board"), /0 of 2 filled, needs 2 more/);
  assert.match(member.text("status"), /New shift added: Set up tables/);

  const shiftId = [...member.$("board").all()].find((el) => el.dataset.action === "claim").dataset.shift;
  const watcher = await browser.open(member.window.location.hash);
  await signUp(member, shiftId, "Maya");
  assert.equal(member.$("claim-dialog").open, false);
  for (const tab of [member, watcher]) {
    assert.match(tab.text("board"), /1 of 2 filled, needs 1 more/);
    assert.match(tab.text("board"), /Maya/);
    assert.match(tab.text("event-head"), /1 of 2 spots filled/);
    assert.match(tab.text("status"), /Maya signed up for Set up tables\. 1 spot still open\./);
  }

  await member.click("release-" + shiftId);
  assert.match(watcher.text("board"), /0 of 2 filled/);
  assert.doesNotMatch(watcher.text("board"), /Maya/);
});

test("the demo opens with made-up data, says so, and can be started over", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  assert.match(tab.text("event-note"), /demo: the event and every name are made up/);
  assert.match(tab.text("event-head"), /9 of 20 spots filled/);
  assert.match(tab.text("event-head"), /4 shifts still need people/);
  await signUp(tab, "demo-shift-5", "Zoe");
  assert.match(tab.text("event-head"), /10 of 20 spots filled/);
  await tab.click("demo-reset");
  assert.match(tab.text("event-head"), /9 of 20 spots filled/);
  assert.match(tab.text("status"), /back to how it started/);
  await tab.go("#");
  assert.equal(tab.text("status"), ""); // on the home page it would cover the words
});

test("the hours over the sheet end with the closing hour, and a long day skips labels", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  assert.match(tab.text("board"), /9 AM ?10 AM ?11 AM ?12 PM ?1 PM ?2 PM/);
  const long = boardView([{ id: "a", start: "08:00", end: "20:00", task: "Run the desk", team: "", slots: 1, claims: [] }], "me");
  assert.match(long.match(/<p class="hours"[^]*?<\/p>/)[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " "), /8 AM 10 AM 12 PM 2 PM 4 PM 6 PM 8 PM/);
});

test("the demo keeps changes on reload, and moves its date forward once it has passed", async () => {
  const browser = makeBrowser();
  await signUp(await browser.open("#/event/demo"), "demo-shift-5", "Zoe");
  assert.match((await browser.open("#/event/demo")).text("event-head"), /10 of 20/);
  const later = await browser.open("#/event/demo", { today: "2027-01-18" });
  assert.match(later.text("event-head"), /Sat, Jan 30, 2027/);
  assert.match(later.text("event-head"), /9 of 20/);
});

test("sign-up errors stay in the window, next to the name box", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  await signUp(tab, "demo-shift-1", "Maya Rodriguez");
  assert.equal(tab.$("claim-dialog").open, true);
  assert.match(tab.text("claim-error"), /first name only/);
  assert.equal(tab.$("claim-name").getAttribute("aria-invalid"), "true");
  assert.equal(tab.document.activeElement.id, "claim-name");
  tab.fill({ "claim-name": "Ines" });
  await tab.submit("claim-form");
  assert.match(tab.text("claim-error"), /named Ines is already on this shift/);
  tab.fill({ "claim-name": "Ines B." });
  await tab.submit("claim-form");
  assert.equal(tab.$("claim-dialog").open, false);
});

test("a spot that fills while the window is open is refused", async () => {
  const browser = makeBrowser();
  const slow = await browser.open("#/event/demo");
  await slow.click("claim-demo-shift-1");
  slow.fill({ "claim-name": "Zoe" });
  // Someone else takes the last spot: write it as another person would.
  const key = "shift-match:event:demo";
  const record = JSON.parse(browser.storage.getItem(key));
  record.shifts["demo-shift-1"].claims.other = { name: "Leo", at: 50 };
  browser.storage.setItem(key, JSON.stringify(record));
  await slow.submit("claim-form");
  assert.match(slow.text("claim-error"), /filled up/);
});

test("keyboard focus survives signing up, coming off and live updates", async () => {
  const browser = makeBrowser();
  const tab = await browser.open("#/event/demo");
  const other = await browser.open("#/event/demo");
  await signUp(tab, "demo-shift-5", "Zoe");
  assert.equal(tab.document.activeElement.id, "release-demo-shift-5");
  await signUp(other, "demo-shift-2", "Zoe");
  assert.equal(tab.document.activeElement.id, "release-demo-shift-5", "another tab's change doesn't move focus");
  await tab.click("release-demo-shift-5");
  assert.equal(tab.document.activeElement.id, "claim-demo-shift-5");
});

test("typed HTML shows up as text, never as a tag", async () => {
  const browser = makeBrowser();
  const tab = await browser.open("#/new");
  tab.fill({ "event-name": "<img src=x onerror=alert(1)>", "event-date": "2026-12-19", "event-place": '"><b>x</b>' });
  await tab.submit("event-form");
  tab.fill({ "shift-start": "09:00", "shift-end": "10:00", "shift-task": "<script>bad()</script>", "shift-team": "<i>T</i>" });
  await tab.submit("shift-form");
  const id = tab.window.location.hash.replace("/edit", "");
  for (const page of [tab.window.location.hash, id, "#"]) {
    await tab.go(page);
    const region = { "#": "wall", [id]: "view-event" }[page] ?? "posted";
    const tags = new Set([...tab.$(region).all()].map((el) => el.tag));
    for (const bad of ["img", "script", "b"]) assert.equal(tags.has(bad), false, `${bad} on ${page}`);
  }
  assert.match(tab.text("wall"), /<img src=x onerror=alert\(1\)>/);
});

test("form mistakes are shown next to each field and the first one gets focus", async () => {
  const tab = await makeBrowser().open("#/new");
  await tab.submit("event-form");
  assert.equal(tab.text("event-name-error"), "Name the event.");
  assert.equal(tab.text("event-date-error"), "Pick a date.");
  assert.equal(tab.document.activeElement.id, "event-name");
  assert.equal(tab.window.location.hash, "#/new");
});

test("unknown links get an explanation, and the page recovers afterwards", async () => {
  const tab = await makeBrowser().open("#/event/nope");
  assert.match(tab.text("event-head"), /No sheet at this link/);
  assert.equal(tab.$("event-tools").hidden, true);
  await tab.go("#/event/demo");
  assert.match(tab.text("event-head"), /Senior Center Game Day/);
  assert.equal(tab.document.activeElement.id, "event-title");
});

test("shifts can be arranged by team", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  const headings = () => [...tab.$("board").all()].filter((el) => el.tag === "h2").map((el) => el.textContent);
  assert.deepEqual(headings(), ["Shifts"]);
  const radio = [...tab.$("order").all()].find((el) => el.getAttribute("value") === "team");
  radio.fire("change");
  assert.deepEqual(headings(), ["Front desk", "Games", "Setup", "Social media"]);
});

test("the still-needed text is copied, or shown when copying is blocked", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  await tab.click("copy-needed");
  assert.match(tab.clipboard[0], /Still needed: 11 people/);
  assert.doesNotMatch(tab.clipboard[0], /https?:/, "no link, because a local link opens nowhere else");
  const blocked = await makeBrowser().open("#/event/demo", { clipboard: null });
  await blocked.click("copy-needed");
  assert.equal(blocked.$("needed-fallback").hidden, false);
  assert.match(blocked.$("needed-text").value, /Still needed: 11 people/);
});

test("someone who isn't the organizer can't see the add-shift form", async () => {
  const browser = makeBrowser();
  const tab = await browser.open("#/event/demo");
  const record = JSON.parse(browser.storage.getItem("shift-match:event:demo"));
  record.event.organizerId = "someone-else";
  browser.storage.setItem("shift-match:event:demo", JSON.stringify(record));
  await tab.go("#/event/demo/edit");
  assert.equal(tab.$("edit-tools").hidden, true);
  assert.equal(tab.$("edit-locked").hidden, false);
  await tab.go("#/event/demo");
  assert.equal(tab.$("edit-link").hidden, true);
});

test("the theme choice is saved and used next time", async () => {
  const browser = makeBrowser();
  const tab = await browser.open();
  assert.equal(tab.document.documentElement.dataset.theme, "light");
  tab.fill({ theme: "dark" });
  tab.$("theme").fire("change");
  assert.equal(tab.document.documentElement.dataset.theme, "dark");
  assert.equal((await browser.open()).document.documentElement.dataset.theme, "dark");
});

test("if the shared database can't load, the page says so and the demo still works", async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const openFirebase = () => createFirestoreStore({}, async () => { throw new Error("offline"); });
    const tab = await makeBrowser().open("#/event/abc", { openFirebase });
    assert.match(tab.text("event-head"), /Couldn't load the shared database/);
    await tab.go("#/event/demo");
    assert.match(tab.text("event-head"), /9 of 20/);
  } finally {
    console.error = quiet;
  }
});

// ---------- the organizer's fixes ----------

const actions = (tab, region) => new Set([...tab.$(region).all()].map((el) => el.dataset.action).filter(Boolean));

// Makes the demo belong to someone else, as it would for an ordinary member.
function giveDemoAway(browser) {
  const record = JSON.parse(browser.storage.getItem("shift-match:event:demo"));
  record.event.organizerId = "someone-else";
  browser.storage.setItem("shift-match:event:demo", JSON.stringify(record));
}

test("the organizer fixes a typo, and a member's tab shows it", async () => {
  const browser = makeBrowser();
  const organizer = await browser.open("#/event/demo/edit");
  const member = await browser.open("#/event/demo");
  await organizer.click("edit-demo-shift-5");
  assert.equal(organizer.$("shift-task").value, "Clean up and pack the games");
  assert.equal(organizer.$("shift-slots").value, "3");
  assert.equal(organizer.text("shift-submit"), "Save changes");
  organizer.fill({ "shift-task": "Clean up", "shift-slots": "4" });
  await organizer.submit("shift-form");
  assert.match(organizer.text("posted"), /Clean up \(Setup\), 0 of 4 filled/);
  assert.equal(organizer.text("shift-submit"), "Add this shift", "the form goes back to adding");
  assert.equal(organizer.document.activeElement.id, "edit-demo-shift-5");
  assert.match(member.text("status"), /Shift changed: Clean up/);
});

test("spots can't go below the names, and Cancel changes nothing", async () => {
  const tab = await makeBrowser().open("#/event/demo/edit");
  const before = tab.text("posted");
  await tab.click("edit-demo-shift-0");
  tab.fill({ "shift-slots": "1" });
  await tab.submit("shift-form");
  assert.match(tab.text("shift-form-error"), /4 people are signed up/);
  await tab.click("shift-cancel");
  assert.equal(tab.text("shift-form-title"), "Add a shift");
  assert.equal(tab.text("shift-form-error"), "");
  assert.equal(tab.text("posted"), before);
});

test("deleting a shift with names asks first; an empty one goes right away", async () => {
  const tab = await makeBrowser().open("#/event/demo/edit");
  await tab.click("delete-demo-shift-0");
  assert.equal(tab.$("delete-dialog").open, true);
  assert.match(tab.text("delete-what"), /4 people are signed up: Maya, Theo, Priya, Jonah/);
  await tab.click("delete-cancel");
  assert.equal(tab.$("delete-dialog").open, false);
  assert.ok(tab.$("delete-demo-shift-0"), "still there after Keep it");
  await tab.click("delete-demo-shift-0");
  await tab.click("delete-confirm");
  assert.equal(tab.$("delete-demo-shift-0"), null);
  assert.equal(tab.document.activeElement.id, "posted-title");
  await tab.click("delete-demo-shift-5");
  assert.equal(tab.$("delete-dialog").open, false);
  assert.equal(tab.$("delete-demo-shift-5"), null);
});

test("the organizer removes one name", async () => {
  const tab = await makeBrowser().open("#/event/demo/edit");
  await tab.click("remove-demo-shift-0-demo-person-0-1");
  assert.match(tab.text("status"), /Theo came off/);
  assert.doesNotMatch(tab.text("posted"), /Theo/);
  assert.match(tab.text("posted"), /Maya/);
});

test("a member gets no organizer buttons on either page", async () => {
  const browser = makeBrowser();
  const tab = await browser.open("#/event/demo");
  giveDemoAway(browser);
  await tab.go("#/event/demo/edit");
  assert.equal(tab.text("posted"), "");
  assert.deepEqual(actions(tab, "posted"), new Set());
  await tab.go("#/event/demo");
  for (const action of ["edit", "delete", "remove-name"]) assert.equal(actions(tab, "view-event").has(action), false);
});

// ---------- When are you free? ----------

async function findMatch(tab, from, to) {
  tab.fill({ "free-from": from, "free-to": to });
  await tab.submit("match-form");
}

test("the best match needs the most people; the first sign-up asks for a name, the next is one tap", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  await findMatch(tab, "10:00", "12:30");
  assert.equal(tab.document.activeElement.id, "match-result-title");
  assert.match(tab.text("match-result"), /Best match Host card and board games ?11:15 AM to 12:30 PM, needs 4 more Sign up Also fits Host card and board games ?10:00 to 11:15 AM, needs 3 more/);
  await tab.click("match-demo-shift-3");
  assert.equal(tab.$("claim-dialog").open, true);
  tab.fill({ "claim-name": "Zoe" });
  await tab.submit("claim-form");
  assert.equal(tab.$("match-demo-shift-3"), null, "my own shift is no longer offered");
  assert.match(tab.text("match-result"), /Best match Host card and board games ?10:00 to 11:15 AM, needs 3 more Sign up as Zoe/);
  await tab.click("match-demo-shift-2");
  assert.equal(tab.$("claim-dialog").open, false);
  assert.equal(tab.document.activeElement.id, "release-demo-shift-2");
  assert.match(tab.text("match-result"), /No open shift fits completely between 10:00 AM and 12:30 PM without clashing/);
});

test("free time is shaded on every row, and each shift has one block per spot", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  const count = (name) => [...tab.$("board").all()].filter((el) => (el.getAttribute("class") ?? "").split(" ").includes(name)).length;
  assert.equal(count("free"), 0);
  assert.equal(count("spot"), 20);
  assert.equal(count("on"), 9);
  await findMatch(tab, "10:00", "12:30");
  assert.equal(count("free"), 6);
});

test("matching explains an empty result and bad times", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  await tab.submit("match-form");
  assert.equal(tab.text("free-from-error"), "Pick a start time.");
  assert.equal(tab.text("match-result"), "");
  await findMatch(tab, "15:00", "16:00");
  assert.match(tab.text("match-result"), /No match for that time/);
  assert.equal(actions(tab, "match-result").size, 0);
});

test("the sign-up window explains a clash", async () => {
  const tab = await makeBrowser().open("#/event/demo");
  await signUp(tab, "demo-shift-1", "Zoe");
  await signUp(tab, "demo-shift-2", "Zoe");
  assert.match(tab.text("claim-error"), /You're already on 9:30 AM to 12:30 PM/);
  assert.equal(tab.$("claim-dialog").open, true);
});

// ---------- events that are over ----------

test("an event that's over can be read but not joined", async () => {
  const browser = makeBrowser();
  const tab = await browser.open("#/new");
  tab.fill({ "event-name": "Food drive", "event-date": "2026-12-19", "event-place": "Gym" });
  await tab.submit("event-form");
  tab.fill({ "shift-start": "09:00", "shift-end": "10:30", "shift-task": "Set up tables" });
  await tab.submit("shift-form");
  const link = tab.window.location.hash.replace("/edit", "");
  const dayOf = await browser.open(link, { today: "2026-12-19" });
  assert.equal(dayOf.$("event-past").hidden, true);
  assert.ok(actions(dayOf, "board").has("claim"));
  const after = await browser.open(link, { today: "2026-12-20" });
  assert.equal(after.$("event-past").hidden, false);
  assert.match(after.text("event-past"), /sign-ups are closed/);
  assert.match(after.text("board"), /Set up tables/);
  assert.equal(actions(after, "board").has("claim"), false);
  assert.equal(after.$("match").hidden, true);
});

test("a demo saved by an older version is replaced", async () => {
  const browser = makeBrowser();
  await browser.open("#/event/demo");
  const key = "shift-match:event:demo";
  browser.storage.setItem(key, browser.storage.getItem(key).replace("Game Day", "Holiday Workshop"));
  assert.match((await browser.open("#/event/demo")).text("event-head"), /Senior Center Game Day/);
});

// ---------- the shared demo (pretend Firebase) ----------

test("with no shared demo set, home offers only the browser demo", async () => {
  const tab = await makeBrowser().open("");
  assert.equal(tab.$("home-demo").getAttribute("href"), "#/event/demo");
  assert.equal(tab.$("home-demo-note").hidden, true);
});

test("pretend Firebase: the shared demo is live between two browsers and never uses a saved name", async () => {
  const firebase = pretendFirebase();
  const as = (uid) => () => createFirestoreStore({}, async () => firebase.sdkFor(uid), () => "2026-12-15");
  const organizer = await as("org")();
  const sharedDemoId = await organizer.createEvent({ name: "Shared demo", date: "2027-01-30", place: "Made up" });
  await organizer.addShift(sharedDemoId, { start: "09:00", end: "10:00", task: "Greeter", team: "", slots: 2 });

  const computerBrowser = makeBrowser();
  computerBrowser.storage.setItem("shift-match:name", "Realname");
  const computer = await computerBrowser.open("", { openFirebase: as("a"), sharedDemoId });
  assert.equal(computer.$("home-demo").getAttribute("href"), "#/event/" + sharedDemoId);
  assert.equal(computer.$("home-demo-note").hidden, false);
  assert.match(computer.text("wall"), /Senior Center Game Day/, "the browser-only demo stays as a backup");

  await computer.go("#/event/" + sharedDemoId);
  const phone = await makeBrowser().open("#/event/" + sharedDemoId, { openFirebase: as("b"), sharedDemoId });
  assert.match(computer.text("event-note"), /Open it on your phone too/);
  await computer.click("copy-demo-link");
  assert.equal(computer.clipboard[0], "https://example.test/#/event/" + sharedDemoId);

  const shiftId = [...computer.$("board").all()].find((el) => el.dataset.action === "claim").dataset.shift;
  await computer.click("claim-" + shiftId);
  assert.match(computer.text("claim-hint"), /Use a made-up name/);
  assert.equal(computer.$("claim-name").value, "");
  computer.fill({ "claim-name": "Zoe" });
  await computer.submit("claim-form");
  assert.match(phone.text("board"), /1 of 2 filled/);
  assert.match(phone.text("board"), /Zoe/);
  assert.equal(computerBrowser.storage.getItem("shift-match:name"), "Realname");
  assert.equal(phone.$("edit-link").hidden, true);
});

test("if the shared demo can't load, the page offers the browser demo", async () => {
  const quiet = console.error;
  console.error = () => {};
  try {
    const openFirebase = () => createFirestoreStore({}, async () => { throw new Error("offline"); });
    const tab = await makeBrowser().open("#/event/abc", { openFirebase, sharedDemoId: "abc" });
    assert.match(tab.text("event-head"), /Try the demo in this browser instead/);
  } finally {
    console.error = quiet;
  }
});
