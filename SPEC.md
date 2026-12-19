# Shift Match: spec (Syntax Hacks 2026)

Written 2026-12-14 in setup mode: no project code yet. Building starts once Abeer has registered on Devpost and set up the Firebase project; the planned build is 2026-12-28 to 2027-01-03, inside Syntax Hacks' window (2026-12-14 to 2027-01-17, 5 PM ET).

## Pitch
For Forsyth Connect's organizers and members, Shift Match helps fill volunteer events by letting organizers post shifts and members claim them in one shared page, so everyone sees which slots are still empty. The club has no sign-up system yet.

## Core user flow (the one thing that must work)
1. An organizer creates an event (name, date, place) and adds shifts (time, task, number of slots).
2. A member opens the event link, picks an open shift and claims a slot with their first name.
3. Everyone sees, live, who covers each shift and which slots are still open.

## Must
- Create an event with shifts and slots.
- Claim and un-claim a slot.
- Coverage view: filled vs open slots per shift.
- Shared data in Firebase (Cloud Firestore), so everyone sees the same thing.
- Demo data only in public: made-up names, no real phone numbers or emails.

## Nice
- Shifts grouped by club team (for example Social Media).
- "Still needed" text to paste into GroupMe.
- Works on a phone screen first.

## Not doing
- Texting or email.
- Payments.
- A mobile app.
- Real member data in the public demo.
- Volunteer-hour records (that is Hours Log, the hack55 project).

## Stack
- Static HTML, CSS and JavaScript on GitHub Pages.
- Firebase Spark: Cloud Firestore plus Google sign-in for organizers. Production-mode security rules, never test mode. Abeer creates the project in the Firebase console with his own Google account.
- Honest limit for the README: a "shift is full" check that runs only in the browser can be bypassed; say so.

## Judging (Syntax Hacks)
Real problem, the build works, originality, the demo. Video recommended, not required.

## Rules to respect
- "Work started before the window is not eligible": nothing was built before 2026-12-14.
- "If you use code, assets, or libraries you didn't write, say so": list Firebase and any library in README and AI-USE.md.

## Build notes
- 2026-12-15: started earlier than planned, inside the event window. The Must list works in local mode. "Shared data in Firebase" is written but not tested, because the Firebase project doesn't exist yet.
- 2026-12-15: the names are stored inside each shift, so `firestore.rules` can refuse a name on a full shift. If the rules pass testing, the "can be bypassed" limit under Stack no longer applies to full shifts. README.md lists what can still be bypassed.
- 2026-12-15, round 2, after a mock judging. Added to the scope: organizers can edit and delete shifts and remove names; "When are you free?" matches people to open shifts; overlapping sign-ups are refused; sign-ups close after the event's date; code for a shared demo, which is off until Firebase works.
- Confirmed by Abeer, 2026-12-17: Forsyth Connect has no event sign-up system yet. The earlier pitch said members sort shifts out in group chats. That was never confirmed, so it was removed.
