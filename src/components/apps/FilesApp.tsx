import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FileCategory,
  FileEntry,
  FileSortBy,
  FileSortDir,
  FileStoreMap,
  FileViewMode,
} from '../../types/os';
import {
  type BrowserStorageInfo,
  MAX_STORAGE_QUOTA_BYTES,
  ROOT_ID,
  computeFolderSize,
  formatBytes,
  getBrowserStorageInfo,
  getChildren,
  getPathCrumbs,
  getTrashedEntries,
  isAudioMime,
  isImageMime,
  isPdfMime,
  isTextMime,
  isVideoMime,
  loadBrowserKv,
  requestPersistentStorage,
  saveBrowserKv,
  searchEntries,
  sortEntries,
} from '../../utils/fileSystem';
import {
  type ZipItemSummary,
  computeStorageBreakdown,
  createSampleProjectZipBytes,
  detectSoftwarePackageMeta,
  extractSingleZipEntry,
  getAllNonTrashedFiles,
  getFileVisualBadge,
  inspectZipBytes,
  isArchiveName,
  isCodeBundleText,
  isInstallableEntry,
  matchesFileCategory,
} from '../../utils/archiveAndApps';
import { AppHeader } from './StandardApps';
import { FileInspectorPanel, FileTileIcon, StorageAnalyzerView, ZipConverterStudio } from './FilesSubViews';

interface FilesAppProps {
  open: boolean;
  store: FileStoreMap;
  cwdId: string;
  onSetCwdId: (id: string) => void;
  onCreateFolder: (parentId: string, name: string) => { error?: string; id?: string };
  onCreateFile: (parentId: string, name: string) => { error?: string; entry?: FileEntry };
  onUpdateText: (id: string, text: string) => void;
  onRename: (id: string, newName: string) => { error?: string };
  onCopy: (sourceId: string, targetParentId: string) => { error?: string };
  onMove: (sourceId: string, targetParentId: string) => { error?: string };
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
  onEmptyTrash: () => void;
  onImportFiles: (parentId: string, files: FileList) => Promise<number>;
  onImportFolderFiles: (parentId: string, files: FileList) => Promise<number>;
  onImportSingleFile: (parentId: string, file: File) => Promise<FileEntry | null>;
  onLoadBlobUrl: (entry: FileEntry) => Promise<string | null>;
  onLoadRawBytes: (entry: FileEntry) => Promise<Uint8Array | null>;
  onCreateArchive: (
    parentId: string,
    entryIds: string[],
    archiveName: string
  ) => Promise<{ error?: string; entry?: FileEntry }>;
  onExtractArchive: (
    entry: FileEntry,
    targetParentId: string
  ) => Promise<{ error?: string; folderId?: string; folderName?: string; fileCount?: number }>;
  onConvertArchiveToCode: (
    entry: FileEntry
  ) => Promise<{ error?: string; entry?: FileEntry; fileCount?: number; codeText?: string }>;
  onConvertToHtml: (
    entry: FileEntry,
    overrideText?: string
  ) => Promise<{ error?: string; entry?: FileEntry; mode?: 'web-app' | 'source-viewer' }>;
  onInstallAppFromEntry: (
    entry: FileEntry
  ) => Promise<{ error?: string; appName?: string; appId?: string }>;
  onInstallAppFromDiskFile: (
    file: File
  ) => Promise<{ error?: string; appName?: string; appId?: string }>;
  onLaunchInstalledApp: (appId: string) => void;
  onDownloadEntry: (entry: FileEntry, overrideText?: string) => Promise<void>;
  onDownloadBlob: (filename: string, blob: Blob) => void;
  onSetWallpaperFromFile: (entry: FileEntry) => Promise<void>;
  onOpenHtmlInBrowser: (name: string, html: string) => void;
  onPinFolderToStart: (folder: FileEntry) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
  externalOpenFile?: FileEntry | null;
  onClearExternalOpenFile?: () => void;
}

interface DiskNode {
  name: string;
  kind: 'file' | 'directory';
  handle: FileSystemHandle;
  size?: number;
}

type ModalState =
  | { type: 'newFolder'; value: string }
  | { type: 'newFile'; value: string }
  | { type: 'rename'; entry: FileEntry; value: string }
  | { type: 'confirmDelete'; entry: FileEntry; permanent: boolean }
  | { type: 'info'; entry: FileEntry }
  | { type: 'archive'; entryIds: string[]; value: string }
  | { type: 'zipStudio'; preselectZipId?: string }
  | { type: 'phoneAccess'; reason: 'iframe' | 'unsupported' }
  | { type: 'actions'; entry: FileEntry }
  | { type: 'diskActions'; node: DiskNode }
  | null;

const STARRED_STORAGE_KEY = 'wm_files_starred_v1';

const CATEGORIES: Array<{ id: FileCategory; label: string }> = [
  { id: 'browse', label: 'Browse' },
  { id: 'all', label: 'All Files' },
  { id: 'images', label: 'Photos' },
  { id: 'media', label: 'Media' },
  { id: 'docs', label: 'Docs' },
  { id: 'archives', label: 'Archives' },
  { id: 'apps', label: 'Apps' },
];

