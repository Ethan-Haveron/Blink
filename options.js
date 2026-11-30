const { normalizeSlug, normalizeUrl, getBaseUrl } = globalThis.BlinkStorage;
const UNDO_MS = 3000;
const PLACEHOLDER_SPLIT_RE = /(\{[a-zA-Z0-9_-]+\})/g;

const searchInput = document.getElementById("searchInput");
const createBtn = document.getElementById("createBtn");
const menuBtn = document.getElementById("menuBtn");
const menuDropdown = document.getElementById("menuDropdown");
const manageSyncBtn = document.getElementById("manageSyncBtn");
const importBtn = document.getElementById("importBtn");
const exportBtn = document.getElementById("exportBtn");
const importFile = document.getElementById("importFile");

const syncToolbar = document.getElementById("syncToolbar");
const filterPills = Array.from(document.querySelectorAll(".filter-pill"));
const countAllEl = document.getElementById("countAll");
const countSyncedEl = document.getElementById("countSynced");
const countLocalEl = document.getElementById("countLocal");
const syncSlotsLabel = document.getElementById("syncSlotsLabel");
const doneManageBtn = document.getElementById("doneManageBtn");

const tableCard = document.getElementById("tableCard");
const selectAllCheckbox = document.getElementById("selectAllCheckbox");
const headTrailing = document.getElementById("headTrailing");
const tableBody = document.getElementById("tableBody");
const syncFooter = document.getElementById("syncFooter");
const syncDot = document.getElementById("syncDot");
const syncText = document.getElementById("syncText");
const syncBytes = document.getElementById("syncBytes");

const batchBar = document.getElementById("batchBar");
const batchCount = document.getElementById("batchCount");
const moveToSyncBtn = document.getElementById("moveToSyncBtn");
const moveToLocalBtn = document.getElementById("moveToLocalBtn");
const batchClearBtn = document.getElementById("batchClearBtn");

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

let manageMode = false;
let syncFilter = "all"; // "all" | "synced" | "local"
const selectedSlugs = new Set();
let lastCheckedSlug = null;
let latestSyncStats = null;
let batchBusy = false;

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

async function notifyRulesSync() {
  try {
    await chrome.runtime.sendMessage({ type: "SYNC_RULES" });
  } catch {
    // Background worker will also react via BlinkStorage.onChanged
  }
}

async function updateSyncFooter() {
  try {
    const stats = await globalThis.BlinkStorage.getSyncStats();
    latestSyncStats = stats;
    const kbUsed = (stats.bytesInUse / 1024).toFixed(1);
    const kbQuota = Math.round(stats.quotaBytes / 1024);

    syncDot.classList.toggle("warn", stats.isFull || stats.overflowCount > 0);
    if (stats.overflowCount > 0) {
      syncText.textContent = `${stats.syncedCount}/${stats.maxSyncItems} synced · ${stats.overflowCount} local only`;
    } else {
      syncText.textContent = `Synced across Chrome · ${stats.syncedCount}/${stats.maxSyncItems} links`;
    }
    syncBytes.textContent = `${kbUsed} / ${kbQuota} KB`;
    syncFooter.hidden = false;

    const slotsLeft = Math.max(0, stats.maxSyncItems - stats.syncedCount);
    syncSlotsLabel.textContent = `${stats.syncedCount}/${stats.maxSyncItems} synced (${slotsLeft} left)`;
    syncSlotsLabel.classList.toggle("warn", slotsLeft === 0 || stats.isFull);
  } catch {
    syncFooter.hidden = true;
  }
}

