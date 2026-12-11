const { normalizeSlug, normalizeUrl, getBaseUrl } = globalThis.BlinkStorage;

const params = new URLSearchParams(window.location.search);
const rawSlug = normalizeSlug(decodeURIComponent(params.get("slug") || ""));

const slugBadge = document.getElementById("slugBadge");
const slugField = document.getElementById("slugField");
const urlField = document.getElementById("urlField");
const form = document.getElementById("createForm");
const dashboardBtn = document.getElementById("dashboardBtn");
const suggestionsBox = document.getElementById("suggestionsBox");
const suggestionsList = document.getElementById("suggestionsList");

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
