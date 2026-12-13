import React, { useEffect, useRef, useState } from 'react';
import type { AppId, FileEntry, InstalledApp, WeatherData } from '../../types/os';
import { loadBrowserKv, saveBrowserKv } from '../../utils/fileSystem';
import { searchWeatherCities } from '../../utils/systemInfo';

interface AppHeaderProps {
  title: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ({ title, onBack, rightSlot }) => (
  <div className="apptitle">
    <button type="button" className="back" aria-label={`Back from ${title}`} onClick={onBack}>
      ←
    </button>
    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      {title}
    </span>
    {rightSlot}
  </div>
);

export const ClockApp: React.FC<{
  open: boolean;
  timeSeconds: string;
  fullDate: string;
  use24Hour: boolean;
  onToggle24Hour: () => void;
  onBack: () => void;
}> = ({ open, timeSeconds, fullDate, use24Hour, onToggle24Hour, onBack }) => {
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);

  useEffect(() => {
    if (!swRunning) return;
    const start = Date.now() - swMs;
    const id = window.setInterval(() => setSwMs(Date.now() - start), 50);
    return () => clearInterval(id);
  }, [swRunning]);

  const swSec = Math.floor(swMs / 1000);
  const swMin = Math.floor(swSec / 60);
  const swCs = Math.floor((swMs % 1000) / 10);
  const swLabel = `${String(swMin).padStart(2, '0')}:${String(swSec % 60).padStart(2, '0')}.${String(swCs).padStart(2, '0')}`;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-clockapp" aria-hidden={!open}>
      <AppHeader
        title="Clock"
        onBack={onBack}
        rightSlot={
          <button
            type="button"
            className="getbtn"
            style={{ background: 'rgba(0,0,0,0.3)', fontSize: 11 }}
            onClick={onToggle24Hour}
          >
            {use24Hour ? '24h' : '12h'}
          </button>
        }
      />
      <div className="appbody pad" style={{ textAlign: 'center', paddingTop: 22 }}>
        <div className="fpc-subbar" style={{ textAlign: 'left' }}>
          <b style={{ fontSize: 13 }}>Local Time &amp; Stopwatch</b>
          <button type="button" className="getbtn" onClick={onToggle24Hour}>
            Format: {use24Hour ? '24h' : '12h'}
          </button>
        </div>
        <div style={{ fontSize: 44, fontWeight: 200, marginTop: 12 }} data-testid="clockapp-time">
          {timeSeconds}
        </div>
        <div style={{ opacity: 0.78, marginTop: 8 }}>{fullDate}</div>
        <div style={{ opacity: 0.62, marginTop: 4, fontSize: 11 }}>{tz}</div>

