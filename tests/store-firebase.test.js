// Tests for store-firebase.js against a PRETEND Firebase (pretend-firebase.js).
// Passing here means our code calls the functions in the right order. It does NOT prove
// that the real Firebase or firestore.rules work: that needs a real project.

import test from "node:test";
import assert from "node:assert/strict";
import { createFirestoreStore } from "../store-firebase.js";
import { pretendFirebase } from "./pretend-firebase.js";

const EVENT = { name: "Food drive", date: "2026-12-19", place: "Gym" };
const SHIFT = { start: "09:00", end: "10:00", task: "Set up", team: "", slots: 1 };
const TODAY = () => "2026-12-15";
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

async function organizerWithShift(firebase) {
  const organizer = await createFirestoreStore({}, async () => firebase.sdkFor("org"), TODAY);
  const eventId = await organizer.createEvent(EVENT);
  await organizer.addShift(eventId, SHIFT);
  return { organizer, eventId };
}

async function watch(store, eventId) {
  const seen = { latest: undefined, error: null };
  seen.stop = store.subscribe(eventId, (data) => (seen.latest = data), (error) => (seen.error = error));
  await settle();
  return seen;
}

test("pretend Firebase: organizer posts, member claims, both see it, member releases", async () => {
  const firebase = pretendFirebase();
  const { organizer, eventId } = await organizerWithShift(firebase);
  const member = await createFirestoreStore({}, async () => firebase.sdkFor("maya"), TODAY);
  const organizerView = await watch(organizer, eventId);
  const memberView = await watch(member, eventId);

  assert.equal(memberView.latest.event.organizerId, "org-google");
  const shiftId = memberView.latest.shifts[0].id;
  await member.claimSlot(eventId, shiftId, "Maya");
  assert.deepEqual(organizerView.latest.shifts[0].claims, [{ memberId: "maya", name: "Maya", at: 1 }]);
  await member.releaseSlot(eventId, shiftId);
  assert.deepEqual(organizerView.latest.shifts[0].claims, []);
});

test("pretend Firebase: two people after the last spot, only one gets it", async () => {
  const firebase = pretendFirebase();
  const { organizer, eventId } = await organizerWithShift(firebase);
  const shiftId = (await watch(organizer, eventId)).latest.shifts[0].id;
  const fast = await createFirestoreStore({}, async () => firebase.sdkFor("leo"), TODAY);
  let raced = false;
  const slow = await createFirestoreStore({}, async () => firebase.sdkFor("maya", {
    duringTransaction: async () => {
      if (raced) return;
      raced = true;
      await fast.claimSlot(eventId, shiftId, "Leo");
    },
  }), TODAY);
  await assert.rejects(slow.claimSlot(eventId, shiftId, "Maya"), /filled up/);
  const claims = firebase.docs.get(`events/${eventId}/shifts/${shiftId}`).claims;
  assert.deepEqual(Object.values(claims).map((c) => c.name), ["Leo"]);
});

test("pretend Firebase: a missing event is null, and stopping stops updates", async () => {
  const firebase = pretendFirebase();
  const member = await createFirestoreStore({}, async () => firebase.sdkFor("maya"), TODAY);
  assert.equal((await watch(member, "nope")).latest, null);

  const { organizer, eventId } = await organizerWithShift(firebase);
  const view = await watch(member, eventId);
  view.stop();
  await organizer.addShift(eventId, SHIFT);
  assert.equal(view.latest.shifts.length, 1);
});

test("pretend Firebase: error codes become sentences", async () => {
  const firebase = pretendFirebase();
  const blocked = await createFirestoreStore({}, async () => firebase.sdkFor("x", { popupError: "auth/popup-blocked" }));
  await assert.rejects(blocked.createEvent(EVENT), /Allow pop-ups/);
  const denied = await createFirestoreStore({}, async () => firebase.sdkFor("x", { readError: "permission-denied" }));
  assert.match((await watch(denied, "e")).error.message, /The database said no/);
});

test("pretend Firebase: the organizer edits a shift, removes a name and deletes a shift", async () => {
  const firebase = pretendFirebase();
  const { organizer, eventId } = await organizerWithShift(firebase);
  const member = await createFirestoreStore({}, async () => firebase.sdkFor("maya"), TODAY);
  const view = await watch(organizer, eventId);
  const shiftId = view.latest.shifts[0].id;
  await member.claimSlot(eventId, shiftId, "Maya");

  await organizer.updateShift(eventId, shiftId, { ...SHIFT, task: "Set up chairs", slots: 2 });
  assert.equal(view.latest.shifts[0].task, "Set up chairs");
  assert.equal(view.latest.shifts[0].claims[0].name, "Maya", "editing keeps the names");
  await organizer.removeClaim(eventId, shiftId, "maya");
  assert.deepEqual(view.latest.shifts[0].claims, []);
  await assert.rejects(organizer.removeClaim(eventId, shiftId, "maya"), /already off/);
  await organizer.deleteShift(eventId, shiftId);
  assert.deepEqual(view.latest.shifts, []);
});

test("pretend Firebase: members and other Google users are refused every organizer change", async () => {
  const firebase = pretendFirebase();
  const { organizer, eventId } = await organizerWithShift(firebase);
  const shiftId = (await watch(organizer, eventId)).latest.shifts[0].id;
  await organizer.claimSlot(eventId, shiftId, "Maya");
  const before = JSON.stringify([...firebase.docs]);
  const member = await createFirestoreStore({}, async () => firebase.sdkFor("leo"), TODAY);
  for (const signIn of [false, true]) {
    if (signIn) await member.signInOrganizer(); // a Google user, but not this event's organizer
    await assert.rejects(member.addShift(eventId, SHIFT), /Only the organizer/);
    await assert.rejects(member.updateShift(eventId, shiftId, SHIFT), /Only the organizer/);
    await assert.rejects(member.removeClaim(eventId, shiftId, "org-google"), /Only the organizer/);
    await assert.rejects(member.deleteShift(eventId, shiftId), /Only the organizer/);
  }
  assert.equal(JSON.stringify([...firebase.docs]), before);
});

test("pretend Firebase: clashing shifts and past events are refused", async () => {
  const firebase = pretendFirebase();
  const { organizer, eventId } = await organizerWithShift(firebase);
  await organizer.addShift(eventId, { ...SHIFT, start: "09:30", end: "11:00", task: "Greeter" });
  await organizer.addShift(eventId, { ...SHIFT, start: "10:00", end: "11:00", task: "Photos" });
  const ids = Object.fromEntries((await watch(organizer, eventId)).latest.shifts.map((s) => [s.task, s.id]));
  const member = await createFirestoreStore({}, async () => firebase.sdkFor("maya"), TODAY);
  await member.claimSlot(eventId, ids["Set up"], "Maya");
  await assert.rejects(member.claimSlot(eventId, ids.Greeter, "Maya"), /already on 9:00 to 10:00 AM/);
  await member.claimSlot(eventId, ids.Photos, "Maya"); // back to back

  const late = await createFirestoreStore({}, async () => firebase.sdkFor("leo"), () => "2026-12-20");
  await assert.rejects(late.claimSlot(eventId, ids.Greeter, "Leo"), /over/);
});
