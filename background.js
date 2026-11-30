const STORAGE_KEY = "blink_shortcuts";
const PREFIX = "b";

// Rule ID ranges
const RULE_ID_ROOT = 1;
const RULE_ID_CATCHALL = 2;
const RULE_ID_SHORTCUT_START = 10;

const PLACEHOLDER_RE = /\{[a-zA-Z0-9_-]+\}/g;

const DEFAULT_SHORTCUTS = [
  {
    slug: "docs",
    url: "https://docs.google.com",
    createdAt: Date.now()
  },
  {
    slug: "gh",
    url: "https://github.com/{repo}",
    createdAt: Date.now()
  },
  {
    slug: "mail",
    url: "https://mail.google.com",
    createdAt: Date.now()
  }
];

function hasPlaceholder(url) {
  return /\{[a-zA-Z0-9_-]+\}/.test(url);
}

function getBaseUrl(url) {
  if (!hasPlaceholder(url)) return url;
  return (
    url
      .replace(/[#?][^#?]*\{[a-zA-Z0-9_-]+\}.*$/, "")
      .replace(/\/?\{[a-zA-Z0-9_-]+\}.*$/, "") || url
  );
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^b\//i, "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\s+/g, "-");
}

function normalizeUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return "https://" + trimmed;
}

async function getShortcuts() {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function setShortcuts(shortcuts) {
  await chrome.storage.sync.set({ [STORAGE_KEY]: shortcuts });
  await syncRules(shortcuts);
}

let syncQueue = Promise.resolve();

/**
 * Rebuilds Chrome declarativeNetRequest dynamic rules from saved shortcuts.
 * Serialized through syncQueue so storage.onChanged and SYNC_RULES never race.
 * Because DNR runs in Chrome's network layer before DNS resolution, typing
 * `b/docs` + Enter swaps seamlessly to the destination URL with no DNS error.
 */
function syncRules(shortcutsOverride) {
  syncQueue = syncQueue
    .catch(() => {})
    .then(() => rebuildRules(shortcutsOverride));
  return syncQueue;
}

async function rebuildRules(shortcutsOverride) {
  const shortcuts = shortcutsOverride ?? (await getShortcuts());
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  const addRules = [];
  let nextId = RULE_ID_SHORTCUT_START;

  // 1. Bare `b/` opens the Blink options/dashboard page
  addRules.push({
    id: RULE_ID_ROOT,
    priority: 5,
    action: {
      type: "redirect",
      redirect: {
        extensionPath: "/options.html"
      }
    },
    condition: {
      regexFilter: `^https?://${PREFIX}/?$`,
      isUrlFilterCaseSensitive: false,
      resourceTypes: ["main_frame"]
    }
  });

  // 2. Catch-all for unknown `b/<anything>` -> instant create page
  const notFoundBase = chrome.runtime.getURL("notfound.html");
  addRules.push({
    id: RULE_ID_CATCHALL,
    priority: 1,
    action: {
      type: "redirect",
      redirect: {
        regexSubstitution: `${notFoundBase}?slug=\\1`
      }
    },
    condition: {
      regexFilter: `^https?://${PREFIX}/(.+)$`,
      isUrlFilterCaseSensitive: false,
      resourceTypes: ["main_frame"]
    }
  });

  // 3. One high-priority rule per shortcut
  for (const item of shortcuts) {
    const slug = normalizeSlug(item.slug);
    const url = normalizeUrl(item.url);
    if (!slug || !url) continue;

    const escapedSlug = escapeRegex(slug);

    if (hasPlaceholder(url)) {
      // Dynamic shortcut, e.g. `b/gh/vercel` -> `https://github.com/vercel`
      const substitution = url.replace(PLACEHOLDER_RE, "\\1");
      addRules.push({
        id: nextId++,
        priority: 20,
        action: {
          type: "redirect",
          redirect: {
            regexSubstitution: substitution
          }
        },
        condition: {
          regexFilter: `^https?://${PREFIX}/${escapedSlug}/(.+)$`,
          isUrlFilterCaseSensitive: false,
          resourceTypes: ["main_frame"]
        }
      });

      // Also support bare `b/gh` by opening the base URL cleanly
      const baseFallback = getBaseUrl(url);
      addRules.push({
        id: nextId++,
        priority: 15,
        action: {
          type: "redirect",
          redirect: {
            url: baseFallback
          }
        },
        condition: {
          regexFilter: `^https?://${PREFIX}/${escapedSlug}/?$`,
          isUrlFilterCaseSensitive: false,
          resourceTypes: ["main_frame"]
        }
      });
    } else {
      // Exact shortcut, e.g. `b/docs` -> `https://docs.google.com`
      addRules.push({
        id: nextId++,
        priority: 20,
        action: {
          type: "redirect",
          redirect: {
            url
          }
        },
        condition: {
          regexFilter: `^https?://${PREFIX}/${escapedSlug}/?$`,
          isUrlFilterCaseSensitive: false,
          resourceTypes: ["main_frame"]
        }
      });
    }
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules
  });
}

/**
 * Resolves a raw `b/...` query string into a target URL (used by the
 * search-engine fallback listener below).
 */
function resolveBlinkPath(rawPath, shortcuts) {
  const cleaned = normalizeSlug(rawPath);
  if (!cleaned) {
    return chrome.runtime.getURL("options.html");
  }

  // Exact match first
  const exact = shortcuts.find((s) => normalizeSlug(s.slug) === cleaned);
  if (exact) {
    return getBaseUrl(normalizeUrl(exact.url));
  }

  // Dynamic placeholder match (e.g. `gh/torvalds` matches `gh` -> `https://github.com/{repo}`)
  for (const item of shortcuts) {
    const slug = normalizeSlug(item.slug);
    const url = normalizeUrl(item.url);
    if (hasPlaceholder(url) && cleaned.startsWith(slug + "/")) {
      const rest = rawPath
        .trim()
        .replace(/^b\//i, "")
        .slice(slug.length + 1);
      return url.replace(PLACEHOLDER_RE, rest);
    }
  }

  return `${chrome.runtime.getURL("notfound.html")}?slug=${encodeURIComponent(cleaned)}`;
}

/**
 * Extracts a search query `q` if the URL looks like a major search engine
 * results page (handles Chrome's habit of searching `b/docs` on fresh profiles).
 */
function extractSearchQuery(urlString) {
  try {
    const u = new URL(urlString);
    const host = u.hostname.toLowerCase();
    const isSearchEngine =
      ((host.includes("google.") || host === "www.bing.com" || host === "search.brave.com" || host === "kagi.com") &&
        u.pathname.startsWith("/search")) ||
      host === "duckduckgo.com" ||
      host === "search.yahoo.com";

    if (!isSearchEngine) return null;
    return u.searchParams.get("q") || u.searchParams.get("p") || null;
  } catch {
    return null;
  }
}

// Layer 2: Catch when Chrome tries to web-search `b/something` instead of navigating to `http://b/something`
chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;

  const query = extractSearchQuery(details.url);
  if (!query) return;

  const trimmed = query.trim();
  // Match exact `b/` or `b/<no-spaces>` so normal searches like "b/w photography" aren't hijacked
  if (!/^b\/[^\s]*$/i.test(trimmed)) return;

  const shortcuts = await getShortcuts();
  const destination = resolveBlinkPath(trimmed, shortcuts);
  chrome.tabs.update(details.tabId, { url: destination });
});

// Seed starter shortcuts on first install and rebuild rules on startup
chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  if (!Array.isArray(data[STORAGE_KEY])) {
    await setShortcuts(DEFAULT_SHORTCUTS);
  } else {
    await syncRules(data[STORAGE_KEY]);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await syncRules();
});

// Keep rules synced if shortcuts change from another synced Chrome device
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && changes[STORAGE_KEY]) {
    syncRules(changes[STORAGE_KEY].newValue || []);
  }
});

function canInjectOverlay(url) {
  if (!url) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  if (/^https?:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)/i.test(url)) {
    return false;
  }
  return true;
}

// Toggle the floating Blink card when clicking the toolbar icon (or pressing Alt+B).
// Falls back to the full Shortcuts options page on restricted tabs like New Tab or chrome://.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id || !canInjectOverlay(tab.url)) {
    chrome.runtime.openOptionsPage();
    return;
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["overlay.js"]
    });
  } catch {
    chrome.runtime.openOptionsPage();
  }
});

// Direct message API for popup.js, options.js, and notfound.js
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "SYNC_RULES") {
    syncRules()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (msg?.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
  }
});
