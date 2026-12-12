import type {
  FileEntry,
  FileSortBy,
  FileSortDir,
  FileStoreMap,
} from '../types/os';

export const ROOT_ID = 'root';

export function makeId(prefix = 'f'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getMimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    txt: 'text/plain',
    md: 'text/markdown',
    json: 'application/json',
    js: 'text/javascript',
    ts: 'text/typescript',
    tsx: 'text/typescript',
    jsx: 'text/javascript',
    html: 'text/html',
    htm: 'text/html',
    css: 'text/css',
    csv: 'text/csv',
    xml: 'application/xml',
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp4: 'video/mp4',
    webm: 'video/webm',
    pdf: 'application/pdf',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

export function isTextMime(mime: string, name: string): boolean {
  if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml' || mime === 'image/svg+xml') {
    return true;
  }
  const base = name.split('/').pop()?.toLowerCase() || '';
  if (['readme', 'license', 'makefile', 'dockerfile', '.gitignore', '.env'].includes(base)) {
    return true;
  }
  const ext = base.includes('.') ? base.split('.').pop() || '' : '';
  return [
    'txt',
    'md',
    'json',
    'js',
    'mjs',
    'cjs',
    'ts',
    'tsx',
    'jsx',
    'html',
    'htm',
    'hta',
    'css',
    'scss',
    'sass',
    'less',
    'csv',
    'xml',
    'log',
    'ini',
    'yml',
    'yaml',
    'toml',
    'env',
    'py',
    'sh',
    'bat',
    'cmd',
    'ps1',
    'php',
    'java',
    'c',
    'cpp',
    'h',
    'hpp',
    'cs',
    'go',
    'rs',
    'rb',
    'kt',
    'swift',
    'dart',
    'sql',
    'vue',
    'svelte',
    'astro',
    'desktop',
    'wma',
  ].includes(ext);
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith('image/');
}

export function isAudioMime(mime: string): boolean {
  return mime.startsWith('audio/');
}

export function isVideoMime(mime: string): boolean {
  return mime.startsWith('video/');
}

export function isPdfMime(mime: string): boolean {
  return mime === 'application/pdf';
}

export const MAX_STORAGE_QUOTA_BYTES = 20 * 1024 * 1024 * 1024; // 20 GB

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function canStoreAdditionalBytes(
  usedBytes: number,
  incomingBytes: number,
  quotaBytes = MAX_STORAGE_QUOTA_BYTES
): { allowed: boolean; remainingBytes: number; projectedBytes: number } {
  const safeUsed = Math.max(0, usedBytes || 0);
  const safeIncoming = Math.max(0, incomingBytes || 0);
  const projectedBytes = safeUsed + safeIncoming;
  const remainingBytes = Math.max(0, quotaBytes - safeUsed);
  return {
    allowed: projectedBytes <= quotaBytes,
    remainingBytes,
    projectedBytes,
  };
}

export function formatStorageQuotaSummary(
  usedBytes: number,
  quotaBytes = MAX_STORAGE_QUOTA_BYTES
): { usedLabel: string; quotaLabel: string; freeLabel: string; percent: number } {
  const safeUsed = Math.max(0, usedBytes || 0);
  const freeBytes = Math.max(0, quotaBytes - safeUsed);
  const percent = quotaBytes > 0 ? Math.min(100, Math.round((safeUsed / quotaBytes) * 100)) : 0;
  return {
    usedLabel: formatBytes(safeUsed),
    quotaLabel: formatBytes(quotaBytes),
    freeLabel: formatBytes(freeBytes),
    percent,
  };
}

