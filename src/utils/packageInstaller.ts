import { strFromU8, unzipSync } from 'fflate';
import type { FileEntry, InstalledApp, SoftwarePlatform } from '../types/os';
import { makeId } from './fileSystem';

export interface DetectedPackageMeta {
  platform: SoftwarePlatform;
  format: string;
  color: string;
  badge: string;
  installable: boolean;
}

const PLATFORM_COLORS: Record<SoftwarePlatform, string> = {
  windows: '#0078D7',
  linux: '#CA5010',
  android: '#107C10',
  web: '#744DA9',
  cross: '#038387',
};

const PLATFORM_BADGES: Record<SoftwarePlatform, string> = {
  windows: '⊞ Windows',
  linux: '🐧 Linux',
  android: '🤖 Android',
  web: '🌐 Web',
  cross: '⚙ Cross-Platform',
};

const PACKAGE_EXTENSION_RULES: Array<{
  ext: string;
  platform: SoftwarePlatform;
  format: string;
}> = [
  // Multi-part Linux extensions first
  { ext: '.tar.gz', platform: 'linux', format: 'Linux Tarball (.tar.gz)' },
  { ext: '.tar.xz', platform: 'linux', format: 'Linux Tarball (.tar.xz)' },
  { ext: '.winapp.json', platform: 'web', format: 'WinMobile App Manifest' },
  // Windows
  { ext: '.exe', platform: 'windows', format: 'Windows Executable (.exe)' },
  { ext: '.msi', platform: 'windows', format: 'Windows Installer (.msi)' },
  { ext: '.msix', platform: 'windows', format: 'Windows MSIX Package' },
  { ext: '.appx', platform: 'windows', format: 'Windows AppX Package' },
  { ext: '.hta', platform: 'windows', format: 'Windows HTML App (.hta)' },
  { ext: '.bat', platform: 'windows', format: 'Windows Batch Script (.bat)' },
  { ext: '.cmd', platform: 'windows', format: 'Windows Command Script (.cmd)' },
  { ext: '.ps1', platform: 'windows', format: 'PowerShell Script (.ps1)' },
  // Linux
  { ext: '.deb', platform: 'linux', format: 'Debian / Ubuntu Package (.deb)' },
  { ext: '.rpm', platform: 'linux', format: 'RedHat / Fedora Package (.rpm)' },
  { ext: '.appimage', platform: 'linux', format: 'Linux AppImage' },
  { ext: '.snap', platform: 'linux', format: 'Linux Snap Package' },
  { ext: '.flatpak', platform: 'linux', format: 'Linux Flatpak Bundle' },
  { ext: '.tgz', platform: 'linux', format: 'Linux Tarball (.tgz)' },
  { ext: '.txz', platform: 'linux', format: 'Linux Tarball (.txz)' },
  { ext: '.sh', platform: 'linux', format: 'Linux Shell Script (.sh)' },
  { ext: '.desktop', platform: 'linux', format: 'Linux Desktop Launcher' },
  // Android
  { ext: '.apk', platform: 'android', format: 'Android APK Package' },
  { ext: '.aab', platform: 'android', format: 'Android App Bundle (.aab)' },
  { ext: '.xapk', platform: 'android', format: 'Android XAPK Package' },
  { ext: '.apks', platform: 'android', format: 'Android Split APKs' },
  // Web & Cross-platform
  { ext: '.html', platform: 'web', format: 'Web HTML5 App' },
  { ext: '.htm', platform: 'web', format: 'Web HTML5 App' },
  { ext: '.wma', platform: 'web', format: 'WinMobile App (.wma)' },
  { ext: '.zip', platform: 'cross', format: 'ZIP App / Software Archive' },
  { ext: '.jar', platform: 'cross', format: 'Java Archive (.jar)' },
  { ext: '.wasm', platform: 'cross', format: 'WebAssembly App (.wasm)' },
];

export function detectSoftwarePackageMeta(filename: string): DetectedPackageMeta {
  const lower = filename.toLowerCase();
  for (const rule of PACKAGE_EXTENSION_RULES) {
    if (lower.endsWith(rule.ext)) {
      return {
        platform: rule.platform,
        format: rule.format,
        color: PLATFORM_COLORS[rule.platform],
        badge: PLATFORM_BADGES[rule.platform],
        installable: true,
      };
    }
  }
  return {
    platform: 'cross',
    format: 'Unknown File',
    color: PLATFORM_COLORS.cross,
    badge: PLATFORM_BADGES.cross,
    installable: false,
  };
}

