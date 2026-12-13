import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstalledAppFromEntry,
  buildZipBytesFromStore,
  deriveDownloadFilename,
  extractSingleZipEntry,
  extractZipBytesToStore,
  getAllNonTrashedFiles,
  inspectZipBytes,
  matchesFileCategory,
} from './archiveAndApps';
import { ROOT_ID, createInitialStore, createTextFile, getChildren } from './fileSystem';

test('buildZipBytesFromStore, inspectZipBytes, and extractZipBytesToStore round-trip folders and files', async () => {
  let store = createInitialStore(1000);
  const docs = getChildren(store, ROOT_ID).find((e) => e.name === 'Documents')!;
  const extra = createTextFile(store, docs.id, 'notes.md', '# Hello Archive', 1001);
  store = extra.store;

  const zipBytes = await buildZipBytesFromStore(store, [docs.id], async () => null);
  assert.ok(zipBytes.byteLength > 20);

  const inspected = inspectZipBytes(zipBytes);
  assert.equal(inspected.error, undefined);
  assert.ok(inspected.items.some((i) => i.path === 'Documents/Welcome.txt'));
  assert.ok(inspected.items.some((i) => i.path === 'Documents/notes.md'));

  const single = extractSingleZipEntry(zipBytes, 'Documents/notes.md');
  assert.equal(single.error, undefined);
  assert.equal(single.filename, 'notes.md');
  assert.equal(single.mime, 'text/markdown');
  assert.equal(new TextDecoder().decode(single.bytes), '# Hello Archive');

  const extracted = extractZipBytesToStore(store, ROOT_ID, 'Documents.zip', zipBytes, 2000);
  assert.equal(extracted.error, undefined);
  assert.equal(extracted.fileCount, 2);
  const allFiles = getAllNonTrashedFiles(extracted.store);
  assert.ok(allFiles.some((f) => f.name === 'notes.md' && f.textContent === '# Hello Archive'));
});

test('inspectZipBytes and extractZipBytesToStore handle SFX stub prefix and tar.gz software archives', async () => {
  const { gzipSync, strToU8, zipSync } = await import('fflate');

  const softwareZip = zipSync({
    'Software/setup.ini': strToU8('[App]\nName=WinTool\nVersion=2.0'),
  });

  const sfxStub = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x11, 0x22, 0x33, 0x44]);
  const sfxZip = new Uint8Array(sfxStub.length + softwareZip.length);
  sfxZip.set(sfxStub, 0);
  sfxZip.set(softwareZip, sfxStub.length);

  const inspectedSfx = inspectZipBytes(sfxZip);
  assert.equal(inspectedSfx.error, undefined);
  assert.ok(inspectedSfx.items.some((i) => i.path === 'Software/setup.ini'));

  const tarBuf = new Uint8Array(1024);
  tarBuf.set(strToU8('bin/run.sh'), 0);
  const fileBody = strToU8('#!/bin/sh\necho "Linux App"');
  tarBuf.set(strToU8(fileBody.length.toString(8).padStart(11, '0')), 124);
  tarBuf[156] = 48;
  tarBuf.set(strToU8('ustar\0'), 257);
  tarBuf.set(fileBody, 512);
  const tarGz = gzipSync(tarBuf);

  const inspectedTar = inspectZipBytes(tarGz);
  assert.equal(inspectedTar.error, undefined);
  assert.ok(inspectedTar.items.some((i) => i.path === 'bin/run.sh'));
});

test('deriveDownloadFilename preserves exact requested filename and headers', () => {
  assert.equal(
    deriveDownloadFilename('https://example.com/files/report%202026.pdf?token=abc'),
    'report 2026.pdf'
  );
  assert.equal(
    deriveDownloadFilename(
      'https://example.com/download?id=99',
      'attachment; filename="exact-installer.apk"',
      'application/vnd.android.package-archive'
    ),
    'exact-installer.apk'
  );
  assert.equal(
    deriveDownloadFilename('https://example.com/api/export', null, 'application/json'),
    'export.json'
  );
  assert.equal(
    deriveDownloadFilename('https://example.com/', null, 'text/html'),
    'example.com.html'
  );
});

