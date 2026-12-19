// Tests for logic.js: every rule of the sign-up sheet, with no page and no storage.
// Run every test with:  node --test

import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStillNeededText, checkClaim, checkRelease, checkRemove, checkShiftEdit, cleanText, coverage,
  describeChange, formatDate, formatTime, formatTimeRange, groupByTeam, matchShifts, overlaps,
  parseRoute, shiftStatus, sortShifts, todayString, validateEvent, validateFreeTime, validateName, validateShift, dayRange, hourMarks, placeInDay,
} from "../logic.js";

const claim = (memberId, name, at = 1) => ({ memberId, name, at });
const shift = (more = {}) => ({
  id: "s1", start: "09:00", end: "10:30", task: "Set up tables", team: "", slots: 2, claims: [], ...more,
});

// ---------- times and dates ----------

test("formatTime turns 24-hour time into AM and PM", () => {
  assert.equal(formatTime("00:05"), "12:05 AM");
  assert.equal(formatTime("09:00"), "9:00 AM");
  assert.equal(formatTime("12:00"), "12:00 PM");
  assert.equal(formatTime("17:45"), "5:45 PM");
});

test("formatTimeRange says AM or PM once when both times share it", () => {
  assert.equal(formatTimeRange("09:00", "10:30"), "9:00 to 10:30 AM");
  assert.equal(formatTimeRange("11:00", "12:30"), "11:00 AM to 12:30 PM");
});

test("formatDate keeps the calendar day in every time zone", () => {
  assert.equal(formatDate("2026-12-19"), "Sat, Dec 19, 2026");
  assert.equal(formatDate("2027-01-01"), "Fri, Jan 1, 2027");
});

test("todayString uses the local day, padded", () => {
  assert.equal(todayString(new Date(2027, 0, 5, 23, 30)), "2027-01-05");
});

test("sortShifts goes by start, then end, then task, and leaves the input alone", () => {
  const input = [
    shift({ id: "late", start: "13:00", end: "14:00" }),
    shift({ id: "b", start: "09:00", end: "10:00", task: "Welcome table" }),
    shift({ id: "long", start: "09:00", end: "11:00" }),
    shift({ id: "a", start: "09:00", end: "10:00", task: "Carry boxes" }),
  ];
  assert.deepEqual(sortShifts(input).map((s) => s.id), ["a", "b", "long", "late"]);
  assert.equal(input[0].id, "late");
});

// ---------- coverage ----------

test("shiftStatus counts filled and open spots", () => {
  assert.deepEqual(shiftStatus(shift({ slots: 3, claims: [claim("m1", "Maya")] })), { filled: 1, open: 2, isFull: false });
  assert.deepEqual(shiftStatus(shift({ slots: 1, claims: [claim("m1", "Maya")] })), { filled: 1, open: 0, isFull: true });
});

test("an overfull shift shows 0 open, never a negative number", () => {
  const over = shift({ slots: 1, claims: [claim("m1", "Maya"), claim("m2", "Leo")] });
  assert.deepEqual(shiftStatus(over), { filled: 2, open: 0, isFull: true });
});

test("coverage adds up the event and lists shifts that still need people, in time order", () => {
  const result = coverage([
    shift({ id: "late", start: "13:00", end: "14:00", slots: 2 }),
    shift({ id: "full", slots: 1, claims: [claim("m1", "Maya")] }),
    shift({ id: "early", start: "08:00", end: "09:00", slots: 3, claims: [claim("m1", "Maya")] }),
  ]);
  assert.equal(result.slots, 6);
  assert.equal(result.filled, 2);
  assert.equal(result.open, 4);
  assert.deepEqual(result.needy.map((s) => s.id), ["early", "late"]);
});

test("extra people on one shift don't hide an open spot on another", () => {
  const result = coverage([
    shift({ id: "over", slots: 1, claims: [claim("m1", "Maya"), claim("m2", "Leo")] }),
    shift({ id: "empty", slots: 1 }),
  ]);
  assert.equal(result.filled, 1);
  assert.equal(result.open, 1);
});

test("coverage of no shifts is all zeros", () => {
  assert.deepEqual(coverage([]), { slots: 0, filled: 0, open: 0, needy: [] });
});

test("groupByTeam sorts teams by name and puts shifts with no team last", () => {
  const groups = groupByTeam([
    shift({ id: "1", team: "" }), shift({ id: "2", team: "Setup" }), shift({ id: "3", team: "Crafts" }),
    shift({ id: "4", team: "setup", start: "08:00", end: "08:30" }),
  ]);
  assert.deepEqual(groups.map((g) => [g.team, g.shifts.map((s) => s.id)]), [
    ["Crafts", ["3"]], ["Setup", ["4", "2"]], ["", ["1"]],
  ]);
});

