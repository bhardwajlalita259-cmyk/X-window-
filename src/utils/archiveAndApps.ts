import { gunzipSync, inflateSync, strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { FileCategory, FileEntry, FileStoreMap, InstalledApp } from '../types/os';
import {
  createFolder,
  getMimeFromName,
  isAudioMime,
  isImageMime,
  isTextMime,
  isVideoMime,
  makeId,
  makeUniqueName,
} from './fileSystem';
import { buildUniversalInstalledApp, detectSoftwarePackageMeta } from './packageInstaller';

export { detectSoftwarePackageMeta } from './packageInstaller';

export interface ZipItemSummary {
  path: string;
  size: number;
  isDir: boolean;
}

export interface PendingBlobWrite {
  id: string;
  bytes: Uint8Array;
  mime: string;
}

export function isArchiveName(name: string, mime = ''): boolean {
  const lower = name.trim().toLowerCase();
  return (
    lower.endsWith('.zip') ||
    lower.endsWith('.apk') ||
    lower.endsWith('.jar') ||
    lower.endsWith('.cbz') ||
    lower.endsWith('.vsix') ||
    lower.endsWith('.xpi') ||
    lower.endsWith('.whl') ||
    lower.endsWith('.nupkg') ||
    lower.endsWith('.appx') ||
    lower.endsWith('.msix') ||
    lower.endsWith('.ipa') ||
    lower.endsWith('.aar') ||
    lower.endsWith('.war') ||
    lower.endsWith('.ear') ||
    lower.endsWith('.tar') ||
    lower.endsWith('.gz') ||
    lower.endsWith('.tgz') ||
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'application/vnd.android.package-archive' ||
    mime === 'application/gzip' ||
    mime === 'application/x-gzip' ||
    mime === 'application/x-tar'
  );
}

export function isInstallableEntry(entry: FileEntry): boolean {
  if (entry.type !== 'file') return false;
  return detectSoftwarePackageMeta(entry.name).installable;
}

export function matchesFileCategory(entry: FileEntry, category: FileCategory): boolean {
  if (category === 'browse' || category === 'all') return true;
  if (entry.type === 'folder') return false;
  const lower = entry.name.toLowerCase();
  switch (category) {
    case 'images':
      return isImageMime(entry.mimeType);
    case 'media':
      return isAudioMime(entry.mimeType) || isVideoMime(entry.mimeType) || isImageMime(entry.mimeType);
    case 'docs':
      return (
        entry.mimeType === 'application/pdf' ||
        (isTextMime(entry.mimeType, entry.name) &&
          entry.mimeType !== 'image/svg+xml' &&
          !lower.endsWith('.html') &&
          !lower.endsWith('.htm'))
      );
    case 'archives':
      return isArchiveName(entry.name, entry.mimeType) || lower.endsWith('.rar') || lower.endsWith('.7z') || lower.endsWith('.tar') || lower.endsWith('.gz');
    case 'apps':
      return isInstallableEntry(entry);
    default:
      return true;
  }
}

export function getAllNonTrashedFiles(store: FileStoreMap): FileEntry[] {
  return Object.values(store).filter((e) => !e.trashed && e.type === 'file');
}

export async function buildZipBytesFromStore(
  store: FileStoreMap,
  entryIds: string[],
  loadBlobBytes: (id: string) => Promise<Uint8Array | null>
): Promise<Uint8Array> {
  const zipTree: Zippable = {};

  const addEntry = async (entryId: string, prefixPath: string) => {
    const entry = store[entryId];
    if (!entry || entry.trashed) return;
    const relPath = prefixPath ? `${prefixPath}/${entry.name}` : entry.name;

    if (entry.type === 'folder') {
      const children = Object.values(store).filter((c) => !c.trashed && c.parentId === entry.id);
      if (children.length === 0) {
        zipTree[`${relPath}/`] = new Uint8Array(0);
      } else {
        for (const child of children) {
          await addEntry(child.id, relPath);
        }
      }
      return;
    }

    if (entry.textContent !== undefined) {
      zipTree[relPath] = strToU8(entry.textContent);
    } else if (entry.hasBlob) {
      const bytes = await loadBlobBytes(entry.id);
      zipTree[relPath] = bytes || new Uint8Array(0);
    } else {
      zipTree[relPath] = new Uint8Array(0);
    }
  };

  for (const id of entryIds) {
    await addEntry(id, '');
  }

  return zipSync(zipTree, { level: 6 });
}

interface UnpackedEntry {
  path: string;
  bytes: Uint8Array;
  isDir: boolean;
  skippedReason?: string;
}

function readU16LE(buf: Uint8Array, off: number): number {
  return buf[off] | (buf[off + 1] << 8);
}

function readU32LE(buf: Uint8Array, off: number): number {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

function isUstarTar(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 512) return false;
  return (
    bytes[257] === 0x75 && // u
    bytes[258] === 0x73 && // s
    bytes[259] === 0x74 && // t
    bytes[260] === 0x61 && // a
    bytes[261] === 0x72 // r
  );
}

function parseTarBytes(bytes: Uint8Array): UnpackedEntry[] {
  const entries: UnpackedEntry[] = [];
  let offset = 0;
  const dec = new TextDecoder('utf-8', { fatal: false });
  while (offset + 512 <= bytes.byteLength) {
    const header = bytes.subarray(offset, offset + 512);
    let empty = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        empty = false;
        break;
      }
    }
    if (empty) break;

    const rawName = dec.decode(header.subarray(0, 100)).replace(/\0.*$/, '');
    const rawPrefix = dec.decode(header.subarray(345, 500)).replace(/\0.*$/, '');
    const sizeStr = dec.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = parseInt(sizeStr || '0', 8) || 0;
    const typeFlag = String.fromCharCode(header[156] || 48);
    const fullName = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    offset += 512;

    const isDir = typeFlag === '5' || fullName.endsWith('/');
    if (fullName && typeFlag !== 'x' && typeFlag !== 'g' && typeFlag !== 'L') {
      const dataEnd = Math.min(bytes.byteLength, offset + size);
      entries.push({
        path: isDir && !fullName.endsWith('/') ? `${fullName}/` : fullName,
        bytes: isDir ? new Uint8Array(0) : bytes.subarray(offset, dataEnd),
        isDir,
      });
    }
    const padded = Math.ceil(size / 512) * 512;
    offset += padded;
  }
  return entries;
}

function findPkLocalHeaderOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.byteLength - 4, 4 * 1024 * 1024);
  for (let i = 0; i <= limit; i++) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x03 && bytes[i + 3] === 0x04) {
      return i;
    }
  }
  return -1;
}

function unpackZipPerEntryFallback(bytes: Uint8Array): UnpackedEntry[] {
  const out: UnpackedEntry[] = [];
  const decUtf8 = new TextDecoder('utf-8', { fatal: false });

  // Locate End of Central Directory (PK\x05\x06) from the back
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.byteLength - 65560);
  for (let i = bytes.byteLength - 22; i >= searchStart; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const cdSize = readU32LE(bytes, eocdOffset + 12);
    const cdOffset = readU32LE(bytes, eocdOffset + 16);
    if (cdOffset + cdSize <= bytes.byteLength) {
      let ptr = cdOffset;
      const cdEnd = cdOffset + cdSize;
      while (ptr + 46 <= cdEnd) {
        if (bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x01 || bytes[ptr + 3] !== 0x02) {
          break;
        }
        const flags = readU16LE(bytes, ptr + 8);
        const method = readU16LE(bytes, ptr + 10);
        const compSize = readU32LE(bytes, ptr + 20);
        const nameLen = readU16LE(bytes, ptr + 28);
        const extraLen = readU16LE(bytes, ptr + 30);
        const commentLen = readU16LE(bytes, ptr + 32);
        const localOff = readU32LE(bytes, ptr + 42);
        const path = decUtf8.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
        ptr += 46 + nameLen + extraLen + commentLen;

        if (!path) continue;
        const isDir = path.endsWith('/');
        if (isDir) {
          out.push({ path, bytes: new Uint8Array(0), isDir: true });
          continue;
        }
        if ((flags & 1) !== 0) {
          out.push({ path, bytes: new Uint8Array(0), isDir: false, skippedReason: 'Password-protected/encrypted entry' });
          continue;
        }
        if (
          localOff + 30 <= bytes.byteLength &&
          bytes[localOff] === 0x50 &&
          bytes[localOff + 1] === 0x4b &&
          bytes[localOff + 2] === 0x03 &&
          bytes[localOff + 3] === 0x04
        ) {
          const lNameLen = readU16LE(bytes, localOff + 26);
          const lExtraLen = readU16LE(bytes, localOff + 28);
          const dataStart = localOff + 30 + lNameLen + lExtraLen;
          const dataEnd = Math.min(bytes.byteLength, dataStart + compSize);
          const compSlice = bytes.subarray(dataStart, dataEnd);
          try {
            if (method === 0) {
              out.push({ path, bytes: compSlice, isDir: false });
            } else if (method === 8) {
              out.push({ path, bytes: inflateSync(compSlice), isDir: false });
            } else {
              out.push({
                path,
                bytes: new Uint8Array(0),
                isDir: false,
                skippedReason: `Unsupported ZIP compression method #${method}`,
              });
            }
          } catch {
            out.push({ path, bytes: new Uint8Array(0), isDir: false, skippedReason: 'Corrupt compressed stream' });
          }
        }
      }
      if (out.length > 0) return out;
    }
  }

  // Last-resort local file header walk (without data descriptor streaming)
  let ptr = Math.max(0, findPkLocalHeaderOffset(bytes));
  while (ptr + 30 <= bytes.byteLength) {
    if (bytes[ptr] !== 0x50 || bytes[ptr + 1] !== 0x4b || bytes[ptr + 2] !== 0x03 || bytes[ptr + 3] !== 0x04) {
      break;
    }
    const flags = readU16LE(bytes, ptr + 6);
    const method = readU16LE(bytes, ptr + 8);
    const compSize = readU32LE(bytes, ptr + 18);
    const nameLen = readU16LE(bytes, ptr + 26);
    const extraLen = readU16LE(bytes, ptr + 28);
    const path = decUtf8.decode(bytes.subarray(ptr + 30, ptr + 30 + nameLen));
    const dataStart = ptr + 30 + nameLen + extraLen;
    const dataEnd = Math.min(bytes.byteLength, dataStart + compSize);
    if (compSize === 0 && (flags & 8) !== 0) break;
    const compSlice = bytes.subarray(dataStart, dataEnd);
    ptr = dataEnd;
    if (!path) continue;
    const isDir = path.endsWith('/');
    if (isDir) {
      out.push({ path, bytes: new Uint8Array(0), isDir: true });
      continue;
    }
    if ((flags & 1) !== 0) {
      out.push({ path, bytes: new Uint8Array(0), isDir: false, skippedReason: 'Encrypted entry' });
      continue;
    }
    try {
      if (method === 0) out.push({ path, bytes: compSlice, isDir: false });
      else if (method === 8) out.push({ path, bytes: inflateSync(compSlice), isDir: false });
      else out.push({ path, bytes: new Uint8Array(0), isDir: false, skippedReason: `Method #${method}` });
    } catch {
      out.push({ path, bytes: new Uint8Array(0), isDir: false, skippedReason: 'Inflate failed' });
    }
  }
  return out;
}