export function createInitialStore(now = Date.now()): FileStoreMap {
  const store: FileStoreMap = {};
  const addFolder = (id: string, name: string, parentId = ROOT_ID) => {
    store[id] = {
      id,
      name,
      type: 'folder',
      parentId,
      mimeType: 'inode/directory',
      size: 0,
      createdAt: now,
      updatedAt: now,
    };
  };
  addFolder('fld_docs', 'Documents');
  addFolder('fld_dl', 'Downloads');
  addFolder('fld_pics', 'Pictures');
  addFolder('fld_music', 'Music');
  addFolder('fld_vid', 'Videos');

  const welcomeText =
    'WinMobile File Manager mein swagat hai!\n\n' +
    '• Asli files & folders upload karo (device se import ya drag-drop)\n' +
    '• Real PC/Phone folder mount karo (Mount Folder button)\n' +
    '• Text, Code, Image, Audio, Video, PDF yahin preview & edit karo\n' +
    '• Copy, Cut, Paste, Rename, Search, Sort & Trash support\n\n' +
    'Sab kuch 20 GB Browser Storage (OPFS + IndexedDB) mein safely save hota hai.';

  store['file_welcome'] = {
    id: 'file_welcome',
    name: 'Welcome.txt',
    type: 'file',
    parentId: 'fld_docs',
    mimeType: 'text/plain',
    size: welcomeText.length,
    createdAt: now,
    updatedAt: now,
    textContent: welcomeText,
  };

  const readmeText = 'Downloads folder yahan hai. Aap real files import ya export kar sakte hain.';
  store['file_readme'] = {
    id: 'file_readme',
    name: 'Readme.txt',
    type: 'file',
    parentId: 'fld_dl',
    mimeType: 'text/plain',
    size: readmeText.length,
    createdAt: now,
    updatedAt: now,
    textContent: readmeText,
  };

  const sampleSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0078D7"/><stop offset="100%" stop-color="#1b1b3a"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><rect x="30" y="30" width="60" height="60" fill="#fff" opacity="0.9"/><rect x="100" y="30" width="60" height="60" fill="#fff" opacity="0.65"/><rect x="30" y="100" width="60" height="60" fill="#fff" opacity="0.65"/><rect x="100" y="100" width="60" height="60" fill="#fff" opacity="0.4"/><text x="180" y="105" fill="#fff" font-family="Segoe UI, sans-serif" font-size="22" font-weight="700">WinMobile</text><text x="180" y="130" fill="#cce4ff" font-family="Segoe UI, sans-serif" font-size="12">Sample Wallpaper</text></svg>`;
  store['file_sample_svg'] = {
    id: 'file_sample_svg',
    name: 'WinMobile_Wall.svg',
    type: 'file',
    parentId: 'fld_pics',
    mimeType: 'image/svg+xml',
    size: sampleSvg.length,
    createdAt: now,
    updatedAt: now,
    textContent: sampleSvg,
  };

  return store;
}

export function getChildren(
  store: FileStoreMap,
  parentId: string,
  includeTrashed = false
): FileEntry[] {
  return Object.values(store).filter(
    (entry) => entry.parentId === parentId && Boolean(entry.trashed) === includeTrashed
  );
}

export function getTrashedEntries(store: FileStoreMap): FileEntry[] {
  return Object.values(store).filter((entry) => Boolean(entry.trashed));
}

export function hasDuplicateName(
  store: FileStoreMap,
  parentId: string,
  name: string,
  excludeId?: string
): boolean {
  const lower = name.trim().toLowerCase();
  return Object.values(store).some(
    (e) =>
      !e.trashed &&
      e.parentId === parentId &&
      e.id !== excludeId &&
      e.name.toLowerCase() === lower
  );
}

export function makeUniqueName(
  store: FileStoreMap,
  parentId: string,
  desiredName: string
): string {
  const clean = desiredName.trim() || 'Untitled';
  if (!hasDuplicateName(store, parentId, clean)) return clean;

  const dotIdx = clean.lastIndexOf('.');
  const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const ext = dotIdx > 0 ? clean.slice(dotIdx) : '';

  let counter = 1;
  while (counter < 1000) {
    const candidate = `${base} (${counter})${ext}`;
    if (!hasDuplicateName(store, parentId, candidate)) return candidate;
    counter++;
  }
  return `${base}_${Date.now()}${ext}`;
}

