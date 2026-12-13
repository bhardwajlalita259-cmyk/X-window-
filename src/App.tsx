import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { TileGrid } from './components/TileGrid';
import { BrowserApp } from './components/apps/BrowserApp';
import { FilesApp } from './components/apps/FilesApp';
import { PerformanceApp } from './components/apps/PerformanceApp';
import { SettingsApp } from './components/apps/SettingsApp';
import {
  AppRunnerApp,
  CalcApp,
  ClockApp,
  NotesApp,
  PhotosApp,
  RecentsApp,
  WeatherApp,
} from './components/apps/StandardApps';
import type {
  AppId,
  BatteryState,
  DeviceProfile,
  FileEntry,
  FileStoreMap,
  InstalledApp,
  TileConfig,
  WeatherData,
} from './types/os';
import {
  buildInstalledAppFromEntry,
  buildZipBytesFromStore,
  deriveDownloadFilename,
  extractZipBytesToStore,
} from './utils/archiveAndApps';
import {
  DEFAULT_WEATHER,
  fetchLiveWeather,
  formatBatteryDisplay,
  formatClockTime,
} from './utils/systemInfo';
import {
  MAX_STORAGE_QUOTA_BYTES,
  ROOT_ID,
  canStoreAdditionalBytes,
  clearAllFileBlobs,
  cloneFileBlobs,
  computeTotalStorage,
  copyEntrySubtree,
  createFolder,
  createInitialStore,
  createTextFile,
  deleteEntryForever,
  deleteFileBlobs,
  formatBytes,
  getMimeFromName,
  isImageMime,
  isTextMime,
  loadAllBrowserKv,
  loadFileBlob,
  loadFileStore,
  makeId,
  makeUniqueName,
  moveEntry,
  renameEntry,
  restoreEntry,
  saveBrowserKv,
  saveFileBlob,
  saveFileStore,
  trashEntry,
  updateFileText,
} from './utils/fileSystem';
import {
  ACCENTS,
  DEFAULT_PROFILE,
  DEFAULT_TILES,
  PRESETS,
  clampProfile,
  cycleTileSize,
  getAnimDuration,
  parseBackupConfig,
  reorderTiles,
  serializeBackupConfig,
} from './utils/optimizer';

