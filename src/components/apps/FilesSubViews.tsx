import React, { useEffect, useRef, useState } from 'react';
import type { FileCategory, FileEntry, FileStoreMap } from '../../types/os';
import {
  type BrowserStorageInfo,
  MAX_STORAGE_QUOTA_BYTES,
  computeFolderSize,
  formatBytes,
  isTextMime,
} from '../../utils/fileSystem';
import {
  type StorageBreakdown,
  getFileVisualBadge,
  isArchiveName,
  isCodeBundleText,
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
        background: isSvgThumb ? '#161616' : badge.color,
        fontSize,
        border: isSvgThumb ? '1px solid #353535' : 'none',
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
            background: '#191919',
            border: '1px solid #2f2f2f',
            borderRadius: 4,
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
                  background: '#14321c',
                  border: '1px solid #2b6e3c',
                  color: '#8ce99a',
                  borderRadius: 3,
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
          background: '#191919',
          border: '1px solid #2b2b2b',
          borderRadius: 4,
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
              background: '#251717',
              border: '1px solid #4d2626',
              borderRadius: 4,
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
              style={{ background: '#a12', borderColor: '#a12' }}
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
                style={{ background: '#a12', borderColor: '#a12' }}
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
  onToCode: (entry: FileEntry) => void;
  onToHtml: (entry: FileEntry) => void;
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
  onToCode,
  onToHtml,
  onArchive,
  onDownload,
  onRename,
  onTrash,
  onClose,
}) => {
  const badge = getFileVisualBadge(entry);
  const folderStats = entry.type === 'folder' ? computeFolderSize(store, entry.id) : null;
  const isZip = isArchiveName(entry.name, entry.mimeType);
  const isBundle = entry.type === 'file' && isCodeBundleText(entry.textContent);
  const isConvertibleCode =
    !isZip &&
    entry.type === 'file' &&
    (isBundle || (isTextMime(entry.mimeType, entry.name) && !/\.html?$/i.test(entry.name)));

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
          background: '#1d1d1d',
          border: '1px solid #2a2a2a',
          borderRadius: 4,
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
          <>
            <button type="button" className="fm-btn accent" style={{ justifyContent: 'center' }} onClick={() => onExtract(entry)}>
              📂 Extract
            </button>
            <button type="button" className="fm-btn accent" style={{ justifyContent: 'center' }} onClick={() => onToCode(entry)}>
              💻 ZIP → Code
            </button>
            <button
              type="button"
              className="fm-btn accent"
              style={{ justifyContent: 'center', gridColumn: 'span 2' }}
              onClick={() => onToHtml(entry)}
            >
              🌐 ZIP → HTML
            </button>
          </>
        )}
        {isConvertibleCode && (
          <button
            type="button"
            className="fm-btn accent"
            style={{ justifyContent: 'center', gridColumn: 'span 2' }}
            onClick={() => onToHtml(entry)}
          >
            🌐 Code → HTML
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
          style={{ justifyContent: 'center', gridColumn: 'span 2', background: '#a12', borderColor: '#a12' }}
          onClick={() => onTrash(entry)}
        >
          🗑 Move to Trash
        </button>
      </div>
    </aside>
  );
};

