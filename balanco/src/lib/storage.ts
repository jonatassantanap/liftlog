import type { AppData } from './types';

/** Armazenamento: IndexedDB (principal) com fallback para localStorage. */
const DB_NAME = 'balanco';
const STORE = 'kv';
const KEY = 'data';
const LS_KEY = 'balanco:data';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponível'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;
const db = () => (dbPromise ??= openDB());

export async function loadRaw(): Promise<unknown> {
  try {
    const d = await db();
    const value = await new Promise<unknown>((resolve, reject) => {
      const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (value !== undefined) return value;
  } catch (err) {
    console.warn('IndexedDB falhou, usando localStorage', err);
  }
  try {
    const s = localStorage.getItem(LS_KEY);
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
}

export async function saveData(data: AppData): Promise<void> {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    // Remove cópia antiga do fallback, se existir.
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* ignora */
    }
  } catch (err) {
    console.warn('IndexedDB falhou ao salvar, usando localStorage', err);
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  }
}

/** Pede ao navegador para não apagar os dados em caso de pouco espaço. */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* opcional */
  }
}
