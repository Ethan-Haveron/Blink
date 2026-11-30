(() => {
  const storage = globalThis.BlinkStorage;
  if (!storage) {
    console.error("[Blink] BlinkStorage is not loaded.");
    return;
  }

  const { normalizeSlug, normalizeUrl, getBaseUrl, hasPlaceholder } = storage;
  const UNDO_MS = 3000;
  const THEME_KEY = "blinkTheme";
  const PLACEHOLDER_SPLIT_RE = /(\{[a-zA-Z0-9_-]+\})/g;

  // DOM references
  const headerLocalPill = document.getElementById("headerLocalPill");
  const searchInput = document.getElementById("searchInput");
  const createBtn = document.getElementById("createBtn");
  const themeToggleBtn = document.getElementById("themeToggleBtn");
  const themeIconSun = document.getElementById("themeIconSun");
  const themeIconMoon = document.getElementById("themeIconMoon");
  const menuBtn = document.getElementById("menuBtn");
  const menuDropdown = document.getElementById("menuDropdown");
  const manageSyncBtn = document.getElementById("manageSyncBtn");
  const importBtn = document.getElementById("importBtn");
  const exportBtn = document.getElementById("exportBtn");
  const importFile = document.getElementById("importFile");

  const filterPills = Array.from(document.querySelectorAll(".filter-pill"));
  const countAllEl = document.getElementById("countAll");
  const countSyncedEl = document.getElementById("countSynced");
  const countLocalEl = document.getElementById("countLocal");
  const manageControls = document.getElementById("manageControls");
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
  const quotaFill = document.getElementById("quotaFill");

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

  // State
  let shortcuts = [];
  let currentTheme = "dark";
  let editingOriginalSlug = null;
  let lastFocusedEl = null;
  let pendingUndo = null;
  let toastTimer = null;

  let manageMode = false;
  let syncFilter = "all"; // "all" | "synced" | "local"
  const selectedSlugs = new Set();
  let lastCheckedSlug = null;
  let batchBusy = false;

  // Theme management
  function applyTheme(theme) {
    currentTheme = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", currentTheme);
    if (themeIconSun) themeIconSun.toggleAttribute("hidden", currentTheme === "light");
    if (themeIconMoon) themeIconMoon.toggleAttribute("hidden", currentTheme === "dark");
    if (themeToggleBtn) {
      const nextLabel = currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme";
      themeToggleBtn.title = nextLabel;
      themeToggleBtn.setAttribute("aria-label", nextLabel);
    }
  }

  async function initTheme() {
    applyTheme("dark");
    try {
      const data = await chrome.storage.local.get(THEME_KEY);
      if (data && (data[THEME_KEY] === "light" || data[THEME_KEY] === "dark")) {
        applyTheme(data[THEME_KEY]);
      }
    } catch {
      // Keep default dark theme
    }
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", async () => {
      const next = currentTheme === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        await chrome.storage.local.set({ [THEME_KEY]: next });
      } catch {
        // Ignore storage write error
      }
    });
  }

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes[THEME_KEY]) {
        const next = changes[THEME_KEY].newValue;
        if (next === "light" || next === "dark") {
          applyTheme(next);
        }
      }
    });
  }

  // SVG icon builders
  function makeSvg(paths, size = 15) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = paths;
    return svg;
  }

  function createCopySvg() {
    return makeSvg(
      '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>' +
      '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>'
    );
  }

  function createCheckSvg() {
    return makeSvg('<polyline points="20 6 9 17 4 12"></polyline>');
  }

  function createPencilSvg() {
    return makeSvg('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>');
  }

  function createTrashSvg() {
    return makeSvg(
      '<path d="M3 6h18"></path>' +
      '<path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>' +
      '<path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>'
    );
  }

  function getLetterInitial(url, slug) {
    try {
      const parsed = new URL(getBaseUrl(url));
      const host = parsed.hostname.replace(/^www\./i, "");
      if (host && /[a-z0-9]/i.test(host[0])) return host[0].toUpperCase();
    } catch {
      // Fall back to slug
    }
    return (slug && slug[0] ? slug[0] : "B").toUpperCase();
  }

  function formatDisplayUrl(url) {
    return String(url || "")
      .replace(/^https?:\/\//i, "")
      .replace(/\/$/, "");
  }

  function renderDestination(container, url) {
    const clean = formatDisplayUrl(url);
    const parts = clean.split(PLACEHOLDER_SPLIT_RE);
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

  function showToast(message, { undoAction = null, duration = 2200 } = {}) {
    clearTimeout(toastTimer);
    pendingUndo = undoAction;

    toastText.textContent = message;
    toastUndo.hidden = !undoAction;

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
      // Background worker also listens to BlinkStorage.onChanged
    }
  }

  // Filtering, stats, and rendering
  function getFilteredShortcuts() {
    const query = searchInput.value.trim().toLowerCase();
    return shortcuts
      .filter((s) => {
        if (syncFilter === "synced" && s.synced === false) return false;
        if (syncFilter === "local" && s.synced !== false) return false;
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

    if (countAllEl) countAllEl.textContent = String(total);
    if (countSyncedEl) countSyncedEl.textContent = String(syncedCount);
    if (countLocalEl) countLocalEl.textContent = String(localCount);

    if (headerLocalPill) {
      headerLocalPill.hidden = localCount === 0;
      headerLocalPill.textContent = `${localCount} local`;
    }
  }

  async function updateSyncFooter() {
    try {
      const stats = await storage.getSyncStats();
      const kbUsed = (stats.bytesInUse / 1024).toFixed(1);
      const kbQuota = Math.round(stats.quotaBytes / 1024);
      const pct = stats.quotaBytes > 0
        ? Math.min(100, Math.max(0, (stats.bytesInUse / stats.quotaBytes) * 100))
        : 0;

      if (syncDot) syncDot.classList.toggle("warn", stats.isFull || stats.overflowCount > 0);

      if (syncText) {
        if (stats.overflowCount > 0) {
          syncText.textContent = `${stats.syncedCount} / ${stats.maxSyncItems} synced · ${stats.overflowCount} local`;
        } else {
          syncText.textContent = `${stats.syncedCount} / ${stats.maxSyncItems} synced across Chrome`;
        }
      }

      if (syncBytes) syncBytes.textContent = `${kbUsed} KB / ${kbQuota} KB`;
      if (quotaFill) {
        quotaFill.style.width = `${pct.toFixed(1)}%`;
        quotaFill.classList.toggle("warn", pct >= 85 || stats.isFull);
      }

      if (syncFooter) syncFooter.hidden = false;

      if (syncSlotsLabel) {
        const slotsLeft = Math.max(0, stats.maxSyncItems - stats.syncedCount);
        syncSlotsLabel.textContent = `${stats.syncedCount}/${stats.maxSyncItems} synced (${slotsLeft} left)`;
        syncSlotsLabel.classList.toggle("warn", slotsLeft === 0 || stats.isFull);
      }
    } catch {
      if (syncFooter) syncFooter.hidden = true;
    }
  }

  function updateSelectionUI(visibleItems) {
    if (!manageMode) {
      batchBar.classList.remove("open");
      document.body.classList.remove("has-batch-bar");
      return;
    }

    const visibleCount = visibleItems.length;
    const selectedVisible = visibleItems.filter((s) => selectedSlugs.has(s.slug)).length;
    selectAllCheckbox.disabled = visibleCount === 0;
    selectAllCheckbox.checked = visibleCount > 0 && selectedVisible === visibleCount;
    selectAllCheckbox.indeterminate = selectedVisible > 0 && selectedVisible < visibleCount;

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
    }
    if (manageControls) manageControls.classList.toggle("open", manageMode);
    if (tableCard) tableCard.classList.toggle("manage-mode", manageMode);
    if (headTrailing) headTrailing.textContent = manageMode ? "Status" : "Actions";
    if (manageSyncBtn) {
      manageSyncBtn.textContent = manageMode ? "Exit manage sync" : "Manage sync…";
    }
    render();
  }

  async function loadShortcuts() {
    try {
      shortcuts = await storage.getShortcuts();
    } catch (err) {
      console.error("[Blink] Failed to load shortcuts:", err);
      shortcuts = [];
    }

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
      } else if (syncFilter === "local") {
        p.textContent = "No local-only shortcuts. All of your shortcuts are synced across Chrome.";
      } else if (syncFilter === "synced") {
        p.textContent = "No synced shortcuts right now.";
      } else {
        p.textContent = "No shortcuts yet. Create your first b/ link to get started.";
      }
      empty.appendChild(p);

      if (!query && syncFilter === "all" && !manageMode) {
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
      const isLocal = item.synced === false;
      const isDynamic = typeof hasPlaceholder === "function"
        ? hasPlaceholder(item.url)
        : /\{[a-zA-Z0-9_-]+\}/.test(item.url);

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

      // Checkbox column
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

      const tile = document.createElement("div");
      tile.className = "letter-tile";
      tile.setAttribute("aria-hidden", "true");
      tile.textContent = getLetterInitial(item.url, item.slug);

      const slugText = document.createElement("div");
      slugText.className = "slug-text";
      const prefix = document.createElement("span");
      prefix.className = "prefix";
      prefix.textContent = "b/";
      slugText.append(prefix, document.createTextNode(item.slug));

      colShortcut.append(tile, slugText);

      if (isLocal || isDynamic) {
        const badgeRow = document.createElement("div");
        badgeRow.className = "badge-row";

        if (isLocal) {
          const localBadge = document.createElement("span");
          localBadge.className = "local-badge";
          localBadge.textContent = "local";
          localBadge.title = "Stored locally on this device";
          badgeRow.appendChild(localBadge);
        }

        if (isDynamic) {
          const dynBadge = document.createElement("span");
          dynBadge.className = "dyn-badge";
          dynBadge.textContent = "dyn";
          dynBadge.title = "Dynamic shortcut with placeholders";
          badgeRow.appendChild(dynBadge);
        }

        colShortcut.appendChild(badgeRow);
      }

      // Destination column
      const colDest = document.createElement("div");
      colDest.className = "col-destination";
      colDest.title = item.url;
      renderDestination(colDest, item.url);

      // Actions / Status column
      const colActions = document.createElement("div");
      colActions.className = "col-actions";

      if (manageMode) {
        const pill = document.createElement("span");
        pill.className = `status-pill ${isLocal ? "local" : "synced"}`;
        const dot = document.createElement("span");
        dot.className = "status-pill-dot";
        pill.append(dot, document.createTextNode(isLocal ? "Local" : "Synced"));
        colActions.appendChild(pill);
      } else {
        const copyBtn = document.createElement("button");
        copyBtn.className = "row-btn";
        copyBtn.type = "button";
        copyBtn.title = `Copy b/${item.slug}`;
        copyBtn.setAttribute("aria-label", `Copy b/${item.slug}`);
        copyBtn.appendChild(createCopySvg());
        copyBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(`b/${item.slug}`);
            copyBtn.classList.add("copied");
            copyBtn.replaceChildren(createCheckSvg());
            showToast(`Copied b/${item.slug}`);
            setTimeout(() => {
              copyBtn.classList.remove("copied");
              copyBtn.replaceChildren(createCopySvg());
            }, 1400);
          } catch {
            showToast("Could not copy to clipboard");
          }
        });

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
          await storage.deleteShortcut(deletedItem.slug);
          await notifyRulesSync();
          await loadShortcuts();

          showToast(`Deleted b/${deletedItem.slug}`, {
            duration: UNDO_MS,
            undoAction: async () => {
              await storage.saveShortcut(deletedItem.slug, deletedItem.url, {
                createdAt: deletedItem.createdAt,
                preferLocal: deletedItem.synced === false
              });
              await notifyRulesSync();
              await loadShortcuts();
              showToast(`Restored b/${deletedItem.slug}`);
            }
          });
        });

        colActions.append(copyBtn, editBtn, deleteBtn);
      }

      row.append(colCheck, colShortcut, colDest, colActions);
      tableBody.appendChild(row);
    }

    updateSelectionUI(filtered);
  }

  // Modal controls
  function openModal(item = null) {
    lastFocusedEl = document.activeElement;
    editingOriginalSlug = item ? item.slug : null;
    modalTitle.textContent = item ? `Edit b/${item.slug}` : "Create shortcut";
    modalSubmit.textContent = item ? "Save changes" : "Create shortcut";
    modalSlug.value = item ? item.slug : "";
    modalUrl.value = item ? item.url : "";

    modalBackdrop.inert = false;
    modalBackdrop.classList.add("open");
    setTimeout(() => modalSlug.focus(), 10);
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
      return;
    }

    if (
      e.key === "/" &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !modalBackdrop.classList.contains("open") &&
      document.activeElement !== searchInput &&
      !/^(INPUT|TEXTAREA|SELECT)$/i.test(document.activeElement?.tagName || "")
    ) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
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

    const res = await storage.saveShortcut(slug, url, { oldSlug });
    await notifyRulesSync();
    await loadShortcuts();

    if (res && !res.synced && !wasAlreadyLocal) {
      showToast(`Saved b/${slug} locally (Chrome Sync full)`);
    } else {
      showToast(wasEditing ? `Updated b/${slug}` : `Created b/${slug}`);
    }
  });

  // Kebab menu & Manage Sync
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
    if (!menuDropdown.contains(e.target) && !menuBtn.contains(e.target)) {
      closeMenu();
    }
  });

  manageSyncBtn.addEventListener("click", () => {
    closeMenu();
    setManageMode(!manageMode);
  });

  doneManageBtn.addEventListener("click", () => setManageMode(false));

  // Filter pills
  for (const pill of filterPills) {
    pill.addEventListener("click", () => {
      syncFilter = pill.dataset.filter || "all";
      for (const p of filterPills) {
        const isActive = p === pill;
        p.classList.toggle("active", isActive);
        p.setAttribute("aria-selected", String(isActive));
      }
      lastCheckedSlug = null;
      render();
    });
  }

  // Batch sync selection & actions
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
      const res = await storage.promoteToSync(localTargets);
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
      const res = await storage.demoteToLocal(syncedTargets);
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

  // Import / Export JSON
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

      const { importedCount, localOnlyImported } = await storage.importShortcuts(extracted);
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

  // Live-sync across surfaces and devices
  storage.onChanged(loadShortcuts);

  initTheme();
  loadShortcuts();
})();
