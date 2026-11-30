(() => {
  const HOST_ID = "blink-overlay-host";
  const THEME_KEY = "blinkTheme";
  const PLACEHOLDER_RE = /\{[a-zA-Z0-9_-]+\}/;

  // Toggle off if already mounted on this page
  const existingHost = document.getElementById(HOST_ID);
  if (existingHost) {
    if (typeof existingHost.__blinkDestroy === "function") {
      existingHost.__blinkDestroy();
    } else {
      existingHost.remove();
    }
    return;
  }

  // ---- Pure Helpers ----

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
    return `https://${trimmed}`;
  }

  function getBaseUrl(rawUrl) {
    const url = normalizeUrl(rawUrl);
    if (!PLACEHOLDER_RE.test(url)) return url;
    try {
      const idx = url.search(PLACEHOLDER_RE);
      const before = url.slice(0, idx);
      const parsed = new URL(before.endsWith("/") ? before : before.replace(/[^/]*$/, ""));
      return parsed.href;
    } catch {
      try {
        return new URL(url.replace(/\{[^}]+\}/g, "x")).origin;
      } catch {
        return url;
      }
    }
  }

  function formatDisplayUrl(rawUrl) {
    return String(rawUrl || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  }

  function getMonogram(item) {
    const clean = String(item.slug || "").replace(/[^a-zA-Z0-9]/g, "");
    if (clean) return clean[0].toUpperCase();
    try {
      const host = new URL(normalizeUrl(item.url)).hostname.replace(/^www\./, "");
      return (host[0] || "B").toUpperCase();
    } catch {
      return "B";
    }
  }

  function suggestSlugFromUrl(href) {
    try {
      const u = new URL(href);
      const hostParts = u.hostname.replace(/^www\./, "").split(".");
      const root = hostParts.length >= 2 ? hostParts[hostParts.length - 2] : hostParts[0];
      return normalizeSlug(root || "");
    } catch {
      return "";
    }
  }

  function sendMsg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(res || { ok: false, error: "No response" });
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || "Messaging error" });
      }
    });
  }

  // ---- Icons ----

  const ICONS = {
    manage: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/></svg>`,
    close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
    search: `<svg class="blink-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    edit: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z"/></svg>`
  };

  // ---- Mount Shadow DOM ----

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.visibility = "hidden";
  const shadow = host.attachShadow({ mode: "open" });

  const linkEl = document.createElement("link");
  linkEl.rel = "stylesheet";
  linkEl.href = chrome.runtime.getURL("overlay.css");

  const revealHost = () => {
    host.style.visibility = "visible";
  };
  linkEl.addEventListener("load", revealHost, { once: true });
  linkEl.addEventListener("error", revealHost, { once: true });
  setTimeout(revealHost, 120);

  shadow.appendChild(linkEl);

  const pageHost = (() => {
    try {
      return window.location.hostname.replace(/^www\./, "") || "this tab";
    } catch {
      return "this tab";
    }
  })();

  const root = document.createElement("div");
  root.id = "blink-root";
  root.dataset.theme = "dark";
  root.innerHTML = `
    <header class="blink-header" id="blink-drag-handle">
      <div class="blink-brand">
        <span class="blink-logo" aria-hidden="true">b<span class="blink-logo-slash">/</span></span>
        <div class="blink-brand-text">
          <div class="blink-title-row">
            <span class="blink-title">Blink</span>
            <span class="blink-status-pill" id="blink-status-pill">
              <span class="blink-status-dot"></span>
              <span id="blink-status-text">Synced</span>
            </span>
          </div>
          <span class="blink-subtitle" id="blink-subtitle"></span>
        </div>
      </div>
      <div class="blink-header-actions">
        <button type="button" class="blink-icon-btn" id="blink-btn-options" title="Manage shortcuts" aria-label="Manage shortcuts">
          ${ICONS.manage}
        </button>
        <button type="button" class="blink-icon-btn" id="blink-btn-theme" title="Toggle theme" aria-label="Toggle theme">
          ${ICONS.sun}
        </button>
        <button type="button" class="blink-icon-btn" id="blink-btn-close" title="Close (Esc)" aria-label="Close">
          ${ICONS.close}
        </button>
      </div>
    </header>

    <div class="blink-nav-wrap">
      <div class="blink-segmented" id="blink-segmented" data-active="list" role="tablist">
        <span class="blink-seg-thumb" aria-hidden="true"></span>
        <button type="button" class="blink-seg-btn" id="blink-tab-list" role="tab" aria-selected="true" data-tab="list">
          Shortcuts <span class="blink-seg-count" id="blink-total-count">0</span>
        </button>
        <button type="button" class="blink-seg-btn" id="blink-tab-create" role="tab" aria-selected="false" data-tab="create">
          <span id="blink-tab-create-label">Create</span>
        </button>
      </div>
    </div>

    <div class="blink-body">
      <section class="blink-pane is-active" id="blink-pane-list" role="tabpanel">
        <div class="blink-search-bar">
          <div class="blink-search-wrap" id="blink-search-wrap">
            ${ICONS.search}
            <input
              type="text"
              class="blink-search-input"
              id="blink-search"
              placeholder="Search shortcuts or URLs…"
              autocomplete="off"
              spellcheck="false"
            />
            <span class="blink-search-kbd" aria-hidden="true">/</span>
            <button type="button" class="blink-search-clear" id="blink-search-clear" aria-label="Clear search">
              ${ICONS.close}
            </button>
          </div>
          <div class="blink-filters" id="blink-filters" role="group" aria-label="Filter shortcuts">
            <button type="button" class="blink-chip is-active" data-filter="all">
              All <span class="blink-chip-count" id="blink-count-all">0</span>
            </button>
            <button type="button" class="blink-chip" data-filter="synced">
              Synced <span class="blink-chip-count" id="blink-count-synced">0</span>
            </button>
            <button type="button" class="blink-chip" data-filter="local">
              Local <span class="blink-chip-count" id="blink-count-local">0</span>
            </button>
          </div>
        </div>
        <div class="blink-list" id="blink-list" role="list"></div>
      </section>

      <section class="blink-pane" id="blink-pane-create" role="tabpanel">
        <form class="blink-form" id="blink-form" novalidate>
          <div class="blink-edit-banner" id="blink-edit-banner">
            <span>Editing <strong id="blink-edit-slug"></strong></span>
            <button type="button" class="blink-link-btn" id="blink-edit-reset">New instead</button>
          </div>

          <div class="blink-field">
            <div class="blink-field-header">
              <label class="blink-label" for="blink-input-slug">Shortcut</label>
            </div>
            <div class="blink-slug-box">
              <span class="blink-slug-addon">b/</span>
              <input
                type="text"
                class="blink-input"
                id="blink-input-slug"
                placeholder="docs or gh/{repo}"
                autocomplete="off"
                spellcheck="false"
                required
              />
            </div>
            <p class="blink-hint">Use <code>{param}</code> for dynamic paths like <code>b/gh/{repo}</code>.</p>
          </div>

          <div class="blink-field">
            <div class="blink-field-header">
              <label class="blink-label" for="blink-input-url">Destination URL</label>
              <button type="button" class="blink-link-btn" id="blink-use-tab">Use current tab</button>
            </div>
            <input
              type="text"
              class="blink-input"
              id="blink-input-url"
              placeholder="https://example.com/{param}"
              autocomplete="off"
              spellcheck="false"
              required
            />
          </div>

          <div class="blink-form-error" id="blink-form-error" role="alert"></div>

          <div class="blink-form-actions">
            <button type="button" class="blink-btn blink-btn-ghost" id="blink-btn-cancel">Cancel</button>
            <button type="submit" class="blink-btn blink-btn-primary" id="blink-btn-save">Create shortcut</button>
          </div>
        </form>
      </section>
    </div>

    <div class="blink-toast" id="blink-toast" role="status" aria-live="polite">
      <div class="blink-toast-row">
        <span class="blink-toast-msg" id="blink-toast-msg"></span>
        <button type="button" class="blink-toast-undo" id="blink-toast-undo">Undo</button>
      </div>
      <div class="blink-toast-bar" id="blink-toast-bar"></div>
    </div>

    <footer class="blink-footer">
      <div class="blink-hints">
        <span class="blink-hint-item"><kbd class="blink-kbd">1</kbd> List</span>
        <span class="blink-hint-item"><kbd class="blink-kbd">2</kbd> Create</span>
        <span class="blink-hint-item"><kbd class="blink-kbd">Esc</kbd> Close</span>
      </div>
      <button type="button" class="blink-footer-link" id="blink-footer-options">All options ↗</button>
    </footer>
  `;

  shadow.appendChild(root);
  document.documentElement.appendChild(host);

  const $ = (id) => shadow.getElementById(id);

  const el = {
    dragHandle: $("blink-drag-handle"),
    subtitle: $("blink-subtitle"),
    statusPill: $("blink-status-pill"),
    statusText: $("blink-status-text"),
    btnOptions: $("blink-btn-options"),
    btnTheme: $("blink-btn-theme"),
    btnClose: $("blink-btn-close"),
    segmented: $("blink-segmented"),
    tabList: $("blink-tab-list"),
    tabCreate: $("blink-tab-create"),
    tabCreateLabel: $("blink-tab-create-label"),
    totalCount: $("blink-total-count"),
    paneList: $("blink-pane-list"),
    paneCreate: $("blink-pane-create"),
    searchWrap: $("blink-search-wrap"),
    search: $("blink-search"),
    searchClear: $("blink-search-clear"),
    filters: $("blink-filters"),
    countAll: $("blink-count-all"),
    countSynced: $("blink-count-synced"),
    countLocal: $("blink-count-local"),
    list: $("blink-list"),
    form: $("blink-form"),
    editBanner: $("blink-edit-banner"),
    editSlug: $("blink-edit-slug"),
    editReset: $("blink-edit-reset"),
    inputSlug: $("blink-input-slug"),
    inputUrl: $("blink-input-url"),
    useTab: $("blink-use-tab"),
    formError: $("blink-form-error"),
    btnCancel: $("blink-btn-cancel"),
    btnSave: $("blink-btn-save"),
    toast: $("blink-toast"),
    toastMsg: $("blink-toast-msg"),
    toastUndo: $("blink-toast-undo"),
    footerOptions: $("blink-footer-options")
  };

  el.subtitle.textContent = pageHost;

  // ---- State ----

  const state = {
    shortcuts: [],
    stats: null,
    activeTab: "list",
    filter: "all",
    query: "",
    editingSlug: null,
    theme: "dark",
    busy: false,
    destroyed: false
  };

  let toastTimer = null;
  let pendingUndo = null;

  // ---- Theme ----

  function applyTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    state.theme = next;
    root.dataset.theme = next;
    el.btnTheme.innerHTML = next === "dark" ? ICONS.sun : ICONS.moon;
    el.btnTheme.title = next === "dark" ? "Switch to light mode" : "Switch to dark mode";
  }

  function loadTheme() {
    try {
      chrome.storage.local.get(THEME_KEY, (data) => {
        if (chrome.runtime.lastError || state.destroyed) return;
        applyTheme(data?.[THEME_KEY] || "dark");
      });
    } catch {
      applyTheme("dark");
    }
  }

  function toggleTheme() {
    const next = state.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      chrome.storage.local.set({ [THEME_KEY]: next });
    } catch {
      // Ignore storage write errors on detached extension context
    }
  }

  // ---- Toast ----

  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndo = null;
    el.toast.classList.remove("is-visible", "has-undo", "is-countdown");
  }

  function showToast(message, { undo = null, duration = 2400 } = {}) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    pendingUndo = undo;
    el.toastMsg.textContent = message;
    el.toast.style.setProperty("--toast-duration", `${duration}ms`);
    el.toast.classList.remove("is-countdown");
    el.toast.classList.toggle("has-undo", Boolean(undo));
    el.toast.classList.add("is-visible");

    // Force animation restart for the countdown progress bar
    void el.toast.offsetWidth;
    if (undo) {
      el.toast.classList.add("is-countdown");
    }

    toastTimer = setTimeout(() => {
      hideToast();
    }, duration);
  }

  // ---- Tabs & Form ----

  function setFormError(msg) {
    el.formError.textContent = msg || "";
    el.formError.classList.toggle("is-visible", Boolean(msg));
  }

  function resetForm({ prefillCurrentTab = false } = {}) {
    state.editingSlug = null;
    el.editBanner.classList.remove("is-visible");
    el.editSlug.textContent = "";
    el.tabCreateLabel.textContent = "Create";
    el.btnSave.textContent = "Create shortcut";
    setFormError("");

    if (prefillCurrentTab) {
      el.inputUrl.value = window.location.href;
      el.inputSlug.value = suggestSlugFromUrl(window.location.href);
    } else {
      el.inputSlug.value = "";
      el.inputUrl.value = "";
    }
  }

  function setActiveTab(tab, { focus = true, keepEdit = false } = {}) {
    const next = tab === "create" ? "create" : "list";
    state.activeTab = next;
    el.segmented.dataset.active = next;
    el.tabList.setAttribute("aria-selected", String(next === "list"));
    el.tabCreate.setAttribute("aria-selected", String(next === "create"));
    el.paneList.classList.toggle("is-active", next === "list");
    el.paneCreate.classList.toggle("is-active", next === "create");

    if (next === "list" && !keepEdit && state.editingSlug) {
      resetForm();
    }

    if (focus) {
      requestAnimationFrame(() => {
        if (next === "list") {
          el.search.focus();
        } else {
          el.inputSlug.focus();
          el.inputSlug.select();
        }
      });
    }
  }

  function startEdit(item) {
    state.editingSlug = item.slug;
    el.editSlug.textContent = `b/${item.slug}`;
    el.editBanner.classList.add("is-visible");
    el.tabCreateLabel.textContent = "Edit";
    el.btnSave.textContent = "Save changes";
    el.inputSlug.value = item.slug;
    el.inputUrl.value = item.url;
    setFormError("");
    setActiveTab("create", { focus: true, keepEdit: true });
  }

  // ---- Filtering & Rendering ----

  function getFilteredShortcuts() {
    const q = state.query.trim().toLowerCase().replace(/^b\//, "");
    return state.shortcuts
      .filter((item) => {
        if (state.filter === "synced" && item.synced === false) return false;
        if (state.filter === "local" && item.synced !== false) return false;
        if (!q) return true;
        return (
          item.slug.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }

  function updateStatusAndCounts() {
    const total = state.shortcuts.length;
    const localCount = state.shortcuts.filter((s) => s.synced === false).length;
    const syncedCount = total - localCount;

    el.totalCount.textContent = String(total);
    el.countAll.textContent = String(total);
    el.countSynced.textContent = String(syncedCount);
    el.countLocal.textContent = String(localCount);

    if (state.stats?.isFull) {
      el.statusPill.classList.add("is-warn");
      el.statusText.textContent = "Sync full";
    } else if (localCount > 0) {
      el.statusPill.classList.remove("is-warn");
      el.statusText.textContent = `${syncedCount} synced`;
    } else {
      el.statusPill.classList.remove("is-warn");
      el.statusText.textContent = "Synced";
    }
  }

  function createRowButton(label, iconSvg, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className ? `blink-row-btn ${className}` : "blink-row-btn";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = iconSvg;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick(e);
    });
    return btn;
  }

  function renderList() {
    updateStatusAndCounts();
    const filtered = getFilteredShortcuts();
    el.list.innerHTML = "";

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "blink-empty";

      const title = document.createElement("div");
      title.className = "blink-empty-title";
      const sub = document.createElement("div");
      sub.className = "blink-empty-sub";

      if (state.query.trim()) {
        title.textContent = `No match for "${state.query.trim()}"`;
        sub.textContent = "Create a new b/ shortcut for this slug or clear your search.";
        const cta = document.createElement("button");
        cta.type = "button";
        cta.className = "blink-empty-cta";
        const candidate = normalizeSlug(state.query);
        cta.textContent = candidate ? `Create b/${candidate}` : "Create shortcut";
        cta.addEventListener("click", () => {
          resetForm({ prefillCurrentTab: true });
          if (candidate) el.inputSlug.value = candidate;
          setActiveTab("create", { focus: true });
        });
        empty.append(title, sub, cta);
      } else if (state.filter === "local") {
        title.textContent = "No local-only shortcuts";
        sub.textContent = "All of your shortcuts are synced across Chrome.";
        empty.append(title, sub);
      } else {
        title.textContent = "No shortcuts yet";
        sub.textContent = "Create your first b/ shortcut to jump straight to any URL.";
        const cta = document.createElement("button");
        cta.type = "button";
        cta.className = "blink-empty-cta";
        cta.textContent = "Create shortcut";
        cta.addEventListener("click", () => {
          resetForm({ prefillCurrentTab: true });
          setActiveTab("create", { focus: true });
        });
        empty.append(title, sub, cta);
      }

      el.list.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of filtered) {
      const row = document.createElement("div");
      row.className = "blink-row";
      row.setAttribute("role", "listitem");
      row.tabIndex = 0;

      const tile = document.createElement("span");
      tile.className = "blink-row-tile";
      tile.textContent = getMonogram(item);

      const main = document.createElement("div");
      main.className = "blink-row-main";

      const top = document.createElement("div");
      top.className = "blink-row-top";

      const slugEl = document.createElement("span");
      slugEl.className = "blink-slug";
      const prefix = document.createElement("span");
      prefix.className = "blink-slug-prefix";
      prefix.textContent = "b/";
      slugEl.append(prefix, document.createTextNode(item.slug));
      top.appendChild(slugEl);

      if (PLACEHOLDER_RE.test(item.slug) || PLACEHOLDER_RE.test(item.url)) {
        const dynBadge = document.createElement("span");
        dynBadge.className = "blink-badge blink-badge-dyn";
        dynBadge.textContent = "dyn";
        top.appendChild(dynBadge);
      }

      if (item.synced === false) {
        const localBadge = document.createElement("span");
        localBadge.className = "blink-badge blink-badge-local";
        localBadge.textContent = "local";
        top.appendChild(localBadge);
      }

      const urlEl = document.createElement("div");
      urlEl.className = "blink-url";
      urlEl.textContent = formatDisplayUrl(item.url);
      urlEl.title = item.url;

      main.append(top, urlEl);

      const actions = document.createElement("div");
      actions.className = "blink-row-actions";

      const copyBtn = createRowButton("Copy b/ link", ICONS.copy, "", async () => {
        const text = `http://b/${item.slug}`;
        try {
          await navigator.clipboard.writeText(text);
          showToast(`Copied b/${item.slug}`);
        } catch {
          showToast(`b/${item.slug}`);
        }
      });

      const editBtn = createRowButton("Edit shortcut", ICONS.edit, "", () => {
        startEdit(item);
      });

      const delBtn = createRowButton("Delete shortcut", ICONS.trash, "is-danger", () => {
        handleDelete(item);
      });

      actions.append(copyBtn, editBtn, delBtn);
      row.append(tile, main, actions);

      const openTarget = (newTab) => {
        const target = getBaseUrl(item.url);
        sendMsg({ type: "OPEN_URL", url: target, newTab }).then((res) => {
          if (res?.ok && !newTab) {
            destroy();
          }
        });
      };

      row.addEventListener("click", (e) => {
        openTarget(Boolean(e.metaKey || e.ctrlKey));
      });

      row.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          openTarget(true);
        }
      });

      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          openTarget(Boolean(e.metaKey || e.ctrlKey));
        }
      });

      frag.appendChild(row);
    }

    el.list.appendChild(frag);
  }

  // ---- Data Operations (via background.js) ----

  async function refreshShortcuts() {
    const res = await sendMsg({ type: "GET_SHORTCUTS" });
    if (state.destroyed) return;
    if (res?.ok) {
      state.shortcuts = Array.isArray(res.shortcuts) ? res.shortcuts : [];
      state.stats = res.stats || null;
      renderList();
    }
  }

  async function handleDelete(item) {
    const snapshot = { ...item };
    const res = await sendMsg({ type: "DELETE_SHORTCUT", slug: snapshot.slug });
    if (state.destroyed) return;

    if (!res?.ok) {
      showToast(res?.error || "Could not delete shortcut");
      return;
    }

    state.shortcuts = Array.isArray(res.shortcuts) ? res.shortcuts : state.shortcuts.filter((s) => s.slug !== snapshot.slug);
    state.stats = res.stats || state.stats;
    renderList();

    showToast(`Deleted b/${snapshot.slug}`, {
      duration: 3000,
      undo: async () => {
        const restored = await sendMsg({
          type: "SAVE_SHORTCUT",
          slug: snapshot.slug,
          url: snapshot.url,
          createdAt: snapshot.createdAt || Date.now(),
          preferLocal: snapshot.synced === false
        });
        if (!state.destroyed && restored?.ok) {
          state.shortcuts = Array.isArray(restored.shortcuts) ? restored.shortcuts : state.shortcuts;
          state.stats = restored.stats || state.stats;
          renderList();
          showToast(`Restored b/${snapshot.slug}`);
        }
      }
    });
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (state.busy) return;

    const slug = normalizeSlug(el.inputSlug.value);
    const url = normalizeUrl(el.inputUrl.value);

    if (!slug) {
      setFormError("Enter a shortcut name (for example: docs or gh/{repo}).");
      el.inputSlug.focus();
      return;
    }
    if (!url) {
      setFormError("Enter a destination URL.");
      el.inputUrl.focus();
      return;
    }

    try {
      new URL(url.replace(/\{[a-zA-Z0-9_-]+\}/g, "placeholder"));
    } catch {
      setFormError("Destination URL doesn't look valid.");
      el.inputUrl.focus();
      return;
    }

    const wasEditing = Boolean(state.editingSlug);
    const oldSlug = state.editingSlug;
    const existing = state.shortcuts.find((s) => s.slug === (oldSlug || slug));
    const wasLocal = existing?.synced === false;

    setFormError("");
    state.busy = true;
    el.btnSave.disabled = true;

    try {
      const res = await sendMsg({
        type: "SAVE_SHORTCUT",
        slug,
        url,
        oldSlug
      });
      if (state.destroyed) return;

      if (!res?.ok) {
        setFormError(res?.error || "Could not save shortcut.");
        return;
      }

      state.shortcuts = Array.isArray(res.shortcuts) ? res.shortcuts : state.shortcuts;
      state.stats = res.stats || state.stats;
      resetForm();
      setActiveTab("list", { focus: true });
      renderList();

      if (res.result && !res.result.synced && !wasLocal) {
        showToast(`Saved b/${slug} locally (Chrome Sync full)`, { duration: 3200 });
      } else {
        showToast(wasEditing ? `Updated b/${slug}` : `Created b/${slug}`);
      }
    } finally {
      state.busy = false;
      el.btnSave.disabled = false;
    }
  }

  // ---- Events ----

  el.btnOptions.addEventListener("click", () => {
    sendMsg({ type: "OPEN_OPTIONS" });
    destroy();
  });

  el.footerOptions.addEventListener("click", () => {
    sendMsg({ type: "OPEN_OPTIONS" });
    destroy();
  });

  el.btnTheme.addEventListener("click", toggleTheme);
  el.btnClose.addEventListener("click", () => destroy());

  el.tabList.addEventListener("click", () => setActiveTab("list"));
  el.tabCreate.addEventListener("click", () => {
    if (!state.editingSlug && !el.inputSlug.value && !el.inputUrl.value) {
      resetForm({ prefillCurrentTab: true });
    }
    setActiveTab("create");
  });

  el.search.addEventListener("input", () => {
    state.query = el.search.value;
    el.searchWrap.classList.toggle("has-value", Boolean(state.query));
    renderList();
  });

  el.searchClear.addEventListener("click", () => {
    state.query = "";
    el.search.value = "";
    el.searchWrap.classList.remove("has-value");
    renderList();
    el.search.focus();
  });

  el.filters.addEventListener("click", (e) => {
    const chip = e.target.closest(".blink-chip");
    if (!chip) return;
    state.filter = chip.dataset.filter || "all";
    for (const c of el.filters.querySelectorAll(".blink-chip")) {
      c.classList.toggle("is-active", c === chip);
    }
    renderList();
  });

  el.useTab.addEventListener("click", () => {
    el.inputUrl.value = window.location.href;
    if (!el.inputSlug.value.trim()) {
      el.inputSlug.value = suggestSlugFromUrl(window.location.href);
    }
    setFormError("");
    el.inputSlug.focus();
  });

  el.editReset.addEventListener("click", () => {
    resetForm({ prefillCurrentTab: true });
    el.inputSlug.focus();
    el.inputSlug.select();
  });

  el.btnCancel.addEventListener("click", () => {
    resetForm();
    setActiveTab("list");
  });

  el.form.addEventListener("submit", handleFormSubmit);

  el.toastUndo.addEventListener("click", async () => {
    const fn = pendingUndo;
    hideToast();
    if (typeof fn === "function") {
      await fn();
    }
  });

  // Prevent host page from reacting to keystrokes typed inside the overlay
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
  });

  function onKeyDown(e) {
    if (state.destroyed) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    const insideOverlay = path.includes(root) || path.includes(host);
    const activeEl = shadow.activeElement;
    const isTyping =
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.isContentEditable);

    if (e.key === "Escape") {
      if (state.activeTab === "list" && state.query) {
        e.preventDefault();
        state.query = "";
        el.search.value = "";
        el.searchWrap.classList.remove("has-value");
        renderList();
        return;
      }
      e.preventDefault();
      destroy();
      return;
    }

    if (!insideOverlay || isTyping || e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }

    if (e.key === "1") {
      e.preventDefault();
      setActiveTab("list");
    } else if (e.key === "2") {
      e.preventDefault();
      if (!state.editingSlug && !el.inputSlug.value && !el.inputUrl.value) {
        resetForm({ prefillCurrentTab: true });
      }
      setActiveTab("create");
    } else if (e.key === "/") {
      e.preventDefault();
      if (state.activeTab !== "list") {
        setActiveTab("list", { focus: false });
      }
      el.search.focus();
      el.search.select();
    }
  }

  window.addEventListener("keydown", onKeyDown, true);

  // ---- Dragging ----

  let dragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  function onPointerDown(e) {
    if (e.button !== 0) return;
    if (e.target.closest("button, a, input")) return;
    const rect = host.getBoundingClientRect();
    dragging = true;
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    host.style.left = `${rect.left}px`;
    host.style.top = `${rect.top}px`;
    host.style.right = "auto";
    el.dragHandle.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - host.offsetWidth - margin);
    const maxTop = Math.max(margin, window.innerHeight - 64);
    const nextLeft = Math.min(maxLeft, Math.max(margin, e.clientX - dragOffsetX));
    const nextTop = Math.min(maxTop, Math.max(margin, e.clientY - dragOffsetY));
    host.style.left = `${nextLeft}px`;
    host.style.top = `${nextTop}px`;
  }

  function onPointerUp(e) {
    if (!dragging) return;
    dragging = false;
    try {
      el.dragHandle.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
  }

  el.dragHandle.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  // ---- Live Sync Listeners ----

  function onStorageChanged(changes, areaName) {
    if (state.destroyed) return;
    if (areaName === "local" && changes[THEME_KEY]) {
      applyTheme(changes[THEME_KEY].newValue || "dark");
    }
    if (
      areaName === "sync" ||
      (areaName === "local" && (changes.blink_local_overflow || changes.blink_local_mirror))
    ) {
      refreshShortcuts();
    }
  }

  try {
    chrome.storage.onChanged.addListener(onStorageChanged);
  } catch {
    // Ignore if unavailable
  }

  // ---- Teardown ----

  function destroy() {
    if (state.destroyed) return;
    state.destroyed = true;
    if (toastTimer) clearTimeout(toastTimer);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    try {
      chrome.storage.onChanged.removeListener(onStorageChanged);
    } catch {
      // Ignore
    }
    root.classList.add("is-closing");
    setTimeout(() => {
      host.remove();
    }, 145);
  }

  host.__blinkDestroy = destroy;

  // ---- Boot ----

  loadTheme();
  refreshShortcuts();
  requestAnimationFrame(() => {
    el.search.focus();
  });
})();
