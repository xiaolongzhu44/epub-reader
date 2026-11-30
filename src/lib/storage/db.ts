export const DB_NAME = 'epub-reader-db';
export const DB_VERSION = 1;

export type StoreName =
  | 'books'
  | 'bookFiles'
  | 'readingProgress'
  | 'readingSessions'
  | 'bookmarks'
  | 'notes'
  | 'settings';

export interface StoredBookFile {
  bookId: string;
  buffer: ArrayBuffer;
  mimeType: string;
  size: number;
  coverBuffer?: ArrayBuffer;
  coverMimeType?: string;
  updatedAt: number;
}

export interface StoredSettingsRecord<T = unknown> {
  key: string;
  value: T;
  updatedAt: number;
}

interface StoreIndexConfig {
  name: string;
  keyPath: string;
  unique?: boolean;
}

interface StoreConfig {
  keyPath: string;
  indexes?: StoreIndexConfig[];
}

const STORE_CONFIGS: Record<StoreName, StoreConfig> = {
  books: {
    keyPath: 'id',
    indexes: [
      { name: 'addedAt', keyPath: 'addedAt' },
      { name: 'lastOpenedAt', keyPath: 'lastOpenedAt' },
    ],
  },
  bookFiles: {
    keyPath: 'bookId',
  },
  readingProgress: {
    keyPath: 'bookId',
    indexes: [{ name: 'lastReadAt', keyPath: 'lastReadAt' }],
  },
  readingSessions: {
    keyPath: 'id',
    indexes: [
      { name: 'bookId', keyPath: 'bookId' },
      { name: 'startedAt', keyPath: 'startedAt' },
      { name: 'endedAt', keyPath: 'endedAt' },
    ],
  },
  bookmarks: {
    keyPath: 'id',
    indexes: [
      { name: 'bookId', keyPath: 'bookId' },
      { name: 'createdAt', keyPath: 'createdAt' },
    ],
  },
  notes: {
    keyPath: 'id',
    indexes: [
      { name: 'bookId', keyPath: 'bookId' },
      { name: 'spineIndex', keyPath: 'spineIndex' },
      { name: 'createdAt', keyPath: 'createdAt' },
    ],
  },
  settings: {
    keyPath: 'key',
  },
};

const FALLBACK_STORAGE_PREFIX = 'epub-reader:fallback:';
const JSON_PERSISTED_STORES: ReadonlySet<StoreName> = new Set([
  'books',
  'readingProgress',
  'readingSessions',
  'bookmarks',
  'notes',
  'settings',
]);

let dbPromise: Promise<IDBDatabase | null> | null = null;
let activeDb: IDBDatabase | null = null;
let usingFallback = false;

const memoryFallback = new Map<StoreName, Map<string, unknown>>();

function getMemoryStore(storeName: StoreName): Map<string, unknown> {
  let store = memoryFallback.get(storeName);
  if (!store) {
    store = new Map<string, unknown>();
    memoryFallback.set(storeName, store);
  }
  return store;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted localStorage access
  }
  return null;
}