function loadStarredIds(): string[] {
  try {
    const raw = localStorage.getItem(STARRED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const FilesApp: React.FC<FilesAppProps> = ({
  open,
  store,
  cwdId,
  onSetCwdId,
  onCreateFolder,
  onCreateFile,
  onUpdateText,
  onRename,
  onCopy,
  onMove,
  onTrash,
  onRestore,
  onDeleteForever,
  onEmptyTrash,
  onImportFiles,
  onImportFolderFiles,
  onImportSingleFile,
  onLoadBlobUrl,
  onLoadRawBytes,
  onCreateArchive,
  onExtractArchive,
  onConvertArchiveToCode,
  onConvertToHtml,
  onInstallAppFromEntry,
  onInstallAppFromDiskFile,
  onLaunchInstalledApp,
  onDownloadEntry,
  onDownloadBlob,
  onSetWallpaperFromFile,
  onOpenHtmlInBrowser,
  onPinFolderToStart,
  onBack,
  onToast,
  externalOpenFile,
  onClearExternalOpenFile,
}) => {
  const [category, setCategory] = useState<FileCategory>('browse');
  const [starredOnly, setStarredOnly] = useState(false);
  const [storageMode, setStorageMode] = useState(false);
  const [trashMode, setTrashMode] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<FileSortBy>('name');
  const [sortDir, setSortDir] = useState<FileSortDir>('asc');
  const [viewMode, setViewMode] = useState<FileViewMode>('list');

  const [navHistory, setNavHistory] = useState<string[]>([cwdId || ROOT_ID]);
  const [navIndex, setNavIndex] = useState(0);

  const [starredIds, setStarredIds] = useState<string[]>(() => loadStarredIds());
  const starredHydratedRef = useRef(false);
  const [browserStorage, setBrowserStorage] = useState<BrowserStorageInfo | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [newMenuOpen, setNewMenuOpen] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<{
    mode: 'copy' | 'cut';
    items: Array<{ id: string; name: string }>;
  } | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);

  const [openFileId, setOpenFileId] = useState<string | null>(null);
  const [editorText, setEditorText] = useState('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorWrap, setEditorWrap] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [archivePreview, setArchivePreview] = useState<{
    items: ZipItemSummary[];
    error?: string;
    loading: boolean;
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Real File System Access API mount state
  const [diskStack, setDiskStack] = useState<Array<{ name: string; handle: FileSystemDirectoryHandle }>>([]);
  const [diskItems, setDiskItems] = useState<DiskNode[]>([]);
  const [diskPreview, setDiskPreview] = useState<{
    name: string;
    file: File;
    handle: FileSystemFileHandle;
    text?: string;
    url?: string;
    mime: string;
    dirty?: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const archiveBytesRef = useRef<Uint8Array | null>(null);

  const openEntry = openFileId ? store[openFileId] : undefined;

  useEffect(() => {
    let active = true;
    void loadBrowserKv<string[]>(STARRED_STORAGE_KEY).then((saved) => {
      if (!active) return;
      starredHydratedRef.current = true;
      if (Array.isArray(saved)) {
        const clean = saved.filter((x) => typeof x === 'string');
        setStarredIds(clean);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (starredHydratedRef.current) {
      void saveBrowserKv(STARRED_STORAGE_KEY, starredIds);
    }
    try {
      localStorage.setItem(STARRED_STORAGE_KEY, JSON.stringify(starredIds));
    } catch {
      // ignore storage quota errors
    }
  }, [starredIds]);

  useEffect(() => {
    if (!open && !storageMode) return;
    let active = true;
    void getBrowserStorageInfo().then((info) => {
      if (active) setBrowserStorage(info);
    });
    return () => {
      active = false;
    };
  }, [open, storageMode, store]);

  // Keep navigation history synchronized when cwdId changes externally (e.g. pinned folder tile)
  useEffect(() => {
    setNavHistory((prev) => {
      if (prev[navIndex] === cwdId) return prev;
      const next = [...prev.slice(0, navIndex + 1), cwdId];
      setNavIndex(next.length - 1);
      return next;
    });
  }, [cwdId]);

  useEffect(() => {
    if (externalOpenFile && open) {
      openItem(externalOpenFile);
      onClearExternalOpenFile?.();
    }
  }, [externalOpenFile, open]);

  useEffect(() => {
    if (!openEntry) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setArchivePreview(null);
      archiveBytesRef.current = null;
      return;
    }

    let active = true;
    let createdUrl: string | null = null;

    if (isArchiveName(openEntry.name, openEntry.mimeType)) {
      setArchivePreview({ items: [], loading: true });
      archiveBytesRef.current = null;
      (async () => {
        const bytes = await onLoadRawBytes(openEntry);
        if (!active) return;
        if (!bytes) {
          setArchivePreview({ items: [], loading: false, error: 'Archive data read nahi ho paya.' });
          return;
        }
        archiveBytesRef.current = bytes;
        const inspected = inspectZipBytes(bytes);
        setArchivePreview({ items: inspected.items, error: inspected.error, loading: false });
      })();
    } else if (isTextMime(openEntry.mimeType, openEntry.name)) {
      setArchivePreview(null);
      archiveBytesRef.current = null;
      setEditorDirty(false);
      if (openEntry.textContent !== undefined) {
        setEditorText(openEntry.textContent);
      } else if (openEntry.hasBlob) {
        setEditorText('Loading code…');
        (async () => {
          const bytes = await onLoadRawBytes(openEntry);
          if (!active) return;
          if (!bytes) {
            setEditorText('');
            return;
          }
          const maxShow = Math.min(bytes.byteLength, 2 * 1024 * 1024);
          let txt = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, maxShow));
          if (bytes.byteLength > maxShow) {
            txt += `\n/* ... Preview truncated at 2 MB of ${formatBytes(bytes.byteLength)} ... */`;
          }
          setEditorText(txt);
        })();
      } else {
        setEditorText('');
      }
    } else {
      setArchivePreview(null);
      archiveBytesRef.current = null;
      (async () => {
        const u = await onLoadBlobUrl(openEntry);
        if (!active) {
          if (u) URL.revokeObjectURL(u);
          return;
        }
        createdUrl = u;
        setPreviewUrl(u);
      })();
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [openEntry?.id, openEntry?.size, openEntry?.updatedAt]);

  const crumbs = useMemo(() => getPathCrumbs(store, cwdId), [store, cwdId]);
  const storageBreakdown = useMemo(() => computeStorageBreakdown(store, 5), [store]);

  const rootFolders = useMemo(
    () => sortEntries(getChildren(store, ROOT_ID, false).filter((e) => e.type === 'folder'), 'name', 'asc').slice(0, 6),
    [store]
  );

  const displayedEntries = useMemo(() => {
    if (trashMode) {
      return sortEntries(getTrashedEntries(store), 'date', 'desc');
    }
    const q = searchQuery.trim().toLowerCase();
    if (starredOnly) {
      const starredSet = new Set(starredIds);
      const list = Object.values(store).filter(
        (e) => !e.trashed && starredSet.has(e.id) && (!q || e.name.toLowerCase().includes(q))
      );
      return sortEntries(list, sortBy, sortDir);
    }
    if (category !== 'browse') {
      const filtered = getAllNonTrashedFiles(store).filter(
        (e) => matchesFileCategory(e, category) && (!q || e.name.toLowerCase().includes(q))
      );
      return sortEntries(filtered, sortBy, sortDir);
    }
    if (q) {
      return sortEntries(searchEntries(store, searchQuery), sortBy, sortDir);
    }
    return sortEntries(getChildren(store, cwdId, false), sortBy, sortDir);
  }, [store, cwdId, trashMode, starredOnly, starredIds, category, searchQuery, sortBy, sortDir]);

  const inspectedEntry = useMemo(() => {
    if (inspectedId && store[inspectedId] && !store[inspectedId].trashed) {
      return store[inspectedId];
    }
    if (displayedEntries.length > 0) return displayedEntries[0];
    if (cwdId !== ROOT_ID && store[cwdId]) return store[cwdId];
    return null;
  }, [inspectedId, store, displayedEntries, cwdId]);

  const getFolderPathLabel = (parentId: string) => {
    const parts = getPathCrumbs(store, parentId).slice(1).map((c) => c.name);
    return '/' + parts.join('/');
  };

  const navigateToFolder = (folderId: string) => {
    setTrashMode(false);
    setStorageMode(false);
    setStarredOnly(false);
    setCategory('browse');
    setSearchQuery('');
    setNewMenuOpen(false);
    if (folderId === cwdId) return;
    setNavHistory((prev) => {
      const sliced = prev.slice(0, navIndex + 1);
      const next = [...sliced, folderId];
      setNavIndex(next.length - 1);
      return next;
    });
    onSetCwdId(folderId);
  };

  const handleNavBack = () => {
    if (navIndex <= 0) return;
    const nextIdx = navIndex - 1;
    const targetId = navHistory[nextIdx] || ROOT_ID;
    setNavIndex(nextIdx);
    setTrashMode(false);
    setStorageMode(false);
    setStarredOnly(false);
    setCategory('browse');
    onSetCwdId(store[targetId] || targetId === ROOT_ID ? targetId : ROOT_ID);
  };

  const handleNavForward = () => {
    if (navIndex >= navHistory.length - 1) return;
    const nextIdx = navIndex + 1;
    const targetId = navHistory[nextIdx] || ROOT_ID;
    setNavIndex(nextIdx);
    setTrashMode(false);
    setStorageMode(false);
    setStarredOnly(false);
    setCategory('browse');
    onSetCwdId(store[targetId] || targetId === ROOT_ID ? targetId : ROOT_ID);
  };

  const toggleStar = (id: string) => {
    setStarredIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      onToast(exists ? 'Starred se hataya gaya' : '★ Starred mein save hua');
      return next;
    });
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openItem = (entry: FileEntry) => {
    setNewMenuOpen(false);
    if (selectMode) {
      toggleSelection(entry.id);
      return;
    }
    if (entry.type === 'folder') {
      navigateToFolder(entry.id);
      return;
    }
    setInspectedId(entry.id);
    setOpenFileId(entry.id);
  };

  const closeViewer = () => {
    setOpenFileId(null);
    setEditorDirty(false);
    setArchivePreview(null);
  };

  const handleUp = () => {
    setNewMenuOpen(false);
    if (openFileId) {
      closeViewer();
      return;
    }
    if (diskStack.length > 0) {
      if (diskPreview) {
        if (diskPreview.url) URL.revokeObjectURL(diskPreview.url);
        setDiskPreview(null);
        return;
      }
      if (diskStack.length > 1) {
        const next = diskStack.slice(0, -1);
        setDiskStack(next);
        readDiskDirectory(next[next.length - 1].handle);
      } else {
        setDiskStack([]);
        setDiskItems([]);
      }
      return;
    }
    if (storageMode) {
      setStorageMode(false);
      return;
    }
    if (trashMode) {
      setTrashMode(false);
      return;
    }
    if (starredOnly) {
      setStarredOnly(false);
      return;
    }
    if (category !== 'browse') {
      setCategory('browse');
      return;
    }
    if (cwdId === ROOT_ID) {
      onToast('Ye root folder hai');
      return;
    }
    const parent = store[cwdId]?.parentId || ROOT_ID;
    navigateToFolder(parent);
  };

  const readDiskDirectory = async (dirHandle: FileSystemDirectoryHandle) => {
    const items: DiskNode[] = [];
    for await (const handle of (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values()) {
      let size: number | undefined;
      if (handle.kind === 'file') {
        try {
          const f = await (handle as FileSystemFileHandle).getFile();
          size = f.size;
        } catch {
          // ignore
        }
      }
      items.push({ name: handle.name, kind: handle.kind, handle, size });
    }
    items.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1));
    setDiskItems(items);
  };

  const mountRealFolder = async () => {
    setNewMenuOpen(false);
    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setModal({ type: 'phoneAccess', reason: 'unsupported' });
      return;
    }
    try {
      let handle: FileSystemDirectoryHandle;
      try {
        handle = await picker({ mode: 'readwrite' });
      } catch (permErr) {
        if (permErr instanceof Error && permErr.name === 'AbortError') throw permErr;
        if (
          permErr instanceof Error &&
          (permErr.message.toLowerCase().includes('cross origin') ||
            permErr.message.toLowerCase().includes('sub frame'))
        ) {
          throw permErr;
        }
        handle = await picker({ mode: 'read' });
      }
      setDiskStack([{ name: handle.name, handle }]);
      setDiskPreview(null);
      await readDiskDirectory(handle);
      onToast(`Mounted: ${handle.name} ✓`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setModal({ type: 'phoneAccess', reason: 'iframe' });
    }
  };

  const openDiskNode = async (node: DiskNode) => {
    if (node.kind === 'directory') {
      const dir = node.handle as FileSystemDirectoryHandle;
      setDiskStack((prev) => [...prev, { name: node.name, handle: dir }]);
      await readDiskDirectory(dir);
      return;
    }
    try {
      const fileHandle = node.handle as FileSystemFileHandle;
      const file = await fileHandle.getFile();
      const mime = file.type || 'application/octet-stream';
      if (isTextMime(mime, file.name) && file.size < 2 * 1024 * 1024) {
        const text = await file.text();
        setDiskPreview({ name: file.name, file, handle: fileHandle, text, mime, dirty: false });
      } else {
        const url = URL.createObjectURL(file);
        setDiskPreview({ name: file.name, file, handle: fileHandle, url, mime });
      }
    } catch {
      onToast('File read nahi ho payi');
    }
  };

  const saveDiskTextFile = async () => {
    if (!diskPreview || diskPreview.text === undefined) return;
    try {
      const writable = await (
        diskPreview.handle as unknown as {
          createWritable?: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
        }
      ).createWritable?.();
      if (!writable) {
        onToast('Read-only mount hai — "Save to WinMobile" use karo');
        return;
      }
      await writable.write(diskPreview.text);
      await writable.close();
      setDiskPreview((prev) => (prev ? { ...prev, dirty: false } : null));
      onToast(`💾 "${diskPreview.name}" real disk par save ho gaya`);
    } catch {
      onToast('Disk par write permission nahi mili — "Save to WinMobile" use karo');
    }
  };

  const triggerArchiveCreation = async (entryIds: string[], archiveName: string) => {
    if (entryIds.length === 0) return;
    setBusyMsg('Archive ban raha hai…');
    try {
      const res = await onCreateArchive(cwdId, entryIds, archiveName);
      if (res.error) {
        onToast(res.error);
      } else if (res.entry) {
        onToast(`🗜 "${res.entry.name}" ban gaya ✓`);
        setSelectMode(false);
        setSelectedIds([]);
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerExtractArchive = async (entry: FileEntry, targetParentId: string) => {
    setBusyMsg('Archive extract ho raha hai…');
    try {
      const res = await onExtractArchive(entry, targetParentId);
      if (res.error) {
        onToast(res.error);
      } else {
        onToast(`📂 ${res.fileCount ?? 0} file(s) "${res.folderName}" mein extract hui ✓`);
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerConvertArchiveToCode = async (entry: FileEntry) => {
    setBusyMsg('ZIP code mein convert ho raha hai…');
    try {
      const res = await onConvertArchiveToCode(entry);
      if (res.error) {
        onToast(res.error);
      } else if (res.entry) {
        onToast(`💻 "${res.entry.name}" (${res.fileCount ?? 0} files) ban gaya ✓`);
        setOpenFileId(res.entry.id);
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerConvertToHtml = async (entry: FileEntry, overrideText?: string) => {
    setBusyMsg('HTML file ban rahi hai…');
    try {
      if (openEntry && openEntry.id === entry.id && overrideText !== undefined && editorDirty) {
        onUpdateText(entry.id, overrideText);
        setEditorDirty(false);
      }
      const res = await onConvertToHtml(entry, overrideText);
      if (res.error) {
        onToast(res.error);
      } else if (res.entry) {
        onToast(`🌐 "${res.entry.name}" HTML file ban gayi ✓`);
        setOpenFileId(res.entry.id);
      }
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerInstallEntry = async (entry: FileEntry) => {
    const entryToInstall =
      openEntry && openEntry.id === entry.id && isTextMime(entry.mimeType, entry.name)
        ? { ...entry, textContent: editorText }
        : entry;
    if (openEntry && openEntry.id === entry.id && editorDirty) {
      onUpdateText(entry.id, editorText);
      setEditorDirty(false);
    }
    const res = await onInstallAppFromEntry(entryToInstall);
    if (res.error) {
      onToast(res.error);
    } else if (res.appId) {
      onToast(`📲 "${res.appName}" Start par install ho gaya ✓`);
      onLaunchInstalledApp(res.appId);
    }
  };

  const handlePaste = () => {
    if (!clipboard || clipboard.items.length === 0) return;
    let okCount = 0;
    let firstError: string | undefined;
    for (const item of clipboard.items) {
      const res =
        clipboard.mode === 'copy'
          ? onCopy(item.id, cwdId)
          : onMove(item.id, cwdId);
      if (res.error) {
        if (!firstError) firstError = res.error;
      } else {
        okCount++;
      }
    }
    if (okCount === 0 && firstError) {
      onToast(firstError);
      return;
    }
    const label = clipboard.items.length === 1 ? `"${clipboard.items[0].name}"` : `${okCount} item(s)`;
    onToast(clipboard.mode === 'copy' ? `${label} pasted ✓` : `${label} moved ✓`);
    if (clipboard.mode === 'cut') setClipboard(null);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const count = await onImportFiles(cwdId, e.dataTransfer.files);
      onToast(`${count} file(s) imported ✓`);
    }
  };

  const folderPathText =
    diskStack.length > 0
      ? 'Phone:/' + diskStack.map((d) => d.name).join('/')
      : storageMode
      ? '/Storage'
      : trashMode
      ? '/Trash'
      : starredOnly
      ? '/Starred'
      : category !== 'browse'
      ? '/' + (CATEGORIES.find((c) => c.id === category)?.label || 'All')
      : '/' + crumbs.slice(1).map((c) => c.name).join('/');

  const storagePercent = Math.min(100, Math.round((storageBreakdown.totalBytes / MAX_STORAGE_QUOTA_BYTES) * 100));
  const editorLineCount = editorText ? editorText.split('\n').length : 1;

  const renderItemActions = (en: FileEntry) => {
    const isStarred = starredIds.includes(en.id);
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
        <button
          type="button"
          className="fm-btn accent"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            setModal(null);
            openItem(en);
          }}
        >
          📂 Open
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            setModal(null);
            setInspectedId(en.id);
            setInspectorOpen(true);
          }}
        >
          ℹ Inspect
        </button>
        {isInstallableEntry(en) && (
          <button
            type="button"
            className="fm-btn accent"
            style={{ justifyContent: 'center', padding: '8px 10px', gridColumn: 'span 2' }}
            onClick={() => {
              setModal(null);
              triggerInstallEntry(en);
            }}
          >
            📲 Install App
          </button>
        )}
        {isArchiveName(en.name, en.mimeType) && (
          <>
            <button
              type="button"
              className="fm-btn accent"
              style={{ justifyContent: 'center', padding: '8px 10px' }}
              onClick={() => {
                setModal(null);
                triggerExtractArchive(en, en.parentId || cwdId);
              }}
            >
              📂 Extract
            </button>
            <button
              type="button"
              className="fm-btn accent"
              style={{ justifyContent: 'center', padding: '8px 10px' }}
              onClick={() => {
                setModal(null);
                triggerConvertArchiveToCode(en);
              }}
            >
              💻 ZIP → Code
            </button>
            <button
              type="button"
              className="fm-btn accent"
              style={{ justifyContent: 'center', padding: '8px 10px' }}
              onClick={() => {
                setModal(null);
                triggerConvertToHtml(en);
              }}
            >
              🌐 ZIP → HTML
            </button>
            <button
              type="button"
              className="fm-btn"
              style={{ justifyContent: 'center', padding: '8px 10px' }}
              onClick={() => setModal({ type: 'zipStudio', preselectZipId: en.id })}
            >
              🔄 ZIP Studio
            </button>
          </>
        )}
        {en.type === 'file' &&
          !isArchiveName(en.name, en.mimeType) &&
          (isCodeBundleText(en.textContent) || (isTextMime(en.mimeType, en.name) && !/\.html?$/i.test(en.name))) && (
            <button
              type="button"
              className="fm-btn accent"
              style={{ justifyContent: 'center', padding: '8px 10px', gridColumn: 'span 2' }}
              onClick={() => {
                setModal(null);
                triggerConvertToHtml(en);
              }}
            >
              🌐 Code → HTML
            </button>
          )}
        {en.type === 'file' && /\.html?$/i.test(en.name) && (
          <button
            type="button"
            className="fm-btn accent"
            style={{ justifyContent: 'center', padding: '8px 10px', gridColumn: 'span 2' }}
            onClick={() => {
              setModal(null);
              onOpenHtmlInBrowser(en.name, en.textContent || '');
            }}
          >
            ▶ Run HTML
          </button>
        )}
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => toggleStar(en.id)}
        >
          {isStarred ? '★ Unstar' : '☆ Star'}
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            const base = en.name.replace(/\.[^.]+$/, '') || en.name;
            setModal({ type: 'archive', entryIds: [en.id], value: `${base}.zip` });
          }}
        >
          🗜 Archive
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            setClipboard({ mode: 'copy', items: [{ id: en.id, name: en.name }] });
            setModal(null);
            onToast(`Copied "${en.name}"`);
          }}
        >
          📋 Copy
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            setClipboard({ mode: 'cut', items: [{ id: en.id, name: en.name }] });
            setModal(null);
            onToast(`Cut "${en.name}"`);
          }}
        >
          ✂ Cut
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => setModal({ type: 'rename', entry: en, value: en.name })}
        >
          ✏ Rename
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => {
            setModal(null);
            onDownloadEntry(en);
          }}
        >
          {en.type === 'folder' ? '⬇ Zip Export' : '⬇ Download'}
        </button>
        {en.type === 'file' && isImageMime(en.mimeType) && (
          <button
            type="button"
            className="fm-btn"
            style={{ justifyContent: 'center', padding: '8px 10px' }}
            onClick={() => {
              setModal(null);
              onSetWallpaperFromFile(en);
            }}
          >
            🖼 Wallpaper
          </button>
        )}
        {en.type === 'folder' && (
          <button
            type="button"
            className="fm-btn"
            style={{ justifyContent: 'center', padding: '8px 10px' }}
            onClick={() => {
              setModal(null);
              onPinFolderToStart(en);
            }}
          >
            📌 Pin Start
          </button>
        )}
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', padding: '8px 10px' }}
          onClick={() => setModal({ type: 'info', entry: en })}
        >
          ℹ Info
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{
            background: '#a12',
            borderColor: '#a12',
            justifyContent: 'center',
            padding: '8px 10px',
          }}
          onClick={() => setModal({ type: 'confirmDelete', entry: en, permanent: false })}
        >
          🗑 Delete
        </button>
      </div>
    );
  };

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-files" aria-hidden={!open}>
      <AppHeader
        title="Files"
        onBack={() => {
          if (openFileId) closeViewer();
          else onBack();
        }}
        rightSlot={
          <span
            style={{
              fontWeight: 400,
              fontSize: 11,
              opacity: 0.9,
              maxWidth: 165,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {folderPathText}
          </span>
        }
      />

      <div
        className="appbody fm-shell"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => {
          if (newMenuOpen) setNewMenuOpen(false);
        }}
      >
        {/* Hidden real file & folder pickers */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={async (e) => {
            if (e.target.files?.length) {
              const count = await onImportFiles(cwdId, e.target.files);
              onToast(`${count} file(s) imported ✓`);
              e.target.value = '';
            }
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
          multiple
          style={{ display: 'none' }}
          onChange={async (e) => {
            if (e.target.files?.length) {
              const count = await onImportFolderFiles(cwdId, e.target.files);
              onToast(`${count} folder file(s) imported ✓`);
              e.target.value = '';
            }
          }}
        />

        {isDragOver && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0,120,215,0.28)',
              border: '2px dashed #fff',
              zIndex: 40,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 15,
              pointerEvents: 'none',
            }}
          >
            Drop files here to save in WinMobile 📥
          </div>
        )}

        {busyMsg && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0,0,0,0.65)',
              zIndex: 55,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            {busyMsg}
          </div>
        )}

        {/* File Viewer / Editor / Archive Mode */}
        {openEntry ? (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div className="fm-toolbar">
              <button type="button" className="fm-btn" onClick={closeViewer}>
                ← List
              </button>
              {isArchiveName(openEntry.name, openEntry.mimeType) && (
                <>
                  <button
                    type="button"
                    className="fm-btn accent"
                    onClick={() => triggerExtractArchive(openEntry, openEntry.parentId || cwdId)}
                  >
                    📂 Extract
                  </button>
                  <button
                    type="button"
                    className="fm-btn accent"
                    onClick={() => triggerConvertArchiveToCode(openEntry)}
                  >
                    💻 ZIP → Code
                  </button>
                  <button
                    type="button"
                    className="fm-btn accent"
                    onClick={() => triggerConvertToHtml(openEntry)}
                  >
                    🌐 ZIP → HTML
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => setModal({ type: 'zipStudio', preselectZipId: openEntry.id })}
                  >
                    🔄 Studio
                  </button>
                </>
              )}
              {isInstallableEntry(openEntry) && (
                <button
                  type="button"
                  className="fm-btn accent"
                  onClick={() => triggerInstallEntry(openEntry)}
                >
                  📲 Install App
                </button>
              )}
              {isTextMime(openEntry.mimeType, openEntry.name) && (
                <>
                  <button
                    type="button"
                    className="fm-btn accent"
                    onClick={() => {
                      onUpdateText(openEntry.id, editorText);
                      setEditorDirty(false);
                      onToast(`💾 "${openEntry.name}" saved`);
                    }}
                  >
                    💾 Save{editorDirty ? '*' : ''}
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard?.writeText(editorText);
                        onToast('📋 Text copied');
                      } catch {
                        onToast('Copy failed');
                      }
                    }}
                  >
                    📋 Copy
                  </button>
                </>
              )}
              {isTextMime(openEntry.mimeType, openEntry.name) && !/\.html?$/i.test(openEntry.name) && (
                <button
                  type="button"
                  className="fm-btn accent"
                  onClick={() => triggerConvertToHtml(openEntry, editorText)}
                >
                  🌐 Code → HTML
                </button>
              )}
              {isImageMime(openEntry.mimeType) && (
                <button
                  type="button"
                  className="fm-btn accent"
                  onClick={() => onSetWallpaperFromFile(openEntry)}
                >
                  🖼 Wallpaper
                </button>
              )}
              {(openEntry.name.endsWith('.html') || openEntry.name.endsWith('.htm')) && (
                <button
                  type="button"
                  className="fm-btn accent"
                  onClick={() => onOpenHtmlInBrowser(openEntry.name, editorText)}
                >
                  ▶ Run HTML
                </button>
              )}
              <button
                type="button"
                className="fm-btn"
                onClick={() => {
                  const base = openEntry.name.replace(/\.[^.]+$/, '') || openEntry.name;
                  setModal({ type: 'archive', entryIds: [openEntry.id], value: `${base}.zip` });
                }}
              >
                🗜 Zip
              </button>
              <button
                type="button"
                className="fm-btn"
                onClick={() =>
                  onDownloadEntry(
                    openEntry,
                    isTextMime(openEntry.mimeType, openEntry.name) ? editorText : undefined
                  )
                }
              >
                ⬇ Export
              </button>
              <button
                type="button"
                className="fm-btn"
                onClick={() => setModal({ type: 'rename', entry: openEntry, value: openEntry.name })}
              >
                ✏ Rename
              </button>
              <button
                type="button"
                className="fm-btn"
                onClick={() => setModal({ type: 'info', entry: openEntry })}
              >
                ℹ Info
              </button>
              <button
                type="button"
                className="fm-btn"
                style={{ background: '#a12', borderColor: '#a12' }}
                onClick={() => setModal({ type: 'confirmDelete', entry: openEntry, permanent: false })}
              >
                🗑
              </button>
            </div>

            <div
              style={{
                padding: '6px 10px',
                background: '#1c1c1c',
                borderBottom: '1px solid #282828',
                fontSize: 11,
                display: 'flex',
                justifyContent: 'space-between',
                opacity: 0.9,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontWeight: 600 }}>{openEntry.name}</span>
              <span>
                {formatBytes(openEntry.size)} · {getFileVisualBadge(openEntry).categoryLabel}
              </span>
            </div>

            {isArchiveName(openEntry.name, openEntry.mimeType) ? (
              <div className="fm-list-scroll">
                {archivePreview?.loading ? (
                  <p style={{ opacity: 0.7, textAlign: 'center', marginTop: 24 }}>Archive khul raha hai…</p>
                ) : archivePreview?.error ? (
                  <div style={{ textAlign: 'center', padding: 20 }}>
                    <p style={{ opacity: 0.8, marginBottom: 12 }}>{archivePreview.error}</p>
                    <button type="button" className="getbtn" onClick={() => onDownloadEntry(openEntry)}>
                      ⬇ Download File
                    </button>
                  </div>
                ) : archivePreview ? (
                  <>
                    <div
                      style={{
                        background: '#192533',
                        border: '1px solid #2b4560',
                        borderRadius: 4,
                        padding: '8px 10px',
                        marginBottom: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 11,
                      }}
                    >
                      <span>
                        <b>ZIP → Code → HTML:</b> Pehle code mein badlein, edit karein, phir .html banayein
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="fm-btn accent"
                          onClick={() => triggerConvertArchiveToCode(openEntry)}
                        >
                          💻 1. ZIP → Code
                        </button>
                        <button
                          type="button"
                          className="fm-btn"
                          onClick={() => triggerConvertToHtml(openEntry)}
                        >
                          🌐 2. ZIP → HTML
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 8, fontVariantNumeric: 'tabular-nums' }}>
                      🗜 {archivePreview.items.length} entries inside archive · Total uncompressed:{' '}
                      {formatBytes(archivePreview.items.reduce((s, it) => s + it.size, 0))}
                    </div>
                    {archivePreview.items.length === 0 ? (
                      <p style={{ opacity: 0.65 }}>Empty archive</p>
                    ) : (
                      archivePreview.items.map((item) => (
                        <div key={item.path} className="fm-row" style={{ cursor: 'default' }}>
                          <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                            {item.isDir ? '🗀 ' : '📄 '}
                            {item.path}
                          </span>
                          <small style={{ fontVariantNumeric: 'tabular-nums', opacity: 0.7 }}>
                            {item.isDir ? 'Folder' : formatBytes(item.size)}
                          </small>
                          {!item.isDir && (
                            <button
                              type="button"
                              className="fm-btn"
                              aria-label={`Download ${item.path}`}
                              title={`Download ${item.path}`}
                              onClick={() => {
                                const zipBytes = archiveBytesRef.current;
                                if (!zipBytes) {
                                  onToast('Archive data ready nahi hai');
                                  return;
                                }
                                const extracted = extractSingleZipEntry(zipBytes, item.path);
                                if (extracted.error || !extracted.bytes) {
                                  onToast(extracted.error || 'Extract fail hua');
                                  return;
                                }
                                onDownloadBlob(
                                  extracted.filename,
                                  new Blob([extracted.bytes.slice().buffer], { type: extracted.mime })
                                );
                              }}
                            >
                              ⬇
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </>
                ) : null}
              </div>
            ) : isTextMime(openEntry.mimeType, openEntry.name) ? (
              <>
                <textarea
                  className="fm-editor-area"
                  aria-label={`Edit ${openEntry.name}`}
                  placeholder="File ka content yahan likho…"
                  wrap={editorWrap ? 'soft' : 'off'}
                  value={editorText}
                  onChange={(e) => {
                    setEditorText(e.target.value);
                    setEditorDirty(true);
                  }}
                />
                <div className="fm-editor-status">
                  <span>
                    Lines: <b>{editorLineCount}</b> · Chars: <b>{editorText.length}</b> ·{' '}
                    {formatBytes(editorText.length)}
                  </span>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => setEditorWrap((w) => !w)}
                  >
                    Wrap: {editorWrap ? 'ON' : 'OFF'}
                  </button>
                </div>
              </>
            ) : isImageMime(openEntry.mimeType) ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12, background: '#111', overflow: 'auto' }}>
                {previewUrl ? (
                  <img src={previewUrl} alt={openEntry.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 4 }} />
                ) : (
                  <span>Loading image…</span>
                )}
              </div>
            ) : isAudioMime(openEntry.mimeType) ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 20 }}>
                <FileTileIcon entry={openEntry} size="lg" />
                <div style={{ fontWeight: 600 }}>{openEntry.name}</div>
                {previewUrl && <audio controls src={previewUrl} style={{ width: '100%' }} />}
              </div>
            ) : isVideoMime(openEntry.mimeType) ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000', padding: 8 }}>
                {previewUrl && <video controls src={previewUrl} style={{ maxWidth: '100%', maxHeight: '100%' }} />}
              </div>
            ) : isPdfMime(openEntry.mimeType) ? (
              previewUrl ? (
                <iframe title={openEntry.name} src={previewUrl} style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }} />
              ) : (
                <div className="appbody pad">Loading PDF…</div>
              )
            ) : (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, textAlign: 'center' }}>
                <FileTileIcon entry={openEntry} size="lg" />
                <div style={{ fontWeight: 600 }}>{openEntry.name}</div>
                {isInstallableEntry(openEntry) && (
                  <div style={{ fontSize: 12, color: '#6cb6ff', fontWeight: 600 }}>
                    {detectSoftwarePackageMeta(openEntry.name).badge} · {detectSoftwarePackageMeta(openEntry.name).format}
                  </div>
                )}
                <div style={{ fontSize: 12, opacity: 0.75, fontVariantNumeric: 'tabular-nums' }}>
                  {formatBytes(openEntry.size)} · {openEntry.mimeType}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  {isInstallableEntry(openEntry) && (
                    <button type="button" className="getbtn" onClick={() => triggerInstallEntry(openEntry)}>
                      📲 Install Software
                    </button>
                  )}
                  <button type="button" className="getbtn" onClick={() => onDownloadEntry(openEntry)}>
                    ⬇ Download to Device
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : diskStack.length > 0 ? (
          /* Real Mounted Phone/PC Disk View */
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div className="fm-toolbar">
              <button type="button" className="fm-btn" onClick={handleUp}>
                ⬆ Upar
              </button>
              {diskPreview && (
                <>
                  {diskPreview.text !== undefined && (
                    <button type="button" className="fm-btn accent" onClick={saveDiskTextFile}>
                      💾 Save Disk{diskPreview.dirty ? '*' : ''}
                    </button>
                  )}
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => {
                      const blob =
                        diskPreview.text !== undefined
                          ? new Blob([diskPreview.text], { type: diskPreview.mime || 'text/plain' })
                          : diskPreview.file;
                      onDownloadBlob(diskPreview.name, blob);
                    }}
                  >
                    ⬇ Download
                  </button>
                  <button
                    type="button"
                    className="fm-btn accent"
                    onClick={async () => {
                      const saved = await onImportSingleFile(cwdId, diskPreview.file);
                      if (saved) onToast(`📥 "${saved.name}" WinMobile mein save ho gaya ✓`);
                    }}
                  >
                    📥 Save to WinMobile
                  </button>
                  {detectSoftwarePackageMeta(diskPreview.name).installable && (
                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={async () => {
                        const res = await onInstallAppFromDiskFile(diskPreview.file);
                        if (res.error) onToast(res.error);
                        else if (res.appId) {
                          onToast(`📲 "${res.appName}" installed ✓`);
                          onLaunchInstalledApp(res.appId);
                        }
                      }}
                    >
                      📲 Install App
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                className="fm-btn"
                style={{ background: '#a12', borderColor: '#a12' }}
                onClick={() => {
                  if (diskPreview?.url) URL.revokeObjectURL(diskPreview.url);
                  setDiskPreview(null);
                  setDiskStack([]);
                  setDiskItems([]);
                }}
              >
                ⏏ Unmount
              </button>
            </div>
            {diskPreview ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <div style={{ padding: '6px 10px', background: '#222', fontSize: 12, fontWeight: 600 }}>
                  {diskPreview.name}
                </div>
                {diskPreview.text !== undefined ? (
                  <textarea
                    className="fm-editor-area"
                    value={diskPreview.text}
                    onChange={(e) =>
                      setDiskPreview((prev) =>
                        prev ? { ...prev, text: e.target.value, dirty: true } : null
                      )
                    }
                  />
                ) : isImageMime(diskPreview.mime) && diskPreview.url ? (
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
                    <img src={diskPreview.url} alt={diskPreview.name} style={{ maxWidth: '100%', maxHeight: '100%' }} />
                  </div>
                ) : isAudioMime(diskPreview.mime) && diskPreview.url ? (
                  <div style={{ padding: 20, textAlign: 'center' }}>
                    <audio controls src={diskPreview.url} style={{ width: '100%' }} />
                  </div>
                ) : isVideoMime(diskPreview.mime) && diskPreview.url ? (
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000' }}>
                    <video controls src={diskPreview.url} style={{ maxWidth: '100%', maxHeight: '100%' }} />
                  </div>
                ) : (
                  <div className="appbody pad">Binary file on phone/disk ({diskPreview.mime})</div>
                )}
              </div>
            ) : (
              <div className="fm-list-scroll">
                {diskItems.length === 0 ? (
                  <p style={{ opacity: 0.6, textAlign: 'center', marginTop: 30 }}>📂 Folder khali hai</p>
                ) : (
                  diskItems.map((node) => (
                    <div key={node.name} className="fm-row" onClick={() => openDiskNode(node)}>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                          {node.kind === 'directory' ? '🗀 ' : '📄 '}
                          {node.name}
                        </b>
                        <small style={{ opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>
                          {node.kind === 'directory' ? 'Real Folder' : formatBytes(node.size || 0)}
                        </small>
                      </span>
                      <button
                        type="button"
                        className="xbtn"
                        aria-label={`Actions for ${node.name}`}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setModal({ type: 'diskActions', node });
                        }}
                      >
                        ⋯
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          /* Standard Advanced Metro File Manager */
          <>
            {/* Navigation & Address Strip */}
            <div className="fm-navstrip">
              <button
                type="button"
                className="fm-navbtn"
                aria-label="History Back"
                title="Back"
                disabled={navIndex <= 0}
                onClick={handleNavBack}
              >
                ◀
              </button>
              <button
                type="button"
                className="fm-navbtn"
                aria-label="History Forward"
                title="Forward"
                disabled={navIndex >= navHistory.length - 1}
                onClick={handleNavForward}
              >
                ▶
              </button>
              <button
                type="button"
                className="fm-navbtn"
                aria-label="Up folder"
                title="Up one level"
                onClick={handleUp}
              >
                ⬆
              </button>

              <div className="fm-crumbs" aria-label="Breadcrumb path">
                {storageMode ? (
                  <span style={{ fontSize: 11, fontWeight: 600 }}>📊 Storage Analyzer</span>
                ) : trashMode ? (
                  <span style={{ fontSize: 11, fontWeight: 600 }}>🗑 Recycle Bin</span>
                ) : starredOnly ? (
                  <span style={{ fontSize: 11, fontWeight: 600 }}>★ Starred Files</span>
                ) : category !== 'browse' ? (
                  <span style={{ fontSize: 11, fontWeight: 600 }}>
                    {CATEGORIES.find((c) => c.id === category)?.label}
                  </span>
                ) : (
                  crumbs.map((c, idx) => (
                    <React.Fragment key={c.id}>
                      {idx > 0 && <span style={{ opacity: 0.45, fontSize: 11 }}>›</span>}
                      <button
                        type="button"
                        className={`fm-crumb-btn${c.id === cwdId ? ' current' : ''}`}
                        onClick={() => navigateToFolder(c.id)}
                      >
                        {c.name}
                      </button>
                    </React.Fragment>
                  ))
                )}
              </div>

              <button
                type="button"
                className={`fm-navbtn${storageMode ? ' active' : ''}`}
                aria-label="Storage analyzer"
                aria-pressed={storageMode}
                title="Storage Analyzer"
                onClick={() => {
                  setStorageMode((v) => !v);
                  setTrashMode(false);
                  setSelectMode(false);
                }}
              >
                📊
              </button>
            </div>

            {/* Streamlined Primary Action Toolbar */}
            {!storageMode && (
              <div className="fm-toolbar">
                {!trashMode && (
                  <>
                    <div
                      className="fm-dropdown-wrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={`fm-btn${newMenuOpen ? ' accent' : ''}`}
                        aria-expanded={newMenuOpen}
                        onClick={() => setNewMenuOpen((v) => !v)}
                      >
                        + New ▾
                      </button>
                      {newMenuOpen && (
                        <div className="fm-dropdown-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              setModal({ type: 'newFolder', value: 'Naya Folder' });
                            }}
                          >
                            🗀 New Folder
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              setModal({ type: 'newFile', value: 'note.txt' });
                            }}
                          >
                            📄 Text Note (.txt)
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              setModal({ type: 'newFile', value: 'script.js' });
                            }}
                          >
                            💻 Code Script (.js)
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              setModal({ type: 'newFile', value: 'app.html' });
                            }}
                          >
                            🌐 Web Page (.html)
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              folderInputRef.current?.click();
                            }}
                          >
                            📂 Upload Folder
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="fm-dropdown-item"
                            onClick={() => {
                              setNewMenuOpen(false);
                              setModal({ type: 'zipStudio' });
                            }}
                          >
                            🔄 ZIP → Code → HTML
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={() => fileInputRef.current?.click()}
                      title="Phone ki files import karo"
                    >
                      📥 Upload
                    </button>
                    <button
                      type="button"
                      className="fm-btn"
                      onClick={mountRealFolder}
                      title="Phone ya PC ki sari files access karo"
                    >
                      📱 Phone
                    </button>
                    <button
                      type="button"
                      className="fm-btn"
                      onClick={() => setModal({ type: 'zipStudio' })}
                      title=".ZIP ko Code aur phir HTML file mein convert karo"
                    >
                      🔄 ZIP→HTML
                    </button>
                    <button
                      type="button"
                      className={`fm-btn${selectMode ? ' accent' : ''}`}
                      onClick={() => {
                        setSelectMode((v) => !v);
                        setSelectedIds([]);
                      }}
                    >
                      ☑ Select
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={`fm-btn${trashMode ? ' accent' : ''}`}
                  aria-label={`Trash (${storageBreakdown.trashCount})`}
                  title={`Trash (${storageBreakdown.trashCount})`}
                  style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}
                  onClick={() => {
                    setTrashMode((v) => !v);
                    setStorageMode(false);
                    setSelectMode(false);
                    setSelectedIds([]);
                    setSearchQuery('');
                  }}
                >
                  🗑 {storageBreakdown.trashCount}
                </button>
              </div>
            )}

            {/* Metro Pivot Category Tabs */}
            {!trashMode && !storageMode && (
              <div className="fm-pivot" role="tablist" aria-label="File categories">
                {CATEGORIES.map((cat) => {
                  const active = !starredOnly && category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`fm-pivot-tab${active ? ' active' : ''}`}
                      onClick={() => {
                        setStarredOnly(false);
                        setCategory(cat.id);
                      }}
                    >
                      {cat.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={starredOnly}
                  className={`fm-pivot-tab${starredOnly ? ' active' : ''}`}
                  onClick={() => setStarredOnly(true)}
                >
                  ★ Starred ({starredIds.filter((id) => store[id] && !store[id].trashed).length})
                </button>
              </div>
            )}

            {/* Quick Access Shortcuts Strip */}
            {!trashMode && !storageMode && !starredOnly && category === 'browse' && rootFolders.length > 0 && (
              <div className="fm-quickstrip" aria-label="Quick access folders">
                <button
                  type="button"
                  className={`fm-quickbtn${cwdId === ROOT_ID ? ' active' : ''}`}
                  onClick={() => navigateToFolder(ROOT_ID)}
                >
                  Home
                </button>
                {rootFolders.map((rf) => (
                  <button
                    key={rf.id}
                    type="button"
                    className={`fm-quickbtn${cwdId === rf.id ? ' active' : ''}`}
                    onClick={() => navigateToFolder(rf.id)}
                  >
                    {rf.name}
                  </button>
                ))}
              </div>
            )}

            {/* Multi-Select Batch Action Bar */}
            {selectMode && !trashMode && !storageMode && (
              <div
                style={{
                  background: '#192a3a',
                  borderBottom: '1px solid #2b4560',
                  padding: '6px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  fontSize: 11,
                  flexShrink: 0,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <b>{selectedIds.length}</b> selected
                </span>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => setSelectedIds(displayedEntries.map((e) => e.id))}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      const items = selectedIds
                        .map((id) => store[id])
                        .filter(Boolean)
                        .map((e) => ({ id: e.id, name: e.name }));
                      setClipboard({ mode: 'copy', items });
                      setSelectMode(false);
                      setSelectedIds([]);
                      onToast(`📋 ${items.length} item(s) copied`);
                    }}
                  >
                    📋 Copy
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      const items = selectedIds
                        .map((id) => store[id])
                        .filter(Boolean)
                        .map((e) => ({ id: e.id, name: e.name }));
                      setClipboard({ mode: 'cut', items });
                      setSelectMode(false);
                      setSelectedIds([]);
                      onToast(`✂ ${items.length} item(s) cut`);
                    }}
                  >
                    ✂ Cut
                  </button>
                  <button
                    type="button"
                    className="fm-btn accent"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      const first = store[selectedIds[0]];
                      const defName =
                        selectedIds.length === 1 && first
                          ? `${first.name.replace(/\.[^.]+$/, '') || first.name}.zip`
                          : `Archive_${new Date().toISOString().slice(0, 10)}.zip`;
                      setModal({ type: 'archive', entryIds: selectedIds, value: defName });
                    }}
                  >
                    🗜 Zip
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    disabled={selectedIds.length === 0}
                    style={{ background: '#a12', borderColor: '#a12' }}
                    onClick={() => {
                      for (const id of selectedIds) onTrash(id);
                      onToast(`${selectedIds.length} item(s) Trash mein gaye`);
                      setSelectedIds([]);
                      setSelectMode(false);
                    }}
                  >
                    🗑 Trash
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedIds([]);
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            {/* Clipboard bar */}
            {clipboard && !trashMode && !storageMode && (
              <div
                style={{
                  background: '#1c2b3a',
                  borderBottom: '1px solid #2b445d',
                  padding: '5px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  flexShrink: 0,
                }}
              >
                <span>
                  {clipboard.mode === 'copy' ? '📋 Copy:' : '✂ Cut:'}{' '}
                  <b>
                    {clipboard.items.length === 1
                      ? clipboard.items[0].name
                      : `${clipboard.items.length} items`}
                  </b>
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="fm-btn accent" onClick={handlePaste}>
                    Paste to {getFolderPathLabel(cwdId) || '/'}
                  </button>
                  <button type="button" className="fm-btn" onClick={() => setClipboard(null)}>
                    ✕
                  </button>
                </div>
              </div>
            )}

            {/* Search, Sort, View & Inspector Controls */}
            {!storageMode && (
              <div className="fm-searchbar">
                <div className="fm-searchbox">
                  <input
                    type="search"
                    aria-label="Search files"
                    placeholder="Search files…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearchQuery('')}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#aaa',
                        cursor: 'pointer',
                        fontSize: 12,
                        padding: '0 3px',
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
                <select
                  aria-label="Sort files"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as FileSortBy)}
                  style={{
                    background: '#222',
                    border: '1px solid #333',
                    borderRadius: 3,
                    color: '#fff',
                    padding: '4px 6px',
                    fontSize: 11,
                  }}
                >
                  <option value="name">Name</option>
                  <option value="size">Size</option>
                  <option value="date">Date</option>
                  <option value="type">Type</option>
                </select>
                <button
                  type="button"
                  className="fm-btn"
                  aria-label="Toggle sort direction"
                  onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                >
                  {sortDir === 'asc' ? '↑' : '↓'}
                </button>
                <button
                  type="button"
                  className="fm-btn"
                  aria-label="Toggle view mode"
                  title={viewMode === 'list' ? 'Grid view' : 'List view'}
                  onClick={() => setViewMode((m) => (m === 'list' ? 'grid' : 'list'))}
                >
                  {viewMode === 'list' ? '⊞' : '☰'}
                </button>
                {!trashMode && (
                  <button
                    type="button"
                    className={`fm-btn${inspectorOpen ? ' accent' : ''}`}
                    aria-label="Toggle inspector"
                    aria-pressed={inspectorOpen}
                    title="Inspector panel"
                    onClick={() => setInspectorOpen((v) => !v)}
                  >
                    ℹ
                  </button>
                )}
              </div>
            )}

            {trashMode && displayedEntries.length > 0 && (
              <div style={{ padding: '6px 8px', background: '#2a1818', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                <span>Trash items ({displayedEntries.length})</span>
                <button
                  type="button"
                  className="fm-btn"
                  style={{ background: '#a12', borderColor: '#a12' }}
                  onClick={() => {
                    onEmptyTrash();
                    onToast('Trash khali kar diya gaya 🗑');
                  }}
                >
                  Empty Trash
                </button>
              </div>
            )}

            {/* Main Workspace (Storage Analyzer OR List/Grid + Optional Split Inspector) */}
            <div className="fm-workspace">
              <div className="fm-mainpane">
                {storageMode ? (
                  <StorageAnalyzerView
                    breakdown={storageBreakdown}
                    browserStorage={browserStorage}
                    onRequestPersistence={async () => {
                      const granted = await requestPersistentStorage();
                      const info = await getBrowserStorageInfo();
                      setBrowserStorage(info);
                      onToast(
                        granted || info.persisted
                          ? 'Persistent Browser Storage enabled ✓'
                          : 'Browser Storage ready (OPFS + IndexedDB)'
                      );
                    }}
                    onSelectCategory={(cat) => {
                      setStorageMode(false);
                      setStarredOnly(false);
                      setTrashMode(false);
                      setCategory(cat);
                    }}
                    onOpenFile={(file) => {
                      setStorageMode(false);
                      openItem(file);
                    }}
                    onArchiveFile={(file) => {
                      const base = file.name.replace(/\.[^.]+$/, '') || file.name;
                      setModal({ type: 'archive', entryIds: [file.id], value: `${base}.zip` });
                    }}
                    onTrashFile={(file) => setModal({ type: 'confirmDelete', entry: file, permanent: false })}
                    onEmptyTrash={() => {
                      onEmptyTrash();
                      onToast('Trash khali kar diya gaya 🗑');
                    }}
                    onClose={() => setStorageMode(false)}
                  />
                ) : (
                  <div className="fm-list-scroll" id="fList">
                    {displayedEntries.length === 0 ? (
                      <p style={{ opacity: 0.6, textAlign: 'center', marginTop: 30, fontSize: 12 }}>
                        {trashMode
                          ? '🗑 Trash khali hai'
                          : starredOnly
                          ? '★ Koi starred file nahi hai — ⋯ se Star karein'
                          : searchQuery.trim()
                          ? '🔍 Koi file nahi mili'
                          : category !== 'browse'
                          ? 'Is category mein koi file nahi hai'
                          : '📂 Folder khali hai — Upload ya + New dabao'}
                      </p>
                    ) : viewMode === 'grid' && !trashMode ? (
                      <div className="fm-grid">
                        {displayedEntries.map((en) => {
                          const stats = en.type === 'folder' ? computeFolderSize(store, en.id) : null;
                          const isMenuOpen = modal?.type === 'actions' && modal.entry.id === en.id;
                          const isSel = selectedIds.includes(en.id) || (inspectorOpen && inspectedEntry?.id === en.id);
                          const isStar = starredIds.includes(en.id);
                          return (
                            <div
                              key={en.id}
                              className={`fm-card${isMenuOpen || isSel ? ' sel' : ''}`}
                              onClick={() => openItem(en)}
                            >
                              {selectMode ? (
                                <span style={{ position: 'absolute', top: 4, left: 6, fontSize: 12 }}>
                                  {selectedIds.includes(en.id) ? '☑' : '☐'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Actions for ${en.name}`}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedId(en.id);
                                    setModal({ type: 'actions', entry: en });
                                  }}
                                  style={{
                                    position: 'absolute',
                                    top: 4,
                                    right: 4,
                                    width: 24,
                                    height: 22,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    background: 'rgba(255,255,255,0.08)',
                                    border: 'none',
                                    borderRadius: 3,
                                    color: '#fff',
                                    fontSize: 14,
                                    cursor: 'pointer',
                                    zIndex: 3,
                                  }}
                                >
                                  ⋯
                                </button>
                              )}
                              <FileTileIcon entry={en} size="md" starred={isStar} />
                              <div
                                style={{
                                  fontSize: 11,
                                  fontWeight: 600,
                                  width: '100%',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {en.name}
                              </div>
                              <div style={{ fontSize: 10, opacity: 0.65, fontVariantNumeric: 'tabular-nums' }}>
                                {en.type === 'folder'
                                  ? `${stats?.count ?? 0} ${(stats?.count ?? 0) === 1 ? 'item' : 'items'}`
                                  : formatBytes(en.size)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      displayedEntries.map((en) => {
                        const stats = en.type === 'folder' ? computeFolderSize(store, en.id) : null;
                        const isMenuOpen = modal?.type === 'actions' && modal.entry.id === en.id;
                        const isSel = selectedIds.includes(en.id) || (inspectorOpen && inspectedEntry?.id === en.id);
                        const isStar = starredIds.includes(en.id);
                        return (
                          <div
                            key={en.id}
                            className={`fm-row${isSel || isMenuOpen ? ' sel' : ''}`}
                            onClick={() => (trashMode ? undefined : openItem(en))}
                          >
                            {selectMode && !trashMode && (
                              <span style={{ fontSize: 15 }}>{selectedIds.includes(en.id) ? '☑' : '☐'}</span>
                            )}
                            <FileTileIcon entry={en} size="sm" starred={isStar} />
                            <span style={{ minWidth: 0, flex: 1 }}>
                              <b
                                style={{
                                  display: 'block',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  fontSize: 12,
                                }}
                              >
                                {en.name}
                              </b>
                              <small style={{ opacity: 0.7, fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                                {en.type === 'folder'
                                  ? `Folder · ${stats?.count ?? 0} ${(stats?.count ?? 0) === 1 ? 'item' : 'items'} · ${formatBytes(stats?.bytes ?? 0)}`
                                  : `${category !== 'browse' || starredOnly || searchQuery.trim() ? `${getFolderPathLabel(en.parentId)} · ` : ''}${formatBytes(en.size)} · ${getFileVisualBadge(en).categoryLabel}`}
                              </small>
                            </span>
                            {trashMode ? (
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className="fm-btn accent"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRestore(en.id);
                                    onToast(`"${en.name}" restored ✓`);
                                  }}
                                >
                                  Restore
                                </button>
                                <button
                                  type="button"
                                  className="fm-btn"
                                  style={{ background: '#a12', borderColor: '#a12' }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setModal({ type: 'confirmDelete', entry: en, permanent: true });
                                  }}
                                >
                                  ×
                                </button>
                              </div>
                            ) : (
                              !selectMode && (
                                <button
                                  type="button"
                                  className="xbtn"
                                  aria-label={`Actions for ${en.name}`}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedId(en.id);
                                    setModal({ type: 'actions', entry: en });
                                  }}
                                >
                                  ⋯
                                </button>
                              )
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {inspectorOpen && !trashMode && !storageMode && inspectedEntry && (
                <FileInspectorPanel
                  entry={inspectedEntry}
                  store={store}
                  pathLabel={getFolderPathLabel(inspectedEntry.parentId)}
                  isStarred={starredIds.includes(inspectedEntry.id)}
                  onToggleStar={toggleStar}
                  onOpen={openItem}
                  onInstall={triggerInstallEntry}
                  onExtract={(en) => triggerExtractArchive(en, en.parentId || cwdId)}
                  onToCode={triggerConvertArchiveToCode}
                  onToHtml={(en) => triggerConvertToHtml(en)}
                  onArchive={(en) => {
                    const base = en.name.replace(/\.[^.]+$/, '') || en.name;
                    setModal({ type: 'archive', entryIds: [en.id], value: `${base}.zip` });
                  }}
                  onDownload={(en) => onDownloadEntry(en)}
                  onRename={(en) => setModal({ type: 'rename', entry: en, value: en.name })}
                  onTrash={(en) => setModal({ type: 'confirmDelete', entry: en, permanent: false })}
                  onClose={() => setInspectorOpen(false)}
                />
              )}
            </div>

            {/* Interactive Storage Quota Footer */}
            <div
              className="fm-footer"
              style={{ cursor: 'pointer' }}
              onClick={() => setStorageMode((v) => !v)}
              title="Click to open Storage Analyzer (20 GB Browser Storage)"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>
                  💾 {formatBytes(storageBreakdown.totalBytes)} / 20 GB · {storageBreakdown.fileCount} files,{' '}
                  {storageBreakdown.folderCount} folders
                </span>
                <span style={{ opacity: 0.75 }}>{storagePercent}% · Details</span>
              </div>
              <div style={{ height: 4, background: '#262626', borderRadius: 2, overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(2, storagePercent)}%`, height: '100%', background: 'var(--accent)' }} />
              </div>
            </div>
          </>
        )}

        {/* Inline Modals */}
        {modal && (
          <div
            role="dialog"
            aria-modal="true"
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(0,0,0,0.72)',
              zIndex: 50,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 10,
              overflow: 'hidden',
            }}
            onClick={() => setModal(null)}
          >
            <div
              style={{
                width: '100%',
                maxWidth: modal.type === 'zipStudio' ? 460 : 330,
                maxHeight: '100%',
                overflowY: 'auto',
                background: '#202020',
                border: '1px solid #3c3c3c',
                borderRadius: 4,
                padding: 12,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {modal.type === 'newFolder' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Naye Folder Ka Naam</div>
                  <input
                    type="text"
                    autoFocus
                    aria-label="Folder name"
                    value={modal.value}
                    onChange={(e) => setModal({ ...modal, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const res = onCreateFolder(cwdId, modal.value);
                        if (res.error) onToast(res.error);
                        else {
                          onToast('Folder ban gaya ✓');
                          setModal(null);
                        }
                      }
                    }}
                    style={{ width: '100%', background: '#141414', border: '1px solid #444', color: '#fff', padding: 8, borderRadius: 3, marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={() => {
                        const res = onCreateFolder(cwdId, modal.value);
                        if (res.error) onToast(res.error);
                        else {
                          onToast('Folder ban gaya ✓');
                          setModal(null);
                        }
                      }}
                    >
                      Create
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'newFile' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Nayi File Ka Naam</div>
                  <input
                    type="text"
                    autoFocus
                    aria-label="File name"
                    value={modal.value}
                    onChange={(e) => setModal({ ...modal, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const res = onCreateFile(cwdId, modal.value);
                        if (res.error) onToast(res.error);
                        else {
                          setModal(null);
                          if (res.entry) setOpenFileId(res.entry.id);
                        }
                      }
                    }}
                    style={{ width: '100%', background: '#141414', border: '1px solid #444', color: '#fff', padding: 8, borderRadius: 3, marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={() => {
                        const res = onCreateFile(cwdId, modal.value);
                        if (res.error) onToast(res.error);
                        else {
                          setModal(null);
                          if (res.entry) setOpenFileId(res.entry.id);
                        }
                      }}
                    >
                      Create & Open
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'archive' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>🗜 Archive (.zip) Banao</div>
                  <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 8 }}>
                    {modal.entryIds.length} item(s) ko ZIP archive mein pack kiya jayega.
                  </div>
                  <input
                    type="text"
                    autoFocus
                    aria-label="Archive name"
                    value={modal.value}
                    onChange={(e) => setModal({ ...modal, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const ids = modal.entryIds;
                        const name = modal.value;
                        setModal(null);
                        triggerArchiveCreation(ids, name);
                      }
                    }}
                    style={{ width: '100%', background: '#141414', border: '1px solid #444', color: '#fff', padding: 8, borderRadius: 3, marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={() => {
                        const ids = modal.entryIds;
                        const name = modal.value;
                        setModal(null);
                        triggerArchiveCreation(ids, name);
                      }}
                    >
                      Create ZIP
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'phoneAccess' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>📱 Phone Ki Sari Files Dekho</div>
                  <p style={{ fontSize: 12, opacity: 0.85, lineHeight: 1.5, marginBottom: 12 }}>
                    {modal.reason === 'iframe'
                      ? 'Embedded preview frame mein direct live disk mount blocked hota hai. Neeche se apna poora phone folder ya files select karke WinMobile mein browse, archive aur app install kar sakte hain:'
                      : 'Aapke browser mein direct mount supported nahi hai. Neeche se apna poora phone folder ya sari files select karein:'}
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                    <button
                      type="button"
                      className="fm-btn accent"
                      style={{ justifyContent: 'center', padding: '8px 12px' }}
                      onClick={() => {
                        setModal(null);
                        folderInputRef.current?.click();
                      }}
                    >
                      📂 Select Poora Phone Folder
                    </button>
                    <button
                      type="button"
                      className="fm-btn"
                      style={{ justifyContent: 'center', padding: '8px 12px' }}
                      onClick={() => {
                        setModal(null);
                        fileInputRef.current?.click();
                      }}
                    >
                      📥 Select Any Phone Files
                    </button>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Close
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'rename' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Rename Item</div>
                  <input
                    type="text"
                    autoFocus
                    aria-label="New name"
                    value={modal.value}
                    onChange={(e) => setModal({ ...modal, value: e.target.value })}
                    style={{ width: '100%', background: '#141414', border: '1px solid #444', color: '#fff', padding: 8, borderRadius: 3, marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fm-btn accent"
                      onClick={() => {
                        const res = onRename(modal.entry.id, modal.value);
                        if (res.error) onToast(res.error);
                        else {
                          onToast('Rename ho gaya ✓');
                          setModal(null);
                        }
                      }}
                    >
                      Save
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'confirmDelete' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>
                    {modal.permanent ? 'Permanent Delete?' : 'Move to Trash?'}
                  </div>
                  <p style={{ fontSize: 12, opacity: 0.85, marginBottom: 12 }}>
                    "{modal.entry.name}" {modal.permanent ? 'hamesha ke liye delete ho jayega.' : 'Trash mein chala jayega.'}
                  </p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fm-btn"
                      style={{ background: '#a12', borderColor: '#a12' }}
                      onClick={() => {
                        if (modal.permanent) {
                          onDeleteForever(modal.entry.id);
                          onToast('Deleted permanently 🗑');
                        } else {
                          if (openFileId === modal.entry.id) closeViewer();
                          onTrash(modal.entry.id);
                          onToast('Moved to Trash 🗑');
                        }
                        setModal(null);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}

              {modal.type === 'actions' && (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8 }}>
                    <FileTileIcon entry={modal.entry} size="sm" starred={starredIds.includes(modal.entry.id)} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {modal.entry.name}
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>
                        {modal.entry.type === 'folder'
                          ? `${computeFolderSize(store, modal.entry.id).count} items`
                          : formatBytes(modal.entry.size)}
                      </div>
                    </div>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      ✕
                    </button>
                  </div>
                  {renderItemActions(modal.entry)}
                </>
              )}

              {modal.type === 'diskActions' && (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {modal.node.kind === 'directory' ? '🗀 ' : '📄 '}
                        {modal.node.name}
                      </div>
                      <div style={{ fontSize: 11, opacity: 0.7 }}>
                        {modal.node.kind === 'directory' ? 'Real Folder' : formatBytes(modal.node.size || 0)}
                      </div>
                    </div>
                    <button type="button" className="fm-btn" onClick={() => setModal(null)}>
                      ✕
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <button
                      type="button"
                      className="fm-btn accent"
                      style={{ justifyContent: 'center', padding: '8px 10px' }}
                      onClick={() => {
                        const target = modal.node;
                        setModal(null);
                        openDiskNode(target);
                      }}
                    >
                      📂 Open
                    </button>
                    {modal.node.kind === 'file' && (
                      <>
                        <button
                          type="button"
                          className="fm-btn"
                          style={{ justifyContent: 'center', padding: '8px 10px' }}
                          onClick={async () => {
                            const target = modal.node;
                            setModal(null);
                            const file = await (target.handle as FileSystemFileHandle).getFile();
                            onDownloadBlob(file.name, file);
                          }}
                        >
                          ⬇ Download
                        </button>
                        <button
                          type="button"
                          className="fm-btn"
                          style={{ justifyContent: 'center', padding: '8px 10px' }}
                          onClick={async () => {
                            const target = modal.node;
                            setModal(null);
                            const file = await (target.handle as FileSystemFileHandle).getFile();
                            const saved = await onImportSingleFile(cwdId, file);
                            if (saved) onToast(`📥 "${saved.name}" WinMobile mein save ho gaya ✓`);
                          }}
                        >
                          📥 Save to WinMobile
                        </button>
                      </>
                    )}
                    {modal.node.kind === 'file' && isArchiveName(modal.node.name) && (
                      <>
                        <button
                          type="button"
                          className="fm-btn accent"
                          style={{ justifyContent: 'center', padding: '8px 10px' }}
                          onClick={async () => {
                            const target = modal.node;
                            setModal(null);
                            const file = await (target.handle as FileSystemFileHandle).getFile();
                            const saved = await onImportSingleFile(cwdId, file);
                            if (saved) await triggerConvertArchiveToCode(saved);
                          }}
                        >
                          💻 ZIP → Code
                        </button>
                        <button
                          type="button"
                          className="fm-btn accent"
                          style={{ justifyContent: 'center', padding: '8px 10px' }}
                          onClick={async () => {
                            const target = modal.node;
                            setModal(null);
                            const file = await (target.handle as FileSystemFileHandle).getFile();
                            const saved = await onImportSingleFile(cwdId, file);
                            if (saved) await triggerConvertToHtml(saved);
                          }}
                        >
                          🌐 ZIP → HTML
                        </button>
                      </>
                    )}
                    {modal.node.kind === 'file' && detectSoftwarePackageMeta(modal.node.name).installable && (
                      <button
                        type="button"
                        className="fm-btn accent"
                        style={{ justifyContent: 'center', padding: '8px 10px' }}
                        onClick={async () => {
                          const target = modal.node;
                          setModal(null);
                          const file = await (target.handle as FileSystemFileHandle).getFile();
                          const res = await onInstallAppFromDiskFile(file);
                          if (res.error) onToast(res.error);
                          else if (res.appId) {
                            onToast(`📲 "${res.appName}" installed ✓`);
                            onLaunchInstalledApp(res.appId);
                          }
                        }}
                      >
                        📲 Install App
                      </button>
                    )}
                  </div>
                </>
              )}

              {modal.type === 'zipStudio' && (
                <ZipConverterStudio
                  zipEntries={getAllNonTrashedFiles(store).filter((f) => matchesFileCategory(f, 'archives'))}
                  initialZipId={modal.preselectZipId}
                  onImportZipFile={(file) => onImportSingleFile(cwdId, file)}
                  onCreateSampleZip={async () => {
                    const bytes = createSampleProjectZipBytes();
                    const sampleFile = new File([bytes.slice().buffer], 'DemoWebApp.zip', {
                      type: 'application/zip',
                    });
                    return await onImportSingleFile(cwdId, sampleFile);
                  }}
                  onConvertZipToCode={onConvertArchiveToCode}
                  onConvertToHtml={onConvertToHtml}
                  onOpenEntryInEditor={(entry) => setOpenFileId(entry.id)}
                  onRunHtml={onOpenHtmlInBrowser}
                  onDownloadEntry={onDownloadEntry}
                  onToast={onToast}
                  onClose={() => setModal(null)}
                />
              )}

              {modal.type === 'info' && (
                <>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Properties</div>
                  <div style={{ fontSize: 12, lineHeight: 1.7, opacity: 0.9, marginBottom: 12, fontVariantNumeric: 'tabular-nums' }}>
                    <div><b>Name:</b> {modal.entry.name}</div>
                    <div><b>Type:</b> {modal.entry.type === 'folder' ? 'Folder' : modal.entry.mimeType}</div>
                    <div>
                      <b>Size:</b>{' '}
                      {modal.entry.type === 'folder'
                        ? `${computeFolderSize(store, modal.entry.id).count} items (${formatBytes(computeFolderSize(store, modal.entry.id).bytes)})`
                        : formatBytes(modal.entry.size)}
                    </div>
                    <div><b>Modified:</b> {new Date(modal.entry.updatedAt).toLocaleString('en-IN')}</div>
                    <div><b>Created:</b> {new Date(modal.entry.createdAt).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="fm-btn accent" onClick={() => setModal(null)}>
                      OK
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
