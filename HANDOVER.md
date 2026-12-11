# Blink handover

Last updated: 2026-12-11. Versions: `main` is 0.2.0, branch `cleanup` is 0.2.1 (GitHub PR #2), branch `tokens` is **0.3.0** (GitHub PR #3, targets `cleanup`).
Read this first, then `DESIGN.md`. Update both whenever a version ships.

**Numbering:** the roadmap in section 9 counts steps (PR 1, PR 2, ...). GitHub numbers its own pull requests (#2, #3, ...). Roadmap PR 1 is GitHub #2, roadmap PR 2 is GitHub #3.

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
- Roadmap PR 1 `cleanup` (0.2.1, GitHub #2): done. Ethan tested it by hand and all checks passed. Also verified in a real Chromium (section 10). Not merged yet when this was written.
- Roadmap PR 2 `tokens` (0.3.0, GitHub #3, based on `cleanup`): done and verified by scripts (section 10). Waiting for Ethan to look at it and for #2 to be merged first.
- Nothing has been pushed to `main`.

## 4. Architecture (as of 0.3.0)

| File | Lines | Role |
| --- | --- | --- |
| `manifest.json` | 58 | MV3 manifest |
| `background.js` | 358 | Service worker. Builds redirect rules, search fallback, toolbar click, message API |
| `storage.js` | 520 | `globalThis.BlinkStorage`. Shared by background (via `importScripts`) and by pages (script tag) |
| `tokens.css` | 98 | **New in 0.3.0.** All design tokens. Loaded by every surface |
| `overlay.js` | 970 | Floating panel, injected on demand into the page, Shadow DOM, loads `overlay.css` |
| `overlay.css` | 1,044 | Panel styles. First line imports `tokens.css` |
| `options.html` | 161 | Shortcuts page markup (CSS moved out in 0.3.0) |
| `options.css` | 1,116 | Shortcuts page styles |
| `options.js` | 851 | Shortcuts page logic |
| `notfound.html` | 56 | Create-on-miss page markup |
| `notfound.css` | 296 | Create-on-miss styles |
| `notfound.js` | 59 | Create-on-miss logic |
| `icons/` | n/a | 16, 32, 48, 128 px PNG icons (added in 0.2.1) |
| `tools/test/` | n/a | Browser test scripts. Not part of the extension (section 12) |

Counts are from the `tokens` branch at 0.3.0. `popup.html` and `popup.js` (about 800 lines of dead code) were deleted in 0.2.1. Note the options page also has features the earlier review did not mention: multi-select with a batch bar (move to sync or to local), a manage-sync mode and a header "local" pill.

### 4.1 How routing works
1. **Layer 1, `declarativeNetRequest` dynamic rules.** `background.js` rebuilds all dynamic rules from storage on install, startup and every storage change. Host permissions are `http://b/*` and `https://b/*`. Rules:
   - ID 1, priority 5: bare `b/` goes to `options.html`.
   - ID 2, priority 1: any unknown `b/<anything>` goes to `notfound.html?slug=...`.
   - ID 10 and up, priority 20 and 15: one rule per shortcut (two for placeholder shortcuts: `b/slug/<arg>` and bare `b/slug`).
   - All rules are regex rules.
2. **Layer 2, `webNavigation.onBeforeNavigate`.** When the browser treats `b/docs` as a search (typical on a fresh profile) the URL is a search results page. `extractSearchQuery()` pulls `q` or `p` from Google, Bing, Brave, Kagi, DuckDuckGo and Yahoo URLs, `resolveBlinkPath()` computes the target and `chrome.tabs.update` redirects.
3. **Toolbar and `Alt+B`.** `_execute_action` has a suggested key of `Alt+B`. There is no popup, so `chrome.action.onClicked` fires. It injects `overlay.js` with `chrome.scripting.executeScript`. On pages that cannot be injected (not http or https, or the Web Store) it opens the options page.
4. **Message API** (`chrome.runtime.onMessage` in `background.js`): `SYNC_RULES`, `OPEN_OPTIONS`, `OPEN_URL`, `GET_SHORTCUTS`, `GET_SYNC_STATS`, `SAVE_SHORTCUT`, `DELETE_SHORTCUT`. Overlay and pages go through the worker so all writes share one lock.

### 4.2 Permissions (0.2.1 and 0.3.0, unchanged between them)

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

`web_accessible_resources` is now `overlay.css`, `tokens.css`, `options.html`, `options.css`, `notfound.html`, `notfound.css` for `<all_urls>` (0.3.0 added `tokens.css`, which `overlay.css` imports, and the two page stylesheets). `storage.js`, `options.js` and `notfound.js` were removed from it (extension pages load their own scripts same-origin). `options.html` and `notfound.html` stay exposed because a redirect that starts from a web page link may need them. Revisit once tested.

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
| F-01 | Four copies of UI CSS with three token schemes | **tokens fixed 0.3.0** (one `tokens.css`). Component CSS still duplicated | PR 5 and 6 for components |
| F-02 | `popup.html` and `popup.js` unused (about 800 lines) | **fixed 0.2.1** | PR 1 |
| F-03 | `showToast` written in three files | open | PR 5 and PR 6 |
| F-04 | Options page has 12 radii, 11 font sizes, 13 shadows, glow, 3 accents | **fixed 0.3.0** (4 radii, 5 sizes, 1 shadow, no glow, 1 accent). Layout unchanged | PR 5 for layout |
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
| F-18 | Backdrop blur (22px) in panel and not-found, 8px in options | **fixed 0.3.0** | PR 2 |
| F-19 | Theme code and light theme blocks exist on every surface | **fixed 0.3.0** (blocks, toggles and JS removed) | PR 2 |
| F-20 | `b/` prefix is hard-coded in several places | open | later |
| F-21 | Spacing is raw px in `options.css` and parts of the other two files (tokens exist, unused there) | open | PR 5 and 6 |
| F-22 | Panel is 396px wide, target is 360px | open | PR 6 |
| F-23 | Existing users have a stale `blinkTheme` value in `chrome.storage.local`. Harmless, nothing reads it now | open, ignore | PR 7 (cleanup of old keys) |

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
| D-10 | Placeholders: `{1}`, `{2}`, `{*}` are the documented syntax. Old named placeholders like `{repo}` keep working, read as positional in order of appearance | 2026-12-11 | Updated from the first proposal: no data migration needed. Ethan has not objected, confirm in PR 4 |
| D-11 | Buttons are pills, inputs and rows 8px, containers 16px, panel and dialog 24px | 2026-12-11 | From the kickoff design system |
| D-12 | Delete uses Undo toast, not a confirm dialog | 2026-12-11 | Already works in 0.2.0 |
| D-13 | **Routing plan for PR 4 (Ethan: "go with your gut").** Exact shortcuts get one non-regex DNR rule each (fast, direct). Everything else (placeholders, unknown slugs, bare `b/`) goes through ONE regex catch-all rule to a tiny `router.html` page that calls the shared `resolve()` and redirects. The search fallback calls the same `resolve()` | 2026-12-11 | See 7.1 |
| D-14 | `overlay.css` pulls in `tokens.css` with `@import` and `tokens.css` is web-accessible | 2026-12-11 | Keeps the panel's load event waiting for the tokens. Verified in real Chromium |
| D-15 | Tokens migration was done by rule, not by eye (see `DESIGN.md` section 12). Text that was 10 to 11.5px is now 12px, so small labels grew | 2026-12-11 | Ethan to confirm visually |
| D-16 | Browser test scripts live in `tools/test/` and are the way to verify changes | 2026-12-11 | Section 12 |

### 7.1 Why the D-13 routing plan (reasoning, so it is not re-argued)

Problems with 0.2.x: every shortcut is a regex rule, placeholder shortcuts use two, Chrome allows about 1,000 regex rules but about 5,000 redirect rules overall, the DNR rules and the JavaScript resolver are two separate implementations that can disagree (F-05), and one bad rule makes the whole rebuild fail (F-09).

The plan:
1. **One resolver.** `resolve(path, shortcuts)` returns redirect, options or not-found. Placeholders (`{1}`, `{2}`, `{*}`, old `{name}`) are URL-encoded here.
2. **Exact shortcuts, no regex.** One `urlFilter` rule each, priority 20. Roughly 2,500 to 5,000 fit.
3. **One catch-all regex rule**, priority 1, sends everything else to `router.html#<path>`. `router.js` runs `resolve()` and redirects. Regex rules in use: 1, regardless of how many shortcuts exist.
4. **The fast rules are only an optimization.** Install the catch-all first, then the exact rules. If the second step fails, everything still works through the router. This removes the all-or-nothing failure.
5. **Search fallback** keeps working and now calls the same `resolve()`.

Costs: placeholders, unknown slugs and bare `b/` take one extra hop through an extension page (a few milliseconds, needs a dark background so there is no white flash).

To verify in PR 4 with `tools/test/ext.py` (these were not checked yet): whether `urlFilter` needs separate http and https rules, how `||b/docs^` treats `b/docs/extra`, and whether special characters (`?`, `&`, `#`, spaces, unicode) survive the trip into `router.html`. If the fragment trick fails, capture only the path part and use a query string.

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
- [x] **PR 2 `tokens` (0.3.0, GitHub #3):** `tokens.css`, loaded on all surfaces, inline CSS moved to files, light themes and toggles removed, blur and glow removed, one accent, radii and font sizes snapped to the scale, test scripts added. No layout changes.
- [ ] **PR 3 `storage` (0.3.x):** records get `id`, `updatedAt`, explicit `scope`. Batch imports. Keep promote and demote. Keep migration.
- [ ] **PR 4 `routing` (0.3.x):** implement D-13 and section 7.1: shared `resolve()`, `router.html`, non-regex exact rules, one catch-all regex rule, URL-encoded placeholders, rebuild that cannot fail all at once. Add redirect tests to `tools/test/ext.py` first.
- [ ] **PR 5 `restyle-options` (0.4.0):** flat rows, full URLs, hover actions, search, add button, menu, quota bar only when above 70%, content max 880px, no theme toggle, no letter avatars.
- [ ] **PR 6 `restyle-overlay` (0.4.x):** 360px panel, shared create/edit form, not-found page.
- [ ] **PR 7 later:** remove legacy migration, add "save current page", duplicate and conflict warnings, usage counts.

## 10. Verification

### 10.1 Automated (run by the assistant on 2026-12-11, headless Chromium 160 on Linux)
| Check | `main` 0.2.0 | `cleanup` 0.2.1 | `tokens` 0.3.0 |
| --- | --- | --- | --- |
| `func.py` behavior checks (list, search, create, delete, undo, menu, not-found save, panel create, Esc) | 16 of 19 (the 3 failures are the new "no theme toggle" checks) | n/a | **19 of 19** |
| `shoot.py` page errors, five screens | 0 | n/a | 0 |
| `shoot.py` clipped text, off-scale font sizes | 0 clipped, many off-scale | n/a | 0 clipped, 0 off-scale |
| `ext.py` real unpacked extension: service worker starts, redirect rules installed, starter shortcuts seeded, `b/docs`, `b/gh/vercel`, `b/`, unknown slug | n/a | 8 of 8 routing checks pass | all pass |
| `ext.py` tokens load in the options page, not-found page and in the panel stylesheet from a web page | n/a | fail as expected (no tokens yet) | pass |

This also confirms in a real browser that removing `tabs` and `favicon` (0.2.1) and trimming `web_accessible_resources` did not break routing.

### 10.2 Not tested by anyone
1. How it looks. The assistant measured and screenshotted but cannot view images. **Ethan must look at the options page, the create dialog, the not-found page and the panel.**
2. Typing in the real address bar, the toolbar click and `Alt+B` on 0.3.0 (Ethan tested them on 0.2.1).
3. Edge, Brave, Opera, Vivaldi, Arc. Sync across two real profiles. Large imports.
4. The panel on a real busy web page (the test page was plain).

### 10.3 Manual checklist for 0.3.0 (about 3 minutes)
1. Load unpacked from the `tokens` branch. No errors on `chrome://extensions`.
2. Options page (`b/`): dark, flat, no glow, no theme button. Rows, search, create dialog, delete with undo, menu.
3. `Alt+B` on a normal site: the panel opens, flat dark card, no blur, no theme button. Create a shortcut from it.
4. Type an unknown slug: the not-found page looks consistent with the others and saves.
5. Look for text that now looks too big or too tight. Small labels grew from 10 to 11.5px up to 12px (D-15). Tell the assistant which spots look wrong.
6. Check the emerald accent and say whether to keep it.

## 11. Open questions

1. Does Ethan like the 0.3.0 look as a base? Anything too big, too tight, or too dull?
2. Final accent color (emerald is provisional) and whether light mode ever returns.
3. Confirm D-10 (placeholder syntax, old names keep working) before PR 4.
4. When can the legacy-key migration be deleted?
5. Target channel: Chrome Web Store, Edge Add-ons, or GitHub only?
6. Team tier: test Supabase soon or wait for demand?

## 12. Test tools

`tools/test/` has three scripts and a README with setup, what each checks and what they cannot cover. Run them before opening any pull request:
```
python3 tools/test/func.py .
python3 tools/test/ext.py .
python3 tools/test/shoot.py . mytag
```
`ext.py` is the most valuable: it loads the real extension, so permission or manifest mistakes show up. Extend it whenever routing changes (PR 4).