export function createFolder(
  store: FileStoreMap,
  parentId: string,
  name: string,
  now = Date.now()
): { store: FileStoreMap; entry?: FileEntry; error?: string } {
  const clean = name.trim();
  if (!clean || clean.includes('/') || clean.includes('\\')) {
    return { store, error: 'Folder ka naam sahi nahi hai.' };
  }
  if (hasDuplicateName(store, parentId, clean)) {
    return { store, error: 'Is naam se pehle se ek item maujood hai.' };
  }
  const entry: FileEntry = {
    id: makeId('fld'),
    name: clean,
    type: 'folder',
    parentId,
    mimeType: 'inode/directory',
    size: 0,
    createdAt: now,
    updatedAt: now,
  };
  return { store: { ...store, [entry.id]: entry }, entry };
}

export function createTextFile(
  store: FileStoreMap,
  parentId: string,
  name: string,
  textContent = '',
  now = Date.now()
): { store: FileStoreMap; entry?: FileEntry; error?: string } {
  const clean = name.trim();
  if (!clean || clean.includes('/') || clean.includes('\\')) {
    return { store, error: 'File ka naam sahi nahi hai.' };
  }
  if (hasDuplicateName(store, parentId, clean)) {
    return { store, error: 'Is naam se pehle se ek item maujood hai.' };
  }
  const entry: FileEntry = {
    id: makeId('fil'),
    name: clean,
    type: 'file',
    parentId,
    mimeType: getMimeFromName(clean),
    size: textContent.length,
    createdAt: now,
    updatedAt: now,
    textContent,
  };
  return { store: { ...store, [entry.id]: entry }, entry };
}

export function updateFileText(
  store: FileStoreMap,
  id: string,
  textContent: string,
  now = Date.now()
): FileStoreMap {
  const existing = store[id];
  if (!existing || existing.type !== 'file') return store;
  return {
    ...store,
    [id]: {
      ...existing,
      textContent,
      size: textContent.length,
      updatedAt: now,
    },
  };
}

export function renameEntry(
  store: FileStoreMap,
  id: string,
  newName: string,
  now = Date.now()
): { store: FileStoreMap; error?: string } {
  const existing = store[id];
  if (!existing) return { store, error: 'Item nahi mila.' };
  const clean = newName.trim();
  if (!clean || clean.includes('/') || clean.includes('\\')) {
    return { store, error: 'Naam sahi nahi hai.' };
  }
  if (hasDuplicateName(store, existing.parentId, clean, id)) {
    return { store, error: 'Is naam se pehle se ek item maujood hai.' };
  }
  const updated: FileEntry = {
    ...existing,
    name: clean,
    mimeType: existing.type === 'file' ? getMimeFromName(clean) : existing.mimeType,
    updatedAt: now,
  };
  return { store: { ...store, [id]: updated } };
}

export function collectDescendantIds(store: FileStoreMap, folderId: string): string[] {
  const result: string[] = [];
  const queue = [folderId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const item of Object.values(store)) {
      if (item.parentId === cur) {
        result.push(item.id);
        if (item.type === 'folder') queue.push(item.id);
      }
    }
  }
  return result;
}

export function isDescendantOrSelf(
  store: FileStoreMap,
  sourceId: string,
  targetFolderId: string
): boolean {
  if (sourceId === targetFolderId) return true;
  if (targetFolderId === ROOT_ID) return false;
  let cur: string | undefined = targetFolderId;
  const visited = new Set<string>();
  while (cur && cur !== ROOT_ID && !visited.has(cur)) {
    visited.add(cur);
    if (cur === sourceId) return true;
    cur = store[cur]?.parentId;
  }
  return false;
}

export function moveEntry(
  store: FileStoreMap,
  id: string,
  targetParentId: string,
  now = Date.now()
): { store: FileStoreMap; error?: string } {
  const item = store[id];
  if (!item) return { store, error: 'Item nahi mila.' };
  if (item.type === 'folder' && isDescendantOrSelf(store, id, targetParentId)) {
    return { store, error: 'Folder ko uske andar move nahi kar sakte.' };
  }
  const finalName = makeUniqueName(store, targetParentId, item.name);
  return {
    store: {
      ...store,
      [id]: {
        ...item,
        parentId: targetParentId,
        name: finalName,
        updatedAt: now,
      },
    },
  };
}

