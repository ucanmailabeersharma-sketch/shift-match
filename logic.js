// The rules of the sign-up sheet. Every function here is "pure": it only uses what it is
// given and changes nothing else, so tests/logic.test.js can check it without a page or a
// database. Both storage files (store-local.js, store-firebase.js) use these same rules.
//
// A shift looks like this everywhere in the app:
//   { id, start: "09:00", end: "10:30", task, team, slots: 3,
//     claims: [{ memberId, name, at }] }     <- one claim = one name on one line

export const LIMITS = { name: 20, eventName: 80, place: 80, task: 60, team: 30, slots: 30 };

// ---------- times and dates ----------

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function formatTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

export function formatTimeRange(start, end) {
  const from = formatTime(start);
  const to = formatTime(end);
  const sameHalf = from.slice(-2) === to.slice(-2);
  return `${sameHalf ? from.slice(0, -3) : from} to ${to}`;
}

// "2026-12-19" has no time zone. Reading and writing it as UTC keeps it on the same day
// everywhere; reading it as local time could show the day before.
export function formatDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

export function todayString(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00Z");
  // JavaScript turns Feb 30 into Mar 2, so check that the same day comes back out.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

// Times like "09:00" sort correctly as plain text because they are always 5 characters.
export function sortShifts(shifts) {
  const key = (s) => `${s.start} ${s.end} ${s.task.toLowerCase()}`;
  return [...shifts].sort((a, b) => key(a).localeCompare(key(b)));
}

// ---------- coverage ----------

export function shiftStatus(shift) {
  const filled = shift.claims.length;
  const open = Math.max(0, shift.slots - filled);
  return { filled, open, isFull: open === 0 };
}

export function coverage(shifts) {
  const slots = shifts.reduce((sum, s) => sum + s.slots, 0);
  const open = shifts.reduce((sum, s) => sum + shiftStatus(s).open, 0);
  const needy = sortShifts(shifts).filter((s) => !shiftStatus(s).isFull);
  return { slots, filled: slots - open, open, needy };
}

export function groupByTeam(shifts) {
  const groups = new Map();
  for (const shift of sortShifts(shifts)) {
    const key = shift.team.toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(shift);
  }
  return [...groups.keys()]
    .sort((a, b) => (a === "") - (b === "") || a.localeCompare(b))
    .map((key) => {
      const team = groups.get(key);
      // "setup" and "Setup" are one team: show the spelling with a capital if there is one.
      return { team: team.map((s) => s.team).sort()[0], shifts: team };
    });
}

// ---------- the day line ----------
// The sheet draws the day from left to right, with a thin line at every hour.

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// The whole hours that hold every shift: 9:00 to 13:15 gives { from: 540, to: 840 }, in minutes.
export function dayRange(shifts) {
  if (!shifts.length) return null;
  return {
    from: Math.floor(Math.min(...shifts.map((s) => toMinutes(s.start))) / 60) * 60,
    to: Math.ceil(Math.max(...shifts.map((s) => toMinutes(s.end))) / 60) * 60,
  };
}

// Where a stretch of time sits on that line, in percent. Anything outside the line is cut off.
export function placeInDay(start, end, range) {
  const percent = (time) =>
    Math.min(100, Math.max(0, ((toMinutes(time) - range.from) / (range.to - range.from)) * 100));
  const round = (n) => Math.round(n * 100) / 100;
  return { left: round(percent(start)), width: round(percent(end) - percent(start)) };
}

// The hour lines between the two ends: [{ at: 20, label: "10 AM" }, ...]
export function hourMarks(range) {
  const marks = [];
  for (let m = range.from; m < range.to; m += 60) {
    const hour = m / 60;
    marks.push({
      at: Math.round(((m - range.from) / (range.to - range.from)) * 10000) / 100,
      label: `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`,
    });
  }
  return marks;
}

// ---------- matching people to shifts ----------

// Two shifts overlap if each one starts before the other ends. "Before" and not "before or
// at": a shift ending at 11:15 and one starting at 11:15 are back to back, which is fine.
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}

// The shift this person already has at the same time as `shift`, if there is one.
function findClash(shift, memberId, allShifts) {
  return allShifts.find((other) =>
    other.id !== shift.id && other.claims.some((c) => c.memberId === memberId) && overlaps(other, shift));
}

