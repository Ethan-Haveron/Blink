# Blink test tools

Browser scripts that check the extension without clicking through it by hand. They are development tools and are not part of the extension. Do not include `tools/` in a Web Store zip.

| Script | What it does | Needs |
| --- | --- | --- |
| `shoot.py <folder> <tag>` | Opens the options page (also with the create dialog open), the not-found page and the floating panel, saves screenshots to `tools/test/shots/<tag>/`, and prints an audit: console errors, distinct font sizes, radii, shadows, blur, gradients, clipped text and off-scale text | A mocked `chrome` API (built in) |
| `func.py <folder>` | Behavior checks on those pages: list, search, create, delete and undo, menu, not-found save, panel create and Esc | The same mock |
| `ext.py <folder>` | Loads the real unpacked extension in Chromium and checks: the service worker starts, redirect rules are installed, `b/docs`, `b/gh/vercel`, `b/` and an unknown slug redirect correctly, and the CSS loads from a web page | Full Chromium (not the headless shell) |

## Setup
```
pip install playwright
python3 -m playwright install chromium
python3 tools/test/func.py .
python3 tools/test/ext.py .
python3 tools/test/shoot.py . mytag
```

On a Mac or Windows machine that is all you need. On a bare Linux server some system libraries may be missing (for example `libnspr4`, `libnss3`, `libcups2`); install them with your package manager.

## What these tests do not cover
1. Typing in the real address bar. `ext.py` navigates to `http://b/...` directly with `b` mapped to localhost, which exercises the redirect rules but not Chrome's search-or-navigate decision.
2. The toolbar click and `Alt+B`. Chrome only grants `activeTab` on a real user gesture.
3. Other Chromium browsers and real Chrome sync across devices.
4. How it looks. The scripts measure and screenshot; a person has to look at the screenshots.

## Last run (0.3.0, 2026-12-11)
`func.py` 19 of 19, `ext.py` 12 of 12, `shoot.py` 0 errors on all five states. On 0.2.1 `ext.py` passes the 8 routing checks and fails the 4 token checks, as expected.