export function copyEntrySubtree(
  store: FileStoreMap,
  sourceId: string,
  targetParentId: string,
  now = Date.now()
): { store: FileStoreMap; clonedBlobPairs: Array<{ fromId: string; toId: string }>; error?: string } {
  const source = store[sourceId];
  if (!source) return { store, clonedBlobPairs: [], error: 'Item nahi mila.' };
  if (source.type === 'folder' && isDescendantOrSelf(store, sourceId, targetParentId)) {
    return { store, clonedBlobPairs: [], error: 'Folder ko uske andar copy nahi kar sakte.' };
  }

  const next = { ...store };
  const clonedBlobPairs: Array<{ fromId: string; toId: string }> = [];

  const cloneRecursive = (srcId: string, destParent: string, isTop: boolean) => {
    const src = store[srcId];
    if (!src) return;
    const newId = makeId(src.type === 'folder' ? 'fld' : 'fil');
    const name = isTop ? makeUniqueName(next, destParent, src.name) : src.name;
    next[newId] = {
      ...src,
      id: newId,
      parentId: destParent,
      name,
      trashed: false,
      trashedAt: undefined,
      originalParentId: undefined,
      createdAt: now,
      updatedAt: now,
    };
    if (src.hasBlob) {
      clonedBlobPairs.push({ fromId: src.id, toId: newId });
    }
    if (src.type === 'folder') {
      for (const child of Object.values(store)) {
        if (child.parentId === src.id && !child.trashed) {
          cloneRecursive(child.id, newId, false);
        }
      }
    }
  };

  cloneRecursive(sourceId, targetParentId, true);
  return { store: next, clonedBlobPairs };
}

export function trashEntry(
  store: FileStoreMap,
  id: string,
  now = Date.now()
): FileStoreMap {
  const target = store[id];
  if (!target) return store;
  const next = { ...store };
  next[id] = {
    ...target,
    trashed: true,
    trashedAt: now,
    originalParentId: target.parentId,
  };
  return next;
}

export function restoreEntry(store: FileStoreMap, id: string): FileStoreMap {
  const target = store[id];
  if (!target || !target.trashed) return store;
  const targetParent =
    target.originalParentId && (target.originalParentId === ROOT_ID || store[target.originalParentId])
      ? target.originalParentId
      : ROOT_ID;
  const safeName = makeUniqueName(store, targetParent, target.name);
  return {
    ...store,
    [id]: {
      ...target,
      parentId: targetParent,
      name: safeName,
      trashed: false,
      trashedAt: undefined,
      originalParentId: undefined,
    },
  };
}

export function deleteEntryForever(
  store: FileStoreMap,
  id: string
): { store: FileStoreMap; removedIds: string[] } {
  const target = store[id];
  if (!target) return { store, removedIds: [] };
  const ids = target.type === 'folder' ? [id, ...collectDescendantIds(store, id)] : [id];
  const next = { ...store };
  for (const remId of ids) {
    delete next[remId];
  }
  return { store: next, removedIds: ids };
}

export function getPathCrumbs(
  store: FileStoreMap,
  folderId: string
): Array<{ id: string; name: string }> {
  const crumbs: Array<{ id: string; name: string }> = [];
  let cur = folderId;
  const visited = new Set<string>();
  while (cur && cur !== ROOT_ID && !visited.has(cur)) {
    visited.add(cur);
    const entry = store[cur];
    if (!entry) break;
    crumbs.unshift({ id: entry.id, name: entry.name });
    cur = entry.parentId;
  }
  return [{ id: ROOT_ID, name: 'This Phone' }, ...crumbs];
}

export function sortEntries(
  entries: FileEntry[],
  sortBy: FileSortBy,
  sortDir: FileSortDir
): FileEntry[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'folder' ? -1 : 1;
    }
    switch (sortBy) {
      case 'size':
        return (a.size - b.size) * dir || a.name.localeCompare(b.name);
      case 'date':
        return (a.updatedAt - b.updatedAt) * dir || a.name.localeCompare(b.name);
      case 'type':
        return a.mimeType.localeCompare(b.mimeType) * dir || a.name.localeCompare(b.name);
      case 'name':
      default:
        return a.name.localeCompare(b.name) * dir;
    }
  });
}

