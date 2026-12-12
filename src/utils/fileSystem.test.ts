import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOT_ID,
  computeFolderSize,
  computeTotalStorage,
  copyEntrySubtree,
  createFolder,
  createInitialStore,
  createTextFile,
  deleteEntryForever,
  formatBytes,
  getChildren,
  getMimeFromName,
  getPathCrumbs,
  moveEntry,
  renameEntry,
  restoreEntry,
  searchEntries,
  sortEntries,
  trashEntry,
  updateFileText,
} from './fileSystem';

test('initial store contains standard root folders and welcome files', () => {
  const store = createInitialStore(1000);
  const rootItems = getChildren(store, ROOT_ID);
  const names = rootItems.map((i) => i.name).sort();
  assert.deepEqual(names, ['Documents', 'Downloads', 'Music', 'Pictures', 'Videos']);
  const docs = rootItems.find((i) => i.name === 'Documents')!;
  const docChildren = getChildren(store, docs.id);
  assert.equal(docChildren.length, 1);
  assert.equal(docChildren[0].name, 'Welcome.txt');
});

test('folder and file creation rejects duplicates and invalid names', () => {
  let store = createInitialStore(1000);
  const res1 = createFolder(store, ROOT_ID, 'Projects', 2000);
  assert.ok(res1.entry);
  store = res1.store;

  const dup = createFolder(store, ROOT_ID, 'projects', 2001);
  assert.ok(dup.error);

  const bad = createFolder(store, ROOT_ID, 'bad/name', 2002);
  assert.ok(bad.error);

  const fileRes = createTextFile(store, res1.entry!.id, 'notes.md', '# Hello', 2003);
  assert.ok(fileRes.entry);
  assert.equal(fileRes.entry!.mimeType, 'text/markdown');
  assert.equal(fileRes.entry!.size, 7);
});

test('update, rename, copy, move, and cycle prevention work accurately', () => {
  let store = createInitialStore(1000);
  const f1 = createFolder(store, ROOT_ID, 'Work', 1001);
  store = f1.store;
  const f2 = createFolder(store, f1.entry!.id, 'Sub', 1002);
  store = f2.store;
  const file = createTextFile(store, f2.entry!.id, 'todo.txt', 'buy milk', 1003);
  store = file.store;

  store = updateFileText(store, file.entry!.id, 'buy milk and eggs', 1004);
  assert.equal(store[file.entry!.id].textContent, 'buy milk and eggs');
  assert.equal(store[file.entry!.id].size, 17);

  const ren = renameEntry(store, file.entry!.id, 'tasks.json', 1005);
  assert.ok(!ren.error);
  store = ren.store;
  assert.equal(store[file.entry!.id].mimeType, 'application/json');

  // Cannot move folder into its own descendant
  const illegalMove = moveEntry(store, f1.entry!.id, f2.entry!.id, 1006);
  assert.ok(illegalMove.error);

  // Copy subtree to root
  const copied = copyEntrySubtree(store, f1.entry!.id, ROOT_ID, 1007);
  assert.ok(!copied.error);
  store = copied.store;
  const rootNames = getChildren(store, ROOT_ID).map((x) => x.name);
  assert.ok(rootNames.includes('Work (1)'));
});

test('trash, restore, and permanent delete clean up descendants', () => {
  let store = createInitialStore(1000);
  const f1 = createFolder(store, ROOT_ID, 'Temp', 1001);
  store = f1.store;
  const file = createTextFile(store, f1.entry!.id, 'a.txt', 'abc', 1002);
  store = file.store;

  store = trashEntry(store, f1.entry!.id, 1003);
  assert.equal(getChildren(store, ROOT_ID).some((i) => i.id === f1.entry!.id), false);

  store = restoreEntry(store, f1.entry!.id);
  assert.equal(getChildren(store, ROOT_ID).some((i) => i.id === f1.entry!.id), true);

  const del = deleteEntryForever(store, f1.entry!.id);
  store = del.store;
  assert.equal(del.removedIds.length, 2);
  assert.equal(store[file.entry!.id], undefined);
});

test('search, sort, path crumbs, and storage stats work', () => {
  const store = createInitialStore(1000);
  const docs = getChildren(store, ROOT_ID).find((x) => x.name === 'Documents')!;
  const crumbs = getPathCrumbs(store, docs.id);
  assert.deepEqual(
    crumbs.map((c) => c.name),
    ['This Phone', 'Documents']
  );

  const hits = searchEntries(store, 'swagat');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].name, 'Welcome.txt');

  const sorted = sortEntries(getChildren(store, ROOT_ID), 'name', 'desc');
  assert.equal(sorted[0].name, 'Videos');

  const stats = computeFolderSize(store, docs.id);
  assert.equal(stats.count, 1);
  assert.ok(stats.bytes > 0);

  const total = computeTotalStorage(store);
  assert.equal(total.folderCount, 5);
  assert.equal(total.fileCount, 3);
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(getMimeFromName('photo.webp'), 'image/webp');
});

test('20 GB browser storage quota calculations enforce 20 GB limit accurately', async () => {
  const { MAX_STORAGE_QUOTA_BYTES, canStoreAdditionalBytes, formatStorageQuotaSummary } = await import('./fileSystem');
  assert.equal(MAX_STORAGE_QUOTA_BYTES, 20 * 1024 * 1024 * 1024);
  assert.equal(formatBytes(MAX_STORAGE_QUOTA_BYTES), '20 GB');

  const used15Gb = 15 * 1024 * 1024 * 1024;
  const allow4Gb = canStoreAdditionalBytes(used15Gb, 4 * 1024 * 1024 * 1024);
  assert.equal(allow4Gb.allowed, true);
  assert.equal(allow4Gb.remainingBytes, 5 * 1024 * 1024 * 1024);

  const reject6Gb = canStoreAdditionalBytes(used15Gb, 6 * 1024 * 1024 * 1024);
  assert.equal(reject6Gb.allowed, false);

  const summary = formatStorageQuotaSummary(10 * 1024 * 1024 * 1024);
  assert.equal(summary.usedLabel, '10 GB');
  assert.equal(summary.quotaLabel, '20 GB');
  assert.equal(summary.freeLabel, '10 GB');
  assert.equal(summary.percent, 50);
});
