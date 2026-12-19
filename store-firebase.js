// FirestoreStore: the same functions as store-local.js, but the sheet lives in Cloud
// Firestore, so people on different phones see the same thing.
//
// UNTESTED WITH A REAL FIREBASE PROJECT (as of 2026-12-15). tests/store-firebase.test.js only
// runs it against a small pretend Firebase. Nothing here loads until firebase-config.js has
// a config in it.
//
// How the data is laid out:
//   events/{eventId}                   { name, date, place, organizerId }
//   events/{eventId}/shifts/{shiftId}  { start, end, task, team, slots, claims }
//   claims is a map: { memberId: { name, at } }. Keeping the names inside the shift lets
//   firestore.rules count them, so the database itself refuses a name past the limit.

import {
  checkClaim, checkRelease, checkRemove, checkShiftEdit, isPast, ONLY_ORGANIZER, PAST_EVENT,
  shiftFromRecord, todayString,
} from "./logic.js";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";

async function loadSdk() {
  const [app, auth, firestore] = await Promise.all([
    import(SDK + "firebase-app.js"),
    import(SDK + "firebase-auth.js"),
    import(SDK + "firebase-firestore.js"),
  ]);
  return { ...app, ...auth, ...firestore };
}

// Firebase errors have codes. Turn the likely ones into words; pass our own errors through.
function friendly(error) {
  const messages = {
    "permission-denied": "The database said no. The shift may have just filled up, or this sheet isn't yours to change.",
    "unavailable": "Can't reach the database. Check your internet and try again.",
    "auth/network-request-failed": "Can't reach the sign-in service. Check your internet and try again.",
    "auth/popup-blocked": "Your browser blocked the Google sign-in window. Allow pop-ups for this page and try again.",
    "auth/popup-closed-by-user": "The Google sign-in window closed before you finished.",
    "auth/cancelled-popup-request": "The Google sign-in window closed before you finished.",
    "auth/unauthorized-domain": "This website isn't on the Firebase project's list of allowed domains yet.",
    "auth/operation-not-allowed": "That kind of sign-in isn't turned on in the Firebase project yet.",
  };
  if (!error.code) return error;
  return new Error(messages[error.code] ?? `The database had a problem (${error.code}). Try again.`);
}