export function searchEntries(store: FileStoreMap, query: string): FileEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return Object.values(store)
    .filter(
      (e) =>
        !e.trashed &&
        (e.name.toLowerCase().includes(q) ||
          (e.textContent && e.textContent.toLowerCase().includes(q)))
    )
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1));
}

export function computeFolderSize(store: FileStoreMap, folderId: string): { bytes: number; count: number } {
  let bytes = 0;
  let count = 0;
  const queue = [folderId];
  const visited = new Set<string>();
  while (queue.length) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const item of Object.values(store)) {
      if (item.parentId === cur && !item.trashed) {
        count++;
        if (item.type === 'file') bytes += item.size || 0;
        else queue.push(item.id);
      }
    }
  }
  return { bytes, count };
}

export function computeTotalStorage(store: FileStoreMap): {
  totalBytes: number;
  fileCount: number;
  folderCount: number;
  trashCount: number;
} {
  let totalBytes = 0;
  let fileCount = 0;
  let folderCount = 0;
  let trashCount = 0;
  for (const item of Object.values(store)) {
    if (item.trashed) {
      trashCount++;
    } else if (item.type === 'folder') {
      folderCount++;
    } else {
      fileCount++;
      totalBytes += item.size || 0;
    }
  }
  return { totalBytes, fileCount, folderCount, trashCount };
}

// ==========================================
// Browser Persistence (OPFS 20GB + IndexedDB + KV Store)
// ==========================================

const IDB_NAME = 'winmobile-fs-v2';
const IDB_VERSION = 2;
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';
const STORE_KV = 'kv';
const OPFS_DIR_NAME = 'winmobile_blobs';

function openFsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function isOpfsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.getDirectory === 'function'
  );
}

async function getOpfsBlobDir(): Promise<FileSystemDirectoryHandle | null> {
  if (!isOpfsSupported()) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
  } catch {
    return null;
  }
}

export interface BrowserStorageInfo {
  engine: 'OPFS + IndexedDB' | 'IndexedDB';
  persisted: boolean;
  browserUsage: number | null;
  browserQuota: number | null;
}

export async function getBrowserStorageInfo(): Promise<BrowserStorageInfo> {
  const opfsReady = (await getOpfsBlobDir()) !== null;
  let persisted = false;
  let browserUsage: number | null = null;
  let browserQuota: number | null = null;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') browserUsage = est.usage;
        if (typeof est.quota === 'number') browserQuota = est.quota;
      }
    }
  } catch {
    // ignore browser estimate errors
  }

  return {
    engine: opfsReady ? 'OPFS + IndexedDB' : 'IndexedDB',
    persisted,
    browserUsage,
    browserQuota,
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function saveBrowserKv<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openFsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // fallback already handled by localStorage mirror for small prefs
  }
}

export async function loadBrowserKv<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openFsDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function loadAllBrowserKv(): Promise<Record<string, unknown>> {
  try {
    const db = await openFsDb();
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const out: Record<string, unknown> = {};
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => {
        const keys = keysReq.result || [];
        const vals = valsReq.result || [];
        for (let i = 0; i < keys.length; i++) {
          out[String(keys[i])] = vals[i];
        }
        resolve(out);
      };
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return {};
  }
}

function migrateLegacyLocalStorage(): FileStoreMap | null {
  try {
    const raw = localStorage.getItem('winfs');
    if (!raw) return null;
    const legacy = JSON.parse(raw) as {
      folders?: Record<string, unknown>;
      files?: Record<string, { content?: string }>;
    };
    if (!legacy || !legacy.folders) return null;

    const store: FileStoreMap = {};
    const now = Date.now();
    const walk = (node: { folders?: Record<string, unknown>; files?: Record<string, { content?: string }> }, parentId: string) => {
      if (node.folders) {
        for (const [fName, childNode] of Object.entries(node.folders)) {
          const fid = makeId('fld');
          store[fid] = {
            id: fid,
            name: fName,
            type: 'folder',
            parentId,
            mimeType: 'inode/directory',
            size: 0,
            createdAt: now,
            updatedAt: now,
          };
          walk(childNode as typeof node, fid);
        }
      }
      if (node.files) {
        for (const [fileName, fObj] of Object.entries(node.files)) {
          const id = makeId('fil');
          const content = fObj?.content || '';
          store[id] = {
            id,
            name: fileName,
            type: 'file',
            parentId,
            mimeType: getMimeFromName(fileName),
            size: content.length,
            createdAt: now,
            updatedAt: now,
            textContent: content,
          };
        }
      }
    };
    walk(legacy, ROOT_ID);
    return Object.keys(store).length ? store : null;
  } catch {
    return null;
  }
}