interface ZipConverterStudioProps {
  zipEntries: FileEntry[];
  initialZipId?: string;
  onImportZipFile: (file: File) => Promise<FileEntry | null>;
  onCreateSampleZip: () => Promise<FileEntry | null>;
  onConvertZipToCode: (entry: FileEntry) => Promise<{ error?: string; entry?: FileEntry; fileCount?: number; codeText?: string }>;
  onConvertToHtml: (
    entry: FileEntry,
    overrideText?: string
  ) => Promise<{ error?: string; entry?: FileEntry; mode?: 'web-app' | 'source-viewer' }>;
  onOpenEntryInEditor: (entry: FileEntry) => void;
  onRunHtml: (name: string, html: string) => void;
  onDownloadEntry: (entry: FileEntry, overrideText?: string) => Promise<void>;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const ZipConverterStudio: React.FC<ZipConverterStudioProps> = ({
  zipEntries,
  initialZipId,
  onImportZipFile,
  onCreateSampleZip,
  onConvertZipToCode,
  onConvertToHtml,
  onOpenEntryInEditor,
  onRunHtml,
  onDownloadEntry,
  onToast,
  onClose,
}) => {
  const [selectedZipId, setSelectedZipId] = useState<string>(() => initialZipId || zipEntries[0]?.id || '');
  const [codeEntry, setCodeEntry] = useState<FileEntry | null>(null);
  const [codeText, setCodeText] = useState('');
  const [htmlEntry, setHtmlEntry] = useState<FileEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const zipUploadRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedZipId && zipEntries.length > 0) {
      setSelectedZipId(zipEntries[0].id);
    }
  }, [zipEntries, selectedZipId]);

  const activeZip = zipEntries.find((z) => z.id === selectedZipId) || null;

  const handleStep1ToCode = async (targetZip?: FileEntry | null) => {
    const zip = targetZip || activeZip;
    if (!zip) {
      onToast('Pehle ek .zip file select ya upload karo');
      return;
    }
    setBusy('ZIP ko Code mein convert kar rahe hain…');
    try {
      const res = await onConvertZipToCode(zip);
      if (res.error || !res.entry) {
        onToast(res.error || 'Conversion fail hua');
        return;
      }
      setCodeEntry(res.entry);
      setCodeText(res.codeText ?? res.entry.textContent ?? '');
      setHtmlEntry(null);
      onToast(`💻 Step 1 Complete: "${res.entry.name}" (${res.fileCount ?? 0} files)`);
    } finally {
      setBusy(null);
    }
  };

  const handleStep2ToHtml = async () => {
    const target = codeEntry || activeZip;
    if (!target) {
      onToast('Pehle .zip select karein ya Code generate karein');
      return;
    }
    setBusy('Code ko HTML file mein convert kar rahe hain…');
    try {
      const res = await onConvertToHtml(target, codeEntry ? codeText : undefined);
      if (res.error || !res.entry) {
        onToast(res.error || 'HTML conversion fail hua');
        return;
      }
      setHtmlEntry(res.entry);
      onToast(`🌐 Step 2 Complete: "${res.entry.name}" HTML ready ✓`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      data-testid="zip-converter-studio"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>🔄 .ZIP → Code → HTML Converter</div>
          <div style={{ fontSize: 11, opacity: 0.72 }}>
            Pehle .zip ko code mein badlein, phir standalone .html banayein
          </div>
        </div>
        <button type="button" className="fm-btn" aria-label="Close ZIP converter" onClick={onClose}>
          ✕
        </button>
      </div>

      {/* Step 1: Pick / Upload .ZIP */}
      <div style={{ background: '#171717', border: '1px solid #2e2e2e', borderRadius: 4, padding: 8 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: '#6cb6ff', marginBottom: 6 }}>
          STEP 1 · .ZIP File Select Ya Upload Karein
        </div>
        <select
          aria-label="Select ZIP file"
          value={selectedZipId}
          onChange={(e) => {
            setSelectedZipId(e.target.value);
            setCodeEntry(null);
            setCodeText('');
            setHtmlEntry(null);
          }}
          style={{
            width: '100%',
            background: '#111',
            color: '#fff',
            border: '1px solid #3c3c3c',
            borderRadius: 3,
            padding: '6px 8px',
            fontSize: 12,
            marginBottom: 6,
          }}
        >
          {zipEntries.length === 0 ? (
            <option value="">Koi .zip file nahi — niche se upload ya sample load karein</option>
          ) : (
            zipEntries.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name} ({formatBytes(z.size)})
              </option>
            ))
          )}
        </select>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
          <button
            type="button"
            className="fm-btn"
            onClick={() => zipUploadRef.current?.click()}
          >
            📥 Device .ZIP
          </button>
          <button
            type="button"
            className="fm-btn"
            onClick={async () => {
              const created = await onCreateSampleZip();
              if (created) {
                setSelectedZipId(created.id);
                setCodeEntry(null);
                setCodeText('');
                setHtmlEntry(null);
                onToast(`🗜 "${created.name}" ready ✓`);
              }
            }}
          >
            ⚡ Sample .ZIP
          </button>
          <input
            ref={zipUploadRef}
            type="file"
            accept=".zip,.apk,.jar,.cbz,.vsix,.xpi,.whl,.nupkg,.appx,.msix,.tar,.gz,.tgz,.rar,.7z,application/zip,application/x-zip-compressed,application/gzip,application/octet-stream"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const imported = await onImportZipFile(file);
              if (imported) {
                setSelectedZipId(imported.id);
                await handleStep1ToCode(imported);
              }
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="fm-btn accent"
            disabled={!activeZip || Boolean(busy)}
            onClick={() => handleStep1ToCode()}
          >
            💻 1. Convert .ZIP → Code
          </button>
          <button
            type="button"
            className="fm-btn"
            disabled={!activeZip || Boolean(busy)}
            onClick={async () => {
              if (!activeZip) return;
              setBusy('Direct HTML ban raha hai…');
              try {
                const res = await onConvertToHtml(activeZip);
                if (res.error || !res.entry) onToast(res.error || 'Fail');
                else {
                  setHtmlEntry(res.entry);
                  onToast(`🌐 "${res.entry.name}" ready ✓`);
                }
              } finally {
                setBusy(null);
              }
            }}
          >
            ⚡ Direct .ZIP → HTML
          </button>
        </div>
      </div>

      {/* Step 2: Code Bundle Preview & Edit -> Convert to HTML */}
      <div style={{ background: '#171717', border: '1px solid #2e2e2e', borderRadius: 4, padding: 8 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 6,
          }}
        >
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: '#6cb6ff',
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            STEP 2 · Converted Code {codeEntry ? `(${codeEntry.name})` : ''}
          </span>
          {codeEntry && (
            <button
              type="button"
              className="fm-btn"
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={() => {
                onClose();
                onOpenEntryInEditor(codeEntry);
              }}
            >
              ✏ Full Editor
            </button>
          )}
        </div>
        <textarea
          aria-label="Converted ZIP code editor"
          placeholder="Step 1 dabane par yahan .ZIP ka poora editable code aayega..."
          value={codeText}
          onChange={(e) => setCodeText(e.target.value)}
          style={{
            width: '100%',
            height: 92,
            background: '#111',
            color: '#d6e9ff',
            border: '1px solid #333',
            borderRadius: 3,
            padding: 8,
            fontSize: 11,
            lineHeight: 1.4,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            resize: 'vertical',
            marginBottom: 6,
          }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="fm-btn accent"
            disabled={(!codeEntry && !activeZip) || Boolean(busy)}
            onClick={handleStep2ToHtml}
          >
            🌐 2. Convert Code → HTML
          </button>
          {busy && <span style={{ fontSize: 11, opacity: 0.75 }}>{busy}</span>}
        </div>
      </div>

      {/* Step 3: Output HTML Result */}
      {htmlEntry && (
        <div
          data-testid="zip-studio-html-result"
          style={{
            background: '#13261a',
            border: '1px solid #2b6e3c',
            borderRadius: 4,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#8ce99a' }}>
            ✓ HTML File Saved: {htmlEntry.name} ({formatBytes(htmlEntry.size)})
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="fm-btn accent"
              onClick={() => {
                onClose();
                onRunHtml(htmlEntry.name, htmlEntry.textContent || '');
              }}
            >
              ▶ Run HTML
            </button>
            <button
              type="button"
              className="fm-btn"
              onClick={() => {
                onClose();
                onOpenEntryInEditor(htmlEntry);
              }}
            >
              📄 View Code
            </button>
            <button
              type="button"
              className="fm-btn"
              onClick={() => onDownloadEntry(htmlEntry)}
            >
              ⬇ Download .html
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

