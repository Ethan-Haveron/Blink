# Blink handover

Last updated: 2026-12-11. Extension version on the `cleanup` branch: **0.2.1** (`main` is 0.2.0).
Read this first, then `DESIGN.md`. Update both whenever a version ships.

## 1. What Blink is

A Chromium extension (Manifest V3) that turns `b/slug` typed in the address bar into a redirect to a saved URL. A clone of B/Slash and OSlash for personal use first, teams later.

Constraints:
- Must work in all Chromium browsers (Chrome, Edge, Brave, Opera, Vivaldi, Arc).
- Dark theme only for now.
- Plain JavaScript, no framework, no build step, loaded unpacked.
- Least permissions possible. No network requests today.
- Personal use first. Possible team version later (Supabase).

Repo: https://github.com/Ethan-Haveron/Blink (default branch `main`).

## 2. Working agreement (how Ethan likes to work)

1. End every reply with a short numbered list of questions. Keep the rest short and plain.
2. Do not ask about things you can decide. Decide, say what you decided, let Ethan object.
3. One small change at a time, shown to him. One pull request per step.
4. Bump the version and add a changelog line in `README.md` on every change.
5. American spelling in the product ("color").
6. Say plainly what was not tested. Ethan reviews by loading unpacked and sending screenshots.
7. Looks must be professional, not "vibe coded": Vercel, Linear, Apple in spirit. Real tokens, no random values.
8. No loading theatrics. Do not highlight things on the page unless asked.
9. Keep this file and `DESIGN.md` in sync with the code.

## 3. Where we are

- Prototype 0.2.0 works (redirect, search fallback, panel, options page, create on miss).
- Ethan dislikes the look. The code review found the logic is reasonable but the UI layer is duplicated three times.
- **Decision: keep the repo and the core, restructure the code, then restyle.** Not a rewrite.
- Step 1 (`cleanup` branch, version 0.2.1) is done and awaiting review and manual testing. See section 9.

## 4. Architecture (as of 0.2.1)

| File | Lines | Role |
| --- | --- | --- |
| `manifest.json` | ~45 | MV3 manifest |
| `background.js` | 359 | Service worker. Builds redirect rules, search fallback, toolbar click, message API |
| `storage.js` | 521 | `globalThis.BlinkStorage`. Shared by background (via `importScripts`) and by pages (script tag) |
| `overlay.js` | 1,016 | Floating panel, injected on demand into the page, Shadow DOM, loads `overlay.css` |
| `overlay.css` | 1,194 | Panel styles |
| `options.html` | 1,396 | Shortcuts page. About 1,225 lines of CSS inline |
| `options.js` | 906 | Shortcuts page logic |
| `notfound.html` | 459 | Create-on-miss page. About 394 lines of CSS inline |
| `notfound.js` | 105 | Create-on-miss logic |
| `icons/` | n/a | 16, 32, 48, 128 px PNG icons (added in 0.2.1) |

Line counts are from `main` at 0.2.0. `popup.html` (456 lines) and `popup.js` (343 lines) were dead code and are deleted in 0.2.1.

### 4.1 How routing works
1. **Layer 1, `declarativeNetRequest` dynamic rules.** `background.js` rebuilds all dynamic rules from storage on install, startup and every storage change. Host permissions are `http://b/*` and `https://b/*`. Rules:
   - ID 1, priority 5: bare `b/` goes to `options.html`.
   - ID 2, priority 1: any unknown `b/<anything>` goes to `notfound.html?slug=...`.
   - ID 10 and up, priority 20 and 15: one rule per shortcut (two for placeholder shortcuts: `b/slug/<arg>` and bare `b/slug`).
   - All rules are regex rules.
2. **Layer 2, `webNavigation.onBeforeNavigate`.** When the browser treats `b/docs` as a search (typical on a fresh profile) the URL is a search results page. `extractSearchQuery()` pulls `q` or `p` from Google, Bing, Brave, Kagi, DuckDuckGo and Yahoo URLs, `resolveBlinkPath()` computes the target and `chrome.tabs.update` redirects.
3. **Toolbar and `Alt+B`.** `_execute_action` has a suggested key of `Alt+B`. There is no popup, so `chrome.action.onClicked` fires. It injects `overlay.js` with `chrome.scripting.executeScript`. On pages that cannot be injected (not http or https, or the Web Store) it opens the options page.
4. **Message API** (`chrome.runtime.onMessage` in `background.js`): `SYNC_RULES`, `OPEN_OPTIONS`, `OPEN_URL`, `GET_SHORTCUTS`, `GET_SYNC_STATS`, `SAVE_SHORTCUT`, `DELETE_SHORTCUT`. Overlay and pages go through the worker so all writes share one lock.

