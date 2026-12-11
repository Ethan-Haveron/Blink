# Blink design system

Status: **tokens implemented in 0.3.0** (`tokens.css`). Spec written 2026-12-11. All three surfaces now use the single token scheme below. Component layouts are still the old ones: spacing in `options.css` is raw px, the panel is 396px wide, and rows, filters and forms are rebuilt in later pull requests (see `HANDOVER.md` roadmap).

Read this file before touching any CSS. If code and this file disagree, either fix the code or change this file in the same pull request.

## 1. Principles

1. **Dark only for now.** No theme toggle. Light mode is a later, separate decision.
2. **Flat.** Surfaces are solid fills separated by hairlines. No glow, no blur, no gradients. Elevation exists only for the overlay panel, the dialog, the toast and menus.
3. **One accent.** Emerald is used for the `b/` prefix, the selected state, the status dot and the focus ring. Nothing else is colored except status colors (section 4.1).
4. **Tokens only.** No raw px, hex or rgba values in component CSS. If a value is missing, add a token here first.
5. **Containers have borders, contents do not.** A bordered list does not contain bordered rows. Rows are separated by a hairline.
6. **Show the shortcut, not the plumbing.** Users care about `b/docs` and where it goes. Storage details (synced or local) stay quiet and appear only when they matter.
7. **Fast and still.** No loading theatrics, no scan animations. Open, fade in, done.

## 2. Product context (for design tools)

- **Product:** Blink, a go-link shortcut tool. Type `b/slug` in the address bar to jump to a saved URL.
- **Users:** one person, on their own browsers, managing tens to a few hundred shortcuts. Later: small teams.
- **Register:** product UI (tool), not marketing.
- **Platform:** Chromium extension. Surfaces: options page (full tab), floating panel (injected, Shadow DOM, 360 px), create/edit form, not-found page.
- **Tone:** plain and direct. American spelling ("color"). The noun is **shortcut**.

## 3. Current state

### Before (0.2.x, for the record)
Three separate token schemes: `options.html` (`--bg-*`, `--accent-emerald/amber/rose`), `overlay.css` (`--surface-*`, `--zinc-*`) and `notfound.html` (a copy of the overlay scheme). 12 radius values, 11 font sizes, 13 box-shadows, an ambient glow, backdrop blur on all three surfaces, and a light and a dark theme on each.

### Now (0.3.0)

| Surface | CSS file | Tokens |
| --- | --- | --- |
| Options page | `options.css` (`<link>` after `tokens.css`) | `tokens.css` |
| Not-found page | `notfound.css` (`<link>` after `tokens.css`) | `tokens.css` |
| Floating panel | `overlay.css`, first line `@import url("tokens.css")` | `tokens.css`, defined on `:host` |

Measured in headless Chromium on 2026-12-11 (distinct values actually rendered):

| Surface | Font sizes before | after | Radii before | after | Shadows before | after | Blur before | after |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Options page | 9 | 5 | 10 | 4 | 3 | 1 | 1 | 0 |
| Not-found page | 5 | 4 | 3 | 3 | 1 | 0 | 1 | 0 |
| Floating panel | 4 | 2 | 7 | 4 | 3 | 1 | 1 | 0 |

### Still not on the system (fixed by later pull requests)
1. **Spacing in `options.css`, `notfound.css` and parts of `overlay.css` is raw px.** The six spacing tokens exist but only the panel and not-found page use them. Fixed while rebuilding the layouts (PR 5 and 6).
2. **Panel width is 396px**, not the 360px target.
3. **Letter avatars, the Synced/Local filter pills and the 1,060px page width** are unchanged.
4. **Component CSS is still duplicated** across the three files (buttons, inputs, toast, dialog). Shared components come with PR 5 and 6.
5. **Focus ring** is not yet one shared 2px accent ring everywhere.

## 4. Tokens

All tokens are CSS custom properties defined once in `tokens.css` and loaded by every surface. In the Shadow DOM overlay they are defined on `:host`.

### 4.1 Color

