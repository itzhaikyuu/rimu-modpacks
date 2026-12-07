import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Regenerates `index.json` from `packs/`. RIMU reads only this file when it
 * lists the shared modpacks, so it stays small: names, authors, vote counts and
 * the issue a pack is voted on, with the pack documents themselves fetched one
 * at a time on import.
 *
 * The issue number and the counts live in a sidecar file next to each pack
 * (`<pack>.meta.json`), written when the submission is accepted and refreshed by
 * the vote collector. Keeping them out of the pack document means the document
 * a reader downloads is exactly what its author uploaded.
 */

const PACKAGE_ID = /^[a-z0-9._-]+$/i;
const REGISTRY_SCHEMA = 'rimu.registry/1';

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function count(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

/** The sidecar next to a pack file, e.g. `pack-1a2b3c4d.json.meta.json`. */
export function metaPathFor(packFile) {
  return `${packFile}.meta.json`;
}

export function readMeta(packFile) {
  try {
    const meta = JSON.parse(fs.readFileSync(metaPathFor(packFile), 'utf-8'));
    return {
      issue: typeof meta.issue === 'number' && meta.issue > 0 ? meta.issue : 0,
      up: count(meta.up),
      down: count(meta.down),
      votesAt: text(meta.votesAt, 40),
    };
  } catch {
    return { issue: 0, up: 0, down: 0, votesAt: '' };
  }
}

function entriesFrom(root) {
  const packsDir = path.join(root, 'packs');
  if (!fs.existsSync(packsDir)) return [];
  const entries = [];
  for (const author of fs.readdirSync(packsDir, { withFileTypes: true })) {
    if (!author.isDirectory() || author.name.startsWith('.')) continue;
    const folder = path.join(packsDir, author.name);
    for (const file of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith('.json')) continue;
      if (file.name.endsWith('.meta.json')) continue;
      let doc;
      try {
        doc = JSON.parse(fs.readFileSync(path.join(folder, file.name), 'utf-8'));
      } catch {
        // A file that cannot be read is left out; the list never breaks on one.
        continue;
      }
      const mods = Array.isArray(doc?.mods)
        ? doc.mods.filter((mod) => PACKAGE_ID.test(String(mod?.packageId ?? '')))
        : [];
      const name = text(doc?.name, 120);
      if (!name || mods.length === 0) continue;
      const packFile = `packs/${author.name}/${file.name}`;
      const meta = readMeta(path.join(root, packFile));
      entries.push({
        name,
        author: text(author.name, 80),
        version: text(doc.version, 32),
        gameVersion: text(doc.gameVersion, 32),
        description: text(doc.description, 200),
        mods: mods.length,
        file: packFile,
        updatedAt: text(doc.updatedAt, 40),
        issue: meta.issue,
        up: meta.up,
        down: meta.down,
      });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

export function buildIndex(root) {
  const packs = entriesFrom(root);
  fs.writeFileSync(
    path.join(root, 'index.json'),
    `${JSON.stringify(
      {
        schema: REGISTRY_SCHEMA,
        updatedAt: new Date().toISOString(),
        packs,
      },
      null,
      2
    )}\n`,
    'utf-8'
  );
  return packs.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const count = buildIndex(root);
  console.log(`index.json now lists ${count} pack(s).`);
}
