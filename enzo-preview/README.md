# Enzo's live preview

The launch page (`public/enzo/index.html`, served at enzo.atie.dev) shows Enzo's own web app in a frame, running on
sample data. This folder builds that frame and tests the page.

- `src/gateway.js` answers Enzo's web app from the page's memory, through Enzo's own SDK. No network, no storage.
- `src/sample.js` holds the sample data. All of it is made up.
- `src/main.js` mounts the app, opens the part a tab asks for, and keeps it from moving the outer page.
- `public/enzo/app/` is the built result. Don't edit it by hand.

## Rebuild for a new Enzo

```bash
git clone --branch v0.4.1 https://github.com/Atishay8192261/Enzo /tmp/enzo
(cd /tmp/enzo && pnpm install --frozen-lockfile)
node enzo-preview/build.mjs /tmp/enzo
```

Then change the version in `src/gateway.js` and on the page, and take new pictures.

## Test

```bash
npx next build && npx next start &
cd enzo-preview && npm ci && npx playwright install chromium webkit
npx playwright test       # every preview clicked through, keyboard, less motion, sizes, links
node test/capture.mjs     # pictures, a recording, and the page's weight, in out/
```

GitHub runs the same on every pull request that touches the page (`.github/workflows/enzo-page.yml`).

## Sources

Fonts: Geist and Geist Mono 1.10.0 (OFL), cut to Latin. Design: vercel.com/geist, vercel.com/design.md and Vercel's
Web Interface Guidelines.
