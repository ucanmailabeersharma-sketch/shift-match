// A PRETEND Firebase for the tests: one database in memory, and only the functions
// store-firebase.js uses. It does not run firestore.rules.

import { idMaker } from "./helpers.js";

// One pretend database. Each call to sdkFor() is another person's browser.
export function pretendFirebase() {
  const docs = new Map(); // path -> data
  const watchers = new Set();
  const newId = idMaker("doc");
  let clock = 0;
  const REMOVE = Symbol("deleteField");
  const NOW = Symbol("serverTimestamp");
  const view = (path) => ({
    id: path.split("/").at(-1),
    exists: () => docs.has(path),
  });
  // Timestamps have a toMillis() function, which structuredClone can't copy: rebuild them.
  const withTimes = (snap) => ({
    ...snap,
    data: () => {
      const data = structuredClone(docs.get(snap.path));
      for (const claim of Object.values(data?.claims ?? {})) {
        const at = claim.at;
        claim.at = { toMillis: () => at };
      }
      return data;
    },
  });
  const docView = (path) => withTimes({ ...view(path), path });
  const inside = (ref) => [...docs.keys()].filter((p) =>
    p.startsWith(ref.path + "/") && !p.slice(ref.path.length + 1).includes("/"));
  const changed = () => { for (const watch of watchers) watch(); };

  function sdkFor(uid, options = {}) {
    const auth = { currentUser: null, authStateReady: async () => {} };
    const authWatchers = new Set();
    const setUser = (user) => {
      auth.currentUser = user;
      for (const watch of authWatchers) watch(user);
    };
    return {
      auth,
      initializeApp: () => ({}), getAuth: () => auth, getFirestore: () => ({}),
      GoogleAuthProvider: class {},
      FieldPath: class { constructor(...parts) { this.parts = parts; } },
      signInAnonymously: async () => setUser({ uid, isAnonymous: true }),
      signInWithPopup: async () => {
        if (options.popupError) throw Object.assign(new Error("firebase"), { code: options.popupError });
        setUser({ uid: uid + "-google", isAnonymous: false });
      },
      onAuthStateChanged: (_auth, watch) => { authWatchers.add(watch); return () => authWatchers.delete(watch); },
      collection: (_db, ...parts) => ({ path: parts.join("/"), isCollection: true }),
      doc: (first, ...parts) => {
        const path = first.isCollection ? `${first.path}/${newId()}` : parts.join("/");
        return { path, id: path.split("/").at(-1) };
      },
      serverTimestamp: () => NOW,
      deleteField: () => REMOVE,
      setDoc: async (ref, data) => { docs.set(ref.path, structuredClone(data)); changed(); },
      getDoc: async (ref) => docView(ref.path),
      getDocs: async (ref) => ({ docs: inside(ref).map(docView) }),
      deleteDoc: async (ref) => { docs.delete(ref.path); changed(); },
      onSnapshot: (ref, onData, onError) => {
        if (options.readError) {
          onError(Object.assign(new Error("firebase"), { code: options.readError }));
          return () => {};
        }
        const watch = () => {
          if (!ref.isCollection) return onData(docView(ref.path));
          onData({ docs: inside(ref).map(docView) });
        };
        watchers.add(watch);
        watch();
        return () => watchers.delete(watch);
      },
      runTransaction: async (_db, work) => {
        for (let attempt = 0; attempt < 5; attempt++) {
          let update;
          let before;
          await work({
            get: async (ref) => {
              before = JSON.stringify(docs.get(ref.path));
              const snap = docView(ref.path);
              await options.duringTransaction?.();
              return snap;
            },
            update: (ref, field, value) => (update = { ref, field, value }),
          });
          // Someone changed it since we read it: start again with the new data.
          if (JSON.stringify(docs.get(update.ref.path)) !== before) continue;
          if (!update.field.parts) { // update(ref, { field: value, ... })
            Object.assign(docs.get(update.ref.path), update.field);
            return changed();
          }
          const [map, key] = update.field.parts;
          const target = docs.get(update.ref.path)[map];
          if (update.value === REMOVE) delete target[key];
          else target[key] = { ...update.value, at: ++clock };
          return changed();
        }
        throw new Error("too many tries");
      },
    };
  }
  return { docs, sdkFor };
}