export function stripPackageExtension(filename: string): string {
  return (
    filename.replace(
      /\.(winapp\.json|tar\.gz|tar\.xz|html?|wma|zip|apk|aab|xapk|apks|exe|msi|msix|appx|hta|bat|cmd|ps1|deb|rpm|appimage|snap|flatpak|tgz|txz|sh|desktop|jar|wasm)$/i,
      ''
    ) || filename
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export interface PeHeaderInfo {
  valid: boolean;
  arch: string;
  subsystem: string;
  sections: number;
  compiledAt?: string;
}

export function parsePeHeader(bytes: Uint8Array): PeHeaderInfo {
  if (bytes.byteLength < 64 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
    return { valid: false, arch: 'Unknown', subsystem: 'Unknown', sections: 0 };
  }
  const peOffset = readUint32LE(bytes, 0x3c);
  if (
    peOffset + 24 > bytes.byteLength ||
    bytes[peOffset] !== 0x50 ||
    bytes[peOffset + 1] !== 0x45 ||
    bytes[peOffset + 2] !== 0x00 ||
    bytes[peOffset + 3] !== 0x00
  ) {
    return { valid: false, arch: 'DOS / MZ Binary', subsystem: 'Legacy / Stub', sections: 0 };
  }

  const machine = readUint16LE(bytes, peOffset + 4);
  const sections = readUint16LE(bytes, peOffset + 6);
  const timestamp = readUint32LE(bytes, peOffset + 8);
  const optHeaderSize = readUint16LE(bytes, peOffset + 20);

  const archMap: Record<number, string> = {
    0x014c: 'x86 (32-bit)',
    0x8664: 'x64 (AMD64)',
    0xaa64: 'ARM64',
    0x01c4: 'ARM Thumb-2',
  };
  let subsystem = 'Windows Native';
  if (optHeaderSize >= 70 && peOffset + 24 + 70 <= bytes.byteLength) {
    const subCode = readUint16LE(bytes, peOffset + 24 + 68);
    if (subCode === 2) subsystem = 'Windows GUI';
    else if (subCode === 3) subsystem = 'Windows Console (CUI)';
    else if (subCode === 1) subsystem = 'Windows Native Driver';
  }

  return {
    valid: true,
    arch: archMap[machine] || `0x${machine.toString(16)}`,
    subsystem,
    sections,
    compiledAt: timestamp > 0 ? new Date(timestamp * 1000).toISOString().slice(0, 10) : undefined,
  };
}

export interface ElfHeaderInfo {
  valid: boolean;
  bits: '32-bit' | '64-bit' | 'Unknown';
  arch: string;
  isAppImage: boolean;
}

export function parseElfHeader(bytes: Uint8Array): ElfHeaderInfo {
  if (
    bytes.byteLength < 20 ||
    bytes[0] !== 0x7f ||
    bytes[1] !== 0x45 ||
    bytes[2] !== 0x4c ||
    bytes[3] !== 0x46
  ) {
    return { valid: false, bits: 'Unknown', arch: 'Unknown', isAppImage: false };
  }
  const cls = bytes[4];
  const endian = bytes[5]; // 1 = little, 2 = big
  const bits = cls === 2 ? '64-bit' : cls === 1 ? '32-bit' : 'Unknown';
  const machine = endian === 2 ? readUint16BE(bytes, 18) : readUint16LE(bytes, 18);
  const archMap: Record<number, string> = {
    0x03: 'x86',
    0x28: 'ARM',
    0x3e: 'x86_64',
    0xb7: 'AArch64 (ARM64)',
    0xf3: 'RISC-V',
  };
  const isAppImage = bytes[8] === 0x41 && bytes[9] === 0x49 && bytes[10] === 0x02;
  return {
    valid: true,
    bits,
    arch: archMap[machine] || `Machine 0x${machine.toString(16)}`,
    isAppImage,
  };
}

export interface DebArchiveInfo {
  valid: boolean;
  debianBinaryVersion?: string;
  members: Array<{ name: string; size: number }>;
}

export function parseDebArchive(bytes: Uint8Array): DebArchiveInfo {
  const magic = '!<arch>\n';
  if (bytes.byteLength < 8) return { valid: false, members: [] };
  const head = strFromU8(bytes.subarray(0, 8));
  if (head !== magic) return { valid: false, members: [] };

  const members: Array<{ name: string; size: number }> = [];
  let debianBinaryVersion: string | undefined;
  let pos = 8;

  while (pos + 60 <= bytes.byteLength) {
    const rawName = strFromU8(bytes.subarray(pos, pos + 16)).trim().replace(/\/$/, '');
    const sizeText = strFromU8(bytes.subarray(pos + 48, pos + 58)).trim();
    const size = Number.parseInt(sizeText, 10);
    if (!Number.isFinite(size) || size < 0) break;
    pos += 60;
    const dataEnd = Math.min(bytes.byteLength, pos + size);
    if (rawName === 'debian-binary') {
      debianBinaryVersion = strFromU8(bytes.subarray(pos, dataEnd)).trim();
    }
    members.push({ name: rawName || 'member', size });
    pos += size + (size % 2);
  }

  return { valid: true, debianBinaryVersion, members };
}

export interface RpmHeaderInfo {
  valid: boolean;
  rpmVersion: string;
  packageName: string;
}

export function parseRpmHeader(bytes: Uint8Array): RpmHeaderInfo {
  if (
    bytes.byteLength < 96 ||
    bytes[0] !== 0xed ||
    bytes[1] !== 0xab ||
    bytes[2] !== 0xee ||
    bytes[3] !== 0xdb
  ) {
    return { valid: false, rpmVersion: 'Unknown', packageName: '' };
  }
  const major = bytes[4];
  const minor = bytes[5];
  const nameBytes = bytes.subarray(10, 76);
  const zeroIdx = nameBytes.indexOf(0);
  const packageName = strFromU8(zeroIdx >= 0 ? nameBytes.subarray(0, zeroIdx) : nameBytes).trim();
  return {
    valid: true,
    rpmVersion: `${major}.${minor}`,
    packageName,
  };
}

export function parseDesktopEntry(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('[')) continue;
    const eq = line.indexOf('=');
    if (eq > 0) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (!(k in result)) result[k] = v;
    }
  }
  return result;
}