### 4.2 Permissions (0.2.1)

| Permission | Why | Notes |
| --- | --- | --- |
| `storage` | Save shortcuts | |
| `declarativeNetRequest` | Redirect `b/` URLs | |
| `webNavigation` | Search fallback | |
| `activeTab` | Read the active tab on toolbar click or `Alt+B` | |
| `scripting` | Inject `overlay.js` | |
| host `http://b/*`, `https://b/*` | Needed by the redirect rules | |
| ~~`tabs`~~ | Removed in 0.2.1 | `chrome.tabs.create` and `update` do not need it. Only `tab.url` reading did, and `activeTab` covers the click case |
| ~~`favicon`~~ | Removed in 0.2.1 | Only the deleted popup used it |

`web_accessible_resources` is now `overlay.css`, `options.html`, `notfound.html` for `<all_urls>`. `storage.js`, `options.js` and `notfound.js` were removed from it (extension pages load their own scripts same-origin). `options.html` and `notfound.html` stay exposed because a redirect that starts from a web page link may need them. Revisit once tested.

## 5. Storage model

Current (0.2.1, unchanged from 0.2.0):
- One `chrome.storage.sync` key per shortcut: `s:<slug>` with value `{ u: url, t: createdAt }`. Meta key `blink_meta` holds `{ v: 2 }`.
- `chrome.storage.local` holds `blink_local_mirror` (copy of synced shortcuts, used if sync fails) and `blink_local_overflow` (shortcuts that are local only).
- A shortcut is local only when sync is full (500 items, a safe margin under Chrome's 512 item limit, or 100 KB) or when it was moved to local with demote.
- Writes go through `navigator.locks` (`withStorageLock`).
- Legacy migration from the old single-array key `blink_shortcuts` runs once.
- Records returned to the UI look like `{ slug, url, createdAt, synced }`.

### 5.1 Decision: keep the local and synced split

Ethan wants some shortcuts to stay on one machine while others sync across his browsers. That is a real feature, so the split stays. What changes is how it is modeled and shown (pull request 3):

- Replace the implicit "overflow" with an explicit `scope` field on every record: `"sync"` or `"local"`.
- Keep `promoteToSync` and `demoteToLocal` for now (they become "Sync this shortcut" and "Keep on this device").
- If sync is full, save as `scope: "local"` and tell the user why.
- UI: one small indicator per row, a "Sync across devices" switch in the form, and the Synced/Local filter appears only when at least one local shortcut exists. No dead "Local 0" pill.
- Keep the legacy-key migration until Ethan confirms no profile still holds `blink_shortcuts`, then delete it in its own small pull request.

### 5.2 Planned record shape (pull request 3)
```json
{ "id": "uuid", "slug": "docs", "url": "https://docs.google.com", "scope": "sync", "createdAt": 0, "updatedAt": 0 }
```
`id` and `updatedAt` are new. They make future merging and teams possible.

### 5.3 Supabase and teams (later, not built)

Recommendation: **preserve the distinction now.** It maps directly onto a three-scope model:

| Scope | Where it lives | Account needed | Who sees it |
| --- | --- | --- | --- |
| `local` | `chrome.storage.local` | No | This browser profile |
| `sync` | `chrome.storage.sync` | Browser account | The same person's browsers |
| `workspace` (later) | Supabase table | Blink account | A team |

Why not collapse to "everything synced":
1. Personal local-only data (internal URLs, machine specific links) must not leave the device or go into a shared workspace.
2. `chrome.storage.sync` needs no sign-in and no server. That is a selling point for the personal tier and keeps Supabase costs at zero for most users.
3. Team data does not fit in `chrome.storage.sync` (100 KB total, 8 KB per item, per user account). It needs a server.

How to prepare without building Supabase:
1. Give every record `id`, `scope` and `updatedAt` (section 5.2).
2. Put storage behind a small adapter interface: `list()`, `get(id)`, `put(record)`, `remove(id)`, `subscribe(cb)`. Implementations: `local`, `chromeSync`, later `supabase`. `background.js` and the UI talk only to a merged view.
3. Decide conflict rules before building: the same slug in several scopes resolves in the order **local, then sync, then workspace**, and the UI warns about the duplicate.
4. Remember the rule budget: all scopes together feed one set of DNR rules (Chrome allows about 5,000 dynamic redirect rules and 1,000 regex rules; the regex cap is the one that bites first). Prefer non-regex `urlFilter` rules for exact shortcuts and keep regex only for placeholders.
5. Supabase free tier is enough to test. Check current limits at the time. Projects on the free plan can pause after a period of inactivity. Using plain REST `fetch` against Supabase avoids a bundler. `supabase-js` would need one (MV3 forbids remote code).
6. Ship personal first. Add teams when someone asks.

## 6. Findings from the code review (tracked)

Status: `open`, `fixed`, `unverified`. "Unverified" means found by reading the code, not reproduced in a browser.

| ID | Finding | Status | Planned in |
| --- | --- | --- | --- |
| F-01 | Four copies of UI CSS with three token schemes | open | PR 2 |
| F-02 | `popup.html` and `popup.js` unused (about 800 lines) | **fixed 0.2.1** | PR 1 |
| F-03 | `showToast` written in three files | open | PR 5 and PR 6 |
| F-04 | Options page has 12 radii, 11 font sizes, 13 shadows, glow, 3 accents | open | PR 5 |
| F-05 | Routing is written twice (DNR rules and `resolveBlinkPath`) and they differ | open, unverified in practice | PR 4 |
| F-06 | Every `{name}` placeholder is replaced with the same capture group `\1`, so `{a}/{b}` cannot work | open | PR 4 |
| F-07 | Search fallback inserts the raw argument without URL encoding. DNR path encoding behavior not checked | open, unverified | PR 4 |
| F-08 | Placeholder shortcuts use 2 regex rules each. Regex rules are capped around 1,000 | open | PR 4 |
| F-09 | One failing rule in `updateDynamicRules` would reject the whole rebuild | open, unverified | PR 4 |
| F-10 | `importShortcuts` writes to sync once per entry. Chrome limits sync writes per minute, so a big import may push items to local silently | open, unverified | PR 3 |
| F-11 | `tabs` and `favicon` permissions unused | **fixed 0.2.1** | PR 1 |
| F-12 | `web_accessible_resources` exposed storage and page scripts to every site | **fixed 0.2.1** (options.html and notfound.html still exposed, see 4.2) | PR 1 |
| F-13 | No `icons` in the manifest | **fixed 0.2.1** | PR 1 |
| F-14 | README listed 10 files (missed `overlay.css`), claimed favicons that the UI does not show | **fixed 0.2.1** | PR 1 |
| F-15 | Letter avatars disagree across surfaces (`b/test` is G on options, T in panel) | open | PR 5 and PR 6 |
| F-16 | Destination column strips the path (shows `github.com` for `github.com/org/repo`) | open | PR 5 |
| F-17 | Two different create forms (panel tab and options dialog) plus not-found | open | PR 6 |
| F-18 | Backdrop blur (22px) in panel and not-found, 8px in options | open | PR 2 |
| F-19 | Theme code and light theme blocks exist on every surface | open (dark only decision) | PR 2 |
| F-20 | `b/` prefix is hard-coded in several places | open | later |

## 7. Decisions

| ID | Decision | Date | Notes |
| --- | --- | --- | --- |
| D-01 | Restyle and restructure, do not rewrite | 2026-12-11 | Redirect core works |
| D-02 | Plain JavaScript, MV3, no build step for now | 2026-12-11 | Revisit only if Supabase bundling needs it |
| D-03 | Dark theme only, tokens from `DESIGN.md` | 2026-12-11 | Colors are provisional and will be tuned later |
| D-04 | Fixed `b/` prefix | 2026-12-11 | Matches B/Slash habit. Configurable later |
| D-05 | No toolbar popup. Toolbar click and `Alt+B` open the floating panel; unsupported pages open the options page | 2026-12-11 | Ethan confirmed |
| D-06 | Keep both routing layers (DNR plus `webNavigation`) | 2026-12-11 | Unify the resolver, not the layers |
| D-07 | Keep the local and synced split, make `scope` explicit | 2026-12-11 | Ethan's call. See 5.1 |
| D-08 | Keep legacy-key migration for now | 2026-12-11 | Remove only after Ethan confirms |
| D-09 | Personal use first, data model ready for workspaces | 2026-12-11 | See 5.3 |
| D-10 | Placeholders: `{1}`, `{2}`, `{*}` for v1, replacing named placeholders | 2026-12-11 | Proposed, confirm before PR 4 changes behavior. Named placeholders in existing shortcuts need a migration |
| D-11 | Buttons are pills, inputs and rows 8px, containers 16px, panel and dialog 24px | 2026-12-11 | From the kickoff design system |
| D-12 | Delete uses Undo toast, not a confirm dialog | 2026-12-11 | Already works in 0.2.0 |

## 8. Design tokens

Full spec, component rules and the old-to-new migration map are in `DESIGN.md`. Summary:

| Group | Values |
| --- | --- |
| Surfaces | `#0F0F0F` page, `#161616` base, `#202020` raised, `#2A2A2A` hover |
| Text | `#EDEDED`, `#A1A1A1` |
| Line | white at 8% |
| Accent | `#34D399` (provisional) |
| Spacing | 4, 8, 12, 16, 24, 32 |
| Radius | 8, 16, 24, pill |
| Type | system stack, 12, 13, 14, 16, 20, 28 px, weights 400, 500, 600 |
| Motion | 120 ms press, 200 ms change, 300 ms enter, reduced motion respected |

## 9. Roadmap (one pull request each)

- [x] **PR 1 `cleanup` (0.2.1):** delete dead popup, drop `tabs` and `favicon`, trim web-accessible resources, add icons, fix README, add `HANDOVER.md` and `DESIGN.md`.
- [ ] **PR 2 `tokens` (0.3.0):** create `tokens.css`, load it on all surfaces, remove inline CSS blocks and light themes, remove blur and glow. No layout changes yet.
- [ ] **PR 3 `storage` (0.3.x):** records get `id`, `updatedAt`, explicit `scope`. Batch imports. Keep promote and demote. Keep migration.
- [ ] **PR 4 `routing` (0.3.x):** one `resolve()` used by DNR rules and the fallback. Placeholders `{1}`, `{2}`, `{*}` with URL encoding. Non-regex rules for exact shortcuts. Rule rebuild that cannot fail all at once.
- [ ] **PR 5 `restyle-options` (0.4.0):** flat rows, full URLs, hover actions, search, add button, menu, quota bar only when above 70%, content max 880px, no theme toggle, no letter avatars.
- [ ] **PR 6 `restyle-overlay` (0.4.x):** 360px panel, shared create/edit form, not-found page.
- [ ] **PR 7 later:** remove legacy migration, add "save current page", duplicate and conflict warnings, usage counts.

## 10. Manual test checklist for 0.2.1

Nothing here has been run by the assistant. Ethan to confirm:
1. Load unpacked on the `cleanup` branch. Extension loads with no errors on `chrome://extensions`.
2. The new icon appears in the toolbar and on the extensions page.
3. `b/docs` + Enter opens Google Docs. `b/gh/vercel` opens `github.com/vercel`. `b/` opens the options page. `b/nonsense` opens the create page.
4. Same four tests with the address bar set to Bing, DuckDuckGo and Brave Search, and in Edge and Brave.
5. Click a `b/docs` link on a normal web page (not typed). Check it still redirects, and that bare `b/` and unknown slugs still reach the options and create pages from a link. If not, `options.html` and `notfound.html` must stay in `web_accessible_resources` (they do) and `matches` may need checking.
6. Toolbar click and `Alt+B` on a normal site open the panel. On New Tab, `chrome://extensions` and the Web Store they open the options page. This depends on `activeTab` now that `tabs` is gone. If the panel does not open on normal sites, restore `tabs` and tell the assistant.
7. Create, edit, delete and undo a shortcut. Import and export JSON.

Not tested at all so far: the 0.2.0 baseline in other Chromium browsers, sync across two profiles, large imports, and the fallback with real placeholders.

## 11. Open questions

1. Confirm D-10 (placeholder syntax change) before PR 4.
2. When can the legacy-key migration be deleted?
3. Final accent color and whether light mode ever returns.
4. Is the target channel the Chrome Web Store, Edge Add-ons, or only GitHub?
5. Team tier: does Ethan want to test Supabase soon or wait for demand?