// ---------- claiming and releasing ----------

test("checkClaim lets a new person take an open spot", () => {
  assert.equal(checkClaim(shift({ claims: [claim("m1", "Maya")] }), "m2", "Leo"), null);
});

test("checkClaim refuses a full shift", () => {
  const full = shift({ slots: 1, claims: [claim("m1", "Maya")] });
  assert.match(checkClaim(full, "m2", "Leo"), /filled up/);
});

test("checkClaim refuses the same person twice, even with another name", () => {
  assert.match(checkClaim(shift({ claims: [claim("m1", "Maya")] }), "m1", "Leo"), /already/);
});

test("checkClaim refuses a name already on the shift, ignoring capitals", () => {
  assert.match(checkClaim(shift({ claims: [claim("m1", "Maya")] }), "m2", "maya"), /initial/);
});

test("checkClaim and checkRelease handle a shift that is gone", () => {
  assert.match(checkClaim(undefined, "m1", "Maya"), /no longer/);
  assert.match(checkRelease(undefined, "m1"), /no longer/);
});

test("checkRelease only lets people take off their own name", () => {
  const s = shift({ claims: [claim("m1", "Maya")] });
  assert.equal(checkRelease(s, "m1"), null);
  assert.match(checkRelease(s, "m2"), /own name/);
});

// ---------- checking what people type ----------

test("cleanText trims and collapses spaces", () => {
  assert.equal(cleanText("  Set   up \n tables "), "Set up tables");
  assert.equal(cleanText(undefined), "");
});

test("validateName accepts first names, in any alphabet, plus one initial", () => {
  for (const name of ["Maya", "Maya R.", "Maya R", "Anne-Marie", "D'Andre", "José", "आरव"]) {
    assert.equal(validateName(name).error, "", name);
  }
  assert.equal(validateName("  Maya   R. ").value, "Maya R.");
});

test("validateName refuses full names, emails, phone numbers, blanks and long text", () => {
  for (const name of ["", "   ", "Maya Rodriguez", "maya@example.com", "4045550100", "Maya7", "<b>Maya</b>", "M".repeat(21)]) {
    assert.notEqual(validateName(name).error, "", name);
  }
});

test("validateEvent returns clean values", () => {
  const { errors, value } = validateEvent({ name: " Food  drive ", date: "2026-12-19", place: " Gym " }, "2026-12-15");
  assert.deepEqual(errors, {});
  assert.deepEqual(value, { name: "Food drive", date: "2026-12-19", place: "Gym" });
});

test("validateEvent names every field that needs fixing", () => {
  assert.deepEqual(Object.keys(validateEvent({}, "2026-12-15").errors).sort(), ["date", "name", "place"]);
  assert.match(validateEvent({ name: "A", date: "2026-12-14", place: "B" }, "2026-12-15").errors.date, /passed/);
  assert.equal(validateEvent({ name: "A", date: "2026-12-15", place: "B" }, "2026-12-15").errors.date, undefined);
  assert.ok(validateEvent({ name: "A", date: "2027-02-30", place: "B" }, "2026-12-15").errors.date, "Feb 30 is not a day");
  assert.ok(validateEvent({ name: "A".repeat(81), date: "2026-12-19", place: "B" }, "2026-12-15").errors.name);
});

test("validateShift returns clean values, with slots as a number", () => {
  const { errors, value } = validateShift({ start: "09:00", end: "10:30", task: " Set up ", team: " Setup ", slots: "3" });
  assert.deepEqual(errors, {});
  assert.deepEqual(value, { start: "09:00", end: "10:30", task: "Set up", team: "Setup", slots: 3 });
});

test("validateShift catches missing, backwards and impossible values", () => {
  assert.deepEqual(Object.keys(validateShift({}).errors).sort(), ["end", "slots", "start", "task"]);
  const ok = { start: "09:00", end: "10:00", task: "Set up", slots: "2" };
  assert.match(validateShift({ ...ok, end: "09:00" }).errors.end, /after/);
  assert.ok(validateShift({ ...ok, start: "25:00" }).errors.start);
  for (const slots of ["0", "-1", "2.5", "31", "two", ""]) {
    assert.ok(validateShift({ ...ok, slots }).errors.slots, "slots " + slots);
  }
});

// ---------- text people read ----------

