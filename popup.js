const STORAGE_KEY = "blink_shortcuts";
const UNDO_MS = 3000;

const manageBtn = document.getElementById("manageBtn");
const closeBtn = document.getElementById("closeBtn");
const slugInput = document.getElementById("slugInput");
const urlInput = document.getElementById("urlInput");
const saveBtn = document.getElementById("saveBtn");
const cancelBtn = document.getElementById("cancelBtn");
const searchInput = document.getElementById("searchInput");
const form = document.getElementById("shortcutForm");
const listEl = document.getElementById("shortcutList");

const toastEl = document.getElementById("toast");
const toastText = document.getElementById("toastText");
const toastUndo = document.getElementById("toastUndo");
const toastBar = document.getElementById("toastBar");

let shortcuts = [];
let editingOriginalSlug = null;
let pendingUndo = null;
let toastTimer = null;

function requestClose() {
  if (window.parent !== window) {
    window.parent.postMessage({ type: "BLINK_CLOSE" }, "*");
  } else {
    window.close();
  }
}

closeBtn.addEventListener("click", requestClose);

manageBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
  requestClose();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (editingOriginalSlug) {
      exitEditMode();
    } else {
      requestClose();
    }
  }
});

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
  svg.setAttribute("width", "13");
  svg.setAttribute("height", "13");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.innerHTML =
    '<circle cx="12" cy="12" r="10"></circle>' +
    '<line x1="2" y1="12" x2="22" y2="12"></line>' +
    '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>';
  return svg;
}

function createPencilSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "13");
  svg.setAttribute("height", "13");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.innerHTML = '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>';
  return svg;
}

function createTrashSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "13");
  svg.setAttribute("height", "13");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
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

function showToast(message, { undoAction = null, duration = 1800 } = {}) {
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

function exitEditMode() {
  editingOriginalSlug = null;
  saveBtn.textContent = "Create";
  cancelBtn.hidden = true;
  slugInput.value = "";
  urlInput.value = "";
}

cancelBtn.addEventListener("click", exitEditMode);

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
        `b/${s.slug}`.toLowerCase().includes(query) ||
        s.url.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));

  listEl.innerHTML = "";

  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = query
      ? `No shortcuts match "${query}".`
      : "No shortcuts yet. Add your first b/ link above.";
    listEl.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement("div");
    row.className = "item";
    row.title = `Open ${item.url} in a new tab`;
    row.addEventListener("click", () => {
      chrome.tabs.create({ url: getBaseUrl(item.url) });
      requestClose();
    });

    const left = document.createElement("div");
    left.className = "item-left";
    left.appendChild(buildFaviconTile(item.url));

    const main = document.createElement("div");
    main.className = "item-main";

    const slugDiv = document.createElement("div");
    slugDiv.className = "item-slug";
    const prefixSpan = document.createElement("span");
    prefixSpan.textContent = "b/";
    slugDiv.append(prefixSpan, document.createTextNode(item.slug));

    const urlDiv = document.createElement("div");
    urlDiv.className = "item-url";
    urlDiv.textContent = item.url;

    main.append(slugDiv, urlDiv);
    left.appendChild(main);

    const actions = document.createElement("div");
    actions.className = "item-actions";

    const editBtn = document.createElement("button");
    editBtn.className = "row-btn";
    editBtn.type = "button";
    editBtn.title = `Edit b/${item.slug}`;
    editBtn.appendChild(createPencilSvg());
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      editingOriginalSlug = item.slug;
      slugInput.value = item.slug;
      urlInput.value = item.url;
      saveBtn.textContent = "Save";
      cancelBtn.hidden = false;
      slugInput.focus();
      slugInput.select();
    });

    const delBtn = document.createElement("button");
    delBtn.className = "row-btn del";
    delBtn.type = "button";
    delBtn.title = `Delete b/${item.slug}`;
    delBtn.appendChild(createTrashSvg());
    delBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const deletedItem = { ...item };
      shortcuts = shortcuts.filter((s) => s.slug !== item.slug);
      await saveShortcuts();

      showToast(`Deleted b/${deletedItem.slug}`, {
        duration: UNDO_MS,
        undoAction: async () => {
          if (!shortcuts.some((s) => s.slug === deletedItem.slug)) {
            shortcuts.push(deletedItem);
            await saveShortcuts();
            showToast(`Restored b/${deletedItem.slug}`);
          }
        }
      });
    });

    actions.append(editBtn, delBtn);
    row.append(left, actions);
    listEl.appendChild(row);
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const slug = normalizeSlug(slugInput.value);
  const url = normalizeUrl(urlInput.value);
  if (!slug || !url) return;

  if (editingOriginalSlug && editingOriginalSlug !== slug) {
    shortcuts = shortcuts.filter((s) => s.slug !== editingOriginalSlug);
  }

  const existingIdx = shortcuts.findIndex((s) => normalizeSlug(s.slug) === slug);
  const record = { slug, url, createdAt: Date.now() };
  const wasEditing = Boolean(editingOriginalSlug) || existingIdx >= 0;

  if (existingIdx >= 0) {
    shortcuts[existingIdx] = record;
  } else {
    shortcuts.push(record);
  }

  await saveShortcuts();
  showToast(wasEditing ? `Saved b/${slug}` : `Created b/${slug}`);
  exitEditMode();
  slugInput.focus();
});

searchInput.addEventListener("input", render);

async function prefillFromActiveTab() {
  const paramUrl = new URLSearchParams(window.location.search).get("pageUrl");
  let pageUrl = paramUrl;

  if (!pageUrl) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    pageUrl = tab?.url || "";
  }

  if (pageUrl && /^https?:\/\//.test(pageUrl) && !pageUrl.startsWith("http://b/")) {
    urlInput.value = pageUrl;
    slugInput.value = suggestSlugFromTab({ url: pageUrl });
    slugInput.focus();
    slugInput.select();
  }
}

loadShortcuts().then(prefillFromActiveTab);