| Token | Value | Use |
| --- | --- | --- |
| `--surface-page` | `#0F0F0F` | Page background (options, not-found) |
| `--surface-base` | `#161616` | Cards, panel, dialog, list container |
| `--surface-raised` | `#202020` | Inputs, kbd chips, secondary buttons |
| `--surface-hover` | `#2A2A2A` | Hover and pressed state |
| `--line` | `rgba(255,255,255,0.08)` | Hairlines and container borders |
| `--line-strong` | `rgba(255,255,255,0.16)` | Input borders on hover, dialog border |
| `--text-primary` | `#EDEDED` | Body and headings |
| `--text-secondary` | `#A1A1A1` | Meta, placeholders, destinations, hints |
| `--accent` | `#34D399` | `b/` prefix, selected, status dot, focus ring |
| `--accent-fg` | `#052E1E` | Text on an accent fill |
| `--danger` | `#F87171` | Delete hover, error text and error borders |
| `--warning` | `#FBBF24` | Storage nearly full, conflict notices |
| `--accent-soft` | accent at 12% | Status badge fill, selected row, soft focus halo |
| `--accent-line` | accent at 28% | Border on accent-tinted badges and focused slug fields |
| `--warning-soft`, `--warning-line` | warning at 12% and 28% | Local-only badge, nearly-full notices |
| `--danger-soft`, `--danger-line` | danger at 12% and 28% | Error banners, delete hover |
| `--scrim` | `rgba(0,0,0,0.6)` | Dialog backdrop (replaces blur) |
| `--btn-primary-bg` | `#EDEDED` | Primary button fill |
| `--btn-primary-fg` | `#0F0F0F` | Primary button text |
| `--btn-primary-hover` | `#FFFFFF` | Primary button hover |

There are only two text levels. A third (`muted`) is deliberately not defined: use `--text-secondary`, or 50% opacity for disabled.

Measured contrast ratios (WCAG, computed 2026-12-11):

| Pair | Ratio |
| --- | --- |
| `#EDEDED` on `#0F0F0F` / `#161616` / `#202020` | 16.37 / 15.46 / 13.92 |
| `#A1A1A1` on `#0F0F0F` / `#161616` / `#202020` / `#2A2A2A` | 7.42 / 7.00 / 6.31 / 5.56 |
| `#34D399` on `#161616` / `#202020` | 9.41 / 8.48 |
| `#052E1E` on `#34D399` | 7.71 |
| `#0F0F0F` on `#EDEDED` (primary button) | 16.37 |
| `#F87171` on `#161616` | 6.54 |
| `#FBBF24` on `#161616` | 10.84 |

All pass AA (4.5:1) for normal text.

**Colors are provisional.** Ethan wants to tune colors after structure and layout are fixed. Because every color lives in `tokens.css`, that is a one-file change. Do not hard-code colors in components.

### 4.2 Spacing (4 px grid, six steps)

| Token | Value |
| --- | --- |
| `--space-1` | 4px |
| `--space-2` | 8px |
| `--space-3` | 12px |
| `--space-4` | 16px |
| `--space-5` | 24px |
| `--space-6` | 32px |

**Done in 0.3.0 for `overlay.css` and `notfound.css`:** the old `--space-0-5` (2px) became `--space-1` (4px), `--space-1-5` (6px) became `--space-2` (8px), `--space-2-5` (10px) became `--space-3` (12px), and the old `--space-6` (24px) became `--space-5` (24px). The panel is therefore slightly roomier than before. `options.css` still uses raw px (see section 3).

### 4.3 Radius

| Token | Value | Use |
| --- | --- | --- |
| `--radius-control` | 8px | Inputs, icon buttons, rows, kbd chips, toast actions |
| `--radius-container` | 16px | List container, cards, toast |
| `--radius-panel` | 24px | Floating panel, dialog |
| `--radius-pill` | 9999px | Buttons, tabs, filter chips, status badge |

Existing `--radius-card` (10px) and `--radius-badge` (4px) are retired.

### 4.4 Type

| Token | Value | Use |
| --- | --- | --- |
| `--font-sans` | system stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` | All UI text |
| `--font-mono` | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` | Slugs and URLs only |
| `--text-xs` | 12px / 1.4 | Captions, kbd, column headers |
| `--text-sm` | 13px / 1.4 | Mono text (slugs, URLs) |
| `--text-base` | 14px / 1.5 | Body, rows, inputs, buttons |
| `--text-md` | 16px / 1.4 | Dialog title, empty-state title |
| `--text-lg` | 20px / 1.3 | Page title |
| `--text-xl` | 28px / 1.2 | Not-found slug display |
| `--leading-tight` / `--leading-snug` / `--leading-normal` | 1.3 / 1.4 / 1.5 | Headings / compact UI / body |
| `--weight-regular` / `--weight-medium` / `--weight-semibold` | 400 / 500 / 600 | Nothing else |

