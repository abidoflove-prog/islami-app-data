import { APP_CONFIG, getDataBaseUrl } from './config.js?v=99';

const memoryCache = new Map();
const revalidatingKeys = new Set();
const lastUnauthApiFetchMs = new Map();
const UNAUTH_API_COOLDOWN_MS = 240000; // 4 min cooldown when no token so mobile NEVER hits GitHub 60/hr IP rate limit!
export const DATA_CACHE_NAME = 'noor-offline-data-v1';
export const AUDIO_CACHE_NAME = 'noor-offline-audio-v1';
const AUDIO_SIZES_KEY = 'noor_audio_sizes_v1';

export function getMasajidOverlayMap() {
  try {
    return JSON.parse(localStorage.getItem('noor_masajid_sync_overlay_v1') || '{}');
  } catch {
    return {};
  }
}

export function saveMasajidOverlayEntry(entry, ts = Date.now(), deleted = false) {
  if (!entry && !deleted) return;
  try {
    const map = getMasajidOverlayMap();
    const id = String(typeof entry === 'string' ? entry : (entry?.id || '')).trim();
    if (!id) return;
    const prevTs = Number(map[id]?.ts || 0);
    if (ts >= prevTs) {
      map[id] = deleted ? { deleted: true, ts } : { entry, ts };
      localStorage.setItem('noor_masajid_sync_overlay_v1', JSON.stringify(map));
    }
  } catch {}
}

function applyMasajidOverlay(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const map = getMasajidOverlayMap();
  const keys = Object.keys(map);
  if (!keys.length) return doc;
  const list = Array.isArray(doc.masajid) ? [...doc.masajid] : [];
  for (const id of keys) {
    const ov = map[id];
    if (!ov || !ov.ts) continue;
    // Expire overlay after 30 minutes (by then GitHub raw CDN cache has updated!)
    if (Date.now() - Number(ov.ts) > 1800000) continue;
    const idx = list.findIndex((x) => x.id === id || (ov.entry?.name && x.name === ov.entry.name));
    if (ov.deleted) {
      if (idx >= 0) list.splice(idx, 1);
    } else if (ov.entry) {
      if (idx >= 0) list[idx] = { ...list[idx], ...ov.entry };
      else list.push(ov.entry);
    }
  }
  return { ...doc, masajid: list };
}

function buildZeroDelayGitHubApiUrl(fileName) {
  const m = APP_CONFIG.GITHUB_RAW_BASE_URL.match(
    /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+?)\/?$/
  );
  if (!m) return null;
  const [, owner, repo, branch, subpath] = m;
  return `https://api.github.com/repos/${owner}/${repo}/contents/${subpath}/${fileName}?ref=${branch}&t=${Date.now()}`;
}

function getOptionalAdminToken() {
  try {
    if (window.AndroidBridge?.loadAdminConfig) {
      const nat = window.AndroidBridge.loadAdminConfig();
      if (nat) {
        const tok = String(JSON.parse(nat).token || '').replace(/\s+/g, '');
        if (tok) return tok;
      }
    }
  } catch {}
  try {
    const raw = localStorage.getItem('noor_admin_gh_config');
    if (!raw) return '';
    return String(JSON.parse(raw).token || '').replace(/\s+/g, '');
  } catch {
    return '';
  }
}

function getStoredAudioSizes() {
  try {
    return JSON.parse(localStorage.getItem(AUDIO_SIZES_KEY) || '{}');
  } catch {
    return {};
  }
}

function recordAudioSize(url, bytes) {
  if (!url || !bytes) return;
  try {
    const map = getStoredAudioSizes();
    map[url] = bytes;
    localStorage.setItem(AUDIO_SIZES_KEY, JSON.stringify(map));
  } catch {}
}

