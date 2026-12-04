export function connect() {
  return new Promise((resolve,reject) => {
    const opening = indexedDB.open('my-therapy:'+location.pathname.replace(/index\.html$/,''),1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('local');
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
}
export function read(db) {
  return new Promise((resolve,reject) => {
    const request = db.transaction('local').objectStore('local').get('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export function update(db, initial, change) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('local','readwrite');
    const store = tx.objectStore('local');
    const request = store.get('state');
    let next;
    let cause;
    request.onsuccess = () => {
      try { next = change(request.result ?? initial()); store.put(next,'state'); }
      catch (error) { cause = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(cause ?? tx.error ?? new Error('Запись прервана'));
  });
}