# Real browser validation

Date: 2026-11-19

The production extension was tested with isolated temporary profiles and local demonstration pages. No user browser profile or real browsing data was used.

## Edge

- Edge 157.0.4341.60
- Result: 15/15 checks passed
- Covered: pending consent, declined recording, grant without backfilling existing tabs, typed navigation, same-tab links, opener tab branch, close/reopen, pause, excluded domain, resume without invented source, cleanup protection, undo, JSON export/import, full restart, screenshot capture.

## Chrome

- Chrome 157.0.8103.79
- Result: 15/15 checks passed
- The branded Chrome binary was started with its extension debugging interface and loaded the unpacked production build in an isolated profile. This is an API/runtime check, not a Chrome Web Store installation check.

## Screenshots

The current `store-assets/screenshot-home-1280x800.png` and `store-assets/screenshot-path-1280x800.png` are captured from the production React extension, using local demonstration data labelled `[演示]`. The screenshots do not show the AI prototype.

## Known limits

- Edge is the primary development environment.
- Chrome uses the same Chromium build and passed the isolated runtime flow above; store installation and update remain untested until a listing exists.
- Safari and Firefox are not supported by this package.
