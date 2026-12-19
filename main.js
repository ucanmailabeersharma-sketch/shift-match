// Starts the app with the real browser parts. Tests start app.js with pretend ones instead.

import { startApp } from "./app.js";
import { createLocalStore } from "./store-local.js";
import { firebaseConfig, sharedDemoId } from "./firebase-config.js";
import { startHover } from "./hover.js";
import { startSliders } from "./slider.js";
import { startStage } from "./stage.js";

// 16 random bytes as text: far too many possibilities to guess someone's link.
function newId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

try {
  startApp({
    document,
    window,
    storage: localStorage,
    localStore: createLocalStore({
      storage: localStorage, channel: new BroadcastChannel("shift-match"), tabEvents: window, newId,
    }),
    sharedDemoId,
    // The Firebase file is only downloaded when there is a config to use.
    openFirebase: firebaseConfig &&
      (async () => (await import("./store-firebase.js")).createFirestoreStore(firebaseConfig)),
  });
  startStage({ document, window });
  startHover({ document, window });
  startSliders({ document, window });
} catch (error) {
  console.error(error);
  const box = document.getElementById("startup-error");
  box.textContent = "Shift Match couldn't start. It needs browser storage, so check that cookies and site data aren't blocked for this page.";
  box.hidden = false;
}
