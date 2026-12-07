import fs from 'node:fs';
import path from 'node:path';
import { metaPathFor, readMeta } from './build-index.mjs';

/**
 * The pack files that belong to one submission issue.
 *
 * The issue number lives in the sidecar beside each pack, so this is the only
 * reliable link between a pack and the issue it was submitted through: the file
 * name comes from the pack's own name and changes when the author renames it.
 * Returns paths relative to the repository root, slash-separated.
 */
export function packsForIssue(root, issue) {
  const packsDir = path.join(root, 'packs');
  if (!fs.existsSync(packsDir) || !(issue > 0)) return [];

  const found = [];
  for (const author of fs.readdirSync(packsDir, { withFileTypes: true })) {
    if (!author.isDirectory() || author.name.startsWith('.')) continue;
    const folder = path.join(packsDir, author.name);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      if (entry.name.endsWith('.meta.json')) continue;
      const packFile = `packs/${author.name}/${entry.name}`;
      if (readMeta(path.join(root, packFile)).issue === issue) found.push(packFile);
    }
  }
  return found;
}

/** Deletes the packs for one issue, document and sidecar. Returns their paths. */
export function removePacksForIssue(root, issue) {
  const removed = packsForIssue(root, issue);
  for (const packFile of removed) {
    fs.rmSync(path.join(root, packFile), { force: true });
    fs.rmSync(path.join(root, metaPathFor(packFile)), { force: true });
  }
  // An author folder left empty would otherwise stay in the tree.
  for (const packFile of removed) {
    const folder = path.join(root, path.dirname(packFile));
    if (fs.existsSync(folder) && fs.readdirSync(folder).length === 0) {
      fs.rmdirSync(folder);
    }
  }
  return removed;
}
