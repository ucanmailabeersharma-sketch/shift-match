// A tiny pretend web page, just big enough to run app.js in Node. It knows elements, text,
// clicks, focus and dialogs. It knows nothing about layout or looks: check those in a browser.

const VOID = new Set(["meta", "link", "input", "br", "hr", "img"]);
const RAW = new Set(["script", "style", "textarea", "title"]);
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (code) => ENTITIES[code]);

class El {
  constructor(tag, doc) {
    Object.assign(this, { tag, doc, attrs: new Map(), children: [], parent: null, listeners: {}, typed: null, open: false });
    this.dataset = new Proxy({}, {
      get: (_, key) => this.attrs.get("data-" + key),
      set: (_, key, value) => (this.attrs.set("data-" + key, String(value)), true),
    });
  }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  get id() { return this.attrs.get("id") ?? ""; }
  get hidden() { return this.attrs.has("hidden"); }
  set hidden(on) { if (on) this.attrs.set("hidden", ""); else this.attrs.delete("hidden"); }
  get disabled() { return this.attrs.has("disabled"); }
  set disabled(on) { if (on) this.attrs.set("disabled", ""); else this.attrs.delete("disabled"); }
  get value() { return this.typed ?? this.attrs.get("value") ?? ""; }
  set value(text) { this.typed = String(text); }
  get textContent() { return this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); }
  set textContent(text) { this.children = text === "" ? [] : [String(text)]; }
  set innerHTML(html) { this.children = []; parse(html, this, this.doc); }
  *all() {
    for (const child of this.children) {
      if (typeof child === "string") continue;
      yield child;
      yield* child.all();
    }
  }
  contains(other) {
    for (let el = other; el; el = el.parent) if (el === this) return true;
    return false;
  }
  closest(selector) {
    const name = selector.slice(1, -1); // only "[name]" is needed
    for (let el = this; el; el = el.parent) if (el.attrs.has(name)) return el;
    return null;
  }
  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  fire(type) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (let el = this; el; el = el.parent) for (const listener of el.listeners[type] ?? []) listener(event);
    return event;
  }
  focus() { this.doc.focused = this; }
  select() {}
  reset() { for (const el of this.all()) el.typed = null; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

function parse(html, root, doc) {
  let here = root;
  const token = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/gi;
  let match;
  while ((match = token.exec(html))) {
    const [, closing, opening, attrs, text] = match;
    if (text) here.children.push(decode(text));
    else if (closing) {
      if (here.tag !== closing) throw new Error(`HTML problem: </${closing}> closes <${here.tag}>`);
      here = here.parent;
    } else if (opening) {
      const el = new El(opening, doc);
      for (const [, name, value] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.attrs.set(name, decode(value ?? ""));
      el.parent = here;
      here.children.push(el);
      if (RAW.has(opening)) {
        const end = html.indexOf(`</${opening}>`, token.lastIndex);
        el.children = [html.slice(token.lastIndex, end)];
        token.lastIndex = end + opening.length + 3;
      } else if (!VOID.has(opening)) here = el;
    }
  }
  if (here !== root) throw new Error(`HTML problem: <${here.tag}> is never closed`);
}

// Old elements still point at their parent after innerHTML, so check from the parent's side.
function isAttached(el) {
  for (; el.parent; el = el.parent) if (!el.parent.children.includes(el)) return false;
  return true;
}

export function makeDocument(html) {
  const doc = {
    title: "",
    focused: null,
    // Like a real page: if the focused element was removed, nothing is focused.
    get activeElement() { return this.focused && isAttached(this.focused) ? this.focused : null; },
  };
  const root = new El("document", doc);
  root.parent = null;
  parse(html, root, doc);
  Object.assign(doc, {
    root,
    documentElement: [...root.all()].find((el) => el.tag === "html"),
    body: [...root.all()].find((el) => el.tag === "body"),
    getElementById: (id) => [...root.all()].find((el) => el.id === id) ?? null,
    addEventListener: (type, listener) => root.addEventListener(type, listener),
  });
  return doc;
}
