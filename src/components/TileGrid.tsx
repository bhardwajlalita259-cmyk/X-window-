import React, { useRef, useState } from 'react';
import type { AppId, TileConfig } from '../types/os';

interface TileGridProps {
  tiles: TileConfig[];
  cols: number;
  uiScale: number;
  arranging: boolean;
  clockTime: string;
  clockDate: string;
  weatherTemp: number;
  weatherCity: string;
  weatherIcon: string;
  onOpenApp: (appId: AppId) => void;
  onLaunchInstalledApp: (installedAppId: string) => void;
  onOpenFilesFolder: (folderId: string) => void;
  onOpenBrowserUrl: (url: string) => void;
  onSetArranging: (on: boolean) => void;
  onReorder: (fromId: string, toId: string) => void;
  onCycleTileSize: (id: string) => void;
  onToggleTileTheme: (id: string) => void;
  onToggleTileHidden: (id: string) => void;
  onAddCustomTile: (label: string, url: string) => void;
  onRemoveCustomTile: (id: string) => void;
  onResetTiles: () => void;
}

function renderTileIcon(tile: TileConfig) {
  switch (tile.appId) {
    case 'browser':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm7.93 9h-3.02a15.7 15.7 0 0 0-1.2-5.4A8.02 8.02 0 0 1 19.93 11zM12 4.06c.9 1.16 1.61 3.28 1.83 6.94h-3.66c.22-3.66.93-5.78 1.83-6.94zM4.29 13h3.02c.14 2.08.62 3.94 1.2 5.4A8.02 8.02 0 0 1 4.29 13zM7.31 6.6A15.7 15.7 0 0 0 6.11 11H3.09a8.02 8.02 0 0 1 4.22-4.4zM4.29 15a8.02 8.02 0 0 0 4.22 4.4c-.58-1.46-1.06-3.32-1.2-5.4h-3.02zm7.71 4.94c-.9-1.16-1.61-3.28-1.83-6.94h3.66c-.22 3.66-.93 5.78-1.83 6.94zm2.63-.54c.58-1.46 1.06-3.32 1.2-5.4h3.02a8.02 8.02 0 0 1-4.22 4.4z" />
        </svg>
      );
    case 'calc':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M19 2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-7 18H5v-4h7v4zm0-6H5v-4h7v4zm0-6H5V4h7v4zm7 12h-5v-4h5v4zm0-6h-5v-4h5v4zm0-6h-5V4h5v4z" />
        </svg>
      );
    case 'notes':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
        </svg>
      );
    case 'photos':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
        </svg>
      );
    case 'files':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#FFB300" aria-hidden="true">
          <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z" />
        </svg>
      );
    case 'settings':
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M19.14 12.94a7.5 7.5 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.4 7.4 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.61.22L2.65 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.5 7.5 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.42.34.61.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.5.42h3.84a.5.5 0 0 0 .5-.42l.36-2.54a7.4 7.4 0 0 0 1.62-.94l2.39.96c.24.1.5 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
        </svg>
      );
    default:
      if (tile.installedAppId) {
        if (tile.installedPlatform === 'windows') {
          return (
            <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
              <path d="M3 5.5L10.5 4.5v7H3v-6zm8.5-1.15L21 3v8.5h-9.5V4.35zM3 12.5h7.5v7L3 18.5v-6zm8.5 0H21V21l-9.5-1.35V12.5z" />
            </svg>
          );
        }
        if (tile.installedPlatform === 'android') {
          return (
            <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
              <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85a.637.637 0 0 0-.83.22l-1.88 3.24a11.43 11.43 0 0 0-8.94 0L5.65 5.67a.643.643 0 0 0-.87-.2c-.28.18-.37.54-.22.83L6.4 9.48A10.81 10.81 0 0 0 1 18h22a10.81 10.81 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
            </svg>
          );
        }
        if (tile.installedPlatform === 'linux') {
          return (
            <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
              <path d="M4 5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H4zm2.7 4.3l3.6 2.7-3.6 2.7-1.2-1.6L7 12l-1.5-1.1 1.2-1.6zM12 15h6v-2h-6v2z" />
            </svg>
          );
        }
        return (
          <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
            <path d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm11 2h2v2h2v2h-2v2h-2v-2h-2v-2h2v-2z" />
          </svg>
        );
      }
      if (tile.customFolderId) {
        return (
          <svg className="icon" viewBox="0 0 24 24" fill="#FFB300" aria-hidden="true">
            <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z" />
          </svg>
        );
      }
      return (
        <svg className="icon" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M3.9 12a5 5 0 0 1 5-5h3v2h-3a3 3 0 0 0 0 6h3v2h-3a5 5 0 0 1-5-5zm4.1 1h8v-2H8v2zm7.1-6h-3v2h3a3 3 0 0 1 0 6h-3v2h3a5 5 0 0 0 0-10z" />
        </svg>
      );
  }
}

