# Contributing to Seyn

Keep contributions small, reviewable, and consistent with the desktop music-player architecture described in [`docs/architecture.md`](docs/architecture.md).

Before submitting a change:

```bash
npm ci
npm test
npm run check
npm run build
```

Check that the change does not add credentials, personal media, cache files, `.env` files, or generated installer output. Preserve the existing dark/light theme behavior, keyboard-accessible controls, playback contexts, history semantics, and playlist ordering.

Do not include credentials, personal media, cache files, generated installers, or private user data in commits. Explain user-visible behavior changes in the pull request and include tests for new pure logic where practical.
