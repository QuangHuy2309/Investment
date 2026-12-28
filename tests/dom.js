// Just enough DOM to run the pages' scripts under node --test: no layout, no styles, no dependency.
import { readFileSync } from 'node:fs';

const VOID = new Set(['meta', 'link', 'input', 'img', 'br', 'path', 'circle']);

export class Node {
  constructor(tag) {
    Object.assign(this, { tagName: tag, attributes: {}, childNodes: [], parentElement: null, listeners: {},
      className: '', value: '', hidden: false, disabled: false, checked: false, dataset: {},
      style: { setProperty() {} }, clientWidth: 0 });
    this.classList = {
      add: (name) => { this.className = `${this.className} ${name}`.trim(); },
      toggle: (name, on) => { this.className = this.className.split(' ').filter((c) => c !== name).concat(on ? name : []).join(' '); },
    };
  }

  get children() { return this.childNodes.filter((c) => c instanceof Node); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() {
    const siblings = this.parentElement?.childNodes ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  get textContent() { return this.childNodes.map((c) => (c instanceof Node ? c.textContent : c)).join(''); }
  set textContent(text) { this.replaceChildren(String(text)); }

  adopt(node) {
    if (node instanceof Node) { node.remove(); node.parentElement = this; }
    return node instanceof Node ? node : String(node);
  }
  append(...nodes) { this.childNodes.push(...nodes.map((n) => this.adopt(n))); }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.childNodes = [];
    this.append(...nodes);
  }
  after(node) {
    const added = this.parentElement.adopt(node);
    this.parentElement.childNodes.splice(this.parentElement.childNodes.indexOf(this) + 1, 0, added);
  }
  remove() {
    if (!this.parentElement) return;
    this.parentElement.childNodes = this.parentElement.childNodes.filter((c) => c !== this);
    this.parentElement = null;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') this.className = String(value);
    else if (name.startsWith('data-')) this.dataset[name.slice(5)] = String(value);
    else if (name === 'hidden') this.hidden = true;
    else if (['id', 'type', 'name', 'value'].includes(name)) this[name] = String(value);
  }
  getAttribute(name) { return this.attributes[name] ?? null; }

  matches(selector) {
    const [, tag, rest] = selector.match(/^([a-z0-9]*)(.*)$/i);
    if (tag && tag !== this.tagName) return false;
    return [...rest.matchAll(/\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:=([\w-]+))?\]/g)].every(([, name, id, attr, value]) => {
      if (name) return this.className.split(' ').includes(name);
      if (id) return this.id === id;
      return value === undefined ? this.getAttribute(attr) !== null : String(this[attr] ?? this.getAttribute(attr)) === value;
    });
  }
  descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
  querySelectorAll(selector) {
    const parts = selector.split(' ');
    const last = parts.pop();
    return this.descendants().filter((node) => {
      if (!node.matches(last)) return false;
      let at = node.parentElement;
      for (const part of [...parts].reverse()) {
        while (at && !at.matches(part)) at = at.parentElement;
        if (!at) return false;
      }
      return true;
    });
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  contains(node) { return node === this || this.descendants().includes(node); }

  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  // Resolves when every handler, async ones included, has finished.
  fire(type, event = {}) {
    return Promise.all((this.listeners[type] ?? []).map((f) => f({ target: this, preventDefault() {}, ...event })));
  }
  click() { return this.disabled ? undefined : this.fire('click'); }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { left: 0, width: this.clientWidth || 760 }; }
}

export function parse(html) {
  const root = new Node('#document');
  let at = root;
  for (const [, close, tag, attributes, selfClosed, text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|[^>"])*?)(\/?)>|([^<]+)/g)) {
    if (text !== undefined) { if (text.trim()) at.append(text.trim()); continue; }
    if (close) { at = at.parentElement ?? root; continue; }
    const node = new Node(tag);
    for (const [, name, value = ''] of attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) node.setAttribute(name, value);
    at.append(node);
    if (!VOID.has(tag) && !selfClosed) at = node;
  }
  return root;
}

// Sets the globals a page script expects. `reply(message)` answers chrome.runtime.sendMessage.
export function page(name, { url = `chrome-extension://x/ui/${name}`, storage = {}, language = 'en', reply }) {
  const document = parse(readFileSync(new URL(`../extension/ui/${name}`, import.meta.url), 'utf8'));
  document.createElement = (tag) => new Node(tag);
  document.createElementNS = (_, tag) => new Node(tag);
  document.getElementById = (id) => document.descendants().find((n) => n.id === id) ?? null;
  document.documentElement = document.querySelector('html');
  const sent = [];
  const stored = structuredClone(storage);
  Object.assign(globalThis, {
    document, Node, location: new URL(url), addEventListener: () => {},
    Option: class extends Node {
      constructor(text, value, _, selected) { super('option'); this.append(text); this.value = value ?? text; this.selected = selected; }
    },
    chrome: {
      i18n: { getUILanguage: () => language },
      storage: {
        local: { get: async (key) => structuredClone({ [key]: stored[key] }), set: async (values) => Object.assign(stored, values) },
        onChanged: { addListener: () => {} },
      },
      runtime: { sendMessage: async (message) => { sent.push(message); return reply(message); } },
    },
  });
  return { document, sent, stored, $: (id) => document.getElementById(id) };
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
