import fs from 'node:fs';
import path from 'node:path';
import { assertCanWrite } from './write-access.mjs';
import { fileURLToPath } from 'node:url';

/**
 * Validates a submitted `.rimu-modpack` document and writes it under
 * `packs/<author>/`, then rebuilds `index.json`.
 *
 * Ownership is structural: the only path this script can write is inside the
 * issue author's own folder, and an existing file is never replaced. Everything
 * it adds also has to pass the same checks RIMU applies when importing, so a
 * broken submission cannot reach a reader.
 */

const PACKAGE_ID = /^[a-z0-9._-]+$/i;
const MODPACK_SCHEMA = 'rimu.modpack/1';
const MAX_MODS = 1000;
const MAX_BYTES = 1_000_000;
const MAX_PACKS_PER_AUTHOR = 100;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Outside Actions there is no output file, and writing to '/dev/null' is not a
// no-op on Windows, so the helpers skip it entirely when it is unset.
function writeOutput(text) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  fs.appendFileSync(file, text);
}

function fail(message) {
  console.error(message);
  writeOutput(`error=${message}\n`);
  process.exitCode = 1;
}

function out(key, value) {
  writeOutput(`${key}<<RIMU_END\n${value}\nRIMU_END\n`);
}

function slugOf(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'modpack'
  );
}

const USER_AGENT =
  'RIMU-registry/1 (+https://github.com/itzhaikyuu/Rimworld-Intuitive-Mod-Updater)';

function describeFetchError(error) {
  const cause = error?.cause?.code ?? error?.cause?.message ?? '';
  const message = error?.message ?? 'request failed';
  return cause ? `${message} (${cause})` : message;
}

/**
 * Download the shared document, retrying short-lived failures.
 *
 * Paste hosts rate-limit and, from shared CI addresses, sometimes refuse the
 * connection outright. "fetch failed" alone told the submitter nothing, so the
 * cause is carried into the message and a 429 or 5xx gets two more tries.
 */
/**
 * The address to fetch, with a cache-buster for gist content.
 *
 * A gist's raw address is fronted by a CDN that keeps it for five minutes, so
 * an author who edits their gist and comments `update` straight away would have
 * the old revision read back to them. A changing query string makes the CDN
 * miss and serve the revision that is on the gist now.
 */
function freshUrl(target) {
  if (!/^https:\/\/gist\.githubusercontent\.com\//i.test(target)) return target;
  return `${target}${target.includes('?') ? '&' : '?'}rimu=${Date.now()}`;
}

async function download(target) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(freshUrl(target), {
        headers: {
          Accept: 'text/plain, application/json;q=0.9, */*;q=0.5',
          'User-Agent': USER_AGENT,
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`The link answered HTTP ${response.status}.`);
      } else if (!response.ok) {
        throw new Error(`The link answered HTTP ${response.status}.`);
      } else {
        return await response.text();
      }
    } catch (error) {
      if (error instanceof Error && /^The link answered HTTP/.test(error.message)) {
        throw error;
      }
      lastError = error;
    }
    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 3_000));
    }
  }
  throw new Error(`The link could not be downloaded: ${describeFetchError(lastError)}.`);
}

async function readDocument(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new Error('The issue does not contain a usable link.');
  }
  if (url.protocol !== 'https:') throw new Error('Only https links are accepted.');

  // dpaste shows a page and serves the text at <url>.txt.
  const target =
    /^https:\/\/(www\.)?dpaste\.com\/[A-Za-z0-9]+$/.test(url.toString())
      ? `${url.toString()}.txt`
      : url.toString();

  // The workflow downloads with curl first, because dpaste's certificate chain
  // hangs off a root that Node's bundled store does not carry. Node's own
  // fetch remains as the fallback for any other link.
  const local = String(process.env.DOCUMENT ?? '').trim();
  const status = String(process.env.DOWNLOAD_STATUS ?? '').trim();

  if (local && (!status || status === '200')) {
    let text;
    try {
      text = fs.readFileSync(local, 'utf8');
    } catch (error) {
      throw new Error(
        `The downloaded document could not be read${status ? ` (HTTP ${status})` : ''}: ${error.message}`
      );
    }
    return checkedDocument(text);
  }

  try {
    return checkedDocument(await download(target));
  } catch (error) {
    const note = status && status !== '200' ? ` The download step answered HTTP ${status}.` : '';
    throw new Error(`${String(error.message).replace(/\.$/, '')}.${note}`);
  }
}

