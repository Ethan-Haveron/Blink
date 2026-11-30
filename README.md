# Blink (`b/link`)

Open-source, zero-dependency Manifest V3 Chrome extension for instant `b/` URL shortcuts—inspired by OSlash.

## Features
- **True address-bar shortcuts**: Type `b/docs` and hit **Enter**. `b/docs` stays clean in the address bar until you submit, then redirects in Chrome's network layer before DNS resolution (`declarativeNetRequest`).
- **Search-hijack fallback**: If a fresh Chrome profile tries to search `b/docs` on Google/Bing/DuckDuckGo/Brave/Kagi instead of navigating to `http://b/docs`, Blink catches it immediately and redirects anyway.
- **Dynamic `{1}` paths**: Map `b/gh` → `https://github.com/{1}`, then type `b/gh/torvalds` to jump straight to `https://github.com/torvalds`.
- **Instant create on miss**: Typing an unknown `b/standup` opens a quick create card instead of a DNS error page.
- **Chrome Sync + JSON backup**: Shortcuts sync automatically across your Chrome profiles, with one-click JSON import/export.

## Install locally (30 seconds)
1. Put all 6 files (`manifest.json`, `background.js`, `popup.html`, `popup.js`, `notfound.html`, `notfound.js`) into a single folder named `blink-extension`.
2. Open Chrome and go to `chrome://extensions`.
3. Toggle **Developer mode** on (top right).
4. Click **Load unpacked** and select your `blink-extension` folder.

## Test it out
Three starter shortcuts are included on install:
- Type `b/docs` + Enter → Google Docs
- Type `b/gh/vercel` + Enter → `https://github.com/vercel`
- Type `b/` + Enter → Full-page Blink dashboard
- Type `b/anything-new` + Enter → Instant create page
- Press **Alt+B** on any website to save the current tab as a `b/` link in one second.