// The open shifts someone could take if they're free between `from` and `to`, best first.
// "Best" is the one that needs the most people. sortShifts puts earlier ones first, and
// sort() keeps that order when two shifts need the same number.
export function matchShifts(shifts, from, to, memberId) {
  return sortShifts(shifts)
    .filter((s) => s.start >= from && s.end <= to)
    .filter((s) => !shiftStatus(s).isFull)
    .filter((s) => !s.claims.some((c) => c.memberId === memberId))
    .filter((s) => !findClash(s, memberId, shifts))
    .sort((a, b) => shiftStatus(b).open - shiftStatus(a).open);
}

// ---------- claiming, releasing and fixing ----------
// These return null when it's fine, or a sentence saying what's wrong.

const GONE = "That shift is no longer on the sheet.";

// allShifts: every shift of the event, to look for a clash with the person's other ones.
export function checkClaim(shift, memberId, name, allShifts = []) {
  if (!shift) return GONE;
  if (shift.claims.some((c) => c.memberId === memberId)) return "You're already signed up for this shift.";
  if (shiftStatus(shift).isFull) return "This shift just filled up. Pick another one.";
  const clash = findClash(shift, memberId, allShifts);
  if (clash) {
    return `You're already on ${formatTimeRange(clash.start, clash.end)} (${clash.task}), which is at the same time.`;
  }
  if (shift.claims.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return `Someone named ${name} is already on this shift. Add your last initial, like "${name.split(" ")[0]} R."`;
  }
  return null;
}

export function checkRelease(shift, memberId) {
  if (!shift) return GONE;
  if (!shift.claims.some((c) => c.memberId === memberId)) return "You can only take off your own name.";
  return null;
}

// The organizer's two fixes: changing a shift, and taking someone's name off.
export function checkShiftEdit(shift, value) {
  if (!shift) return GONE;
  const { filled } = shiftStatus(shift);
  if (value.slots < filled) {
    return `${plural(filled, "person is", "people are")} signed up, so keep at least ${plural(filled, "spot")} or remove a name first.`;
  }
  return null;
}

export function checkRemove(shift, memberId) {
  if (!shift) return GONE;
  if (!shift.claims.some((c) => c.memberId === memberId)) return "That name is already off this shift.";
  return null;
}

// Dates like "2026-12-19" compare correctly as text. The day of the event still counts as open.
export function isPast(event, today) {
  return event.date < today;
}

export const PAST_EVENT = "This event is over, so sign-ups are closed.";
export const ONLY_ORGANIZER = "Only the organizer who posted this event can change its shifts.";

// ---------- checking what people type ----------

export function cleanText(text) {
  return String(text ?? "").trim().replace(/\s+/g, " ");
}

