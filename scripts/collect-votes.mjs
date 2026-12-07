import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex, metaPathFor, readMeta } from './build-index.mjs';

/**
 * Turns GitHub reactions on each submission issue into the vote counts in
 * `index.json`.
 *
 * Voting needs no server of its own: an upvote is a 👍 reaction on the issue
 * that submitted the pack, a downvote is a 👎. The counts are written beside
 * each pack and then into the index the app reads.
 *
 * Runs from the repository's own workflow, with its own token, so it is not
 * limited by the anonymous API quota. A pack whose issue has no reactions
 * simply keeps zero counts.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = String(process.env.GITHUB_REPOSITORY ?? '').trim();
const token = String(process.env.GITHUB_TOKEN ?? '').trim();

function packFiles() {
  const packsDir = path.join(root, 'packs');
  if (!fs.existsSync(packsDir)) return [];
  const files = [];
  for (const author of fs.readdirSync(packsDir, { withFileTypes: true })) {
    if (!author.isDirectory() || author.name.startsWith('.')) continue;
    const folder = path.join(packsDir, author.name);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      if (entry.name.endsWith('.meta.json')) continue;
      files.push(`packs/${author.name}/${entry.name}`);
    }
  }
  return files;
}

async function reactionCounts(issue) {
  let up = 0;
  let down = 0;
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(
      `https://api.github.com/repos/${repo}/issues/${issue}/reactions?per_page=100&page=${page}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'RIMU-registry-votes',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(20_000),
      }
    );
    if (response.status === 404) break;
    if (!response.ok) {
      throw new Error(`reactions for #${issue}: HTTP ${response.status}`);
    }
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      if (row?.content === '+1') up += 1;
      else if (row?.content === '-1') down += 1;
    }
    if (rows.length < 100) break;
  }
  return { up, down };
}

async function main() {
  if (!repo) throw new Error('GITHUB_REPOSITORY is not set.');
  let updated = 0;
  let failed = 0;
  for (const file of packFiles()) {
    const meta = readMeta(path.join(root, file));
    if (!meta.issue) continue;
    try {
      const counts = await reactionCounts(meta.issue);
      fs.writeFileSync(
        path.join(root, metaPathFor(file)),
        `${JSON.stringify(
          {
            issue: meta.issue,
            up: counts.up,
            down: counts.down,
            votesAt: new Date().toISOString(),
          },
          null,
          2
        )}\n`,
        'utf-8'
      );
      updated += 1;
    } catch (err) {
      // One unreachable issue must not stop the rest of the list.
      console.warn(`Skipped ${file}: ${err.message}`);
      failed += 1;
    }
  }
  const total = buildIndex(root);
  console.log(
    `Updated votes for ${updated} pack(s), ${failed} failed, index lists ${total}.`
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
