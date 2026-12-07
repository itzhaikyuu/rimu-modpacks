# RIMU shared modpack list

Mod lists that RIMU shows under **Instances → Shared modpacks** live here.
There is no server behind it: GitHub holds the packs, the votes and the
`index.json` the app reads.

## Adding a pack

You do this from RIMU, not from GitHub.

1. Open the instance you want to share and press **Share link**. RIMU builds
   the list.
2. Press **Post to the shared list**. RIMU uploads that list as a private gist
   on your own GitHub account and opens this repository's submission form with
   the gist's raw address already filled in. Posting is a write to GitHub, so it
   needs a token with the gist permission in RIMU's settings.
3. Submit the form. The repository checks the document with the same rules
   RIMU uses on import. If it passes, the pack is written to `packs/<your-login>/`
   and the issue is closed with a reply. If it fails, the reply says why and
   nothing is added.

There is no review queue: a submission that passes the checks is listed.
Pull requests are never merged, so nobody can change or delete someone else's
pack through one.

## Voting

A pack's votes are 👍 and 👎 reactions on its submission issue. They are counted
every 30 minutes and written into `index.json`, so reading the list in RIMU
needs no GitHub account. Pressing the same reaction again removes it.

## Files

```
packs/<author>/<name>-<hash>.json            one pack, exactly as uploaded
packs/<author>/<name>-<hash>.json.meta.json  its issue number and vote counts
index.json                                   what the app reads
scripts/accept-submission.mjs                checks and files one submission
scripts/manage-pack.mjs                      applies "update" and "remove" commands
scripts/packs-for-issue.mjs                  finds the packs one issue owns
scripts/write-access.mjs                     fails early when the job cannot push
scripts/collect-votes.mjs                    counts reactions into the index
scripts/build-index.mjs                      rebuilds index.json from packs/
.github/workflows/accept-modpack.yml         runs all of the above
.github/ISSUE_TEMPLATE/submit-modpack.md     the form RIMU links to
```

A pack file is never edited after it is written. Votes and the issue number live
in the sidecar, so what a reader downloads is byte-for-byte what its author
uploaded.

`index.json` is produced by the workflow. Nothing in this repository needs to be
run by hand.

## Updating or removing your pack

Comment on the issue that submitted your pack. Only that issue's author, or a
maintainer, can do this, and only the pack belonging to that issue is touched.

- `remove` (or `delete`, `unlist`, `withdraw`) deletes the pack and its sidecar,
  rebuilds `index.json`, and closes the issue.
- `update` re-reads the link already on the issue. That address serves the
  newest revision of your gist, so editing the gist (its page is in the issue
  body) and then commenting `update` is the whole update. `update <link>` works
  too if you would rather send a new address. The document is checked exactly
  like a submission, and only if it passes are the old files removed, so a bad
  document cannot take the existing pack down with it. Votes restart from zero,
  since they belong to the issue, and the next count restores whatever
  reactions it still has.

Either command replies on the issue with what happened. This also comes from the
workflow, so nothing here needs to be run by hand.
