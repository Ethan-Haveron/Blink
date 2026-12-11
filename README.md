# Blink (`b/link`)

Open-source, zero-dependency Manifest V3 extension for instant `b/` URL shortcuts, inspired by OSlash and B/Slash. Built for Chromium browsers (Chrome, Edge, Brave and similar).

> Project docs: [`HANDOVER.md`](HANDOVER.md) (status, decisions, next steps) and [`DESIGN.md`](DESIGN.md) (design system and tokens).

## Features
- **Address-bar shortcuts**: type `b/docs` and press **Enter**. The redirect happens in Chrome's network layer before DNS resolution (`declarativeNetRequest`).
- **Search fallback**: if the browser treats `b/docs` as a web search on Google, Bing, DuckDuckGo, Brave, Kagi or Yahoo, Blink catches the navigation and redirects anyway.
- **Dynamic paths**: use a `{name}` placeholder, for example `b/gh` to `https://github.com/{repo}`, then type `b/gh/torvalds`.
- **Shortcuts page (`options.html`)**: table view, instant search, create and edit dialog, click a row to open it, 3-second undo on delete, JSON import and export under `⋮`.
- **Floating quick panel** (`Alt+B` or the toolbar icon): a card over the current page, closed with `Esc` or a click outside. On pages where extensions cannot inject (New Tab, `chrome://`, the Web Store) it opens the shortcuts page instead.
- **Create on miss**: typing an unknown `b/standup` opens a quick-create page instead of a DNS error.
- **Sync plus local overflow**: each shortcut is stored in its own `chrome.storage.sync` key (`s:`), with a local mirror. If sync is full, extra shortcuts are kept locally on that device.

## Install locally
1. Download or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the repository folder (the one that contains `manifest.json`).

## Files
| File | Purpose |
| --- | --- |
| `manifest.json` | Permissions, icons, command, background worker |
| `background.js` | Redirect rules, search fallback, message API, toolbar click |
| `storage.js` | Storage layer shared by every surface (`globalThis.BlinkStorage`) |
| `overlay.js`, `overlay.css` | Floating quick panel (Shadow DOM) |
| `options.html`, `options.js` | Shortcuts page |
| `notfound.html`, `notfound.js` | Create-on-miss page |
| `icons/` | Extension icons (16, 32, 48, 128) |

## Test it
Three starter shortcuts are added on install: `docs`, `gh` and `mail`.
- `b/docs` + Enter opens Google Docs.
- `b/gh/vercel` + Enter opens `https://github.com/vercel`.
- `b/` + Enter opens the shortcuts page.
- `b/anything-new` + Enter opens the quick-create page.
- `Alt+B` on any website opens the floating panel.

## Changelog
### 0.2.1
- Removed the unused popup (`popup.html`, `popup.js`). The toolbar icon opens the floating panel.
- Removed the unused `tabs` and `favicon` permissions.
- Web-accessible resources reduced to `overlay.css`, `options.html` and `notfound.html`.
- Added extension icons.
- README corrected (file list, favicon claim) and this changelog added.

### 0.2.0
- Per-shortcut sync keys, local overflow, named placeholders, create on miss, floating panel.
