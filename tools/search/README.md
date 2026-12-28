# Search index

`python tools/search/build_index.py` writes `assets/search/` (never committed; CI and the deploy build it).
`node tools/search/benchmark.mjs` fails when relevance drops (hit@5 below 0.95) or the index exceeds 20 MiB gzip, and shows a notice on the pull request above 90%.

## Files (format 2)

| File | Content |
| --- | --- |
| `manifest.json` | Word list, entity names, and category, topic and day of every record |
| `p-*.json` | Word → records. Words are in alphabetical order, cut into 256 files of about equal size |
| `d-*.json` | Titles, links, summaries: 160 records per file, stored by column |
| `suggest-hot/projects/more.json` | Instant suggestions; each entity is in one file only |

`build_index.py` writes the format; `expand`, `unpackPostings` and `record` in `assets/js/search-core.js` read it.

## Changing the format

Raise `SCHEMA` and the `?f=` number in `peek.js`, `search-client.js` and `search-worker.js` together (a test checks this).
The service worker answers with saved scripts first, so without a new `?f=` a returning visitor could pair an old script with the new index.
A tab that was already open during such a release needs one reload before full search works again.
