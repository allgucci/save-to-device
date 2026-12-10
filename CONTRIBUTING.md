# Contributing

Thanks for helping! Bug reports from **real devices** are especially valuable: please include the device, OS version, browser (or "installed web app"), and the demo's *Copy test report* output.

## Development

```bash
npm install
npm run typecheck
npm test                 # unit tests (Vitest + jsdom)
npx playwright install chromium webkit firefox   # once
npm run test:browser     # simulated browsers (real engines, emulated devices)
npm run demo             # http://localhost:5178
npm run pack:check       # what would be published
```

## Guidelines

- Keep the runtime dependency-free and the core framework-agnostic.
- Every behaviour change needs a unit test; browser-facing behaviour should also be covered in `browser-test/run.mjs` where an engine can show it.
- Never claim more than browsers report (e.g. "saved to Photos"). Keep README and `docs/compatibility.md` honest about what was tested on real devices versus simulated.
- Do not add real user media to tests or the demo; use synthetic content (`scripts/make-sample.mjs`).
- Commits: small and descriptive. By contributing you agree that your contributions are licensed under the MIT License.

## Code of conduct

This project follows the [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). Report unacceptable behaviour privately to the maintainer through GitHub.