export const TileGrid: React.FC<TileGridProps> = ({
  tiles,
  cols,
  uiScale,
  arranging,
  clockTime,
  clockDate,
  weatherTemp,
  weatherCity,
  weatherIcon,
  onOpenApp,
  onLaunchInstalledApp,
  onOpenFilesFolder,
  onOpenBrowserUrl,
  onSetArranging,
  onReorder,
  onCycleTileSize,
  onToggleTileTheme,
  onToggleTileHidden,
  onAddCustomTile,
  onRemoveCustomTile,
  onResetTiles,
}) => {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinLabel, setPinLabel] = useState('');
  const [pinUrl, setPinUrl] = useState('');

  const holdTimerRef = useRef<number | null>(null);
  const pointerInfoRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const swallowClickRef = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const visibleTiles = arranging ? tiles : tiles.filter((t) => !t.hidden);

  const handleTileClick = (tile: TileConfig) => {
    if (swallowClickRef.current) {
      swallowClickRef.current = false;
      return;
    }
    if (arranging) {
      if (!pickedId) {
        setPickedId(tile.id);
      } else {
        if (pickedId !== tile.id) {
          onReorder(pickedId, tile.id);
        }
        setPickedId(null);
      }
      return;
    }
    if (tile.appId === 'custom') {
      if (tile.installedAppId) {
        onLaunchInstalledApp(tile.installedAppId);
      } else if (tile.customFolderId) {
        onOpenFilesFolder(tile.customFolderId);
      } else if (tile.customUrl) {
        onOpenBrowserUrl(tile.customUrl);
      }
      return;
    }
    onOpenApp(tile.appId);
  };

  const handlePointerDown = (e: React.PointerEvent, tileId: string) => {
    if ((e.target as HTMLElement).closest('[data-tile-ctrl]')) return;
    swallowClickRef.current = false;
    pointerInfoRef.current = {
      id: tileId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    if (!arranging) {
      holdTimerRef.current = window.setTimeout(() => {
        onSetArranging(true);
        setPickedId(tileId);
        swallowClickRef.current = true;
        pointerInfoRef.current = null;
      }, 550);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const info = pointerInfoRef.current;
    if (!info) return;
    const dx = e.clientX - info.startX;
    const dy = e.clientY - info.startY;
    if (!info.moved && Math.hypot(dx, dy) < 10) return;
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!arranging) {
      pointerInfoRef.current = null;
      return;
    }
    info.moved = true;
    const z = uiScale / 100;
    setDragState({ id: info.id, dx: dx / z, dy: dy / z });
  };

  const handlePointerEnd = (e: React.PointerEvent) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const info = pointerInfoRef.current;
    pointerInfoRef.current = null;
    if (!info || !info.moved) return;

    setDragState(null);
    swallowClickRef.current = true;
    window.setTimeout(() => {
      swallowClickRef.current = false;
    }, 60);

    if (e.type === 'pointerup') {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const targetTile = el?.closest('[data-tile-id]') as HTMLElement | null;
      const targetId = targetTile?.dataset.tileId;
      if (targetId && targetId !== info.id) {
        onReorder(info.id, targetId);
      }
      setPickedId(null);
    }
  };

  return (
    <>
      <div
        ref={gridRef}
        id="tiles"
        className={`tiles${cols < 2 ? ' c1' : ''}${arranging ? ' arranging' : ''}`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        {visibleTiles.map((tile) => {
          const isDragging = dragState?.id === tile.id;
          const sizeClass = tile.size === '2x1' ? ' wide' : tile.size === '2x2' ? ' large' : '';
          const themeClass = tile.theme === 'dark' ? ' dark' : '';
          const pickedClass = pickedId === tile.id ? ' picked' : '';
          const dragClass = isDragging ? ' dragging' : '';

          const style: React.CSSProperties = {
            ...(tile.theme === 'custom' && tile.customColor ? { background: tile.customColor } : {}),
            ...(tile.hidden ? { opacity: 0.45 } : {}),
            ...(isDragging
              ? { transform: `translate(${dragState.dx}px, ${dragState.dy}px)`, pointerEvents: 'none' }
              : {}),
          };

          return (
            <div
              key={tile.id}
              data-tile-id={tile.id}
              data-app={tile.appId}
              role="button"
              tabIndex={0}
              aria-label={tile.label}
              className={`tile${sizeClass}${themeClass}${pickedClass}${dragClass}`}
              style={style}
              onClick={() => handleTileClick(tile)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleTileClick(tile);
                }
              }}
              onPointerDown={(e) => handlePointerDown(e, tile.id)}
            >
              {arranging && (
                <div
                  data-tile-ctrl="1"
                  style={{
                    position: 'absolute',
                    top: 3,
                    right: 3,
                    display: 'flex',
                    gap: 3,
                    zIndex: 4,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Resize ${tile.label}`}
                    title={`Size: ${tile.size}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCycleTileSize(tile.id);
                    }}
                    style={{
                      background: 'rgba(0,0,0,0.65)',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.35)',
                      borderRadius: 3,
                      fontSize: 9,
                      padding: '1px 4px',
                      cursor: 'pointer',
                    }}
                  >
                    {tile.size}
                  </button>
                  <button
                    type="button"
                    aria-label={`Toggle color ${tile.label}`}
                    title="Color badlo"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleTileTheme(tile.id);
                    }}
                    style={{
                      background: 'rgba(0,0,0,0.65)',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.35)',
                      borderRadius: 3,
                      fontSize: 9,
                      padding: '1px 4px',
                      cursor: 'pointer',
                    }}
                  >
                    🎨
                  </button>
                  {tile.appId === 'custom' ? (
                    <button
                      type="button"
                      aria-label={`Remove ${tile.label}`}
                      title="Remove tile"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveCustomTile(tile.id);
                      }}
                      style={{
                        background: 'rgba(180,20,20,0.85)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 3,
                        fontSize: 9,
                        padding: '1px 4px',
                        cursor: 'pointer',
                      }}
                    >
                      ×
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={tile.hidden ? `Show ${tile.label}` : `Hide ${tile.label}`}
                      title={tile.hidden ? 'Show tile' : 'Hide tile'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTileHidden(tile.id);
                      }}
                      style={{
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        border: '1px solid rgba(255,255,255,0.35)',
                        borderRadius: 3,
                        fontSize: 9,
                        padding: '1px 4px',
                        cursor: 'pointer',
                      }}
                    >
                      {tile.hidden ? '👁' : '−'}
                    </button>
                  )}
                </div>
              )}

              {tile.appId === 'clockapp' ? (
                <>
                  <div>
                    <div className="live">{clockTime}</div>
                    <div className="sub">{clockDate}</div>
                  </div>
                  <div className="name">{tile.label}</div>
                </>
              ) : tile.appId === 'weather' ? (
                <>
                  <div>
                    <div className="live">{weatherTemp}°</div>
                    <div className="sub">
                      {weatherCity} {weatherIcon}
                    </div>
                  </div>
                  <div className="name">{tile.label}</div>
                </>
              ) : (
                <>
                  {renderTileIcon(tile)}
                  <div className="name">{tile.label}</div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {arranging && showPinForm && (
        <div
          style={{
            background: '#222',
            borderTop: '1px solid #3a3a3a',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600 }}>Naya Web Tile Pin Karo</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              placeholder="Tile naam (e.g. YouTube)"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              style={{
                flex: 1,
                background: '#141414',
                border: '1px solid #444',
                color: '#fff',
                padding: '5px 8px',
                borderRadius: 4,
                fontSize: 12,
              }}
            />
            <input
              type="text"
              placeholder="URL (e.g. youtube.com)"
              value={pinUrl}
              onChange={(e) => setPinUrl(e.target.value)}
              style={{
                flex: 1,
                background: '#141414',
                border: '1px solid #444',
                color: '#fff',
                padding: '5px 8px',
                borderRadius: 4,
                fontSize: 12,
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="getbtn"
              onClick={() => {
                if (!pinLabel.trim() || !pinUrl.trim()) return;
                onAddCustomTile(pinLabel.trim(), pinUrl.trim());
                setPinLabel('');
                setPinUrl('');
                setShowPinForm(false);
              }}
            >
              Pin Tile
            </button>
            <button
              type="button"
              className="getbtn"
              style={{ background: '#444' }}
              onClick={() => setShowPinForm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className={`arrangebar${arranging ? ' show' : ''}`}>
        <span style={{ flex: 1 }}>Drag ya tap se move karo · Size/Color badlo</span>
        <button
          type="button"
          style={{ background: '#444' }}
          onClick={() => setShowPinForm((v) => !v)}
        >
          + Pin
        </button>
        <button type="button" style={{ background: '#444' }} onClick={onResetTiles}>
          Reset
        </button>
        <button
          type="button"
          onClick={() => {
            setPickedId(null);
            setShowPinForm(false);
            onSetArranging(false);
          }}
        >
          Done
        </button>
      </div>
    </>
  );
};
