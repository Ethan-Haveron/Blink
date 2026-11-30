const STORAGE_KEY = "blink_shortcuts";
const UNDO_MS = 3000;
const PLACEHOLDER_SPLIT_RE = /(\{[a-zA-Z0-9_-]+\})/g;

const searchInput = document.getElementById("searchInput");
const createBtn = document.getElementById("createBtn");
const menuBtn = document.getElementById("menuBtn");
const menuDropdown = document.getElementById("menuDropdown");
const importBtn = document.getElementById("importBtn");
const exportBtn = document.getElementById("exportBtn");
const importFile = document.getElementById("importFile");
const tableBody = document.getElementById("tableBody");

const modalBackdrop = document.getElementById("modalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const modalForm = document.getElementById("modalForm");
const modalSlug = document.getElementById("modalSlug");
const modalUrl = document.getElementById("modalUrl");
const modalCancel = document.getElementById("modalCancel");
const modalSubmit = document.getElementById("modalSubmit");

const toastEl = document.getElementById("toast");
const toastText = document.getElementById("toastText");
const toastUndo = document.getElementById("toastUndo");
const toastBar = document.getElementById("toastBar");

let shortcuts = [];
let editingOriginalSlug = null;
let lastFocusedEl = null;
let pendingUndo = null;
let toastTimer = null;

function normalizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z0-9_-]+\//i, (match) => (match.toLowerCase() === "b/" ? "" : match))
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

function getFaviconUrl(pageUrl) {
  try {
    const clean = getBaseUrl(pageUrl);
    const u = new URL(chrome.runtime.getURL("/_favicon/"));
    u.searchParams.set("pageUrl", clean);
    u.searchParams.set("size", "32");
    return u.toString();
  } catch {
    return "";
  }
}

function createGlobeSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.innerHTML =
    '<circle cx="12" cy="12" r="10"></circle>' +
    '<line x1="2" y1="12" x2="22" y2="12"></line>' +
    '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>';
  return svg;
}

function createPencilSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.innerHTML =
    '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>';
  return svg;
}

function createTrashSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "15");
  svg.setAttribute("height", "15");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.innerHTML =
    '<path d="M3 6h18"></path>' +
    '<path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>' +
    '<path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>';
  return svg;
}

function buildFaviconTile(url) {
  const tile = document.createElement("div");
  tile.className = "favicon-tile";
  const favUrl = getFaviconUrl(url);

  if (!favUrl) {
    tile.classList.add("fallback");
    tile.appendChild(createGlobeSvg());
    return tile;
  }

  const img = document.createElement("img");
  img.src = favUrl;
  img.alt = "";
  img.addEventListener("error", () => {
    tile.innerHTML = "";
    tile.classList.add("fallback");
    tile.appendChild(createGlobeSvg());
  });
  tile.appendChild(img);
  return tile;
}

function renderDestination(container, url) {
  const parts = url.split(PLACEHOLDER_SPLIT_RE);
  for (const part of parts) {
    if (/^\{[a-zA-Z0-9_-]+\}$/.test(part)) {
      const span = document.createElement("span");
      span.className = "var-token";
      span.textContent = part;
      container.appendChild(span);
    } else if (part) {
      container.appendChild(document.createTextNode(part));
    }
  }
}

function showToast(message, { undoAction = null, duration = 2000 } = {}) {
  clearTimeout(toastTimer);
  pendingUndo = undoAction;

  toastText.textContent = message;
  toastUndo.hidden = !undoAction;

  // Reset progress bar animation cleanly
  toastBar.style.animation = "none";
  toastBar.style.transform = "scaleX(0)";
  void toastBar.offsetWidth;

  if (undoAction) {
    toastBar.style.animation = `shrinkBar ${duration}ms linear forwards`;
  }

  toastEl.classList.add("show");
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("show");
    pendingUndo = null;
  }, duration);
}

