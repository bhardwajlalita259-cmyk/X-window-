import React from 'react';
import type { FileCategory, FileEntry, FileStoreMap } from '../../types/os';
import {
  type BrowserStorageInfo,
  MAX_STORAGE_QUOTA_BYTES,
  computeFolderSize,
  formatBytes,
} from '../../utils/fileSystem';
import {
  type StorageBreakdown,
  getFileVisualBadge,
  isArchiveName,
  isInstallableEntry,
} from '../../utils/archiveAndApps';

interface FileTileIconProps {
  entry: FileEntry;
  size?: 'sm' | 'md' | 'lg';
  starred?: boolean;
}

export const FileTileIcon: React.FC<FileTileIconProps> = ({
  entry,
  size = 'sm',
  starred = false,
}) => {
  const badge = getFileVisualBadge(entry);
  const dim = size === 'lg' ? 54 : size === 'md' ? 46 : 34;
  const fontSize = size === 'lg' ? 13 : size === 'md' ? 11 : 10;

  const isSvgThumb =
    entry.type === 'file' &&
    entry.mimeType === 'image/svg+xml' &&
    Boolean(entry.textContent) &&
    (entry.textContent?.length || 0) < 60000;

  return (
    <div
      className="fm-tile-icon"
      style={{
        width: dim,
        height: dim,
        background: isSvgThumb ? 'var(--app-surface, #ffffff)' : badge.color,
        fontSize,
        border: isSvgThumb ? '1px solid var(--app-border, #cfe5d7)' : 'none',
      }}
      title={badge.categoryLabel}
    >
      {isSvgThumb ? (
        <img
          src={`data:image/svg+xml;utf8,${encodeURIComponent(entry.textContent || '')}`}
          alt=""
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <span>{badge.shortCode}</span>
      )}
      {starred && <span className="fm-tile-star">★</span>}
    </div>
  );
};

interface StorageAnalyzerViewProps {
  breakdown: StorageBreakdown;
  browserStorage?: BrowserStorageInfo | null;
  onRequestPersistence?: () => void;
  onSelectCategory: (cat: FileCategory) => void;
  onOpenFile: (entry: FileEntry) => void;
  onArchiveFile: (entry: FileEntry) => void;
  onTrashFile: (entry: FileEntry) => void;
  onEmptyTrash: () => void;
  onClose: () => void;
}

