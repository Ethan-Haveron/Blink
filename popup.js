const STORAGE_KEY = "blink_shortcuts";

const slugInput = document.getElementById("slugInput");
const urlInput = document.getElementById("urlInput");
const searchInput = document.getElementById("searchInput");
const form = document.getElementById("shortcutForm");
const listEl = document.getElementById("shortcutList");
const countLabel = document.getElementById("countLabel");
const toastEl = document.getElementById("toast");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFile = document.getElementById("importFile");

let shortcuts = [];
let toastTimer = null;

// Support full-page dashboard mode when navigating to `b/`
if (new URLSearchParams(window.location.search).get("mode") === "full") {
  document.body.classList.add("full-page");
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1600);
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
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return trimmed;
  return "https://" + trimmed;
}

function suggestSlugFromTab(tab) {
  if (!tab?.url || !/^https?:\/\//.test(tab.url)) return "";
  try {
    const u = new URL(tab.url);
    const hostPart = u.hostname.replace(/^www\./, "").split(".")[0];
    return normalizeSlug(hostPart);
  } catch {
    return "";
  }
}

async function loadShortcuts() {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  shortcuts = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  render();
}

async function saveShortcuts() {
  await chrome.storage.sync.set({ [STORAGE_KEY]: shortcuts });
  await chrome.runtime.sendMessage({ type: "SYNC_RULES" });
  render();
}

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = shortcuts
    .filter((s) => {
      if (!query) return true;
      return (
        s.slug.toLowerCase().includes(query) ||
        s.url.toLowerCase().includes(query) ||
        (s.description || "").toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));

  countLabel.textContent = `${shortcuts.length} ${shortcuts.length === 1 ? "link" : "links"}`;
  listEl.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = query ? `No shortcuts match "${query}".` : "No shortcuts yet. Add your first b/ link above.";
    listEl.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement("div");
    row.className = "item";

    const main = document.createElement("div");
    main.className = "item-main";
    main.title = `Open ${item.url}`;
    main.addEventListener("click", () => {
      const target = item.url.includes("{1}")
        ? item.url.replace(/\/?\{1\}.*$/, "")
        : item.url;
      chrome.tabs.create({ url: target });
    });

    const slugDiv = document.createElement("div");
    slugDiv.className = "item-slug";
    const prefixSpan = document.createElement("span");
    prefixSpan.textContent = "b/";
    slugDiv.appendChild(prefixSpan);
    slugDiv.appendChild(document.createTextNode(item.slug));

    if (item.url.includes("{1}")) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = "dynamic";
      slugDiv.appendChild(tag);
    }

    const urlDiv = document.createElement("div");
    urlDiv.className = "item-url";
    urlDiv.textContent = item.url;

    main.appendChild(slugDiv);
    main.appendChild(urlDiv);

    const actions = document.createElement("div");
    actions.className = "item-actions";

    const copyBtn = document.createElement("button");
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", async () => {
      await navigator.clipboard.writeText(`b/${item.slug}`);
      showToast(`Copied b/${item.slug}`);
    });

    const editBtn = document.createElement("button");
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => {
      slugInput.value = item.slug;
      urlInput.value = item.url;
      slugInput.focus();
      slugInput.select();
    });

    const delBtn = document.createElement("button");
    delBtn.className = "del";
    delBtn.textContent = "×";
    delBtn.title = "Delete shortcut";
    delBtn.addEventListener("click", async () => {
      shortcuts = shortcuts.filter((s) => s.slug !== item.slug);
      await saveShortcuts();
      showToast(`Deleted b/${item.slug}`);
    });

    actions.append(copyBtn, editBtn, delBtn);
    row.append(main, actions);
    listEl.appendChild(row);
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(slugInput.value);
  const url = normalizeUrl(urlInput.value);
  if (!slug || !url) return;

  const existingIdx = shortcuts.findIndex((s) => normalizeSlug(s.slug) === slug);
  const record = { slug, url, createdAt: Date.now() };

  if (existingIdx >= 0) {
    shortcuts[existingIdx] = record;
    showToast(`Updated b/${slug}`);
  } else {
    shortcuts.push(record);
    showToast(`Saved b/${slug}`);
  }

  await saveShortcuts();
  slugInput.value = "";
  urlInput.value = "";
  slugInput.focus();
});

searchInput.addEventListener("input", render);

exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(shortcuts, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "blink-shortcuts.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Exported JSON");
});

importBtn.addEventListener("click", () => importFile.click());

importFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed)) throw new Error("Expected JSON array");
    const bySlug = new Map(shortcuts.map((s) => [normalizeSlug(s.slug), s]));
    let added = 0;
    for (const item of parsed) {
      const slug = normalizeSlug(item.slug);
      const url = normalizeUrl(item.url);
      if (slug && url) {
        bySlug.set(slug, { slug, url, createdAt: item.createdAt || Date.now() });
        added++;
      }
    }
    shortcuts = Array.from(bySlug.values());
    await saveShortcuts();
    showToast(`Imported ${added} links`);
  } catch {
    showToast("Invalid JSON file");
  } finally {
    importFile.value = "";
  }
});

// Pre-fill active tab URL when opened as the browser toolbar popup
async function prefillFromActiveTab() {
  if (document.body.classList.contains("full-page")) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https?:\/\//.test(tab.url) && !tab.url.startsWith("http://b/")) {
    urlInput.value = tab.url;
    slugInput.value = suggestSlugFromTab(tab);
    slugInput.focus();
    slugInput.select();
  }
}

loadShortcuts().then(prefillFromActiveTab);