toastUndo.addEventListener("click", async () => {
  if (!pendingUndo) return;
  const fn = pendingUndo;
  pendingUndo = null;
  clearTimeout(toastTimer);
  toastEl.classList.remove("show");
  await fn();
});

async function loadShortcuts() {
  const data = await chrome.storage.sync.get(STORAGE_KEY);
  shortcuts = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  render();
}

async function persistShortcuts() {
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
        `b/${s.slug}`.toLowerCase().includes(query) ||
        s.url.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));

  tableBody.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const p = document.createElement("p");
    p.textContent = query
      ? `No shortcuts match "${query}".`
      : "No shortcuts yet. Create your first b/ link to get started.";
    empty.appendChild(p);
    if (!query) {
      const btn = document.createElement("button");
      btn.className = "btn-primary";
      btn.type = "button";
      btn.textContent = "Create shortcut";
      btn.addEventListener("click", () => openModal());
      empty.appendChild(btn);
    }
    tableBody.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement("div");
    row.className = "table-row";
    row.title = `Open ${item.url} in a new tab`;

    row.addEventListener("click", () => {
      chrome.tabs.create({ url: getBaseUrl(item.url) });
    });

    // Shortcut column
    const colShortcut = document.createElement("div");
    colShortcut.className = "col-shortcut";
    colShortcut.appendChild(buildFaviconTile(item.url));

    const slugText = document.createElement("div");
    slugText.className = "slug-text";
    const prefix = document.createElement("span");
    prefix.className = "prefix";
    prefix.textContent = "b/";
    slugText.append(prefix, document.createTextNode(item.slug));
    colShortcut.appendChild(slugText);

    // Destination column
    const colDest = document.createElement("div");
    colDest.className = "col-destination";
    renderDestination(colDest, item.url);

    // Actions column
    const colActions = document.createElement("div");
    colActions.className = "col-actions";

    const editBtn = document.createElement("button");
    editBtn.className = "row-btn";
    editBtn.type = "button";
    editBtn.title = `Edit b/${item.slug}`;
    editBtn.setAttribute("aria-label", `Edit b/${item.slug}`);
    editBtn.appendChild(createPencilSvg());
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openModal(item);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "row-btn delete";
    deleteBtn.type = "button";
    deleteBtn.title = `Delete b/${item.slug}`;
    deleteBtn.setAttribute("aria-label", `Delete b/${item.slug}`);
    deleteBtn.appendChild(createTrashSvg());
    deleteBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const deletedItem = { ...item };
      shortcuts = shortcuts.filter((s) => s.slug !== item.slug);
      await persistShortcuts();

      showToast(`Deleted b/${deletedItem.slug}`, {
        duration: UNDO_MS,
        undoAction: async () => {
          if (!shortcuts.some((s) => s.slug === deletedItem.slug)) {
            shortcuts.push(deletedItem);
            await persistShortcuts();
            showToast(`Restored b/${deletedItem.slug}`);
          }
        }
      });
    });

    colActions.append(editBtn, deleteBtn);
    row.append(colShortcut, colDest, colActions);
    tableBody.appendChild(row);
  }
}

// Modal controls
function openModal(item = null) {
  lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  editingOriginalSlug = item ? item.slug : null;
  modalTitle.textContent = item ? "Edit shortcut" : "Create shortcut";
  modalSubmit.textContent = item ? "Save" : "Create";
  modalSlug.value = item ? item.slug : "";
  modalUrl.value = item ? item.url : "";

  modalBackdrop.inert = false;
  modalBackdrop.classList.add("open");
  modalSlug.focus();
  if (item) modalSlug.select();
}

function closeModal() {
  if (modalBackdrop.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  modalBackdrop.classList.remove("open");
  modalBackdrop.inert = true;
  editingOriginalSlug = null;

  if (lastFocusedEl && lastFocusedEl.isConnected) {
    lastFocusedEl.focus();
  }
  lastFocusedEl = null;
}

createBtn.addEventListener("click", () => openModal());
modalCancel.addEventListener("click", closeModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (modalBackdrop.classList.contains("open")) closeModal();
    closeMenu();
  }
});

modalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(modalSlug.value);
  const url = normalizeUrl(modalUrl.value);
  if (!slug || !url) return;

  // If renaming an existing shortcut, remove the old slug first
  if (editingOriginalSlug && editingOriginalSlug !== slug) {
    shortcuts = shortcuts.filter((s) => s.slug !== editingOriginalSlug);
  }

  const idx = shortcuts.findIndex((s) => s.slug === slug);
  const record = { slug, url, createdAt: Date.now() };
  if (idx >= 0) {
    shortcuts[idx] = record;
  } else {
    shortcuts.push(record);
  }

  const wasEditing = Boolean(editingOriginalSlug);
  closeModal();
  await persistShortcuts();
  showToast(wasEditing ? `Updated b/${slug}` : `Created b/${slug}`);
});

// Kebab menu (Import / Export JSON)
function closeMenu() {
  menuDropdown.classList.remove("open");
  menuBtn.setAttribute("aria-expanded", "false");
}

menuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const next = !menuDropdown.classList.contains("open");
  menuDropdown.classList.toggle("open", next);
  menuBtn.setAttribute("aria-expanded", String(next));
});

document.addEventListener("click", (e) => {
  if (!menuDropdown.contains(e.target) && e.target !== menuBtn) {
    closeMenu();
  }
});

exportBtn.addEventListener("click", () => {
  closeMenu();
  const cleanExport = shortcuts
    .slice()
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map(({ slug, url }) => ({ slug, url }));
  const blob = new Blob([JSON.stringify(cleanExport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "blink-shortcuts.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${cleanExport.length} shortcuts`);
});

importBtn.addEventListener("click", () => {
  closeMenu();
  importFile.click();
});

function parseImportedJson(parsed) {
  // Support:
  // 1) Array of objects: [{ slug/shortcut/name, url/destination/link }]
  // 2) Wrapper object: { shortcuts: [...] } or { links: [...] }
  // 3) Flat key-value map: { "docs": "https://docs.google.com" }
  const items = [];
  let list = null;

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === "object") {
    if (Array.isArray(parsed.shortcuts)) list = parsed.shortcuts;
    else if (Array.isArray(parsed.links)) list = parsed.links;
    else {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") items.push({ slug: k, url: v });
      }
      return items;
    }
  }

  if (list) {
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const rawSlug = entry.slug ?? entry.shortcut ?? entry.name ?? entry.key ?? "";
      const rawUrl = entry.url ?? entry.destination ?? entry.link ?? entry.href ?? "";
      if (rawSlug && rawUrl) {
        items.push({ slug: rawSlug, url: rawUrl });
      }
    }
  }
  return items;
}

importFile.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const extracted = parseImportedJson(parsed);
    if (!extracted.length) throw new Error("No valid shortcuts found");

    const bySlug = new Map(shortcuts.map((s) => [s.slug, s]));
    let importedCount = 0;

    for (const entry of extracted) {
      const slug = normalizeSlug(entry.slug);
      const url = normalizeUrl(entry.url);
      if (slug && url) {
        bySlug.set(slug, { slug, url, createdAt: Date.now() });
        importedCount++;
      }
    }

    shortcuts = Array.from(bySlug.values());
    await persistShortcuts();
    showToast(`Imported ${importedCount} ${importedCount === 1 ? "shortcut" : "shortcuts"}`);
  } catch {
    showToast("Could not read JSON file");
  } finally {
    importFile.value = "";
  }
});

searchInput.addEventListener("input", render);

// Live-sync if edited from the popup or another synced device
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && changes[STORAGE_KEY]) {
    shortcuts = Array.isArray(changes[STORAGE_KEY].newValue) ? changes[STORAGE_KEY].newValue : [];
    render();
  }
});

loadShortcuts();
