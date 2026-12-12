import type { AnimSpeed, DeviceProfile, TileConfig, TileSize } from '../types/os';

export const PRESETS: Record<string, Partial<DeviceProfile>> = {
  'Pixel 7': { w: 412, h: 915, radius: 36, bezel: 8, notch: 'punch' },
  'Galaxy S23': { w: 360, h: 780, radius: 34, bezel: 8, notch: 'punch' },
  'iPhone 14': { w: 390, h: 844, radius: 47, bezel: 10, notch: 'island' },
  'Small phone': { w: 360, h: 640, radius: 22, bezel: 10, notch: 'none' },
  'Tablet': { w: 768, h: 1024, radius: 22, bezel: 14, notch: 'none' },
  'Classic WinMobile': { w: 380, h: 720, radius: 28, bezel: 10, notch: 'none' },
};

export const WALLPAPERS = [
  '#0C0C0C',
  '#10243E',
  '#1B1B3A',
  '#2D1B1B',
  '#0F2D1F',
  'linear-gradient(160deg,#0078D7,#1b1b3a)',
  'linear-gradient(160deg,#E81123,#2a0a10)',
  'linear-gradient(160deg,#107C10,#06210a)',
];

export const ACCENTS = ['#0078D7', '#107C10', '#744DA9', '#E81123', '#CA5010', '#038387'];

export const DEFAULT_PROFILE: DeviceProfile = {
  name: 'Classic WinMobile',
  w: 380,
  h: 720,
  radius: 28,
  bezel: 10,
  notch: 'none',
  full: null,
  status: true,
  nav: false,
  cols: 3,
  ui: 100,
  tileGap: 6,
  tileRadius: 4,
  wall: '#0C0C0C',
  animSpeed: 'smooth',
  batterySaver: false,
  liveClockSeconds: true,
  clock24Hour: false,
  cursorSpeed: 1.4,
  cursorScale: 100,
};

export const DEFAULT_TILES: TileConfig[] = [
  { id: 'clockapp', appId: 'clockapp', label: 'Clock', size: '2x1', theme: 'dark' },
  { id: 'weather', appId: 'weather', label: 'Weather', size: '1x1', theme: 'accent' },
  { id: 'browser', appId: 'browser', label: 'Browser', size: '1x1', theme: 'dark' },
  { id: 'calc', appId: 'calc', label: 'Calculator', size: '1x1', theme: 'dark' },
  { id: 'notes', appId: 'notes', label: 'Notes', size: '1x1', theme: 'dark' },
  { id: 'photos', appId: 'photos', label: 'Photos', size: '1x1', theme: 'dark' },
  { id: 'files', appId: 'files', label: 'Files', size: '1x1', theme: 'dark' },
  { id: 'settings', appId: 'settings', label: 'Settings', size: '1x1', theme: 'dark' },
];

export function clampProfile(raw: Partial<DeviceProfile>): DeviceProfile {
  const merged: DeviceProfile = { ...DEFAULT_PROFILE, ...raw };
  merged.w = Math.max(240, Math.min(1600, Number(merged.w) || DEFAULT_PROFILE.w));
  merged.h = Math.max(320, Math.min(2400, Number(merged.h) || DEFAULT_PROFILE.h));
  merged.radius = Math.max(0, Math.min(60, Number.isFinite(Number(merged.radius)) ? Number(merged.radius) : DEFAULT_PROFILE.radius));
  merged.bezel = Math.max(0, Math.min(24, Number.isFinite(Number(merged.bezel)) ? Number(merged.bezel) : DEFAULT_PROFILE.bezel));
  merged.cols = Math.max(1, Math.min(5, Math.round(Number(merged.cols) || DEFAULT_PROFILE.cols)));
  merged.ui = Math.max(70, Math.min(140, Number(merged.ui) || DEFAULT_PROFILE.ui));
  merged.tileGap = Math.max(2, Math.min(16, Number.isFinite(Number(merged.tileGap)) ? Number(merged.tileGap) : DEFAULT_PROFILE.tileGap));
  merged.tileRadius = Math.max(0, Math.min(20, Number.isFinite(Number(merged.tileRadius)) ? Number(merged.tileRadius) : DEFAULT_PROFILE.tileRadius));
  merged.cursorSpeed = Math.max(0.5, Math.min(3.0, Number(merged.cursorSpeed) || DEFAULT_PROFILE.cursorSpeed));
  merged.cursorScale = Math.max(70, Math.min(160, Number(merged.cursorScale) || DEFAULT_PROFILE.cursorScale));
  if (!['smooth', 'fast', 'off'].includes(merged.animSpeed)) {
    merged.animSpeed = 'smooth';
  }
  return merged;
}

export function getAnimDuration(speed: AnimSpeed, batterySaver: boolean): string {
  if (batterySaver || speed === 'off') return '0s';
  if (speed === 'fast') return '0.1s';
  return '0.25s';
}

export function cycleTileSize(current: TileSize): TileSize {
  if (current === '1x1') return '2x1';
  if (current === '2x1') return '2x2';
  return '1x1';
}

export function reorderTiles(
  tiles: TileConfig[],
  fromId: string,
  toId: string
): TileConfig[] {
  if (fromId === toId) return tiles;
  const fromIdx = tiles.findIndex((t) => t.id === fromId);
  const toIdx = tiles.findIndex((t) => t.id === toId);
  if (fromIdx < 0 || toIdx < 0) return tiles;
  const next = [...tiles];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export interface WinMobileBackupConfig {
  version: number;
  accent: string;
  profile: DeviceProfile;
  tiles: TileConfig[];
  mouseOn: boolean;
}

export function serializeBackupConfig(config: WinMobileBackupConfig): string {
  return JSON.stringify(config, null, 2);
}

export function parseBackupConfig(jsonText: string): {
  config?: WinMobileBackupConfig;
  error?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Partial<WinMobileBackupConfig>;
    if (!parsed || typeof parsed !== 'object' || !parsed.profile || !Array.isArray(parsed.tiles)) {
      return { error: 'Invalid WinMobile optimization config file.' };
    }
    return {
      config: {
        version: typeof parsed.version === 'number' ? parsed.version : 2,
        accent: typeof parsed.accent === 'string' && parsed.accent.startsWith('#') ? parsed.accent : '#0078D7',
        profile: clampProfile(parsed.profile),
        tiles: parsed.tiles.filter(
          (t) => t && typeof t.id === 'string' && typeof t.label === 'string' && (t.appId as string) !== 'store'
        ),
        mouseOn: typeof parsed.mouseOn === 'boolean' ? parsed.mouseOn : true,
      },
    };
  } catch {
    return { error: 'Config JSON parse nahi ho paya.' };
  }
}
