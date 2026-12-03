# Historical data: integration contract (unpublished)

Nothing here is live. Page owners wire it; the owner approves each batch before anything is published.

## Publication gate
- An article may be shown or indexed only when **both** its batch envelope (`batch-*/articles.json` → `published`) **and** the record (`published`) are `true`, and `editorial_status` is not `awaiting_owner_approval`.
- `search.json` → `rows[].published` already combines both flags. Today every row is `false`.
- Approval flips one batch at a time; checksums in each `manifest.json` change with it.

## Routes (from investedia/investedia-frontend#373)
- Reader: `/history?id=<id>`; `/story?id=<historical-id>` redirects there.
- Explorer: `research#event/<id>`.

## Files
| File | For | Notes |
|---|---|---|
| `search.json` | Universal Search | `title`, `summary`, `date`, `countries`, `company_ids` (registry canonical `lei:`/`q:`), `group_ids`, `attribution`, `no_paywall` |
| `globe/index.json`, `globe/periods/{day,week,month,year}/<key>.json` | Globe | Absolute dates; pre-clustered per period (2°/4°/8° grids, max 400 rows per file). Open any date without changing the clock. |
| `explorer/<year>.json` | Historical Explorer | rows with `related` IDs, `has_chart` |
| `companies/<id>.json` | Company pages | `events` (the company itself) and `group_events` (subsidiaries, via `via`); IDs use `_` in place of `:` |
| `company-pages.json` | Company pages | page slug → canonical ID → history file |

Full article bodies, context notes, charts, related events and credits are in `batch-*/articles.json`.

## Must stay true after integration
- Credit lines (`attribution`, chart `credit`) stay visible.
- World Bank and BIS articles (`rights.no_paywall`) are never behind a paywall.
- `background` notes are labelled "General background by Investedia, not from the cited source".
- Company links are identifier joins only. Never add links by name.
- "Not investment advice." stays visible.
| `seo.json` | SEO | per-article title (≤60), description (≤155), canonical `/history?id=`, schema.org Article/Event JSON-LD; `sitemap` lists only published rows (empty now) |

## Public bundle (Release 2 data contract)
`python3 tools/bundle_history.py` builds `assets/history/` from `data/historical-articles/`. It takes only batches that `data/releases/ledger.json` marks `published` (dataset `historical-articles`), and it stamps every row with `batch` (`historical/<batch>`) and `published: true`.
- Shards are content-hashed, each 1 MB or less: `articles/`, `search/` and `explorer/` by year, and `seo/`.
- `index.json` lists the shards.
- With every batch published, the full bundle is 203 files. Until a batch is published, the bundle holds only an empty `index.json`.