export const StorageAnalyzerView: React.FC<StorageAnalyzerViewProps> = ({
  breakdown,
  browserStorage,
  onRequestPersistence,
  onSelectCategory,
  onOpenFile,
  onArchiveFile,
  onTrashFile,
  onEmptyTrash,
  onClose,
}) => {
  const quotaMax = MAX_STORAGE_QUOTA_BYTES;
  const usedPct = Math.min(100, Math.round((breakdown.totalBytes / quotaMax) * 100));

  return (
    <div className="fm-list-scroll" data-testid="storage-analyzer">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Storage Analyzer</div>
          <div style={{ fontSize: 11, opacity: 0.72, fontVariantNumeric: 'tabular-nums' }}>
            {formatBytes(breakdown.totalBytes)} of 20 GB used ({usedPct}%) · {breakdown.fileCount} files,{' '}
            {breakdown.folderCount} folders
          </div>
        </div>
        <button type="button" className="fm-btn" onClick={onClose}>
          ✕ Close
        </button>
      </div>

      {/* Browser Storage Engine & Persistence Card */}
      {browserStorage && (
        <div
          data-testid="browser-storage-card"
          style={{
            background: 'var(--app-surface, #ffffff)',
            border: '1px solid var(--app-border, #cfe5d7)',
            borderRadius: 10,
            padding: 10,
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              Browser Storage Engine: {browserStorage.engine}
            </div>
            <div style={{ fontSize: 11, opacity: 0.72, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
              OS Quota: 20 GB ·{' '}
              {browserStorage.browserQuota !== null
                ? `Browser Origin Limit: ${formatBytes(browserStorage.browserQuota)}${
                    browserStorage.browserUsage !== null
                      ? ` (${formatBytes(browserStorage.browserUsage)} active)`
                      : ''
                  }`
                : 'Persistent local origin storage'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {browserStorage.persisted ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '4px 8px',
                  background: '#e1f4e9',
                  border: '1px solid #237b56',
                  color: '#176443',
                  borderRadius: 6,
                }}
              >
                🔒 Persistent
              </span>
            ) : (
              <button
                type="button"
                className="fm-btn accent"
                onClick={() => onRequestPersistence?.()}
              >
                🔒 Enable Persistence
              </button>
            )}
          </div>
        </div>
      )}

      {/* Multi-segment distribution bar */}
      <div
        style={{
          background: 'var(--app-surface, #ffffff)',
          border: '1px solid var(--app-border, #cfe5d7)',
          borderRadius: 10,
          padding: 10,
          marginBottom: 10,
        }}
      >
        <div className="fm-storage-bar" aria-label="Storage distribution bar">
          {breakdown.buckets.map((b) =>
            b.bytes > 0 ? (
              <div
                key={b.key}
                title={`${b.label}: ${formatBytes(b.bytes)} (${b.percent}%)`}
                style={{
                  width: `${Math.max(3, b.percent)}%`,
                  background: b.color,
                  height: '100%',
                }}
              />
            ) : null
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 8,
            fontSize: 10,
            opacity: 0.85,
          }}
        >
          {breakdown.buckets.map((b) => (
            <span key={b.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, background: b.color, display: 'inline-block', borderRadius: 1 }} />
              {b.label}
            </span>
          ))}
        </div>
      </div>

      {/* Interactive category breakdown cards */}
      <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
        {breakdown.buckets.map((b) => (
          <button
            key={b.key}
            type="button"
            className="fm-storage-card"
            onClick={() => b.filterCategory && onSelectCategory(b.filterCategory)}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <span
                style={{
                  width: 10,
                  height: 28,
                  background: b.color,
                  borderRadius: 2,
                  flexShrink: 0,
                }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{b.label}</div>
                <div style={{ fontSize: 11, opacity: 0.68, fontVariantNumeric: 'tabular-nums' }}>
                  {b.count} {b.count === 1 ? 'file' : 'files'}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{formatBytes(b.bytes)}</div>
              <div style={{ fontSize: 10, opacity: 0.65 }}>{b.percent}%</div>
            </div>
          </button>
        ))}

        {breakdown.trashCount > 0 && (
          <div
            style={{
              background: '#fdeeee',
              border: '1px solid #f5c9c5',
              color: '#6c2c26',
              borderRadius: 10,
              padding: '8px 10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 11 }}>
              <b>🗑 Trash:</b> {breakdown.trashCount} item(s) · {formatBytes(breakdown.trashBytes)}
            </div>
            <button
              type="button"
              className="fm-btn"
              style={{ background: '#c0392b', borderColor: '#c0392b', color: '#fff' }}
              onClick={onEmptyTrash}
            >
              Empty Trash
            </button>
          </div>
        )}
      </div>

      {/* Largest Files Top List */}
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Largest Files</div>
      {breakdown.largestFiles.length === 0 ? (
        <div style={{ fontSize: 11, opacity: 0.65 }}>Abhi koi file nahi hai.</div>
      ) : (
        <div style={{ display: 'grid', gap: 6 }}>
          {breakdown.largestFiles.map((file) => (
            <div key={file.id} className="fm-row" style={{ marginBottom: 0 }} onClick={() => onOpenFile(file)}>
              <FileTileIcon entry={file} size="sm" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {file.name}
                </div>
                <div style={{ fontSize: 11, opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>
                  {formatBytes(file.size)} · {getFileVisualBadge(file).categoryLabel}
                </div>
              </div>
              <button
                type="button"
                className="fm-btn"
                title={`Zip ${file.name}`}
                aria-label={`Zip ${file.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onArchiveFile(file);
                }}
              >
                🗜
              </button>
              <button
                type="button"
                className="fm-btn"
                title={`Trash ${file.name}`}
                aria-label={`Trash ${file.name}`}
                style={{ background: '#c0392b', borderColor: '#c0392b', color: '#fff' }}
                onClick={(e) => {
                  e.stopPropagation();
                  onTrashFile(file);
                }}
              >
                🗑
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface FileInspectorPanelProps {
  entry: FileEntry;
  store: FileStoreMap;
  pathLabel: string;
  isStarred: boolean;
  onToggleStar: (id: string) => void;
  onOpen: (entry: FileEntry) => void;
  onInstall: (entry: FileEntry) => void;
  onExtract: (entry: FileEntry) => void;
  onArchive: (entry: FileEntry) => void;
  onDownload: (entry: FileEntry) => void;
  onRename: (entry: FileEntry) => void;
  onTrash: (entry: FileEntry) => void;
  onClose: () => void;
}

export const FileInspectorPanel: React.FC<FileInspectorPanelProps> = ({
  entry,
  store,
  pathLabel,
  isStarred,
  onToggleStar,
  onOpen,
  onInstall,
  onExtract,
  onArchive,
  onDownload,
  onRename,
  onTrash,
  onClose,
}) => {
  const badge = getFileVisualBadge(entry);
  const folderStats = entry.type === 'folder' ? computeFolderSize(store, entry.id) : null;
  const isZip = isArchiveName(entry.name, entry.mimeType);

  return (
    <aside className="fm-inspector" aria-label="File inspector">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', opacity: 0.72 }}>
          INSPECTOR
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`fm-btn${isStarred ? ' accent' : ''}`}
            aria-label={isStarred ? `Unstar ${entry.name}` : `Star ${entry.name}`}
            onClick={() => onToggleStar(entry.id)}
          >
            {isStarred ? '★ Starred' : '☆ Star'}
          </button>
          <button type="button" className="fm-btn" aria-label="Close inspector" onClick={onClose}>
            ✕
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <FileTileIcon entry={entry} size="md" starred={isStarred} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              wordBreak: 'break-word',
            }}
          >
            {entry.name}
          </div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>{badge.categoryLabel}</div>
        </div>
      </div>

      <div
        style={{
          background: 'var(--app-bg, #f0faf4)',
          border: '1px solid var(--app-border-soft, #dcece2)',
          borderRadius: 10,
          padding: '7px 9px',
          fontSize: 11,
          display: 'grid',
          gap: 3,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ opacity: 0.65 }}>Location</span>
          <span style={{ textAlign: 'right', wordBreak: 'break-all' }}>{pathLabel || '/'}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ opacity: 0.65 }}>Size</span>
          <span>
            {entry.type === 'folder'
              ? `${folderStats?.count ?? 0} items (${formatBytes(folderStats?.bytes ?? 0)})`
              : formatBytes(entry.size)}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ opacity: 0.65 }}>Modified</span>
          <span>{new Date(entry.updatedAt).toLocaleDateString('en-IN')}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button type="button" className="fm-btn accent" style={{ justifyContent: 'center' }} onClick={() => onOpen(entry)}>
          📂 Open
        </button>
        <button type="button" className="fm-btn" style={{ justifyContent: 'center' }} onClick={() => onDownload(entry)}>
          ⬇ Export
        </button>
        {isInstallableEntry(entry) && (
          <button
            type="button"
            className="fm-btn accent"
            style={{ justifyContent: 'center', gridColumn: 'span 2' }}
            onClick={() => onInstall(entry)}
          >
            📲 Install App
          </button>
        )}
        {isZip && (
          <button
            type="button"
            className="fm-btn accent"
            style={{ justifyContent: 'center', gridColumn: 'span 2' }}
            onClick={() => onExtract(entry)}
          >
            📂 Extract
          </button>
        )}
        <button type="button" className="fm-btn" style={{ justifyContent: 'center' }} onClick={() => onArchive(entry)}>
          🗜 Archive
        </button>
        <button type="button" className="fm-btn" style={{ justifyContent: 'center' }} onClick={() => onRename(entry)}>
          ✏ Rename
        </button>
        <button
          type="button"
          className="fm-btn"
          style={{ justifyContent: 'center', gridColumn: 'span 2', background: '#c0392b', borderColor: '#c0392b', color: '#fff' }}
          onClick={() => onTrash(entry)}
        >
          🗑 Move to Trash
        </button>
      </div>
    </aside>
  );
};

