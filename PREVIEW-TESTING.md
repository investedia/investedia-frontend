# Globe integration preview (not production)

Branch `preview/globe-integration` = main + #359 (logo loading) + #356 (Graphics quality) + #358 (company spatial index).
Deployed to the Cloudflare Pages preview alias `preview-globe`; production is untouched.

- Loading: open the home page in a new private window (first page of a session only).
- Graphics: Globe app menu > Graphics quality, or `?gq=high|balanced|performance`; `?fps=1` shows FPS.
- Benchmark: `?bench=1` on the Globe app URL, once per quality mode.
- Company density: see the console snippet in the session notes (10k / 25k / 50k / 100k).
