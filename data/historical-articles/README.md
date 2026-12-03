# Historical articles (unpublished data)

Four separately reviewed batches of historical articles from 2016–2020. **Not published and not wired into any page.** The Globe, the Historical Explorer and search belong to other sessions; they can read these files once the owner approves.

| Folder | Articles | Sources |
|---|---|---|
| `batch-1-core` | 2,688 | World Bank, BIS, US Government, ADB/AfDB/BII IATI data |
| `batch-2-wto` | 132 | WTO official documents (WT/DS…), free for public use |
| `batch-3-wikidata` | 455 | Wikidata (CC0): listings, ownership changes, openings |
| `batch-4-elections` | 27 | Wikidata (CC0): presidential elections |

Each folder has `articles.json`, Globe day files in `events/`, `manifest.json` (counts, checksum) and `ATTRIBUTION.md` (credit lines; World Bank and BIS articles must stay free to read). Every record has `"published": false`.

Written by fixed rules from the cited sources, with no AI-written text. Licence evidence is in the private docs repo.

Not investment advice.

## Release 2 staging (3 Dec 2026, branch claude/zen-ramanujan-u681sz)

- `batch-13-backfill-v3`: 6,976 articles from the historical backfill v3 (backend `claude/intelligent-maxwell-olydby`, 75 packets). 4,929 are Claude-written and passed the evidence checks (`ai_written: true`, need the AI-assisted label); 2,047 are rule-built. 0 duplicates of batches 1–12 by ID, draft ID or headline. World Bank credits get `no_paywall: true`. One record is held because it has only one paragraph.
- Integration package rebuilt with the existing tool: 33,923 search rows, 14/14 checks pass. Year-precision and month-precision events are left out of the day and week Globe files, so they no longer pile up on 31 Dec or the 1st of the month.
- Every record stays `published: false` / `awaiting_owner_approval`. Reconciliation: private docs repo, `design/release-2/`.