No 10.5, 11.5, 12.5 or 13.5 px sizes. Fonts are system fonts: no web fonts, no network requests.

### 4.5 Motion

| Token | Value | Use |
| --- | --- | --- |
| `--duration-press` | 120ms | Hover and press feedback |
| `--duration-change` | 200ms | State changes, row removal, toast |
| `--duration-enter` | 300ms | Panel and dialog fade or rise |
| `--ease-out` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Everything |

Under `prefers-reduced-motion: reduce`, all durations become 0ms and transforms are dropped. `--ease-spring` is retired.

### 4.6 Elevation

Only these have a shadow, and all use one token:

`--shadow-overlay: 0 8px 24px rgba(0,0,0,0.5)` for the floating panel, dialog, toast and menus.

Everything else has no shadow. `backdrop-filter` is not used anywhere.

### 4.7 Layout

| Token | Value |
| --- | --- |
| `--content-max` | 880px (options page content, centered) |
| `--panel-width` | 360px (floating panel) |
| `--panel-offset` | 16px from top and right edges |
| `--control-height` | 36px (inputs, buttons) |
| `--hit-min` | 32px (smallest clickable target) |
| `--z-panel` | 2147483647 (overlay host only) |

## 5. Components

| Component | Spec |
| --- | --- |
| **Primary button** | Pill, `--btn-primary-bg` fill, `--btn-primary-fg` text, 14px / 500, height 36px. One per view. |
| **Secondary button** | Pill, `--surface-raised` fill, no border, hover `--surface-hover`. |
| **Icon button** | 32 x 32, `--radius-control`, ghost until hover. 16px stroke icon, label via `aria-label`. |
| **Input** | Height 36px, `--surface-raised` fill, 1px `--line` border, `--radius-control`. Focus: 2px `--accent` ring with 2px offset. |
| **Slug field** | Input with a fixed `b/` prefix in `--accent` mono, then the editable slug in mono. |
| **List container** | `--surface-base`, 1px `--line`, `--radius-container`, `overflow: hidden`. |
| **Row** | 56px high, no border of its own, 1px `--line` divider between rows. Left: slug (mono, `b/` in accent, rest in primary). Middle: full destination URL (mono, secondary, truncated with ellipsis). Right: actions. Hover fill `--surface-hover`. |
| **Row actions** | Copy, edit, delete icon buttons. Hidden until row hover or focus-within. Always reachable by keyboard. |
| **Kbd chip** | `--surface-raised`, `--radius-control`, 12px, used for `/`, `Esc`, `Alt+B` hints. |
| **Toast** | `--surface-raised`, `--radius-container`, `--shadow-overlay`. Optional Undo action. Delete uses Undo (3 seconds) instead of a confirm dialog. |
| **Dialog / create form** | `--surface-base`, `--radius-panel`, `--shadow-overlay`, 24px padding, labelled fields, Cancel (secondary) and Save (primary) bottom right. One shared form for options, panel and not-found. |
| **Status badge** | Pill, 12px. Used for the sync indicator. |
| **Quota bar** | Hidden by default. Appears only when synced storage is above 70% (items or bytes). Uses `--warning` above 90%. |
| **Empty state** | Title (16px), one sentence, one primary button ("Add shortcut"). |
| **Icons** | One inline SVG set, 16px, 1.5px stroke, `currentColor`. No emoji, no icon fonts, no letter avatars, no favicons. |

## 6. Surfaces

### 6.1 Options page (`options.html`)
Centered column, max 880px, 32px top padding. Header row: title "Blink" (20px) with one line of help text, then search, **Add shortcut** (primary) and a `⋮` menu (import, export). No theme toggle. Search shows a `/` kbd hint and focuses on `/`. Below: one list container. Footer: quota bar only when above 70%.

### 6.2 Floating panel (`overlay.js`, `overlay.css`)
Fixed top right, 16px from edges, 360px wide, height fits content and animates. Shadow DOM, styled through the CSS object model rather than inline style strings. Header: icon, "Blink", collapse (minus) and close (x). Two tabs, **Shortcuts** and **Add**, switched with the `1` and `2` keys (ignored while typing). `Esc` closes. Shortcuts tab: search, then compact rows (slug above URL). Add tab: the shared form, prefilled with the current page URL.

### 6.3 Not-found page (`notfound.html`)
Centered card with the missed slug large (28px mono), the shared form with the slug filled in, and a link to all shortcuts.

## 7. Copy

