import React, { useRef } from 'react';
import type { AppId, TileConfig } from '../../types/os';
import { ACCENTS } from '../../utils/optimizer';
import { AppHeader } from './StandardApps';

interface SettingsAppProps {
  open: boolean;
  mouseOn: boolean;
  accent: string;
  tiles: TileConfig[];
  storageSummary: string;
  onToggleMouse: () => void;
  onSetAccent: (c: string) => void;
  onOpenApp: (id: AppId) => void;
  onStartArrange: () => void;
  onShowTile: (id: string) => void;
  onResetTiles: () => void;
  onExportConfig: () => void;
  onImportConfig: (jsonText: string) => void;
  onBack: () => void;
}

export const SettingsApp: React.FC<SettingsAppProps> = ({
  open,
  mouseOn,
  accent,
  tiles,
  storageSummary,
  onToggleMouse,
  onSetAccent,
  onOpenApp,
  onStartArrange,
  onShowTile,
  onResetTiles,
  onExportConfig,
  onImportConfig,
  onBack,
}) => {
  const importRef = useRef<HTMLInputElement>(null);
  const hiddenTiles = tiles.filter((t) => t.hidden);

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-settings" aria-hidden={!open}>
      <AppHeader title="Settings" onBack={onBack} />
      <div className="appbody pad">
        <p style={{ marginBottom: 8, fontWeight: 600 }}>Mouse cursor</p>
        <div className="switch">
          <span>Show mouse cursor</span>
          <button type="button" className={mouseOn ? 'on' : ''} onClick={onToggleMouse}>
            {mouseOn ? 'ON' : 'OFF'}
          </button>
        </div>

        <p style={{ marginBottom: 8, fontWeight: 600 }}>Personalization · Accent color</p>
        <div className="accents" style={{ padding: '0 0 16px', alignItems: 'center' }}>
          {ACCENTS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Accent ${c}`}
              className={`dot${c === accent ? ' sel' : ''}`}
              style={{ background: c }}
              onClick={() => onSetAccent(c)}
            />
          ))}
          <input
            type="color"
            aria-label="Custom accent color"
            value={accent}
            onChange={(e) => onSetAccent(e.target.value)}
            style={{ width: 26, height: 22, border: 'none', background: 'transparent', cursor: 'pointer' }}
          />
        </div>

        <p style={{ marginBottom: 8, fontWeight: 600 }}>Device & Optimization</p>
        <div className="row" role="button" tabIndex={0} onClick={() => onOpenApp('emulator')}>
          <span>
            <b>Performance & Optimizer</b>
            <br />
            <small>Screen size, notch, columns, speed, cursor, wallpaper</small>
          </span>
          <span>›</span>
        </div>

        <p style={{ marginBottom: 8, fontWeight: 600, marginTop: 12 }}>Home screen</p>
        <div className="row" role="button" tabIndex={0} onClick={onStartArrange}>
          <span>Apps ki jagah, size aur color badlo</span>
          <span>›</span>
        </div>
        {hiddenTiles.length > 0 && (
          <div
            style={{
              background: 'var(--app-surface, #ffffff)',
              border: '1px solid var(--app-border-soft, #dcece2)',
              borderRadius: 10,
              padding: 10,
              marginBottom: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Hidden Tiles ({hiddenTiles.length})</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {hiddenTiles.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="getbtn"
                  style={{ fontSize: 11, padding: '4px 10px' }}
                  onClick={() => onShowTile(t.id)}
                >
                  + Show {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="row" role="button" tabIndex={0} onClick={onResetTiles} style={{ marginBottom: 14 }}>
          <span>Apps ka order aur size reset karo</span>
          <span>↺</span>
        </div>

        <p style={{ marginBottom: 8, fontWeight: 600 }}>Backup & Restore Setup</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button type="button" className="getbtn" style={{ flex: 1, padding: '9px 10px' }} onClick={onExportConfig}>
            ⬇ Export Setup
          </button>
          <button
            type="button"
            className="getbtn"
            style={{ flex: 1, padding: '9px 10px', background: 'var(--app-surface-3, #c9e8d5)', color: '#205238' }}
            onClick={() => importRef.current?.click()}
          >
            📥 Import Setup
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const txt = await f.text();
              onImportConfig(txt);
              e.target.value = '';
            }}
          />
        </div>

        <p style={{ marginBottom: 8, fontWeight: 600 }}>About</p>
        <p style={{ opacity: 0.8, lineHeight: 1.55 }}>
          WinMobile Emulator Edition v2.0
          <br />
          Build: browser-simulator
          <br />
          Browser: Google CSE (cx=d65a5c33c0ea64401)
          <br />
          Storage: Browser Storage (OPFS + IndexedDB · 20 GB) ({storageSummary})
          <br />© 2026 — made with 💙
        </p>
      </div>
    </div>
  );
};