async function fetchFromNetworkAndSave(key, fileName, cleanUrl, isLargeStatic, bypassApiThrottle = false) {
  let response = null;
  if (APP_CONFIG.DATA_SOURCE === 'github' && !isLargeStatic) {
    const apiUrl = buildZeroDelayGitHubApiUrl(fileName);
    if (apiUrl) {
      const tok = getOptionalAdminToken();
      const lastMs = lastUnauthApiFetchMs.get(key) || 0;
      if (tok || bypassApiThrottle || (Date.now() - lastMs) >= UNAUTH_API_COOLDOWN_MS) {
        try {
          if (!tok) lastUnauthApiFetchMs.set(key, Date.now());
          const headers = { Accept: 'application/vnd.github.v3.raw' };
          if (tok) headers.Authorization = `token ${tok}`;
          const apiRes = await fetch(apiUrl, { headers, cache: 'no-store' });
          if (apiRes.ok) response = apiRes;
        } catch {}
      }
    }
  }

  if (!response) {
    const bustUrl = cleanUrl + (cleanUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
    response = await fetch(bustUrl, { cache: 'no-store' });
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const cloneForCache = response.clone();
  let data = await response.json();
  if (key === 'masajid') {
    data = applyMasajidOverlay(data);
  }
  memoryCache.set(key, data);

  if ('caches' in window) {
    caches.open(DATA_CACHE_NAME).then((cache) => {
      cache.put(cleanUrl, cloneForCache).catch(() => {});
    }).catch(() => {});
  }

  return data;
}

function silentBackgroundRevalidate(key, fileName, cleanUrl, isLargeStatic) {
  if (!navigator.onLine || revalidatingKeys.has(key)) return;
  revalidatingKeys.add(key);
  fetchFromNetworkAndSave(key, fileName, cleanUrl, isLargeStatic)
    .catch(() => {})
    .finally(() => revalidatingKeys.delete(key));
}

/**
 * INSTANT Cache-First (Stale-While-Revalidate):
 * 1. If in memory -> returns in 0ms! (Silently updates editable files from GitHub in background)
 * 2. If in persistent Cache Storage -> returns in ~5ms! (Silently updates from GitHub in background)
 * 3. Only hits network synchronously on the very first visit when cache is empty!
 */
export async function fetchAppData(key, { forceRefresh = false, bypassThrottle = false } = {}) {
  const fileName = APP_CONFIG.FILES[key];
  if (!fileName) throw new Error(`Unknown data key: ${key}`);

  const baseUrl = getDataBaseUrl();
  const cleanUrl = `${baseUrl}/${fileName}`;
  const isLargeStatic = key === 'quranFullIndopak' || key === 'quranFullUrdu' || key === 'quranParas' || key === 'quranSurahs';

  // Force network refresh (e.g. Check for Updates)
  if (forceRefresh) {
    try {
      return await fetchFromNetworkAndSave(key, fileName, cleanUrl, isLargeStatic, bypassThrottle);
    } catch {
      if (memoryCache.has(key)) {
        const cached = memoryCache.get(key);
        return key === 'masajid' ? applyMasajidOverlay(cached) : cached;
      }
    }
  }

  // 1. Instant memory hit (0ms)
  if (memoryCache.has(key)) {
    if (!isLargeStatic) silentBackgroundRevalidate(key, fileName, cleanUrl, false);
    const cached = memoryCache.get(key);
    return key === 'masajid' ? applyMasajidOverlay(cached) : cached;
  }

  // 2. Instant persistent offline Cache Storage hit (~5ms even after reopening app!)
  if ('caches' in window) {
    try {
      const cache = await caches.open(DATA_CACHE_NAME);
      const cachedRes = await cache.match(cleanUrl);
      if (cachedRes) {
        let data = await cachedRes.json();
        if (key === 'masajid') data = applyMasajidOverlay(data);
        memoryCache.set(key, data);
        if (!isLargeStatic) silentBackgroundRevalidate(key, fileName, cleanUrl, false);
        return data;
      }
    } catch {}
  }

  // 3. First-time load (not cached yet) -> fetch from network and save permanently
  try {
    return await fetchFromNetworkAndSave(key, fileName, cleanUrl, isLargeStatic, bypassThrottle);
  } catch {
    throw new Error(`Offline hain aur "${fileName}" abhi save nahi hua. Ek baar internet par khol lein.`);
  }
}

export function patchMasajidMemoryDoc(entry, ts = Date.now(), deleted = false) {
  saveMasajidOverlayEntry(entry, ts, deleted);
  if (memoryCache.has('masajid')) {
    const doc = memoryCache.get('masajid');
    if (doc && typeof doc === 'object') {
      const patched = applyMasajidOverlay(doc);
      memoryCache.set('masajid', patched);
      return patched;
    }
  }
  return null;
}

/**
 * Silently pre-cache entire Quran Pak + Kalimat + Durood + Selected Surahs + Naats list
 */
export async function prefetchAllCoreDataOffline() {
  const keys = Object.keys(APP_CONFIG.FILES);
  let savedCount = 0;
  for (const key of keys) {
    try {
      await fetchAppData(key);
      savedCount++;
    } catch {}
  }
  return savedCount;
}

/**
 * Check if a Naat / Quran MP3 URL is already saved offline (fast cache lookup)
 */
export async function isAudioSavedOffline(audioUrl) {
  if (!audioUrl || !('caches' in window)) return false;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const match = await cache.match(audioUrl);
    return Boolean(match);
  } catch {
    return false;
  }
}

/**
 * Fast batch check for a list of audio URLs (opens Cache Storage only ONCE instead of 114 times!)
 */
export async function getSavedAudioUrlSet() {
  const set = new Set();
  if (!('caches' in window)) return set;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const keys = await cache.keys();
    for (const req of keys) set.add(req.url);
  } catch {}
  return set;
}

/**
 * Get a playable Blob URL from offline cache if saved; otherwise return null
 */
