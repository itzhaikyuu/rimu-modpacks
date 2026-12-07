import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from './build-index.mjs';
import { removePacksForIssue } from './packs-for-issue.mjs';
import { assertCanWrite } from './write-access.mjs';

/**
 * Updates or removes a pack when its author says so on the submission issue.
 *
 * A pack belongs to the issue it was submitted through, and only that issue's
 * author (or someone with write access) may run a command here. `remove`
 * deletes the pack and its sidecar and rebuilds the index; `update <link>`
 * hands the same work to the accept script in replace mode, so a bad link can
 * never take the existing pack with it: the old file is only touched after the
 * new document has passed every check.
 */

const WRITERS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function writeOutput(text) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  fs.appendFileSync(file, text);
}

function out(key, value) {
  writeOutput(`${key}<<RIMU_END\n${value}\nRIMU_END\n`);
}

function fail(message) {
  console.error(message);
  writeOutput(`error=${message}\n`);
  process.exitCode = 1;
}

async function main() {
  const command = String(process.env.COMMAND ?? '').trim();
  if (command !== 'remove' && command !== 'update') {
    console.log('No update or remove command in this comment.');
    return;
  }

  const issue = Number.parseInt(process.env.ISSUE ?? '', 10);
  if (!Number.isFinite(issue) || issue <= 0) {
    throw new Error('This comment is not on a submission issue.');
  }

  const author = String(process.env.AUTHOR ?? '').trim();
  const actor = String(process.env.ACTOR ?? '').trim();
  const association = String(process.env.ASSOCIATION ?? '').trim().toUpperCase();
  const isAuthor =
    author && actor && author.toLowerCase() === actor.toLowerCase();
  if (!isAuthor && !WRITERS.has(association)) {
    throw new Error(
      `Only @${author || 'the author'}, who submitted this pack, or a maintainer can ${command} it.`
    );
  }

  assertCanWrite();

  if (command === 'remove') {
    const removed = removePacksForIssue(root, issue);
    if (removed.length === 0) {
      out('removed', '');
      console.log('No pack in the list belongs to this issue.');
      return;
    }
    buildIndex(root);
    out('removed', removed.join(', '));
    console.log(`Removed ${removed.join(', ')}`);
    return;
  }

  // No link needed: the issue already points at the author's gist, and that
  // address serves the newest revision, so editing the gist is the update.
  let link = String(process.env.LINK ?? '').trim();
  if (!link) {
    const body = String(process.env.ISSUE_BODY ?? '');
    link = (body.match(/https:\/\/[^\s<>()]+/) || [])[0] || '';
  }
  if (!link) {
    throw new Error(
      'There is no link to read: put the new one in the comment (`update <link>`).'
    );
  }

  // The accept script owns validation, the per-author limit and the index
  // rebuild; REPLACE tells it this issue already has a pack to replace.
  execFileSync(process.execPath, [path.join(root, 'scripts', 'accept-submission.mjs')], {
    cwd: root,
    stdio: 'inherit',
    // The link may have come from the issue rather than the comment, so the
    // child is handed the resolved one.
    env: { ...process.env, LINK: link, REPLACE: '1' },
  });
}

main().catch((err) => fail(err.message));
