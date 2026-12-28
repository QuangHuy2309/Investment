import { forget } from './secret.js';
import { HIDDEN_BY_DEFAULT } from './sections.js';

// Watchlist, quotes, alerts, holdings, source status: chrome.storage.local. History: IndexedDB.
export const REFRESH_MINUTES = 5;
const DEFAULTS = { watchlist: [], quotes: {}, sources: {}, history: {}, alerts: {}, holdings: {}, trades: {}, hiddenSections: HIDDEN_BY_DEFAULT };

export async function get(key) {
  const stored = (await chrome.storage.local.get(key))[key];
  return stored ?? structuredClone(DEFAULTS[key]);
}

export const set = (key, value) => chrome.storage.local.set({ [key]: value });

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function openDb() {
  const request = indexedDB.open('vnstock', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('prices', { keyPath: ['symbol', 'date'] });
    request.result.createObjectStore('events', { autoIncrement: true });
  };
  return done(request);
}

// Runs `work` in one transaction and resolves with its return value once the data is committed.
async function transaction(stores, mode, work) {
  const db = await openDb();
  try {
    const tx = db.transaction(stores, mode);
    const committed = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
    const result = work(tx);
    await committed;
    return result?.result;
  } finally {
    db.close();
  }
}

const range = (symbol) => IDBKeyRange.bound([symbol, ''], [symbol, '9999']);

export const getPrices = (symbol) =>
  transaction('prices', 'readonly', (tx) => tx.objectStore('prices').getAll(range(symbol)));

export const allPrices = () => transaction('prices', 'readonly', (tx) => tx.objectStore('prices').getAll());

export const allEvents = () => transaction('events', 'readonly', (tx) => tx.objectStore('events').getAll());

// `replace` swaps the whole series in one transaction; `event` records why.
export const putPrices = (symbol, rows, { replace = false, event = null } = {}) =>
  transaction(['prices', 'events'], 'readwrite', (tx) => {
    const prices = tx.objectStore('prices');
    if (replace) prices.delete(range(symbol));
    for (const row of rows) prices.put(row);
    if (event) tx.objectStore('events').add(event);
  });

export const deleteHistory = (symbol) =>
  transaction(['prices', 'events'], 'readwrite', (tx) => {
    tx.objectStore('prices').delete(range(symbol));
    const request = tx.objectStore('events').openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (cursor.value.symbol === symbol) cursor.delete();
      cursor.continue();
    };
  });

export async function eraseAll() {
  await transaction(['prices', 'events'], 'readwrite', (tx) => {
    tx.objectStore('prices').clear();
    tx.objectStore('events').clear();
  });
  await forget();
  await chrome.storage.local.clear();
}
