export interface Upload {
  id: string;
  fileName: string;
  addedAt: number;
  bytes: Uint8Array<ArrayBuffer>;
}

const DATABASE = "midi-keyboard-practice";
const STORE = "uploads";

function result<Value>(request: IDBRequest<Value>) {
  return new Promise<Value>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The browser storage failed"));
  });
}

async function withStore<Value>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<Value>,
) {
  const opening = indexedDB.open(DATABASE, 1);

  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: "id" });

  const database = await result(opening);

  try {
    return await result(use(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

/** Keeps uploaded MIDI files in the browser. They are never sent anywhere. */
export const uploadStore = {
  all: () => withStore("readonly", (store) => store.getAll() as IDBRequest<Upload[]>),
  add: (upload: Upload) => withStore("readwrite", (store) => store.put(upload)),
  remove: (id: string) => withStore("readwrite", (store) => store.delete(id)),
};
