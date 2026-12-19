// Connects the page to the sign-up sheet: which view to show, what each button does, and
// redrawing when the data changes. The rules are in logic.js, the HTML is in views.js, and
// saving is in store-local.js or store-firebase.js.

import {
  buildStillNeededText, coverage, describeChange, formatDate, formatTimeRange, isPast, matchShifts,
  parseRoute, plural, shiftFromRecord, todayString, validateEvent, validateFreeTime, validateName, validateShift,
} from "./logic.js";
import { boardView, eventHeadView, matchView, postedView, wallView } from "./views.js";
import { DEMO_ID, DEMO_NAME, makeDemo } from "./demo.js";

const RECENT_KEY = "shift-match:recent";
const NAME_KEY = "shift-match:name";
const THEME_KEY = "shift-match:theme";
const STATUS_MS = 7000;
const SHIFT_FIELDS = ["start", "end", "task", "slots", "team"];

export function startApp({
  document, window, storage, localStore, openFirebase = null, sharedDemoId = null, today = todayString,
}) {
  const $ = (id) => document.getElementById(id);

  // The event on screen. `visit` goes up on every page change, so a slow answer for a page
  // the person already left can be ignored.
  let visit = 0;
  let store = null;
  let eventId = null;
  let data = null;
  let stopWatching = () => {};
  let claimingShift = null; // the shift in the sign-up window
  let editingShift = null; // the shift in the organizer's form, or null when adding a new one
  let deletingShift = null; // the shift in the "Delete this shift?" window
  let freeTime = null; // { from, to } once someone has looked for a match
  let order = "time";

  // ---------- which storage ----------

  let firebase = null;
  function firebaseStore() {
    firebase ??= openFirebase().catch((error) => {
      firebase = null; // let the next try start fresh
      console.error(error);
      throw new Error("Couldn't load the shared database. Check your internet and reload the page.");
    });
    return firebase;
  }

  const isLocal = (id) => !openFirebase || id === DEMO_ID || id.startsWith("local-");
  const isSharedDemo = (id) => !!openFirebase && !!sharedDemoId && id === sharedDemoId;
  const storeFor = async (id) => (isLocal(id) ? localStore : firebaseStore());
  const storeForNew = async () => (openFirebase ? firebaseStore() : localStore);

  function resetDemo() {
    localStore.putEvent(DEMO_ID, makeDemo(today(), localStore.memberId()));
  }

  // ---------- small page helpers ----------

  // Fades from the old look of the page to the new one. Older browsers just switch.
  const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  function smoothly(change) {
    if (!document.startViewTransition || lessMotion.matches) return change();
    document.startViewTransition(change).ready.catch(() => {}); // a second change can cut the fade short
  }

  let statusTimer;
  function say(message) {
    window.clearTimeout(statusTimer);
    $("status").textContent = message;
    statusTimer = window.setTimeout(() => ($("status").textContent = ""), STATUS_MS);
  }

  // Replacing HTML removes the button the person was on. Remember its id and go back to it;
  // if it's gone (a spot just filled up), go to that shift instead, or to `fallback`.
  function draw(region, html, fallback = "event-title") {
    const active = document.activeElement;
    const inside = active && region.contains(active) ? active : null;
    const id = inside?.id;
    const shift = inside?.dataset.shift;
    region.innerHTML = html;
    if (inside) ($(id) ?? $("shift-" + shift) ?? $("edit-" + shift) ?? $(fallback))?.focus();
  }

  function showErrors(prefix, fields, errors) {
    for (const field of fields) {
      $(`${prefix}-${field}-error`).textContent = errors[field] ?? "";
      if (errors[field]) $(`${prefix}-${field}`).setAttribute("aria-invalid", "true");
      else $(`${prefix}-${field}`).removeAttribute("aria-invalid");
    }
    const first = fields.find((field) => errors[field]);
    if (first) $(`${prefix}-${first}`).focus();
    return !first;
  }

  function readFields(prefix, fields) {
    return Object.fromEntries(fields.map((field) => [field, $(`${prefix}-${field}`).value]));
  }

  // Runs a save with its button turned off, so a double click can't save twice.
  async function whileBusy(button, work) {
    if (button.disabled) return;
    button.disabled = true;
    try {
      await work();
    } finally {
      button.disabled = false;
    }
  }

  async function copy(text) {
    try {
      await window.navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false; // blocked, or the page isn't on https or localhost
    }
  }

  const linkTo = (id) => window.location.href.split("#")[0] + "#/event/" + id;

  // ---------- events opened in this browser ----------

  function recentEvents() {
    try {
      return JSON.parse(storage.getItem(RECENT_KEY)) ?? [];
    } catch {
      return [];
    }
  }

  function rememberEvent({ id, name, date, place }) {
    if (id === DEMO_ID || isSharedDemo(id)) return;
    const others = recentEvents().filter((e) => e.id !== id);
    storage.setItem(RECENT_KEY, JSON.stringify([{ id, name, date, place }, ...others].slice(0, 8)));
  }

  // ---------- views ----------

  function showView(page, title) {
    for (const name of ["home", "new", "event", "edit"]) $("view-" + name).hidden = name !== page;
    document.body.dataset.page = page; // the top bar sits on the painting at home
    document.title = title ? `${title} | Shift Match` : "Shift Match";
  }

  function openPage() {
    const route = parseRoute(window.location.hash);
    visit++;
    stopWatching();
    stopWatching = () => {};
    data = null;
    eventId = route.eventId ?? null;
    for (const id of ["claim-dialog", "delete-dialog"]) if ($(id).open) $(id).close();
    stopEditing();
    freeTime = null;
    $("match-form").reset();
    $("match-result").innerHTML = "";
    showErrors("free", ["from", "to"], {});

    if (route.page === "home") {
      showView("home");
      $("status").textContent = ""; // a message about a sheet would cover the words here
      const demo = makeDemo(today(), "");
      const demoShifts = Object.entries(demo.shifts).map(([id, shift]) => shiftFromRecord(id, shift));
      $("wall").innerHTML = wallView(demo.event, recentEvents(), demoShifts);
    } else if (route.page === "new") {
      showView("new", "Post an event");
      $("event-date").setAttribute("min", today());
      // Start loading now: the Google window has to open soon after the click, or it's blocked.
      if (openFirebase) firebaseStore().catch((error) => ($("event-form-error").textContent = error.message));
    } else {
      openEvent(route);
    }
  }

  async function openEvent({ page }) {
    const thisVisit = visit;
    const isCurrent = () => thisVisit === visit;
    showView(page, page === "edit" ? "Set up the shifts" : "Sign-up sheet");
    for (const id of ["event-note", "event-past", "match", "event-tools", "edit-locked", "edit-tools", "needed-fallback"]) $(id).hidden = true;
    $("board").innerHTML = "";
    $("edit-for").textContent = "";
    $("event-head").innerHTML = `<h1 id="event-title" tabindex="-1">Opening the sheet</h1>`;

    // First visit, an older version of the demo, or its date has gone by: put a new one up.
    if (eventId === DEMO_ID) {
      const demo = localStore.peek(DEMO_ID);
      if (!demo || demo.name !== DEMO_NAME || isPast(demo, today())) resetDemo();
    }

    const fail = (error) => isCurrent() && showProblem("This sheet couldn't open", error.message);
    try {
      const opened = await storeFor(eventId);
      if (!isCurrent()) return;
      store = opened;
      stopWatching = store.subscribe(eventId, (next) => isCurrent() && receive(page, next), fail);
    } catch (error) {
      fail(error);
    }
  }

  function showProblem(title, text) {
    showView("event", title);
    data = null;
    for (const id of ["event-tools", "event-note", "event-past", "match"]) $(id).hidden = true;
    $("board").innerHTML = "";
    const backup = isSharedDemo(eventId)
      ? `<p class="actions"><a class="button" href="#/event/${DEMO_ID}">Try the demo in this browser instead</a></p>` : "";
    $("event-head").innerHTML = `<h1 id="event-title" tabindex="-1"></h1><p id="problem"></p>${backup}`;
    $("event-title").textContent = title;
    $("problem").textContent = text;
  }

  // Runs when the sheet first arrives and after every change, from any tab or phone.
  function receive(page, next) {
    if (!next) {
      showProblem("No sheet at this link", isLocal(eventId)
        ? "This copy of Shift Match keeps sheets in the browser where they were made, so a link only opens there."
        : "Check the link with the person who sent it.");
      return;
    }
    const before = data;
    data = next;
    const fresh = new Set();
    if (before) {
      const names = (sheet) => sheet.shifts.flatMap((s) => s.claims.map((c) => `${s.id} ${c.memberId}`));
      const old = new Set(names(before));
      for (const name of names(next)) if (!old.has(name)) fresh.add(name);
      const message = describeChange(before.shifts, next.shifts);
      if (message) say(message.length > 160 ? "The sheet changed." : message);
    } else {
      rememberEvent(next.event);
    }
    if (page === "edit") drawEdit();
    else drawEvent(fresh);
  }

  function drawEvent(fresh) {
    const { event, shifts } = data;
    const isDemo = eventId === DEMO_ID;
    const isShared = isSharedDemo(eventId);
    const closed = isPast(event, today());
    document.title = `${event.name} | Shift Match`;
    $("event-note").hidden = !isLocal(eventId) && !isShared;
    $("demo-actions").hidden = !isDemo;
    $("shared-demo-actions").hidden = !isShared;
    $("event-note-text").textContent = isShared
      ? "This is a shared demo, and everyone who tries it sees the same sheet. Open it on your phone too, then sign up on one and watch the other. Use a made-up name."
      : isDemo
      ? "This is a demo: the event and every name are made up, and your changes stay in this browser. To see it update live, open it in a second tab and sign up in one of them."
      : "This sheet is saved in this browser only. Other people can't open it yet.";
    $("event-past").hidden = !closed;
    $("event-past").textContent = `This event was on ${formatDate(event.date)}. You can still look at the sheet, but sign-ups are closed.`;
    draw($("event-head"), eventHeadView(event, shifts));
    $("match").hidden = closed || !shifts.length;
    drawMatch();
    $("event-tools").hidden = false;
    $("edit-link").hidden = event.organizerId !== store.memberId();
    $("edit-link").setAttribute("href", `#/event/${eventId}/edit`);
    const hasTeams = shifts.some((s) => s.team);
    $("order").hidden = !hasTeams;
    drawBoard(fresh);
  }

  function drawBoard(fresh = new Set()) {
    draw($("board"), boardView(data.shifts, store.memberId(), {
      order: data.shifts.some((s) => s.team) ? order : "time",
      closed: isPast(data.event, today()),
      free: freeTime,
      fresh,
    }));
  }

  // A shared demo never reuses the saved name: it could be the person's real one.
  const savedName = () => (isSharedDemo(eventId) ? "" : storage.getItem(NAME_KEY) ?? "");

  function drawMatch() {
    if (!freeTime) return;
    const { from, to } = freeTime;
    const me = store.memberId();
    draw($("match-result"), matchView(matchShifts(data.shifts, from, to, me), from, to, {
      name: savedName(),
      allCovered: coverage(data.shifts).open === 0,
      hasShifts: data.shifts.some((s) => s.claims.some((c) => c.memberId === me)),
    }), "match-result-title");
  }

  function drawEdit() {
    const { event, shifts } = data;
    const isOrganizer = event.organizerId === store.memberId();
    $("edit-for").textContent = `${event.name}, ${formatDate(event.date)}, ${event.place}`;
    $("edit-locked").hidden = isOrganizer;
    $("organizer-sign-in").hidden = !store.signInOrganizer;
    $("edit-tools").hidden = !isOrganizer;
    draw($("posted"), isOrganizer ? postedView(shifts) : "", "posted-title");
    $("share-link").value = linkTo(eventId);
    $("share-note").textContent = isLocal(eventId)
      ? "This link only opens in this browser, because the shared database isn't on yet."
      : "Anyone with this link can see the sheet and sign up.";
    $("open-sheet").setAttribute("href", `#/event/${eventId}`);
  }

  // ---------- signing up and coming off ----------

  const findShift = (shiftId) => data.shifts.find((s) => s.id === shiftId);

  function askForName(shiftId) {
    const shift = findShift(shiftId);
    claimingShift = shiftId;
    $("claim-hint").textContent = isSharedDemo(eventId)
      ? "Use a made-up name. Strangers can see this sheet."
      : "Everyone who opens this sheet can see it.";
    $("claim-what").textContent = `${shift.task}, ${formatTimeRange(shift.start, shift.end)}`;
    $("claim-name").value = savedName();
    $("claim-error").textContent = "";
    $("claim-name").removeAttribute("aria-invalid");
    $("claim-dialog").showModal();
    $("claim-name").focus();
  }

  async function submitName() {
    const { value, error } = validateName($("claim-name").value);
    const problem = (message) => {
      $("claim-error").textContent = message;
      $("claim-name").setAttribute("aria-invalid", "true");
      $("claim-name").focus();
    };
    if (error) return problem(error);
    const shiftId = claimingShift;
    const thisVisit = visit;
    try {
      await store.claimSlot(eventId, shiftId, value);
    } catch (failure) {
      if (thisVisit === visit) problem(failure.message);
      return;
    }
    if (thisVisit !== visit) return;
    if (!isSharedDemo(eventId)) storage.setItem(NAME_KEY, value);
    drawMatch(); // now that the name is known, its button can say who it signs up
    $("claim-dialog").close();
    showMyLine(shiftId);
  }

  const showMyLine = (shiftId) => ($("release-" + shiftId) ?? $("shift-" + shiftId))?.focus();

  // The button in "When are you free?": one tap if we know the name, otherwise ask for it.
  async function claimMatch(shiftId) {
    const { value, error } = validateName(savedName());
    if (error) return askForName(shiftId);
    try {
      await store.claimSlot(eventId, shiftId, value);
      showMyLine(shiftId);
    } catch (failure) {
      say(failure.message);
    }
  }

  async function takeNameOff(shiftId) {
    try {
      await store.releaseSlot(eventId, shiftId);
      $("claim-" + shiftId)?.focus();
    } catch (error) {
      say(error.message);
    }
  }

  // ---------- the organizer's fixes ----------

  function setShiftForm(title, button, isEditing) {
    $("shift-form-title").textContent = title;
    $("shift-submit").textContent = button;
    $("shift-cancel").hidden = !isEditing;
    $("shift-form-error").textContent = "";
    showErrors("shift", SHIFT_FIELDS, {});
  }

  function startEditing(shiftId) {
    const shift = findShift(shiftId);
    editingShift = shiftId;
    for (const field of SHIFT_FIELDS) $("shift-" + field).value = shift[field];
    setShiftForm("Change this shift", "Save changes", true);
    $("shift-start").focus();
  }

  function stopEditing() {
    if (!editingShift) return;
    editingShift = null;
    $("shift-form").reset();
    setShiftForm("Add a shift", "Add this shift", false);
  }

  function askToDelete(button, shiftId) {
    const shift = findShift(shiftId);
    if (!shift.claims.length) return whileBusy(button, () => deleteShift(shiftId));
    deletingShift = shiftId;
    const names = shift.claims.map((c) => c.name).join(", ");
    $("delete-what").textContent = `${shift.task}, ${formatTimeRange(shift.start, shift.end)}. ${
      plural(shift.claims.length, "person is", "people are")} signed up: ${names}. Their names go with it, and you can't undo this.`;
    $("delete-dialog").showModal();
    $("delete-cancel").focus();
  }

  async function deleteShift(shiftId) {
    try {
      await store.deleteShift(eventId, shiftId);
      if (editingShift === shiftId) stopEditing();
      $("posted-title").focus();
    } catch (error) {
      say(error.message);
    }
  }

  // ---------- events ----------

  // One listener for the whole page. Buttons say what they do with data-action, so buttons
  // drawn later work too.
  document.addEventListener("click", (click) => {
    const target = click.target.closest("[data-action]");
    if (!target) return;
    const { action, shift, member } = target.dataset;
    if (action === "skip") {
      click.preventDefault(); // "#main" would look like a page change
      $("main").focus();
    } else if (action === "claim") {
      askForName(shift);
    } else if (action === "release") {
      whileBusy(target, () => takeNameOff(shift));
    } else if (action === "match-claim") {
      whileBusy(target, () => claimMatch(shift));
    } else if (action === "edit") {
      startEditing(shift);
    } else if (action === "delete") {
      askToDelete(target, shift);
    } else if (action === "remove-name") {
      whileBusy(target, () => store.removeClaim(eventId, shift, member).catch((error) => say(error.message)));
    }
  });

  $("delete-cancel").addEventListener("click", () => $("delete-dialog").close());
  $("delete-confirm").addEventListener("click", () => whileBusy($("delete-confirm"), async () => {
    await deleteShift(deletingShift);
    $("delete-dialog").close();
    $("posted-title").focus();
  }));
  $("shift-cancel").addEventListener("click", () => {
    const shiftId = editingShift;
    stopEditing();
    ($("edit-" + shiftId) ?? $("posted-title")).focus();
  });

  $("match-form").addEventListener("submit", (submit) => {
    submit.preventDefault();
    const { from, to } = readFields("free", ["from", "to"]);
    if (!showErrors("free", ["from", "to"], validateFreeTime(from, to))) return;
    freeTime = { from, to };
    drawMatch();
    drawBoard(); // shade the free time on the day line
    $("match-result-title").focus();
  });

  $("claim-form").addEventListener("submit", (event) => {
    event.preventDefault();
    whileBusy($("claim-submit"), submitName);
  });
  $("claim-cancel").addEventListener("click", () => $("claim-dialog").close());

  $("event-form").addEventListener("submit", (submit) => {
    submit.preventDefault();
    const fields = ["name", "date", "place"];
    const { errors, value } = validateEvent(readFields("event", fields), today());
    $("event-form-error").textContent = "";
    if (!showErrors("event", fields, errors)) return;
    whileBusy($("event-submit"), async () => {
      try {
        const id = await (await storeForNew()).createEvent(value);
        $("event-form").reset();
        window.location.hash = `#/event/${id}/edit`;
      } catch (error) {
        $("event-form-error").textContent = error.message;
      }
    });
  });

  $("shift-form").addEventListener("submit", (submit) => {
    submit.preventDefault();
    const { errors, value } = validateShift(readFields("shift", SHIFT_FIELDS));
    $("shift-form-error").textContent = "";
    if (!showErrors("shift", SHIFT_FIELDS, errors)) return;
    whileBusy($("shift-submit"), async () => {
      try {
        const shiftId = editingShift;
        if (shiftId) {
          await store.updateShift(eventId, shiftId, value);
          stopEditing();
          $("edit-" + shiftId)?.focus();
          return;
        }
        await store.addShift(eventId, value);
        // Keep the times and team: the next shift is often similar.
        $("shift-task").value = "";
        $("shift-task").focus();
      } catch (error) {
        $("shift-form-error").textContent = error.message;
      }
    });
  });

  $("organizer-sign-in").addEventListener("click", () => {
    whileBusy($("organizer-sign-in"), () => store.signInOrganizer().catch((error) => say(error.message)));
  });

  $("order").addEventListener("change", (change) => {
    order = change.target.value;
    drawEvent(new Set());
  });

  $("copy-needed").addEventListener("click", async () => {
    const text = buildStillNeededText(data.event, data.shifts, isLocal(eventId) ? "" : linkTo(eventId));
    const copied = await copy(text);
    $("needed-fallback").hidden = copied;
    if (copied) return say("Copied. Paste it into your group chat.");
    $("needed-text").value = text;
    $("needed-text").focus();
    $("needed-text").select();
  });

  $("copy-demo-link").addEventListener("click", async () => {
    say(await copy(linkTo(eventId)) ? "Link copied." : "Your browser blocked copying. Copy the address at the top of the window instead.");
  });

  $("copy-link").addEventListener("click", async () => {
    if (await copy($("share-link").value)) return say("Link copied.");
    $("share-link").focus();
    $("share-link").select();
    say("Your browser blocked copying. The link is selected, so copy it yourself.");
  });

  $("demo-reset").addEventListener("click", () => {
    resetDemo();
    say("The demo is back to how it started.");
  });

  // ---------- theme ----------

  const deviceIsDark = window.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const choice = storage.getItem(THEME_KEY) ?? "auto";
    for (const name of ["light", "dark", "auto"]) $("theme-" + name).checked = name === choice;
    const dark = choice === "dark" || (choice === "auto" && deviceIsDark.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }
  $("theme").addEventListener("change", (change) => {
    storage.setItem(THEME_KEY, change.target.value);
    smoothly(applyTheme);
  });
  deviceIsDark.addEventListener("change", applyTheme);

  // ---------- start ----------

  $("new-note").textContent = openFirebase
    ? "You'll sign in with Google, so only you can add shifts. Members don't need an account."
    : "The shared database isn't on yet, so your event will be saved in this browser only.";
  $("privacy-mode").textContent = openFirebase
    ? "Sheets are saved in an online database, and anyone with an event's link can see the names on it. The demo stays in this browser."
    : "Everything you type stays in this browser.";

  const hasSharedDemo = isSharedDemo(sharedDemoId);
  for (const id of ["home-demo", "home-demo-end"]) if (hasSharedDemo) $(id).setAttribute("href", `#/event/${sharedDemoId}`);
  $("home-demo-note").hidden = !hasSharedDemo;

  applyTheme();
  openPage();
  window.addEventListener("hashchange", () => smoothly(() => {
    openPage();
    // Tell screen readers and keyboard users they're on a new page.
    const { page } = parseRoute(window.location.hash);
    $(`${$("view-event").hidden ? page : "event"}-title`).focus();
    window.scrollTo(0, 0);
    window.dispatchEvent?.(new Event("pagechange")); // stage.js wakes up when home is back
  }));
}