test("buildStillNeededText lists open shifts only, and the link when there is one", () => {
  const event = { name: "Food drive", date: "2026-12-19", place: "Gym" };
  const shifts = [
    shift({ id: "late", start: "13:00", end: "14:00", task: "Clean up", slots: 1 }),
    shift({ id: "early", slots: 3, claims: [claim("m1", "Maya")] }),
    shift({ id: "full", task: "Greeter", slots: 1, claims: [claim("m1", "Maya")] }),
  ];
  assert.equal(
    buildStillNeededText(event, shifts, "https://example.com/#/event/1"),
    [
      "Food drive, Sat, Dec 19, 2026, Gym",
      "Still needed: 3 people",
      "- 9:00 to 10:30 AM, Set up tables: 2 more",
      "- 1:00 to 2:00 PM, Clean up: 1 more",
      "Sign up: https://example.com/#/event/1",
    ].join("\n")
  );
  assert.doesNotMatch(buildStillNeededText(event, shifts), /Sign up/);
  assert.doesNotMatch(buildStillNeededText(event, shifts), /Maya/, "names stay out of the group chat text");
});

test("buildStillNeededText handles one person, full events and no shifts", () => {
  const event = { name: "Food drive", date: "2026-12-19", place: "Gym" };
  assert.match(buildStillNeededText(event, [shift({ slots: 1 })]), /Still needed: 1 person\n/);
  assert.match(buildStillNeededText(event, [shift({ slots: 1, claims: [claim("m1", "Maya")] })]), /Every shift is covered/);
  assert.match(buildStillNeededText(event, []), /No shifts posted yet/);
});

test("describeChange reports sign-ups, releases and new shifts", () => {
  const before = [shift()];
  assert.equal(describeChange(before, [shift({ claims: [claim("m1", "Maya")] })]), "Maya signed up for Set up tables. 1 spot still open.");
  assert.equal(
    describeChange([shift({ slots: 1 })], [shift({ slots: 1, claims: [claim("m1", "Maya")] })]),
    "Maya signed up for Set up tables. It's full now."
  );
  assert.equal(describeChange([shift({ claims: [claim("m1", "Maya")] })], before), "Maya came off Set up tables. 2 spots still open.");
  assert.equal(describeChange(before, [shift(), shift({ id: "s2", task: "Greeter" })]), "New shift added: Greeter, 9:00 to 10:30 AM.");
  assert.equal(describeChange(before, [shift()]), "");
});

// ---------- links ----------

test("parseRoute reads the part of the link after #", () => {
  assert.deepEqual(parseRoute(""), { page: "home" });
  assert.deepEqual(parseRoute("#/new"), { page: "new" });
  assert.deepEqual(parseRoute("#/event/abc-123"), { page: "event", eventId: "abc-123" });
  assert.deepEqual(parseRoute("#/event/abc-123/edit"), { page: "edit", eventId: "abc-123" });
  assert.deepEqual(parseRoute("#/event/../../x"), { page: "home" });
  assert.deepEqual(parseRoute("#nonsense"), { page: "home" });
});

// ---------- organizer fixes ----------

test("checkShiftEdit won't let spots drop below the names already there", () => {
  const two = shift({ slots: 3, claims: [claim("m1", "Maya"), claim("m2", "Leo")] });
  assert.equal(checkShiftEdit(two, { slots: 2 }), null);
  assert.match(checkShiftEdit(two, { slots: 1 }), /2 people are signed up/);
  assert.match(checkShiftEdit(undefined, { slots: 1 }), /no longer/);
});

test("checkRemove needs the shift and the name to still be there", () => {
  const s = shift({ claims: [claim("m1", "Maya")] });
  assert.equal(checkRemove(s, "m1"), null);
  assert.match(checkRemove(s, "m2"), /already off/);
  assert.match(checkRemove(undefined, "m1"), /no longer/);
});

test("describeChange reports edited and deleted shifts", () => {
  assert.equal(describeChange([shift()], []), "Shift deleted: Set up tables.");
  assert.equal(
    describeChange([shift()], [shift({ start: "09:30", task: "Set up chairs" })]),
    "Shift changed: Set up chairs, 9:30 to 10:30 AM. 2 spots still open."
  );
});

// ---------- matching ----------

// The case from the 2026-12-15 judge report: one person was let onto all three of these.
const WELCOME = shift({ id: "welcome", start: "09:30", end: "12:30", task: "Welcome table" });
const EARLY = shift({ id: "early", start: "10:00", end: "11:15", task: "Make cards", slots: 5 });
const LATE = shift({ id: "late", start: "11:15", end: "12:30", task: "Make cards", slots: 5 });
const held = (s, memberId = "m1", name = "Maya") => ({ ...s, claims: [claim(memberId, name)] });

test("overlaps: partly, fully inside, the same, and either way round", () => {
  assert.equal(overlaps(WELCOME, EARLY), true);
  assert.equal(overlaps(EARLY, WELCOME), true);
  assert.equal(overlaps(WELCOME, LATE), true);
  assert.equal(overlaps(EARLY, EARLY), true);
  assert.equal(overlaps({ start: "09:00", end: "10:30" }, { start: "10:00", end: "11:00" }), true);
});