function getFilteredShortcuts() {
  const query = searchInput.value.trim().toLowerCase();
  return shortcuts
    .filter((s) => {
      if (manageMode) {
        if (syncFilter === "synced" && s.synced === false) return false;
        if (syncFilter === "local" && s.synced !== false) return false;
      }
      if (!query) return true;
      return (
        s.slug.toLowerCase().includes(query) ||
        `b/${s.slug}`.toLowerCase().includes(query) ||
        s.url.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

function updateFilterCounts() {
  const total = shortcuts.length;
  const localCount = shortcuts.filter((s) => s.synced === false).length;
  const syncedCount = total - localCount;
  countAllEl.textContent = String(total);
  countSyncedEl.textContent = String(syncedCount);
  countLocalEl.textContent = String(localCount);
}

function updateSelectionUI(visibleItems) {
  if (!manageMode) {
    batchBar.classList.remove("open");
    document.body.classList.remove("has-batch-bar");
    return;
  }

  // Update header select-all checkbox against currently visible rows
  const visibleCount = visibleItems.length;
  const selectedVisible = visibleItems.filter((s) => selectedSlugs.has(s.slug)).length;
  selectAllCheckbox.disabled = visibleCount === 0;
  selectAllCheckbox.checked = visibleCount > 0 && selectedVisible === visibleCount;
  selectAllCheckbox.indeterminate = selectedVisible > 0 && selectedVisible < visibleCount;

  // Compute selected items across all shortcuts
  const bySlug = new Map(shortcuts.map((s) => [s.slug, s]));
  const selectedItems = [...selectedSlugs].map((slug) => bySlug.get(slug)).filter(Boolean);
  const localSelected = selectedItems.filter((s) => s.synced === false);
  const syncedSelected = selectedItems.filter((s) => s.synced !== false);
  const totalSelected = selectedItems.length;

  const showBar = totalSelected > 0;
  batchBar.classList.toggle("open", showBar);
  document.body.classList.toggle("has-batch-bar", showBar);

  if (!showBar) return;

  batchCount.textContent = `${totalSelected} selected`;

  const hasLocal = localSelected.length > 0;
  const hasSynced = syncedSelected.length > 0;
  const isMixed = hasLocal && hasSynced;

  moveToSyncBtn.hidden = !hasLocal;
  moveToLocalBtn.hidden = !hasSynced;
  moveToSyncBtn.disabled = batchBusy;
  moveToLocalBtn.disabled = batchBusy;

  moveToSyncBtn.textContent = isMixed
    ? `Move to Sync (${localSelected.length})`
    : "Move to Sync";
  moveToLocalBtn.textContent = isMixed
    ? `Move to Local (${syncedSelected.length})`
    : "Move to Local";
}

function setManageMode(enabled) {
  manageMode = Boolean(enabled);
  if (!manageMode) {
    selectedSlugs.clear();
    lastCheckedSlug = null;
    syncFilter = "all";
    for (const pill of filterPills) {
      pill.classList.toggle("active", pill.dataset.filter === "all");
    }
  }
  syncToolbar.classList.toggle("open", manageMode);
  tableCard.classList.toggle("manage-mode", manageMode);
  headTrailing.textContent = manageMode ? "Status" : "";
  manageSyncBtn.textContent = manageMode ? "Exit manage sync" : "Manage sync…";
  render();
}

async function loadShortcuts() {
  shortcuts = await globalThis.BlinkStorage.getShortcuts();
  // Drop any selected slugs that no longer exist
  const validSlugs = new Set(shortcuts.map((s) => s.slug));
  for (const slug of selectedSlugs) {
    if (!validSlugs.has(slug)) selectedSlugs.delete(slug);
  }
  updateFilterCounts();
  render();
  updateSyncFooter();
}

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = getFilteredShortcuts();

  tableBody.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const p = document.createElement("p");
    if (query) {
      p.textContent = `No shortcuts match "${query}".`;
    } else if (manageMode && syncFilter === "local") {
      p.textContent = "No local-only shortcuts. All of your shortcuts are synced across Chrome.";
    } else if (manageMode && syncFilter === "synced") {
      p.textContent = "No synced shortcuts right now.";
    } else {
      p.textContent = "No shortcuts yet. Create your first b/ link to get started.";
    }
    empty.appendChild(p);
    if (!query && !manageMode) {
      const btn = document.createElement("button");
      btn.className = "btn-primary";
      btn.type = "button";
      btn.textContent = "Create shortcut";
      btn.addEventListener("click", () => openModal());
      empty.appendChild(btn);
    }
    tableBody.appendChild(empty);
    updateSelectionUI(filtered);
    return;
  }

  for (let i = 0; i < filtered.length; i++) {
    const item = filtered[i];
    const isSelected = manageMode && selectedSlugs.has(item.slug);
    const row = document.createElement("div");
    row.className = isSelected ? "table-row selected" : "table-row";
    row.title = manageMode ? `Select b/${item.slug}` : `Open ${item.url} in a new tab`;

    const toggleRowSelection = (shiftKey) => {
      const willSelect = !selectedSlugs.has(item.slug);
      if (shiftKey && lastCheckedSlug) {
        const lastIdx = filtered.findIndex((s) => s.slug === lastCheckedSlug);
        if (lastIdx !== -1) {
          const [start, end] = lastIdx < i ? [lastIdx, i] : [i, lastIdx];
          for (let j = start; j <= end; j++) {
            if (willSelect) selectedSlugs.add(filtered[j].slug);
            else selectedSlugs.delete(filtered[j].slug);
          }
          lastCheckedSlug = item.slug;
          render();
          return;
        }
      }
      if (willSelect) selectedSlugs.add(item.slug);
      else selectedSlugs.delete(item.slug);
      lastCheckedSlug = item.slug;
      render();
    };

    row.addEventListener("click", (e) => {
      if (manageMode) {
        toggleRowSelection(e.shiftKey);
        return;
      }
      chrome.tabs.create({ url: getBaseUrl(item.url) });
    });

    // Checkbox column (visible in manage mode)
    const colCheck = document.createElement("div");
    colCheck.className = "col-check";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "row-checkbox";
    checkbox.checked = isSelected;
    checkbox.setAttribute("aria-label", `Select b/${item.slug}`);
    checkbox.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleRowSelection(e.shiftKey);
    });
    colCheck.appendChild(checkbox);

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

    if (item.synced === false) {
      const badge = document.createElement("span");
      badge.className = "local-badge";
      badge.textContent = "Local";
      badge.title = "Stored locally on this device";
      colShortcut.appendChild(badge);
    }

    // Destination column
    const colDest = document.createElement("div");
    colDest.className = "col-destination";
    renderDestination(colDest, item.url);

    // Actions / Status column
    const colActions = document.createElement("div");
    colActions.className = "col-actions";

    if (manageMode) {
      const pill = document.createElement("span");
      const isLocal = item.synced === false;
      pill.className = `status-pill ${isLocal ? "local" : "synced"}`;
      const dot = document.createElement("span");
      dot.className = "status-pill-dot";
      pill.append(dot, document.createTextNode(isLocal ? "Local" : "Synced"));
      colActions.appendChild(pill);
    } else {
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
        await globalThis.BlinkStorage.deleteShortcut(deletedItem.slug);
        await notifyRulesSync();
        await loadShortcuts();

        showToast(`Deleted b/${deletedItem.slug}`, {
          duration: UNDO_MS,
          undoAction: async () => {
            await globalThis.BlinkStorage.saveShortcut(deletedItem.slug, deletedItem.url, {
              createdAt: deletedItem.createdAt,
              preferLocal: deletedItem.synced === false
            });
            await notifyRulesSync();
            await loadShortcuts();
            showToast(`Restored b/${deletedItem.slug}`);
          }
        });
      });

      colActions.append(editBtn, deleteBtn);
    }

    row.append(colCheck, colShortcut, colDest, colActions);
    tableBody.appendChild(row);
  }

  updateSelectionUI(filtered);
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
    if (modalBackdrop.classList.contains("open")) {
      closeModal();
    } else if (menuDropdown.classList.contains("open")) {
      closeMenu();
    } else if (manageMode) {
      setManageMode(false);
    }
  }
});

modalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(modalSlug.value);
  const url = normalizeUrl(modalUrl.value);
  if (!slug || !url) return;

  const oldSlug = editingOriginalSlug;
  const wasEditing = Boolean(oldSlug);
  const existingItem = shortcuts.find((s) => s.slug === (oldSlug || slug));
  const wasAlreadyLocal = Boolean(existingItem && existingItem.synced === false);
  closeModal();

  const res = await globalThis.BlinkStorage.saveShortcut(slug, url, { oldSlug });
  await notifyRulesSync();
  await loadShortcuts();

  if (res && !res.synced && !wasAlreadyLocal) {
    showToast(`Saved b/${slug} locally (Chrome Sync full)`);
  } else {
    showToast(wasEditing ? `Updated b/${slug}` : `Created b/${slug}`);
  }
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

manageSyncBtn.addEventListener("click", () => {
  closeMenu();
  setManageMode(!manageMode);
});

doneManageBtn.addEventListener("click", () => setManageMode(false));

for (const pill of filterPills) {
  pill.addEventListener("click", () => {
    syncFilter = pill.dataset.filter || "all";
    for (const p of filterPills) {
      p.classList.toggle("active", p === pill);
    }
    lastCheckedSlug = null;
    render();
  });
}

selectAllCheckbox.addEventListener("change", () => {
  const visible = getFilteredShortcuts();
  if (selectAllCheckbox.checked) {
    for (const item of visible) selectedSlugs.add(item.slug);
  } else {
    for (const item of visible) selectedSlugs.delete(item.slug);
  }
  lastCheckedSlug = null;
  render();
});

