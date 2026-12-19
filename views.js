// Turns data into HTML text. No clicks and no saving in here, so it is easy to test.
// Everything a person typed goes through esc() first, so it can only ever show up as text.

import {
  coverage, dayRange, formatDate, formatTime, formatTimeRange, groupByTeam, hourMarks, placeInDay, plural, shiftStatus, sortShifts,
} from "./logic.js";
import { DEMO_ID } from "./demo.js";

export function esc(text) {
  const codes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(text).replace(/[&<>"']/g, (c) => codes[c]);
}

// ---------- home: one row per event ----------

export function wallView(demo, recent, demoShifts = []) {
  const row = (event, note, picture = "") => `
    <li>
      <a class="event-row" href="#/event/${esc(event.id)}">
        <span class="event-name">${esc(event.name)}</span>
        <span>${esc(formatDate(event.date))}<br>${esc(event.place)}<br>${note}</span>
        ${picture}
      </a>
    </li>`;
  return row({ ...demo, id: DEMO_ID }, "Demo, made-up names", dayView(demoShifts)) +
    recent.map((e) => row(e, "Opened in this browser")).join("");
}

// The day at a glance: one thin line per shift, at its own time.
function dayView(shifts) {
  if (!shifts.length) return "";
  const range = dayRange(shifts);
  const lines = sortShifts(shifts).map((s) =>
    `<span class="mini"><span class="bar" ${place(placeInDay(s.start, s.end, range))}>${spotsView(s)}</span></span>`);
  return `<span class="day" aria-hidden="true">${lines.join("")}</span>`;
}

const spotsView = (shift) => Array.from({ length: shift.slots }, (_, i) =>
  `<span class="${i < shift.claims.length ? "spot on" : "spot"}"></span>`).join("");

// ---------- event: title and coverage ----------

export function eventHeadView(event, shifts) {
  const { slots, filled, needy } = coverage(shifts);
  const total = shifts.length
    ? `<p class="total"><strong>${filled} of ${slots}</strong> spots filled</p>
      <p>${needy.length ? `${plural(needy.length, "shift still needs", "shifts still need")} people` : "Every shift is covered."}</p>`
    : `<p>No shifts posted yet.</p>`;
  return `
    <h1 id="event-title" tabindex="-1">${esc(event.name)}</h1>
    <p class="where">${esc(formatDate(event.date))}<br>${esc(event.place)}</p>
    <div class="coverage">${total}</div>`;
}

// ---------- event: the best shift for someone's free time ----------

const OTHERS_SHOWN = 3;

// matches: from matchShifts(), best first. name: set when this browser already knows it, so
// the button can sign them up with one tap.
export function matchView(matches, from, to, { name = "", allCovered = false, hasShifts = false } = {}) {
  const heading = (text) => `<h3 id="match-result-title" tabindex="-1">${text}</h3>`;
  if (!matches.length) {
    if (allCovered) return `${heading("Every shift is covered")}<p>Nobody else is needed right now. If someone drops out, their spot shows up here.</p>`;
    return `${heading("No match for that time")}<p>No open shift fits completely between ${esc(formatTime(from))} and ${esc(formatTime(to))}${
      hasShifts ? " without clashing with the ones you have" : ""}. Try a longer time, or look through the board below.</p>`;
  }
  const button = (s, main) => `
    <button type="button" class="button${main ? "" : " plain"}" id="match-${esc(s.id)}" data-action="match-claim" data-shift="${esc(s.id)}"
      aria-label="${esc(`Sign up${name ? ` as ${name}` : ""} for ${s.task}, ${formatTimeRange(s.start, s.end)}`)}">Sign up${name && main ? ` as ${esc(name)}` : ""}</button>`;
  const facts = (s) => `${esc(formatTimeRange(s.start, s.end))}, needs ${shiftStatus(s).open} more`;
  const [best, ...rest] = matches;
  const others = rest.slice(0, OTHERS_SHOWN);
  return `
    ${heading("Best match")}
    <div class="best">
      <p><strong>${esc(best.task)}</strong><br>${facts(best)}</p>${button(best, true)}
    </div>
    ${others.length ? `<h3>Also fits</h3>
    <ul class="also">${others.map((s) => `<li><span>${esc(s.task)}<br>${facts(s)}</span>${button(s, false)}</li>`).join("")}</ul>` : ""}`;
}

// ---------- event: the board ----------
// Each shift is one row: what it is, when it is on the day line, and who's on it.

// fresh: a Set of "shiftId memberId" for names that were just signed (they get written in).
// free: { from, to } when someone has said when they're free. It's shaded on every row.
export function boardView(shifts, memberId, { order = "time", fresh = new Set(), closed = false, free = null } = {}) {
  if (!shifts.length) return `<p class="empty">The organizer hasn't posted any shifts yet. This page updates by itself when they do.</p>`;
  const range = dayRange(shifts);
  const marks = hourMarks(range);
  const groups = order === "team" ? groupByTeam(shifts) : [{ team: null, shifts: sortShifts(shifts) }];
  const look = { memberId, fresh, order, closed, free, range, marks };
  return groups.map(({ team, shifts: inGroup }, i) => `
    <section class="group">
      <div class="group-head">
        <h2>${team === null ? "Shifts" : esc(team || "No team")}</h2>
        ${i === 0 ? `<p class="hours" aria-hidden="true">${hoursView(range, marks)}</p>` : ""}
      </div>
      ${inGroup.map((s) => shiftView(s, look)).join("")}
    </section>`).join("");
}

// The hours over the track. On a long day only every second or third one gets a label, so
// they never run into each other. The closing hour sits at the right end.
function hoursView(range, marks) {
  const step = Math.ceil(marks.length / 6);
  const labels = marks.filter((_, i) => i % step === 0).map((m) => `<span style="left:${m.at}%">${m.label}</span>`);
  const last = hourMarks({ from: range.to, to: range.to + 60 })[0].label;
  return labels.join("") + (marks.length % step === 0 ? `<span class="last">${last}</span>` : "");
}

const place = ({ left, width }) => `style="left:${left}%;width:${width}%"`;

function shiftView(shift, { memberId, fresh, order, closed, free, range, marks }) {
  const { filled, open, isFull } = shiftStatus(shift);
  const id = esc(shift.id);
  const label = `${shift.task}, ${formatTimeRange(shift.start, shift.end)}`;
  const isMine = shift.claims.some((c) => c.memberId === memberId);

  const signed = shift.claims.map((c) => {
    const mine = c.memberId === memberId;
    const ink = fresh.has(`${shift.id} ${c.memberId}`) ? " ink" : "";
    return `
      <li class="${mine ? "mine" : "other"}"><span class="signed${ink}">${esc(c.name)}</span>${mine ? `
        <span class="soft">you</span>
        <button type="button" class="quiet" id="release-${id}" data-action="release" data-shift="${id}" aria-label="Take off my name from ${esc(label)}">Take off</button>` : ""}</li>`;
  });

  return `
    <article class="shift${isMine ? " is-mine" : ""}" aria-labelledby="shift-${id}">
      <div class="what">
        <h3 id="shift-${id}" tabindex="-1">
          <span class="time">${esc(formatTimeRange(shift.start, shift.end))}</span>
          <span class="task">${esc(shift.task)}</span>
        </h3>
        ${shift.team && order !== "team" ? `<p class="soft">${esc(shift.team)}</p>` : ""}
      </div>
      <div class="track" aria-hidden="true">
        ${free ? `<i class="free" ${place(placeInDay(free.from, free.to, range))}></i>` : ""}
        ${marks.map((m) => `<i class="hour" style="left:${m.at}%"></i>`).join("")}
        <div class="bar" ${place(placeInDay(shift.start, shift.end, range))}>${spotsView(shift)}</div>
      </div>
      <div class="who">
        <p class="count">${filled} of ${shift.slots} filled${isFull ? ", covered" : `, <strong>needs ${open} more</strong>`}</p>
        ${signed.length ? `<ul class="names">${signed.join("")}</ul>` : ""}
        ${isFull || isMine || closed ? "" : `<button type="button" class="button small" id="claim-${id}" data-action="claim" data-shift="${id}" aria-label="Sign up for ${esc(label)}">Sign up</button>`}
      </div>
    </article>`;
}

// ---------- organizer page: shifts posted so far ----------

export function postedView(shifts) {
  if (!shifts.length) return `<p class="empty">None yet. Add the first one above.</p>`;
  return `<ul class="posted">${sortShifts(shifts).map(postedShift).join("")}</ul>`;
}

function postedShift(shift) {
  const id = esc(shift.id);
  const label = esc(`${shift.task}, ${formatTimeRange(shift.start, shift.end)}`);
  const names = shift.claims.map((c) => `
    <li><span class="signed">${esc(c.name)}</span>
      <button type="button" class="quiet" id="remove-${id}-${esc(c.memberId)}" data-action="remove-name" data-shift="${id}" data-member="${esc(c.memberId)}" aria-label="Remove ${esc(c.name)} from ${label}">Remove</button></li>`);
  return `
    <li>
      <p><strong>${esc(formatTimeRange(shift.start, shift.end))}</strong><br>
        ${esc(shift.task)}${shift.team ? ` (${esc(shift.team)})` : ""}, ${shift.claims.length} of ${shift.slots} filled</p>
      ${names.length ? `<ul class="roster">${names.join("")}</ul>` : ""}
      <p class="actions">
        <button type="button" class="button plain small" id="edit-${id}" data-action="edit" data-shift="${id}" aria-label="Edit ${label}">Edit</button>
        <button type="button" class="button plain small" id="delete-${id}" data-action="delete" data-shift="${id}" aria-label="Delete ${label}">Delete</button>
      </p>
    </li>`;
}