export async function loadFileStore(): Promise<FileStoreMap> {
  try {
    // Request non-evictable browser persistence silently on startup
    void requestPersistentStorage();
    const db = await openFsDb();
    const data = await new Promise<FileStoreMap | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('entries');
      req.onsuccess = () => resolve(req.result as FileStoreMap | undefined);
      req.onerror = () => reject(req.error);
    });
    if (data && Object.keys(data).length > 0) {
      return data;
    }
    const migrated = migrateLegacyLocalStorage();
    const initial = migrated || createInitialStore();
    await saveFileStore(initial);
    return initial;
  } catch {
    try {
      const fallback = localStorage.getItem('winfs_v2_fallback');
      if (fallback) return JSON.parse(fallback) as FileStoreMap;
    } catch {
      // ignore
    }
    return createInitialStore();
  }
}

export async function saveFileStore(store: FileStoreMap): Promise<void> {
  try {
    const db = await openFsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(store, 'entries');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      localStorage.setItem('winfs_v2_fallback', JSON.stringify(store));
    } catch {
      // ignore quota error
    }
  }
}

export async function saveFileBlob(id: string, blob: Blob): Promise<void> {
  // Primary: stream directly to OPFS (handles multi-GB files up to 20 GB without RAM OOM)
  const opfsDir = await getOpfsBlobDir();
  if (opfsDir) {
    try {
      const fileHandle = await opfsDir.getFileHandle(id, { create: true });
      const writable = await (
        fileHandle as unknown as {
          createWritable?: () => Promise<FileSystemWritableFileStream>;
        }
      ).createWritable?.();
      if (writable) {
        if (typeof blob.stream === 'function') {
          await blob.stream().pipeTo(writable);
        } else {
          await writable.write(blob);
          await writable.close();
        }
        return;
      }
    } catch {
      // Fall back to IndexedDB if OPFS write fails in restricted context
    }
  }

  const db = await openFsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadFileBlob(id: string): Promise<Blob | undefined> {
  // Check OPFS first
  const opfsDir = await getOpfsBlobDir();
  if (opfsDir) {
    try {
      const fileHandle = await opfsDir.getFileHandle(id);
      const file = await fileHandle.getFile();
      if (file) return file;
    } catch {
      // Not in OPFS; check IndexedDB fallback below
    }
  }

  try {
    const db = await openFsDb();
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function deleteFileBlobs(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const opfsDir = await getOpfsBlobDir();
  if (opfsDir) {
    for (const id of ids) {
      try {
        await opfsDir.removeEntry(id);
      } catch {
        // ignore missing OPFS entry
      }
    }
  }
  try {
    const db = await openFsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      const os = tx.objectStore(STORE_BLOBS);
      for (const id of ids) os.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function cloneFileBlobs(pairs: Array<{ fromId: string; toId: string }>): Promise<void> {
  if (!pairs.length) return;
  try {
    for (const pair of pairs) {
      const blob = await loadFileBlob(pair.fromId);
      if (blob) await saveFileBlob(pair.toId, blob);
    }
  } catch {
    // ignore
  }
}

export async function clearAllFileBlobs(): Promise<void> {
  const opfsDir = await getOpfsBlobDir();
  if (opfsDir) {
    try {
      for await (const key of (opfsDir as unknown as { keys: () => AsyncIterable<string> }).keys()) {
        try {
          await opfsDir.removeEntry(key);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
  try {
    const db = await openFsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_META).clear();
      tx.objectStore(STORE_BLOBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