- Noun: **shortcut**. Verbs: Add shortcut, Save, Edit, Delete, Undo, Copy, Import, Export.
- The prefix `b/` is fixed and always shown in the accent color.
- Errors say what to do: "That shortcut already exists. Edit it instead."
- American spelling.

## 8. Accessibility

- Every control is a real button or input with an accessible name.
- Visible focus ring everywhere (2px accent).
- Smallest click target 32px.
- Respect `prefers-reduced-motion`.
- Contrast figures in section 4.1 must stay at or above AA.

## 9. Rules that came out of the audit (do not repeat)

1. No glow, ambient gradient or blur.
2. No second accent color. No emerald, amber and rose all at once.
3. No bordered boxes inside bordered boxes.
4. One style per control type. The old All/Synced/Local filter was a segmented control on one surface and white pills on another.
5. No letter avatars. They disagreed between surfaces (`b/test` showed G on the options page and T in the panel) and add nothing.
6. Never strip the path from a destination. Show the full URL.
7. Destructive actions are never permanently visible and always have Undo.
8. Do not keep copies of the same UI in three files. Shared components live in shared files.

## 10. Migration map (old to new)

| Old (options.html) | Old (overlay.css) | New |
| --- | --- | --- |
| `--bg-canvas` | `--zinc-950` | `--surface-page` |
| `--bg-surface` | `--surface-card-solid` | `--surface-base` |
| `--bg-surface-elevated`, `--bg-input` | `--surface-muted`, `--surface-input` | `--surface-raised` |
| `--bg-hover`, `--bg-active` | `--surface-hover`, `--surface-active` | `--surface-hover` |
| `--border-subtle`, `--border-default` | `--border-subtle`, `--border-default` | `--line` |
| `--border-strong` | `--border-strong` | `--line-strong` |
| `--text-muted` | `--text-muted` | `--text-secondary` |
| `--accent-emerald` | n/a | `--accent` |
| `--accent-amber`, `--accent-rose` | n/a | `--warning`, `--danger` |
| `--ambient-glow`, `--bg-selected*` | n/a | removed |
| `--radius-sm/md/lg/xl` | `--radius-control/card/badge` | `--radius-control/container/panel/pill` |
| `--shadow-card`, `--shadow-popover` | `--shadow-panel/thumb/toast` | `--shadow-overlay` |
| light theme blocks | light theme blocks | removed (dark only) |

## 11. How to apply this with Impeccable

1. Run `/impeccable init` in the repo, then paste sections 1, 2 and 8 into `PRODUCT.md`.
2. Keep this file as the design source. Use `/impeccable document` only to check it against shipped CSS, not to replace the tokens.
3. After each screen is rebuilt, run `critique` and fix findings that do not conflict with sections 1 and 4. Tokens win over suggestions.
4. Note the tool targets websites. The 360px panel and the extension context are not covered by it, so apply sections 6.2 manually.

## 12. Migration log (0.3.0)

Rules applied mechanically by script, so the next person knows what changed and why.

| Area | Rule |
| --- | --- |
| Font size | up to 12.4px became `--text-xs` (12), 12.5 to 13.4 `--text-sm` (13), 13.5 to 14.9 `--text-base` (14), 15 to 17 `--text-md` (16), 18 to 24 `--text-lg` (20), above 24 `--text-xl` (28). Text that was 10 to 11.5px is now 12px. |
| Radius | 8px and below became `--radius-control`, 9 to 16px `--radius-container`, 999px and above `--radius-pill`. Exceptions by selector: `.modal` is `--radius-panel`, `.brand-mark` (options) is `--radius-control`. 50% and 1px are untouched. |
| Overlay primary color | The old overlay `--accent` was near-white and drove primary buttons and the active chip. It became `--btn-primary-bg`, `--btn-primary-fg`, `--btn-primary-hover`. `--accent` now means emerald everywhere. |
| Status triplets | `--status-ok-*` became accent, `--status-warn-*` warning, `--status-err-*` danger. |
| Text levels | `--text-muted` merged into `--text-secondary`. |
| Selected row (options) | `--bg-selected` and `--bg-selected-hover` both became `--accent-soft`. The separate hover tint is gone. |
| Shadows | Card, thumb and not-found card shadows removed. Panel, dialog, toast and menus use `--shadow-overlay`. |
| Removed | Light theme blocks, theme toggles and their JavaScript, `body::before` glow, all `backdrop-filter`, `--ease-spring`. |
| Not changed on purpose | Layout, spacing in `options.css`, panel width, feature set. |
