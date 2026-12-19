// Pretend browser parts shared by the tests.

// Like localStorage. Two "tabs" in a test share one of these, as two real tabs do.
export class FakeStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.has(key) ? this.data.get(key) : null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

// Channels made by one hub hear each other but not themselves, like BroadcastChannel.
export function makeChannelHub() {
  const all = [];
  return () => {
    const channel = new EventTarget();
    channel.postMessage = (data) => {
      for (const other of all) {
        if (other !== channel) other.dispatchEvent(new MessageEvent("message", { data }));
      }
    };
    all.push(channel);
    return channel;
  };
}

export function idMaker(prefix) {
  let n = 0;
  return () => `${prefix}${++n}`;
}