function checkedDocument(text) {
  if (text.length > MAX_BYTES) throw new Error('The document is larger than 1 MB.');
  if (/^\s*<(!doctype|html)/i.test(text)) {
    throw new Error('The link opened a web page instead of a modpack document.');
  }
  return text;
}

function parseDocument(text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error('The document is not valid JSON.');
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('The document is not a RIMU modpack.');
  }
  if (String(doc.schema ?? '').toLowerCase() !== MODPACK_SCHEMA) {
    throw new Error(`Unsupported schema "${doc.schema ?? ''}".`);
  }
  const name = String(doc.name ?? '').trim();
  if (!name) throw new Error('The modpack has no name.');
  const mods = Array.isArray(doc.mods) ? doc.mods : [];
  const usable = mods.filter(
    (mod) =>
      mod &&
      typeof mod === 'object' &&
      PACKAGE_ID.test(String(mod.packageId ?? '').trim())
  );
  if (usable.length === 0) throw new Error('The modpack lists no usable mods.');
  if (usable.length > MAX_MODS) throw new Error('The modpack lists too many mods.');
  return { name: name.slice(0, 120) };
}

async function main() {
  assertCanWrite();

  const author = String(process.env.AUTHOR ?? '').trim();
  if (!/^[A-Za-z0-9-]{1,39}$/.test(author)) {
    throw new Error('The issue author is not a GitHub user name.');
  }
  const link = String(process.env.LINK ?? '').trim();
  if (!link) throw new Error('No link was found in the issue body.');

  const text = await readDocument(link);
  const { name } = parseDocument(text);

  const folder = path.join(root, 'packs', author.toLowerCase());
  const hash = (await import('node:crypto'))
    .createHash('sha256')
    .update(text)
    .digest('hex')
    .slice(0, 8);
  const file = `${slugOf(name)}-${hash}.json`;
  const target = path.join(folder, file);

  if (fs.existsSync(target)) {
    out('added', '');
    out('duplicate', 'true');
    console.log('That exact pack is already in the list.');
    return;
  }

  const issue = Number.parseInt(process.env.ISSUE ?? '', 10);
  // A re-upload through the same issue replaces that issue's pack, and it does
  // so only here: the document above has already passed every check.
  if (
    String(process.env.REPLACE ?? '') === '1' &&
    Number.isFinite(issue) &&
    issue > 0
  ) {
    const { removePacksForIssue } = await import('./packs-for-issue.mjs');
    const replaced = removePacksForIssue(root, issue);
    if (replaced.length > 0) console.log(`Replacing ${replaced.join(', ')}`);
    out('replaced', replaced.join(', '));
  }

  const existing = fs.existsSync(folder) ? fs.readdirSync(folder).length : 0;
  if (existing >= MAX_PACKS_PER_AUTHOR) {
    throw new Error(
      `@${author} already has ${existing} packs, which is the per-author limit.`
    );
  }

  fs.mkdirSync(folder, { recursive: true });
  // "wx" fails rather than replacing a file that appeared in the meantime.
  fs.writeFileSync(target, text.endsWith('\n') ? text : `${text}\n`, {
    encoding: 'utf-8',
    flag: 'wx',
  });

  // Votes are reactions on the submission issue, so the number is kept beside
  // the pack. The pack document itself is never touched after acceptance.
  if (Number.isFinite(issue) && issue > 0) {
    const { metaPathFor } = await import('./build-index.mjs');
    fs.writeFileSync(
      path.join(root, metaPathFor(`packs/${author.toLowerCase()}/${file}`)),
      `${JSON.stringify({ issue, up: 0, down: 0 }, null, 2)}\n`,
      'utf-8'
    );
  }

  const { buildIndex } = await import('./build-index.mjs');
  buildIndex(root);

  out('added', `packs/${author.toLowerCase()}/${file}`);
  out('duplicate', 'false');
  console.log(`Added packs/${author.toLowerCase()}/${file}`);
}

main().catch((err) => fail(err.message));
