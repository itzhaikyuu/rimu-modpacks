import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Fail early, in words the submitter can act on, when the workflow cannot push.
 *
 * Without this the job spends the submitter's link, validates the pack, and
 * only dies at `git push` with a raw 403. The probe is a dry-run push to a
 * throwaway ref: the server answers whether this token may write, and a dry run
 * writes nothing. The API's `permissions.push` was not a reliable answer — it
 * reported no write access on a repository whose Actions setting was already
 * "Read and write".
 */
export function assertCanWrite() {
  if (!String(process.env.GITHUB_REPOSITORY ?? '').trim()) return; // Not in Actions.

  try {
    execFileSync(
      'git',
      [
        'push',
        '--dry-run',
        '--no-verify',
        'origin',
        'HEAD:refs/heads/rimu-permission-check',
      ],
      { cwd: root, stdio: 'pipe', encoding: 'utf8', timeout: 30_000 }
    );
  } catch (error) {
    const output = `${error?.stderr ?? ''}${error?.stdout ?? ''}`;
    const line =
      output
        .split('\n')
        .map((part) => part.trim())
        .filter(Boolean)
        .find((part) => /permission|denied|403|protected|not allowed/i.test(part)) ??
      output.trim().split('\n').pop() ??
      'git reported no reason.';
    throw new Error(
      `This repository does not let the workflow write, so nothing could be saved (${line}). Set Settings → Actions → General → Workflow permissions to "Read and write", then try again.`
    );
  }
}
