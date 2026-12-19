// LocalStore: keeps sheets in this browser's localStorage. Used for the demo, for tests, and
// for everything until a Firebase project is set up.
//
// Both stores have the same functions, so app.js never needs to know which one it has:
//   subscribe(eventId, onData, onError) -> stop function. onData gets { event, shifts }, or
//                                          null if there is no such event, now and after
//                                          every change.
//   createEvent(value)                  -> new event id
//   addShift(eventId, value)
//   claimSlot(eventId, shiftId, name)
//   releaseSlot(eventId, shiftId)
//   updateShift(eventId, shiftId, value)        these three and addShift
//   deleteShift(eventId, shiftId)               are for the organizer only
//   removeClaim(eventId, shiftId, memberId)
//   memberId()                          -> who is using this browser
// If something isn't allowed they throw an Error whose message can be shown to the person.

import {
  checkClaim, checkRelease, checkRemove, checkShiftEdit, isPast, ONLY_ORGANIZER, PAST_EVENT,
  shiftFromRecord, todayString,
} from "./logic.js";

const PREFIX = "shift-match:event:";
const MEMBER_KEY = "shift-match:member";

// storage: localStorage. channel: a BroadcastChannel. tabEvents: window (for "storage" events).
// They are passed in so tests can use pretend ones.
export function createLocalStore({ storage, channel, tabEvents, newId, now = Date.now, today = todayString }) {
  const listeners = new Map(); // eventId -> Set of onData functions

  function memberId() {
    let id = storage.getItem(MEMBER_KEY);
    if (!id) {
      id = newId();
      storage.setItem(MEMBER_KEY, id);
    }
    return id;
  }

  function read(eventId) {
    try {
      return JSON.parse(storage.getItem(PREFIX + eventId));
    } catch {
      return null; // damaged data counts as "no such event"
    }
  }

  function snapshot(eventId) {
    const record = read(eventId);
    if (!record) return null;
    return {
      event: { ...record.event, id: eventId },
      shifts: shiftList(record),
    };
  }

  function notify(eventId) {
    for (const onData of listeners.get(eventId) ?? []) onData(snapshot(eventId));
  }

  function write(eventId, record) {
    try {
      storage.setItem(PREFIX + eventId, JSON.stringify(record));
    } catch {
      throw new Error("This browser's storage is full or turned off, so that wasn't saved.");
    }
    notify(eventId); // this tab
    channel.postMessage(eventId); // every other tab
  }

  // Other tabs hear about a change in two ways. The BroadcastChannel message is fast, but it
  // can arrive before the new data is readable here. The browser's own "storage" event comes
  // once the data is readable. Listening to both means a tab never stays out of date.
  channel.addEventListener("message", (message) => notify(message.data));
  tabEvents.addEventListener("storage", (change) => {
    if (change.key?.startsWith(PREFIX)) notify(change.key.slice(PREFIX.length));
  });

  const refuse = (problem) => {
    if (problem) throw new Error(problem);
  };

  const shiftList = (record) => Object.entries(record.shifts).map(([id, shift]) => shiftFromRecord(id, shift));

  // Reads the newest copy, lets `edit` change it, then saves it.
  function change(eventId, edit) {
    const record = read(eventId);
    if (!record) throw new Error("This sheet isn't in this browser.");
    edit(record);
    write(eventId, record);
  }

  // The same, but only for the person who made the event.
  function changeAsOrganizer(eventId, edit) {
    change(eventId, (record) => {
      if (record.event.organizerId !== memberId()) throw new Error(ONLY_ORGANIZER);
      edit(record);
    });
  }

  return {
    mode: "local",
    memberId,

    subscribe(eventId, onData) {
      if (!listeners.has(eventId)) listeners.set(eventId, new Set());
      listeners.get(eventId).add(onData);
      onData(snapshot(eventId));
      return () => listeners.get(eventId).delete(onData);
    },

    async createEvent(value) {
      const eventId = "local-" + newId();
      write(eventId, { event: { ...value, organizerId: memberId() }, shifts: {} });
      return eventId;
    },

    async addShift(eventId, value) {
      changeAsOrganizer(eventId, (record) => {
        record.shifts[newId()] = { ...value, claims: {} };
      });
    },

    async updateShift(eventId, shiftId, value) {
      changeAsOrganizer(eventId, (record) => {
        refuse(checkShiftEdit(shiftList(record).find((s) => s.id === shiftId), value));
        Object.assign(record.shifts[shiftId], value);
      });
    },

    async deleteShift(eventId, shiftId) {
      changeAsOrganizer(eventId, (record) => {
        if (!record.shifts[shiftId]) throw new Error("That shift is no longer on the sheet.");
        delete record.shifts[shiftId];
      });
    },

    async removeClaim(eventId, shiftId, claimMemberId) {
      changeAsOrganizer(eventId, (record) => {
        refuse(checkRemove(shiftList(record).find((s) => s.id === shiftId), claimMemberId));
        delete record.shifts[shiftId].claims[claimMemberId];
      });
    },

    async claimSlot(eventId, shiftId, name) {
      change(eventId, (record) => {
        if (isPast(record.event, today())) throw new Error(PAST_EVENT);
        const all = shiftList(record);
        refuse(checkClaim(all.find((s) => s.id === shiftId), memberId(), name, all));
        record.shifts[shiftId].claims[memberId()] = { name, at: now() };
      });
    },

    async releaseSlot(eventId, shiftId) {
      change(eventId, (record) => {
        refuse(checkRelease(shiftList(record).find((s) => s.id === shiftId), memberId()));
        delete record.shifts[shiftId].claims[memberId()];
      });
    },

    // Only for the demo: puts a ready-made sheet in place, or puts it back how it started.
    putEvent: write,
    peek: (eventId) => read(eventId)?.event,
  };
}