        <div
          style={{
            marginTop: 28,
            background: 'var(--app-surface, #ffffff)',
            border: '1px solid var(--app-border-soft, #dcece2)',
            borderRadius: 10,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 11, color: 'var(--app-muted, #658171)', marginBottom: 6, fontWeight: 700 }}>
            STOPWATCH
          </div>
          <div style={{ fontSize: 28, fontVariantNumeric: 'tabular-nums', fontWeight: 300 }}>
            {swLabel}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="getbtn"
              onClick={() => setSwRunning((r) => !r)}
            >
              {swRunning ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              className="getbtn"
              style={{ background: 'var(--app-surface-3, #c9e8d5)', color: '#205238' }}
              onClick={() => {
                setSwRunning(false);
                setSwMs(0);
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const WeatherApp: React.FC<{
  open: boolean;
  weather: WeatherData;
  loading: boolean;
  onRefresh: () => void;
  onUseGps: () => void;
  onSelectCity: (lat: number, lon: number, city: string, region: string) => void;
  onBack: () => void;
}> = ({ open, weather, loading, onRefresh, onUseGps, onSelectCity, onBack }) => {
  const [cityQuery, setCityQuery] = useState('');
  const [cityHits, setCityHits] = useState<Array<{ name: string; region: string; lat: number; lon: number }>>([]);
  const [searching, setSearching] = useState(false);

  const handleCitySearch = async () => {
    if (!cityQuery.trim()) return;
    setSearching(true);
    try {
      const hits = await searchWeatherCities(cityQuery);
      setCityHits(hits);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-weather" aria-hidden={!open}>
      <AppHeader
        title="Weather"
        onBack={onBack}
        rightSlot={
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="getbtn"
              style={{ background: 'rgba(0,0,0,0.3)', fontSize: 11, padding: '4px 8px' }}
              onClick={onUseGps}
              title="Use GPS location"
            >
              📍 GPS
            </button>
            <button
              type="button"
              className="getbtn"
              style={{ background: 'rgba(0,0,0,0.3)', fontSize: 11, padding: '4px 8px' }}
              onClick={onRefresh}
              title="Refresh weather"
            >
              {loading ? '…' : '↻'}
            </button>
          </div>
        }
      />
      <div className="appbody pad" style={{ textAlign: 'center', paddingTop: 16 }}>
        <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
          <input
            type="search"
            aria-label="Search city"
            placeholder="City badlo (e.g. Delhi, Mumbai)…"
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCitySearch();
            }}
            style={{
              flex: 1,
              minWidth: 160,
              background: 'var(--app-surface, #ffffff)',
              border: '1px solid var(--app-border, #cfe5d7)',
              borderRadius: 8,
              color: 'var(--app-text, #18362c)',
              padding: '7px 10px',
              fontSize: 12,
              outline: 'none',
            }}
          />
          <button type="button" className="getbtn" onClick={handleCitySearch}>
            {searching ? '…' : 'Search'}
          </button>
          <button
            type="button"
            className="getbtn"
            style={{ background: 'var(--app-surface-3, #c9e8d5)', color: '#205238' }}
            onClick={onUseGps}
            title="Use GPS location"
          >
            📍 GPS
          </button>
          <button
            type="button"
            className="getbtn"
            style={{ background: 'var(--app-surface-3, #c9e8d5)', color: '#205238' }}
            onClick={onRefresh}
            title="Refresh weather"
          >
            {loading ? '…' : '↻'}
          </button>
        </div>

        {cityHits.length > 0 && (
          <div style={{ marginBottom: 14, textAlign: 'left' }}>
            {cityHits.map((c) => (
              <div
                key={`${c.lat}-${c.lon}`}
                className="row"
                style={{ padding: '8px 10px', marginBottom: 4 }}
                onClick={() => {
                  onSelectCity(c.lat, c.lon, c.name, c.region);
                  setCityHits([]);
                  setCityQuery('');
                }}
              >
                <span>
                  <b>{c.name}</b> <small>{c.region}</small>
                </span>
                <span>›</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ fontSize: 64 }}>{weather.icon}</div>
        <div style={{ fontSize: 48, fontWeight: 200 }} data-testid="weather-temp">
          {weather.temp}°C
        </div>
        <div style={{ opacity: 0.85, margin: '4px 0 8px' }}>
          {weather.condition} · {weather.city}
          {weather.region ? `, ${weather.region}` : ''}
        </div>
        <div style={{ fontSize: 11, color: 'var(--app-muted, #658171)', marginBottom: 20 }}>
          💧 Humidity {weather.humidity}% · 💨 Wind {weather.windKmh} km/h
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-around',
            background: 'var(--app-surface, #ffffff)',
            border: '1px solid var(--app-border-soft, #dcece2)',
            borderRadius: 10,
            padding: '12px 6px',
          }}
        >
          {weather.forecast.map((d) => (
            <div key={d.day}>
              <div style={{ fontSize: 11, color: 'var(--app-muted, #658171)' }}>{d.day}</div>
              <div style={{ fontSize: 18, margin: '4px 0' }}>{d.icon}</div>
              <b>{d.maxTemp}°</b> <span style={{ opacity: 0.65, fontSize: 11 }}>{d.minTemp}°</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const CALC_KEYS = [
  'C',
  '(',
  ')',
  '÷',
  '7',
  '8',
  '9',
  '×',
  '4',
  '5',
  '6',
  '−',
  '1',
  '2',
  '3',
  '+',
  '0',
  '.',
  '⌫',
  '=',
];

function evaluateExpression(expr: string): string {
  const sanitized = expr.replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-');
  if (!/^[0-9+\-*/().\s]+$/.test(sanitized)) {
    throw new Error('Invalid');
  }
  const fn = new Function(`"use strict"; return (${sanitized});`);
  const res = fn();
  if (typeof res !== 'number' || !Number.isFinite(res)) {
    throw new Error('Invalid');
  }
  return String(Number(res.toPrecision(12)));
}

export const CalcApp: React.FC<{ open: boolean; onBack: () => void }> = ({ open, onBack }) => {
  const [expr, setExpr] = useState('');
  const [error, setError] = useState(false);

  const handleKey = (k: string) => {
    setError(false);
    if (k === 'C') {
      setExpr('');
      return;
    }
    if (k === '⌫') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (k === '=') {
      if (!expr) return;
      try {
        setExpr(evaluateExpression(expr));
      } catch {
        setExpr('');
        setError(true);
      }
      return;
    }
    setExpr((prev) => prev + k);
  };

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-calc" aria-hidden={!open}>
      <AppHeader title="Calculator" onBack={onBack} />
      <div className="appbody calc" style={{ padding: 0 }}>
        <div className="disp" data-testid="calc-display">
          {error ? 'Error' : expr || '0'}
        </div>
        <div className="keys">
          {CALC_KEYS.map((k) => {
            const cls = '÷×−+'.includes(k) ? 'op' : k === '=' ? 'eq' : '';
            return (
              <button key={k} type="button" className={cls} onClick={() => handleKey(k)}>
                {k}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const NotesApp: React.FC<{
  open: boolean;
  onBack: () => void;
  onSaveToFiles: (filename: string, text: string) => void;
  onToast: (msg: string) => void;
}> = ({ open, onBack, onSaveToFiles, onToast }) => {
  const [note, setNote] = useState(() => {
    try {
      return localStorage.getItem('winnote') || '';
    } catch {
      return '';
    }
  });
  const noteTouchedRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadBrowserKv<string>('winnote').then((saved) => {
      if (!active) return;
      if (typeof saved === 'string' && !noteTouchedRef.current) {
        setNote(saved);
        try {
          localStorage.setItem('winnote', saved);
        } catch {
          // ignore
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleChange = (val: string) => {
    noteTouchedRef.current = true;
    setNote(val);
    void saveBrowserKv('winnote', val);
    try {
      localStorage.setItem('winnote', val);
    } catch {
      // ignore
    }
  };

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-notes" aria-hidden={!open}>
      <AppHeader
        title="Notes"
        onBack={onBack}
        rightSlot={
          <button
            type="button"
            className="getbtn"
            style={{ background: 'rgba(0,0,0,0.3)', fontSize: 11 }}
            onClick={() => {
              const name = `Note_${new Date().toISOString().slice(0, 10)}.txt`;
              onSaveToFiles(name, note);
              onToast(`Documents/${name} saved ✓`);
            }}
          >
            Save to Files
          </button>
        }
      />
      <div className="appbody pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="fpc-subbar" style={{ marginBottom: 2 }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}>Quick Notes</span>
          <button
            type="button"
            className="getbtn"
            onClick={() => {
              const name = `Note_${new Date().toISOString().slice(0, 10)}.txt`;
              onSaveToFiles(name, note);
              onToast(`Documents/${name} saved ✓`);
            }}
          >
            Save to Files
          </button>
        </div>
        <textarea
          aria-label="Notes editor"
          placeholder="Write a note… (auto-saved locally)"
          value={note}
          onChange={(e) => handleChange(e.target.value)}
          style={{ flex: 1, height: 'auto' }}
        />
        <p style={{ color: 'var(--app-muted, #6b8e7c)', fontSize: 12, margin: 0 }}>
          Saved locally in browser storage. Click Save to Files to store a .txt copy in Documents.
        </p>
      </div>
    </div>
  );
};

const PHOTO_GRADIENTS = [
  '#e81123',
  '#107c10',
  '#0078d7',
  '#744da9',
  '#ca5010',
  '#038387',
  '#8e562e',
  '#40587c',
  '#000',
];

export const PhotosApp: React.FC<{
  open: boolean;
  imageFiles: FileEntry[];
  loadBlobUrl: (entry: FileEntry) => Promise<string | null>;
  onOpenInFiles: (entry: FileEntry) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}> = ({ open, imageFiles, loadBlobUrl, onOpenInFiles, onBack, onToast }) => {
  const [previews, setPreviews] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    let active = true;
    const urlsToRevoke: string[] = [];
    (async () => {
      const next: Record<string, string> = {};
      for (const f of imageFiles.slice(0, 18)) {
        const u = await loadBlobUrl(f);
        if (u) {
          next[f.id] = u;
          urlsToRevoke.push(u);
        }
      }
      if (active) setPreviews(next);
    })();
    return () => {
      active = false;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [open, imageFiles, loadBlobUrl]);

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-photos" aria-hidden={!open}>
      <AppHeader title="Photos" onBack={onBack} />
      <div className="appbody pad">
        {imageFiles.length > 0 && (
          <>
            <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.75, marginBottom: 6 }}>
              From Files ({imageFiles.length})
            </div>
            <div className="photos" style={{ marginBottom: 14 }}>
              {imageFiles.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  title={img.name}
                  onClick={() => onOpenInFiles(img)}
                  style={{ background: 'var(--app-surface-2, #e4f3eb)', border: '1px solid var(--app-border-soft, #dcece2)' }}
                >
                  {previews[img.id] ? (
                    <img
                      src={previews[img.id]}
                      alt={img.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <span style={{ fontSize: 10, color: 'var(--app-muted, #658171)' }}>{img.name}</span>
                  )}
                </button>
              ))}
            </div>
          </>
        )}
        <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.75, marginBottom: 6 }}>
          Gallery Presets
        </div>
        <div className="photos">
          {PHOTO_GRADIENTS.map((c, idx) => (
            <button
              key={c}
              type="button"
              aria-label={`Photo ${idx + 1}`}
              style={{ background: `linear-gradient(135deg,${c},#333)` }}
              onClick={() => onToast(`Photo ${idx + 1} opened 📷`)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

const APP_NAMES: Record<string, string> = {
  clockapp: 'Clock',
  weather: 'Weather',
  browser: 'Browser',
  calc: 'Calculator',
  notes: 'Notes',
  photos: 'Photos',
  files: 'Files',
  settings: 'Settings',
  emulator: 'Performance',
  apprunner: 'Installed App',
};

export const AppRunnerApp: React.FC<{
  open: boolean;
  app: InstalledApp | null;
  onUninstall: (appId: string) => void;
  onBack: () => void;
}> = ({ open, app, onUninstall, onBack }) => {
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div className={`appwin${open ? ' open' : ''}`} id="app-apprunner" aria-hidden={!open}>
      <AppHeader
        title={app?.name || 'App'}
        onBack={onBack}
        rightSlot={
          app ? (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="getbtn"
                style={{ background: 'rgba(0,0,0,0.3)', fontSize: 11, padding: '4px 8px' }}
                onClick={() => setReloadKey((k) => k + 1)}
                title="Reload app"
              >
                ↻
              </button>
              <button
                type="button"
                className="getbtn"
                style={{ background: '#a12', fontSize: 11, padding: '4px 8px' }}
                onClick={() => onUninstall(app.id)}
              >
                🗑 Uninstall
              </button>
            </div>
          ) : undefined
        }
      />
      <div className="appbody" style={{ display: 'flex', flexDirection: 'column', background: 'var(--app-bg, #f0faf4)' }}>
        {app && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 12px',
              background: 'var(--app-surface-2, #e4f3eb)',
              borderBottom: '1px solid var(--app-border, #cfe5d7)',
              fontSize: 12,
            }}
          >
            <b>{app.name}</b>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="getbtn"
                style={{ fontSize: 11, padding: '4px 9px' }}
                onClick={() => setReloadKey((k) => k + 1)}
                title="Reload app"
              >
                ↻ Reload
              </button>
              <button
                type="button"
                className="getbtn"
                style={{ background: '#b43d32', fontSize: 11, padding: '4px 9px' }}
                onClick={() => onUninstall(app.id)}
              >
                🗑 Uninstall
              </button>
            </div>
          </div>
        )}
        {!app ? (
          <div className="appbody pad" style={{ opacity: 0.7 }}>
            Koi app selected nahi hai.
          </div>
        ) : (
          <iframe
            key={`${app.id}-${reloadKey}`}
            title={app.name}
            sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
            srcDoc={app.htmlContent}
            src={app.htmlContent ? undefined : app.url}
            style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }}
          />
        )}
      </div>
    </div>
  );
};

export const RecentsApp: React.FC<{
  open: boolean;
  recents: AppId[];
  onOpenApp: (id: AppId) => void;
  onDropApp: (id: AppId) => void;
  onClearAll: () => void;
  onBack: () => void;
}> = ({ open, recents, onOpenApp, onDropApp, onClearAll, onBack }) => (
  <div className={`appwin${open ? ' open' : ''}`} id="app-recents" aria-hidden={!open}>
    <AppHeader title="Khule hue apps" onBack={onBack} />
    <div className="appbody pad">
      {recents.length === 0 ? (
        <p style={{ opacity: 0.7 }}>Koi app khula nahi hai.</p>
      ) : (
        <>
          {recents.map((id) => (
            <div key={id} className="row" onClick={() => onOpenApp(id)}>
              <b>{APP_NAMES[id] || id}</b>
              <button
                type="button"
                className="xbtn"
                aria-label={`Close ${APP_NAMES[id] || id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onDropApp(id);
                }}
              >
                ×
              </button>
            </div>
          ))}
          <button type="button" className="getbtn" onClick={onClearAll}>
            Sab band karo
          </button>
        </>
      )}
    </div>
  </div>
);
