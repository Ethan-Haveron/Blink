const { normalizeSlug, normalizeUrl, getBaseUrl } = globalThis.BlinkStorage;

const THEME_KEY = "blinkTheme";
const SUN_ICON =
  '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>';
const MOON_ICON = '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>';

const params = new URLSearchParams(window.location.search);
const rawSlug = normalizeSlug(decodeURIComponent(params.get("slug") || ""));

const slugBadge = document.getElementById("slugBadge");
const slugField = document.getElementById("slugField");
const urlField = document.getElementById("urlField");
const form = document.getElementById("createForm");
const dashboardBtn = document.getElementById("dashboardBtn");
const suggestionsBox = document.getElementById("suggestionsBox");
const suggestionsList = document.getElementById("suggestionsList");
const themeBtn = document.getElementById("themeBtn");
const themeIcon = document.getElementById("themeIcon");

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  if (themeIcon) {
    themeIcon.innerHTML = next === "dark" ? SUN_ICON : MOON_ICON;
  }
}

async function initTheme() {
  try {
    const stored = await chrome.storage.local.get(THEME_KEY);
    applyTheme(stored[THEME_KEY] || "dark");
  } catch {
    applyTheme("dark");
  }
}

if (themeBtn) {
  themeBtn.addEventListener("click", async () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      await chrome.storage.local.set({ [THEME_KEY]: next });
    } catch {
      // Ignore storage write errors
    }
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[THEME_KEY]) {
    applyTheme(changes[THEME_KEY].newValue || "dark");
  }
});

initTheme();

slugBadge.textContent = `b/${rawSlug || "..."}`;
slugField.value = rawSlug;
document.title = `Create b/${rawSlug || "..."} — Blink`;

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(slugField.value);
  const url = normalizeUrl(urlField.value);
  if (!slug || !url) return;

  await globalThis.BlinkStorage.saveShortcut(slug, url);
  try {
    await chrome.runtime.sendMessage({ type: "SYNC_RULES" });
  } catch {
    // Background worker also syncs via BlinkStorage.onChanged
  }

  window.location.replace(getBaseUrl(url));
});

dashboardBtn.addEventListener("click", () => {
  window.location.href = chrome.runtime.getURL("options.html");
});

// Show close matches if the user mistyped an existing shortcut
async function loadSuggestions() {
  if (!rawSlug) return;
  const shortcuts = await globalThis.BlinkStorage.getShortcuts();
  const matches = shortcuts
    .filter((s) => s.slug.includes(rawSlug) || rawSlug.includes(s.slug) || s.slug.startsWith(rawSlug[0]))
    .slice(0, 6);

  if (!matches.length) return;
  suggestionsBox.style.display = "block";
  for (const item of matches) {
    const a = document.createElement("a");
    a.className = "sug-chip";
    a.href = getBaseUrl(item.url);
    const prefix = document.createElement("span");
    prefix.textContent = "b/";
    a.append(prefix, document.createTextNode(item.slug));
    suggestionsList.appendChild(a);
  }
}

loadSuggestions();
