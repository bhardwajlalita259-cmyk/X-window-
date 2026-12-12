import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstalledAppFromEntry,
  buildStandaloneHtmlFromBundleFiles,
  buildZipBytesFromStore,
  convertZipBytesToCodeBundle,
  deriveDownloadFilename,
  extractSingleZipEntry,
  extractZipBytesToStore,
  extractZipFilesForConversion,
  getAllNonTrashedFiles,
  inspectZipBytes,
  isCodeBundleText,
  matchesFileCategory,
  parseCodeBundleToFiles,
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

test('convertZipBytesToCodeBundle and parseCodeBundleToFiles convert ZIP to Code and then to standalone HTML', async () => {
  let store = createInitialStore(1000);
  store = createTextFile(
    store,
    ROOT_ID,
    'index.html',
    '<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body><h1>Hi</h1><script src="app.js"></script></body></html>',
    1001
  ).store;
  store = createTextFile(store, ROOT_ID, 'style.css', 'body{color:#0078D7}', 1002).store;
  store = createTextFile(store, ROOT_ID, 'app.js', 'console.log("ok");', 1003).store;

  const ids = getChildren(store, ROOT_ID)
    .filter((e) => e.type === 'file')
    .map((e) => e.id);
  const zipBytes = await buildZipBytesFromStore(store, ids, async () => null);

  // Step 1: ZIP -> Code Bundle
  const codeRes = convertZipBytesToCodeBundle(zipBytes, 'MiniSite.zip');
  assert.equal(codeRes.error, undefined);
  assert.equal(codeRes.suggestedFilename, 'MiniSite_code.txt');
  assert.equal(codeRes.fileCount, 3);
  assert.ok(isCodeBundleText(codeRes.code));

  // Step 2: Code Bundle -> HTML
  const parsed = parseCodeBundleToFiles(codeRes.code!);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.files.length, 3);
  const htmlFromCode = buildStandaloneHtmlFromBundleFiles(parsed.files, 'MiniSite_code.txt');
  assert.equal(htmlFromCode.suggestedFilename, 'MiniSite.html');
  assert.equal(htmlFromCode.mode, 'web-app');
  assert.ok(htmlFromCode.html.includes('body{color:#0078D7}'));
  assert.ok(htmlFromCode.html.includes('console.log("ok");'));

  // Direct non-web ZIP -> source-viewer HTML
  const docs = getChildren(store, ROOT_ID).find((e) => e.name === 'Documents')!;
  const docsZip = await buildZipBytesFromStore(store, [docs.id], async () => null);
  const docsFiles = extractZipFilesForConversion(docsZip);
  assert.equal(docsFiles.error, undefined);
  const viewerHtml = buildStandaloneHtmlFromBundleFiles(docsFiles.files, 'Documents.zip');
  assert.equal(viewerHtml.mode, 'source-viewer');
  assert.equal(viewerHtml.suggestedFilename, 'Documents.html');
  assert.ok(viewerHtml.html.includes('Documents/Welcome.txt'));
});

test('ZIP -> Code -> HTML handles unknown code extensions, edited headers, single code files, and sample ZIP', async () => {
  const { strToU8, zipSync } = await import('fflate');
  const {
    convertTextOrBundleToFiles,
    createSampleProjectZipBytes,
    isLikelyUtf8TextBytes,
  } = await import('./archiveAndApps');

  assert.equal(isLikelyUtf8TextBytes(strToU8('fn main() { println!("hi"); }')), true);
  assert.equal(isLikelyUtf8TextBytes(new Uint8Array([0, 1, 2, 255, 0])), false);

  // Unknown extension containing valid UTF-8 source inside ZIP should decode as text, not binary base64
  const customZip = zipSync({
    'src/main.customcode': strToU8('const x = 42;'),
    'README': strToU8('# Project Docs'),
  });
  const codeBundle = convertZipBytesToCodeBundle(customZip, 'CustomCode.zip');
  assert.equal(codeBundle.error, undefined);
  assert.equal(codeBundle.textCount, 2);
  assert.equal(codeBundle.binaryCount, 0);
  assert.ok(codeBundle.code!.includes('const x = 42;'));

  // Resilient parser: missing "| mime" and missing trailing "// <<< END FILE"
  const editedBundle = '// >>> FILE: index.html\n<h1>Edited</h1>\n// <<< END FILE\n// >>> FILE: app.js\nwindow.ok=1;';
  const parsedEdited = parseCodeBundleToFiles(editedBundle);
  assert.equal(parsedEdited.error, undefined);
  assert.equal(parsedEdited.files.length, 2);
  assert.equal(parsedEdited.files[1].text, 'window.ok=1;');

  // Single code file -> standalone HTML
  const singleConverted = convertTextOrBundleToFiles('console.log("hello");', 'script.js');
  assert.equal(singleConverted.error, undefined);
  const singleHtml = buildStandaloneHtmlFromBundleFiles(singleConverted.files, 'script.js');
  assert.equal(singleHtml.suggestedFilename, 'script.html');
  assert.equal(singleHtml.mode, 'source-viewer');
  assert.ok(singleHtml.html.includes('console.log(&quot;hello&quot;);'));

  // Sample project ZIP round-trip
  const sampleZip = createSampleProjectZipBytes();
  const sampleCode = convertZipBytesToCodeBundle(sampleZip, 'DemoWebApp.zip');
  assert.equal(sampleCode.error, undefined);
  assert.equal(sampleCode.fileCount, 3);
  const sampleParsed = parseCodeBundleToFiles(sampleCode.code!);
  const sampleHtml = buildStandaloneHtmlFromBundleFiles(sampleParsed.files, 'DemoWebApp_code.txt');
  assert.equal(sampleHtml.mode, 'web-app');
  assert.ok(sampleHtml.html.includes('Tap Counter:'));
});