batchClearBtn.addEventListener("click", () => {
  selectedSlugs.clear();
  lastCheckedSlug = null;
  render();
});

moveToSyncBtn.addEventListener("click", async () => {
  if (batchBusy) return;
  const bySlug = new Map(shortcuts.map((s) => [s.slug, s]));
  const localTargets = [...selectedSlugs].filter((slug) => {
    const item = bySlug.get(slug);
    return item && item.synced === false;
  });
  if (!localTargets.length) return;

  batchBusy = true;
  updateSelectionUI(getFilteredShortcuts());
  try {
    const res = await globalThis.BlinkStorage.promoteToSync(localTargets);
    if (res.reason === "limit") {
      const slotWord = res.availableSlots === 1 ? "slot" : "slots";
      const extraNeeded = res.needed - res.availableSlots;
      const moveWord = extraNeeded === 1 ? "shortcut" : "shortcuts";
      const msg =
        res.availableSlots === 0
          ? `Sync is full (0 slots left). Move at least ${res.needed} ${res.needed === 1 ? "shortcut" : "shortcuts"} to Local first.`
          : `Only ${res.availableSlots} sync ${slotWord} left — move ${extraNeeded} more ${moveWord} to Local first.`;
      showToast(msg, { duration: 4000 });
      return;
    }

    for (const slug of localTargets) selectedSlugs.delete(slug);
    lastCheckedSlug = null;
    await notifyRulesSync();
    await loadShortcuts();

    if (res.reason === "quota") {
      const unit = res.promoted === 1 ? "shortcut" : "shortcuts";
      showToast(
        res.promoted > 0
          ? `Moved ${res.promoted} ${unit} to Sync (${res.skipped} stayed local — 100 KB sync quota full)`
          : "Chrome Sync storage (100 KB) is full — move some shortcuts to Local first.",
        { duration: 4000 }
      );
    } else if (res.promoted > 0) {
      const unit = res.promoted === 1 ? "shortcut" : "shortcuts";
      showToast(`Moved ${res.promoted} ${unit} to Sync`);
    }
  } finally {
    batchBusy = false;
    updateSelectionUI(getFilteredShortcuts());
  }
});

moveToLocalBtn.addEventListener("click", async () => {
  if (batchBusy) return;
  const bySlug = new Map(shortcuts.map((s) => [s.slug, s]));
  const syncedTargets = [...selectedSlugs].filter((slug) => {
    const item = bySlug.get(slug);
    return item && item.synced !== false;
  });
  if (!syncedTargets.length) return;

  batchBusy = true;
  updateSelectionUI(getFilteredShortcuts());
  try {
    const res = await globalThis.BlinkStorage.demoteToLocal(syncedTargets);
    for (const slug of syncedTargets) selectedSlugs.delete(slug);
    lastCheckedSlug = null;
    await notifyRulesSync();
    await loadShortcuts();

    if (res.demoted > 0) {
      const unit = res.demoted === 1 ? "shortcut" : "shortcuts";
      showToast(`Moved ${res.demoted} ${unit} to Local`);
    }
  } finally {
    batchBusy = false;
    updateSelectionUI(getFilteredShortcuts());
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

    const { importedCount, localOnlyImported } = await globalThis.BlinkStorage.importShortcuts(extracted);
    await notifyRulesSync();
    await loadShortcuts();

    const unit = importedCount === 1 ? "shortcut" : "shortcuts";
    if (localOnlyImported > 0) {
      showToast(`Imported ${importedCount} ${unit} (${localOnlyImported} local only)`);
    } else {
      showToast(`Imported ${importedCount} ${unit}`);
    }
  } catch {
    showToast("Could not read JSON file");
  } finally {
    importFile.value = "";
  }
});

searchInput.addEventListener("input", render);

// Live-sync if edited from the popup or another synced device
globalThis.BlinkStorage.onChanged(loadShortcuts);

loadShortcuts();
