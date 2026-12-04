# Local archive and R2 proof of concept

The proof uses a filesystem bucket and a Release 2b public package. It changes no deployment configuration or production readers. Release 2c can keep shipping with the existing package and Search while this work proceeds separately.

## Reproduce the checks

From the frontend checkout, use Node 22 and point the runner at a collected public release directory.

```sh
node --test tests/r2-proof.test.mjs tests/seo-edge.test.mjs tests/search-worker.test.mjs
node tools/r2-proof/run.mjs .local/r2b-collected-verify .local/r2-proof all
```

The last argument also accepts `archive`, `search` or `facility`. The output contains JSON measurements and a fresh local bucket per archive run. Keep these generated files outside builds. Use a sanitized public artifact as input.

## Consolidation and staging verification

`staging-benchmark.mjs` verifies exact member ranges and Search ranking through the original engine. `browser-benchmark.mjs` exercises cold and memoized Search at 390 px over a throttled loopback connection and records facility draw timings at all three zoom levels. Set `QA_CHROME` to an installed Chrome or Chromium executable. Both runners take the same artifact and report-directory arguments shown above.

The staging controls, baseline evidence and rollback drill are in the [private December Integration plan](https://github.com/investedia/investedia-investedia-docs/pull/85).

## Archive URLs and SEO

The local reader maps the existing asset URLs to immutable SHA-256 objects. All 149 historical article shards (136,695,228 bytes) and all 3,898 legacy paths including the ID lookup (189,979,669 bytes) round-tripped with matching hashes. Moving both groups would remove 4,047 static files before adding any migration files. Against the 18,465-file Release 2b package, that leaves 14,418 static files before those additions.

Keep the historical catalog, Search URLs, story handler, sitemap and SEO eligibility metadata in their existing locations. The migrated-story regression calls the real server-side story handler with an archive-bucket adapter and no static story copy. It checks the existing URL, canonical, robots policy and attributed body. The archive checks cover every historical asset URL. This proof did not run a hosted crawler or measure ranking.

## Search at 510,000 rows

The index hashes normalized title terms into dictionaries. Query-time reads are limited to the required dictionaries, delta-encoded posting pages and matching document pages. Results carry their original public URLs. The benchmark replays 143,937 published archive and coverage rows to 510,000 workload rows. Replay IDs are local only.

| Metric | Measurement |
|---|---:|
| Startup manifest | 43 bytes |
| Index payload | 103.30 MB raw, 44.64 MB gzip per object |
| Object count | 99,213 |
| Three successful sample queries | 7–25 reads, 111–264 KB raw each |
| Absent query | 1 read, 2.8 KB raw |

This is a local in-memory benchmark with exact title-term intersection. Before a hosted trial, group small posting objects and reduce document overfetch. Compare ranked results, filters and miss handling against production Search, and measure cold and warm mobile latency on actual network conditions. Keep the existing Search reader during the trial.

## Facilities at 200,000–500,000 rows

Store attributed public detail records in 2° spatial cells with paged details capped at 48 KiB raw. Keep the Globe overview and existing company and facility identifiers in the release. Fetch details as needed. The layout rejects duplicate IDs, invalid coordinates and unpublished records, and retains source references.

| Rows | Objects | Detail payload raw / gzip | Directory |
|---:|---:|---:|---:|
| 200,000 | 3,000 | 36.51 / 4.06 MB | 28.9 KB |
| 500,000 | 3,856 | 92.18 / 8.89 MB | 28.9 KB |

The benchmark replays 40,631 linked public records, which preserves the original hot spots. A geographically diverse corpus may increase directory size. A later preview should measure dense viewport paging and prove that every source permits commercial hosting and redistribution.

## Monthly cost estimate

Assumptions for the archive, search and facility serving layer are 12 Function requests per visitor, 4 CPU-ms per request, 70% edge hits before R2, 7 GB-month of Standard storage for two releases and 100,000 Class A operations per month. These are planning inputs. Local search samples can require more reads than this model allows, so measure the grouped layout before relying on it.

| Monthly visitors | Function requests | R2 reads | Workers Standard + R2 |
|---:|---:|---:|---:|
| 10,000 | 120,000 | 36,000 | $5.00 |
| 100,000 | 1,200,000 | 360,000 | $5.00 |
| 1,000,000 | 12,000,000 | 3,600,000 | $5.96 |

R2 adds $0 in the modeled cases if the account has its full free allowance available. At 1M visitors and zero cache hits the model rises to $6.68. Shared usage, daily peaks, other infrastructure and taxes are outside these estimates. The two smaller cases may fit Workers Free if daily requests and CPU limits permit. Rates checked December 4, 2026. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

## Promotion and rollback

1. Stage a release under its own manifest. Validate object lengths and hashes, the referenced paths, and origin metadata before selecting it. Keep the prior reader and static artifact available throughout an eventual preview.
2. Switch the active pointer with an expected-current check. The local store uses a lock and atomic rename. A cloud implementation must use a supported conditional write or a single serialized publisher. Cache immutable objects under their hashes and revalidate the public URL against the current release.
3. If checks fail after promotion, switch the pointer back with the same expected-current check and verify canonical story responses and historical bodies. Use only a hash-matching static fallback. Return a retryable 503 for unavailable data and a 404 for withdrawn paths. Review any legal withdrawals before selecting the prior manifest.
4. Keep both versions through the rollback window. Reconcile the approved corpus and preview checks before removing the static archive from a release. Cloud binding, storage activation and external rollout require approval.