export function parseWasmHeader(bytes: Uint8Array): { valid: boolean; version: number } {
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x73 &&
    bytes[3] === 0x6d
  ) {
    return { valid: true, version: readUint32LE(bytes, 4) };
  }
  return { valid: false, version: 0 };
}

function buildPackageConsoleHtml(opts: {
  title: string;
  filename: string;
  platform: SoftwarePlatform;
  format: string;
  color: string;
  badge: string;
  sizeBytes: number;
  iconDataUri?: string;
  details: Array<[string, string]>;
  contents?: Array<{ path: string; size: number }>;
  note: string;
}): string {
  const detailRows = opts.details
    .map(
      ([k, v]) =>
        `<tr><td style="opacity:.7;padding:5px 8px;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:5px 8px;word-break:break-word"><b>${escapeHtml(v)}</b></td></tr>`
    )
    .join('');

  const contentList =
    opts.contents && opts.contents.length > 0
      ? `<div style="margin-top:12px">
          <div style="font-size:12px;font-weight:700;margin-bottom:6px">Package Contents (${opts.contents.length} entries)</div>
          <div style="max-height:200px;overflow:auto;background:#101010;border:1px solid #2d2d2d;border-radius:4px;padding:6px 8px;font-size:11px;font-family:monospace">
            ${opts.contents
              .slice(0, 40)
              .map(
                (it) =>
                  `<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid #1d1d1d"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(it.path)}</span><span style="opacity:.65;flex-shrink:0">${it.size} B</span></div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const iconEl = opts.iconDataUri
    ? `<img src="${opts.iconDataUri}" alt="" style="width:44px;height:44px;border-radius:8px;object-fit:cover;background:#fff;flex-shrink:0" />`
    : `<div style="width:44px;height:44px;border-radius:8px;background:rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0">${
        opts.platform === 'windows'
          ? '⊞'
          : opts.platform === 'linux'
          ? '🐧'
          : opts.platform === 'android'
          ? '🤖'
          : '📦'
      }</div>`;

  return `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#121212;color:#f1f1f1;font-family:Segoe UI,system-ui,sans-serif">
  <div style="background:${escapeHtml(opts.color)};padding:14px;border-radius:6px;display:flex;align-items:center;gap:12px;margin-bottom:14px">
    ${iconEl}
    <div style="min-width:0">
      <div style="font-size:11px;opacity:.9;font-weight:600">${escapeHtml(opts.badge)} · Installed</div>
      <h2 style="margin:2px 0 0;font-size:18px;word-break:break-word">${escapeHtml(opts.title)}</h2>
      <div style="font-size:11px;opacity:.85">${escapeHtml(opts.filename)}</div>
    </div>
  </div>
  <div style="background:#1c1c1c;border:1px solid #2e2e2e;border-radius:6px;padding:10px;margin-bottom:12px">
    <div style="font-size:12px;font-weight:700;margin-bottom:6px">Package Metadata</div>
    <table style="width:100%;border-collapse:collapse;font-size:12px">${detailRows}</table>
  </div>
  <div style="background:#19232d;border:1px solid #2b435a;border-radius:6px;padding:10px;font-size:12px;line-height:1.5">
    ${escapeHtml(opts.note)}
  </div>
  ${contentList}
</body>
</html>`;
}

