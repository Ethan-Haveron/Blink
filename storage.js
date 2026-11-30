(() => {
  const LEGACY_SYNC_KEY = "blink_shortcuts";
  const META_KEY = "blink_meta";
  const ITEM_PREFIX = "s:";
  const LOCAL_MIRROR_KEY = "blink_local_mirror";
  const LOCAL_OVERFLOW_KEY = "blink_local_overflow";
  const STORAGE_LOCK_NAME = "blink_storage_lock";

  const SYNC_MAX_ITEMS = 500; // Leaves safe headroom under Chrome's 512 MAX_ITEMS cap
  const SYNC_QUOTA_BYTES =
    (typeof chrome !== "undefined" && chrome.storage?.sync?.QUOTA_BYTES) || 102400;

  const PLACEHOLDER_RE = /\{[a-zA-Z0-9_-]+\}/g;
  const PLACEHOLDER_TEST_RE = /\{[a-zA-Z0-9_-]+\}/;

  let migrationPromise = null;
  let fallbackQueue = Promise.resolve();

  /**
   * Serializes read-modify-write storage operations across all extension contexts
   * (options page, popup, background service worker) so onChanged refreshes cannot
   * interleave with moves/saves and overwrite blink_local_overflow with stale data.
   */
  function withStorageLock(fn) {
    if (typeof navigator !== "undefined" && navigator.locks?.request) {
      return navigator.locks.request(STORAGE_LOCK_NAME, fn);
    }
    const run = fallbackQueue.catch(() => {}).then(fn);
    fallbackQueue = run.catch(() => {});
    return run;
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

  function hasPlaceholder(url) {
    return PLACEHOLDER_TEST_RE.test(String(url || ""));
  }

  function getBaseUrl(url) {
    const str = String(url || "");
    if (!hasPlaceholder(str)) return str;
    return (
      str
        .replace(/[#?][^#?]*\{[a-zA-Z0-9_-]+\}.*$/, "")
        .replace(/\/?\{[a-zA-Z0-9_-]+\}.*$/, "") || str
    );
  }

  function itemKey(slug) {
    return ITEM_PREFIX + slug;
  }

  function unpackSyncItems(allSync) {
    const map = {};
    for (const [key, val] of Object.entries(allSync || {})) {
      if (!key.startsWith(ITEM_PREFIX) || !val) continue;
      const slug = normalizeSlug(key.slice(ITEM_PREFIX.length));
      const url = normalizeUrl(typeof val === "string" ? val : val.u ?? val.url);
      if (!slug || !url) continue;
      const createdAt = typeof val === "object" && val.t ? val.t : Date.now();
      map[slug] = { slug, url, createdAt, synced: true };
    }
    return map;
  }

  async function getLocalState() {
    const data = await chrome.storage.local.get([LOCAL_MIRROR_KEY, LOCAL_OVERFLOW_KEY]);
    return {
      mirror:
        data[LOCAL_MIRROR_KEY] && typeof data[LOCAL_MIRROR_KEY] === "object"
          ? data[LOCAL_MIRROR_KEY]
          : {},
      overflow:
        data[LOCAL_OVERFLOW_KEY] && typeof data[LOCAL_OVERFLOW_KEY] === "object"
          ? data[LOCAL_OVERFLOW_KEY]
          : {}
    };
  }

  async function writeLocalState(mirror, overflow) {
    await chrome.storage.local.set({
      [LOCAL_MIRROR_KEY]: mirror,
      [LOCAL_OVERFLOW_KEY]: overflow
    });
  }

  /**
   * One-time automatic migration from the old single-key `blink_shortcuts` array
   * into per-shortcut `s:<slug>` keys in chrome.storage.sync + local mirror.
   */
  function ensureMigrated(defaultShortcuts = null) {
    if (!migrationPromise) {
      migrationPromise = runMigration(defaultShortcuts).catch((err) => {
        migrationPromise = null;
        throw err;
      });
    }
    return migrationPromise;
  }

  async function runMigration(defaultShortcuts) {
    return withStorageLock(async () => {
      const allSync = await chrome.storage.sync.get(null);
      const hasMeta = Boolean(allSync[META_KEY]);
      const legacy = Array.isArray(allSync[LEGACY_SYNC_KEY]) ? allSync[LEGACY_SYNC_KEY] : null;
      const existingSynced = unpackSyncItems(allSync);
      const { overflow } = await getLocalState();

      // Case 1: Legacy single-array key exists -> split into individual keys
      if (legacy) {
        const nextMirror = { ...existingSynced };
        const nextOverflow = { ...overflow };
        let syncedCount = Object.keys(nextMirror).length;

        for (const entry of legacy) {
          const slug = normalizeSlug(entry.slug);
          const url = normalizeUrl(entry.url);
          if (!slug || !url) continue;
          const createdAt = entry.createdAt || Date.now();

          if (!nextMirror[slug] && syncedCount >= SYNC_MAX_ITEMS) {
            nextOverflow[slug] = { slug, url, createdAt, synced: false };
            continue;
          }

          try {
            await chrome.storage.sync.set({ [itemKey(slug)]: { u: url, t: createdAt } });
            if (!nextMirror[slug]) syncedCount++;
            nextMirror[slug] = { slug, url, createdAt, synced: true };
            delete nextOverflow[slug];
          } catch {
            nextOverflow[slug] = { slug, url, createdAt, synced: false };
          }
        }

        await chrome.storage.sync.set({ [META_KEY]: { v: 2 } });
        await chrome.storage.sync.remove(LEGACY_SYNC_KEY);
        await writeLocalState(nextMirror, nextOverflow);
        return;
      }

      // Case 2: Brand-new install with no existing data -> seed starter shortcuts
      if (!hasMeta && Object.keys(existingSynced).length === 0 && Array.isArray(defaultShortcuts)) {
        const payload = { [META_KEY]: { v: 2 } };
        const nextMirror = {};
        for (const entry of defaultShortcuts) {
          const slug = normalizeSlug(entry.slug);
          const url = normalizeUrl(entry.url);
          if (!slug || !url) continue;
          const createdAt = entry.createdAt || Date.now();
          payload[itemKey(slug)] = { u: url, t: createdAt };
          nextMirror[slug] = { slug, url, createdAt, synced: true };
        }
        await chrome.storage.sync.set(payload);
        await chrome.storage.local.set({ [LOCAL_MIRROR_KEY]: nextMirror });
        return;
      }

      // Case 3: Already v2 (or synced from another device) -> ensure meta & refresh mirror
      if (!hasMeta) {
        await chrome.storage.sync.set({ [META_KEY]: { v: 2 } });
      }
      await chrome.storage.local.set({ [LOCAL_MIRROR_KEY]: existingSynced });
    });
  }

  /**
   * Returns all shortcuts (synced + any local-only overflow) and keeps the local mirror fresh.
   */
  async function getShortcuts() {
    await ensureMigrated();
    return withStorageLock(async () => {
      const { mirror, overflow } = await getLocalState();
      let syncedMap = mirror;

      try {
        const allSync = await chrome.storage.sync.get(null);
        syncedMap = unpackSyncItems(allSync);

        // Remove any overflow entries that now exist in sync
        let overflowChanged = false;
        const nextOverflow = { ...overflow };
        for (const slug of Object.keys(syncedMap)) {
          if (nextOverflow[slug]) {
            delete nextOverflow[slug];
            overflowChanged = true;
          }
        }

        if (overflowChanged) {
          await writeLocalState(syncedMap, nextOverflow);
        } else {
          await chrome.storage.local.set({ [LOCAL_MIRROR_KEY]: syncedMap });
        }
        return [...Object.values(syncedMap), ...Object.values(nextOverflow)];
      } catch {
        // Fallback to local mirror if sync is temporarily unavailable
        return [...Object.values(mirror), ...Object.values(overflow)];
      }
    });
  }

  async function deleteShortcutUnlocked(rawSlug) {
    const slug = normalizeSlug(rawSlug);
    if (!slug) return;

    try {
      await chrome.storage.sync.remove(itemKey(slug));
    } catch {
      // Ignore if offline/not present in sync
    }

    const { mirror, overflow } = await getLocalState();
    const nextMirror = { ...mirror };
    const nextOverflow = { ...overflow };
    delete nextMirror[slug];
    delete nextOverflow[slug];
    await writeLocalState(nextMirror, nextOverflow);
  }

  /**
   * Saves a single shortcut into its own sync key (`s:<slug>`), falling back to
   * chrome.storage.local overflow if sync reaches its item or byte limit.
   * Preserves local-only status when editing a shortcut that is already local.
   */
  async function saveShortcut(
    rawSlug,
    rawUrl,
    { oldSlug = null, createdAt = Date.now(), preferLocal = null } = {}
  ) {
    await ensureMigrated();
    return withStorageLock(async () => {
      const slug = normalizeSlug(rawSlug);
      const url = normalizeUrl(rawUrl);
      if (!slug || !url) return null;

      const normalizedOld = oldSlug ? normalizeSlug(oldSlug) : null;
      const preState = await getLocalState();
      const wasLocalOnly =
        preferLocal === true ||
        (preferLocal !== false &&
          Boolean(
            (normalizedOld && preState.overflow[normalizedOld]) ||
              (!normalizedOld && preState.overflow[slug])
          ));

      if (normalizedOld && normalizedOld !== slug) {
        await deleteShortcutUnlocked(normalizedOld);
      }

      const { mirror, overflow } = await getLocalState();
      let syncedMap = mirror;
      try {
        const allSync = await chrome.storage.sync.get(null);
        syncedMap = unpackSyncItems(allSync);
      } catch {
        // Keep local mirror snapshot
      }

      const alreadySynced = Boolean(syncedMap[slug]);
      const syncedCount = Object.keys(syncedMap).length;
      const canSync = !wasLocalOnly && (alreadySynced || syncedCount < SYNC_MAX_ITEMS);

      if (canSync) {
        try {
          await chrome.storage.sync.set({ [itemKey(slug)]: { u: url, t: createdAt } });
          const record = { slug, url, createdAt, synced: true };
          const nextMirror = { ...syncedMap, [slug]: record };
          const nextOverflow = { ...overflow };
          delete nextOverflow[slug];
          await writeLocalState(nextMirror, nextOverflow);
          return { record, synced: true };
        } catch {
          // Sync quota exceeded — fall through to local overflow
        }
      }

      const record = { slug, url, createdAt, synced: false };
      const nextOverflow = { ...overflow, [slug]: record };
      await writeLocalState(syncedMap, nextOverflow);
      return { record, synced: false };
    });
  }

  /**
   * Deletes a shortcut from sync AND local mirror/overflow so deletions propagate cleanly
   * across devices without resurrecting.
   */
  async function deleteShortcut(rawSlug) {
    await ensureMigrated();
    return withStorageLock(() => deleteShortcutUnlocked(rawSlug));
  }

  /**
   * Batch imports an array of `{ slug, url, createdAt? }` records, filling sync first
   * and gracefully storing any overflow in local storage.
   */
  async function importShortcuts(entries) {
    await ensureMigrated();
    return withStorageLock(async () => {
      const allSync = await chrome.storage.sync.get(null);
      const nextMirror = unpackSyncItems(allSync);
      const { overflow } = await getLocalState();
      const nextOverflow = { ...overflow };

      let syncedCount = Object.keys(nextMirror).length;
      let importedCount = 0;
      let syncedImported = 0;
      let localOnlyImported = 0;

      for (const entry of entries) {
        const slug = normalizeSlug(entry.slug);
        const url = normalizeUrl(entry.url);
        if (!slug || !url) continue;

        const createdAt = entry.createdAt || Date.now();
        const alreadySynced = Boolean(nextMirror[slug]);

        if (alreadySynced || syncedCount < SYNC_MAX_ITEMS) {
          try {
            await chrome.storage.sync.set({ [itemKey(slug)]: { u: url, t: createdAt } });
            if (!alreadySynced) syncedCount++;
            nextMirror[slug] = { slug, url, createdAt, synced: true };
            delete nextOverflow[slug];
            importedCount++;
            syncedImported++;
            continue;
          } catch {
            // Quota hit — save remaining items locally
          }
        }

        nextOverflow[slug] = { slug, url, createdAt, synced: false };
        importedCount++;
        localOnlyImported++;
      }

      await writeLocalState(nextMirror, nextOverflow);
      return { importedCount, syncedImported, localOnlyImported };
    });
  }

  /**
   * Batch-moves local-only shortcuts into chrome.storage.sync.
   * Refuses partial moves when requested count exceeds available item slots so the user
   * gets an exact slot count message instead of an arbitrary subset being moved.
   */
  async function promoteToSync(rawSlugs) {
    await ensureMigrated();
    return withStorageLock(async () => {
      const uniqueSlugs = [...new Set((rawSlugs || []).map(normalizeSlug).filter(Boolean))];
      const allSync = await chrome.storage.sync.get(null);
      const nextMirror = unpackSyncItems(allSync);
      const { overflow } = await getLocalState();
      const nextOverflow = { ...overflow };

      const targets = uniqueSlugs
        .filter((slug) => Boolean(nextOverflow[slug]) && !nextMirror[slug])
        .map((slug) => nextOverflow[slug]);

      const availableSlots = Math.max(0, SYNC_MAX_ITEMS - Object.keys(nextMirror).length);

      if (!targets.length) {
        return { promoted: 0, skipped: 0, availableSlots, reason: null };
      }

      if (targets.length > availableSlots) {
        return {
          promoted: 0,
          skipped: targets.length,
          availableSlots,
          needed: targets.length,
          reason: "limit"
        };
      }

      // Attempt single batched write first to stay well within Chrome's writes/min quota
      const payload = {};
      for (const item of targets) {
        payload[itemKey(item.slug)] = { u: item.url, t: item.createdAt || Date.now() };
      }

      let promoted = 0;
      let skipped = 0;
      let reason = null;

      try {
        await chrome.storage.sync.set(payload);
        for (const item of targets) {
          nextMirror[item.slug] = { ...item, synced: true };
          delete nextOverflow[item.slug];
          promoted++;
        }
      } catch {
        // Batch failed (likely 100 KB byte quota) — promote individually until quota hits
        for (const item of targets) {
          try {
            await chrome.storage.sync.set({
              [itemKey(item.slug)]: { u: item.url, t: item.createdAt || Date.now() }
            });
            nextMirror[item.slug] = { ...item, synced: true };
            delete nextOverflow[item.slug];
            promoted++;
          } catch {
            skipped++;
            reason = "quota";
          }
        }
      }

      await writeLocalState(nextMirror, nextOverflow);
      const remainingSlots = Math.max(0, SYNC_MAX_ITEMS - Object.keys(nextMirror).length);
      return { promoted, skipped, availableSlots: remainingSlots, reason };
    });
  }

  /**
   * Batch-moves synced shortcuts out of chrome.storage.sync into local-only storage.
   */
  async function demoteToLocal(rawSlugs) {
    await ensureMigrated();
    return withStorageLock(async () => {
      const uniqueSlugs = [...new Set((rawSlugs || []).map(normalizeSlug).filter(Boolean))];
      const allSync = await chrome.storage.sync.get(null);
      const nextMirror = unpackSyncItems(allSync);
      const { overflow } = await getLocalState();
      const nextOverflow = { ...overflow };

      const targets = uniqueSlugs
        .filter((slug) => Boolean(nextMirror[slug]))
        .map((slug) => nextMirror[slug]);

      if (!targets.length) {
        return { demoted: 0 };
      }

      // Persist to local overflow first while holding the lock so nothing can be lost
      for (const item of targets) {
        delete nextMirror[item.slug];
        nextOverflow[item.slug] = { ...item, synced: false };
      }
      await writeLocalState(nextMirror, nextOverflow);

      const keysToRemove = targets.map((item) => itemKey(item.slug));
      await chrome.storage.sync.remove(keysToRemove);

      return { demoted: targets.length };
    });
  }

  async function getSyncStats() {
    await ensureMigrated();
    return withStorageLock(async () => {
      const [allSync, bytesInUse, localState] = await Promise.all([
        chrome.storage.sync.get(null),
        chrome.storage.sync.getBytesInUse(null),
        getLocalState()
      ]);

      const syncedCount = Object.keys(unpackSyncItems(allSync)).length;
      const overflowCount = Object.keys(localState.overflow).length;
      const isFull = syncedCount >= SYNC_MAX_ITEMS || bytesInUse >= SYNC_QUOTA_BYTES * 0.95;

      return {
        syncedCount,
        maxSyncItems: SYNC_MAX_ITEMS,
        overflowCount,
        bytesInUse,
        quotaBytes: SYNC_QUOTA_BYTES,
        isFull
      };
    });
  }

  function onChanged(callback) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "sync") {
        const relevant = Object.keys(changes).some(
          (k) => k.startsWith(ITEM_PREFIX) || k === META_KEY || k === LEGACY_SYNC_KEY
        );
        if (relevant) callback();
      } else if (areaName === "local" && changes[LOCAL_OVERFLOW_KEY]) {
        callback();
      }
    });
  }

  globalThis.BlinkStorage = {
    PLACEHOLDER_RE,
    SYNC_MAX_ITEMS,
    SYNC_QUOTA_BYTES,
    normalizeSlug,
    normalizeUrl,
    hasPlaceholder,
    getBaseUrl,
    ensureMigrated,
    getShortcuts,
    saveShortcut,
    deleteShortcut,
    importShortcuts,
    promoteToSync,
    demoteToLocal,
    getSyncStats,
    onChanged
  };
})();
