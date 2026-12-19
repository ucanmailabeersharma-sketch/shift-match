// The demo sheet. The event, the place and every name are made up.

export const DEMO_ID = "demo";
export const DEMO_NAME = "Senior Center Game Day"; // no season in the name, so it fits any month

// The first Saturday at least a week after `today` ("2026-12-15"), so the demo never looks old.
export function demoDate(today) {
  const day = new Date(today + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + 7);
  while (day.getUTCDay() !== 6) day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

const SHIFTS = [
  ["09:00", "10:00", "Set up tables and chairs", "Setup", 4, ["Maya", "Theo", "Priya", "Jonah"]],
  ["09:30", "12:30", "Welcome table and name tags", "Front desk", 2, ["Ines"]],
  ["10:00", "11:15", "Host card and board games", "Games", 5, ["Sam", "Amara"]],
  ["11:15", "12:30", "Host card and board games", "Games", 5, ["Kofi"]],
  ["10:00", "12:30", "Take photos of the games, not faces", "Social media", 1, ["Lena"]],
  ["12:30", "13:15", "Clean up and pack the games", "Setup", 3, []],
];

// The person looking at the demo is its organizer, so they can try adding a shift too.
export function makeDemo(today, organizerId) {
  const shifts = {};
  SHIFTS.forEach(([start, end, task, team, slots, names], i) => {
    const claims = {};
    names.forEach((name, n) => (claims[`demo-person-${i}-${n}`] = { name, at: n }));
    shifts[`demo-shift-${i}`] = { start, end, task, team, slots, claims };
  });
  return {
    event: {
      name: DEMO_NAME, date: demoDate(today), place: "Maple Room (made-up place)", organizerId,
    },
    shifts,
  };
}
