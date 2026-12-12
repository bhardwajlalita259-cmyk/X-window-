import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import {
  buildUniversalInstalledApp,
  detectSoftwarePackageMeta,
  parseDebArchive,
  parseDesktopEntry,
  parseElfHeader,
  parsePeHeader,
  parseRpmHeader,
  parseWasmHeader,
} from './packageInstaller';
import type { FileEntry } from '../types/os';
import { ROOT_ID } from './fileSystem';

function makeEntry(name: string, opts: { textContent?: string; size?: number; mimeType?: string } = {}): FileEntry {
  return {
    id: `f_${name}`,
    name,
    type: 'file',
    parentId: ROOT_ID,
    mimeType: opts.mimeType || 'application/octet-stream',
    size: opts.size ?? opts.textContent?.length ?? 128,
    createdAt: 1000,
    updatedAt: 1000,
    ...(opts.textContent !== undefined ? { textContent: opts.textContent } : { hasBlob: true }),
  };
}

test('detectSoftwarePackageMeta identifies Windows, Linux, Android, and Cross-Platform packages', () => {
  assert.equal(detectSoftwarePackageMeta('Setup.exe').platform, 'windows');
  assert.equal(detectSoftwarePackageMeta('App.msi').platform, 'windows');
  assert.equal(detectSoftwarePackageMeta('StorePkg.msix').platform, 'windows');
  assert.equal(detectSoftwarePackageMeta('vlc.deb').platform, 'linux');
  assert.equal(detectSoftwarePackageMeta('tool.rpm').platform, 'linux');
  assert.equal(detectSoftwarePackageMeta('Obsidian.AppImage').platform, 'linux');
  assert.equal(detectSoftwarePackageMeta('launch.sh').platform, 'linux');
  assert.equal(detectSoftwarePackageMeta('WhatsApp.apk').platform, 'android');
  assert.equal(detectSoftwarePackageMeta('Bundle.aab').platform, 'android');
  assert.equal(detectSoftwarePackageMeta('Game.xapk').platform, 'android');
  assert.equal(detectSoftwarePackageMeta('engine.wasm').platform, 'cross');
  assert.equal(detectSoftwarePackageMeta('server.jar').platform, 'cross');
  assert.equal(detectSoftwarePackageMeta('photo.png').installable, false);
});

test('parsePeHeader and Windows package installation parse real PE64 headers and scripts', () => {
  // Build minimal valid PE x64 GUI binary
  const peBytes = new Uint8Array(256);
  peBytes[0] = 0x4d; // M
  peBytes[1] = 0x5a; // Z
  peBytes[0x3c] = 0x80; // e_lfanew = 128
  peBytes[0x80] = 0x50; // P
  peBytes[0x81] = 0x45; // E
  peBytes[0x84] = 0x64; // AMD64 (0x8664)
  peBytes[0x85] = 0x86;
  peBytes[0x86] = 4; // 4 sections
  peBytes[0x94] = 0x50; // Optional header size = 80
  peBytes[0x98 + 68] = 2; // Subsystem Windows GUI

  const pe = parsePeHeader(peBytes);
  assert.equal(pe.valid, true);
  assert.equal(pe.arch, 'x64 (AMD64)');
  assert.equal(pe.subsystem, 'Windows GUI');
  assert.equal(pe.sections, 4);

  const installedExe = buildUniversalInstalledApp(makeEntry('NotepadPlus.exe', { size: peBytes.byteLength }), peBytes);
  assert.ok(installedExe.app);
  assert.equal(installedExe.app!.platform, 'windows');
  assert.equal(installedExe.app!.name, 'NotepadPlus');
  assert.ok(installedExe.app!.htmlContent?.includes('x64 (AMD64)'));
  assert.ok(installedExe.app!.htmlContent?.includes('Windows GUI'));

  const installedBat = buildUniversalInstalledApp(
    makeEntry('CleanTemp.bat', { textContent: '@echo off\necho Cleaning WinMobile\n' })
  );
  assert.ok(installedBat.app);
  assert.equal(installedBat.app!.platform, 'windows');
  assert.ok(installedBat.app!.htmlContent?.includes('Simulate Run'));
});