function buildScriptRunnerHtml(opts: {
  title: string;
  filename: string;
  platform: SoftwarePlatform;
  badge: string;
  color: string;
  scriptText: string;
}): string {
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:14px;background:#101010;color:#eee;font-family:Segoe UI,system-ui,sans-serif">
  <div style="background:${escapeHtml(opts.color)};padding:12px 14px;border-radius:6px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:8px">
    <div>
      <div style="font-size:11px;opacity:.9">${escapeHtml(opts.badge)} Script</div>
      <h2 style="margin:2px 0 0;font-size:16px">${escapeHtml(opts.title)}</h2>
    </div>
    <button type="button" onclick="runSim()" style="background:#111;color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:4px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer">▶ Simulate Run</button>
  </div>
  <pre style="background:#191919;border:1px solid #2d2d2d;border-radius:6px;padding:10px;font-size:12px;line-height:1.45;overflow:auto;max-height:200px;margin:0 0 12px"><code>${escapeHtml(opts.scriptText)}</code></pre>
  <div style="background:#050505;border:1px solid #2b2b2b;border-radius:6px;padding:10px;font-family:monospace;font-size:12px;color:#7ee787;min-height:80px;white-space:pre-wrap" id="out">$ Ready: ${escapeHtml(opts.filename)}</div>
  <script>
    var src = ${JSON.stringify(opts.scriptText)};
    function runSim() {
      var lines = src.split(/\\r?\\n/).map(function(l){return l.trim()}).filter(function(l){return l && !l.startsWith('#') && !l.startsWith('REM') && !l.startsWith('@echo off')});
      var output = ['> Executing ' + ${JSON.stringify(opts.filename)} + ' in WinMobile Sandbox...'];
      lines.forEach(function(l){
        var m = /^(?:echo|Write-Output)\\s+(.+)$/i.exec(l);
        if (m) output.push(m[1].replace(/^["']|["']$/g, ''));
        else output.push('[cmd] ' + l);
      });
      output.push('> Done (exit 0)');
      document.getElementById('out').textContent = output.join('\\n');
    }
  </script>
</body>
</html>`;
}

function buildWasmRunnerHtml(title: string, filename: string, bytes: Uint8Array): string {
  const b64 = uint8ToBase64(bytes);
  return `<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#121212;color:#eee;font-family:Segoe UI,sans-serif">
  <div style="background:#038387;padding:12px 14px;border-radius:6px;margin-bottom:12px">
    <div style="font-size:11px;opacity:.9">⚙ WebAssembly App (.wasm)</div>
    <h2 style="margin:2px 0 0;font-size:17px">${escapeHtml(title)}</h2>
    <div style="font-size:11px;opacity:.85">${escapeHtml(filename)} · ${bytes.byteLength} B</div>
  </div>
  <div id="status" style="font-size:12px;margin-bottom:10px;color:#ffd24d">Loading WebAssembly module…</div>
  <div id="exports" style="display:flex;flex-direction:column;gap:8px"></div>
  <script>
    (async function(){
      var b64 = ${JSON.stringify(b64)};
      var bin = atob(b64);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      try {
        var mod = await WebAssembly.instantiate(arr.buffer, {});
        var ex = mod.instance.exports;
        var keys = Object.keys(ex);
        document.getElementById('status').style.color = '#6fdc6f';
        document.getElementById('status').textContent = '✓ Module loaded · ' + keys.length + ' export(s)';
        var wrap = document.getElementById('exports');
        keys.forEach(function(k){
          var row = document.createElement('div');
          row.style.cssText = 'background:#1e1e1e;border:1px solid #333;border-radius:6px;padding:8px 10px;font-size:12px';
          if (typeof ex[k] === 'function') {
            row.innerHTML = '<b>' + k + '()</b> <button style="margin-left:8px;background:#0078D7;color:#fff;border:none;border-radius:4px;padding:3px 8px;cursor:pointer">Call</button> <span style="margin-left:8px;opacity:.85"></span>';
            var btn = row.querySelector('button');
            var out = row.querySelector('span');
            btn.onclick = function(){ try { out.textContent = '= ' + String(ex[k](2, 3)); } catch(e) { out.textContent = 'Err: ' + e.message; } };
          } else {
            row.textContent = k + ' (' + typeof ex[k] + ')';
          }
          wrap.appendChild(row);
        });
      } catch (e) {
        document.getElementById('status').style.color = '#ff7b7b';
        document.getElementById('status').textContent = 'WASM note: ' + e.message;
      }
    })();
  </script>
</body>
</html>`;
}

export function buildUniversalInstalledApp(
  entry: FileEntry,
  rawBytes?: Uint8Array,
  now = Date.now()
): { app?: InstalledApp; error?: string } {
  const lower = entry.name.toLowerCase();
  const meta = detectSoftwarePackageMeta(entry.name);
  const baseName = stripPackageExtension(entry.name);

  if (!meta.installable) {
    return {
      error:
        'Supported software formats: Android (.apk/.aab/.xapk), Windows (.exe/.msi/.msix/.appx/.hta/.bat/.ps1), Linux (.deb/.rpm/.AppImage/.sh/.desktop/.tar.gz), Web/Cross (.html/.wma/.zip/.jar/.wasm).',
    };
  }

  // 1. Web HTML / Windows HTA
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.hta')) {
    return {
      app: {
        id: makeId('app'),
        name: baseName,
        sourceName: entry.name,
        kind: 'html',
        platform: lower.endsWith('.hta') ? 'windows' : 'web',
        packageFormat: meta.format,
        htmlContent: entry.textContent || '<h3>Empty App</h3>',
        color: meta.color,
        installedAt: now,
      },
    };
  }

  // 2. WinMobile .wma / .winapp.json
  if (lower.endsWith('.wma') || lower.endsWith('.winapp.json')) {
    try {
      const parsed = JSON.parse(entry.textContent || '{}') as {
        name?: string;
        html?: string;
        url?: string;
        color?: string;
        platform?: SoftwarePlatform;
      };
      if (!parsed.html && !parsed.url) {
        return { error: 'App package mein "html" ya "url" hona zaroori hai.' };
      }
      return {
        app: {
          id: makeId('app'),
          name: (parsed.name || baseName).trim(),
          sourceName: entry.name,
          kind: parsed.url ? 'url' : 'html',
          platform: parsed.platform || 'web',
          packageFormat: meta.format,
          htmlContent: parsed.html,
          url: parsed.url,
          color: parsed.color || meta.color,
          installedAt: now,
        },
      };
    } catch {
      return { error: 'Invalid .wma / app JSON format.' };
    }
  }

  // 3. Scripts (.sh, .bat, .cmd, .ps1)
  if (lower.endsWith('.sh') || lower.endsWith('.bat') || lower.endsWith('.cmd') || lower.endsWith('.ps1')) {
    const text = entry.textContent ?? (rawBytes ? strFromU8(rawBytes) : '');
    return {
      app: {
        id: makeId('app'),
        name: baseName,
        sourceName: entry.name,
        kind: 'package',
        platform: meta.platform,
        packageFormat: meta.format,
        htmlContent: buildScriptRunnerHtml({
          title: baseName,
          filename: entry.name,
          platform: meta.platform,
          badge: meta.badge,
          color: meta.color,
          scriptText: text,
        }),
        color: meta.color,
        installedAt: now,
      },
    };
  }

  // 4. Linux .desktop file
  if (lower.endsWith('.desktop')) {
    const text = entry.textContent ?? (rawBytes ? strFromU8(rawBytes) : '');
    const fields = parseDesktopEntry(text);
    const appName = fields.Name || baseName;
    return {
      app: {
        id: makeId('app'),
        name: appName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'linux',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: appName,
          filename: entry.name,
          platform: 'linux',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          details: [
            ['Name', appName],
            ['Exec', fields.Exec || 'Not specified'],
            ['Type', fields.Type || 'Application'],
            ['Categories', fields.Categories || 'Utility'],
            ['Comment', fields.Comment || 'Linux Desktop Entry'],
          ],
          note: 'Linux .desktop launcher WinMobile Start par pin ho gaya hai. Browser sandbox native Linux ELF commands seedha run nahi karta, par poori launcher metadata aur configuration yahan available hai.',
        }),
        installedAt: now,
      },
    };
  }

  // 5. WebAssembly (.wasm)
  if (lower.endsWith('.wasm')) {
    const bytes = rawBytes || new Uint8Array(0);
    const wasmInfo = parseWasmHeader(bytes);
    if (!wasmInfo.valid && bytes.byteLength > 0) {
      return { error: 'Valid .wasm WebAssembly binary header nahi mila.' };
    }
    return {
      app: {
        id: makeId('app'),
        name: baseName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'cross',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildWasmRunnerHtml(baseName, entry.name, bytes),
        installedAt: now,
      },
    };
  }

  // 6. Windows .exe / .msi
  if (lower.endsWith('.exe') || lower.endsWith('.msi')) {
    const bytes = rawBytes || new Uint8Array(0);
    const pe = parsePeHeader(bytes);
    const isMsi = lower.endsWith('.msi');
    const details: Array<[string, string]> = [
      ['Platform', 'Windows'],
      ['Format', meta.format],
      ['Size', `${entry.size} B`],
      ...(isMsi
        ? [['Container', 'Microsoft Installer (OLE2 / MSI)'] as [string, string]]
        : [
            ['PE Header', pe.valid ? 'Valid Win32/Win64 PE' : 'Detected Windows Binary'] as [string, string],
            ['Architecture', pe.arch] as [string, string],
            ['Subsystem', pe.subsystem] as [string, string],
            ...(pe.compiledAt ? [['Compiled', pe.compiledAt] as [string, string]] : []),
          ]),
    ];
    return {
      app: {
        id: makeId('app'),
        name: baseName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'windows',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: baseName,
          filename: entry.name,
          platform: 'windows',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          details,
          note: 'Windows app Start screen par install ho gaya hai. Web browser sandbox native Windows x86/x64 .exe/.msi machine binaries execute nahi kar sakta, par PE headers, architecture aur package details yahin inspect kiye ja sakte hain.',
        }),
        installedAt: now,
      },
    };
  }

  // 7. Windows .msix / .appx (ZIP container)
  if (lower.endsWith('.msix') || lower.endsWith('.appx')) {
    let appName = baseName;
    let contents: Array<{ path: string; size: number }> = [];
    const details: Array<[string, string]> = [
      ['Platform', 'Windows'],
      ['Format', meta.format],
      ['Size', `${entry.size} B`],
    ];
    if (rawBytes) {
      try {
        const files = unzipSync(rawBytes);
        const keys = Object.keys(files).sort();
        contents = keys.map((k) => ({ path: k, size: files[k].byteLength }));
        const manifestKey = keys.find((k) => /(^|\/)AppxManifest\.xml$/i.test(k));
        if (manifestKey) {
          const xml = strFromU8(files[manifestKey]);
          const disp = /<DisplayName>([^<]+)<\/DisplayName>/i.exec(xml)?.[1];
          const ver = /Version="([^"]+)"/i.exec(xml)?.[1];
          const pub = /<PublisherDisplayName>([^<]+)<\/PublisherDisplayName>/i.exec(xml)?.[1];
          if (disp) appName = disp.trim();
          if (ver) details.push(['Version', ver]);
          if (pub) details.push(['Publisher', pub]);
        }
        const htmlKey = keys.find((k) => /(^|\/)index\.html?$/i.test(k));
        if (htmlKey) {
          return {
            app: {
              id: makeId('app'),
              name: appName,
              sourceName: entry.name,
              kind: 'html',
              platform: 'windows',
              packageFormat: meta.format,
              htmlContent: strFromU8(files[htmlKey]),
              color: meta.color,
              installedAt: now,
            },
          };
        }
      } catch {
        // fallback to metadata card
      }
    }
    return {
      app: {
        id: makeId('app'),
        name: appName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'windows',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: appName,
          filename: entry.name,
          platform: 'windows',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          details,
          contents,
          note: 'Windows MSIX/AppX package Start par install ho gaya hai. Native UWP binaries browser sandbox mein run nahi hote; embedded web apps automatic live run hote hain.',
        }),
        installedAt: now,
      },
    };
  }

  // 8. Linux packages (.deb, .rpm, .AppImage, .snap, .flatpak, .tar.gz, .tgz, .tar.xz, .txz)
  if (
    lower.endsWith('.deb') ||
    lower.endsWith('.rpm') ||
    lower.endsWith('.appimage') ||
    lower.endsWith('.snap') ||
    lower.endsWith('.flatpak') ||
    lower.endsWith('.tar.gz') ||
    lower.endsWith('.tgz') ||
    lower.endsWith('.tar.xz') ||
    lower.endsWith('.txz')
  ) {
    const bytes = rawBytes || new Uint8Array(0);
    const details: Array<[string, string]> = [
      ['Platform', 'Linux'],
      ['Format', meta.format],
      ['Size', `${entry.size} B`],
    ];
    let appName = baseName;
    let contents: Array<{ path: string; size: number }> | undefined;

    if (lower.endsWith('.deb')) {
      const deb = parseDebArchive(bytes);
      details.push(['ar Archive', deb.valid ? 'Valid Debian ar container' : 'Debian package']);
      if (deb.debianBinaryVersion) details.push(['Format Version', deb.debianBinaryVersion]);
      if (deb.members.length > 0) {
        contents = deb.members.map((m) => ({ path: m.name, size: m.size }));
      }
    } else if (lower.endsWith('.rpm')) {
      const rpm = parseRpmHeader(bytes);
      if (rpm.valid) {
        details.push(['RPM Format', `v${rpm.rpmVersion}`]);
        if (rpm.packageName) {
          appName = rpm.packageName;
          details.push(['Package ID', rpm.packageName]);
        }
      }
    } else if (lower.endsWith('.appimage')) {
      const elf = parseElfHeader(bytes);
      if (elf.valid) {
        details.push(['ELF Binary', `${elf.bits} ${elf.arch}`]);
        details.push(['AppImage Type', elf.isAppImage ? 'Type 2 SquashFS' : 'ELF AppImage']);
      }
    }

    return {
      app: {
        id: makeId('app'),
        name: appName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'linux',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: appName,
          filename: entry.name,
          platform: 'linux',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          details,
          contents,
          note: 'Linux software package WinMobile Start par install ho gaya hai. Browser sandbox Linux kernel/ELF syscalls execute nahi kar sakta, par package headers aur members yahin inspect kar sakte hain.',
        }),
        installedAt: now,
      },
    };
  }

  // 9. Android packages (.apk, .aab, .xapk, .apks)
  if (
    lower.endsWith('.apk') ||
    lower.endsWith('.aab') ||
    lower.endsWith('.xapk') ||
    lower.endsWith('.apks')
  ) {
    let contents: Array<{ path: string; size: number }> = [];
    let iconDataUri: string | undefined;
    const details: Array<[string, string]> = [
      ['Platform', 'Android'],
      ['Format', meta.format],
      ['Size', `${entry.size} B`],
    ];

    if (rawBytes) {
      try {
        const files = unzipSync(rawBytes);
        const keys = Object.keys(files).sort();
        contents = keys.map((k) => ({ path: k, size: files[k].byteLength }));
        const hasManifest = keys.some((k) => k === 'AndroidManifest.xml' || k.endsWith('/AndroidManifest.xml'));
        const dexCount = keys.filter((k) => /^classes\d*\.dex$/i.test(k)).length;
        const abis = Array.from(
          new Set(
            keys
              .map((k) => /^lib\/([^/]+)\//i.exec(k)?.[1])
              .filter((v): v is string => Boolean(v))
          )
        );
        details.push(['Manifest', hasManifest ? 'AndroidManifest.xml ✓' : 'Bundled']);
        if (dexCount > 0) details.push(['DEX Bytecode', `${dexCount} file(s)`]);
        if (abis.length > 0) details.push(['Native ABIs', abis.join(', ')]);

        const iconKey =
          keys.find((k) => /ic_launcher.*\.png$/i.test(k)) ||
          keys.find((k) => /^res\/.*\.png$/i.test(k));
        if (iconKey) {
          iconDataUri = `data:image/png;base64,${uint8ToBase64(files[iconKey])}`;
        }

        // Cordova / Capacitor / WebView APK live HTML launch support!
        const webHtmlKey =
          keys.find((k) => /^assets\/www\/index\.html?$/i.test(k)) ||
          keys.find((k) => /^assets\/index\.html?$/i.test(k));
        if (webHtmlKey) {
          return {
            app: {
              id: makeId('app'),
              name: baseName,
              sourceName: entry.name,
              kind: 'html',
              platform: 'android',
              packageFormat: `${meta.format} (WebView)`,
              htmlContent: strFromU8(files[webHtmlKey]),
              color: meta.color,
              installedAt: now,
            },
          };
        }
      } catch {
        // keep basic package card
      }
    }

    return {
      app: {
        id: makeId('app'),
        name: baseName,
        sourceName: entry.name,
        kind: 'apk-info',
        platform: 'android',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: baseName,
          filename: entry.name,
          platform: 'android',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          iconDataUri,
          details,
          contents,
          note: 'Android package WinMobile Start par install ho gaya hai. Agar iske andar WebView app (assets/www/index.html) hoti hai to woh live chalti hai; native ART/DEX binaries ko browser sandbox mein inspect kiya ja sakta hai.',
        }),
        installedAt: now,
      },
    };
  }

  // 10. Java .jar
  if (lower.endsWith('.jar')) {
    let appName = baseName;
    let contents: Array<{ path: string; size: number }> = [];
    const details: Array<[string, string]> = [
      ['Platform', 'Java / Cross-Platform'],
      ['Format', meta.format],
      ['Size', `${entry.size} B`],
    ];
    if (rawBytes) {
      try {
        const files = unzipSync(rawBytes);
        const keys = Object.keys(files).sort();
        contents = keys.map((k) => ({ path: k, size: files[k].byteLength }));
        const mfKey = keys.find((k) => /^META-INF\/MANIFEST\.MF$/i.test(k));
        if (mfKey) {
          const mf = strFromU8(files[mfKey]);
          const mainCls = /^Main-Class:\s*(.+)$/im.exec(mf)?.[1]?.trim();
          const implTitle = /^Implementation-Title:\s*(.+)$/im.exec(mf)?.[1]?.trim();
          const implVer = /^Implementation-Version:\s*(.+)$/im.exec(mf)?.[1]?.trim();
          if (implTitle) appName = implTitle;
          if (mainCls) details.push(['Main-Class', mainCls]);
          if (implVer) details.push(['Version', implVer]);
        }
      } catch {
        // ignore
      }
    }
    return {
      app: {
        id: makeId('app'),
        name: appName,
        sourceName: entry.name,
        kind: 'package',
        platform: 'cross',
        packageFormat: meta.format,
        color: meta.color,
        htmlContent: buildPackageConsoleHtml({
          title: appName,
          filename: entry.name,
          platform: 'cross',
          format: meta.format,
          color: meta.color,
          badge: meta.badge,
          sizeBytes: entry.size,
          details,
          contents,
          note: 'Java .jar package WinMobile Start par install ho gaya hai. Browser JVM runtime ke bina .class bytecode seedha run nahi kar sakta, par MANIFEST.MF aur classes yahan dekhi ja sakti hain.',
        }),
        installedAt: now,
      },
    };
  }

  // 11. ZIP bundle
  if (lower.endsWith('.zip')) {
    if (!rawBytes) {
      return { error: 'ZIP file data nahi mila.' };
    }
    try {
      const files = unzipSync(rawBytes);
      const keys = Object.keys(files).sort();
      const manifestKey = keys.find((k) => /(^|\/)(manifest|winapp)\.json$/i.test(k));
      let appName = baseName;
      let color: string | undefined;
      if (manifestKey) {
        try {
          const m = JSON.parse(strFromU8(files[manifestKey])) as {
            name?: string;
            short_name?: string;
            theme_color?: string;
          };
          appName = m.short_name || m.name || appName;
          color = m.theme_color;
        } catch {
          // ignore
        }
      }
      const htmlKey =
        keys.find((k) => /(^|\/)index\.html?$/i.test(k)) ||
        keys.find((k) => /\.html?$/i.test(k));
      if (htmlKey) {
        return {
          app: {
            id: makeId('app'),
            name: appName,
            sourceName: entry.name,
            kind: 'html',
            platform: 'web',
            packageFormat: 'ZIP Web App',
            htmlContent: strFromU8(files[htmlKey]),
            color: color || PLATFORM_COLORS.web,
            installedAt: now,
          },
        };
      }

      // Check if ZIP holds a Windows/Linux/Android software package inside
      const innerPkgKey = keys.find((k) => detectSoftwarePackageMeta(k).installable && !k.toLowerCase().endsWith('.zip'));
      const contents = keys.map((k) => ({ path: k, size: files[k].byteLength }));
      return {
        app: {
          id: makeId('app'),
          name: appName,
          sourceName: entry.name,
          kind: 'package',
          platform: innerPkgKey ? detectSoftwarePackageMeta(innerPkgKey).platform : 'cross',
          packageFormat: 'ZIP Software Bundle',
          color: color || meta.color,
          htmlContent: buildPackageConsoleHtml({
            title: appName,
            filename: entry.name,
            platform: innerPkgKey ? detectSoftwarePackageMeta(innerPkgKey).platform : 'cross',
            format: meta.format,
            color: color || meta.color,
            badge: innerPkgKey ? detectSoftwarePackageMeta(innerPkgKey).badge : meta.badge,
            sizeBytes: entry.size,
            details: [
              ['Archive', entry.name],
              ['Entries', `${keys.length} files`],
              ...(innerPkgKey ? [['Detected Package', innerPkgKey] as [string, string]] : []),
            ],
            contents,
            note: innerPkgKey
              ? `Is ZIP ke andar "${innerPkgKey}" mila hai. Aap File Manager mein Extract karke us package ko seedha bhi open ya install kar sakte hain.`
              : 'ZIP software archive Start screen par install ho gaya hai. File Manager mein "🌐 To HTML" ya "Extract" se iske files run kar sakte hain.',
          }),
          installedAt: now,
        },
      };
    } catch {
      return { error: 'ZIP package read nahi ho paya.' };
    }
  }

  return { error: 'Package install nahi ho paya.' };
}