export async function getOfflineAudioBlobUrl(audioUrl) {
  if (!audioUrl || !('caches' in window)) return null;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const cachedRes = await cache.match(audioUrl);
    if (!cachedRes) return null;
    // Opaque responses (saved from non-CORS external sites) are served directly by sw.js — don't turn into 0-byte blob
    if (cachedRes.type === 'opaque') return null;
    const blob = await cachedRes.blob();
    if (!blob || blob.size === 0) return null;
    recordAudioSize(audioUrl, blob.size);
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * Download & permanently save a Naat / Quran MP3 into device Cache Storage with real streaming progress.
 * Automatically falls back to no-cors opaque caching for external websites that block CORS (e.g. naatsharif.com).
 */
export async function saveAudioOffline(audioUrl, onProgress = null) {
  if (!audioUrl || !('caches' in window)) return false;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const existing = await cache.match(audioUrl);
    if (existing) {
      if (onProgress) onProgress(100);
      return true;
    }

    // Try CORS fetch first (cache:'no-store' avoids Chromium HTTP cache deadlock when <audio> holds a Range lock)
    try {
      const response = await fetch(audioUrl, { mode: 'cors', cache: 'no-store' });
      if (response.ok) {
        const total = Number(response.headers.get('content-length') || 0);
        const contentType = response.headers.get('content-type') || 'audio/mpeg';

        if (response.body && response.body.getReader && total > 0 && onProgress) {
          const reader = response.body.getReader();
          const chunks = [];
          let loaded = 0;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            loaded += value.byteLength;
            onProgress(Math.min(99, Math.round((loaded / total) * 100)));
          }

          const blob = new Blob(chunks, { type: contentType });
          const cachedResp = new Response(blob, {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Content-Length': String(blob.size)
            }
          });
          await cache.put(audioUrl, cachedResp);
          recordAudioSize(audioUrl, blob.size);
          onProgress(100);
          return true;
        }

        const blob = await response.blob();
        const cachedResp = new Response(blob, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(blob.size)
          }
        });
        await cache.put(audioUrl, cachedResp);
        recordAudioSize(audioUrl, blob.size);
        if (onProgress) onProgress(100);
        return true;
      }
    } catch {
      // External host blocked CORS — fall through to no-cors offline caching below
    }

    // Fallback: no-cors fetch saves an opaque response that sw.js serves seamlessly offline
    let fakePct = 8;
    let fakeTimer = null;
    if (onProgress) {
      onProgress(fakePct);
      fakeTimer = setInterval(() => {
        fakePct = fakePct < 70 ? fakePct + 3 : Math.min(95, fakePct + 1);
        onProgress(fakePct);
      }, 500);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120000);
    try {
      const opaqueRes = await fetch(audioUrl, { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
      if (opaqueRes && (opaqueRes.type === 'opaque' || opaqueRes.ok)) {
        // cache.put() streams the full MP3 body to disk — keep progress ticking until it finishes!
        await cache.put(audioUrl, opaqueRes);
        clearTimeout(timeoutId);
        if (fakeTimer) clearInterval(fakeTimer);
        if (onProgress) onProgress(100);
        return true;
      }
      clearTimeout(timeoutId);
      if (fakeTimer) clearInterval(fakeTimer);
      return false;
    } catch {
      clearTimeout(timeoutId);
      if (fakeTimer) clearInterval(fakeTimer);
      return false;
    }
  } catch {
    return false;
  }
}

/**
 * INSTANT Offline Summary (reads headers / localStorage sizes — NEVER reads 68MB of MP3 blobs from disk!)
 */
export async function getOfflineSummary() {
  let dataFiles = 0;
  let audioFiles = 0;
  let audioBytes = 0;
  if ('caches' in window) {
    try {
      const [dc, ac] = await Promise.all([
        caches.open(DATA_CACHE_NAME),
        caches.open(AUDIO_CACHE_NAME)
      ]);
      const [dataKeys, audioKeys] = await Promise.all([dc.keys(), ac.keys()]);
      dataFiles = dataKeys.length;
      audioFiles = audioKeys.length;

      const sizeMap = getStoredAudioSizes();
      for (const req of audioKeys) {
        if (sizeMap[req.url]) {
          audioBytes += Number(sizeMap[req.url]);
        } else {
          const res = await ac.match(req);
          const cl = Number(res?.headers?.get('content-length') || 0);
          if (cl > 0) {
            audioBytes += cl;
            recordAudioSize(req.url, cl);
          }
        }
      }
    } catch {}
  }
  const audioMB = (audioBytes / (1024 * 1024)).toFixed(2);
  return {
    dataFiles,
    audioFiles,
    audioBytes,
    audioMB,
    totalCoreFiles: Object.keys(APP_CONFIG.FILES).length
  };
}

export async function clearOfflineAudioCache() {
  if ('caches' in window) {
    await caches.delete(AUDIO_CACHE_NAME);
    try { localStorage.removeItem(AUDIO_SIZES_KEY); } catch {}
    return true;
  }
  return false;
}

export function clearDataCache() {
  memoryCache.clear();
}
