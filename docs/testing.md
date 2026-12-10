# Testing

| Level | Command | What it proves | What it cannot prove |
| --- | --- | --- | --- |
| Unit | `npm test` | Logic: detection for 12 real user agents, method choice, streaming loads, error mapping, fallbacks, gesture-safe call order, object-URL lifecycle, React hook | Anything a real browser does |
| Simulated browsers | `npm run test:browser` | The built package in real Chromium, WebKit and Firefox engines with iPhone/Android emulation: module loading, detection, real downloads (file name and SHA-256 of the bytes), one transfer for preview + save, gesture timing using the engine's real `navigator.userActivation` | Real share sheets (stubbed), Photos/gallery behaviour, iOS-specific timing and memory limits |
| Real devices | manual, checklist below | Everything the user sees | - |

**Simulated is not real-device testing.** Emulation changes the user agent, viewport and touch input of a desktop engine. Playwright's WebKit is not iOS Safari and has no Web Share API; the share path is exercised with a recording stub.

## Running the simulated tests

```bash
npm install
npx playwright install chromium webkit firefox   # once
npm run test:browser                             # STRICT=1 fails when an engine is missing
```

Results are printed and written to `browser-test/results.json`.

## Testing on a real phone

The share sheet needs a **secure context** (HTTPS). The simplest option is the hosted demo:

**https://allgucci.github.io/save-to-device/** - GitHub Pages, HTTPS, synthetic test media only. The page makes no requests except for its own files and sends nothing anywhere; *Copy test report* only copies text to your clipboard.

To test your own build instead, serve it over HTTPS on your network:

```bash
# one-time: a certificate the phone trusts (e.g. mkcert; install its root CA on the phone)
mkcert -key-file key.pem -cert-file cert.pem 192.168.1.20
HOST=0.0.0.0 TLS_CERT=cert.pem TLS_KEY=key.pem npm run demo
# open https://192.168.1.20:5178 on the phone
```

### Checklist (record results in compatibility.md)

For each device/browser (Safari, installed PWA on iOS; Chrome, Samsung Internet, Firefox on Android):

1. The capability table matches expectations (platform `ios`/`android`, secure context `true`, can share video/mp4 `true` in Safari/Chrome).
2. **Video, auto-load on:** one tap on *Save to device* opens the share sheet. iOS: *Save Video* is offered and the clip appears in Photos. Android: Photos/Files are offered; saving works.
3. **Video, auto-load off + slow network:** first tap loads; on iOS expect `needs-another-tap` ("tap Save again"), second tap opens the share sheet.
4. Cancel the share sheet: no message, nothing saved.
5. **Image:** *Save Image* (iOS) / gallery (Android).
6. Firefox for Android: download starts; the file appears in Downloads with the right name.
7. Preview plays from memory (no second download; check the server log or network panel).
8. Release, then save again: works.
9. Installed PWA (home screen) on iOS: repeat 2-5.
10. An in-app browser (e.g. open the demo link from Instagram): note what happens; the capability table shows `inAppBrowser`.
11. After each device: tap *Copy test report* and keep the text (or file a *Real-device test result* issue).