function loadInitialProfile(): DeviceProfile {
  try {
    const raw = localStorage.getItem('winprofile');
    if (raw) {
      const parsed = clampProfile(JSON.parse(raw));
      if (parsed.full === null) {
        parsed.full = window.innerWidth < 600;
        if (parsed.full) parsed.name = 'My phone';
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  const full = typeof window !== 'undefined' && window.innerWidth < 600;
  return {
    ...DEFAULT_PROFILE,
    full,
    name: full ? 'My phone' : 'Classic WinMobile',
  };
}

function loadInitialTiles(): TileConfig[] {
  try {
    const raw = localStorage.getItem('wintiles_v2');
    if (raw) {
      const parsed = JSON.parse(raw) as TileConfig[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const filtered = parsed.filter((t) => (t.appId as string) !== 'store' && t.id !== 'store');
        if (filtered.length > 0) return filtered;
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_TILES;
}

function loadInitialInstalledApps(): InstalledApp[] {
  try {
    const raw = localStorage.getItem('winapps_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as InstalledApp[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export default function App() {
  const [profile, setProfile] = useState<DeviceProfile>(loadInitialProfile);
  const [accent, setAccentState] = useState<string>(() => {
    try {
      return localStorage.getItem('accent') || '#0078D7';
    } catch {
      return '#0078D7';
    }
  });
  const [tiles, setTiles] = useState<TileConfig[]>(loadInitialTiles);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>(loadInitialInstalledApps);
  const [activeInstalledAppId, setActiveInstalledAppId] = useState<string | null>(null);
  const [mouseOn, setMouseOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mouse') !== '0';
    } catch {
      return true;
    }
  });

  const [surfaceMode, setSurfaceMode] = useState<'landing' | 'desktop'>('landing');
  const [curApp, setCurApp] = useState<AppId | null>(null);
  const [windowMinimized, setWindowMinimized] = useState(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [recents, setRecents] = useState<AppId[]>([]);
  const [arranging, setArranging] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [pendingBrowser, setPendingBrowser] = useState<{
    url: string;
    htmlContent?: string;
    key: number;
  } | null>(null);

  // Clock, real battery, live weather
  const [now, setNow] = useState(() => new Date());
  const [battery, setBattery] = useState<BatteryState>({
    level: 100,
    charging: false,
    supported: false,
  });
  const [weather, setWeather] = useState<WeatherData>(() => {
    try {
      const saved = localStorage.getItem('winweather');
      if (saved) return JSON.parse(saved) as WeatherData;
    } catch {
      // ignore
    }
    return DEFAULT_WEATHER;
  });
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Toast
  const [toastMsg, setToastMsg] = useState('');
  const [toastShow, setToastShow] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastShow(false), 1800);
  }, []);

  // File Manager state (persisted in IndexedDB)
  const [fileStore, setFileStore] = useState<FileStoreMap>({});
  const fileStoreRef = useRef<FileStoreMap>({});
  const [cwdId, setCwdId] = useState<string>(ROOT_ID);
  const [externalOpenFile, setExternalOpenFile] = useState<FileEntry | null>(null);
  const fsLoadedRef = useRef(false);
  const kvLoadedRef = useRef(false);
  const pendingBlobClonesRef = useRef<Record<string, Promise<void>>>({});

  useEffect(() => {
    let active = true;
    loadFileStore().then((loaded) => {
      if (!active) return;
      fsLoadedRef.current = true;
      fileStoreRef.current = loaded;
      setFileStore(loaded);
    });
    loadAllBrowserKv().then((kv) => {
      if (!active) return;
      if (kv['winprofile'] && typeof kv['winprofile'] === 'object') {
        const parsed = clampProfile(kv['winprofile'] as Partial<DeviceProfile>);
        if (parsed.full === null) {
          parsed.full = window.innerWidth < 600;
          if (parsed.full) parsed.name = 'My phone';
        }
        setProfile(parsed);
      }
      if (typeof kv['accent'] === 'string' && kv['accent']) {
        setAccentState(kv['accent']);
      }
      if (Array.isArray(kv['wintiles_v2']) && kv['wintiles_v2'].length > 0) {
        const filtered = (kv['wintiles_v2'] as TileConfig[]).filter(
          (t) => (t.appId as string) !== 'store' && t.id !== 'store'
        );
        if (filtered.length > 0) setTiles(filtered);
      }
      if (Array.isArray(kv['winapps_v1'])) {
        setInstalledApps(kv['winapps_v1'] as InstalledApp[]);
      }
      if (kv['winweather'] && typeof kv['winweather'] === 'object') {
        setWeather(kv['winweather'] as WeatherData);
      }
      if (kv['mouse'] === '0' || kv['mouse'] === '1') {
        setMouseOn(kv['mouse'] !== '0');
      }
      kvLoadedRef.current = true;
    });
    return () => {
      active = false;
    };
  }, []);

  const commitFileStore = useCallback((next: FileStoreMap) => {
    fileStoreRef.current = next;
    setFileStore(next);
    if (fsLoadedRef.current) {
      saveFileStore(next);
    }
  }, []);

  const updateFileStore = useCallback((updater: (prev: FileStoreMap) => FileStoreMap) => {
    const next = updater(fileStoreRef.current);
    commitFileStore(next);
  }, [commitFileStore]);

  const loadBlobSafe = useCallback(async (id: string): Promise<Blob | undefined> => {
    const pending = pendingBlobClonesRef.current[id];
    if (pending) await pending;
    return loadFileBlob(id);
  }, []);

  const triggerBlobDownload = useCallback(
    (filename: string, blob: Blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      toast(`⬇ Downloading ${filename}`);
    },
    [toast]
  );

  // Apply CSS custom properties for DeviceProfile + Accent
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--accent', accent);
    try {
      localStorage.setItem('accent', accent);
    } catch {
      // ignore
    }
    if (kvLoadedRef.current) void saveBrowserKv('accent', accent);
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--pw', `${profile.w}px`);
    root.setProperty('--ph', `${profile.h}px`);
    root.setProperty('--pr', `${profile.radius}px`);
    root.setProperty('--pb', `${profile.bezel}px`);
    root.setProperty('--sbh', profile.status ? '28px' : '0px');
    root.setProperty('--nbh', profile.nav ? '46px' : '0px');
    root.setProperty('--cols', String(profile.cols));
    root.setProperty('--ui', String(profile.ui / 100));
    root.setProperty('--tgap', `${profile.tileGap}px`);
    root.setProperty('--tradius', `${profile.tileRadius}px`);
    root.setProperty('--bp', profile.full ? '0px' : '12px');
    root.setProperty('--wall', profile.wall);
    root.setProperty('--anim', getAnimDuration(profile.animSpeed, profile.batterySaver));
    try {
      localStorage.setItem('winprofile', JSON.stringify(profile));
    } catch {
      // ignore
    }
    if (kvLoadedRef.current) void saveBrowserKv('winprofile', profile);
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem('wintiles_v2', JSON.stringify(tiles));
    } catch {
      // ignore
    }
    if (kvLoadedRef.current) void saveBrowserKv('wintiles_v2', tiles);
  }, [tiles]);

  useEffect(() => {
    try {
      localStorage.setItem('winapps_v1', JSON.stringify(installedApps));
    } catch {
      // ignore localStorage 5MB overflow — full apps are saved in IndexedDB kv store
    }
    if (kvLoadedRef.current) void saveBrowserKv('winapps_v1', installedApps);
  }, [installedApps]);

  // Accurate aligned clock ticker (syncs to exact second/minute boundary)
  useEffect(() => {
    let timerId = 0;
    const scheduleNext = () => {
      const ms = Date.now();
      const delay =
        profile.liveClockSeconds && !profile.batterySaver
          ? 1000 - (ms % 1000)
          : 60000 - (ms % 60000);
      timerId = window.setTimeout(() => {
        setNow(new Date());
        scheduleNext();
      }, delay);
    };
    setNow(new Date());
    scheduleNext();
    return () => clearTimeout(timerId);
  }, [profile.liveClockSeconds, profile.batterySaver]);

  // Real Battery Status API
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (ev: string, fn: () => void) => void;
        removeEventListener: (ev: string, fn: () => void) => void;
      }>;
    };
    if (!nav.getBattery) return;
    let mounted = true;
    let manager: Awaited<ReturnType<NonNullable<typeof nav.getBattery>>> | null = null;
    const sync = () => {
      if (!mounted || !manager) return;
      setBattery({
        level: Math.round(manager.level * 100),
        charging: manager.charging,
        supported: true,
      });
    };
    nav
      .getBattery()
      .then((bat) => {
        if (!mounted) return;
        manager = bat;
        sync();
        bat.addEventListener('levelchange', sync);
        bat.addEventListener('chargingchange', sync);
      })
      .catch(() => {
        // ignore if unsupported
      });
    return () => {
      mounted = false;
      if (manager) {
        manager.removeEventListener('levelchange', sync);
        manager.removeEventListener('chargingchange', sync);
      }
    };
  }, []);

  // Live Weather fetcher
  const loadWeatherForCoords = useCallback(
    async (lat: number, lon: number, city: string, region: string, showFeedback = false) => {
      setWeatherLoading(true);
      try {
        const fresh = await fetchLiveWeather(lat, lon, city, region);
        setWeather(fresh);
        try {
          localStorage.setItem('winweather', JSON.stringify(fresh));
        } catch {
          // ignore
        }
        if (kvLoadedRef.current) void saveBrowserKv('winweather', fresh);
        if (showFeedback) toast(`Weather updated: ${fresh.city} ${fresh.temp}°C ${fresh.icon}`);
      } catch {
        if (showFeedback) toast('Weather fetch nahi ho paya (offline)');
      } finally {
        setWeatherLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    loadWeatherForCoords(weather.lat, weather.lon, weather.city, weather.region, false);
    if (profile.batterySaver) return;
    const wt = window.setInterval(() => {
      loadWeatherForCoords(weather.lat, weather.lon, weather.city, weather.region, false);
    }, 10 * 60 * 1000);
    return () => clearInterval(wt);
  }, [weather.lat, weather.lon, weather.city, weather.region, profile.batterySaver, loadWeatherForCoords]);

  const handleUseGpsWeather = () => {
    if (!navigator.geolocation) {
      toast('GPS available nahi hai');
      return;
    }
    setWeatherLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        loadWeatherForCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          'My Location',
          '',
          true
        );
      },
      () => {
        setWeatherLoading(false);
        toast('Location permission nahi mili');
      },
      { timeout: 8000 }
    );
  };

  // Clock strings
  const clockShort = formatClockTime(now, profile.clock24Hour, false);
  const clockFull = formatClockTime(
    now,
    profile.clock24Hour,
    profile.liveClockSeconds && !profile.batterySaver
  );
  const clockDateShort = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const clockDateLong = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  // App navigation
  const openApp = useCallback((id: AppId) => {
    setCurApp(id);
    setWindowMinimized(false);
    setStartMenuOpen(false);
    if (id !== 'recents' && id !== 'emulator') {
      setRecents((prev) => [id, ...prev.filter((x) => x !== id)]);
    }
  }, []);

  const closeApp = useCallback(() => {
    setCurApp(null);
    setWindowMinimized(false);
  }, []);

  const goStart = useCallback(() => {
    if (arranging) setArranging(false);
    if (curApp === 'emulator') {
      setCurApp('settings');
      setWindowMinimized(false);
      return;
    }
    setStartMenuOpen((prev) => !prev);
  }, [arranging, curApp]);

  const handleLaunchDesktop = useCallback(
    (initialApp: AppId = 'files') => {
      setSurfaceMode('desktop');
      setStartMenuOpen(false);
      openApp(initialApp);
    },
    [openApp]
  );

  const handleExitDesktop = useCallback(() => {
    setStartMenuOpen(false);
    setArranging(false);
    setWindowMinimized(false);
    setCurApp(null);
    setSurfaceMode('landing');
  }, []);

  const handleTaskbarAppClick = useCallback(
    (id: AppId) => {
      if (curApp === id && !windowMinimized) {
        setWindowMinimized(true);
        setStartMenuOpen(false);
        return;
      }
      openApp(id);
    },
    [curApp, windowMinimized, openApp]
  );

  // Virtual Mouse Cursor & Touchpad logic
  const screenRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<SVGSVGElement>(null);
  const [finePointer, setFinePointer] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer:fine)').matches : true
  );
  const [pointerInside, setPointerInside] = useState(false);
  const [typing, setTyping] = useState(false);
  const cursorPosRef = useRef({ x: 150, y: 300 });
  const cursorPressedRef = useRef(false);
  const gestureRef = useRef({ x: 0, y: 0, t: 0, moved: 0, maxN: 0 });

  useEffect(() => {
    const mq = window.matchMedia('(pointer:fine)');
    const onChange = () => setFinePointer(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const applyCursorTransform = useCallback(
    (cx: number, cy: number) => {
      const cur = cursorRef.current;
      if (!cur) return;
      const baseScale = profile.cursorScale / 100;
      const pressScale = cursorPressedRef.current ? 0.88 : 1;
      cur.style.transform = `translate(${cx - 2}px, ${cy - 2}px) scale(${baseScale * pressScale})`;
    },
    [profile.cursorScale]
  );

  const setCursorPos = useCallback(
    (x: number, y: number) => {
      const sc = screenRef.current;
      if (!sc) return;
      const cx = Math.max(0, Math.min(Math.max(0, sc.clientWidth - 2), x));
      const cy = Math.max(0, Math.min(Math.max(0, sc.clientHeight - 2), y));
      cursorPosRef.current = { x: cx, y: cy };
      applyCursorTransform(cx, cy);
    },
    [applyCursorTransform]
  );

  useEffect(() => {
    setCursorPos(cursorPosRef.current.x, cursorPosRef.current.y);
  }, [profile.cursorScale, profile.w, profile.h, profile.full, setCursorPos]);

  useEffect(() => {
    const onResize = () => {
      setCursorPos(cursorPosRef.current.x, cursorPosRef.current.y);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [setCursorPos]);

  useEffect(() => {
    const onFocusOut = () => {
      window.setTimeout(() => {
        const a = document.activeElement;
        const stillEditing = a && a.matches && a.matches('input,textarea,[contenteditable]');
        if (typing && !stillEditing) setTyping(false);
      }, 200);
    };
    document.addEventListener('focusout', onFocusOut);
    return () => document.removeEventListener('focusout', onFocusOut);
  }, [typing]);

  const inPageViewer = viewerOpen && curApp === 'browser';
  const cursorAllowed = mouseOn && !inPageViewer && curApp !== 'emulator';
  const showCursor = cursorAllowed && (!finePointer || pointerInside);
  const hideNativeCursor = cursorAllowed && finePointer && pointerInside;
  const showTouchpad = cursorAllowed && !finePointer && !typing && !arranging;

  const toggleMouse = () => {
    const next = !mouseOn;
    setMouseOn(next);
    setTyping(false);
    try {
      localStorage.setItem('mouse', next ? '1' : '0');
    } catch {
      // ignore
    }
    if (kvLoadedRef.current) void saveBrowserKv('mouse', next ? '1' : '0');
    toast(
      next
        ? finePointer
          ? 'Mouse cursor ON 🖱'
          : 'Mouse ON — drag = move, tap = click, 2 fingers = scroll'
        : 'Mouse cursor OFF'
    );
  };

  const spawnRipple = (x: number, y: number) => {
    const sc = screenRef.current;
    if (!sc) return;
    const r = document.createElement('div');
    r.className = 'ripple';
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    sc.appendChild(r);
    window.setTimeout(() => r.remove(), 450);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const n = e.touches.length;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += e.touches[i].clientX;
      sy += e.touches[i].clientY;
    }
    const ax = sx / n;
    const ay = sy / n;
    if (n === 1) {
      gestureRef.current.t = Date.now();
      gestureRef.current.moved = 0;
      gestureRef.current.maxN = 1;
    }
    gestureRef.current.maxN = Math.max(gestureRef.current.maxN, n);
    gestureRef.current.x = ax;
    gestureRef.current.y = ay;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const n = e.touches.length;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += e.touches[i].clientX;
      sy += e.touches[i].clientY;
    }
    const ax = sx / n;
    const ay = sy / n;
    const dx = ax - gestureRef.current.x;
    const dy = ay - gestureRef.current.y;
    gestureRef.current.moved += Math.abs(dx) + Math.abs(dy);
    gestureRef.current.maxN = Math.max(gestureRef.current.maxN, n);

    if (n === 1) {
      setCursorPos(
        cursorPosRef.current.x + dx * profile.cursorSpeed,
        cursorPosRef.current.y + dy * profile.cursorSpeed
      );
    } else if (screenRef.current && padRef.current) {
      const rect = screenRef.current.getBoundingClientRect();
      padRef.current.style.display = 'none';
      let el = document.elementFromPoint(
        rect.left + cursorPosRef.current.x,
        rect.top + cursorPosRef.current.y
      );
      padRef.current.style.display = 'block';
      while (el && el !== document.body) {
        const st = getComputedStyle(el);
        if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight) {
          el.scrollTop -= dy * 1.5;
          break;
        }
        el = el.parentElement;
      }
    }
    gestureRef.current.x = ax;
    gestureRef.current.y = ay;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    if (
      e.touches.length === 0 &&
      gestureRef.current.maxN === 1 &&
      gestureRef.current.moved < 10 &&
      Date.now() - gestureRef.current.t < 350 &&
      screenRef.current &&
      padRef.current
    ) {
      const rect = screenRef.current.getBoundingClientRect();
      const x = cursorPosRef.current.x;
      const y = cursorPosRef.current.y;
      spawnRipple(x, y);
      padRef.current.style.display = 'none';
      const el = document.elementFromPoint(rect.left + x, rect.top + y) as HTMLElement | null;
      padRef.current.style.display = 'block';
      if (el) {
        const inputEl = el.closest('input,textarea,select,[contenteditable]') as HTMLElement | null;
        if (inputEl) {
          if (inputEl.tagName === 'SELECT') {
            inputEl.focus();
            inputEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
            inputEl.click();
          } else {
            setTyping(true);
            inputEl.focus();
            toast('⌨ Ab field par seedha tap karke type karo');
          }
        } else {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          const clickable = el.closest('button,a,[role="button"],label') as HTMLElement | null;
          if (clickable && typeof clickable.click === 'function') {
            clickable.click();
          } else {
            el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          }
        }
      }
    }
  };

  // File Manager action handlers
  const handleCreateFolder = (parentId: string, name: string) => {
    const res = createFolder(fileStoreRef.current, parentId, name);
    if (res.error) return { error: res.error };
    commitFileStore(res.store);
    return { id: res.entry?.id };
  };

  const handleCreateFile = (parentId: string, name: string) => {
    const res = createTextFile(fileStoreRef.current, parentId, name, '');
    if (res.error) return { error: res.error };
    commitFileStore(res.store);
    return { entry: res.entry };
  };

  const handleUpdateText = (id: string, text: string) => {
    commitFileStore(updateFileText(fileStoreRef.current, id, text));
  };

  const handleRenameEntry = (id: string, newName: string) => {
    const res = renameEntry(fileStoreRef.current, id, newName);
    if (!res.error) commitFileStore(res.store);
    return { error: res.error };
  };

  const handleCopyEntry = (sourceId: string, targetParentId: string) => {
    const res = copyEntrySubtree(fileStoreRef.current, sourceId, targetParentId);
    if (!res.error) {
      commitFileStore(res.store);
      if (res.clonedBlobPairs.length) {
        const clonePromise = cloneFileBlobs(res.clonedBlobPairs);
        for (const pair of res.clonedBlobPairs) {
          pendingBlobClonesRef.current[pair.toId] = clonePromise.finally(() => {
            delete pendingBlobClonesRef.current[pair.toId];
          });
        }
      }
    }
    return { error: res.error };
  };

  const handleMoveEntry = (sourceId: string, targetParentId: string) => {
    const res = moveEntry(fileStoreRef.current, sourceId, targetParentId);
    if (!res.error) commitFileStore(res.store);
    return { error: res.error };
  };

  const handleImportFiles = async (parentId: string, files: FileList): Promise<number> => {
    let imported = 0;
    const newEntries: FileEntry[] = [];
    const snapshotStore = { ...fileStoreRef.current };
    let usedBytes = computeTotalStorage(snapshotStore).totalBytes;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const cap = canStoreAdditionalBytes(usedBytes, file.size, MAX_STORAGE_QUOTA_BYTES);
      if (!cap.allowed) {
        toast(`20 GB storage limit poori ho gayi! "${file.name}" skip hua (${formatBytes(cap.remainingBytes)} bacha hai)`);
        break;
      }
      const mime = file.type || getMimeFromName(file.name);
      const uniqueName = makeUniqueName(snapshotStore, parentId, file.name);
      const id = makeId('fil');
      const nowTs = Date.now();

      if (isTextMime(mime, file.name) && file.size < 2 * 1024 * 1024) {
        const textContent = await file.text();
        const entry: FileEntry = {
          id,
          name: uniqueName,
          type: 'file',
          parentId,
          mimeType: mime,
          size: file.size,
          createdAt: nowTs,
          updatedAt: nowTs,
          textContent,
        };
        snapshotStore[id] = entry;
        newEntries.push(entry);
      } else {
        const durableBlob = file.slice(0, file.size, mime);
        await saveFileBlob(id, durableBlob);
        const entry: FileEntry = {
          id,
          name: uniqueName,
          type: 'file',
          parentId,
          mimeType: mime,
          size: file.size,
          createdAt: nowTs,
          updatedAt: nowTs,
          hasBlob: true,
        };
        snapshotStore[id] = entry;
        newEntries.push(entry);
      }
      usedBytes += file.size;
      imported++;
    }

    if (newEntries.length) {
      updateFileStore((prev) => {
        const next = { ...prev };
        for (const e of newEntries) next[e.id] = e;
        return next;
      });
    }
    return imported;
  };

  const handleImportFolderFiles = async (parentId: string, files: FileList): Promise<number> => {
    let imported = 0;
    let workingStore = { ...fileStoreRef.current };
    let usedBytes = computeTotalStorage(workingStore).totalBytes;
    const createdEntries: FileEntry[] = [];
    const folderCache: Record<string, string> = {};

    const ensureFolderPath = (segments: string[]): string => {
      let curParent = parentId;
      let pathKey = parentId;
      for (const seg of segments) {
        pathKey += '/' + seg;
        if (folderCache[pathKey]) {
          curParent = folderCache[pathKey];
          continue;
        }
        const existing = Object.values(workingStore).find(
          (e) => !e.trashed && e.type === 'folder' && e.parentId === curParent && e.name === seg
        );
        if (existing) {
          folderCache[pathKey] = existing.id;
          curParent = existing.id;
        } else {
          const res = createFolder(workingStore, curParent, seg);
          workingStore = res.store;
          if (res.entry) {
            createdEntries.push(res.entry);
            folderCache[pathKey] = res.entry.id;
            curParent = res.entry.id;
          }
        }
      }
      return curParent;
    };

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const cap = canStoreAdditionalBytes(usedBytes, file.size, MAX_STORAGE_QUOTA_BYTES);
      if (!cap.allowed) {
        toast(`20 GB limit poori ho gayi (${formatBytes(cap.remainingBytes)} bacha hai)`);
        break;
      }
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const parts = rel.split('/').filter(Boolean);
      const dirParts = parts.slice(0, -1);
      const targetParent = dirParts.length ? ensureFolderPath(dirParts) : parentId;

      const mime = file.type || getMimeFromName(file.name);
      const uniqueName = makeUniqueName(workingStore, targetParent, file.name);
      const id = makeId('fil');
      const nowTs = Date.now();

      if (isTextMime(mime, file.name) && file.size < 2 * 1024 * 1024) {
        const textContent = await file.text();
        const entry: FileEntry = {
          id,
          name: uniqueName,
          type: 'file',
          parentId: targetParent,
          mimeType: mime,
          size: file.size,
          createdAt: nowTs,
          updatedAt: nowTs,
          textContent,
        };
        workingStore[id] = entry;
        createdEntries.push(entry);
      } else {
        const durableBlob = file.slice(0, file.size, mime);
        await saveFileBlob(id, durableBlob);
        const entry: FileEntry = {
          id,
          name: uniqueName,
          type: 'file',
          parentId: targetParent,
          mimeType: mime,
          size: file.size,
          createdAt: nowTs,
          updatedAt: nowTs,
          hasBlob: true,
        };
        workingStore[id] = entry;
        createdEntries.push(entry);
      }
      usedBytes += file.size;
      imported++;
    }

    if (createdEntries.length) {
      updateFileStore((prev) => {
        const next = { ...prev };
        for (const e of createdEntries) next[e.id] = e;
        return next;
      });
    }
    return imported;
  };

  const handleImportSingleFile = async (parentId: string, file: File): Promise<FileEntry | null> => {
    const snapshotStore = { ...fileStoreRef.current };
    const usedBytes = computeTotalStorage(snapshotStore).totalBytes;
    const cap = canStoreAdditionalBytes(usedBytes, file.size, MAX_STORAGE_QUOTA_BYTES);
    if (!cap.allowed) {
      toast(`20 GB limit poori ho gayi! Sirf ${formatBytes(cap.remainingBytes)} bacha hai.`);
      return null;
    }
    const mime = file.type || getMimeFromName(file.name);
    const uniqueName = makeUniqueName(snapshotStore, parentId, file.name);
    const id = makeId('fil');
    const nowTs = Date.now();
    let entry: FileEntry;
    if (isTextMime(mime, file.name) && file.size < 2 * 1024 * 1024) {
      const textContent = await file.text();
      entry = {
        id,
        name: uniqueName,
        type: 'file',
        parentId,
        mimeType: mime,
        size: file.size,
        createdAt: nowTs,
        updatedAt: nowTs,
        textContent,
      };
    } else {
      const durableBlob = file.slice(0, file.size, mime);
      await saveFileBlob(id, durableBlob);
      entry = {
        id,
        name: uniqueName,
        type: 'file',
        parentId,
        mimeType: mime,
        size: file.size,
        createdAt: nowTs,
        updatedAt: nowTs,
        hasBlob: true,
      };
    }
    updateFileStore((prev) => ({ ...prev, [id]: entry }));
    return entry;
  };

  const loadEntryBlobUrl = useCallback(async (entry: FileEntry): Promise<string | null> => {
    if (entry.textContent !== undefined) {
      const blob = new Blob([entry.textContent], { type: entry.mimeType || 'text/plain' });
      return URL.createObjectURL(blob);
    }
    if (entry.hasBlob) {
      const blob = await loadBlobSafe(entry.id);
      if (blob) return URL.createObjectURL(blob);
    }
    return null;
  }, [loadBlobSafe]);

  const loadRawBlobBytesById = useCallback(async (id: string): Promise<Uint8Array | null> => {
    const entry = fileStoreRef.current[id];
    if (entry?.textContent !== undefined) {
      return new TextEncoder().encode(entry.textContent);
    }
    const blob = await loadBlobSafe(id);
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  }, [loadBlobSafe]);

  const loadRawBlobBytes = useCallback(async (entry: FileEntry): Promise<Uint8Array | null> => {
    if (entry.textContent !== undefined) {
      return new TextEncoder().encode(entry.textContent);
    }
    if (entry.hasBlob) {
      const blob = await loadBlobSafe(entry.id);
      if (blob) return new Uint8Array(await blob.arrayBuffer());
    }
    return null;
  }, [loadBlobSafe]);

  const handleCreateArchive = async (
    parentId: string,
    entryIds: string[],
    archiveName: string
  ): Promise<{ error?: string; entry?: FileEntry }> => {
    const cleanRaw = archiveName.trim() || 'Archive.zip';
    const withExt = cleanRaw.toLowerCase().endsWith('.zip') ? cleanRaw : `${cleanRaw}.zip`;
    const bytes = await buildZipBytesFromStore(fileStoreRef.current, entryIds, loadRawBlobBytesById);
    const uniqueName = makeUniqueName(fileStoreRef.current, parentId, withExt);
    const id = makeId('fil');
    const nowTs = Date.now();
    await saveFileBlob(id, new Blob([bytes.slice().buffer], { type: 'application/zip' }));
    const entry: FileEntry = {
      id,
      name: uniqueName,
      type: 'file',
      parentId,
      mimeType: 'application/zip',
      size: bytes.byteLength,
      createdAt: nowTs,
      updatedAt: nowTs,
      hasBlob: true,
    };
    updateFileStore((prev) => ({ ...prev, [id]: entry }));
    return { entry };
  };

  const handleExtractArchive = async (
    entry: FileEntry,
    targetParentId: string
  ): Promise<{ error?: string; folderId?: string; folderName?: string; fileCount?: number }> => {
    const bytes = await loadRawBlobBytes(entry);
    if (!bytes) return { error: 'Archive data read nahi ho paya.' };
    const res = extractZipBytesToStore(fileStoreRef.current, targetParentId, entry.name, bytes);
    if (res.error) return { error: res.error };
    for (const pb of res.pendingBlobs) {
      await saveFileBlob(pb.id, new Blob([pb.bytes.slice().buffer], { type: pb.mime }));
    }
    commitFileStore(res.store);
    return {
      folderId: res.extractedFolderId,
      folderName: res.extractedFolderName,
      fileCount: res.fileCount,
    };
  };

  const installBuiltApp = (app: InstalledApp) => {
    setInstalledApps((prev) => [
      ...prev.filter((a) => a.sourceName !== app.sourceName),
      app,
    ]);
    setTiles((prev) => {
      const existingTile = prev.find((t) => t.installedAppId && t.label === app.name);
      const nextTile: TileConfig = {
        id: existingTile?.id || makeId('tile'),
        appId: 'custom',
        installedAppId: app.id,
        installedPlatform: app.platform,
        label: app.name,
        size: existingTile?.size || '1x1',
        theme: app.color ? 'custom' : existingTile?.theme || 'accent',
        customColor: app.color,
      };
      if (existingTile) {
        return prev.map((t) => (t.id === existingTile.id ? nextTile : t));
      }
      return [...prev, nextTile];
    });
  };

  const handleInstallAppFromEntry = async (
    entry: FileEntry
  ): Promise<{ error?: string; appName?: string; appId?: string }> => {
    const rawBytes =
      entry.hasBlob || entry.textContent === undefined ? await loadRawBlobBytes(entry) : undefined;
    const res = buildInstalledAppFromEntry(entry, rawBytes || undefined);
    if (res.error || !res.app) return { error: res.error || 'Install fail hua.' };
    installBuiltApp(res.app);
    return { appName: res.app.name, appId: res.app.id };
  };

  const handleInstallAppFromDiskFile = async (
    file: File
  ): Promise<{ error?: string; appName?: string; appId?: string }> => {
    const mime = file.type || getMimeFromName(file.name);
    const isText = isTextMime(mime, file.name);
    const pseudoEntry: FileEntry = {
      id: makeId('tmp'),
      name: file.name,
      type: 'file',
      parentId: ROOT_ID,
      mimeType: mime,
      size: file.size,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...(isText ? { textContent: await file.text() } : { hasBlob: true }),
    };
    const headerReadSize = file.size > 64 * 1024 * 1024 ? 262144 : file.size;
    const rawBytes = isText ? undefined : new Uint8Array(await file.slice(0, headerReadSize).arrayBuffer());
    const res = buildInstalledAppFromEntry(pseudoEntry, rawBytes);
    if (res.error || !res.app) return { error: res.error || 'Install fail hua.' };
    installBuiltApp(res.app);
    return { appName: res.app.name, appId: res.app.id };
  };

  const handleLaunchInstalledApp = useCallback(
    (appId: string) => {
      setActiveInstalledAppId(appId);
      openApp('apprunner');
    },
    [openApp]
  );

  const handleUninstallApp = useCallback(
    (appId: string) => {
      setInstalledApps((prev) => prev.filter((a) => a.id !== appId));
      setTiles((prev) => prev.filter((t) => t.installedAppId !== appId));
      setActiveInstalledAppId(null);
      closeApp();
      toast('App uninstalled ✓');
    },
    [closeApp, toast]
  );

  const handleDownloadEntry = async (entry: FileEntry, overrideText?: string) => {
    const latest = fileStoreRef.current[entry.id] || entry;
    if (latest.type === 'folder') {
      const zipBytes = await buildZipBytesFromStore(fileStoreRef.current, [latest.id], loadRawBlobBytesById);
      const zipBlob = new Blob([zipBytes.slice().buffer], { type: 'application/zip' });
      triggerBlobDownload(`${latest.name}.zip`, zipBlob);
      return;
    }
    let blob: Blob | undefined;
    if (overrideText !== undefined) {
      blob = new Blob([overrideText], { type: latest.mimeType || 'text/plain' });
    } else if (latest.textContent !== undefined) {
      blob = new Blob([latest.textContent], { type: latest.mimeType || 'text/plain' });
    } else if (latest.hasBlob) {
      const raw = await loadBlobSafe(latest.id);
      if (raw) {
        blob = raw.type ? raw : new Blob([raw], { type: latest.mimeType || 'application/octet-stream' });
      }
    }
    if (!blob) {
      toast('File data nahi mila');
      return;
    }
    triggerBlobDownload(latest.name, blob);
  };

  const saveDownloadedFileToDownloads = async (filename: string, blob: Blob, textPreview?: string) => {
    const snapshot = fileStoreRef.current;
    const dlFolderId = snapshot['fld_dl'] && !snapshot['fld_dl'].trashed ? 'fld_dl' : ROOT_ID;
    const uniqueName = makeUniqueName(snapshot, dlFolderId, filename);
    const mime = blob.type || getMimeFromName(uniqueName);
    if (textPreview !== undefined) {
      const res = createTextFile(snapshot, dlFolderId, uniqueName, textPreview);
      if (!res.error) commitFileStore(res.store);
      return;
    }
    const id = makeId('fil');
    const nowTs = Date.now();
    await saveFileBlob(id, blob);
    const nextEntry: FileEntry = {
      id,
      name: uniqueName,
      type: 'file',
      parentId: dlFolderId,
      mimeType: mime,
      size: blob.size,
      createdAt: nowTs,
      updatedAt: nowTs,
      hasBlob: true,
    };
    updateFileStore((prev) => ({ ...prev, [id]: nextEntry }));
  };

  const handleDownloadBrowserUrl = async (url: string, htmlContent?: string) => {
    if (htmlContent !== undefined) {
      const rawName = deriveDownloadFilename(url || 'page.html', null, 'text/html', 'page.html');
      const filename = /\.(html?|xhtml)$/i.test(rawName) ? rawName : `${rawName}.html`;
      const blob = new Blob([htmlContent], { type: 'text/html' });
      await saveDownloadedFileToDownloads(filename, blob, htmlContent);
      triggerBlobDownload(filename, blob);
      return;
    }
    if (!url) return;
    const initialName = deriveDownloadFilename(url);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cd = res.headers.get('content-disposition');
      const ct = res.headers.get('content-type');
      const finalName = deriveDownloadFilename(res.url || url, cd, ct, initialName);
      const extFromUrl = initialName.split('.').pop()?.toLowerCase() || '';
      const isBinaryTarget = ['zip', 'apk', 'pdf', 'png', 'jpg', 'jpeg', 'mp3', 'mp4', 'exe', 'bin'].includes(extFromUrl);
      if (isBinaryTarget && ct && ct.toLowerCase().includes('text/html')) {
        toast('Server ne file ki jagah HTML page bheja — direct link khol rahe hain');
        const a = document.createElement('a');
        a.href = url;
        a.download = initialName;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      const buf = await res.arrayBuffer();
      const mime = ct ? ct.split(';')[0].trim() : getMimeFromName(finalName);
      const blob = new Blob([buf], { type: mime });
      const textPreview =
        isTextMime(mime, finalName) && buf.byteLength < 2 * 1024 * 1024
          ? new TextDecoder().decode(buf)
          : undefined;
      await saveDownloadedFileToDownloads(finalName, blob, textPreview);
      triggerBlobDownload(finalName, blob);
    } catch {
      const a = document.createElement('a');
      a.href = url;
      a.download = initialName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(`⬇ Direct download started: ${initialName}`);
    }
  };

  const handleSetWallpaperFromFile = async (entry: FileEntry) => {
    let blob: Blob | undefined;
    if (entry.textContent !== undefined) {
      blob = new Blob([entry.textContent], { type: entry.mimeType });
    } else if (entry.hasBlob) {
      blob = await loadBlobSafe(entry.id);
    }
    if (!blob) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfile((p) => clampProfile({ ...p, wall: `url("${reader.result}")` }));
        toast(`🖼 Wallpaper set: ${entry.name}`);
      }
    };
    reader.readAsDataURL(blob);
  };

  const handleSaveNoteToFiles = (filename: string, text: string) => {
    updateFileStore((prev) => {
      const docs = Object.values(prev).find(
        (e) => !e.trashed && e.type === 'folder' && e.parentId === ROOT_ID && e.name === 'Documents'
      );
      const targetParent = docs?.id || ROOT_ID;
      const existing = Object.values(prev).find(
        (e) => !e.trashed && e.type === 'file' && e.parentId === targetParent && e.name === filename
      );
      if (existing) {
        return updateFileText(prev, existing.id, text);
      }
      return createTextFile(prev, targetParent, filename, text).store;
    });
  };

  const imageFiles = useMemo(
    () => Object.values(fileStore).filter((e) => !e.trashed && e.type === 'file' && isImageMime(e.mimeType)),
    [fileStore]
  );

  const storageSummary = useMemo(() => {
    const s = computeTotalStorage(fileStore);
    return `${formatBytes(s.totalBytes)} / 20 GB · ${s.fileCount} files`;
  }, [fileStore]);

  // Optimizer / Profile helpers
  const handleUpdateProfile = (patch: Partial<DeviceProfile>, customMark = false) => {
    setProfile((prev) =>
      clampProfile({
        ...prev,
        ...patch,
        ...(customMark ? { name: 'Custom' } : {}),
      })
    );
  };

  const handleApplyPreset = (presetName: string) => {
    const p = PRESETS[presetName];
    if (!p) return;
    setProfile((prev) => clampProfile({ ...prev, ...p, name: presetName, full: false }));
    toast(`${presetName} set ✓`);
  };

  const handleUseMyPhone = () => {
    setProfile((prev) =>
      clampProfile({
        ...prev,
        name: 'My phone',
        full: true,
        w: window.innerWidth,
        h: window.innerHeight,
        radius: 0,
        bezel: 0,
      })
    );
    toast('Ab ye tumhare phone ki poori screen par chal raha hai 📱');
  };

  const handleRotate = () => {
    if (profile.full) {
      toast('Fullscreen mein phone ko khud ghumao 🔄');
      return;
    }
    setProfile((prev) => clampProfile({ ...prev, w: prev.h, h: prev.w, name: 'Custom' }));
  };

  const handleResetDevice = () => {
    const full = window.innerWidth < 600;
    setProfile({
      ...DEFAULT_PROFILE,
      full,
      name: full ? 'My phone' : 'Classic WinMobile',
    });
    toast('Device reset ✓');
  };

  const handleExportConfig = () => {
    const json = serializeBackupConfig({
      version: 2,
      accent,
      profile,
      tiles,
      mouseOn,
    });
    handleSaveNoteToFiles('winmobile-backup.json', json);
    triggerBlobDownload('winmobile-backup.json', new Blob([json], { type: 'application/json' }));
    toast('Setup exported & saved to Documents ✓');
  };

  const handleImportConfig = (jsonText: string) => {
    const res = parseBackupConfig(jsonText);
    if (res.error || !res.config) {
      toast(res.error || 'Import failed');
      return;
    }
    setAccentState(res.config.accent);
    setProfile(res.config.profile);
    if (res.config.tiles.length > 0) setTiles(res.config.tiles);
    setMouseOn(res.config.mouseOn);
    toast('WinMobile setup restored ✓');
  };

  const activeInstalledApp = useMemo(
    () => installedApps.find((a) => a.id === activeInstalledAppId) || null,
    [installedApps, activeInstalledAppId]
  );

  const getPlatformEmoji = (platform?: InstalledApp['platform']) => {
    switch (platform) {
      case 'windows':
        return '🪟';
      case 'linux':
        return '🐧';
      case 'android':
        return '🤖';
      case 'web':
        return '🌐';
      default:
        return '📦';
    }
  };

  const windowMeta = useMemo(() => {
    const map: Record<AppId, { emoji: string; title: string }> = {
      files: { emoji: '📁', title: 'My Files' },
      browser: { emoji: '🌐', title: 'Browser' },
      notes: { emoji: '📝', title: 'Notes' },
      photos: { emoji: '🖼️', title: 'Photos' },
      settings: { emoji: '⚙️', title: 'Settings' },
      calc: { emoji: '🧮', title: 'Calculator' },
      clockapp: { emoji: '🕐', title: 'Clock' },
      weather: { emoji: '🌤️', title: 'Weather' },
      emulator: { emoji: '📊', title: 'Performance & Display' },
      recents: { emoji: '▢', title: 'Running Apps' },
      apprunner: {
        emoji: getPlatformEmoji(activeInstalledApp?.platform),
        title: activeInstalledApp?.name || 'App Runner',
      },
    };
    return curApp ? map[curApp] : { emoji: '📁', title: 'Workspace' };
  }, [curApp, activeInstalledApp]);

  const hasCustomWall =
    Boolean(profile.wall) &&
    profile.wall !== DEFAULT_PROFILE.wall &&
    profile.wall !== '#0C0C0C';

  const desktopShortcuts = useMemo(
    () => [
      { id: 'files' as AppId, emoji: '📁', label: 'My Files' },
      { id: 'browser' as AppId, emoji: '🌐', label: 'Browser' },
      { id: 'notes' as AppId, emoji: '📝', label: 'Notes' },
      { id: 'photos' as AppId, emoji: '🖼️', label: 'Photos' },
      { id: 'settings' as AppId, emoji: '⚙️', label: 'Settings' },
      { id: 'calc' as AppId, emoji: '🧮', label: 'Calculator' },
      { id: 'clockapp' as AppId, emoji: '🕐', label: 'Clock' },
      { id: 'weather' as AppId, emoji: '🌤️', label: 'Weather' },
    ],
    []
  );

  const pinnedFolders = useMemo(
    () => tiles.filter((t) => !t.hidden && t.appId === 'custom' && t.customFolderId),
    [tiles]
  );

  if (surfaceMode === 'landing') {
    return (
      <LandingPage
        storageSummary={storageSummary}
        installedCount={installedApps.length}
        onLaunch={(initialApp) => handleLaunchDesktop(initialApp || 'files')}
      />
    );
  }

  return (
    <div
      ref={screenRef}
      id="desktopApp"
      className={`fpc-desktop${hideNativeCursor ? ' nocursor' : ''}`}
      onMouseEnter={(e) => {
        if (!finePointer) return;
        setPointerInside(true);
        const rect = screenRef.current?.getBoundingClientRect();
        if (rect) setCursorPos(e.clientX - rect.left, e.clientY - rect.top);
      }}
      onMouseMove={(e) => {
        if (!finePointer) return;
        if (!pointerInside) setPointerInside(true);
        if (!cursorAllowed) return;
        const rect = screenRef.current?.getBoundingClientRect();
        if (!rect) return;
        setCursorPos(e.clientX - rect.left, e.clientY - rect.top);
      }}
      onMouseLeave={() => {
        cursorPressedRef.current = false;
        setPointerInside(false);
      }}
      onMouseDown={() => {
        if (!finePointer || !cursorAllowed) return;
        cursorPressedRef.current = true;
        applyCursorTransform(cursorPosRef.current.x, cursorPosRef.current.y);
      }}
      onMouseUp={() => {
        if (!finePointer) return;
        cursorPressedRef.current = false;
        applyCursorTransform(cursorPosRef.current.x, cursorPosRef.current.y);
      }}
    >
      <div
        className={`fpc-desktop-wall${hasCustomWall ? ' custom' : ''}`}
        style={hasCustomWall ? { backgroundImage: profile.wall, background: profile.wall } : undefined}
        onClick={() => {
          if (startMenuOpen) setStartMenuOpen(false);
        }}
      />

      <header className="fpc-topbar">
        <div className="fpc-desktop-label">
          ☁ FreePC Cloud<span className="fpc-label-suffix"> · Desktop</span>
        </div>
        <div className="fpc-top-actions">
          <div className="fpc-top-chip" title="Browser local storage">
            💾 {storageSummary}
          </div>
          <button
            type="button"
            className={`fpc-top-btn${mouseOn ? ' on' : ''}`}
            id="mouseBtn"
            onClick={toggleMouse}
          >
            🖱 Mouse
          </button>
          <button
            type="button"
            className="fpc-top-btn"
            id="exit"
            onClick={handleExitDesktop}
          >
            ✕ Exit Desktop
          </button>
        </div>
      </header>

      {/* Desktop Shortcuts */}
      <div className="fpc-shortcuts" aria-label="Desktop shortcuts">
        {desktopShortcuts.map((item) => (
          <button
            key={item.id}
            type="button"
            data-app={item.id}
            className="fpc-shortcut"
            onClick={() => openApp(item.id)}
          >
            <span>{item.emoji}</span>
            <small>{item.label}</small>
          </button>
        ))}
        {installedApps.map((app) => (
          <button
            key={app.id}
            type="button"
            className="fpc-shortcut"
            onClick={() => handleLaunchInstalledApp(app.id)}
          >
            <span>{getPlatformEmoji(app.platform)}</span>
            <small>{app.name}</small>
          </button>
        ))}
        {pinnedFolders.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className="fpc-shortcut"
            onClick={() => {
              if (tile.customFolderId) setCwdId(tile.customFolderId);
              openApp('files');
            }}
          >
            <span>📁</span>
            <small>{tile.label}</small>
          </button>
        ))}
      </div>

      {/* Floating PC Window */}
      {curApp && !windowMinimized && (
        <section
          className={`fpc-window${windowMaximized ? ' maximized' : ''}`}
          id="appWindow"
          aria-live="polite"
        >
          <div className="fpc-window-bar">
            <div className="fpc-window-title">
              {curApp === 'emulator' && (
                <button
                  type="button"
                  onClick={() => openApp('settings')}
                  style={{
                    border: 0,
                    borderRadius: 6,
                    background: '#c6e5d2',
                    color: '#214735',
                    padding: '3px 8px',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  ← Settings
                </button>
              )}
              <span id="appEmoji">{windowMeta.emoji}</span>
              <span id="appTitle">{windowMeta.title}</span>
            </div>
            <div className="fpc-window-controls">
              <button
                type="button"
                id="minimize"
                aria-label="Minimize window"
                title="Minimize"
                onClick={() => setWindowMinimized(true)}
              >
                —
              </button>
              <button
                type="button"
                id="maximize"
                aria-label={windowMaximized ? 'Restore window size' : 'Maximize window'}
                title={windowMaximized ? 'Restore' : 'Maximize'}
                onClick={() => setWindowMaximized((v) => !v)}
              >
                {windowMaximized ? '❐' : '□'}
              </button>
              <button
                type="button"
                id="close"
                className="close"
                aria-label="Close window"
                title="Close"
                onClick={closeApp}
              >
                ✕
              </button>
            </div>
          </div>

          <div className="fpc-window-content" id="appContent">
            <ClockApp
              open={curApp === 'clockapp'}
              timeSeconds={clockFull}
              fullDate={clockDateLong}
              use24Hour={profile.clock24Hour}
              onToggle24Hour={() => handleUpdateProfile({ clock24Hour: !profile.clock24Hour })}
              onBack={closeApp}
            />

            <WeatherApp
              open={curApp === 'weather'}
              weather={weather}
              loading={weatherLoading}
              onRefresh={() =>
                loadWeatherForCoords(weather.lat, weather.lon, weather.city, weather.region, true)
              }
              onUseGps={handleUseGpsWeather}
              onSelectCity={(lat, lon, city, region) =>
                loadWeatherForCoords(lat, lon, city, region, true)
              }
              onBack={closeApp}
            />

            <BrowserApp
              open={curApp === 'browser'}
              pendingUrl={pendingBrowser}
              onViewerChange={setViewerOpen}
              onDownloadUrl={handleDownloadBrowserUrl}
              onBack={closeApp}
              onToast={toast}
            />

            <CalcApp open={curApp === 'calc'} onBack={closeApp} />

            <NotesApp
              open={curApp === 'notes'}
              onBack={closeApp}
              onSaveToFiles={handleSaveNoteToFiles}
              onToast={toast}
            />

            <PhotosApp
              open={curApp === 'photos'}
              imageFiles={imageFiles}
              loadBlobUrl={loadEntryBlobUrl}
              onOpenInFiles={(entry) => {
                setExternalOpenFile(entry);
                openApp('files');
              }}
              onBack={closeApp}
              onToast={toast}
            />

            <FilesApp
              open={curApp === 'files'}
              store={fileStore}
              cwdId={cwdId}
              onSetCwdId={setCwdId}
              onCreateFolder={handleCreateFolder}
              onCreateFile={handleCreateFile}
              onUpdateText={handleUpdateText}
              onRename={handleRenameEntry}
              onCopy={handleCopyEntry}
              onMove={handleMoveEntry}
              onTrash={(id) => updateFileStore((prev) => trashEntry(prev, id))}
              onRestore={(id) => updateFileStore((prev) => restoreEntry(prev, id))}
              onDeleteForever={(id) => {
                const res = deleteEntryForever(fileStoreRef.current, id);
                commitFileStore(res.store);
                deleteFileBlobs(res.removedIds);
              }}
              onEmptyTrash={() => {
                let next = { ...fileStoreRef.current };
                const removedIds: string[] = [];
                for (const entry of Object.values(fileStoreRef.current)) {
                  if (entry.trashed) {
                    const res = deleteEntryForever(next, entry.id);
                    next = res.store;
                    removedIds.push(...res.removedIds);
                  }
                }
                commitFileStore(next);
                deleteFileBlobs(removedIds);
              }}
              onImportFiles={handleImportFiles}
              onImportFolderFiles={handleImportFolderFiles}
              onImportSingleFile={handleImportSingleFile}
              onLoadBlobUrl={loadEntryBlobUrl}
              onLoadRawBytes={loadRawBlobBytes}
              onCreateArchive={handleCreateArchive}
              onExtractArchive={handleExtractArchive}
              onInstallAppFromEntry={handleInstallAppFromEntry}
              onInstallAppFromDiskFile={handleInstallAppFromDiskFile}
              onLaunchInstalledApp={handleLaunchInstalledApp}
              onDownloadEntry={handleDownloadEntry}
              onDownloadBlob={triggerBlobDownload}
              onSetWallpaperFromFile={handleSetWallpaperFromFile}
              onOpenHtmlInBrowser={(name, html) => {
                setPendingBrowser({ url: name, htmlContent: html, key: Date.now() });
                openApp('browser');
              }}
              onPinFolderToStart={(folder) => {
                setTiles((prev) => [
                  ...prev,
                  {
                    id: makeId('tile'),
                    appId: 'custom',
                    label: folder.name,
                    size: '1x1',
                    theme: 'dark',
                    customFolderId: folder.id,
                  },
                ]);
                toast(`📌 "${folder.name}" pinned to Start`);
              }}
              onBack={closeApp}
              onToast={toast}
              externalOpenFile={externalOpenFile}
              onClearExternalOpenFile={() => setExternalOpenFile(null)}
            />

            <SettingsApp
              open={curApp === 'settings'}
              mouseOn={mouseOn}
              accent={accent}
              tiles={tiles}
              storageSummary={storageSummary}
              onToggleMouse={toggleMouse}
              onSetAccent={(c) => {
                setAccentState(c);
                toast('Accent color updated 🎨');
              }}
              onOpenApp={openApp}
              onStartArrange={() => {
                setStartMenuOpen(true);
                setArranging(true);
              }}
              onShowTile={(id) => {
                setTiles((prev) => prev.map((t) => (t.id === id ? { ...t, hidden: false } : t)));
                toast('Tile restored ✓');
              }}
              onResetTiles={() => {
                setTiles(DEFAULT_TILES);
                toast('Order & size reset ✓');
              }}
              onExportConfig={handleExportConfig}
              onImportConfig={handleImportConfig}
              onBack={closeApp}
            />

            <PerformanceApp
              open={curApp === 'emulator'}
              profile={profile}
              accent={accent}
              storageSummary={storageSummary}
              onUpdateProfile={handleUpdateProfile}
              onApplyPreset={handleApplyPreset}
              onUseMyPhone={handleUseMyPhone}
              onRotate={handleRotate}
              onSetAccent={(c) => {
                setAccentState(c);
                toast('Accent color updated 🎨');
              }}
              onResetDevice={handleResetDevice}
              onClearFileCache={async () => {
                await clearAllFileBlobs();
                const fresh = createInitialStore();
                await saveFileStore(fresh);
                fileStoreRef.current = fresh;
                setFileStore(fresh);
                setCwdId(ROOT_ID);
                toast('Files storage reset ✓');
              }}
              onBack={() => openApp('settings')}
            />

            <AppRunnerApp
              open={curApp === 'apprunner'}
              app={activeInstalledApp}
              onUninstall={handleUninstallApp}
              onBack={closeApp}
            />

            <RecentsApp
              open={curApp === 'recents'}
              recents={recents}
              onOpenApp={openApp}
              onDropApp={(id) => setRecents((prev) => prev.filter((x) => x !== id))}
              onClearAll={() => setRecents([])}
              onBack={closeApp}
            />
          </div>
        </section>
      )}

      {/* Start Menu Drawer */}
      {startMenuOpen && (
        <div className="fpc-startmenu" role="dialog" aria-label="Start menu">
          <div className="fpc-startmenu-head">
            <span style={{ whiteSpace: 'nowrap' }}>☁ Start Menu</span>
            <div className="fpc-startmenu-tools">
              <button
                type="button"
                className={`fpc-startmenu-btn${arranging ? ' on' : ''}`}
                id="arrangeBtn"
                onClick={() => setArranging((v) => !v)}
              >
                ✥ Arrange
              </button>
              <button
                type="button"
                className="fpc-startmenu-btn"
                onClick={() => openApp('emulator')}
              >
                📊 Optimizer
              </button>
              <button
                type="button"
                className="fpc-startmenu-btn"
                onClick={() => openApp('recents')}
              >
                ▢ Recents
              </button>
            </div>
          </div>

          <TileGrid
            tiles={tiles}
            cols={Math.min(3, Math.max(2, profile.cols))}
            uiScale={100}
            arranging={arranging}
            clockTime={clockShort}
            clockDate={clockDateShort}
            weatherTemp={weather.temp}
            weatherCity={weather.city}
            weatherIcon={weather.icon}
            onOpenApp={openApp}
            onLaunchInstalledApp={handleLaunchInstalledApp}
            onOpenFilesFolder={(folderId) => {
              setCwdId(folderId);
              openApp('files');
            }}
            onOpenBrowserUrl={(url) => {
              const fullUrl = url.startsWith('http') ? url : `https://${url}`;
              setPendingBrowser({ url: fullUrl, key: Date.now() });
              openApp('browser');
            }}
            onSetArranging={setArranging}
            onReorder={(fromId, toId) => setTiles((prev) => reorderTiles(prev, fromId, toId))}
            onCycleTileSize={(id) =>
              setTiles((prev) =>
                prev.map((t) => (t.id === id ? { ...t, size: cycleTileSize(t.size) } : t))
              )
            }
            onToggleTileTheme={(id) =>
              setTiles((prev) =>
                prev.map((t) =>
                  t.id === id ? { ...t, theme: t.theme === 'dark' ? 'accent' : 'dark' } : t
                )
              )
            }
            onToggleTileHidden={(id) =>
              setTiles((prev) => prev.map((t) => (t.id === id ? { ...t, hidden: !t.hidden } : t)))
            }
            onAddCustomTile={(label, url) => {
              setTiles((prev) => [
                ...prev,
                {
                  id: makeId('tile'),
                  appId: 'custom',
                  label,
                  size: '1x1',
                  theme: 'accent',
                  customUrl: url,
                },
              ]);
              toast(`"${label}" pinned to Start ✓`);
            }}
            onRemoveCustomTile={(id) => {
              const target = tiles.find((t) => t.id === id);
              if (target?.installedAppId) {
                setInstalledApps((prev) => prev.filter((a) => a.id !== target.installedAppId));
              }
              setTiles((prev) => prev.filter((t) => t.id !== id));
              toast('Tile removed');
            }}
            onResetTiles={() => {
              setTiles(DEFAULT_TILES);
              toast('Tiles reset ✓');
            }}
          />

          <div className="fpc-startmenu-foot">
            <div className="accents" id="accents" style={{ padding: 0 }}>
              {ACCENTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Accent ${c}`}
                  className={`dot${c === accent ? ' sel' : ''}`}
                  style={{ background: c }}
                  onClick={() => {
                    setAccentState(c);
                    toast('Accent color updated 🎨');
                  }}
                />
              ))}
            </div>
            <button
              type="button"
              className="fpc-startmenu-btn"
              onClick={handleExitDesktop}
            >
              Exit Desktop
            </button>
          </div>
        </div>
      )}

      {/* Bottom PC Taskbar */}
      <footer className="fpc-taskbar">
        <div className="fpc-task-left">
          <button type="button" className="fpc-start-btn" id="start" onClick={goStart}>
            ☁ Start
          </button>
          <button
            type="button"
            className={`fpc-task-app${
              curApp === 'files' ? (windowMinimized ? ' minimized' : ' active') : ''
            }`}
            data-app="files"
            title="My Files"
            onClick={() => handleTaskbarAppClick('files')}
          >
            📁
          </button>
          <button
            type="button"
            className={`fpc-task-app${
              curApp === 'browser' ? (windowMinimized ? ' minimized' : ' active') : ''
            }`}
            data-app="browser"
            title="Browser"
            onClick={() => handleTaskbarAppClick('browser')}
          >
            🌐
          </button>
          <button
            type="button"
            className={`fpc-task-app${
              curApp === 'notes' ? (windowMinimized ? ' minimized' : ' active') : ''
            }`}
            data-app="notes"
            title="Notes"
            onClick={() => handleTaskbarAppClick('notes')}
          >
            📝
          </button>
          <button
            type="button"
            className={`fpc-task-app${
              curApp === 'settings' ? (windowMinimized ? ' minimized' : ' active') : ''
            }`}
            data-app="settings"
            title="Settings"
            onClick={() => handleTaskbarAppClick('settings')}
          >
            ⚙️
          </button>
          {curApp && !['files', 'browser', 'notes', 'settings'].includes(curApp) && (
            <button
              type="button"
              className={`fpc-task-app${windowMinimized ? ' minimized' : ' active'}`}
              title={windowMeta.title}
              onClick={() => handleTaskbarAppClick(curApp)}
            >
              <span>{windowMeta.emoji}</span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{windowMeta.title}</span>
            </button>
          )}
        </div>

        <div className="fpc-task-time">
          <span id="clock">{clockShort}</span> &nbsp;·&nbsp; <span id="batt">{formatBatteryDisplay(battery)}</span>
        </div>
      </footer>

      {/* Virtual Mouse Touchpad & Cursor */}
      <div
        ref={padRef}
        id="touchpad"
        style={{ display: showTouchpad ? 'block' : 'none', top: 0 }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      />
      <svg
        ref={cursorRef}
        id="cursor"
        style={{ display: showCursor ? 'block' : 'none' }}
        viewBox="0 0 22 28"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M2 2 L2 22 L7.5 17.2 L11.2 25.5 L14.6 24 L11 15.8 L18.5 15.8 Z"
          fill="#fff"
          stroke="#000"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>

      <div className={`toast${toastShow ? ' show' : ''}`} id="toast" role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
