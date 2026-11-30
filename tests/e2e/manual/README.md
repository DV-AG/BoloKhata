# Manual browser walkthroughs (demo mode)

These scripts drive a real Chromium against a running build. They are run by hand
until Phase 4 adds a Playwright test suite to CI. They need the `playwright`
package and a Chromium browser available on the machine (not a project dependency).

```bash
npm run build && npx next start -p 3123
```

```bash
node tests/e2e/manual/demo-flow.cjs
```

```bash
node tests/e2e/manual/voice-flow.cjs
```

`voice-flow.cjs` replaces the browser's speech recognition and speech synthesis with
fakes, so it checks BoloKhata's voice logic, not real microphone or accent quality.
Failure screenshots go to the system temp folder (or the folder given as the first argument).
