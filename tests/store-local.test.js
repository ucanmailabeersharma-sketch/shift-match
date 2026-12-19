// Tests for store-local.js: saving, claiming, releasing, and two tabs hearing each other.

import test from "node:test";
import assert from "node:assert/strict";
import { createLocalStore } from "../store-local.js";
import { DEMO_ID, demoDate, makeDemo } from "../demo.js";
import { coverage, validateEvent, validateName, validateShift } from "../logic.js";
import { FakeStorage, idMaker, makeChannelHub } from "./helpers.js";

const EVENT = { name: "Food drive", date: "2026-12-19", place: "Gym" };
const SHIFT = { start: "09:00", end: "10:00", task: "Set up", team: "", slots: 1 };

function makeStore(storage = new FakeStorage(), channel = makeChannelHub()(), prefix = "id", today = "2026-12-15") {
  let time = 0;
  return createLocalStore({ storage, channel, tabEvents: new EventTarget(), newId: idMaker(prefix), now: () => ++time, today: () => today });
}

// The newest snapshot of an event.
function look(store, eventId) {
  let latest;
  store.subscribe(eventId, (data) => (latest = data))();
  return latest;
}

test("create an event, add a shift, claim it and release it", async () => {
  const store = makeStore();
  const eventId = await store.createEvent(EVENT);
  await store.addShift(eventId, SHIFT);
  let { event, shifts } = look(store, eventId);
  assert.equal(event.name, "Food drive");
  assert.equal(event.organizerId, store.memberId());
  assert.deepEqual(shifts[0].claims, []);

  await store.claimSlot(eventId, shifts[0].id, "Maya");
  ({ shifts } = look(store, eventId));
  assert.deepEqual(shifts[0].claims, [{ memberId: store.memberId(), name: "Maya", at: 1 }]);

  await store.releaseSlot(eventId, shifts[0].id);
  assert.deepEqual(look(store, eventId).shifts[0].claims, []);
});

test("a full shift and a repeat sign-up are refused, and nothing changes", async () => {
  const store = makeStore();
  store.putEvent(DEMO_ID, makeDemo("2026-12-15", "someone-else"));
  await assert.rejects(store.claimSlot(DEMO_ID, "demo-shift-0", "Zoe"), /filled up/);
  await assert.rejects(store.claimSlot(DEMO_ID, "demo-shift-2", "sam"), /initial/);
  await store.claimSlot(DEMO_ID, "demo-shift-1", "Zoe");
  await assert.rejects(store.claimSlot(DEMO_ID, "demo-shift-1", "Zoe B."), /already/);
  const names = look(store, DEMO_ID).shifts.map((s) => s.claims.map((c) => c.name));
  assert.deepEqual(names[0], ["Maya", "Theo", "Priya", "Jonah"]);
  assert.deepEqual(names[1], ["Ines", "Zoe"]);
  assert.deepEqual(names[2], ["Sam", "Amara"]);
});

test("nobody can take off someone else's name or add shifts to someone else's event", async () => {
  const store = makeStore();
  store.putEvent(DEMO_ID, makeDemo("2026-12-15", "someone-else"));
  await assert.rejects(store.releaseSlot(DEMO_ID, "demo-shift-0"), /own name/);
  await assert.rejects(store.addShift(DEMO_ID, SHIFT), /organizer/);
});

