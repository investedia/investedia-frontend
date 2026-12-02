# Globe integration preview (not production)

Branch `preview/globe-integration` = main + **#362** (per-file asset versions) + **#361** (globe startup fix, includes **#363** globe source resync) + **#360** (Codex: fresh 48h connections + fallback) + **#359** (logo loading) + **#356** (Graphics quality) + **#358** (companies spatial index).
Deployed only to the Cloudflare Pages preview alias `preview-globe` (`.github/workflows/preview-pages.yml`); production is untouched.

Conflict resolutions (by intent, not by side):
- `assets/globe/app.html` (#356 vs #360): kept #356 (old Performance switch folded into Graphics quality, one-time migration of the saved setting); took #360's 24h default window and validated news loader.
- Globe sources: `tools/globe-news/*` resynced so the build reproduces the merged `assets/globe/news.html` byte for byte (`python3 tools/globe-news/build.py --check`).
- Generated pages: rebuilt once from the merged sources with per-file asset versions.

## What to check
- Homepage: the loading picture stays until the globe has drawn a real frame, then the live globe; drag, zoom and country clicks work at once. No 4–5 s freeze.
- Without WebGL (Chrome: Settings > System > "Use graphics acceleration" off): the 2D globe appears instead of a blank globe.
- Loading: logo screen on the first page of a new private window.
- Globe app: Graphics quality (menu or `?gq=high|balanced|performance`), `?fps=1`, `?bench=1`.
- Connections: until backend #150 is deployed, `/v1/connections?window=48h` returns 400 in production, so this preview uses the static fallback (`assets/globe/connections.json`, dated 2026-11-08). After #150 is deployed (owner approval), the same preview loads the 48h API data (about 114 KB instead of 2.2 MB).

Local combined test results: `investedia-investedia-docs/design/launch/integration-tests-2026-12-02.md`.
