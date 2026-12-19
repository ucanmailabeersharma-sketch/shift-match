// Where the sheets are saved.
//
// null means "no database yet": the app runs in local mode, keeps every sheet in this
// browser, and never contacts another website.
//
// To share sheets between phones, follow "Turn on the shared database" in README.md, then
// replace null with the config from your Firebase console. It looks like this:
//
//   export const firebaseConfig = {
//     apiKey: "...",
//     authDomain: "your-project.firebaseapp.com",
//     projectId: "your-project",
//     storageBucket: "...",
//     messagingSenderId: "...",
//     appId: "...",
//   };
//
// This config is safe to publish: it only says which project to talk to. What protects the
// data is firestore.rules, so publish those rules before you put a config here.

export const firebaseConfig = null;

// A demo sheet that everyone shares, so someone can open it on a computer and a phone and
// watch both change. Only used when there is a config above.
//
// To set it: post an event in the live app with a made-up name and made-up shifts, then copy
// the id from its link (the part after "#/event/") and put it here in quotes. Pick a date
// after judging ends, because sign-ups close the day after the event. Strangers can type on
// this sheet, so check it often and remove bad names on its "Add or change shifts" page.
//
// NOT TESTED with a real Firebase project (as of 2026-12-15).

export const sharedDemoId = null;