test('Linux .deb, .rpm, .AppImage, and .desktop packages install with parsed metadata', () => {
  // Minimal Debian ar archive
  const debHeader = '!<arch>\n';
  const memberName = 'debian-binary   '.slice(0, 16);
  const memberMeta = '0           0     0     644     4         `\n';
  const debBytes = strToU8(`${debHeader}${memberName}${memberMeta}2.0\n`);
  const debInfo = parseDebArchive(debBytes);
  assert.equal(debInfo.valid, true);
  assert.equal(debInfo.debianBinaryVersion, '2.0');
  assert.equal(debInfo.members[0].name, 'debian-binary');

  const debInstalled = buildUniversalInstalledApp(makeEntry('gimp_3.0.deb', { size: debBytes.byteLength }), debBytes);
  assert.ok(debInstalled.app);
  assert.equal(debInstalled.app!.platform, 'linux');
  assert.ok(debInstalled.app!.htmlContent?.includes('debian-binary'));

  // Minimal ELF64 AArch64 AppImage
  const elfBytes = new Uint8Array(32);
  elfBytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0x41, 0x49, 0x02], 0);
  elfBytes[18] = 0xb7; // AArch64
  const elfInfo = parseElfHeader(elfBytes);
  assert.equal(elfInfo.valid, true);
  assert.equal(elfInfo.bits, '64-bit');
  assert.equal(elfInfo.arch, 'AArch64 (ARM64)');
  assert.equal(elfInfo.isAppImage, true);

  const appImgInstalled = buildUniversalInstalledApp(makeEntry('Krita.AppImage', { size: 32 }), elfBytes);
  assert.ok(appImgInstalled.app);
  assert.equal(appImgInstalled.app!.platform, 'linux');
  assert.ok(appImgInstalled.app!.htmlContent?.includes('Type 2 SquashFS'));

  // RPM lead
  const rpmBytes = new Uint8Array(96);
  rpmBytes.set([0xed, 0xab, 0xee, 0xdb, 3, 0], 0);
  rpmBytes.set(strToU8('firefox-130.0'), 10);
  const rpmInfo = parseRpmHeader(rpmBytes);
  assert.equal(rpmInfo.valid, true);
  assert.equal(rpmInfo.packageName, 'firefox-130.0');

  // .desktop entry
  const desktopFields = parseDesktopEntry('[Desktop Entry]\nName=VLC Player\nExec=/usr/bin/vlc\nCategories=AudioVideo;\n');
  assert.equal(desktopFields.Name, 'VLC Player');
  const deskInstalled = buildUniversalInstalledApp(
    makeEntry('vlc.desktop', { textContent: '[Desktop Entry]\nName=VLC Player\nExec=/usr/bin/vlc\n' })
  );
  assert.equal(deskInstalled.app?.name, 'VLC Player');
  assert.equal(deskInstalled.app?.platform, 'linux');
});

test('Android APK supports both native metadata inspection and live WebView APK launch', () => {
  const nativeApk = zipSync({
    'AndroidManifest.xml': strToU8('<manifest package="com.demo.app"/>'),
    'classes.dex': new Uint8Array([1, 2, 3, 4]),
    'lib/arm64-v8a/libnative.so': new Uint8Array([0x7f, 0x45, 0x4c, 0x46]),
  });
  const resNative = buildUniversalInstalledApp(makeEntry('NativeTool.apk', { size: nativeApk.byteLength }), nativeApk);
  assert.ok(resNative.app);
  assert.equal(resNative.app!.platform, 'android');
  assert.ok(resNative.app!.htmlContent?.includes('arm64-v8a'));
  assert.ok(resNative.app!.htmlContent?.includes('AndroidManifest.xml'));

  const webApk = zipSync({
    'AndroidManifest.xml': strToU8('<manifest package="com.hybrid.app"/>'),
    'assets/www/index.html': strToU8('<h1>Hybrid Cordova APK Running!</h1>'),
  });
  const resWeb = buildUniversalInstalledApp(makeEntry('HybridApp.apk', { size: webApk.byteLength }), webApk);
  assert.ok(resWeb.app);
  assert.equal(resWeb.app!.platform, 'android');
  assert.equal(resWeb.app!.kind, 'html');
  assert.ok(resWeb.app!.htmlContent?.includes('Hybrid Cordova APK Running!'));
});

test('WebAssembly .wasm header and .jar manifest packages install cleanly', () => {
  const wasmBytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  assert.equal(parseWasmHeader(wasmBytes).valid, true);
  const resWasm = buildUniversalInstalledApp(makeEntry('calc.wasm', { size: 8 }), wasmBytes);
  assert.ok(resWasm.app);
  assert.equal(resWasm.app!.platform, 'cross');
  assert.ok(resWasm.app!.htmlContent?.includes('WebAssembly.instantiate'));

  const jarBytes = zipSync({
    'META-INF/MANIFEST.MF': strToU8('Manifest-Version: 1.0\nImplementation-Title: MyJavaTool\nMain-Class: com.example.Main\n'),
    'com/example/Main.class': new Uint8Array([0xca, 0xfe, 0xba, 0xbe]),
  });
  const resJar = buildUniversalInstalledApp(makeEntry('tool.jar', { size: jarBytes.byteLength }), jarBytes);
  assert.ok(resJar.app);
  assert.equal(resJar.app!.name, 'MyJavaTool');
  assert.ok(resJar.app!.htmlContent?.includes('com.example.Main'));
});