function loadFallbackFromLocalStorage(storeName: StoreName): Map<string, unknown> {
  const mem = getMemoryStore(storeName);
  if (!JSON_PERSISTED_STORES.has(storeName)) {
    return mem;
  }
  const ls = getLocalStorage();
  if (!ls) {
    return mem;
  }
  try {
    const raw = ls.getItem(`${FALLBACK_STORAGE_PREFIX}${storeName}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Array<[string, unknown]>;
      if (Array.isArray(parsed)) {
        mem.clear();
        for (const [k, v] of parsed) {
          mem.set(k, v);
        }
      }
    }
  } catch {
    // Ignore malformed fallback data
  }
  return mem;
}

function persistFallbackToLocalStorage(storeName: StoreName): void {
  if (!JSON_PERSISTED_STORES.has(storeName)) {
    return;
  }
  const ls = getLocalStorage();
  if (!ls) {
    return;
  }
  try {
    const mem = getMemoryStore(storeName);
    ls.setItem(`${FALLBACK_STORAGE_PREFIX}${storeName}`, JSON.stringify(Array.from(mem.entries())));
  } catch {
    // Ignore QuotaExceededError in fallback mode
  }
}

function extractKey(storeName: StoreName, value: unknown): string {
  const keyPath = STORE_CONFIGS[storeName].keyPath;
  const record = value as Record<string, unknown>;
  const key = record[keyPath];
  if (typeof key !== 'string' && typeof key !== 'number') {
    throw new Error(`Missing key "${keyPath}" for store "${storeName}"`);
  }
  return String(key);
}

function hasIndexedDb(): boolean {
  try {
    return typeof globalThis !== 'undefined' && typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
  } catch {
    return false;
  }
}

function upgradeDatabase(db: IDBDatabase): void {
  (Object.keys(STORE_CONFIGS) as StoreName[]).forEach((storeName) => {
    const config = STORE_CONFIGS[storeName];
    let store: IDBObjectStore;
    if (!db.objectStoreNames.contains(storeName)) {
      store = db.createObjectStore(storeName, { keyPath: config.keyPath });
    } else {
      return;
    }
    for (const idx of config.indexes ?? []) {
      if (!store.indexNames.contains(idx.name)) {
        store.createIndex(idx.name, idx.keyPath, { unique: idx.unique ?? false });
      }
    }
  });
}

/**
 * Opens (or returns cached) IndexedDB database. Returns null if IndexedDB is unavailable
 * or blocked, in which case operations transparently fall back to memory + localStorage.
 */
export async function openDatabase(): Promise<IDBDatabase | null> {
  if (activeDb) {
    return activeDb;
  }
  if (dbPromise) {
    return dbPromise;
  }

  if (!hasIndexedDb()) {
    usingFallback = true;
    return null;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        upgradeDatabase(request.result);
      };

      request.onsuccess = () => {
        const db = request.result;
        activeDb = db;
        usingFallback = false;

        db.onversionchange = () => {
          db.close();
          if (activeDb === db) {
            activeDb = null;
            dbPromise = null;
          }
        };

        resolve(db);
      };

      request.onerror = () => {
        usingFallback = true;
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        usingFallback = true;
        dbPromise = null;
        resolve(null);
      };
    } catch {
      usingFallback = true;
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export function getStorageMode(): 'indexeddb' | 'fallback' {
  return usingFallback || !hasIndexedDb() ? 'fallback' : 'indexeddb';
}

export function closeDatabase(): void {
  if (activeDb) {
    activeDb.close();
    activeDb = null;
  }
  dbPromise = null;
  usingFallback = false;
}

function runIdbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function awaitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function dbGet<T>(storeName: StoreName, key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    return (store.get(key) as T | undefined) ?? null;
  }

  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const result = await runIdbRequest(store.get(key));
  await awaitTransaction(tx);
  return (result as T | undefined) ?? null;
}

export async function dbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    return Array.from(store.values()) as T[];
  }

  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const result = await runIdbRequest(store.getAll());
  await awaitTransaction(tx);
  return (result as T[]) ?? [];
}

export async function dbGetAllByIndex<T>(
  storeName: StoreName,
  indexName: string,
  query: IDBValidKey,
): Promise<T[]> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    const indexConfig = STORE_CONFIGS[storeName].indexes?.find((i) => i.name === indexName);
    const field = indexConfig?.keyPath ?? indexName;
    return Array.from(store.values()).filter(
      (item) => (item as Record<string, unknown>)[field] === query,
    ) as T[];
  }

  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const index = store.index(indexName);
  const result = await runIdbRequest(index.getAll(query));
  await awaitTransaction(tx);
  return (result as T[]) ?? [];
}

export async function dbPut<T>(storeName: StoreName, value: T): Promise<T> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    const key = extractKey(storeName, value);
    store.set(key, value);
    persistFallbackToLocalStorage(storeName);
    return value;
  }

  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  await runIdbRequest(store.put(value));
  await awaitTransaction(tx);
  return value;
}

export async function dbDelete(storeName: StoreName, key: string): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    store.delete(key);
    persistFallbackToLocalStorage(storeName);
    return;
  }

  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  await runIdbRequest(store.delete(key));
  await awaitTransaction(tx);
}

export async function dbDeleteByIndex(
  storeName: StoreName,
  indexName: string,
  query: IDBValidKey,
): Promise<number> {
  const db = await openDatabase();
  if (!db) {
    const store = loadFallbackFromLocalStorage(storeName);
    const indexConfig = STORE_CONFIGS[storeName].indexes?.find((i) => i.name === indexName);
    const field = indexConfig?.keyPath ?? indexName;
    let deleted = 0;
    for (const [key, item] of store.entries()) {
      if ((item as Record<string, unknown>)[field] === query) {
        store.delete(key);
        deleted++;
      }
    }
    if (deleted > 0) {
      persistFallbackToLocalStorage(storeName);
    }
    return deleted;
  }

  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  const index = store.index(indexName);
  const keys = await runIdbRequest(index.getAllKeys(query));
  for (const key of keys) {
    store.delete(key);
  }
  await awaitTransaction(tx);
  return keys.length;
}

export async function dbClear(storeName: StoreName): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    const store = getMemoryStore(storeName);
    store.clear();
    persistFallbackToLocalStorage(storeName);
    return;
  }

  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  await runIdbRequest(store.clear());
  await awaitTransaction(tx);
}

/**
 * Clears all object stores and fallback caches. Useful for reset flows and tests.
 */
export async function clearAllStorage(): Promise<void> {
  const storeNames = Object.keys(STORE_CONFIGS) as StoreName[];
  for (const storeName of storeNames) {
    await dbClear(storeName);
    getMemoryStore(storeName).clear();
    const ls = getLocalStorage();
    if (ls) {
      ls.removeItem(`${FALLBACK_STORAGE_PREFIX}${storeName}`);
    }
  }
}

export function generateId(prefix = 'item'): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

export type BinaryInput = Blob | ArrayBuffer | Uint8Array;

export async function toArrayBuffer(input: BinaryInput): Promise<ArrayBuffer> {
  if (input instanceof ArrayBuffer) {
    return input.slice(0);
  }
  if (ArrayBuffer.isView(input)) {
    const copy = new Uint8Array(input.byteLength);
    copy.set(new Uint8Array(input.buffer, input.byteOffset, input.byteLength));
    return copy.buffer;
  }
  if (typeof input.arrayBuffer === 'function') {
    return input.arrayBuffer();
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read Blob as ArrayBuffer'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsArrayBuffer(input);
    });
  }
  throw new Error('Unsupported binary input type');
}

export function toBlob(buffer: ArrayBuffer, mimeType = 'application/octet-stream'): Blob {
  return new Blob([buffer], { type: mimeType });
}
