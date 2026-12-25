// Watchlist, quotes, settings, source status: chrome.storage.local. History: IndexedDB.
const DEFAULTS = { watchlist: [], quotes: {}, sources: {}, settings: { refreshMinutes: 5 } };

export async function get(key) {
  const stored = (await chrome.storage.local.get(key))[key];
  return stored ?? structuredClone(DEFAULTS[key]);
}

export const set = (key, value) => chrome.storage.local.set({ [key]: value });

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function openDb() {
  const request = indexedDB.open('vnstock', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('prices', { keyPath: ['symbol', 'date'] });
    request.result.createObjectStore('events', { autoIncrement: true });
  };
  return done(request);
}

export async function deleteHistory(symbol) {
  const db = await openDb();
  await done(db.transaction('prices', 'readwrite').objectStore('prices')
    .delete(IDBKeyRange.bound([symbol, ''], [symbol, '9999'])));
  db.close();
}