test("missing events, missing shifts and damaged data are handled", async () => {
  const storage = new FakeStorage();
  const store = makeStore(storage);
  assert.equal(look(store, "nope"), null);
  storage.setItem("shift-match:event:bad", "{not json");
  assert.equal(look(store, "bad"), null);
  await assert.rejects(store.claimSlot("nope", "x", "Maya"), /isn't in this browser/);
  const eventId = await store.createEvent(EVENT);
  await assert.rejects(store.claimSlot(eventId, "x", "Maya"), /no longer/);
});

test("a full or blocked storage gives a readable error", async () => {
  const storage = new FakeStorage();
  const store = makeStore(storage);
  store.memberId();
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  await assert.rejects(store.createEvent(EVENT), /wasn't saved/);
});

test("a second tab sees a change through the channel, until it stops listening", async () => {
  const storage = new FakeStorage();
  const openChannel = makeChannelHub();
  const tabA = makeStore(storage, openChannel(), "a");
  const tabB = makeStore(storage, openChannel(), "b");
  const eventId = await tabA.createEvent(EVENT);
  const seen = [];
  const stop = tabB.subscribe(eventId, (data) => seen.push(data.shifts.length));
  await tabA.addShift(eventId, SHIFT);
  stop();
  await tabA.addShift(eventId, SHIFT);
  assert.deepEqual(seen, [0, 1]);
  assert.equal(tabA.memberId(), tabB.memberId(), "two tabs of one browser are one person");
});

test("a second tab also updates from the browser's storage event", async () => {
  const storage = new FakeStorage();
  const tabEvents = new EventTarget();
  const store = createLocalStore({ storage, channel: new EventTarget(), tabEvents, newId: idMaker("x") });
  storage.setItem("shift-match:event:demo", JSON.stringify(makeDemo("2026-12-15", "o")));
  let count = 0;
  store.subscribe("demo", () => count++);
  tabEvents.dispatchEvent(Object.assign(new Event("storage"), { key: "shift-match:event:demo" }));
  tabEvents.dispatchEvent(Object.assign(new Event("storage"), { key: "something-else" }));
  assert.equal(count, 2);
});

test("works with Node's real BroadcastChannel, not only the pretend one", async () => {
  const storage = new FakeStorage();
  const [one, two] = [new BroadcastChannel("shift-match-test"), new BroadcastChannel("shift-match-test")];
  try {
    const tabA = makeStore(storage, one, "a");
    const tabB = makeStore(storage, two, "b");
    const eventId = await tabA.createEvent(EVENT);
    const heard = new Promise((resolve, reject) => {
      tabB.subscribe(eventId, (data) => data.shifts.length && resolve(data));
      setTimeout(() => reject(new Error("tab B never heard about the shift")), 1000);
    });
    await tabA.addShift(eventId, SHIFT);
    assert.equal((await heard).shifts[0].task, "Set up");
  } finally {
    one.close();
    two.close();
  }
});

test("the demo is always a Saturday, 7 to 13 days out", () => {
  assert.equal(demoDate("2026-12-15"), "2026-12-26");
  assert.equal(demoDate("2026-12-19"), "2026-12-26");
  assert.equal(demoDate("2027-01-18"), "2027-01-30");
});

test("the demo data passes the same checks as typed-in data, and has full and open shifts", () => {
  const { event, shifts } = makeDemo("2026-12-15", "me");
  assert.deepEqual(validateEvent(event, "2026-12-15").errors, {});
  for (const shift of Object.values(shifts)) {
    assert.deepEqual(validateShift(shift).errors, {});
    for (const { name } of Object.values(shift.claims)) assert.equal(validateName(name).error, "");
  }
  const store = makeStore();
  store.putEvent(DEMO_ID, makeDemo("2026-12-15", "me"));
  const { slots, filled, open } = coverage(look(store, DEMO_ID).shifts);
  assert.deepEqual({ slots, filled, open }, { slots: 20, filled: 9, open: 11 });
});

const editOf = (more) => ({ start: "09:00", end: "10:00", task: "Set up", team: "", slots: 4, ...more });

test("the organizer can edit a shift, remove a name and delete a shift", async () => {
  const store = makeStore();
  store.putEvent(DEMO_ID, makeDemo("2026-12-15", store.memberId()));
  const first = () => look(store, DEMO_ID).shifts.find((s) => s.id === "demo-shift-0");

  await assert.rejects(store.updateShift(DEMO_ID, "demo-shift-0", editOf({ slots: 3 })), /4 people are signed up/);
  await store.updateShift(DEMO_ID, "demo-shift-0", editOf({ task: "Set up chairs", slots: 5 }));
  assert.equal(first().task, "Set up chairs");
  assert.equal(first().claims.length, 4, "editing keeps the names");

  await store.removeClaim(DEMO_ID, "demo-shift-0", first().claims[1].memberId);
  assert.deepEqual(first().claims.map((c) => c.name), ["Maya", "Priya", "Jonah"]);
  await store.deleteShift(DEMO_ID, "demo-shift-0");
  assert.equal(first(), undefined);
  await assert.rejects(store.deleteShift(DEMO_ID, "demo-shift-0"), /no longer/);
});

test("someone who isn't the organizer is refused every organizer change, and nothing changes", async () => {
  const storage = new FakeStorage();
  const store = makeStore(storage);
  store.putEvent(DEMO_ID, makeDemo("2026-12-15", "someone-else"));
  const before = storage.getItem("shift-match:event:demo");
  await assert.rejects(store.updateShift(DEMO_ID, "demo-shift-0", editOf()), /Only the organizer/);
  await assert.rejects(store.removeClaim(DEMO_ID, "demo-shift-0", "demo-person-0-0"), /Only the organizer/);
  await assert.rejects(store.deleteShift(DEMO_ID, "demo-shift-0"), /Only the organizer/);
  assert.equal(storage.getItem("shift-match:event:demo"), before);
});

test("the judge's case: one person can't hold shifts at the same time, but back to back is fine", async () => {
  const store = makeStore();
  const eventId = await store.createEvent(EVENT);
  for (const [start, end, task] of [["09:30", "12:30", "Welcome"], ["10:00", "11:15", "Early"], ["11:15", "12:30", "Late"]]) {
    await store.addShift(eventId, { ...SHIFT, start, end, task });
  }
  const ids = Object.fromEntries(look(store, eventId).shifts.map((s) => [s.task, s.id]));
  await store.claimSlot(eventId, ids.Welcome, "Maya");
  await assert.rejects(store.claimSlot(eventId, ids.Early, "Maya"), /already on 9:30 AM to 12:30 PM/);
  await assert.rejects(store.claimSlot(eventId, ids.Late, "Maya"), /already on 9:30 AM to 12:30 PM/);
  await store.releaseSlot(eventId, ids.Welcome);
  await store.claimSlot(eventId, ids.Early, "Maya");
  await store.claimSlot(eventId, ids.Late, "Maya");
  await assert.rejects(store.claimSlot(eventId, ids.Welcome, "Maya"), /already on/);
});

test("sign-ups close the day after the event, but the sheet can still be read", async () => {
  const storage = new FakeStorage();
  const eventId = await makeStore(storage).createEvent(EVENT);
  const dayOf = makeStore(storage, undefined, "b", "2026-12-19");
  await dayOf.addShift(eventId, SHIFT);
  const after = makeStore(storage, undefined, "c", "2026-12-20");
  const shiftId = look(after, eventId).shifts[0].id;
  await assert.rejects(after.claimSlot(eventId, shiftId, "Maya"), /over/);
  await dayOf.claimSlot(eventId, shiftId, "Maya");
});