test("overlaps: back-to-back and separate shifts don't", () => {
  assert.equal(overlaps(EARLY, LATE), false);
  assert.equal(overlaps(LATE, EARLY), false);
  assert.equal(overlaps({ start: "08:00", end: "09:00" }, LATE), false);
});

test("checkClaim refuses a clash with the person's other shifts, and names the time", () => {
  const all = [held(WELCOME), EARLY, LATE];
  assert.match(checkClaim(EARLY, "m1", "Maya", all), /You're already on 9:30 AM to 12:30 PM/);
  assert.match(checkClaim(LATE, "m1", "Maya", all), /You're already on 9:30 AM to 12:30 PM/);
  assert.match(checkClaim(WELCOME, "m1", "Maya", [WELCOME, held(EARLY), LATE]), /You're already on 10:00 to 11:15 AM/);
});

test("checkClaim allows back-to-back shifts, and other people's shifts don't count", () => {
  assert.equal(checkClaim(LATE, "m1", "Maya", [WELCOME, held(EARLY), LATE]), null);
  assert.equal(checkClaim(EARLY, "m1", "Maya", [held(WELCOME, "m2", "Leo"), EARLY, LATE]), null);
});

test("matchShifts puts the emptiest shift first, then the earliest", () => {
  const shifts = [
    shift({ id: "one", start: "09:00", end: "10:00", slots: 1 }),
    shift({ id: "three-late", start: "11:00", end: "12:00", slots: 3 }),
    shift({ id: "three-early", start: "10:00", end: "11:00", slots: 4, claims: [claim("m2", "Leo")] }),
  ];
  assert.deepEqual(matchShifts(shifts, "09:00", "12:00", "m1").map((s) => s.id), ["three-early", "three-late", "one"]);
});

test("matchShifts only offers shifts that fit completely inside the free time", () => {
  const ids = (from, to) => matchShifts([WELCOME, EARLY, LATE], from, to, "m1").map((s) => s.id);
  assert.deepEqual(ids("10:00", "11:15"), ["early"]);
  assert.deepEqual(ids("10:00", "12:30"), ["early", "late"]);
  assert.deepEqual(ids("10:01", "11:15"), []);
  assert.deepEqual(ids("13:00", "15:00"), []);
});

test("matchShifts leaves out full shifts, the person's own, and ones that clash", () => {
  const full = shift({ id: "full", start: "08:00", end: "09:00", slots: 1, claims: [claim("m2", "Leo")] });
  const ids = (shifts) => matchShifts(shifts, "08:00", "13:00", "m1").map((s) => s.id);
  assert.deepEqual(ids([full, held(WELCOME), EARLY, LATE]), []);
  assert.deepEqual(ids([full, WELCOME, held(EARLY), LATE]), ["late"]);
});

test("validateFreeTime needs two times in order", () => {
  assert.deepEqual(validateFreeTime("09:00", "11:00"), {});
  assert.deepEqual(Object.keys(validateFreeTime("", "")).sort(), ["from", "to"]);
  assert.match(validateFreeTime("11:00", "09:00").to, /after/);
});

// ---------- the day line ----------

test("the day line runs over whole hours and holds every shift", () => {
  const shifts = [{ start: "09:30", end: "12:30" }, { start: "09:00", end: "10:00" }, { start: "12:30", end: "13:15" }];
  assert.deepEqual(dayRange(shifts), { from: 540, to: 840 });
  assert.deepEqual(dayRange([{ start: "23:00", end: "23:59" }]), { from: 1380, to: 1440 });
  assert.equal(dayRange([]), null);
});

test("a shift sits at its own time, and free time past the ends is cut off", () => {
  const range = { from: 540, to: 840 }; // 9 AM to 2 PM, so one hour is 20%
  assert.deepEqual(placeInDay("10:00", "11:15", range), { left: 20, width: 25 });
  assert.deepEqual(placeInDay("09:00", "14:00", range), { left: 0, width: 100 });
  assert.deepEqual(placeInDay("07:00", "10:00", range), { left: 0, width: 20 });
  assert.deepEqual(placeInDay("15:00", "16:00", range), { left: 100, width: 0 });
});

test("hour marks: one per hour, with noon and midnight named correctly", () => {
  assert.deepEqual(hourMarks({ from: 660, to: 780 }), [{ at: 0, label: "11 AM" }, { at: 50, label: "12 PM" }]);
  assert.deepEqual(hourMarks({ from: 0, to: 60 }), [{ at: 0, label: "12 AM" }]);
});
