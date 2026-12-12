export type AppId =
  | 'clockapp'
  | 'weather'
  | 'browser'
  | 'calc'
  | 'notes'
  | 'photos'
  | 'files'
  | 'settings'
  | 'emulator'
  | 'recents'
  | 'apprunner';

export type TileSize = '1x1' | '2x1' | '2x2';

export type TileTheme = 'accent' | 'dark' | 'custom';

export type SoftwarePlatform = 'windows' | 'linux' | 'android' | 'web' | 'cross';

export interface TileConfig {
  id: string;
  appId: AppId | 'custom';
  label: string;
  size: TileSize;
  theme: TileTheme;
  customColor?: string;
  hidden?: boolean;
  customUrl?: string;
  customFolderId?: string;
  installedAppId?: string;
  installedPlatform?: SoftwarePlatform;
}

export interface InstalledApp {
  id: string;
  name: string;
  sourceName: string;
  kind: 'html' | 'url' | 'package' | 'apk-info';
  platform?: SoftwarePlatform;
  packageFormat?: string;
  htmlContent?: string;
  url?: string;
  color?: string;
  installedAt: number;
}

export type FileCategory = 'browse' | 'all' | 'images' | 'media' | 'docs' | 'archives' | 'apps';

export type AnimSpeed = 'smooth' | 'fast' | 'off';

export interface DeviceProfile {
  name: string;
  w: number;
  h: number;
  radius: number;
  bezel: number;
  notch: 'none' | 'punch' | 'notch' | 'island';
  full: boolean | null;
  status: boolean;
  nav: boolean;
  cols: number;
  ui: number;
  tileGap: number;
  tileRadius: number;
  wall: string;
  animSpeed: AnimSpeed;
  batterySaver: boolean;
  liveClockSeconds: boolean;
  clock24Hour: boolean;
  cursorSpeed: number;
  cursorScale: number;
}

export interface BatteryState {
  level: number;
  charging: boolean;
  supported: boolean;
}

export interface WeatherForecastDay {
  day: string;
  maxTemp: number;
  minTemp: number;
  icon: string;
}

export interface WeatherData {
  city: string;
  region: string;
  lat: number;
  lon: number;
  temp: number;
  humidity: number;
  windKmh: number;
  weatherCode: number;
  condition: string;
  icon: string;
  forecast: WeatherForecastDay[];
  updatedAt: number;
}

export type FileEntryType = 'file' | 'folder';

export interface FileEntry {
  id: string;
  name: string;
  type: FileEntryType;
  parentId: string; // 'root' for root directory
  mimeType: string;
  size: number;
  createdAt: number;
  updatedAt: number;
  trashed?: boolean;
  trashedAt?: number;
  originalParentId?: string;
  textContent?: string;
  hasBlob?: boolean;
}

export type FileStoreMap = Record<string, FileEntry>;

export type FileSortBy = 'name' | 'size' | 'date' | 'type';
export type FileSortDir = 'asc' | 'desc';
export type FileViewMode = 'list' | 'grid';

export interface BrowserTab {
  id: number;
  url: string;
  q: string;
}