test('matchesFileCategory filters files accurately across all categories', () => {
  let store = createInitialStore(1000);
  store = createTextFile(store, ROOT_ID, 'demo.html', '<h1>App</h1>', 1001).store;
  store = createTextFile(store, ROOT_ID, 'backup.zip', '', 1002).store;

  const files = getAllNonTrashedFiles(store);
  assert.equal(files.filter((f) => matchesFileCategory(f, 'images')).length, 1);
  assert.equal(files.filter((f) => matchesFileCategory(f, 'apps')).length, 2); // demo.html + backup.zip
  assert.equal(files.filter((f) => matchesFileCategory(f, 'archives')).length, 1);
  assert.equal(files.filter((f) => matchesFileCategory(f, 'docs')).length, 2); // Welcome.txt + Readme.txt
});

test('buildInstalledAppFromEntry installs HTML, WMA, and ZIP web-app bundles', async () => {
  let store = createInitialStore(1000);
  const htmlRes = createTextFile(store, ROOT_ID, 'MiniCalc.html', '<h1>Hi</h1>', 1001);
  store = htmlRes.store;

  const installedHtml = buildInstalledAppFromEntry(htmlRes.entry!, undefined, 2000);
  assert.ok(installedHtml.app);
  assert.equal(installedHtml.app!.name, 'MiniCalc');
  assert.equal(installedHtml.app!.kind, 'html');

  const wmaRes = createTextFile(
    store,
    ROOT_ID,
    'CustomApp.wma',
    JSON.stringify({ name: 'MyTool', html: '<p>Ready</p>', color: '#107C10' }),
    1002
  );
  const installedWma = buildInstalledAppFromEntry(wmaRes.entry!, undefined, 2001);
  assert.ok(installedWma.app);
  assert.equal(installedWma.app!.name, 'MyTool');
  assert.equal(installedWma.app!.color, '#107C10');

  // Zip bundle containing index.html
  const idxRes = createTextFile(store, ROOT_ID, 'index.html', '<h2>ZipApp</h2>', 1003);
  store = idxRes.store;
  const zipBytes = await buildZipBytesFromStore(store, [idxRes.entry!.id], async () => null);
  const zipEntry = createTextFile(store, ROOT_ID, 'Bundle.zip', '', 1004).entry!;
  const installedZip = buildInstalledAppFromEntry(zipEntry, zipBytes, 2002);
  assert.ok(installedZip.app);
  assert.equal(installedZip.app!.name, 'Bundle');
});

test('computeStorageBreakdown computes category totals, trash totals, and largest files', async () => {
  const { computeStorageBreakdown, getFileVisualBadge } = await import('./archiveAndApps');
  let store = createInitialStore(1000);
  store = createTextFile(store, ROOT_ID, 'big-doc.txt', 'x'.repeat(2500), 1001).store;
  store = createTextFile(store, ROOT_ID, 'app.AppImage', 'elf', 1002).store;
  store = createTextFile(store, ROOT_ID, 'pack.zip', 'pk', 1003).store;

  const breakdown = computeStorageBreakdown(store, 3);
  assert.equal(breakdown.fileCount, 6);
  assert.equal(breakdown.folderCount, 5);
  assert.equal(breakdown.largestFiles.length, 3);
  assert.equal(breakdown.largestFiles[0].name, 'big-doc.txt');

  const docsBucket = breakdown.buckets.find((b) => b.key === 'docs')!;
  const imagesBucket = breakdown.buckets.find((b) => b.key === 'images')!;
  const appsBucket = breakdown.buckets.find((b) => b.key === 'apps')!;
  const archivesBucket = breakdown.buckets.find((b) => b.key === 'archives')!;
  assert.equal(docsBucket.count, 3); // Welcome.txt + Readme.txt + big-doc.txt
  assert.equal(imagesBucket.count, 1); // WinMobile_Wall.svg
  assert.equal(appsBucket.count, 1); // app.AppImage
  assert.equal(archivesBucket.count, 1); // pack.zip

  const appBadge = getFileVisualBadge(Object.values(store).find((e) => e.name === 'app.AppImage')!);
  assert.equal(appBadge.shortCode, 'APPI');
  assert.match(appBadge.categoryLabel, /Linux/);

  const docsFolder = getChildren(store, ROOT_ID).find((e) => e.name === 'Documents')!;
  assert.equal(getFileVisualBadge(docsFolder).shortCode, 'DIR');
});
