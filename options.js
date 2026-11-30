(() => {
  const THEME_KEY = "blinkTheme";
  const Storage = globalThis.BlinkStorage;

  const ICONS = {
    sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
  };

  // DOM references
  const pageEl = document.getElementById("page");
  const statusPill = document.getElementById("status-pill");
  const statusText = document.getElementById("status-text");
  const searchInput = document.getElementById("search-input");
  const btnCreate = document.getElementById("btn-create");
  const btnTheme = document.getElementById("btn-theme");
  const btnMenu = document.getElementById("btn-menu");
  const menuPopover = document.getElementById("menu-popover");
  const menuManageSync = document.getElementById("menu-manage-sync");
  const menuManageSyncLabel = document.getElementById("menu-manage-sync-label");
  const menuImport = document.getElementById("menu-import");
  const menuExport = document.getElementById("menu-export");
  const importFile = document.getElementById("import-file");

  const filterSegmented = document.getElementById("filter-segmented");
  const filterBtns = Array.from(filterSegmented.querySelectorAll(".seg-btn"));
  const countAll = document.getElementById("count-all");
  const countSynced = document.getElementById("count-synced");
  const countLocal = document.getElementById("count-local");
  const btnExitSync = document.getElementById("btn-exit-sync");

  const batchCount = document.getElementById("batch-count");
  const btnMoveSync = document.getElementById("btn-move-sync");
  const btnMoveLocal = document.getElementById("btn-move-local");
  const btnBatchClear = document.getElementById("btn-batch-clear");

  const selectAllCheckbox = document.getElementById("select-all");
  const tableBody = document.getElementById("table-body");

  const syncItemsStat = document.getElementById("sync-items-stat");
  const localItemsStat = document.getElementById("local-items-stat");
  const quotaBytesStat = document.getElementById("quota-bytes-stat");
  const quotaFill = document.getElementById("quota-fill");

  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalTitle = document.getElementById("modal-title");
  const modalClose = document.getElementById("modal-close");
  const modalCancel = document.getElementById("modal-cancel");
  const modalSubmit = document.getElementById("modal-submit");
  const shortcutForm = document.getElementById("shortcut-form");
  const inputSlug = document.getElementById("input-slug");
  const inputUrl = document.getElementById("input-url");
  const formError = document.getElementById("form-error");

  const toastEl = document.getElementById("toast");
  const toastMsg = document.getElementById("toast-msg");
  const toastUndo = document.getElementById("toast-undo");

  // Application state
  let shortcuts = [];
  let syncStats = null;
  let activeFilter = "all";
  let manageSyncMode = false;
  let selectedSlugs = new Set();
  let lastCheckedSlug = null;
  let batchBusy = false;
  let editingItem = null;
  let toastTimer = null;
  let pendingUndo = null;
  let currentTheme = "dark";

  // ---- Helpers ----

  function formatDisplayUrl(rawUrl) {
    return String(rawUrl || "")
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/$/, "");
  }

  function getMonogram(item) {
    const base = Storage.getBaseUrl(item.url);
    try {
      const host = new URL(base).hostname.replace(/^www\./i, "");
      if (host) return host[0].toUpperCase();
    } catch {
      // Fallback to slug initial
    }
    const clean = String(item.slug || "B").replace(/^[^a-z0-9]+/i, "");
    return (clean[0] || "B").toUpperCase();
  }

  function notifyRulesSync() {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "SYNC_RULES" }, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  function isValidDestinationUrl(raw) {
    const normalized = Storage.normalizeUrl(raw);
    if (!normalized) return false;
    try {
      const testUrl = normalized.replace(/\{[a-zA-Z0-9_-]+\}/g, "sample");
      const parsed = new URL(testUrl);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function getFilteredShortcuts() {
    const q = searchInput.value.trim().toLowerCase();
    return shortcuts
      .filter((item) => {
        if (activeFilter === "synced" && item.synced === false) return false;
        if (activeFilter === "local" && item.synced !== false) return false;
        if (!q) return true;
        return (
          item.slug.toLowerCase().includes(q) ||
          `b/${item.slug.toLowerCase()}`.includes(q) ||
          item.url.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }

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

  // ---- Theme & Toast ----

  function applyTheme(theme) {
    currentTheme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", currentTheme);
    btnTheme.innerHTML = currentTheme === "dark" ? ICONS.sun : ICONS.moon;
    btnTheme.title = currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    btnTheme.setAttribute("aria-label", btnTheme.title);
  }

  async function initTheme() {
    try {
      const data = await chrome.storage.local.get(THEME_KEY);
      applyTheme(data[THEME_KEY] || "dark");
    } catch {
      applyTheme("dark");
    }
  }

  async function toggleTheme() {
    const next = currentTheme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      await chrome.storage.local.set({ [THEME_KEY]: next });
    } catch {
      // Ignore storage failure
    }
  }

  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndo = null;
    toastEl.classList.remove("is-visible", "has-undo", "is-countdown");
  }

  function showToast(message, { duration = 2600, undo = null } = {}) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndo = undo;
    toastMsg.textContent = message;

    toastEl.classList.remove("is-countdown", "has-undo");
    toastEl.style.setProperty("--toast-duration", `${duration}ms`);
    // Force reflow so the countdown bar restarts cleanly on consecutive toasts
    void toastEl.offsetWidth;

    if (undo) {
      toastEl.classList.add("has-undo", "is-countdown");
    }
    toastEl.classList.add("is-visible");

    toastTimer = setTimeout(() => {
      hideToast();
    }, duration);
  }

  toastUndo.addEventListener("click", async () => {
    const fn = pendingUndo;
    hideToast();
    if (typeof fn === "function") {
      try {
        await fn();
      } catch {
        showToast("Could not undo action");
      }
    }
  });

  // ---- Data Loading & Rendering ----

  function updateCountsAndStats() {
    const totalCount = shortcuts.length;
    const syncedCount = shortcuts.filter((s) => s.synced !== false).length;
    const localCount = totalCount - syncedCount;

    countAll.textContent = String(totalCount);
    countSynced.textContent = String(syncedCount);
    countLocal.textContent = String(localCount);

    const maxItems = syncStats?.maxSyncItems ?? Storage.SYNC_MAX_ITEMS ?? 500;
    const quotaBytes = syncStats?.quotaBytes ?? Storage.SYNC_QUOTA_BYTES ?? 102400;
    const bytesInUse = syncStats?.bytesInUse ?? 0;
    const usedKb = (bytesInUse / 1024).toFixed(1);
    const totalKb = Math.round(quotaBytes / 1024);
    const pct = Math.min(100, Math.max(0, (bytesInUse / quotaBytes) * 100));

    syncItemsStat.textContent = `${syncedCount} / ${maxItems} synced`;
    localItemsStat.textContent = `${localCount} local`;
    quotaBytesStat.textContent = `${usedKb} KB / ${totalKb} KB`;

    quotaFill.style.width = `${pct.toFixed(1)}%`;
    quotaFill.classList.toggle("is-warn", pct >= 75 && pct < 92);
    quotaFill.classList.toggle("is-err", pct >= 92);

    const isFull = Boolean(syncStats?.isFull) || pct >= 95 || syncedCount >= maxItems;
    if (isFull) {
      statusPill.classList.add("is-warn");
      statusText.textContent = "Sync full";
    } else if (localCount > 0) {
      statusPill.classList.add("is-warn");
      statusText.textContent = `${localCount} local`;
    } else {
      statusPill.classList.remove("is-warn");
      statusText.textContent = "Synced";
    }
  }

  function updateSelectionUI(filtered) {
    const bySlug = new Map(shortcuts.map((s) => [s.slug, s]));
    // Prune any selected slugs that no longer exist
    for (const slug of [...selectedSlugs]) {
      if (!bySlug.has(slug)) selectedSlugs.delete(slug);
    }

    const visibleSlugs = filtered.map((s) => s.slug);
    const selectedVisible = visibleSlugs.filter((slug) => selectedSlugs.has(slug));

    selectAllCheckbox.disabled = visibleSlugs.length === 0 || batchBusy;
    selectAllCheckbox.checked = visibleSlugs.length > 0 && selectedVisible.length === visibleSlugs.length;
    selectAllCheckbox.indeterminate =
      selectedVisible.length > 0 && selectedVisible.length < visibleSlugs.length;

    let selectedLocalCount = 0;
    let selectedSyncedCount = 0;
    for (const slug of selectedSlugs) {
      const item = bySlug.get(slug);
      if (!item) continue;
      if (item.synced === false) selectedLocalCount += 1;
      else selectedSyncedCount += 1;
    }

    batchCount.textContent = String(selectedSlugs.size);
    btnMoveSync.disabled = batchBusy || selectedLocalCount === 0;
    btnMoveLocal.disabled = batchBusy || selectedSyncedCount === 0;
    btnBatchClear.disabled = batchBusy || selectedSlugs.size === 0;

    btnMoveSync.textContent =
      selectedLocalCount > 0 ? `Move to Sync (${selectedLocalCount})` : "Move to Sync";
    btnMoveLocal.textContent =
      selectedSyncedCount > 0 ? `Move to Local (${selectedSyncedCount})` : "Move to Local";
  }

  function createEmptyState() {
    const wrap = document.createElement("div");
    wrap.className = "empty-state";

    const title = document.createElement("div");
    title.className = "empty-title";

    const sub = document.createElement("div");
    sub.className = "empty-sub";

    const q = searchInput.value.trim();
    if (shortcuts.length === 0) {
      title.textContent = "No shortcuts yet";
      sub.textContent = "Create your first shortcut to jump anywhere with b/slug.";
    } else if (q) {
      title.textContent = `No matches for "${q}"`;
      sub.textContent = "Try a different slug, domain, or storage filter.";
    } else if (activeFilter === "local") {
      title.textContent = "No local-only shortcuts";
      sub.textContent = "All your shortcuts are currently syncing across Chrome.";
    } else if (activeFilter === "synced") {
      title.textContent = "No synced shortcuts";
      sub.textContent = "Use Manage sync in the menu to move local shortcuts to Sync.";
    } else {
      title.textContent = "No shortcuts to show";
      sub.textContent = "";
    }

    wrap.append(title, sub);
    return wrap;
  }

  function createRow(item) {
    const row = document.createElement("div");
    row.className = "table-row";
    row.dataset.slug = item.slug;

    const isSelected = manageSyncMode && selectedSlugs.has(item.slug);
    if (isSelected) row.classList.add("is-selected");

    // 1. Checkbox cell (Manage Sync mode)
    const checkCell = document.createElement("div");
    checkCell.className = "col-check";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "checkbox";
    checkbox.checked = isSelected;
    checkbox.setAttribute("aria-label", `Select b/${item.slug}`);
    checkbox.addEventListener("click", (e) => {
      e.stopPropagation();
      handleRowSelection(item.slug, checkbox.checked, e.shiftKey);
    });
    checkCell.appendChild(checkbox);

    // 2. Shortcut cell
    const shortcutCell = document.createElement("div");
    shortcutCell.className = "shortcut-cell";

    const monogram = document.createElement("span");
    monogram.className = "monogram";
    monogram.setAttribute("aria-hidden", "true");
    monogram.textContent = getMonogram(item);

    const slugStack = document.createElement("div");
    slugStack.className = "slug-stack";

    const openTarget = Storage.hasPlaceholder(item.url) ? Storage.getBaseUrl(item.url) : item.url;
    const slugLink = document.createElement("a");
    slugLink.className = "slug-link";
    slugLink.href = openTarget;
    slugLink.target = "_blank";
    slugLink.rel = "noopener noreferrer";
    slugLink.title = `Open ${openTarget}`;

    const prefix = document.createElement("span");
    prefix.className = "slug-prefix";
    prefix.textContent = "b/";
    slugLink.append(prefix, document.createTextNode(item.slug));
    slugStack.appendChild(slugLink);

    if (Storage.hasPlaceholder(item.slug) || Storage.hasPlaceholder(item.url)) {
      const dynBadge = document.createElement("span");
      dynBadge.className = "badge badge-dyn";
      dynBadge.textContent = "dyn";
      slugStack.appendChild(dynBadge);
    }

    if (item.synced === false) {
      const localBadge = document.createElement("span");
      localBadge.className = "badge badge-local";
      localBadge.textContent = "local";
      slugStack.appendChild(localBadge);
    }

    shortcutCell.append(monogram, slugStack);

    // 3. Destination cell
    const destCell = document.createElement("div");
    destCell.className = "dest-cell";
    const destLink = document.createElement("a");
    destLink.className = "dest-link";
    destLink.href = openTarget;
    destLink.target = "_blank";
    destLink.rel = "noopener noreferrer";
    destLink.title = item.url;
    destLink.textContent = formatDisplayUrl(item.url);
    destCell.appendChild(destLink);

    // 4. Actions cell
    const actionsCell = document.createElement("div");
    actionsCell.className = "row-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "row-btn";
    copyBtn.title = `Copy b/${item.slug}`;
    copyBtn.setAttribute("aria-label", `Copy b/${item.slug}`);
    copyBtn.innerHTML = ICONS.copy;
    copyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      copyShortcut(item, copyBtn);
    });

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "row-btn";
    editBtn.title = `Edit b/${item.slug}`;
    editBtn.setAttribute("aria-label", `Edit b/${item.slug}`);
    editBtn.innerHTML = ICONS.edit;
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openModal(item);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "row-btn is-danger";
    delBtn.title = `Delete b/${item.slug}`;
    delBtn.setAttribute("aria-label", `Delete b/${item.slug}`);
    delBtn.innerHTML = ICONS.trash;
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      handleDelete(item);
    });

    actionsCell.append(copyBtn, editBtn, delBtn);

    // Allow clicking row surface in Manage Sync mode to toggle selection
    row.addEventListener("click", (e) => {
      if (!manageSyncMode) return;
      if (e.target.closest("a, button, input")) return;
      const nextChecked = !selectedSlugs.has(item.slug);
      handleRowSelection(item.slug, nextChecked, e.shiftKey);
    });

    row.append(checkCell, shortcutCell, destCell, actionsCell);
    return row;
  }

  function render() {
    updateCountsAndStats();
    const filtered = getFilteredShortcuts();
    tableBody.innerHTML = "";

    if (filtered.length === 0) {
      tableBody.appendChild(createEmptyState());
    } else {
      const frag = document.createDocumentFragment();
      for (const item of filtered) {
        frag.appendChild(createRow(item));
      }
      tableBody.appendChild(frag);
    }

    updateSelectionUI(filtered);
  }

  async function loadShortcuts() {
    const [list, stats] = await Promise.all([
      Storage.getShortcuts(),
      Storage.getSyncStats()
    ]);
    shortcuts = list;
    syncStats = stats;
    render();
  }

  // ---- Modal & CRUD ----

  function setFormError(message) {
    if (!message) {
      formError.textContent = "";
      formError.classList.remove("is-visible");
      return;
    }
    formError.textContent = message;
    formError.classList.add("is-visible");
  }

  function openModal(item = null) {
    closeMenu();
    editingItem = item;
    setFormError("");

    if (item) {
      modalTitle.textContent = "Edit shortcut";
      modalSubmit.textContent = "Save changes";
      inputSlug.value = item.slug;
      inputUrl.value = item.url;
    } else {
      modalTitle.textContent = "Create shortcut";
      modalSubmit.textContent = "Create shortcut";
      inputSlug.value = "";
      inputUrl.value = "";
    }

    modalBackdrop.classList.add("is-open");
    requestAnimationFrame(() => {
      if (item) {
        inputUrl.focus();
        inputUrl.select();
      } else {
        inputSlug.focus();
      }
    });
  }

  function closeModal() {
    modalBackdrop.classList.remove("is-open");
    editingItem = null;
    setFormError("");
  }

  async function copyShortcut(item, btnEl) {
    const text = `b/${item.slug}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }

    if (btnEl) {
      btnEl.innerHTML = ICONS.check;
      setTimeout(() => {
        if (btnEl.isConnected) btnEl.innerHTML = ICONS.copy;
      }, 1100);
    }
    showToast(`Copied ${text}`);
  }

  async function handleDelete(item) {
    const snapshot = { ...item };
    selectedSlugs.delete(snapshot.slug);
    await Storage.deleteShortcut(snapshot.slug);
    await notifyRulesSync();
    await loadShortcuts();

    showToast(`Deleted b/${snapshot.slug}`, {
      duration: 3000,
      undo: async () => {
        await Storage.saveShortcut(snapshot.slug, snapshot.url, {
          createdAt: snapshot.createdAt || Date.now(),
          preferLocal: snapshot.synced === false
        });
        await notifyRulesSync();
        await loadShortcuts();
        showToast(`Restored b/${snapshot.slug}`);
      }
    });
  }

  shortcutForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setFormError("");

    const slug = Storage.normalizeSlug(inputSlug.value);
    const rawUrl = inputUrl.value.trim();

    if (!slug) {
      setFormError("Enter a valid shortcut slug (e.g. docs or gh/{repo}).");
      inputSlug.focus();
      return;
    }

    if (!isValidDestinationUrl(rawUrl)) {
      setFormError("Enter a valid http:// or https:// destination URL.");
      inputUrl.focus();
      return;
    }

    const url = Storage.normalizeUrl(rawUrl);
    const oldSlug = editingItem ? editingItem.slug : null;
    const isEditing = Boolean(editingItem);

    modalSubmit.disabled = true;
    try {
      const saved = await Storage.saveShortcut(slug, url, {
        oldSlug,
        createdAt: editingItem?.createdAt || Date.now(),
        preferLocal: editingItem ? editingItem.synced === false : null
      });
      if (!saved) {
        setFormError("Could not save shortcut. Check your inputs and try again.");
        return;
      }

      await notifyRulesSync();
      await loadShortcuts();
      closeModal();

      if (saved.synced === false && (!isEditing || editingItem?.synced !== false)) {
        showToast(`Saved b/${saved.slug} (local only — sync full)`, { duration: 3500 });
      } else {
        showToast(isEditing ? `Updated b/${saved.slug}` : `Created b/${saved.slug}`);
      }
    } catch {
      setFormError("Failed to save shortcut. Please try again.");
    } finally {
      modalSubmit.disabled = false;
    }
  });

  modalClose.addEventListener("click", closeModal);
  modalCancel.addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  // ---- Manage Sync Mode & Batch Actions ----

  function setManageSyncMode(active) {
    manageSyncMode = Boolean(active);
    pageEl.classList.toggle("is-manage-sync", manageSyncMode);
    menuManageSyncLabel.textContent = manageSyncMode ? "Exit manage sync" : "Manage sync";
    if (!manageSyncMode) {
      selectedSlugs.clear();
      lastCheckedSlug = null;
    }
    render();
  }

  function handleRowSelection(slug, isChecked, isShiftKey) {
    const filtered = getFilteredShortcuts();
    if (isShiftKey && lastCheckedSlug && lastCheckedSlug !== slug) {
      const slugs = filtered.map((s) => s.slug);
      const start = slugs.indexOf(lastCheckedSlug);
      const end = slugs.indexOf(slug);
      if (start !== -1 && end !== -1) {
        const [from, to] = start < end ? [start, end] : [end, start];
        for (let i = from; i <= to; i += 1) {
          if (isChecked) selectedSlugs.add(slugs[i]);
          else selectedSlugs.delete(slugs[i]);
        }
      }
    } else if (isChecked) {
      selectedSlugs.add(slug);
    } else {
      selectedSlugs.delete(slug);
    }

    lastCheckedSlug = slug;
    render();
  }

  selectAllCheckbox.addEventListener("change", () => {
    const filtered = getFilteredShortcuts();
    if (selectAllCheckbox.checked) {
      for (const item of filtered) selectedSlugs.add(item.slug);
    } else {
      for (const item of filtered) selectedSlugs.delete(item.slug);
    }
    lastCheckedSlug = null;
    render();
  });

  btnBatchClear.addEventListener("click", () => {
    selectedSlugs.clear();
    lastCheckedSlug = null;
    render();
  });

  btnExitSync.addEventListener("click", () => {
    setManageSyncMode(false);
  });

  btnMoveSync.addEventListener("click", async () => {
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
      const res = await Storage.promoteToSync(localTargets);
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

  btnMoveLocal.addEventListener("click", async () => {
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
      const res = await Storage.demoteToLocal(syncedTargets);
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

  // ---- Menu, Import / Export, Filters & Global Events ----

  function openMenu() {
    menuPopover.classList.add("is-open");
    btnMenu.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    menuPopover.classList.remove("is-open");
    btnMenu.setAttribute("aria-expanded", "false");
  }

  btnMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menuPopover.classList.contains("is-open")) closeMenu();
    else openMenu();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".menu-anchor")) closeMenu();
  });

  menuManageSync.addEventListener("click", () => {
    closeMenu();
    setManageSyncMode(!manageSyncMode);
  });

  menuExport.addEventListener("click", () => {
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
    showToast(`Exported ${cleanExport.length} ${cleanExport.length === 1 ? "shortcut" : "shortcuts"}`);
  });

  menuImport.addEventListener("click", () => {
    closeMenu();
    importFile.click();
  });

  importFile.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const extracted = parseImportedJson(parsed);
      if (!extracted.length) throw new Error("No valid shortcuts found");

      const { importedCount, localOnlyImported } = await Storage.importShortcuts(extracted);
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

  for (const btn of filterBtns) {
    btn.addEventListener("click", () => {
      const next = btn.dataset.filter || "all";
      if (next === activeFilter) return;
      activeFilter = next;
      filterSegmented.setAttribute("data-filter", activeFilter);
      for (const b of filterBtns) {
        b.setAttribute("aria-selected", String(b.dataset.filter === activeFilter));
      }
      lastCheckedSlug = null;
      render();
    });
  }

  btnCreate.addEventListener("click", () => openModal(null));
  btnTheme.addEventListener("click", toggleTheme);
  searchInput.addEventListener("input", render);

  document.addEventListener("keydown", (e) => {
    const target = e.target;
    const isTyping =
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable);

    if (e.key === "Escape") {
      if (modalBackdrop.classList.contains("is-open")) {
        e.preventDefault();
        closeModal();
        return;
      }
      if (menuPopover.classList.contains("is-open")) {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (document.activeElement === searchInput && searchInput.value) {
        e.preventDefault();
        searchInput.value = "";
        render();
        return;
      }
      if (manageSyncMode) {
        e.preventDefault();
        setManageSyncMode(false);
        return;
      }
      return;
    }

    if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === "/") {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  });

  // Live-sync shortcuts edited from overlay or another synced Chrome device
  Storage.onChanged(loadShortcuts);

  // Live-sync theme changes across overlay, options, and notfound pages
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes[THEME_KEY]) {
      applyTheme(changes[THEME_KEY].newValue || "dark");
    }
  });

  // Boot
  initTheme();
  loadShortcuts();
})();
