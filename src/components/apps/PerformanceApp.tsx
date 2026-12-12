import React, { useRef } from 'react';
import type { AnimSpeed, DeviceProfile } from '../../types/os';
import { PRESETS, WALLPAPERS } from '../../utils/optimizer';
import { AppHeader } from './StandardApps';

interface PerformanceAppProps {
  open: boolean;
  profile: DeviceProfile;
  accent: string;
  storageSummary: string;
  onUpdateProfile: (patch: Partial<DeviceProfile>, customMark?: boolean) => void;
  onApplyPreset: (presetName: string) => void;
  onUseMyPhone: () => void;
  onRotate: () => void;
  onSetAccent: (c: string) => void;
  onResetDevice: () => void;
  onClearFileCache: () => void;
  onBack: () => void;
}

export const PerformanceApp: React.FC<PerformanceAppProps> = ({
  open,
  profile,
  accent,
  storageSummary,
  onUpdateProfile,
  onApplyPreset,
  onUseMyPhone,
  onRotate,
  onSetAccent,
  onResetDevice,
  onClearFileCache,
  onBack,
}) => {
  const wallInputRef = useRef<HTMLInputElement>(null);
  const presetNames = [...Object.keys(PRESETS), 'My phone', 'Custom'];

  const handleCustomWallpaper = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateProfile({ wall: `url("${reader.result}")` });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-emulator" aria-hidden={!open}>
      <AppHeader title="Performance" onBack={onBack} />
      <div className="appbody pad emu">
        <div className="info">
          Device: {profile.name} · Screen {window.screen.width}×{window.screen.height} · Window{' '}
          {window.innerWidth}×{window.innerHeight} · {window.devicePixelRatio}x · Files {storageSummary}
        </div>

        <label htmlFor="emuPreset">Device preset</label>
        <select
          id="emuPreset"
          value={presetNames.includes(profile.name) ? profile.name : 'Custom'}
          onChange={(e) => onApplyPreset(e.target.value)}
        >
          {presetNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <button type="button" className="emubtn" onClick={onUseMyPhone}>
          📱 Use my phone
        </button>

        <div className="switch" style={{ marginTop: 12 }}>
          <span>Fullscreen (poori phone screen)</span>
          <button
            type="button"
            className={profile.full ? 'on' : ''}
            onClick={() => onUpdateProfile({ full: !profile.full })}
          >
            {profile.full ? 'ON' : 'OFF'}
          </button>
        </div>

        <label>Screen size (px) — frame mode mein</label>
        <div className="two">
          <input
            type="number"
            aria-label="Screen width"
            value={profile.w}
            onChange={(e) => onUpdateProfile({ w: +e.target.value }, true)}
          />
          <input
            type="number"
            aria-label="Screen height"
            value={profile.h}
            onChange={(e) => onUpdateProfile({ h: +e.target.value }, true)}
          />
        </div>
        <button type="button" className="emubtn gray" onClick={onRotate}>
          ⟳ Rotate
        </button>

        <label htmlFor="emuRadius">Corner radius: {profile.radius}px</label>
        <input
          id="emuRadius"
          type="range"
          min={0}
          max={60}
          value={profile.radius}
          onChange={(e) => onUpdateProfile({ radius: +e.target.value }, true)}
        />

        <label htmlFor="emuBezel">Bezel (frame): {profile.bezel}px</label>
        <input
          id="emuBezel"
          type="range"
          min={0}
          max={24}
          value={profile.bezel}
          onChange={(e) => onUpdateProfile({ bezel: +e.target.value }, true)}
        />

        <label htmlFor="emuNotch">Notch / camera</label>
        <select
          id="emuNotch"
          value={profile.notch}
          onChange={(e) =>
            onUpdateProfile({ notch: e.target.value as DeviceProfile['notch'] }, true)
          }
        >
          <option value="none">None</option>
          <option value="punch">Punch hole</option>
          <option value="notch">Notch</option>
          <option value="island">Island</option>
        </select>

        <div className="switch" style={{ marginTop: 12 }}>
          <span>Status bar</span>
          <button
            type="button"
            className={profile.status ? 'on' : ''}
            onClick={() => onUpdateProfile({ status: !profile.status })}
          >
            {profile.status ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="switch">
          <span>Navigation bar (◁ ○ □)</span>
          <button
            type="button"
            className={profile.nav ? 'on' : ''}
            onClick={() => onUpdateProfile({ nav: !profile.nav })}
          >
            {profile.nav ? 'ON' : 'OFF'}
          </button>
        </div>

        <label htmlFor="emuCols">Tile columns</label>
        <select
          id="emuCols"
          value={profile.cols}
          onChange={(e) => onUpdateProfile({ cols: +e.target.value })}
        >
          <option value={1}>1</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
          <option value={4}>4</option>
          <option value={5}>5</option>
        </select>

        <label htmlFor="emuUi">Tile / UI size: {profile.ui}%</label>
        <input
          id="emuUi"
          type="range"
          min={70}
          max={140}
          value={profile.ui}
          onChange={(e) => onUpdateProfile({ ui: +e.target.value })}
        />

        <label htmlFor="emuGap">Tile gap: {profile.tileGap}px</label>
        <input
          id="emuGap"
          type="range"
          min={2}
          max={16}
          value={profile.tileGap}
          onChange={(e) => onUpdateProfile({ tileGap: +e.target.value })}
        />

        <label htmlFor="emuTRad">Tile corner radius: {profile.tileRadius}px</label>
        <input
          id="emuTRad"
          type="range"
          min={0}
          max={20}
          value={profile.tileRadius}
          onChange={(e) => onUpdateProfile({ tileRadius: +e.target.value })}
        />

        <label htmlFor="emuAnim">Animation & Speed mode</label>
        <select
          id="emuAnim"
          value={profile.animSpeed}
          onChange={(e) => onUpdateProfile({ animSpeed: e.target.value as AnimSpeed })}
        >
          <option value="smooth">Smooth (Normal 0.25s)</option>
          <option value="fast">Fast (Snappy 0.1s)</option>
          <option value="off">Off (Zero-lag / Instant)</option>
        </select>

        <div className="switch" style={{ marginTop: 12 }}>
          <span>Battery Saver (stops bg polling & anims)</span>
          <button
            type="button"
            className={profile.batterySaver ? 'on' : ''}
            onClick={() => onUpdateProfile({ batterySaver: !profile.batterySaver })}
          >
            {profile.batterySaver ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="switch">
          <span>Live clock seconds</span>
          <button
            type="button"
            className={profile.liveClockSeconds ? 'on' : ''}
            onClick={() => onUpdateProfile({ liveClockSeconds: !profile.liveClockSeconds })}
          >
            {profile.liveClockSeconds ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="switch">
          <span>24-hour clock</span>
          <button
            type="button"
            className={profile.clock24Hour ? 'on' : ''}
            onClick={() => onUpdateProfile({ clock24Hour: !profile.clock24Hour })}
          >
            {profile.clock24Hour ? 'ON' : 'OFF'}
          </button>
        </div>

        <label htmlFor="emuCSpeed">Mouse cursor speed: {profile.cursorSpeed.toFixed(1)}x</label>
        <input
          id="emuCSpeed"
          type="range"
          min={0.5}
          max={3.0}
          step={0.1}
          value={profile.cursorSpeed}
          onChange={(e) => onUpdateProfile({ cursorSpeed: +e.target.value })}
        />

        <label htmlFor="emuCScale">Mouse cursor size: {profile.cursorScale}%</label>
        <input
          id="emuCScale"
          type="range"
          min={70}
          max={160}
          step={5}
          value={profile.cursorScale}
          onChange={(e) => onUpdateProfile({ cursorScale: +e.target.value })}
        />

        <label>Wallpaper</label>
        <div className="swatches">
          {WALLPAPERS.map((w) => (
            <button
              key={w}
              type="button"
              aria-label="Select wallpaper"
              className={`sw${w === profile.wall ? ' sel' : ''}`}
              style={{ background: w }}
              onClick={() => onUpdateProfile({ wall: w })}
            />
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <button type="button" className="emubtn" onClick={() => wallInputRef.current?.click()}>
            🖼 Custom Wallpaper
          </button>
          <input
            ref={wallInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleCustomWallpaper(f);
              e.target.value = '';
            }}
          />
        </div>

        <label htmlFor="emuAccent">Accent color</label>
        <input
          id="emuAccent"
          type="color"
          value={accent}
          onChange={(e) => onSetAccent(e.target.value)}
        />

        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button type="button" className="emubtn gray" onClick={onResetDevice}>
            Reset device
          </button>
          <button type="button" className="emubtn gray" style={{ background: '#7a1c1c' }} onClick={onClearFileCache}>
            Reset Files Storage
          </button>
        </div>
        <p style={{ opacity: 0.6, marginTop: 10, fontSize: 11 }}>
          Is app mein mouse cursor band rehta hai, seedha touch karo.
        </p>
      </div>
    </div>
  );
};
