# Launch regression checks

Run from the frontend checkout with an existing Playwright installation. If it is outside normal Node resolution, set `PLAYWRIGHT_MODULE` to its module directory. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing Chrome/Chromium executable when needed. These checks do not download tools.

```text
python -m unittest discover -s tests -p test_*.py
node --test tests/article-r2-reader.test.mjs tests/article-index-r2-reader.test.mjs tests/data-snapshot-r2-reader.test.mjs tests/calendar-live-reader.test.mjs tests/economy-charts.test.mjs tests/news-source.test.mjs
node tests/critical-journeys.mjs
node tests/january-launch-regression.mjs
```

`critical-journeys.mjs` starts its own loopback server and tests 1440×900 and 390×844: desktop/mobile navigation, internal header/footer link responses, company/ticker search and no results, company profile to chart navigation, chart ranges and unknown symbols, guest watch/account gates, invalid emails, disconnected accounts, unavailable OAuth and OTP rate-limit recovery. Account provider replies are test-only mocks; the check never sends mail, creates accounts or calls real providers. Financial displays use unmodified repository snapshots. All external traffic is aborted and any real write attempt fails the check.

`january-launch-regression.mjs` targets a checkout containing the integrated Globe changes (#361/#363/#360). It checks first-frame poster reveal on initial load/reload, desktop and touch drag, API failure/retry/static fallback, the 48-hour request, and article/catalog entry points. The empty API reply and its timestamp are clearly synthetic protocol fixtures, not a financial dataset or evidence of live service freshness. Set `QA_NO_WEBGL=1` for the required second run that exercises the 2D fallback.

Set `QA_SITE_ROOT` to a separate checkout (default: current directory) and `QA_OUTPUT` to an evidence directory (defaults under ignored `qa/`). Both runners save JSON results and labeled screenshots and return nonzero for failed assertions. Uncaught browser errors are not suppressed; the existing intermittent `Transition was skipped` can fail the critical journey even when the destination renders. Retain the failed result when a rerun passes.

The loopback server models clean `.html` paths but does not emulate Cloudflare Functions, CSP, caching or provider CORS. These are offline UI regressions, not production, real-device or accessibility certification. The 390 px check is Chromium emulation, not an iPhone. Browser journeys are explicit commands; current CI runs Python on Linux/Windows and the selected Node data tests. A mandatory browser CI job and hosted release-candidate checks remain release coverage gaps.

Use `QA_PUBLIC_ONLY=1` to skip dedicated account journeys. For a company-only stress run, set `QA_COMPANY_ONLY=1` and `QA_COMPANY_ATTEMPTS=12`. The output preserves each attempt, destination URL and runtime-error stack. Set `QA_MOTION=normal` to compare against the default reduced-motion run. A separate diagnostic run with `QA_DISABLE_NAV_TRANSITIONS=1` removes only the cross-document CSS transition opt-in from the loopback response. It never changes site source and does not suppress errors. Use a distinct `QA_OUTPUT` for each variant. `QA_CAPTURE_VIDEO=1` also records WebM when Playwright's matching installed FFmpeg is available.

Run `node tests/january-candidate-matrix.mjs` with `QA_CANDIDATES` set to a JSON object mapping `search`, `history`, `education` and `company` to the corresponding absolute local checkout paths. Build each candidate's required assets first. The runner captures labeled screenshots and Playwright trace recordings. Set `QA_ACCESSIBILITY=1` for a browser accessibility-tree, control-size, and 200% root text-size inventory. Review candidate flags with actual assistive technology before treating them as confirmed WCAG failures. Repeat the individual candidate checks against the integrated artifact once the release set is selected.

Run `node tests/january-data-scale.mjs` with `QA_SITE_ROOT` pointing to the release checkout and `QA_HISTORY_ROOT` to the Historical Explorer candidate. It checks missing and duplicate record keys in the supplied public samples, then uses replayed real rows in Chrome for JSON parse and index timing. The historical benchmark uses a projection limited to list-card fields. These timings exclude network, rendering and physical-device performance.
