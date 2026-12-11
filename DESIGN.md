# Blink design system

Status: **target spec, not yet implemented.** Written 2026-12-11 on the `cleanup` branch (extension version 0.2.1). The code still uses three separate token schemes (see section 3). Pull request 2 (`tokens`) replaces them with the single scheme below.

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

## 3. Current state (what the code has today)

| Surface | Where its CSS lives | Token names | Problems found |
| --- | --- | --- | --- |
| Options page | 1,225 lines inside `options.html` | `--bg-*`, `--accent-emerald/amber/rose`, `--radius-sm/md/lg/xl` | 12 different radius values, 11 font sizes (10.5, 11.5, 12.5, 13.5 px among them), 13 box-shadows, `--ambient-glow`, 3 accent colors, `backdrop-filter: blur(8px)`, light and dark themes |
| Floating panel | `overlay.css` (1,193 lines) | `--surface-*`, `--zinc-*`, `--space-*`, `--radius-panel/card/control/badge/pill`, `--duration-*` | `backdrop-filter: blur(22px) saturate(180%)`, translucent panel, 13 box-shadows, light and dark themes, width 396 px |
| Not-found page | 394 lines inside `notfound.html` | `--text-2xs..base`, `--radius-control/panel/pill` (57 variables) | `backdrop-filter: blur(22px)`, duplicates the overlay system |

`overlay.css` has the most complete token vocabulary, so the **target names below follow it**. Values change.

## 4. Tokens (target)

All tokens are CSS custom properties defined once in `tokens.css` (created in pull request 2) and loaded by every surface. In the Shadow DOM overlay they are defined on `:host`.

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
| `--btn-primary-bg` | `#EDEDED` | Primary button fill |
| `--btn-primary-fg` | `#0F0F0F` | Primary button text |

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

**Migration warning:** `overlay.css` currently defines `--space-5` as 20px and `--space-6` as 24px, plus `--space-0-5` (2px), `--space-1-5` (6px) and `--space-2-5` (10px). When migrating, every use of those must be remapped to a step above. Do not just overwrite the values.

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
