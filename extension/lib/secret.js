// Secrets at rest: AES-GCM under a key the browser will not export, so storage.local never holds the plain text.
// This stops casual reading of the profile files. It cannot stop software that runs as the user.
const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function keyStore(mode, work) {
  const request = indexedDB.open('vnstock-keys', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('keys');
  const db = await done(request);
  try {
    const tx = db.transaction('keys', mode);
    const committed = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
    const result = work(tx.objectStore('keys'));
    await committed;
    return result?.result;
  } finally {
    db.close();
  }
}

const load = () => keyStore('readonly', (store) => store.get('main'));

// Callers that may create the key must not run at the same time (background.js holds its storage lock).
export async function seal(text) {
  let key = await load();
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await keyStore('readwrite', (store) => store.put(key, 'main'));
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  // Plain arrays: chrome.storage keeps JSON only.
  return { iv: [...iv], data: [...new Uint8Array(data)] };
}

// null when there is nothing to open or it cannot be opened.
export async function open(sealed) {
  if (typeof sealed === 'string') return sealed; // saved before encryption; background.js seals it on start
  if (!sealed) return null;
  try {
    const text = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(sealed.iv) }, await load(), new Uint8Array(sealed.data));
    return new TextDecoder().decode(text);
  } catch {
    return null;
  }
}

export const forget = () => keyStore('readwrite', (store) => store.clear());