test('Software ZIP with large PE binary, SFX stub prefix, tar.gz, and unsupported entry recovers cleanly', async () => {
  const { gzipSync, strToU8, zipSync } = await import('fflate');

  // 1. Software.zip containing config + large 320 KB PE executable binary
  const exeBytes = new Uint8Array(320 * 1024);
  exeBytes[0] = 0x4d; // M
  exeBytes[1] = 0x5a; // Z
  const hint = strToU8('https://example.com/software-update WinMain');
  exeBytes.set(hint, 128);

  const softwareZip = zipSync({
    'Software/setup.ini': strToU8('[App]\nName=WinTool\nVersion=2.0'),
    'Software/app.exe': exeBytes,
  });

  const softCode = convertZipBytesToCodeBundle(softwareZip, 'Software.zip');
  assert.equal(softCode.error, undefined);
  assert.equal(softCode.fileCount, 2);
  assert.ok(softCode.code!.includes('// >>> FILE: Software/setup.ini'));
  assert.ok(softCode.code!.includes('// >>> BINARY_META: Software/app.exe'));
  assert.ok(softCode.code!.includes('Windows PE Executable/DLL (MZ)'));
  assert.ok(softCode.code!.length < 50 * 1024); // Never bloats into massive base64

  const softParsed = parseCodeBundleToFiles(softCode.code!);
  assert.equal(softParsed.error, undefined);
  assert.equal(softParsed.files.length, 2);
  const softHtml = buildStandaloneHtmlFromBundleFiles(softParsed.files, 'Software_code.txt');
  assert.ok(softHtml.html.includes('Software/app.exe'));

  // 2. SFX-prefixed ZIP (stub bytes before PK\x03\x04)
  const sfxStub = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x11, 0x22, 0x33, 0x44]);
  const sfxZip = new Uint8Array(sfxStub.length + softwareZip.length);
  sfxZip.set(sfxStub, 0);
  sfxZip.set(softwareZip, sfxStub.length);
  const sfxCode = convertZipBytesToCodeBundle(sfxZip, 'InstallerSFX.zip');
  assert.equal(sfxCode.error, undefined);
  assert.equal(sfxCode.fileCount, 2);

  // 3. Linux software .tar.gz archive
  const tarBuf = new Uint8Array(1024);
  const nameBytes = strToU8('bin/run.sh');
  tarBuf.set(nameBytes, 0);
  const fileBody = strToU8('#!/bin/sh\necho "Linux App"');
  tarBuf.set(strToU8(fileBody.length.toString(8).padStart(11, '0')), 124);
  tarBuf[156] = 48; // '0' normal file
  tarBuf.set(strToU8('ustar\0'), 257);
  tarBuf.set(fileBody, 512);
  const tarGz = gzipSync(tarBuf);
  const tarCode = convertZipBytesToCodeBundle(tarGz, 'LinuxTool.tar.gz');
  assert.equal(tarCode.error, undefined);
  assert.equal(tarCode.fileCount, 1);
  assert.ok(tarCode.code!.includes('echo "Linux App"'));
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
