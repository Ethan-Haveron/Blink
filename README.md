# Blink (`b/link`)

Open-source, zero-dependency Manifest V3 Chrome extension for instant `b/` URL shortcuts—inspired by OSlash.

## Features
- **True address-bar shortcuts**: Type `b/docs` and hit **Enter**. `b/docs` stays clean in the address bar until you submit, then redirects in Chrome's network layer before DNS resolution (`declarativeNetRequest`).
- **Search-hijack fallback**: If a fresh Chrome profile tries to search `b/docs` on Google/Bing/DuckDuckGo/Brave/Kagi instead of navigating to `http://b/docs`, Blink catches it immediately and redirects anyway.
- **Named dynamic paths**: Use any `{name}` placeholder—e.g. map `b/gh` → `https://github.com/{repo}` or `b/mail-search` → `https://mail.google.com/mail/u/#search/{search}`, then type `b/gh/torvalds`.
- **Dedicated Shortcuts page (`options.html`)**: Clean table view with favicons, instant search, Create/Edit modal, row click to open in a new tab, 3-second shrinking-bar Undo on delete, and flexible JSON Import/Export under `⋮`.
- **Floating Quick Panel (`Alt+B` or toolbar icon)**: Drops in as a rounded floating card with breathing room on any webpage (like Prod or Fonts Ninja), with click-outside/`Esc` to close and automatic fallback to `options.html` on New Tab or `chrome://` pages.
- **Instant create on miss**: Typing an unknown `b/standup` opens a quick create card instead of a DNS error page.
- **Per-shortcut Chrome Sync + local overflow**: Each shortcut is stored in its own `chrome.storage.sync` key (`s:`) for conflict-free cross-device syncing (up to 500 synced shortcuts), with a local mirror and automatic local overflow if sync fills up.

## Install locally (30 seconds)
1. Put all 10 extension files (`manifest.json`, `storage.js`, `background.js`, `overlay.js`, `options.html`, `options.js`, `popup.html`, `popup.js`, `notfound.html`, `notfound.js`) into a single folder named `blink-extension`.
2. Open Chrome and go to `chrome://extensions`.
3. Toggle **Developer mode** on (top right).
4. Click **Load unpacked** and select your `blink-extension` folder.

## Test it out
Three starter shortcuts are included on install:
- Type `b/docs` + Enter → Google Docs
- Type `b/gh/vercel` + Enter → `https://github.com/vercel`
- Type `b/` + Enter → Full Shortcuts manager (`options.html`)
- Type `b/anything-new` + Enter → Instant create page
- Press **Alt+B** on any website to save the current tab as a `b/` link in one second.