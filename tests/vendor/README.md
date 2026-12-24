# Test-only vendored files

Not deployed (`tests/` is excluded by `.github/workflows/deploy-pages.yml`). Used only by local browser audits.

| File | Source | Version | SHA-256 | Licence |
|---|---|---|---|---|
| `axe-4.10.3.min.js` | npm `axe-core@4.10.3`, file `axe.min.js` (npm integrity `sha512-Xm7bpRXnDSX2YE2YFfBk2FnF0ep6tmG7xPh8iHee8MIcrgq762Nkce856dYtJYLkuIoYZvGfTs/PbZhideTcEg==`) | 4.10.3 (pinned by `tests/a11y.spec.mjs`) | `880970c081707360e64f34cea25ff91892f5bc95675b0776925b9709dd8a68bb` | MPL-2.0 (`axe-LICENSE.txt`, bundled notices `axe-LICENSE-3RD-PARTY.txt`) |

To verify: `npm pack axe-core@4.10.3 && tar xzf axe-core-4.10.3.tgz && sha256sum package/axe.min.js`.