// One word made of letters (any alphabet), with hyphens or apostrophes inside, then
// maybe one initial. No digits and no @, so a phone number or email can't go on the sheet.
const FIRST_NAME = /^\p{L}[\p{L}\p{M}'’-]*( \p{L}\.?)?$/u;

export function validateName(text) {
  const value = cleanText(text);
  let error = "";
  if (!value) error = "Type your first name.";
  else if (value.length > LIMITS.name) error = `Keep it to ${LIMITS.name} letters.`;
  else if (!FIRST_NAME.test(value)) {
    error = "Use your first name only, with one initial if you need it (Maya R.). Join a two-word first name with a hyphen.";
  }
  return { value, error };
}

function checkLength(errors, field, value, max, missing) {
  if (!value && missing) errors[field] = missing;
  else if (value.length > max) errors[field] = `Keep it to ${max} characters.`;
}

export function validateEvent(input, today) {
  const value = { name: cleanText(input.name), date: cleanText(input.date), place: cleanText(input.place) };
  const errors = {};
  checkLength(errors, "name", value.name, LIMITS.eventName, "Name the event.");
  checkLength(errors, "place", value.place, LIMITS.place, "Say where it is.");
  if (!isRealDate(value.date)) errors.date = "Pick a date.";
  else if (value.date < today) errors.date = "That date has passed. Pick today or later.";
  return { errors, value };
}

export function validateShift(input) {
  const value = {
    start: cleanText(input.start),
    end: cleanText(input.end),
    task: cleanText(input.task),
    team: cleanText(input.team),
    slots: /^\d+$/.test(cleanText(input.slots)) ? Number(cleanText(input.slots)) : 0,
  };
  const errors = {};
  if (!TIME.test(value.start)) errors.start = "Pick a start time.";
  if (!TIME.test(value.end)) errors.end = "Pick an end time.";
  else if (!errors.start && value.end <= value.start) errors.end = "The end has to be after the start.";
  checkLength(errors, "task", value.task, LIMITS.task, "Say what people will do.");
  checkLength(errors, "team", value.team, LIMITS.team);
  if (value.slots < 1 || value.slots > LIMITS.slots) errors.slots = `Pick a number from 1 to ${LIMITS.slots}.`;
  return { errors, value };
}

export function validateFreeTime(from, to) {
  const errors = {};
  if (!TIME.test(from)) errors.from = "Pick a start time.";
  if (!TIME.test(to)) errors.to = "Pick an end time.";
  else if (!errors.from && to <= from) errors.to = "This has to be after the first time.";
  return errors;
}

// ---------- text people read ----------

export function plural(count, one, many = one + "s") {
  return `${count} ${count === 1 ? one : many}`;
}

// No names in here on purpose: this text gets pasted into a group chat.
export function buildStillNeededText(event, shifts, link = "") {
  const { open, needy } = coverage(shifts);
  const lines = [`${event.name}, ${formatDate(event.date)}, ${event.place}`];
  if (!shifts.length) lines.push("No shifts posted yet.");
  else if (!open) lines.push("Every shift is covered.");
  else {
    lines.push(`Still needed: ${plural(open, "person", "people")}`);
    for (const s of needy) lines.push(`- ${formatTimeRange(s.start, s.end)}, ${s.task}: ${shiftStatus(s).open} more`);
  }
  if (link && open) lines.push(`Sign up: ${link}`);
  return lines.join("\n");
}

function spotsLeft(shift) {
  const { open, isFull } = shiftStatus(shift);
  return isFull ? "It's full now." : `${plural(open, "spot")} still open.`;
}

// Compares two versions of the sheet and says what changed, for screen readers.
export function describeChange(before, after) {
  const messages = [];
  for (const shift of after) {
    const old = before.find((s) => s.id === shift.id);
    if (!old) {
      messages.push(`New shift added: ${shift.task}, ${formatTimeRange(shift.start, shift.end)}.`);
      continue;
    }
    const edited = ["start", "end", "task", "team", "slots"].some((field) => shift[field] !== old[field]);
    if (edited) messages.push(`Shift changed: ${shift.task}, ${formatTimeRange(shift.start, shift.end)}.`);
    const has = (s, claim) => s.claims.some((c) => c.memberId === claim.memberId);
    const joined = shift.claims.filter((c) => !has(old, c));
    const left = old.claims.filter((c) => !has(shift, c));
    for (const c of joined) messages.push(`${c.name} signed up for ${shift.task}.`);
    for (const c of left) messages.push(`${c.name} came off ${shift.task}.`);
    if (edited || joined.length || left.length) messages.push(spotsLeft(shift));
  }
  for (const old of before) {
    if (!after.some((s) => s.id === old.id)) messages.push(`Shift deleted: ${old.task}.`);
  }
  return messages.join(" ");
}

// ---------- links ----------

// Links look like  index.html#/event/EVENT-ID . Everything after # stays in the browser,
// so one plain page can show any event without a server.
export function parseRoute(hash) {
  if (hash === "#/new") return { page: "new" };
  const match = /^#\/event\/([\w-]{1,60})(\/edit)?$/.exec(hash);
  if (!match) return { page: "home" };
  return { page: match[2] ? "edit" : "event", eventId: match[1] };
}

// ---------- stored data ----------

// Both storages keep claims as { memberId: { name, at } }, so one person can only ever have
// one line per shift. The rest of the app wants a list, first sign-up on the first line.
export function shiftFromRecord(id, record) {
  const claims = Object.entries(record.claims)
    .map(([memberId, { name, at }]) => ({ memberId, name, at }))
    .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
  return { ...record, id, claims };
}
