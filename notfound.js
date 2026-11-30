const STORAGE_KEY = "blink_shortcuts";

const params = new URLSearchParams(window.location.search);
const rawSlug = decodeURIComponent(params.get("slug") || "")
  .trim()
  .toLowerCase()
  .replace(/^b\//i, "")
  .replace(/^\/+|\/+$/g, "");

const slugBadge = document.getElementById("slugBadge");
const slugField = document.getElementById("slugField");
const urlField = document.getElementById("urlField");
const form = document.getElementById("createForm");
const dashboardBtn = document.getElementById("dashboardBtn");
const suggestionsBox = document.getElementById("suggestionsBox");
const suggestionsList = document.getElementById("suggestionsList");

slugBadge.textContent = `b/${rawSlug || "..."}`;
slugField.value = rawSlug;
document.title = `Create b/${rawSlug} — Blink`;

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
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return trimmed;
  return "https://" + trimmed;
}

function getBaseUrl(url) {
  if (!/\{[a-zA-Z0-9_-]+\}/.test(url)) return url;
  return (
    url
      .replace(/[#?][^#?]*\{[a-zA-Z0-9_-]+\}.*$/, "")
      .replace(/\/?\{[a-zA-Z0-9_-]+\}.*$/, "") || url
  );
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(slugField.value);
  const url = normalizeUrl(urlField.value);
  if (!slug || !url) return;

  const data = await chrome.storage.sync.get(STORAGE_KEY);
  const shortcuts = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  const existingIdx = shortcuts.findIndex((s) => normalizeSlug(s.slug) === slug);
  const record = { slug, url, createdAt: Date.now() };

  if (existingIdx >= 0) {
    shortcuts[existingIdx] = record;
  } else {
    shortcuts.push(record);
  }

  await chrome.storage.sync.set({ [STORAGE_KEY]: shortcuts });
  await chrome.runtime.sendMessage({ type: "SYNC_RULES" });

  window.location.replace(getBaseUrl(url));
});

dashboardBtn.addEventListener("click", () => {
  window.location.href = chrome.runtime.getURL("options.html");
});

// Show close matches if the user mistyped an existing shortcut
async function loadSuggestions() {
  if (!rawSlug) return;
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  const shortcuts = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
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
