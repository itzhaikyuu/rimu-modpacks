# RIMU shared modpack list

Everything RIMU's **Instances → Shared modpacks** shows lives in this repository.
There is no server: GitHub holds the packs, the votes, and the index the app
reads. Copy this folder into a public repository and the list is live.

## How a pack gets in

1. In RIMU, open an instance → **Share link**. A dpaste link is created.
2. Press **Post to the shared list**. The GitHub issue form opens with the link
   already filled in.
3. Submitting it runs `.github/workflows/accept-modpack.yml`, which downloads
   the link, validates it with the same rules RIMU uses on import, and writes it
   to `packs/<your-login>/<name>-<hash>.json` — never anywhere else, never over
   an existing file. It then rebuilds `index.json`, replies on the issue, and
   closes it.

The workflow never merges pull requests, so nobody can use one to change or
delete someone else's pack. There is no review step: a submission that passes
validation is listed.

## How votes work

A pack's votes are 👍 and 👎 reactions on its submission issue. A scheduled job
runs every 30 minutes, counts them, and writes `up`/`down` into
`index.json` — so the app needs no GitHub account to show counts, only a plain
read of one file.

Voting in RIMU uses the GitHub token from **Settings → General**, because the
reaction is cast by your own account. One reaction per account per pack:
pressing the same vote again removes it, and switching replaces it. Reading the
list and importing a pack need no token at all.

## Files

```
packs/<author>/<name>-<hash>.json         one pack, exactly as uploaded
packs/<author>/<name>-<hash>.json.meta.json  its issue number and vote counts
index.json                                what the app reads
scripts/accept-submission.mjs             validates and files one submission
scripts/collect-votes.mjs                 counts reactions into the index
scripts/build-index.mjs                   rebuilds index.json from packs/
.github/workflows/accept-modpack.yml      runs the three above
.github/ISSUE_TEMPLATE/submit-modpack.md  the form the app links to
```

The sidecar keeps votes and the issue number out of the pack document, so the
file a reader downloads is byte-for-byte what its author uploaded.

## Setup

1. Create a public repository and copy this folder's contents into it.
2. **Settings → Actions → General → Workflow permissions**: _Read and write_.
3. Run the workflow once by hand so the first `index.json` exists.
4. In RIMU, **Settings → Instances → Shared modpack list**: the repository as
   `owner/repo`.

Votes from before this design existed have no issue number, so their buttons are
disabled and the list treats them as zero. New submissions always have one.
