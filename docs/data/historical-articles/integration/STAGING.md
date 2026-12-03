# Staged integration plan (proposal; nothing is published until the owner approves each stage)

Each stage = owner approves named batches → `published: true` on those batch envelopes and records → checksums regenerated → `integration/` rebuilt → page owners pick up only published rows.

| Stage | Batches | Articles | Why this order |
|---|---|---|---|
| 1 | `batch-7-rates-bis`, `batch-8-fx-bis`, `batch-9-commodities` | ~3,840 | Pure data from BIS / World Bank; rule-built and validated against the reviewed sets; charts on every rate/FX article |
| 2 | `batch-1-core` (World Bank, BIS, US Government, ADB/AfDB/BII) | 2,688 | The originally reviewed set |
| 3 | `batch-6-worldbank-2000-2025` | ~5,200 | Same rules as stage 2; extends the Globe and Explorer to 2000–2025 |
| 4 | `batch-5-sec-corporate` | ~1,080 | Company pages and corporate histories; registry merges only `published_batches` |
| 5 | `batch-3-wikidata`, `batch-4-elections`, `batch-2-wto` | ~2,900 | Wikidata-derived facts; rows with `review_flags` need an editor first |

Gates for every stage:
- `test_integration.py` passes; `reconcile.py` shows 0 duplicates and no publishable row outside the approved batches.
- Rows with `review_flags` (for example a possible duplicate matched on name only) are excluded until an editor clears them.
- World Bank and BIS credits stay visible; those articles are never paywalled.
- SEO: the sitemap includes only published rows; `datePublished` is set at publication time.