function summarizeBinaryAsDiagnosticText(bytes: Uint8Array, label: string): string {
  const hexHead = Array.from(bytes.subarray(0, 64))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');
  let magic = 'Binary/Unknown';
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) magic = 'Windows PE Executable/DLL (MZ)';
  else if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) magic = 'Linux ELF Binary';
  else if (bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) magic = 'RAR Archive (Rar!)';
  else if (bytes[0] === 0x37 && bytes[1] === 0x7a && bytes[2] === 0xbc && bytes[3] === 0xaf) magic = '7-Zip Archive (7z)';
  else if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) magic = 'WebAssembly Module (.wasm)';
  else if (bytes[0] === 0x50 && bytes[1] === 0x4b) magic = 'PKZIP Container';
  else if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) magic = 'PDF Document';
  else if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) magic = 'PNG Image';

  const strings: string[] = [];
  const scanLen = Math.min(bytes.byteLength, 256 * 1024);
  let cur = '';
  for (let i = 0; i < scanLen; i++) {
    const b = bytes[i];
    if (b >= 32 && b <= 126) {
      cur += String.fromCharCode(b);
    } else {
      if (cur.length >= 6 && strings.length < 30 && /[a-zA-Z]{3}/.test(cur)) {
        strings.push(cur.slice(0, 120));
      }
      cur = '';
    }
  }
  if (cur.length >= 6 && strings.length < 30 && /[a-zA-Z]{3}/.test(cur)) {
    strings.push(cur.slice(0, 120));
  }

  return [
    `File: ${label}`,
    `Format: ${magic}`,
    `Size: ${bytes.byteLength} bytes`,
    `Header (Hex): ${hexHead}`,
    strings.length ? `\nExtracted Readable Strings:\n${strings.map((s) => `  • ${s}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function resilientUnpackArchive(
  rawBytes: Uint8Array,
  archiveName = ''
): { entries: UnpackedEntry[]; error?: string } {
  if (!rawBytes || rawBytes.byteLength === 0) {
    return { entries: [], error: 'Archive file khali (0 bytes) hai.' };
  }

  // 1. GZIP (.tar.gz / .tgz / .gz)
  if (rawBytes[0] === 0x1f && rawBytes[1] === 0x8b) {
    try {
      const gunzipped = gunzipSync(rawBytes);
      if (isUstarTar(gunzipped)) {
        const tarEntries = parseTarBytes(gunzipped);
        if (tarEntries.length > 0) return { entries: tarEntries };
      }
      const innerName = archiveName.replace(/\.(tgz|gz)$/i, '') || 'decompressed.bin';
      return { entries: [{ path: innerName, bytes: gunzipped, isDir: false }] };
    } catch {
      // fall through
    }
  }

  // 2. Plain USTAR .tar
  if (isUstarTar(rawBytes)) {
    const tarEntries = parseTarBytes(rawBytes);
    if (tarEntries.length > 0) return { entries: tarEntries };
  }

  // 3. Standard ZIP fast-path
  try {
    const files = unzipSync(rawBytes);
    const entries: UnpackedEntry[] = Object.entries(files).map(([path, bytes]) => ({
      path,
      bytes,
      isDir: path.endsWith('/'),
    }));
    if (entries.length > 0) return { entries };
  } catch {
    // Try SFX offset or per-entry Central Directory fallback
  }

  // 4. SFX stub prefix (PK\x03\x04 at offset > 0)
  const pkOff = findPkLocalHeaderOffset(rawBytes);
  if (pkOff > 0) {
    try {
      const files = unzipSync(rawBytes.subarray(pkOff));
      const entries: UnpackedEntry[] = Object.entries(files).map(([path, bytes]) => ({
        path,
        bytes,
        isDir: path.endsWith('/'),
      }));
      if (entries.length > 0) return { entries };
    } catch {
      // Continue to per-entry fallback
    }
  }

  // 5. Resilient per-entry PKZIP fallback (recovers valid entries even if 1 entry is encrypted/Deflate64)
  if (pkOff >= 0) {
    const recovered = unpackZipPerEntryFallback(pkOff > 0 ? rawBytes.subarray(pkOff) : rawBytes);
    if (recovered.length > 0) return { entries: recovered };
  }

  // 6. RAR / 7z / Binary wrapper renamed as .zip -> inspect headers & strings instead of failing
  const isRar = rawBytes[0] === 0x52 && rawBytes[1] === 0x61 && rawBytes[2] === 0x72 && rawBytes[3] === 0x21;
  const is7z = rawBytes[0] === 0x37 && rawBytes[1] === 0x7a && rawBytes[2] === 0xbc && rawBytes[3] === 0xaf;
  if (isRar || is7z) {
    const formatTag = isRar ? 'RAR' : '7-Zip';
    const report =
      `/* Note: "${archiveName || 'Archive'}" ek ${formatTag} container hai (standard PKZIP nahi). */\n` +
      summarizeBinaryAsDiagnosticText(rawBytes, archiveName || 'archive');
    return {
      entries: [
        {
          path: `${formatTag}_Archive_Info.txt`,
          bytes: strToU8(report),
          isDir: false,
        },
      ],
    };
  }

  return { entries: [], error: 'Archive corrupt hai ya supported ZIP/TAR/GZ format nahi hai.' };
}

export function inspectZipBytes(zipBytes: Uint8Array): {
  items: ZipItemSummary[];
  error?: string;
} {
  const unpacked = resilientUnpackArchive(zipBytes);
  if (unpacked.error) {
    return { items: [], error: unpacked.error };
  }
  const items: ZipItemSummary[] = unpacked.entries.map((entry) => ({
    path: entry.path,
    size: entry.bytes.byteLength,
    isDir: entry.isDir,
  }));
  items.sort((a, b) => a.path.localeCompare(b.path));
  return { items };
}

export function extractSingleZipEntry(
  zipBytes: Uint8Array,
  entryPath: string
): { bytes?: Uint8Array; filename: string; mime: string; error?: string } {
  const cleanTarget = entryPath.replace(/^\/+/, '');
  const baseName = cleanTarget.split('/').filter(Boolean).pop() || 'file.bin';
  const unpacked = resilientUnpackArchive(zipBytes);
  if (unpacked.error) {
    return { filename: baseName, mime: getMimeFromName(baseName), error: unpacked.error };
  }
  const matched =
    unpacked.entries.find((e) => e.path === cleanTarget) ||
    unpacked.entries.find((e) => e.path.replace(/^\/+/, '') === cleanTarget);
  if (!matched || matched.isDir) {
    return { filename: baseName, mime: getMimeFromName(baseName), error: 'Archive entry nahi mili.' };
  }
  if (matched.skippedReason) {
    return { filename: baseName, mime: getMimeFromName(baseName), error: matched.skippedReason };
  }
  return {
    bytes: matched.bytes,
    filename: baseName,
    mime: getMimeFromName(baseName),
  };
}

const MIME_TO_EXT: Record<string, string> = {
  'text/html': 'html',
  'text/plain': 'txt',
  'text/css': 'css',
  'text/csv': 'csv',
  'application/json': 'json',
  'application/javascript': 'js',
  'text/javascript': 'js',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/vnd.android.package-archive': 'apk',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

function sanitizeFilename(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
}

export function deriveDownloadFilename(
  url: string,
  contentDisposition?: string | null,
  contentType?: string | null,
  fallbackName = 'download.bin'
): string {
  if (contentDisposition) {
    const utf8Match = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i.exec(contentDisposition);
    if (utf8Match?.[1]) {
      try {
        const decoded = sanitizeFilename(decodeURIComponent(utf8Match[1].replace(/["']/g, '')));
        if (decoded) return decoded;
      } catch {
        // ignore malformed encoding
      }
    }
    const basicMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(contentDisposition);
    if (basicMatch?.[1]) {
      const cleaned = sanitizeFilename(basicMatch[1]);
      if (cleaned) return cleaned;
    }
  }

  let candidate = '';
  let fromHostname = false;
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = segments[segments.length - 1] || '';
    if (lastSeg) {
      try {
        candidate = sanitizeFilename(decodeURIComponent(lastSeg));
      } catch {
        candidate = sanitizeFilename(lastSeg);
      }
    }
    if (!candidate && parsed.hostname) {
      candidate = sanitizeFilename(parsed.hostname.replace(/^www\./, ''));
      fromHostname = true;
    }
  } catch {
    const tail = url.split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || '';
    candidate = sanitizeFilename(tail);
  }

  if (!candidate) candidate = sanitizeFilename(fallbackName) || 'download.bin';

  const hasExtension = !fromHostname && /\.[a-z0-9]{1,10}$/i.test(candidate);
  if (!hasExtension && contentType) {
    const mimeCore = contentType.split(';')[0].trim().toLowerCase();
    const ext = MIME_TO_EXT[mimeCore];
    if (ext) return `${candidate}.${ext}`;
  }

  return candidate;
}

export function extractZipBytesToStore(
  store: FileStoreMap,
  targetParentId: string,
  archiveName: string,
  zipBytes: Uint8Array,
  now = Date.now()
): {
  store: FileStoreMap;
  extractedFolderId?: string;
  extractedFolderName?: string;
  fileCount: number;
  pendingBlobs: PendingBlobWrite[];
  error?: string;
} {
  const unpacked = resilientUnpackArchive(zipBytes, archiveName);
  if (unpacked.error) {
    return {
      store,
      fileCount: 0,
      pendingBlobs: [],
      error: unpacked.error,
    };
  }

  const baseName = archiveName.replace(/\.(zip|apk|jar|cbz|vsix|xpi|whl|nupkg|appx|msix|ipa|aar|war|ear|tar\.gz|tar|gz|tgz)$/i, '') || 'Extracted';
  const rootFolderName = makeUniqueName(store, targetParentId, baseName);
  const rootRes = createFolder(store, targetParentId, rootFolderName, now);
  if (rootRes.error || !rootRes.entry) {
    return { store, fileCount: 0, pendingBlobs: [], error: rootRes.error };
  }

  let nextStore = rootRes.store;
  const folderCache: Record<string, string> = { '': rootRes.entry.id };
  const pendingBlobs: PendingBlobWrite[] = [];
  let fileCount = 0;

  const ensureDir = (segments: string[]): string => {
    let key = '';
    let curId = rootRes.entry!.id;
    for (const seg of segments) {
      if (!seg || seg === '.' || seg === '..') continue;
      const nextKey = key ? `${key}/${seg}` : seg;
      if (folderCache[nextKey]) {
        curId = folderCache[nextKey];
        key = nextKey;
        continue;
      }
      const res = createFolder(nextStore, curId, seg, now);
      if (res.entry) {
        nextStore = res.store;
        curId = res.entry.id;
        folderCache[nextKey] = curId;
      }
      key = nextKey;
    }
    return curId;
  };

  for (const item of unpacked.entries) {
    const cleanPath = item.path.replace(/^\/+/, '');
    if (!cleanPath) continue;
    const parts = cleanPath.split('/').filter(Boolean);
    if (item.isDir || cleanPath.endsWith('/')) {
      ensureDir(parts);
      continue;
    }
    const fileName = parts.pop();
    if (!fileName) continue;
    const parentId = ensureDir(parts);
    const safeName = makeUniqueName(nextStore, parentId, fileName);
    const mime = getMimeFromName(safeName);
    const id = makeId('fil');
    const bytes = item.bytes;

    if (isTextMime(mime, safeName) && bytes.byteLength < 2 * 1024 * 1024) {
      const text = strFromU8(bytes);
      nextStore = {
        ...nextStore,
        [id]: {
          id,
          name: safeName,
          type: 'file',
          parentId,
          mimeType: mime,
          size: bytes.byteLength,
          createdAt: now,
          updatedAt: now,
          textContent: text,
        },
      };
    } else {
      pendingBlobs.push({ id, bytes, mime });
      nextStore = {
        ...nextStore,
        [id]: {
          id,
          name: safeName,
          type: 'file',
          parentId,
          mimeType: mime,
          size: bytes.byteLength,
          createdAt: now,
          updatedAt: now,
          hasBlob: true,
        },
      };
    }
    fileCount++;
  }

  return {
    store: nextStore,
    extractedFolderId: rootRes.entry.id,
    extractedFolderName: rootFolderName,
    fileCount,
    pendingBlobs,
  };
}

export function buildInstalledAppFromEntry(
  entry: FileEntry,
  rawBytes?: Uint8Array,
  now = Date.now()
): { app?: InstalledApp; error?: string } {
  return buildUniversalInstalledApp(entry, rawBytes, now);
}

export interface ConvertedBundleFile {
  path: string;
  mime: string;
  isText: boolean;
  text?: string;
  dataUri?: string;
  binarySummary?: string;
  size: number;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeInlineScript(js: string): string {
  return js.replace(/<\/script>/gi, '<\\/script>');
}

export function isCodeBundleText(text?: string): boolean {
  if (!text) return false;
  return (
    text.includes('// >>> FILE:') ||
    text.includes('// >>> BINARY:') ||
    text.includes('// >>> BINARY_META:')
  );
}

export function isLikelyUtf8TextBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return true;
  if (bytes.byteLength > 2 * 1024 * 1024) return false;
  const sampleLen = Math.min(bytes.byteLength, 8192);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) {
      controlCount++;
    }
  }
  if (controlCount / sampleLen > 0.02) return false;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return !decoded.includes('\u0000');
  } catch {
    return false;
  }
}

const MAX_INLINE_TEXT_CHARS = 512 * 1024;
const MAX_INLINE_DATA_URI_BYTES = 256 * 1024;
const MAX_BUNDLE_FILES = 350;

export function extractZipFilesForConversion(
  zipBytes: Uint8Array,
  archiveName = ''
): {
  files: ConvertedBundleFile[];
  error?: string;
} {
  const unpacked = resilientUnpackArchive(zipBytes, archiveName);
  if (unpacked.error) {
    return { files: [], error: unpacked.error };
  }

  const nonDir = unpacked.entries
    .filter((e) => !e.isDir && !e.path.endsWith('/'))
    .sort((a, b) => a.path.localeCompare(b.path));

  const limited = nonDir.slice(0, MAX_BUNDLE_FILES);
  const files: ConvertedBundleFile[] = limited.map((entry) => {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const mime = getMimeFromName(cleanPath);
    if (entry.skippedReason) {
      return {
        path: cleanPath,
        mime,
        isText: true,
        text: `/* [Entry skipped: ${entry.skippedReason}] */`,
        size: entry.bytes.byteLength,
      };
    }
    const bytes = entry.bytes;
    const treatAsText =
      (isTextMime(mime, cleanPath) && bytes.byteLength < 2 * 1024 * 1024) ||
      (mime === 'application/octet-stream' && isLikelyUtf8TextBytes(bytes));
    if (treatAsText) {
      const slice =
        bytes.byteLength > MAX_INLINE_TEXT_CHARS
          ? bytes.subarray(0, MAX_INLINE_TEXT_CHARS)
          : bytes;
      let text = new TextDecoder('utf-8', { fatal: false }).decode(slice);
      if (bytes.byteLength > MAX_INLINE_TEXT_CHARS) {
        text += `\n/* ... Truncated: showing first 512 KB of ${bytes.byteLength} bytes ... */`;
      }
      return {
        path: cleanPath,
        mime: mime === 'application/octet-stream' ? 'text/plain' : mime,
        isText: true,
        text,
        size: bytes.byteLength,
      };
    }

    if (bytes.byteLength <= MAX_INLINE_DATA_URI_BYTES) {
      return {
        path: cleanPath,
        mime,
        isText: false,
        dataUri: `data:${mime};base64,${uint8ToBase64(bytes)}`,
        size: bytes.byteLength,
      };
    }

    return {
      path: cleanPath,
      mime,
      isText: false,
      binarySummary: summarizeBinaryAsDiagnosticText(bytes, cleanPath),
      size: bytes.byteLength,
    };
  });

  if (nonDir.length > MAX_BUNDLE_FILES) {
    files.push({
      path: '_ARCHIVE_SUMMARY.txt',
      mime: 'text/plain',
      isText: true,
      text: `Showing first ${MAX_BUNDLE_FILES} of ${nonDir.length} total files in ${archiveName || 'archive'}.`,
      size: 0,
    });
  }

  return { files };
}

export function convertZipBytesToCodeBundle(
  zipBytes: Uint8Array,
  archiveName: string
): {
  code?: string;
  suggestedFilename: string;
  fileCount: number;
  textCount: number;
  binaryCount: number;
  error?: string;
} {
  const baseName =
    archiveName
      .trim()
      .replace(/\.(zip|apk|jar|cbz|vsix|xpi|whl|nupkg|appx|msix|ipa|aar|war|ear|tar\.gz|tar|gz|tgz)$/i, '') ||
    'Archive';
  const suggestedFilename = `${baseName}_code.txt`;
  const extracted = extractZipFilesForConversion(zipBytes, archiveName);
  if (extracted.error) {
    return {
      suggestedFilename,
      fileCount: 0,
      textCount: 0,
      binaryCount: 0,
      error: extracted.error,
    };
  }
  if (extracted.files.length === 0) {
    return {
      suggestedFilename,
      fileCount: 0,
      textCount: 0,
      binaryCount: 0,
      error: 'Is archive mein koi file nahi mili.',
    };
  }

  let textCount = 0;
  let binaryCount = 0;
  const blocks: string[] = [
    `/* WINMOBILE CODE BUNDLE: ${archiveName} */`,
    `/* Total files: ${extracted.files.length} | Code edit karke "🌐 Code → HTML" dabao */`,
    '',
  ];

  for (const f of extracted.files) {
    if (f.isText && f.text !== undefined) {
      textCount++;
      blocks.push(`// >>> FILE: ${f.path} | ${f.mime}`);
      blocks.push(f.text.replace(/\r\n/g, '\n'));
      blocks.push('// <<< END FILE');
      blocks.push('');
    } else if (f.dataUri) {
      binaryCount++;
      blocks.push(`// >>> BINARY: ${f.path} | ${f.mime} | ${f.size}`);
      blocks.push(f.dataUri);
      blocks.push('// <<< END FILE');
      blocks.push('');
    } else if (f.binarySummary) {
      binaryCount++;
      blocks.push(`// >>> BINARY_META: ${f.path} | ${f.mime} | ${f.size}`);
      blocks.push(f.binarySummary);
      blocks.push('// <<< END FILE');
      blocks.push('');
    }
  }

  return {
    code: blocks.join('\n'),
    suggestedFilename,
    fileCount: extracted.files.length,
    textCount,
    binaryCount,
  };
}

export function parseCodeBundleToFiles(codeText: string): {
  archiveName?: string;
  files: ConvertedBundleFile[];
  error?: string;
} {
  const lines = codeText.replace(/\r\n/g, '\n').split('\n');
  const headerMatch = /WINMOBILE CODE BUNDLE:\s*(.+?)\s*\*\//.exec(lines[0] || '');
  const archiveName = headerMatch?.[1]?.trim();

  const files: ConvertedBundleFile[] = [];
  let mode: 'text' | 'binary' | 'binary_meta' | null = null;
  let curPath = '';
  let curMime = 'text/plain';
  let buffer: string[] = [];

  const flushBlock = () => {
    if (!mode || !curPath) return;
    const joined = buffer.join('\n');
    if (mode === 'text') {
      files.push({
        path: curPath,
        mime: curMime,
        isText: true,
        text: joined,
        size: joined.length,
      });
    } else if (mode === 'binary_meta') {
      files.push({
        path: curPath,
        mime: curMime,
        isText: true,
        text: joined,
        size: joined.length,
      });
    } else {
      const uri = joined.trim();
      files.push({
        path: curPath,
        mime: curMime,
        isText: false,
        dataUri: uri,
        size: uri.length,
      });
    }
    mode = null;
    curPath = '';
    buffer = [];
  };

  for (const line of lines) {
    if (!mode) {
      const fileStart = /^\/\/\s*>>>\s*FILE:\s*(.+?)(?:\s*\|\s*([^\s|]+))?\s*$/.exec(line);
      if (fileStart) {
        mode = 'text';
        curPath = fileStart[1].trim();
        curMime = fileStart[2]?.trim() || getMimeFromName(curPath);
        buffer = [];
        continue;
      }
      const binStart = /^\/\/\s*>>>\s*BINARY:\s*(.+?)(?:\s*\|\s*([^\s|]+))?(?:\s*\|\s*\d+)?\s*$/.exec(line);
      if (binStart) {
        mode = 'binary';
        curPath = binStart[1].trim();
        curMime = binStart[2]?.trim() || getMimeFromName(curPath);
        buffer = [];
        continue;
      }
      const binMetaStart = /^\/\/\s*>>>\s*BINARY_META:\s*(.+?)(?:\s*\|\s*([^\s|]+))?(?:\s*\|\s*\d+)?\s*$/.exec(line);
      if (binMetaStart) {
        mode = 'binary_meta';
        curPath = binMetaStart[1].trim();
        curMime = binMetaStart[2]?.trim() || getMimeFromName(curPath);
        buffer = [];
        continue;
      }
      continue;
    }

    if (/^\/\/\s*<<<\s*END FILE\s*$/.test(line)) {
      flushBlock();
      continue;
    }

    buffer.push(line);
  }

  // Auto-flush if user edited code without a trailing END FILE marker
  flushBlock();

  if (files.length === 0) {
    return {
      archiveName,
      files: [],
      error: 'Valid Code Bundle blocks (// >>> FILE: ... // <<< END FILE) nahi mile.',
    };
  }

  return { archiveName, files };
}

export function convertTextOrBundleToFiles(
  rawText: string,
  filename: string
): {
  archiveName?: string;
  files: ConvertedBundleFile[];
  error?: string;
} {
  if (isCodeBundleText(rawText)) {
    return parseCodeBundleToFiles(rawText);
  }
  const cleanName = filename.trim() || 'code.txt';
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { files: [], error: 'Code khali hai — pehle kuch code likhein ya ZIP convert karein.' };
  }
  return {
    archiveName: cleanName,
    files: [
      {
        path: cleanName,
        mime: getMimeFromName(cleanName),
        isText: true,
        text: rawText,
        size: rawText.length,
      },
    ],
  };
}

export function createSampleProjectZipBytes(): Uint8Array {
  const indexHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Demo Web App</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="card">
    <h1>Demo Web App</h1>
    <p>Converted from .ZIP to Code and then to standalone HTML inside WinMobile.</p>
    <button id="tapBtn" type="button">Tap Counter: <span id="cnt">0</span></button>
  </main>
  <script src="app.js"></script>
</body>
</html>`;
  const stylesCss = `body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111;color:#fff;font-family:Segoe UI,system-ui,sans-serif}
.card{background:#1d1d1d;border:2px solid #0078D7;padding:24px;max-width:340px;text-align:center}
h1{margin:0 0 8px;color:#4cc2ff}
button{margin-top:12px;background:#0078D7;color:#fff;border:none;padding:10px 18px;font-size:15px;font-weight:600;cursor:pointer}`;
  const appJs = `let count=0;const btn=document.getElementById('tapBtn');const out=document.getElementById('cnt');if(btn&&out){btn.addEventListener('click',()=>{count++;out.textContent=String(count);});}`;

  return zipSync({
    'index.html': strToU8(indexHtml),
    'styles.css': strToU8(stylesCss),
    'app.js': strToU8(appJs),
  });
}

function normalizePosixPath(path: string): string {
  const parts = path.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function resolveBundleEntry(
  entries: ConvertedBundleFile[],
  baseDir: string,
  rawRef: string
): ConvertedBundleFile | undefined {
  const cleaned = rawRef.split('?')[0].split('#')[0].trim();
  if (!cleaned || /^(https?:|data:|mailto:|tel:|javascript:)/i.test(cleaned)) {
    return undefined;
  }
  const normalizedTarget = cleaned.startsWith('/')
    ? normalizePosixPath(cleaned)
    : normalizePosixPath(baseDir ? `${baseDir}/${cleaned}` : cleaned);

  const exact = entries.find((e) => normalizePosixPath(e.path) === normalizedTarget);
  if (exact) return exact;

  const trimmed = normalizePosixPath(cleaned);
  const direct = entries.find((e) => normalizePosixPath(e.path) === trimmed);
  if (direct) return direct;

  const baseName = trimmed.split('/').pop();
  if (baseName) {
    const matches = entries.filter((e) => e.path.split('/').pop() === baseName);
    if (matches.length === 1) return matches[0];
  }
  return undefined;
}

function getEntryDataUri(entry: ConvertedBundleFile): string | undefined {
  if (entry.dataUri) return entry.dataUri;
  if (entry.isText && entry.text !== undefined) {
    if (entry.mime === 'image/svg+xml') {
      return `data:image/svg+xml;utf8,${encodeURIComponent(entry.text)}`;
    }
    return `data:${entry.mime};charset=utf-8,${encodeURIComponent(entry.text)}`;
  }
  return undefined;
}

export function buildStandaloneHtmlFromBundleFiles(
  files: ConvertedBundleFile[],
  titleName: string
): {
  html: string;
  suggestedFilename: string;
  mode: 'web-app' | 'source-viewer';
} {
  const baseName =
    titleName.replace(/(_code\.txt|\.code\.txt|\.(zip|apk|jar|cbz|txt|js|json))$/i, '') || 'Converted';
  const suggestedFilename = `${baseName}.html`;

  const htmlCandidates = files
    .filter((f) => f.isText && f.text !== undefined && /\.html?$/i.test(f.path))
    .sort((a, b) => {
      const aIdx = /(^|\/)index\.html?$/i.test(a.path) ? 0 : 1;
      const bIdx = /(^|\/)index\.html?$/i.test(b.path) ? 0 : 1;
      if (aIdx !== bIdx) return aIdx - bIdx;
      return a.path.split('/').length - b.path.split('/').length;
    });

  if (htmlCandidates.length > 0) {
    const main = htmlCandidates[0];
    const baseDir = main.path.includes('/') ? main.path.slice(0, main.path.lastIndexOf('/')) : '';
    let html = main.text || '';

    // Inline referenced CSS stylesheets
    html = html.replace(/<link\b([^>]*href=["']([^"']+)["'][^>]*)>/gi, (full, attrs, href) => {
      if (!/rel=["']?stylesheet["']?/i.test(attrs) && !/\.css(\?|#|$)/i.test(href)) {
        return full;
      }
      const match = resolveBundleEntry(files, baseDir, href);
      if (!match || !match.isText || match.text === undefined) return full;
      const cssDir = match.path.includes('/') ? match.path.slice(0, match.path.lastIndexOf('/')) : '';
      const inlinedCss = match.text.replace(/url\((["']?)([^"')]+)\1\)/gi, (uFull, q, urlRef) => {
        const asset = resolveBundleEntry(files, cssDir, urlRef);
        const uri = asset ? getEntryDataUri(asset) : undefined;
        return uri ? `url(${q}${uri}${q})` : uFull;
      });
      return `<style data-source="${escapeHtmlText(match.path)}">\n${inlinedCss}\n</style>`;
    });

    // Inline referenced local JS scripts
    html = html.replace(
      /<script\b([^>]*\bsrc=["']([^"']+)["'][^>]*)>\s*<\/script>/gi,
      (full, attrs, src) => {
        const match = resolveBundleEntry(files, baseDir, src);
        if (!match || !match.isText || match.text === undefined) return full;
        const cleanAttrs = attrs.replace(/\bsrc=["'][^"']+["']/i, '').trim();
        const attrPart = cleanAttrs ? ` ${cleanAttrs}` : '';
        return `<script${attrPart} data-source="${escapeHtmlText(match.path)}">\n${escapeInlineScript(match.text)}\n</script>`;
      }
    );

    // Inline relative asset src attributes (img/audio/video/source)
    html = html.replace(/\bsrc=(["'])([^"']+)\1/gi, (full, q, ref) => {
      const match = resolveBundleEntry(files, baseDir, ref);
      const uri = match ? getEntryDataUri(match) : undefined;
      return uri ? `src=${q}${uri}${q}` : full;
    });

    // Inline CSS url(...) inside <style> tags in the HTML itself
    html = html.replace(/url\((["']?)([^"')]+)\1\)/gi, (uFull, q, urlRef) => {
      const asset = resolveBundleEntry(files, baseDir, urlRef);
      const uri = asset ? getEntryDataUri(asset) : undefined;
      return uri ? `url(${q}${uri}${q})` : uFull;
    });

    return { html, suggestedFilename, mode: 'web-app' };
  }

  // Fallback: standalone source/media viewer HTML containing every file from the ZIP/Code bundle
  const cards = files
    .map((f, idx) => {
      const safePath = escapeHtmlText(f.path);
      const safeMime = escapeHtmlText(f.mime);
      if (f.dataUri && f.mime.startsWith('image/')) {
        return `<section class="card" data-path="${safePath.toLowerCase()}"><div class="chead"><span>🖼 ${safePath}</span><small>${safeMime}</small></div><div class="cimg"><img src="${f.dataUri}" alt="${safePath}" /></div></section>`;
      }
      if (f.isText && f.text !== undefined) {
        return `<section class="card" data-path="${safePath.toLowerCase()}"><div class="chead"><span>📄 ${safePath}</span><button type="button" onclick="copyCode(${idx})">Copy Code</button></div><pre id="code-${idx}"><code>${escapeHtmlText(f.text)}</code></pre></section>`;
      }
      return `<section class="card" data-path="${safePath.toLowerCase()}"><div class="chead"><span>📦 ${safePath}</span><small>${safeMime} · ${f.size} B</small></div>${f.dataUri ? `<div class="cbody"><a download="${safePath.split('/').pop()}" href="${f.dataUri}">⬇ Download Asset</a></div>` : ''}</section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtmlText(baseName)}</title>
<style>
  body{margin:0;padding:18px;background:#111;color:#eee;font-family:Segoe UI,system-ui,sans-serif}
  header{background:#0078D7;padding:14px 16px;border-radius:6px;margin-bottom:14px}
  header h1{margin:0;font-size:18px}
  header p{margin:4px 0 0;font-size:12px;opacity:.9}
  .filter{width:100%;box-sizing:border-box;background:#1b1b1b;color:#fff;border:1px solid #333;border-radius:4px;padding:8px 10px;margin-bottom:14px;font-size:13px}
  .card{background:#1b1b1b;border:1px solid #2e2e2e;border-radius:6px;margin-bottom:14px;overflow:hidden}
  .chead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;background:#232323;font-size:13px;font-weight:600}
  .chead button{background:#0078D7;color:#fff;border:none;border-radius:4px;padding:4px 10px;font-size:12px;cursor:pointer}
  pre{margin:0;padding:12px;overflow:auto;font-size:12px;line-height:1.5;color:#d6e9ff;background:#141414}
  .cimg,.cbody{padding:12px;background:#141414}
  .cimg img{max-width:100%;height:auto;border-radius:4px}
  a{color:#6cb6ff}
</style>
</head>
<body>
<header>
  <h1>📦 ${escapeHtmlText(baseName)}</h1>
  <p>${files.length} file(s) · Converted to standalone HTML by WinMobile</p>
</header>
<input class="filter" type="search" placeholder="Filter files by name..." oninput="filterCards(this.value)" />
${cards}
<script>
function copyCode(i){
  var el=document.getElementById('code-'+i);
  if(!el)return;
  if(navigator.clipboard)navigator.clipboard.writeText(el.innerText);
}
function filterCards(q){
  var term=(q||'').toLowerCase().trim();
  document.querySelectorAll('.card').forEach(function(c){
    var p=c.getAttribute('data-path')||'';
    c.style.display=!term||p.indexOf(term)!==-1?'block':'none';
  });
}
</script>
</body>
</html>`;

  return { html, suggestedFilename, mode: 'source-viewer' };
}

export type StorageBucketKey = 'images' | 'media' | 'docs' | 'archives' | 'apps' | 'other';

export interface StorageBucketSummary {
  key: StorageBucketKey;
  label: string;
  color: string;
  bytes: number;
  count: number;
  percent: number;
  filterCategory?: FileCategory;
}

export interface StorageBreakdown {
  totalBytes: number;
  fileCount: number;
  folderCount: number;
  trashCount: number;
  trashBytes: number;
  buckets: StorageBucketSummary[];
  largestFiles: FileEntry[];
}

export function computeStorageBreakdown(store: FileStoreMap, topN = 5): StorageBreakdown {
  const counts: Record<StorageBucketKey, { bytes: number; count: number }> = {
    images: { bytes: 0, count: 0 },
    media: { bytes: 0, count: 0 },
    docs: { bytes: 0, count: 0 },
    archives: { bytes: 0, count: 0 },
    apps: { bytes: 0, count: 0 },
    other: { bytes: 0, count: 0 },
  };

  let totalBytes = 0;
  let fileCount = 0;
  let folderCount = 0;
  let trashCount = 0;
  let trashBytes = 0;
  const nonTrashedFiles: FileEntry[] = [];

  for (const entry of Object.values(store)) {
    if (entry.trashed) {
      trashCount++;
      if (entry.type === 'file') trashBytes += entry.size || 0;
      continue;
    }
    if (entry.type === 'folder') {
      folderCount++;
      continue;
    }
    fileCount++;
    const size = entry.size || 0;
    totalBytes += size;
    nonTrashedFiles.push(entry);

    const lower = entry.name.toLowerCase();
    let key: StorageBucketKey = 'other';
    if (isArchiveName(entry.name, entry.mimeType) || lower.endsWith('.rar') || lower.endsWith('.7z') || lower.endsWith('.tar') || lower.endsWith('.gz')) {
      key = 'archives';
    } else if (isImageMime(entry.mimeType)) {
      key = 'images';
    } else if (isAudioMime(entry.mimeType) || isVideoMime(entry.mimeType)) {
      key = 'media';
    } else if (isInstallableEntry(entry)) {
      key = 'apps';
    } else if (entry.mimeType === 'application/pdf' || isTextMime(entry.mimeType, entry.name)) {
      key = 'docs';
    }
    counts[key].bytes += size;
    counts[key].count += 1;
  }

  const meta: Array<{ key: StorageBucketKey; label: string; color: string; filterCategory?: FileCategory }> = [
    { key: 'images', label: 'Photos & Images', color: '#00A4EF', filterCategory: 'images' },
    { key: 'media', label: 'Audio & Video', color: '#8E44AD', filterCategory: 'media' },
    { key: 'docs', label: 'Documents & Code', color: '#107C10', filterCategory: 'docs' },
    { key: 'archives', label: 'Archives (.zip)', color: '#D24726', filterCategory: 'archives' },
    { key: 'apps', label: 'Apps & Installers', color: '#0078D7', filterCategory: 'apps' },
    { key: 'other', label: 'Other Files', color: '#607D8B', filterCategory: 'all' },
  ];

  const buckets: StorageBucketSummary[] = meta.map((m) => {
    const b = counts[m.key];
    return {
      key: m.key,
      label: m.label,
      color: m.color,
      bytes: b.bytes,
      count: b.count,
      percent: totalBytes > 0 ? Math.round((b.bytes / totalBytes) * 100) : 0,
      filterCategory: m.filterCategory,
    };
  });

  const largestFiles = [...nonTrashedFiles]
    .sort((a, b) => (b.size || 0) - (a.size || 0) || a.name.localeCompare(b.name))
    .slice(0, topN);

  return {
    totalBytes,
    fileCount,
    folderCount,
    trashCount,
    trashBytes,
    buckets,
    largestFiles,
  };
}

export interface FileVisualBadge {
  shortCode: string;
  color: string;
  categoryLabel: string;
}

export function getFileVisualBadge(entry: FileEntry): FileVisualBadge {
  if (entry.type === 'folder') {
    return { shortCode: 'DIR', color: '#D89614', categoryLabel: 'Folder' };
  }
  const lower = entry.name.toLowerCase();
  const pkg = detectSoftwarePackageMeta(entry.name);
  if (pkg.installable && !isArchiveName(entry.name, entry.mimeType)) {
    const ext = (entry.name.split('.').pop() || pkg.platform).toUpperCase().slice(0, 4);
    const colorMap: Record<string, string> = {
      windows: '#0078D7',
      linux: '#D97706',
      android: '#107C10',
      web: '#008272',
      cross: '#5C2D91',
    };
    return {
      shortCode: ext,
      color: colorMap[pkg.platform] || '#0078D7',
      categoryLabel: `${pkg.badge} (${pkg.format})`,
    };
  }
  if (isArchiveName(entry.name, entry.mimeType)) {
    const ext = lower.endsWith('.apk') ? 'APK' : lower.endsWith('.jar') ? 'JAR' : 'ZIP';
    return { shortCode: ext, color: '#D24726', categoryLabel: 'Archive' };
  }
  if (isImageMime(entry.mimeType)) {
    return { shortCode: 'IMG', color: '#00A4EF', categoryLabel: 'Image' };
  }
  if (isAudioMime(entry.mimeType)) {
    return { shortCode: 'AUD', color: '#8E44AD', categoryLabel: 'Audio' };
  }
  if (isVideoMime(entry.mimeType)) {
    return { shortCode: 'VID', color: '#C50F1F', categoryLabel: 'Video' };
  }
  if (entry.mimeType === 'application/pdf') {
    return { shortCode: 'PDF', color: '#B4009E', categoryLabel: 'PDF Document' };
  }
  if (
    lower.endsWith('_code.txt') ||
    lower.endsWith('.code.txt') ||
    isCodeBundleText(entry.textContent)
  ) {
    return { shortCode: 'CODE', color: '#008272', categoryLabel: 'Code Bundle' };
  }
  if (/\.(html?|js|ts|tsx|jsx|css|json|py|sh)$/i.test(lower)) {
    const ext = (entry.name.split('.').pop() || 'CODE').toUpperCase().slice(0, 4);
    return { shortCode: ext, color: '#0B6A0B', categoryLabel: 'Source File' };
  }
  return { shortCode: 'TXT', color: '#4A5568', categoryLabel: 'Document' };
}