export async function createFirestoreStore(config, load = loadSdk, today = todayString) {
  const sdk = await load();
  const app = sdk.initializeApp(config);
  const auth = sdk.getAuth(app);
  const db = sdk.getFirestore(app);

  const eventRef = (eventId) => sdk.doc(db, "events", eventId);
  const shiftsRef = (eventId) => sdk.collection(db, "events", eventId, "shifts");
  const shiftRef = (eventId, shiftId) => sdk.doc(db, "events", eventId, "shifts", shiftId);

  // Members don't make an account. Firebase gives each browser an anonymous id instead,
  // which is how the rules know whose name is whose.
  let signingIn = null;
  async function ensureMember() {
    await auth.authStateReady();
    if (auth.currentUser) return;
    signingIn ??= sdk.signInAnonymously(auth).finally(() => (signingIn = null));
    await signingIn;
  }

  const isGoogleUser = () => !!auth.currentUser && !auth.currentUser.isAnonymous;

  async function signInOrganizer() {
    if (!isGoogleUser()) await sdk.signInWithPopup(auth, new sdk.GoogleAuthProvider());
  }

  function toShift(doc) {
    const data = doc.data();
    const claims = {};
    for (const [memberId, { name, at }] of Object.entries(data.claims)) {
      claims[memberId] = { name, at: at ? at.toMillis() : Infinity };
    }
    return shiftFromRecord(doc.id, { ...data, claims });
  }

  const refuse = (problem) => {
    if (problem) throw new Error(problem);
  };

  // Every function the page calls goes through here, so errors are always readable.
  const readable = (work) => async (...args) => {
    try {
      return await work(...args);
    } catch (error) {
      throw friendly(error);
    }
  };

  // firestore.rules makes the real decision. This gives a clear message without a round trip
  // that is bound to fail.
  async function checkOrganizer(eventId) {
    const event = await sdk.getDoc(eventRef(eventId));
    if (!event.exists() || event.data().organizerId !== auth.currentUser?.uid) throw new Error(ONLY_ORGANIZER);
  }

  // A transaction reads the shift and writes it as one step. If someone else changes the
  // shift in between, Firebase runs the function again with the new data, so two people
  // can't both get the last spot. `plan` checks the shift and returns what to update.
  async function changeShift(eventId, shiftId, plan) {
    const ref = shiftRef(eventId, shiftId);
    await sdk.runTransaction(db, async (transaction) => {
      const doc = await transaction.get(ref);
      transaction.update(ref, ...plan(doc.exists() ? toShift(doc) : undefined));
    });
  }

  const lineOf = (memberId) => new sdk.FieldPath("claims", memberId);

  return {
    mode: "firebase",
    memberId: () => auth.currentUser?.uid ?? "",

    subscribe(eventId, onData, onError) {
      let event; // undefined = not loaded yet, null = no such event
      let shifts;
      let stopped = false;
      const stops = [];
      const send = () => {
        if (stopped || event === undefined || (event && !shifts)) return;
        onData(event && { event, shifts });
      };
      const fail = (error) => !stopped && onError(friendly(error));

      ensureMember().then(() => {
        if (stopped) return;
        stops.push(
          sdk.onSnapshot(eventRef(eventId), (doc) => {
            event = doc.exists() ? { ...doc.data(), id: doc.id } : null;
            send();
          }, fail),
          sdk.onSnapshot(shiftsRef(eventId), (list) => {
            shifts = list.docs.map(toShift);
            send();
          }, fail),
          // Signing in with Google changes who "you" are, so show the sheet again.
          sdk.onAuthStateChanged(auth, send)
        );
      }).catch(fail);

      return () => {
        stopped = true;
        for (const stop of stops) stop();
      };
    },

    createEvent: readable(async (value) => {
      await signInOrganizer();
      const ref = sdk.doc(sdk.collection(db, "events")); // a new random id
      await sdk.setDoc(ref, { ...value, organizerId: auth.currentUser.uid });
      return ref.id;
    }),

    addShift: readable(async (eventId, value) => {
      await checkOrganizer(eventId);
      await sdk.setDoc(sdk.doc(shiftsRef(eventId)), { ...value, claims: {} });
    }),

    updateShift: readable(async (eventId, shiftId, value) => {
      await checkOrganizer(eventId);
      await changeShift(eventId, shiftId, (shift) => {
        refuse(checkShiftEdit(shift, value));
        return [value];
      });
    }),

    deleteShift: readable(async (eventId, shiftId) => {
      await checkOrganizer(eventId);
      await sdk.deleteDoc(shiftRef(eventId, shiftId));
    }),

    removeClaim: readable(async (eventId, shiftId, memberId) => {
      await checkOrganizer(eventId);
      await changeShift(eventId, shiftId, (shift) => {
        refuse(checkRemove(shift, memberId));
        return [lineOf(memberId), sdk.deleteField()];
      });
    }),

    claimSlot: readable(async (eventId, shiftId, name) => {
      await ensureMember();
      const me = auth.currentUser.uid;
      const [event, list] = await Promise.all([sdk.getDoc(eventRef(eventId)), sdk.getDocs(shiftsRef(eventId))]);
      if (!event.exists()) throw new Error("This event is no longer here.");
      if (isPast(event.data(), today())) throw new Error(PAST_EVENT);
      // The clash check uses this list, read just before the transaction. One person signing
      // up in two windows in the same instant could slip past it, and firestore.rules doesn't
      // check for clashes at all. The "is it full" check has no such gap.
      const all = list.docs.map(toShift);
      await changeShift(eventId, shiftId, (shift) => {
        refuse(checkClaim(shift, me, name, all));
        return [lineOf(me), { name, at: sdk.serverTimestamp() }];
      });
    }),

    releaseSlot: readable(async (eventId, shiftId) => {
      await ensureMember();
      const me = auth.currentUser.uid;
      await changeShift(eventId, shiftId, (shift) => {
        refuse(checkRelease(shift, me));
        return [lineOf(me), sdk.deleteField()];
      });
    }),

    signInOrganizer: readable(signInOrganizer),
  };
}
