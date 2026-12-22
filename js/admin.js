/**
 * ============================================================
 *  NOOR-E-ISLAM — ADMIN PANEL (DIRECT GITHUB CMS)
 *  Reads & writes JSON + MP3 files directly to GitHub Repo!
 * ============================================================
 */

const STORAGE_KEY = 'noor_admin_gh_config';

const ghState = {
  owner: 'abidoflove-prog',
  repo: 'islami-app-data',
  branch: 'main',
  token: ''
};

// Cached Surah (1-114) & Para (1-30) catalogs for instant auto-fill
let surahCatalogMap = new Map();
let paraCatalogMap = new Map();

async function loadSurahCatalog() {
  try {
    const [sRes, pRes] = await Promise.all([
      fetch('./data/quran_surahs.json'),
      fetch('./data/quran_paras.json')
    ]);
    if (sRes.ok) {
      const json = await sRes.json();
      surahCatalogMap = new Map((json.surahs || []).map((s) => [Number(s.number), s]));
    }
    if (pRes.ok) {
      const json = await pRes.json();
      paraCatalogMap = new Map((json.paras || []).map((p) => [Number(p.number), p]));
    }
  } catch {}
}

function fillQuranMp3ByNumber(num, group = 'surah') {
  if (group === 'para') {
    const p = paraCatalogMap.get(Number(num));
    if (!p) return false;
    document.getElementById('qa-title').value = `Para ${String(p.number).padStart(2, '0')} - ${p.name}`;
    document.getElementById('qa-title-urdu').value = p.nameUrdu;
    return true;
  }
  const s = surahCatalogMap.get(Number(num));
  if (!s) return false;
  document.getElementById('qa-title').value = `${String(s.number).padStart(3, '0')} - Surah ${s.name}`;
  document.getElementById('qa-title-urdu').value = s.nameUrdu;
  return true;
}

// Clear Surah number input too after saving Quran MP3
function resetQuranAudioFormFields() {
  ['qa-surah-num', 'qa-title', 'qa-title-urdu', 'qa-duration', 'qa-audio-url'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const fileEl = document.getElementById('qa-mp3-file');
  if (fileEl) fileEl.value = '';
}
// Cached loaded docs with GitHub SHA
const docs = {
  quranaudio: { data: null, sha: null },
  naats: { data: null, sha: null },
  selected: { data: null, sha: null },
  durood: { data: null, sha: null },
  kalimat: { data: null, sha: null },
  companion: { data: null, sha: null },
  masajid: { data: null, sha: null },
  books: { data: null, sha: null },
  hadith: { data: null, sha: null }
};

function makeDefaultQuranAudioDoc() {
  return {
    title: 'Quran Sharif MP3',
    titleUrdu: 'قرآنِ شریف آڈیو',
    categories: [
      { id: 'arabic', name: 'Arabic Only', nameUrdu: 'صرف عربی تلاوت', subtitle: 'خوبصورت عربی تلاوتِ قرآنِ پاک', items: [] },
      { id: 'urdu', name: 'Urdu Only', nameUrdu: 'صرف اردو ترجمہ', subtitle: 'قرآنِ پاک کا آسان اردو ترجمہ آڈیو', items: [] },
      { id: 'arabic_urdu', name: 'Arabic + Urdu', nameUrdu: 'عربی مع اردو ترجمہ', subtitle: 'عربی تلاوت کے ساتھ اردو ترجمہ', items: [] }
    ]
  };
}

// ==================== DOM REFS ====================
const connBadge = document.getElementById('conn-badge');
const toastEl = document.getElementById('admin-toast');
const progressBanner = document.getElementById('upload-progress-banner');
const progressLabel = document.getElementById('upload-progress-label');
const progressPct = document.getElementById('upload-progress-pct');
const progressFill = document.getElementById('upload-progress-fill');
const progressMeta = document.getElementById('upload-progress-meta');

function showUploadProgress(label, pct, meta = '') {
  progressBanner.classList.remove('hidden');
  progressLabel.textContent = label;
  progressPct.textContent = `${Math.round(pct)}%`;
  progressFill.style.width = `${Math.min(100, Math.max(0, pct))}%`;
  progressMeta.textContent = meta;
}

function hideUploadProgress(delayMs = 1400) {
  setTimeout(() => progressBanner.classList.add('hidden'), delayMs);
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatAudioDuration(totalSec) {
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '';
  const secs = Math.round(totalSec);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function detectAudioDuration(file) {
  return new Promise((resolve) => {
    if (!file) return resolve('');
    const objUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (val) => {
      URL.revokeObjectURL(objUrl);
      resolve(val);
    };
    audio.onloadedmetadata = () => done(formatAudioDuration(audio.duration));
    audio.onerror = () => done('');
    audio.src = objUrl;
  });
}

function showToast(msg, duration = 3000) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), duration);
}

// ==================== UTF-8 SAFE BASE64 HELPERS ====================
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const clean = b64.replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function fileToBase64(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

// ==================== GITHUB API CLIENT ====================
function requireToken() {
  if (!ghState.token || !ghState.owner || !ghState.repo) {
    showToast('Pehle "GitHub Connect" tab mein apna GitHub Token save karein!');
    switchTab('settings');
    throw new Error('GitHub token missing');
  }
}

function cleanToken() {
  return String(ghState.token || '').replace(/\s+/g, '');
}

async function ghRequest(endpoint, options = {}) {
  requireToken();
  const token = cleanToken();
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...options,
    headers: {
      'Authorization': `token ${token}`,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  if (!res.ok) {
    let errMsg = `GitHub Error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody.message) errMsg += `: ${errBody.message}`;
    } catch {}
    throw new Error(errMsg);
  }
  return res.json();
}

async function ghGetJson(path) {
  const res = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/${path}?ref=${ghState.branch}&t=${Date.now()}`);
  const text = base64ToUtf8(res.content);
  return { data: JSON.parse(text), sha: res.sha };
}

async function ghPutJson(path, jsonObj, sha, commitMessage) {
  const content = utf8ToBase64(JSON.stringify(jsonObj, null, 2));
  const body = {
    message: commitMessage,
    content,
    branch: ghState.branch
  };
  if (sha) body.sha = sha;

  const res = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
  return res.content.sha;
}

async function ghUploadBinaryFile(repoPath, file, commitMessage, onProgress = null) {
  requireToken();

  if (file.size > 24 * 1024 * 1024) {
    throw new Error(`Yeh file bohat bari hai (${formatMB(file.size)}). GitHub direct upload max 24 MB allow karta hai — bari Para files ke liye Archive.org par upload karke Direct URL paste karein (ya MP3 ko 64kbps mein compress kar lein).`);
  }

  if (onProgress) onProgress(5, `Preparing ${file.name} (${formatMB(file.size)})...`);

  // Check if file already exists to obtain sha
  let existingSha = null;
  try {
    const existing = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/${repoPath}?ref=${ghState.branch}`);
    existingSha = existing.sha;
  } catch {
    // File does not exist yet — normal for new upload
  }

  if (onProgress) onProgress(12, `Encoding ${file.name} (${formatMB(file.size)})...`);
  // Yield 1 frame so UI paints 12% before Base64 encoding
  await new Promise((r) => setTimeout(r, 30));
  const base64Content = await fileToBase64(file);

  if (onProgress) onProgress(16, `Connecting to GitHub (${formatMB(file.size)})...`);
  await new Promise((r) => setTimeout(r, 30));

  const payload = JSON.stringify({
    message: commitMessage,
    content: base64Content,
    branch: ghState.branch,
    ...(existingSha ? { sha: existingSha } : {})
  });

  // Smooth live progress ticker while fetch() uploads the MP3 directly to GitHub
  let fakePct = 18;
  const estSeconds = Math.max(4, Math.ceil(file.size / (350 * 1024))); // estimate based on file size
  const stepPerTick = 76 / (estSeconds * 4);
  const ticker = setInterval(() => {
    fakePct = Math.min(94, fakePct + stepPerTick);
    if (onProgress) {
      onProgress(fakePct, `Uploading to GitHub (${formatMB(file.size)})...`);
    }
  }, 250);

  try {
    await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/${repoPath}`, {
      method: 'PUT',
      body: payload
    });
    clearInterval(ticker);
    if (onProgress) onProgress(98, 'Saving link to naats.json...');
  } catch (err) {
    clearInterval(ticker);
    throw err;
  }

  return `https://raw.githubusercontent.com/${ghState.owner}/${ghState.repo}/${ghState.branch}/${repoPath}`;
}

function isAlreadyOnMyGitHub(url) {
  if (!url) return false;
  return url.includes(`raw.githubusercontent.com/${ghState.owner}/${ghState.repo}/`);
}

/**
 * Download an MP3 from an external online URL and automatically upload a permanent copy
 * into the user's own GitHub repository (audio/quran/ or audio/) so it never breaks!
 */
async function mirrorOnlineUrlToGitHub(url, folder, titleHint, onProgress = null) {
  if (!url || isAlreadyOnMyGitHub(url)) {
    return { url, mirrored: false, duration: '' };
  }

  const urlPart = url.split('/').pop()?.split('?')[0] || '';
  const baseName = sanitizeFileName(titleHint || urlPart || 'audio') || 'audio';
  const fileName = baseName.endsWith('.mp3') ? baseName : `${baseName}.mp3`;
  const safeName = `${Date.now()}-${fileName}`;
  const targetPath = `${folder}/${safeName}`;

  // 1. Native Android APK zero-CORS downloader + direct GitHub uploader
  if (window.AndroidBridge && typeof window.AndroidBridge.backupOnlineFileToGitHub === 'function') {
    return await new Promise((resolve, reject) => {
      window.__onNativeMirrorProgress = (pct, meta) => {
        if (onProgress) onProgress(pct, meta || 'Downloading & saving...');
      };
      window.__onNativeMirrorResult = (ok, info) => {
        window.__onNativeMirrorProgress = null;
        window.__onNativeMirrorResult = null;
        if (ok && info) {
          resolve({ url: info, mirrored: true, duration: '' });
        } else {
          reject(new Error(info || 'Mobile download failed'));
        }
      };
      try {
        window.AndroidBridge.backupOnlineFileToGitHub(JSON.stringify({
          sourceUrl: url,
          targetPath,
          commitMsg: `Backup MP3 to GitHub: ${titleHint || fileName}`,
          owner: ghState.owner,
          repo: ghState.repo,
          branch: ghState.branch,
          token: ghState.token
        }));
      } catch (e) {
        reject(new Error(e?.message || 'Native mirror bridge error'));
      }
    });
  }
  if (window.AndroidBridge) {
    throw new Error('Nayi APK (v1.0.40) install karein taake mobile par direct Save to GitHub chale.');
  }

  if (onProgress) onProgress(6, `Downloading MP3 from online link...`);
  const isLocalHost = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const candidates = [];
  if (isLocalHost) {
    candidates.push(`/__proxy?url=${encodeURIComponent(url)}`);
  }
  candidates.push(url);
  candidates.push(`https://corsproxy.io/?url=${encodeURIComponent(url)}`);
  candidates.push(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`);

  let blob = null;
  let lastErr = '';
  for (const cand of candidates) {
    try {
      const res = await fetch(cand, { mode: 'cors' });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        lastErr = 'HTML page mila, direct MP3 nahi';
        continue;
      }
      const candidateBlob = await res.blob();
      if (candidateBlob && candidateBlob.size >= 8192) {
        blob = candidateBlob;
        break;
      }
    } catch (e) {
      lastErr = e?.message || 'CORS blocked';
    }
  }
  if (!blob) {
    throw new Error(`Online MP3 download fail hui (${lastErr || 'CORS block'}). Browser se download kar ke "Upload MP3" use karein.`);
  }
  if (blob.size > 45 * 1024 * 1024) {
    throw new Error(`Online MP3 bohat bari hai (${formatMB(blob.size)}). GitHub max ~45 MB allow karta hai.`);
  }

  const file = new File([blob], fileName, { type: blob.type || 'audio/mpeg' });
  const duration = await detectAudioDuration(file);

  const ghUrl = await ghUploadBinaryFile(
    targetPath,
    file,
    `Backup MP3 to GitHub: ${titleHint || fileName}`,
    onProgress
  );

  return { url: ghUrl, mirrored: true, duration };
}

function sanitizeFileName(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// ==================== TABS & SETTINGS ====================
function switchTab(tabName) {
  document.querySelectorAll('.side-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });

  if (ghState.token) {
    if (tabName === 'quranaudio' && !docs.quranaudio.data) loadQuranAudio();
    if (tabName === 'naats' && !docs.naats.data) loadNaats();
    if (tabName === 'selected' && !docs.selected.data) loadSelected();
    if (tabName === 'durood' && !docs.durood.data) loadDurood();
    if (tabName === 'kalimat' && !docs.kalimat.data) loadKalimat();
    if ((tabName === 'companion' || tabName === 'duas' || tabName === 'layout') && !docs.companion.data) loadCompanion();
    if (tabName === 'masajid') {
      if (!docs.masajid.data) loadMasajid();
      if (!docs.companion.data) loadCompanion();
    }
    if (tabName === 'books' && !docs.books.data) loadBooks();
    if (tabName === 'hadith' && !docs.hadith.data) loadHadith();
  }
}

// 4-Layer Permanent Token Persistence (Native Android SharedPreferences + localStorage + IndexedDB + Cookie)
function saveTokenToBackupStores(cfgObj) {
  const jsonStr = JSON.stringify(cfgObj);
  try {
    if (window.AndroidBridge?.saveAdminConfig) {
      window.AndroidBridge.saveAdminConfig(jsonStr);
    }
  } catch {}
  try { localStorage.setItem(STORAGE_KEY, jsonStr); } catch {}
  try {
    document.cookie = `noor_gh_bak=${encodeURIComponent(jsonStr)}; max-age=31536000; path=/; SameSite=Lax`;
  } catch {}
  try {
    const req = indexedDB.open('noor_admin_vault_db', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(jsonStr, STORAGE_KEY);
    };
  } catch {}
}

function readTokenFromBackupStores() {
  return new Promise((resolve) => {
    // Layer 1: Native Android SharedPreferences (immune to WebView cache/storage cleanup!)
    try {
      if (window.AndroidBridge?.loadAdminConfig) {
        const rawNative = window.AndroidBridge.loadAdminConfig();
        if (rawNative) {
          const parsed = JSON.parse(rawNative);
          if (parsed?.token) return resolve(parsed);
        }
      }
    } catch {}
    // Layer 2: localStorage
    try {
      const ls = localStorage.getItem(STORAGE_KEY);
      if (ls) {
        const parsed = JSON.parse(ls);
        if (parsed?.token) return resolve(parsed);
      }
    } catch {}
    // Try Cookie fallback
    try {
      const m = document.cookie.match(/(?:^|;\s*)noor_gh_bak=([^;]+)/);
      if (m) {
        const parsed = JSON.parse(decodeURIComponent(m[1]));
        if (parsed?.token) return resolve(parsed);
      }
    } catch {}
    // Try IndexedDB fallback
    try {
      const req = indexedDB.open('noor_admin_vault_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const tx = req.result.transaction('kv', 'readonly');
        const g = tx.objectStore('kv').get(STORAGE_KEY);
        g.onsuccess = () => {
          try {
            const parsed = g.result ? JSON.parse(g.result) : null;
            resolve(parsed?.token ? parsed : null);
          } catch { resolve(null); }
        };
        g.onerror = () => resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadSavedConfig() {
  const saved = await readTokenFromBackupStores();
  if (saved) {
    Object.assign(ghState, saved);
    // Keep all 3 backup stores in sync
    saveTokenToBackupStores(ghState);
  }

  document.getElementById('gh-owner').value = ghState.owner;
  document.getElementById('gh-repo').value = ghState.repo;
  document.getElementById('gh-branch').value = ghState.branch;
  document.getElementById('gh-token').value = ghState.token;

  if (ghState.token) {
    testConnection(true);
  }
}

function saveConfig() {
  ghState.owner = document.getElementById('gh-owner').value.trim();
  ghState.repo = document.getElementById('gh-repo').value.trim();
  ghState.branch = document.getElementById('gh-branch').value.trim() || 'main';
  ghState.token = document.getElementById('gh-token').value.replace(/\s+/g, '');

  saveTokenToBackupStores(ghState);
  testConnection(false);
}

async function testConnection(silent = false) {
  try {
    // Strictly verify token authenticity via /user + repo access
    const [user, repo] = await Promise.all([
      ghRequest('/user'),
      ghRequest(`/repos/${ghState.owner}/${ghState.repo}`)
    ]);
    if (repo.permissions && repo.permissions.push === false) {
      throw new Error('Token valid hai lekin isay repo write permission ("repo" scope) nahi mili!');
    }
    connBadge.textContent = `Connected: ${user.login} → ${repo.name}`;
    connBadge.className = 'conn-badge online';
    if (!silent) showToast('GitHub Token verified aur connect ho gaya!');
  } catch (err) {
    connBadge.textContent = 'Invalid Token / Not Connected';
    connBadge.className = 'conn-badge offline';
    if (!silent) showToast(err.message, 5000);
  }
}

// ==================== 0. QURAN SHARIF MP3 (ARABIC / URDU / ARABIC+URDU) ====================
async function loadQuranAudio() {
  const listEl = document.getElementById('qa-admin-list');
  listEl.innerHTML = '<p class="muted">GitHub se Quran MP3 list load ho rahi hai...</p>';
  try {
    docs.quranaudio = await ghGetJson('data/quran_audio.json');
  } catch {
    // First time: file doesn't exist on GitHub yet — start with clean 3-category template
    docs.quranaudio = { data: makeDefaultQuranAudioDoc(), sha: null };
  }
  renderQuranAudioAdmin();
}

function detectSurahFromTextOrUrl(title, url) {
  // Check if title is purely a number like "01", "002", "36" or starts with "001 -"
  const tMatch = String(title || '').trim().match(/^0*(\d{1,3})$/);
  if (tMatch) {
    const s = surahCatalogMap.get(Number(tMatch[1]));
    if (s) return s;
  }
  // Check MP3 filename/URL ending in number like /002.mp3 or /02.mp3
  const uMatch = String(url || '').trim().match(/\/0*(\d{1,3})(?:[^/]*?)\.mp3(\?.*)?$/i);
  if (uMatch) {
    const s = surahCatalogMap.get(Number(uMatch[1]));
    if (s) return s;
  }
  return null;
}

let qaAdminActiveCatId = '';
let qaAdminGroupFilter = 'all'; // 'all' | 'surah' | 'para'

function renderQuranAudioAdmin() {
  const cats = docs.quranaudio.data?.categories || [];
  const listEl = document.getElementById('qa-admin-list');
  if (!cats.length) {
    listEl.innerHTML = '<p class="muted">GitHub connect karke "Load from GitHub" dabayein.</p>';
    return;
  }

  if (!qaAdminActiveCatId || !cats.some((c) => c.id === qaAdminActiveCatId)) {
    qaAdminActiveCatId = cats[0].id;
  }

  const activeCat = cats.find((c) => c.id === qaAdminActiveCatId) || cats[0];
  const allItems = activeCat.items || [];
  const surahCount = allItems.filter((it) => (it.group || 'surah') !== 'para').length;
  const paraCount = allItems.filter((it) => (it.group || 'surah') === 'para').length;
  const filteredItems = allItems.filter((it) => {
    const grp = (it.group || 'surah') === 'para' ? 'para' : 'surah';
    return qaAdminGroupFilter === 'all' || grp === qaAdminGroupFilter;
  });

  const tabsHtml = `
    <div class="qa-admin-tabs">
      ${cats.map((c) => `
        <button type="button" class="qa-admin-tab ${c.id === activeCat.id ? 'active' : ''}" data-qa-tab="${escapeHtml(c.id)}">
          <span>${escapeHtml(c.name)}</span>
          <span class="qa-tab-count">${(c.items || []).length}</span>
        </button>
      `).join('')}
    </div>
    <div class="qa-admin-subfilter">
      <button type="button" class="qa-sub-pill ${qaAdminGroupFilter === 'all' ? 'active' : ''}" data-qa-grp="all">All (${allItems.length})</button>
      <button type="button" class="qa-sub-pill ${qaAdminGroupFilter === 'surah' ? 'active' : ''}" data-qa-grp="surah">Surah-wise (${surahCount})</button>
      <button type="button" class="qa-sub-pill ${qaAdminGroupFilter === 'para' ? 'active' : ''}" data-qa-grp="para">Para-wise (${paraCount})</button>
    </div>
  `;

  listEl.innerHTML = `
    ${tabsHtml}
    <div class="item-box">
      <div class="item-head">
        <div>
          <div class="item-title">${escapeHtml(activeCat.name)} — <span class="rtl-urdu">${escapeHtml(activeCat.nameUrdu)}</span></div>
          <div class="item-meta">Showing ${filteredItems.length} of ${allItems.length} MP3 Files</div>
        </div>
        ${allItems.length > 0 ? `<button class="btn btn-outline btn-sm" data-autoname-cat="${escapeHtml(activeCat.id)}">✨ Auto-Name Surahs</button>` : ''}
      </div>
      ${filteredItems.length === 0 ? '<p class="muted">Is tab mein abhi koi MP3 nahi hai.</p>' : ''}
      ${filteredItems.map((it) => {
        const isExternal = it.audioUrl && !isAlreadyOnMyGitHub(it.audioUrl);
        const grp = (it.group || 'surah') === 'para' ? 'Para' : 'Surah';
        return `
        <div class="sub-naat-row">
          <div>
            <span class="pill-ok" style="background:#E0F2FE;color:#0369A1;">${grp}</span>
            &nbsp; <strong>${escapeHtml(it.title)}</strong> (${escapeHtml(it.titleUrdu || it.title)})
            ${it.reciter ? ` • <span class="muted">${escapeHtml(it.reciter)}</span>` : ''}
            &nbsp; ${it.audioUrl
              ? (isExternal ? '<span class="pill-warn">Online Link</span>' : '<span class="pill-ok">Saved on GitHub ✓</span>')
              : '<span class="pill-warn">No MP3</span>'}
          </div>
          <div class="btn-row">
            ${isExternal ? `<button class="btn btn-backup" data-backup-qa="${escapeHtml(activeCat.id)}::${escapeHtml(it.id)}">☁ Save to GitHub</button>` : ''}
            <button class="btn btn-edit" data-edit-qa="${escapeHtml(activeCat.id)}::${escapeHtml(it.id)}">✏️ Edit</button>
            <button class="btn btn-danger" data-del-qa="${escapeHtml(activeCat.id)}::${escapeHtml(it.id)}">Delete</button>
          </div>
        </div>
      `;
      }).join('')}
    </div>
  `;

  // Category tab switching (Arabic Only / Urdu Only / Arabic + Urdu)
  listEl.querySelectorAll('[data-qa-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      qaAdminActiveCatId = btn.dataset.qaTab;
      renderQuranAudioAdmin();
    });
  });

  // Group sub-filter switching (All / Surah / Para)
  listEl.querySelectorAll('[data-qa-grp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      qaAdminGroupFilter = btn.dataset.qaGrp;
      renderQuranAudioAdmin();
    });
  });

  // One-Click Auto-Name all numbered items (01, 02, 03...) into real Surah English & Urdu names!
  listEl.querySelectorAll('[data-autoname-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const catId = btn.dataset.autonameCat;
      const cat = docs.quranaudio.data.categories.find((c) => c.id === catId);
      if (!cat || !cat.items?.length) return;

      if (!surahCatalogMap.size) await loadSurahCatalog();

      let updated = 0;
      for (const it of cat.items) {
        const s = detectSurahFromTextOrUrl(it.title, it.audioUrl);
        if (s) {
          it.title = `${String(s.number).padStart(3, '0')} - Surah ${s.name}`;
          it.titleUrdu = s.nameUrdu;
          updated++;
        }
      }

      if (updated === 0) {
        return showToast('Koi numbered item (01, 02...) nahi mila.');
      }

      btn.disabled = true;
      try {
        docs.quranaudio.sha = await ghPutJson('data/quran_audio.json', docs.quranaudio.data, docs.quranaudio.sha, `Auto-name ${updated} Surahs in ${cat.name}`);
        renderQuranAudioAdmin();
        showToast(`✓ ${updated} Surahs ke English aur Urdu naam automatic set ho gaye!`);
      } catch (err) {
        showToast(err.message, 4500);
      } finally {
        btn.disabled = false;
      }
    });
  });

  // Backup existing online link to user's own GitHub
  listEl.querySelectorAll('[data-backup-qa]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [catId, itemId] = btn.dataset.backupQa.split('::');
      const cat = docs.quranaudio.data.categories.find((c) => c.id === catId);
      const item = cat?.items?.find((it) => it.id === itemId);
      if (!item || !item.audioUrl) return;
      btn.disabled = true;
      try {
        const mirrored = await mirrorOnlineUrlToGitHub(
          item.audioUrl,
          'audio/quran',
          item.title,
          (pct, meta) => showUploadProgress(`☁ Backing up: ${item.title}`, pct, meta)
        );
        item.audioUrl = mirrored.url;
        if (mirrored.duration && (!item.duration || item.duration === 'MP3')) {
          item.duration = mirrored.duration;
        }
        docs.quranaudio.sha = await ghPutJson('data/quran_audio.json', docs.quranaudio.data, docs.quranaudio.sha, `Backup Quran MP3 to GitHub: ${item.title}`);
        showUploadProgress(`✓ Backed up to GitHub`, 100, item.title);
        hideUploadProgress(1800);
        renderQuranAudioAdmin();
        showToast('MP3 ab aapke apne GitHub par permanent save ho gayi!');
      } catch (err) {
        showUploadProgress('✕ Backup Failed', 0, `${err.message} (Is website ne direct download block kiya ho sakta hai — file download karke upload karein)`);
        hideUploadProgress(5500);
        showToast(err.message, 5000);
      } finally {
        btn.disabled = false;
      }
    });
  });

  // Edit Quran MP3 Item
  listEl.querySelectorAll('[data-edit-qa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [catId, itemId] = btn.dataset.editQa.split('::');
      openEditModal('quranaudio', catId, itemId);
    });
  });

  listEl.querySelectorAll('[data-del-qa]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Quran MP3 ko delete karein?')) return;
      const [catId, itemId] = btn.dataset.delQa.split('::');
      const cat = docs.quranaudio.data.categories.find((c) => c.id === catId);
      if (!cat) return;
      cat.items = (cat.items || []).filter((it) => it.id !== itemId);
      try {
        docs.quranaudio.sha = await ghPutJson('data/quran_audio.json', docs.quranaudio.data, docs.quranaudio.sha, 'Delete Quran MP3');
        renderQuranAudioAdmin();
        showToast('Quran MP3 delete ho gayi!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

function cleanTitleFromFilename(filename) {
  return filename
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function handleSaveQuranAudio() {
  if (!docs.quranaudio.data) await loadQuranAudio();

  const catId = document.getElementById('qa-cat-select').value;
  const group = document.getElementById('qa-group-select')?.value || 'surah';
  const manualTitle = document.getElementById('qa-title').value.trim();
  const manualTitleUrdu = document.getElementById('qa-title-urdu').value.trim();
  const reciter = document.getElementById('qa-reciter').value.trim();
  const manualDuration = document.getElementById('qa-duration').value.trim();
  const manualAudioUrl = document.getElementById('qa-audio-url').value.trim();
  const filesList = Array.from(document.getElementById('qa-mp3-file').files || []);

  if (filesList.length === 0 && !manualAudioUrl) {
    return showToast('Ek ya zyada MP3 files select karein ya audio URL dalein!');
  }
  if (filesList.length <= 1 && !manualTitle && filesList.length === 0) {
    return showToast('Surah ya Para ka title zaroor likhein!');
  }

  // Sort multiple files naturally (1, 2, 3... 10, 11... 30)
  filesList.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  const cat = docs.quranaudio.data.categories.find((c) => c.id === catId);
  if (!cat) return showToast('Category not found');
  cat.items = cat.items || [];

  const btn = document.getElementById('btn-save-qa');
  btn.disabled = true;

  try {
    if (filesList.length > 0) {
      let uploadedCount = 0;
      const total = filesList.length;

      for (let i = 0; i < total; i++) {
        const file = filesList[i];
        const rawClean = cleanTitleFromFilename(file.name);
        let autoTitle = (total === 1 && manualTitle) ? manualTitle : rawClean;
        let autoTitleUrdu = (total === 1 && manualTitleUrdu) ? manualTitleUrdu : autoTitle;

        if (total > 1 || !manualTitle) {
          if (group === 'para') {
            const pMatch = rawClean.match(/\b0*(\d{1,2})\b/);
            const p = pMatch ? paraCatalogMap.get(Number(pMatch[1])) : null;
            if (p) {
              autoTitle = `Para ${String(p.number).padStart(2, '0')} - ${p.name}`;
              autoTitleUrdu = p.nameUrdu;
            }
          } else {
            const matchedSurah = detectSurahFromTextOrUrl(rawClean, '/' + file.name);
            if (matchedSurah) {
              autoTitle = `${String(matchedSurah.number).padStart(3, '0')} - Surah ${matchedSurah.name}`;
              autoTitleUrdu = matchedSurah.nameUrdu;
            }
          }
        }
        const detectedDur = (total === 1 && manualDuration) ? manualDuration : (await detectAudioDuration(file)) || 'MP3';

        const safeName = `${Date.now()}-${sanitizeFileName(file.name)}`;
        const audioUrl = await ghUploadBinaryFile(
          `audio/quran/${safeName}`,
          file,
          `Upload Quran MP3 (${catId}): ${autoTitle}`,
          (pct, meta) => {
            showUploadProgress(`⬆ (${i + 1}/${total}) ${autoTitle}`, pct, meta);
            document.getElementById('qa-mp3-status').textContent = `Uploading ${i + 1} / ${total}: ${file.name} (${Math.round(pct)}%)`;
          }
        );

        cat.items.push({
          id: `qa-${Date.now()}-${i}`,
          group,
          title: autoTitle,
          titleUrdu: autoTitleUrdu,
          reciter,
          duration: detectedDur,
          audioUrl
        });
        uploadedCount++;

        // Save checkpoint every 5 files (or on the last file) so progress is never lost
        if (uploadedCount % 5 === 0 || i === total - 1) {
          docs.quranaudio.sha = await ghPutJson(
            'data/quran_audio.json',
            docs.quranaudio.data,
            docs.quranaudio.sha,
            `Add ${uploadedCount} Quran MP3(s) to ${cat.name}`
          );
          renderQuranAudioAdmin();
        }
      }

      showUploadProgress(`✓ Complete (${uploadedCount}/${total} Uploaded)`, 100, 'Tamam Quran MP3s GitHub par save ho gayin!');
      hideUploadProgress(2200);
      document.getElementById('qa-mp3-status').textContent = `✓ ${uploadedCount} MP3 file(s) GitHub par save ho gayin!`;
      showToast(`${uploadedCount} Quran MP3 file(s) successfully upload ho gayin!`);
    } else {
      // Single direct URL entry — auto-mirror to user's own GitHub if checkbox is checked!
      let finalUrl = manualAudioUrl;
      let finalDur = manualDuration || 'MP3';
      const shouldMirror = document.getElementById('qa-mirror-gh')?.checked;

      if (shouldMirror && !isAlreadyOnMyGitHub(manualAudioUrl)) {
        try {
          const mirrored = await mirrorOnlineUrlToGitHub(
            manualAudioUrl,
            'audio/quran',
            manualTitle,
            (pct, meta) => showUploadProgress(`☁ Saving to GitHub: ${manualTitle}`, pct, meta)
          );
          finalUrl = mirrored.url;
          if (mirrored.duration && !manualDuration) finalDur = mirrored.duration;
          showUploadProgress(`✓ Saved on Your GitHub`, 100, manualTitle);
          hideUploadProgress(1800);
        } catch (mirrorErr) {
          hideUploadProgress(400);
          showToast(`Auto-backup blocked (${mirrorErr.message}) — original online link save kar diya gaya.`, 5000);
        }
      }

      cat.items.push({
        id: `qa-${Date.now()}`,
        group,
        title: manualTitle,
        titleUrdu: manualTitleUrdu || manualTitle,
        reciter,
        duration: finalDur,
        audioUrl: finalUrl
      });
      docs.quranaudio.sha = await ghPutJson('data/quran_audio.json', docs.quranaudio.data, docs.quranaudio.sha, `Add Quran MP3: ${manualTitle}`);
      renderQuranAudioAdmin();
      showToast(isAlreadyOnMyGitHub(finalUrl) ? 'MP3 aapke apne GitHub par backup aur save ho gayi!' : 'Quran MP3 link GitHub par save ho gaya!');
    }

    resetQuranAudioFormFields();
  } catch (err) {
    showUploadProgress('✕ Upload Failed', 0, err.message);
    hideUploadProgress(5000);
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
}

// ==================== 1. NAAT SHARIF & MP3 UPLOAD ====================
async function loadNaats() {
  const listEl = document.getElementById('naats-admin-list');
  listEl.innerHTML = '<p class="muted">GitHub se Naats load ho rahi hain...</p>';
  try {
    docs.naats = await ghGetJson('data/naats.json');
    renderNaatsAdmin();
  } catch (err) {
    listEl.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

// ==================== ROMAN URDU / SINDHI -> SCRIPT CONVERTER ====================
const SINDHI_WORD_MAP = {
  allah: 'الله', allahu: 'اللهُ', ya: 'يا', nabi: 'نبي', rasool: 'رسول', rasul: 'رسول',
  muhammad: 'محمد', ahmad: 'احمد', salam: 'سلام', salaam: 'سلام', alaika: 'عليڪ',
  alikum: 'عليڪم', alaikum: 'عليڪم', assalamu: 'السلام', madina: 'مدينو', madinah: 'مدينه',
  madine: 'مديني', makkah: 'مڪه', khuda: 'خدا', khudaya: 'خدايا', maula: 'مولا',
  dil: 'دل', badal: 'بدل', de: 'ڏي', duniya: 'دنيا', jahan: 'جهان', sabh: 'سڀ',
  sab: 'سڀ', jo: 'جو', ji: 'جي', ja: 'جا', je: 'جي', mein: '۾', me: '۾', maan: 'مان',
  te: 'تي', san: 'سان', khe: 'کي', khay: 'کي', aahe: 'آهي', ahe: 'آهي', aahin: 'آهن',
  ahin: 'آهن', tho: 'ٿو', thi: 'ٿي', tha: 'ٿا', hundo: 'هوندو', kare: 'ڪري',
  kar: 'ڪر', karo: 'ڪريو', shukar: 'شڪر', pyaro: 'پيارو', sohno: 'سهڻو',
  sonho: 'سهڻو', wado: 'وڏو', hik: 'هڪ', chan: 'چنڊ', chann: 'چنڊ', sindh: 'سنڌ',
  sindhi: 'سنڌي', sain: 'سائين', paigham: 'پيغام', noor: 'نور', islam: 'اسلام',
  durood: 'درود', pak: 'پاڪ', haq: 'حق', rehmat: 'رحمت', rahmat: 'رحمت', karam: 'ڪرم',
  fazal: 'فضل', fazl: 'فضل', farma: 'فرما', dua: 'دعا', munhinjo: 'منهنجو',
  munhinji: 'منهنجي', tunhinjo: 'تنهنجو', tunhinji: 'تنهنجي', panhinjo: 'پنهنجو',
  ke: 'کي', ki: 'جي', ka: 'جو', ko: 'ڪو', na: 'نه', nahin: 'نه', naa: 'نه',
  ae: 'اي', ay: 'اي', ho: 'هو', hai: 'آهي', mera: 'منهنجو', meri: 'منهنجي',
  tera: 'تنهنجو', teri: 'تنهنجي', sada: 'سدا', wafa: 'وفا', ishq: 'عشق',
  ummat: 'امت', shafaat: 'شفاعت', jannat: 'جنت', roza: 'روضو', gunbad: 'گنبد',
  sabz: 'سبز', aqa: 'آقا', aaqa: 'آقا', mustafa: 'مصطفيٰ', mujtaba: 'مجتبيٰ'
};

function romanWordToSindhi(word) {
  const lower = String(word || '').toLowerCase();
  if (!lower) return word;
  if (SINDHI_WORD_MAP[lower]) return SINDHI_WORD_MAP[lower];

  let out = '';
  let i = 0;
  const dig = [
    ['chh', 'ڇ'], ['tth', 'ٺ'], ['ddh', 'ڍ'], ['bhh', 'ڀ'],
    ['bh', 'ڀ'], ['ph', 'ڦ'], ['th', 'ٿ'], ['dh', 'ڌ'],
    ['jh', 'جھ'], ['ch', 'چ'], ['kh', 'خ'], ['gh', 'غ'],
    ['sh', 'ش'], ['ng', 'ڱ'], ['ny', 'ڃ'], ['gn', 'ڱ'],
    ['dd', 'ڏ'], ['tt', 'ٽ'], ['rr', 'ڙ'], ['ee', 'ي'],
    ['oo', 'و'], ['aa', 'ا']
  ];
  const single = {
    b: 'ب', p: 'پ', t: 'ت', j: 'ج', d: 'د', r: 'ر', z: 'ز',
    s: 'س', f: 'ف', q: 'ق', k: 'ڪ', g: 'گ', l: 'ل', m: 'م',
    n: 'ن', w: 'و', v: 'و', h: 'ه', y: 'ي', c: 'س', x: 'ڪس'
  };

  while (i < lower.length) {
    if (i === 0) {
      if (lower.startsWith('aa')) { out += 'آ'; i += 2; continue; }
      if ('aeiou'.includes(lower[0])) {
        if (lower.startsWith('ai') || lower.startsWith('ay')) { out += 'اي'; i += 2; continue; }
        if (lower.startsWith('au') || lower.startsWith('ou')) { out += 'او'; i += 2; continue; }
        out += 'ا';
        if (lower[0] === 'u' || lower[0] === 'o') out += 'و';
        if (lower[0] === 'i' || lower[0] === 'e') out += 'ي';
        i += 1;
        continue;
      }
    }

    let matched = false;
    for (const [pat, rep] of dig) {
      if (lower.startsWith(pat, i)) {
        out += rep;
        i += pat.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const ch = lower[i];
    if (single[ch]) {
      out += single[ch];
    } else if (ch === 'u' || ch === 'o') {
      out += 'و';
    } else if (ch === 'i' || ch === 'e') {
      if (i === lower.length - 1 || lower[i + 1] !== 'a') out += 'ي';
    } else if (ch === 'a' && i === lower.length - 1) {
      out += 'ا';
    }
    i += 1;
  }
  return out || word;
}

function romanPhraseToSindhi(phrase) {
  return String(phrase || '').replace(/[a-zA-Z']+/g, (w) => romanWordToSindhi(w));
}

async function transliteratePhraseByLang(phrase, lang = 'ur') {
  const clean = String(phrase || '').trim();
  if (!clean || !/[a-zA-Z]/.test(clean)) return phrase;
  if (lang === 'sd') {
    return romanPhraseToSindhi(clean);
  }
  try {
    const url = `https://inputtools.google.com/request?text=${encodeURIComponent(clean)}&itc=ur-t-i0-und&num=1&cp=0&cs=1&ie=utf-8&oe=utf-8`;
    const res = await fetch(url);
    if (!res.ok) return phrase;
    const json = await res.json();
    const out = json?.[1]?.[0]?.[1]?.[0];
    return typeof out === 'string' && out.trim() ? out : phrase;
  } catch {
    return phrase;
  }
}

async function convertLinesRomanByLang(text, lang = 'ur') {
  const lines = String(text || '').split('\n');
  const converted = await Promise.all(lines.map(async (line) => {
    if (!/[a-zA-Z]/.test(line)) return line;
    const tsMatch = line.match(/^(\s*\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*)(.*)$/);
    const prefix = tsMatch ? tsMatch[1] : '';
    const body = tsMatch ? tsMatch[2] : line;
    if (!/[a-zA-Z]/.test(body)) return line;
    const leadMatch = body.match(/^([.,،!?\s]*)/);
    const trailMatch = body.match(/([.,،!?\s]*)$/);
    const lead = leadMatch ? leadMatch[1] : '';
    const trail = trailMatch ? trailMatch[1] : '';
    const core = body.slice(lead.length, body.length - trail.length).trim();
    if (!core || !/[a-zA-Z]/.test(core)) return line;
    const targetCore = await transliteratePhraseByLang(core, lang);
    return `${prefix}${targetCore}${trail || (lead.trim() ? lead.trim() : '')}`;
  }));
  return converted.join('\n');
}

function attachRomanScriptConverterTools(textareaId, checkboxId, convertBtnId, langSelectId, undoBtnId = '') {
  const ta = document.getElementById(textareaId);
  const chk = document.getElementById(checkboxId);
  const btn = document.getElementById(convertBtnId);
  const langSel = document.getElementById(langSelectId);
  const undoBtn = undoBtnId ? document.getElementById(undoBtnId) : null;
  if (!ta) return;

  let prevSnapshot = '';
  const getLang = () => langSel?.value || 'ur';

  const runFullConvert = async () => {
    const raw = ta.value || '';
    if (!raw.trim()) return showToast('Pehle kuch text likhein ya paste karein.');
    if (!/[a-zA-Z]/.test(raw)) return showToast('Ye text pehle se hi Urdu / Sindhi mein hai!');
    prevSnapshot = raw;
    const lang = getLang();
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Converting...'; }
    try {
      ta.value = await convertLinesRomanByLang(raw, lang);
      if (undoBtn) undoBtn.classList.remove('hidden');
      showToast(lang === 'sd' ? '✨ Text سنڌي (Sindhi) mein convert ho gaya!' : '✨ Text اردو (Urdu) mein convert ho gaya!');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '✨ Roman → Convert'; }
    }
  };

  btn?.addEventListener('click', runFullConvert);
  undoBtn?.addEventListener('click', () => {
    if (!prevSnapshot) return;
    ta.value = prevSnapshot;
    prevSnapshot = '';
    undoBtn.classList.add('hidden');
  });

  // Live auto-convert pasted Roman text when checkbox is enabled
  ta.addEventListener('paste', () => {
    if (!chk?.checked) return;
    setTimeout(async () => {
      if (/[a-zA-Z]/.test(ta.value || '')) {
        prevSnapshot = ta.value;
        ta.value = await convertLinesRomanByLang(ta.value, getLang());
        if (undoBtn) undoBtn.classList.remove('hidden');
      }
    }, 30);
  });

  // Live auto-convert current Roman word as user types Space or Enter
  ta.addEventListener('keydown', (e) => {
    if (!chk?.checked) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    const pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return;
    const val = ta.value;
    const before = val.slice(0, pos);
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineBefore = before.slice(lineStart);
    const wordMatch = lineBefore.match(/([a-zA-Z][a-zA-Z']*)$/);
    if (!wordMatch) return;
    const word = wordMatch[1];
    const startIdx = pos - word.length;
    transliteratePhraseByLang(word, getLang()).then((outWord) => {
      if (!outWord || outWord === word) return;
      const curVal = ta.value;
      const expectedEnd = startIdx + word.length;
      if (curVal.slice(startIdx, expectedEnd) !== word) return;
      const after = curVal.slice(expectedEnd);
      const curCursor = ta.selectionStart;
      ta.value = curVal.slice(0, startIdx) + outWord + after;
      const delta = outWord.length - word.length;
      const newPos = Math.max(0, curCursor + delta);
      ta.setSelectionRange(newPos, newPos);
    });
  });
}

attachRomanScriptConverterTools('naat-lyrics', 'naat-auto-urdu', 'btn-convert-naat-urdu', 'naat-script-lang', 'btn-undo-naat-urdu');
attachRomanScriptConverterTools('edit-lyrics', 'edit-auto-urdu', 'btn-convert-edit-urdu', 'edit-script-lang');

document.getElementById('btn-convert-title-urdu')?.addEventListener('click', async () => {
  const titleEn = document.getElementById('naat-title')?.value.trim() || '';
  const titleUrEl = document.getElementById('naat-title-urdu');
  const lang = document.getElementById('naat-script-lang')?.value || 'ur';
  if (!titleUrEl) return;
  const src = /[a-zA-Z]/.test(titleUrEl.value) ? titleUrEl.value.trim() : titleEn;
  if (!src) return showToast('Pehle English ya Urdu box mein title likhein.');
  titleUrEl.value = await transliteratePhraseByLang(src, lang);
  showToast(lang === 'sd' ? '✨ Title سنڌي mein convert ho gaya!' : '✨ Title اردو mein convert ho gaya!');
});

let activeNaatReciterTab = '';
let naatAdminSearchQuery = '';

document.getElementById('naat-admin-search')?.addEventListener('input', (e) => {
  naatAdminSearchQuery = e.target.value || '';
  renderNaatsAdmin();
});

document.getElementById('btn-naat-show-all')?.addEventListener('click', () => {
  activeNaatReciterTab = '__ALL__';
  renderNaatsAdmin();
});

function renderNaatsAdmin() {
  const reciters = docs.naats.data?.reciters || [];
  const selectEl = document.getElementById('naat-reciter-select');
  const prevSelectVal = selectEl?.value || '';
  selectEl.innerHTML = reciters.map((r) =>
    `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${escapeHtml(r.nameUrdu)})</option>`
  ).join('');

  const tabsEl = document.getElementById('naat-reciter-tabs');
  const showAllBtn = document.getElementById('btn-naat-show-all');
  const listEl = document.getElementById('naats-admin-list');
  if (!reciters.length) {
    if (tabsEl) {
      tabsEl.classList.add('hidden');
      tabsEl.innerHTML = '';
    }
    if (showAllBtn) showAllBtn.classList.add('hidden');
    listEl.innerHTML = '<p class="muted">Abhi koi Naat Khawan nahi hai.</p>';
    return;
  }

  // Keep valid selected tab or default to 1st Naat Khawan
  if (!activeNaatReciterTab || (activeNaatReciterTab !== '__ALL__' && !reciters.some((r) => r.id === activeNaatReciterTab))) {
    activeNaatReciterTab = reciters[0].id;
  }
  if (prevSelectVal && reciters.some((r) => r.id === prevSelectVal)) {
    selectEl.value = prevSelectVal;
  } else if (activeNaatReciterTab !== '__ALL__') {
    selectEl.value = activeNaatReciterTab;
  }

  const totalNaatsCount = reciters.reduce((sum, r) => sum + (r.naats?.length || 0), 0);
  if (showAllBtn) {
    showAllBtn.classList.remove('hidden');
    showAllBtn.textContent = `📋 Sab (${totalNaatsCount})`;
    showAllBtn.classList.toggle('active', activeNaatReciterTab === '__ALL__');
  }

  if (tabsEl) {
    tabsEl.classList.remove('hidden');
    tabsEl.innerHTML = reciters.map((r) => `
      <button type="button" class="naat-reciter-tab ${activeNaatReciterTab === r.id ? 'active' : ''}" data-reciter-tab="${escapeHtml(r.id)}">
        <div class="naat-tab-main">
          <span class="naat-tab-icon">🎙️</span>
          <div class="naat-tab-text">
            <div class="naat-tab-en">${escapeHtml(r.name)}</div>
            <div class="naat-tab-ur">${escapeHtml(r.nameUrdu || '')}</div>
          </div>
        </div>
        <span class="qa-tab-count">${(r.naats || []).length}</span>
      </button>
    `).join('');

    tabsEl.querySelectorAll('[data-reciter-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        activeNaatReciterTab = tabBtn.dataset.reciterTab;
        if (activeNaatReciterTab !== '__ALL__' && selectEl) {
          selectEl.value = activeNaatReciterTab;
        }
        renderNaatsAdmin();
      });
    });
  }

  const q = naatAdminSearchQuery.trim().toLowerCase();
  const visibleReciters = activeNaatReciterTab === '__ALL__'
    ? reciters
    : reciters.filter((r) => r.id === activeNaatReciterTab);

  listEl.innerHTML = visibleReciters.map((r) => {
    const filteredNaats = q
      ? (r.naats || []).filter((n) =>
          String(n.title || '').toLowerCase().includes(q) ||
          String(n.titleUrdu || '').toLowerCase().includes(q)
        )
      : (r.naats || []);
    return `
    <div class="item-box">
      <div class="item-head">
        <div>
          <div class="item-title">${escapeHtml(r.name)} — <span class="rtl-urdu">${escapeHtml(r.nameUrdu)}</span></div>
          <div class="item-meta">${filteredNaats.length}${q ? ` / ${(r.naats || []).length}` : ''} Naats</div>
        </div>
        <button class="btn btn-danger" data-del-reciter="${escapeHtml(r.id)}">Delete Folder</button>
      </div>
      ${filteredNaats.length ? filteredNaats.map((n) => {
        const isExternal = Boolean(n.audioUrl && !isAlreadyOnMyGitHub(n.audioUrl));
        return `
        <div class="sub-naat-row">
          <div>
            <strong>${escapeHtml(n.title)}</strong> (${escapeHtml(n.titleUrdu)})
            &nbsp; ${n.audioUrl
              ? (isExternal ? '<span class="pill-warn">Online Link</span>' : '<span class="pill-ok">Saved on GitHub ✓</span>')
              : '<span class="pill-warn">No MP3 Yet</span>'}
            ${/\[\d{1,2}:\d{2}/.test(n.lyrics || '') ? ' <span class="pill-ok">Synced ✓</span>' : ''}
          </div>
          <div class="btn-row">
            ${isExternal ? `<button class="btn btn-backup" data-backup-naat="${escapeHtml(r.id)}::${escapeHtml(n.id)}">☁ Save to GitHub</button>` : ''}
            ${n.audioUrl && n.lyrics ? `<button class="btn btn-gold btn-sm" data-sync-naat="${escapeHtml(r.id)}::${escapeHtml(n.id)}">⏱ Sync Lyrics</button>` : ''}
            <label class="btn btn-outline btn-sm" style="cursor:pointer;">
              ⬆ Upload MP3
              <input type="file" accept=".mp3,audio/*" style="display:none;" data-quick-mp3="${escapeHtml(r.id)}::${escapeHtml(n.id)}" />
            </label>
            <button class="btn btn-edit" data-edit-naat="${escapeHtml(r.id)}::${escapeHtml(n.id)}">✏️ Edit</button>
            <button class="btn btn-danger" data-del-naat="${escapeHtml(r.id)}::${escapeHtml(n.id)}">Delete</button>
          </div>
        </div>
      `;
      }).join('') : '<p class="muted" style="padding:0.4rem 0;">Is tab mein koi Naat nahi mili.</p>'}
    </div>
  `;
  }).join('');

  // 1-click backup of external Online Link Naat MP3 to user's own GitHub repo
  listEl.querySelectorAll('[data-backup-naat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [reciterId, naatId] = btn.dataset.backupNaat.split('::');
      const reciter = docs.naats.data.reciters.find((r) => r.id === reciterId);
      const naat = reciter?.naats?.find((n) => n.id === naatId);
      if (!naat || !naat.audioUrl) return;
      btn.disabled = true;
      btn.textContent = '⏳ Saving...';
      try {
        const mirrored = await mirrorOnlineUrlToGitHub(
          naat.audioUrl,
          'audio',
          naat.title,
          (pct, meta) => showUploadProgress(`☁ Saving to GitHub: ${naat.title}`, pct, meta)
        );
        naat.audioUrl = mirrored.url;
        if (mirrored.duration) naat.duration = mirrored.duration;
        docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, `Backup Naat MP3 to GitHub: ${naat.title}`);
        showUploadProgress('✓ Saved on Your GitHub!', 100, naat.title);
        hideUploadProgress(1800);
        renderNaatsAdmin();
        showToast(`☁ "${naat.title}" aapke GitHub mein hamesha ke liye save ho gayi!`);
      } catch (err) {
        hideUploadProgress(400);
        btn.disabled = false;
        btn.textContent = '☁ Save to GitHub';
        showToast(err.message, 5500);
      }
    });
  });

  // Quick MP3 upload for existing Naat
  listEl.querySelectorAll('[data-quick-mp3]').forEach((input) => {
    input.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const [reciterId, naatId] = input.dataset.quickMp3.split('::');
      try {
        const detectedDur = await detectAudioDuration(file);
        const safeName = `${Date.now()}-${sanitizeFileName(file.name)}`;
        const rawUrl = await ghUploadBinaryFile(
          `audio/${safeName}`,
          file,
          `Upload Naat MP3: ${safeName}`,
          (pct, meta) => showUploadProgress(`⬆ Uploading: ${file.name}`, pct, meta)
        );
        const reciter = docs.naats.data.reciters.find((r) => r.id === reciterId);
        const naat = reciter?.naats.find((n) => n.id === naatId);
        if (naat) {
          naat.audioUrl = rawUrl;
          if (detectedDur) naat.duration = detectedDur;
          docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, `Attach MP3 to ${naat.title}`);
          showUploadProgress(`✓ Complete: ${file.name}`, 100, `GitHub par upload aur save ho gaya!${detectedDur ? ` (${detectedDur})` : ''}`);
          hideUploadProgress(1800);
          renderNaatsAdmin();
          showToast('MP3 GitHub par upload aur link save ho gaya!');
        }
      } catch (err) {
        showUploadProgress(`✕ Upload Failed`, 0, err.message);
        hideUploadProgress(6000);
        showToast(err.message, 6000);
      } finally {
        e.target.value = '';
      }
    });
  });

  // Open Live Lyrics Sync Studio
  listEl.querySelectorAll('[data-sync-naat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [reciterId, naatId] = btn.dataset.syncNaat.split('::');
      openLyricsSyncModal(reciterId, naatId);
    });
  });

  // Delete Reciter
  listEl.querySelectorAll('[data-del-reciter]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Naat Khawan aur uski tamam Naats ko delete karein?')) return;
      docs.naats.data.reciters = docs.naats.data.reciters.filter((r) => r.id !== btn.dataset.delReciter);
      try {
        docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, 'Delete Naat Khawan');
        renderNaatsAdmin();
        showToast('Naat Khawan delete ho gaya!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });

  // Edit Naat
  listEl.querySelectorAll('[data-edit-naat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [reciterId, naatId] = btn.dataset.editNaat.split('::');
      openEditModal('naats', reciterId, naatId);
    });
  });

  // Delete Naat
  listEl.querySelectorAll('[data-del-naat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Naat ko delete karein?')) return;
      const [reciterId, naatId] = btn.dataset.delNaat.split('::');
      const reciter = docs.naats.data.reciters.find((r) => r.id === reciterId);
      if (!reciter) return;
      reciter.naats = reciter.naats.filter((n) => n.id !== naatId);
      try {
        docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, 'Delete Naat');
        renderNaatsAdmin();
        showToast('Naat delete ho gayi!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

async function handleAddReciter() {
  if (!docs.naats.data) await loadNaats();
  const name = document.getElementById('reciter-name').value.trim();
  const nameUrdu = document.getElementById('reciter-urdu').value.trim();
  const subtitle = document.getElementById('reciter-sub').value.trim() || 'ثناء خوانِ رسول ﷺ';
  if (!name || !nameUrdu) return showToast('English aur Urdu naam dono likhein!');

  const id = sanitizeFileName(name) || `reciter-${Date.now()}`;
  docs.naats.data.reciters.push({ id, name, nameUrdu, subtitle, naats: [] });

  try {
    docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, `Add Naat Khawan: ${name}`);
    activeNaatReciterTab = id;
    document.getElementById('reciter-name').value = '';
    document.getElementById('reciter-urdu').value = '';
    document.getElementById('reciter-sub').value = '';
    renderNaatsAdmin();
    showToast('Naya Naat Khawan GitHub par save ho gaya!');
  } catch (err) {
    showToast(err.message, 4500);
  }
}

async function handleSaveNaat() {
  if (!docs.naats.data) await loadNaats();
  const reciterId = document.getElementById('naat-reciter-select').value;
  const title = document.getElementById('naat-title').value.trim();
  const titleUrdu = document.getElementById('naat-title-urdu').value.trim();
  const duration = document.getElementById('naat-duration').value.trim() || '05:00';
  let lyrics = document.getElementById('naat-lyrics').value.trim();
  if (lyrics && /[a-zA-Z]/.test(lyrics) && document.getElementById('naat-auto-urdu')?.checked) {
    const lang = document.getElementById('naat-script-lang')?.value || 'ur';
    lyrics = await convertLinesRomanByLang(lyrics, lang);
    document.getElementById('naat-lyrics').value = lyrics;
  }
  let audioUrl = document.getElementById('naat-audio-url').value.trim();
  const mp3File = document.getElementById('naat-mp3-file').files?.[0];

  if (!reciterId || !title || !titleUrdu) {
    return showToast('Naat Khawan aur Naat ka naam zaroor likhein!');
  }

  const btn = document.getElementById('btn-save-naat');
  btn.disabled = true;

  try {
    if (mp3File) {
      document.getElementById('mp3-status').textContent = `Uploading ${mp3File.name} to GitHub...`;
      const safeName = `${Date.now()}-${sanitizeFileName(mp3File.name)}`;
      audioUrl = await ghUploadBinaryFile(
        `audio/${safeName}`,
        mp3File,
        `Upload Naat MP3: ${title}`,
        (pct, meta) => {
          showUploadProgress(`⬆ Uploading: ${mp3File.name}`, pct, meta);
          document.getElementById('mp3-status').textContent = `${Math.round(pct)}% — ${meta}`;
        }
      );
      document.getElementById('naat-audio-url').value = audioUrl;
      document.getElementById('mp3-status').textContent = `Uploaded ✓ (${safeName})`;
    } else if (audioUrl && document.getElementById('naat-mirror-gh')?.checked && !isAlreadyOnMyGitHub(audioUrl)) {
      try {
        const mirrored = await mirrorOnlineUrlToGitHub(
          audioUrl,
          'audio',
          title,
          (pct, meta) => showUploadProgress(`☁ Saving to GitHub: ${title}`, pct, meta)
        );
        audioUrl = mirrored.url;
        showUploadProgress(`✓ Saved on Your GitHub`, 100, title);
        hideUploadProgress(1800);
      } catch (mirrorErr) {
        hideUploadProgress(400);
        showToast(`Auto-backup skipped (${mirrorErr.message}) — original link save ho gaya.`, 4500);
      }
    }

    const reciter = docs.naats.data.reciters.find((r) => r.id === reciterId);
    reciter.naats.push({
      id: `naat-${Date.now()}`,
      title,
      titleUrdu,
      duration,
      audioUrl,
      lyrics
    });

    docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, `Add Naat: ${title}`);
    activeNaatReciterTab = reciterId;
    if (mp3File) {
      showUploadProgress(`✓ Complete: ${mp3File.name}`, 100, 'GitHub par upload aur save ho gaya!');
      hideUploadProgress(1800);
    }
    document.getElementById('naat-title').value = '';
    document.getElementById('naat-title-urdu').value = '';
    document.getElementById('naat-duration').value = '';
    document.getElementById('naat-audio-url').value = '';
    document.getElementById('naat-lyrics').value = '';
    document.getElementById('naat-mp3-file').value = '';
    renderNaatsAdmin();
    showToast('Naat aur MP3 GitHub par save ho gayi! App refresh karke play karein.');
  } catch (err) {
    hideUploadProgress(400);
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
}

// ==================== 2. SELECTED SURAHS ====================
async function loadSelected() {
  const listEl = document.getElementById('selected-admin-list');
  listEl.innerHTML = '<p class="muted">GitHub se Selected Surahs load ho rahi hain...</p>';
  try {
    docs.selected = await ghGetJson('data/selected_surahs.json');
    renderSelectedAdmin();
  } catch (err) {
    listEl.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

function renderSelectedAdmin() {
  const items = docs.selected.data?.items || [];
  const listEl = document.getElementById('selected-admin-list');

  listEl.innerHTML = items.map((item, idx) => `
    <div class="item-box">
      <div class="item-head">
        <div>
          <div class="item-title">#${item.surahNumber} ${escapeHtml(item.name)} — <span class="rtl-urdu">${escapeHtml(item.nameUrdu)}</span></div>
          <div class="item-meta">
            ${escapeHtml(item.type)} • ${item.ayahCount} Ayat
            ${item.startAyah ? ` (Ayat ${item.startAyah}-${item.endAyah})` : ''}
          </div>
        </div>
        <button class="btn btn-danger" data-del-sel="${idx}">Delete</button>
      </div>
      <div class="rtl-urdu" style="font-size:0.9rem;color:#3B4F47;">${escapeHtml(item.fazilat)}</div>
    </div>
  `).join('') || '<p class="muted">Koi item nahi hai.</p>';

  listEl.querySelectorAll('[data-del-sel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Selected Surah ko delete karein?')) return;
      docs.selected.data.items.splice(Number(btn.dataset.delSel), 1);
      try {
        docs.selected.sha = await ghPutJson('data/selected_surahs.json', docs.selected.data, docs.selected.sha, 'Delete Selected Surah');
        renderSelectedAdmin();
        showToast('Delete ho gaya!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

async function handleAddSelected() {
  if (!docs.selected.data) await loadSelected();
  const surahNumber = Number(document.getElementById('sel-num').value);
  const name = document.getElementById('sel-name').value.trim();
  const nameArabic = document.getElementById('sel-arabic').value.trim();
  const nameUrdu = document.getElementById('sel-urdu').value.trim();
  const startVal = document.getElementById('sel-start').value.trim();
  const endVal = document.getElementById('sel-end').value.trim();
  const ayahCount = Number(document.getElementById('sel-count').value) || 1;
  const type = document.getElementById('sel-type').value;
  const fazilat = document.getElementById('sel-fazilat').value.trim();

  if (!surahNumber || !name || !nameUrdu) {
    return showToast('Surah Number, English Name aur Urdu Name zaroori hai!');
  }

  const entry = { surahNumber, name, nameArabic, nameUrdu, fazilat, ayahCount, type };
  if (startVal && endVal) {
    entry.startAyah = Number(startVal);
    entry.endAyah = Number(endVal);
  }

  docs.selected.data.items.push(entry);

  try {
    docs.selected.sha = await ghPutJson('data/selected_surahs.json', docs.selected.data, docs.selected.sha, `Add Selected Surah: ${name}`);
    ['sel-num', 'sel-name', 'sel-arabic', 'sel-urdu', 'sel-start', 'sel-end', 'sel-count', 'sel-fazilat'].forEach((id) => {
      document.getElementById(id).value = '';
    });
    renderSelectedAdmin();
    showToast('Selected Surah GitHub par save ho gayi!');
  } catch (err) {
    showToast(err.message, 4500);
  }
}

// ==================== 3. DUROOD & FAZILAT ====================
async function loadDurood() {
  const listEl = document.getElementById('durood-admin-list');
  listEl.innerHTML = '<p class="muted">GitHub se Durood load ho rahe hain...</p>';
  try {
    docs.durood = await ghGetJson('data/durood.json');
    renderDuroodAdmin();
  } catch (err) {
    listEl.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

function renderDuroodAdmin() {
  const items = docs.durood.data?.items || [];
  const listEl = document.getElementById('durood-admin-list');

  listEl.innerHTML = items.map((d, idx) => `
    <div class="item-box">
      <div class="item-head">
        <div class="item-title">${escapeHtml(d.title)} — <span class="rtl-urdu">${escapeHtml(d.titleUrdu)}</span></div>
        <button class="btn btn-danger" data-del-durood="${idx}">Delete</button>
      </div>
      <div class="rtl-arabic" style="font-size:1.15rem;">${escapeHtml(d.arabic)}</div>
      <div class="rtl-urdu" style="font-size:0.9rem;color:#3B4F47;">${escapeHtml(d.fazilatUrdu)}</div>
    </div>
  `).join('');

  listEl.querySelectorAll('[data-del-durood]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Durood-e-Pak ko delete karein?')) return;
      docs.durood.data.items.splice(Number(btn.dataset.delDurood), 1);
      try {
        docs.durood.sha = await ghPutJson('data/durood.json', docs.durood.data, docs.durood.sha, 'Delete Durood');
        renderDuroodAdmin();
        showToast('Durood delete ho gaya!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

async function handleAddDurood() {
  if (!docs.durood.data) await loadDurood();
  const title = document.getElementById('dur-title').value.trim();
  const titleUrdu = document.getElementById('dur-urdu').value.trim();
  const tag = document.getElementById('dur-tag').value.trim() || 'درودِ پاک';
  const arabic = document.getElementById('dur-arabic').value.trim();
  const fazilatUrdu = document.getElementById('dur-fazilat').value.trim();

  if (!title || !arabic) return showToast('Title aur Arabic text zaroori hai!');

  docs.durood.data.items.push({
    id: Date.now(),
    title,
    titleUrdu: titleUrdu || title,
    tag,
    arabic,
    fazilatUrdu
  });

  try {
    docs.durood.sha = await ghPutJson('data/durood.json', docs.durood.data, docs.durood.sha, `Add Durood: ${title}`);
    ['dur-title', 'dur-urdu', 'dur-tag', 'dur-arabic', 'dur-fazilat'].forEach((id) => {
      document.getElementById(id).value = '';
    });
    renderDuroodAdmin();
    showToast('Durood-e-Pak GitHub par save ho gaya!');
  } catch (err) {
    showToast(err.message, 4500);
  }
}

// ==================== 4. KALIMAT (INLINE EDIT & SAVE) ====================
async function loadKalimat() {
  const listEl = document.getElementById('kalimat-admin-list');
  listEl.innerHTML = '<p class="muted">GitHub se 6 Kalimat load ho rahe hain...</p>';
  try {
    docs.kalimat = await ghGetJson('data/kalimat.json');
    renderKalimatAdmin();
  } catch (err) {
    listEl.innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`;
  }
}

function renderKalimatAdmin() {
  const items = docs.kalimat.data?.items || [];
  const listEl = document.getElementById('kalimat-admin-list');

  listEl.innerHTML = items.map((k, idx) => `
    <div class="item-box">
      <div class="item-head">
        <div class="item-title">${escapeHtml(k.title)} — <span class="rtl-urdu">${escapeHtml(k.titleUrdu)}</span></div>
        <button class="btn btn-primary btn-sm" data-save-kalma="${idx}">Save Changes</button>
      </div>
      <div class="field">
        <label>Arabic Text</label>
        <textarea class="rtl-arabic" rows="2" id="kalma-ar-${idx}">${escapeHtml(k.arabic)}</textarea>
      </div>
      <div class="field">
        <label>Urdu Tarjuma</label>
        <textarea class="rtl-urdu" rows="2" id="kalma-ur-${idx}">${escapeHtml(k.urdu)}</textarea>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('[data-save-kalma]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.saveKalma);
      docs.kalimat.data.items[idx].arabic = document.getElementById(`kalma-ar-${idx}`).value.trim();
      docs.kalimat.data.items[idx].urdu = document.getElementById(`kalma-ur-${idx}`).value.trim();
      try {
        docs.kalimat.sha = await ghPutJson('data/kalimat.json', docs.kalimat.data, docs.kalimat.sha, `Update Kalma ${idx + 1}`);
        showToast(`Kalma #${idx + 1} GitHub par save ho gaya!`);
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

// ==================== EDIT MODAL (QURAN MP3 & NAATS) ====================
let activeEditCtx = null; // { kind: 'quranaudio' | 'naats', parentId, itemId }

function openEditModal(kind, parentId, itemId) {
  activeEditCtx = { kind, parentId, itemId };
  const modal = document.getElementById('edit-modal');
  const reciterWrap = document.getElementById('edit-reciter-wrap');
  const lyricsWrap = document.getElementById('edit-lyrics-wrap');

  if (kind === 'quranaudio') {
    const cat = docs.quranaudio.data.categories.find((c) => c.id === parentId);
    const item = cat?.items?.find((it) => it.id === itemId);
    if (!item) return;

    document.getElementById('edit-modal-heading').textContent = `✏️ Edit Quran MP3 (${cat.name})`;
    document.getElementById('edit-title').value = item.title || '';
    document.getElementById('edit-title-urdu').value = item.titleUrdu || '';
    document.getElementById('edit-reciter').value = item.reciter || '';
    document.getElementById('edit-duration').value = item.duration || '';
    document.getElementById('edit-audio-url').value = item.audioUrl || '';
    reciterWrap.classList.remove('hidden');
    lyricsWrap.classList.add('hidden');
  } else {
    const reciter = docs.naats.data.reciters.find((r) => r.id === parentId);
    const naat = reciter?.naats?.find((n) => n.id === itemId);
    if (!naat) return;

    document.getElementById('edit-modal-heading').textContent = `✏️ Edit Naat (${reciter.name})`;
    document.getElementById('edit-title').value = naat.title || '';
    document.getElementById('edit-title-urdu').value = naat.titleUrdu || '';
    document.getElementById('edit-duration').value = naat.duration || '';
    document.getElementById('edit-audio-url').value = naat.audioUrl || '';
    document.getElementById('edit-lyrics').value = naat.lyrics || '';
    reciterWrap.classList.add('hidden');
    lyricsWrap.classList.remove('hidden');
  }

  modal.classList.remove('hidden');
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.add('hidden');
  activeEditCtx = null;
}

async function handleSaveEditModal() {
  if (!activeEditCtx) return;
  const { kind, parentId, itemId } = activeEditCtx;
  const title = document.getElementById('edit-title').value.trim();
  const titleUrdu = document.getElementById('edit-title-urdu').value.trim();
  const duration = document.getElementById('edit-duration').value.trim();
  const audioUrl = document.getElementById('edit-audio-url').value.trim();

  if (!title) return showToast('Title khali nahi ho sakta!');

  const btn = document.getElementById('btn-save-edit');
  btn.disabled = true;

  try {
    if (kind === 'quranaudio') {
      const cat = docs.quranaudio.data.categories.find((c) => c.id === parentId);
      const item = cat?.items?.find((it) => it.id === itemId);
      if (item) {
        item.title = title;
        item.titleUrdu = titleUrdu || title;
        item.reciter = document.getElementById('edit-reciter').value.trim();
        item.duration = duration || 'MP3';
        item.audioUrl = audioUrl;
        docs.quranaudio.sha = await ghPutJson('data/quran_audio.json', docs.quranaudio.data, docs.quranaudio.sha, `Edit Quran MP3: ${title}`);
        renderQuranAudioAdmin();
        showToast('Quran MP3 update ho kar GitHub par save ho gayi!');
      }
    } else {
      const reciter = docs.naats.data.reciters.find((r) => r.id === parentId);
      const naat = reciter?.naats?.find((n) => n.id === itemId);
      if (naat) {
        naat.title = title;
        naat.titleUrdu = titleUrdu || title;
        naat.duration = duration || '05:00';
        naat.audioUrl = audioUrl;
        let editedLyrics = document.getElementById('edit-lyrics').value.trim();
        if (editedLyrics && /[a-zA-Z]/.test(editedLyrics) && document.getElementById('edit-auto-urdu')?.checked) {
          const lang = document.getElementById('edit-script-lang')?.value || 'ur';
          editedLyrics = await convertLinesRomanByLang(editedLyrics, lang);
          document.getElementById('edit-lyrics').value = editedLyrics;
        }
        naat.lyrics = editedLyrics;
        docs.naats.sha = await ghPutJson('data/naats.json', docs.naats.data, docs.naats.sha, `Edit Naat: ${title}`);
        renderNaatsAdmin();
        showToast('Naat update ho kar GitHub par save ho gayi!');
      }
    }
    closeEditModal();
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
}

document.getElementById('btn-close-edit')?.addEventListener('click', closeEditModal);
document.getElementById('btn-cancel-edit')?.addEventListener('click', closeEditModal);
document.getElementById('btn-save-edit')?.addEventListener('click', handleSaveEditModal);
document.getElementById('edit-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'edit-modal') closeEditModal();
});

// ==================== HELPERS & EVENTS ====================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.querySelectorAll('.side-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('btn-save-gh').addEventListener('click', saveConfig);
document.getElementById('btn-test-gh').addEventListener('click', () => testConnection(false));
document.getElementById('btn-reload-qa').addEventListener('click', loadQuranAudio);
document.getElementById('btn-save-qa').addEventListener('click', handleSaveQuranAudio);
document.getElementById('btn-reload-naats').addEventListener('click', loadNaats);
document.getElementById('btn-add-reciter').addEventListener('click', handleAddReciter);
document.getElementById('btn-save-naat').addEventListener('click', handleSaveNaat);
document.getElementById('btn-reload-selected').addEventListener('click', loadSelected);
document.getElementById('btn-add-selected').addEventListener('click', handleAddSelected);
document.getElementById('btn-reload-durood').addEventListener('click', loadDurood);
document.getElementById('btn-add-durood').addEventListener('click', handleAddDurood);
document.getElementById('btn-reload-kalimat').addEventListener('click', loadKalimat);

// Auto-detect MP3 duration & multi-file count in Quran MP3 form
document.getElementById('qa-mp3-file')?.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  if (files.length === 1) {
    const file = files[0];
    const dur = await detectAudioDuration(file);
    if (dur) document.getElementById('qa-duration').value = dur;
    if (!document.getElementById('qa-title').value.trim()) {
      document.getElementById('qa-title').value = cleanTitleFromFilename(file.name);
    }
    document.getElementById('qa-mp3-status').textContent = `Selected: ${file.name} (${formatMB(file.size)}${dur ? ` • Duration: ${dur}` : ''})`;
  } else {
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    document.getElementById('qa-mp3-status').textContent =
      `✓ ${files.length} MP3 files selected (Total: ${formatMB(totalBytes)}) — Sab tarteeb se auto-title & duration ke sath upload hongi!`;
  }
});

document.getElementById('naat-mp3-file')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const dur = await detectAudioDuration(file);
  if (dur) {
    document.getElementById('naat-duration').value = dur;
    document.getElementById('mp3-status').textContent = `Selected: ${file.name} (${formatMB(file.size)} • Duration: ${dur})`;
  }
});

// Force Service Worker update so sw.js v19 never intercepts GitHub PUT uploads
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.update());
  }).catch(() => {});
}

// Update label when switching Surah-wise vs Para-wise in Admin Panel
document.getElementById('qa-group-select')?.addEventListener('change', (e) => {
  const isPara = e.target.value === 'para';
  const lbl = document.getElementById('qa-num-label');
  const inp = document.getElementById('qa-surah-num');
  if (lbl) lbl.textContent = isPara
    ? 'Para No. (1 - 30) — Number likhte hi Para ka naam khud aa jayega!'
    : 'Surah No. (1 - 114) — Number likhte hi naam khud aa jayega!';
  if (inp) {
    inp.max = isPara ? '30' : '114';
    inp.placeholder = isPara ? 'e.g. 1, 2, 30...' : 'e.g. 1, 2, 36, 67...';
    inp.value = '';
  }
});

// Auto-fill Surah (1-114) or Para (1-30) English & Urdu title when typing number
document.getElementById('qa-surah-num')?.addEventListener('input', (e) => {
  const group = document.getElementById('qa-group-select')?.value || 'surah';
  const num = Number(e.target.value);
  const max = group === 'para' ? 30 : 114;
  if (num >= 1 && num <= max) {
    fillQuranMp3ByNumber(num, group);
  }
});

function extractNumberFromAudioUrl(url, maxNum) {
  if (!url) return null;
  let filename = '';
  try {
    filename = decodeURIComponent(url.split('/').pop().split('?')[0]);
  } catch {
    filename = url.split('/').pop().split('?')[0];
  }
  const stem = filename.replace(/\.[^/.]+$/, '');

  // Priority 1: Leading number (e.g. "001 - Al-Fatiha", "036_Yaseen", "02")
  let m = stem.match(/^0*(\d{1,3})(?:\b|[^0-9])/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= maxNum) return n;
  }

  // Priority 2: Number after "surah" / "para" / "juz" (e.g. "Surah_036", "Para 12")
  m = stem.match(/(?:surah|sura|para|parah|juz)[\s_-]*0*(\d{1,3})\b/i);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= maxNum) return n;
  }

  // Priority 3: Any standalone 1-3 digit number in filename (e.g. "HolyQuran_002_Urdu")
  const allNums = [...stem.matchAll(/(?:^|[^0-9])0*(\d{1,3})(?=[^0-9]|$)/g)];
  for (const hit of allNums) {
    const n = Number(hit[1]);
    if (n >= 1 && n <= maxNum) return n;
  }

  return null;
}

// Auto-detect Surah/Para number from ANY pasted MP3 URL (Archive.org, MP3Quran, etc.)
async function handleQaUrlAutoFill(url) {
  const group = document.getElementById('qa-group-select')?.value || 'surah';
  const max = group === 'para' ? 30 : 114;
  if (!surahCatalogMap.size || !paraCatalogMap.size) {
    await loadSurahCatalog();
  }
  const num = extractNumberFromAudioUrl(url.trim(), max);
  if (num) {
    document.getElementById('qa-surah-num').value = num;
    fillQuranMp3ByNumber(num, group);
  }
}

document.getElementById('qa-audio-url')?.addEventListener('input', (e) => {
  handleQaUrlAutoFill(e.target.value);
});
document.getElementById('qa-audio-url')?.addEventListener('change', (e) => {
  handleQaUrlAutoFill(e.target.value);
});

// Bonus: Auto-fill Selected Surahs form when typing Surah Number (1-114)
document.getElementById('sel-num')?.addEventListener('input', (e) => {
  const s = surahCatalogMap.get(Number(e.target.value));
  if (!s) return;
  document.getElementById('sel-name').value = `Surah ${s.name}`;
  document.getElementById('sel-arabic').value = `سُورَةُ ${s.nameArabic}`;
  document.getElementById('sel-urdu').value = s.nameUrdu;
  if (!document.getElementById('sel-start').value) {
    document.getElementById('sel-count').value = s.ayahCount;
  }
  document.getElementById('sel-type').value = s.type;
});

// ==================== LIVE LYRICS TAP-TO-SYNC STUDIO ====================
let syncContext = null; // { reciterId, naatId, naat, items: [{ text, times: [], repeat: 1, isGap }], cursorIdx }

function formatLrcStamp(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function parseLyricsForStudio(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  return lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return { isGap: true, text: '', times: [], repeat: 1 };

    let rest = trimmed;
    const times = [];
    // Parse one or more [mm:ss] timestamps at start of line
    while (true) {
      const m = rest.match(/^\[(\d{1,2}):(\d{2})(?:\.\d+)?\]\s*/);
      if (!m) break;
      times.push(Number(m[1]) * 60 + Number(m[2]));
      rest = rest.slice(m[0].length);
    }

    // Parse optional {x2} / {x3} / {x4} repeat tag
    let repeat = 1;
    const rm = rest.match(/^\{x([2-9])\}\s*/i);
    if (rm) {
      repeat = Number(rm[1]);
      rest = rest.slice(rm[0].length);
    } else if (times.length > 1) {
      repeat = Math.min(4, times.length);
    }

    return { isGap: false, times, repeat, text: rest.trim() };
  });
}

function findNextTextIdx(items, fromIdx) {
  for (let i = Math.max(0, fromIdx); i < items.length; i++) {
    if (!items[i].isGap) return i;
  }
  return items.length;
}

function findPrevTextIdx(items, fromIdx) {
  for (let i = Math.min(items.length - 1, fromIdx); i >= 0; i--) {
    if (!items[i].isGap) return i;
  }
  return -1;
}

function renderSyncLines() {
  if (!syncContext) return;
  const box = document.getElementById('sync-lines-list');
  const { items, cursorIdx } = syncContext;

  box.innerHTML = items.map((it, idx) => {
    if (it.isGap) return `<div class="sync-gap-sep"></div>`;
    const isCur = idx === cursorIdx;
    const isStamped = it.times.length > 0;
    const isComplete = it.times.length >= it.repeat;
    const timeLabel = isStamped
      ? it.times.map((t) => `[${formatLrcStamp(t)}]`).join(' ')
      : (isCur ? '◀ NEXT' : '--:--');

    const progressTag = it.repeat > 1
      ? `<span class="sync-rep-progress">${it.times.length}/${it.repeat}</span>`
      : '';

    const repeatPills = [1, 2, 3, 4].map((r) => `
      <button type="button" class="sync-rep-btn ${it.repeat === r ? 'active' : ''}" data-set-rep="${idx}::${r}" title="Is line ko ${r} martaba repeat mark karein">${r}×</button>
    `).join('');

    return `
      <div class="sync-line-row ${isCur ? 'current' : isComplete ? 'stamped' : ''}" data-sync-row="${idx}" title="Click karke is line par cursor layein">
        <div class="sync-left-controls">
          <span class="sync-time-badge">${timeLabel}</span>
          ${progressTag}
          <div class="sync-repeat-pills">${repeatPills}</div>
        </div>
        <span class="sync-line-text rtl-urdu">${escapeHtml(it.text)}</span>
      </div>
    `;
  }).join('');

  // Repeat count pill clicks (1x, 2x, 3x, 4x)
  box.querySelectorAll('[data-set-rep]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const [idxStr, repStr] = btn.dataset.setRep.split('::');
      const idx = Number(idxStr);
      const rep = Number(repStr);
      const item = syncContext.items[idx];
      if (!item) return;
      item.repeat = rep;
      if (item.times.length > rep) item.times = item.times.slice(0, rep);
      renderSyncLines();
    });
  });

  box.querySelectorAll('[data-sync-row]').forEach((row) => {
    row.addEventListener('click', () => {
      syncContext.cursorIdx = Number(row.dataset.syncRow);
      renderSyncLines();
    });
  });

  const curRow = box.querySelector('.sync-line-row.current');
  if (curRow) curRow.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const doneCount = items.filter((i) => !i.isGap && i.times.length >= i.repeat).length;
  const totalCount = items.filter((i) => !i.isGap).length;
  const stampBtn = document.getElementById('btn-sync-stamp');
  if (stampBtn) {
    if (cursorIdx >= items.length) {
      stampBtn.textContent = `✓ Tamam ${totalCount} Lines Synced! Ab Save Karein`;
    } else {
      const curItem = items[cursorIdx];
      const repHint = curItem && curItem.repeat > 1
        ? ` (${Math.min(curItem.times.length + 1, curItem.repeat)}/${curItem.repeat} repeat)`
        : '';
      stampBtn.textContent = `⏱ Stamp Line ${doneCount + 1}/${totalCount}${repHint} (Space)`;
    }
  }
}

function openLyricsSyncModal(reciterId, naatId) {
  const reciter = docs.naats.data?.reciters?.find((r) => r.id === reciterId);
  const naat = reciter?.naats?.find((n) => n.id === naatId);
  if (!naat) return;

  const items = parseLyricsForStudio(naat.lyrics);
  const firstUnstamped = items.findIndex((i) => !i.isGap && i.times.length < i.repeat);
  const startIdx = firstUnstamped >= 0 ? firstUnstamped : findNextTextIdx(items, 0);

  syncContext = { reciterId, naatId, naat, items, cursorIdx: startIdx };

  document.getElementById('sync-modal-heading').textContent = `⏱ Sync Lyrics — ${naat.title}`;
  const audioEl = document.getElementById('sync-audio');
  audioEl.src = naat.audioUrl || '';
  audioEl.currentTime = 0;
  document.getElementById('sync-current-time').textContent = '00:00';

  document.getElementById('sync-modal').classList.remove('hidden');
  renderSyncLines();
}

function closeLyricsSyncModal() {
  const audioEl = document.getElementById('sync-audio');
  if (audioEl) {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();
  }
  syncContext = null;
  document.getElementById('sync-modal')?.classList.add('hidden');
}

function stampCurrentSyncLine() {
  if (!syncContext) return;
  const { items, cursorIdx } = syncContext;
  if (cursorIdx >= items.length) {
    showToast('Tamam lines sync ho chuki hain! Ab "Save Synced Lyrics to GitHub" dabayein.');
    return;
  }
  const audioEl = document.getElementById('sync-audio');
  const curSec = Math.floor(audioEl?.currentTime || 0);
  const item = items[cursorIdx];

  if (item.times.length >= item.repeat) {
    // Re-stamping an already finished line replaces its timestamps cleanly
    item.times = [curSec];
  } else {
    item.times.push(curSec);
  }

  // Only advance to next line once all repeats (1x, 2x, 3x, 4x) of this line have been stamped!
  if (item.times.length >= item.repeat) {
    syncContext.cursorIdx = findNextTextIdx(items, cursorIdx + 1);
  }
  renderSyncLines();
}

document.getElementById('sync-audio')?.addEventListener('timeupdate', (e) => {
  const clock = document.getElementById('sync-current-time');
  if (clock) clock.textContent = formatLrcStamp(e.target.currentTime);
});

document.getElementById('btn-sync-back3')?.addEventListener('click', () => {
  const a = document.getElementById('sync-audio');
  if (a) a.currentTime = Math.max(0, (a.currentTime || 0) - 3);
});

document.getElementById('btn-sync-fwd3')?.addEventListener('click', () => {
  const a = document.getElementById('sync-audio');
  if (a) a.currentTime = (a.currentTime || 0) + 3;
});

document.getElementById('btn-sync-stamp')?.addEventListener('click', stampCurrentSyncLine);

document.getElementById('btn-sync-undo')?.addEventListener('click', () => {
  if (!syncContext) return;
  const { items, cursorIdx } = syncContext;
  const curItem = items[cursorIdx];
  if (curItem && !curItem.isGap && curItem.times.length > 0) {
    curItem.times.pop();
    renderSyncLines();
    return;
  }
  const prevIdx = findPrevTextIdx(items, cursorIdx - 1);
  if (prevIdx >= 0) {
    items[prevIdx].times.pop();
    syncContext.cursorIdx = prevIdx;
    renderSyncLines();
  }
});

document.getElementById('btn-sync-reset')?.addEventListener('click', () => {
  if (!syncContext) return;
  if (!confirm('Tamam timestamps clear karke dobara shuru karein?')) return;
  syncContext.items.forEach((it) => { it.times = []; });
  syncContext.cursorIdx = findNextTextIdx(syncContext.items, 0);
  renderSyncLines();
});

document.getElementById('btn-sync-save')?.addEventListener('click', async () => {
  if (!syncContext) return;
  const btn = document.getElementById('btn-sync-save');
  btn.disabled = true;
  try {
    const newLyrics = syncContext.items.map((it) => {
      if (it.isGap) return '';
      const stamps = it.times.map((t) => `[${formatLrcStamp(t)}]`).join('');
      const repTag = it.repeat > 1 ? `{x${it.repeat}} ` : '';
      return stamps ? `${stamps} ${repTag}${it.text}` : `${repTag}${it.text}`;
    }).join('\n');

    syncContext.naat.lyrics = newLyrics;
    docs.naats.sha = await ghPutJson(
      'data/naats.json',
      docs.naats.data,
      docs.naats.sha,
      `Sync lyrics timestamps for ${syncContext.naat.title}`
    );
    renderNaatsAdmin();
    closeLyricsSyncModal();
    showToast('Synced Lyrics GitHub par save ho gaye! Ab app mein bilkul exact highlight chalega.');
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-close-sync')?.addEventListener('click', closeLyricsSyncModal);
document.getElementById('btn-sync-cancel')?.addEventListener('click', closeLyricsSyncModal);

// Spacebar shortcut while Sync Studio modal is open
document.addEventListener('keydown', (e) => {
  if (!syncContext || document.getElementById('sync-modal')?.classList.contains('hidden')) return;
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    stampCurrentSyncLine();
  }
});

document.getElementById('btn-sync-default-selected')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-sync-default-selected');
  btn.disabled = true;
  try {
    if (!docs.selected.data) await loadSelected();
    const localRes = await fetch('./data/selected_surahs.json?t=' + Date.now());
    if (!localRes.ok) throw new Error('Local selected_surahs.json load nahi ho saki.');
    const localData = await localRes.json();
    const existing = docs.selected.data?.items || [];
    const keyOf = (s) => `${s.surahNumber}:${s.startAyah || 0}:${s.endAyah || 0}`;
    const existingKeys = new Set(existing.map(keyOf));
    const missing = (localData.items || []).filter((s) => !existingKeys.has(keyOf(s)));

    if (!missing.length) {
      showToast('Tamam 22 Selected Surahs aur Ayaten pehle se GitHub par maujood hain!');
      return;
    }

    // Replace with clean ordered list while preserving any custom user-added items
    const localKeys = new Set((localData.items || []).map(keyOf));
    const customExtras = existing.filter((s) => !localKeys.has(keyOf(s)));
    docs.selected.data.items = [...(localData.items || []), ...customExtras];
    docs.selected.sha = await ghPutJson(
      'data/selected_surahs.json',
      docs.selected.data,
      docs.selected.sha,
      `Add ${missing.length} Selected Surahs & Ayahs (including Laqad Jaa'akum Rasool)`
    );
    renderSelectedAdmin();
    showToast(`${missing.length} nayi Surahs aur Ayaten (Laqad Jaa'akum Rasool samait) GitHub par save ho gayin!`);
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-sync-default-durood')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-sync-default-durood');
  btn.disabled = true;
  try {
    if (!docs.durood.data) await loadDurood();
    const localRes = await fetch('./data/durood.json?t=' + Date.now());
    if (!localRes.ok) throw new Error('Local durood.json load nahi ho saki.');
    const localData = await localRes.json();
    const existing = docs.durood.data?.items || [];
    const existingTitles = new Set(existing.map((d) => (d.title || '').toLowerCase().trim()));
    const missing = (localData.items || []).filter((d) => !existingTitles.has((d.title || '').toLowerCase().trim()));

    if (!missing.length) {
      showToast('Tamam 12 Durood-e-Pak pehle se GitHub par maujood hain!');
      return;
    }

    const localTitles = new Set((localData.items || []).map((d) => (d.title || '').toLowerCase().trim()));
    const customExtras = existing.filter((d) => !localTitles.has((d.title || '').toLowerCase().trim()));
    docs.durood.data.items = [...(localData.items || []), ...customExtras];
    docs.durood.sha = await ghPutJson(
      'data/durood.json',
      docs.durood.data,
      docs.durood.sha,
      `Add ${missing.length} Durood-e-Pak with Urdu Fazilat`
    );
    renderDuroodAdmin();
    showToast(`${missing.length} naye Durood-e-Pak (total ${docs.durood.data.items.length}) GitHub par save ho gaye!`);
  } catch (err) {
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
});

// ==================== GITHUB FOLDER MP3 PICKER (NO-TIMEOUT LARGE FILES) ====================
function openGitHubUploadPage(folderPath) {
  const owner = ghState.owner || 'abidoflove-prog';
  const repo = ghState.repo || 'islami-app-data';
  const branch = ghState.branch || 'main';
  window.open(`https://github.com/${owner}/${repo}/upload/${branch}/${folderPath}`, '_blank');
}

async function loadGitHubAudioFolderIntoSelect(folderPath, selectEl, btnEl) {
  btnEl.disabled = true;
  const origText = btnEl.textContent;
  btnEl.textContent = '⏳ Loading...';
  try {
    const items = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/${folderPath}?ref=${ghState.branch}&t=${Date.now()}`);
    const mp3s = (Array.isArray(items) ? items : [])
      .filter((f) => f.type === 'file' && /\.mp3$/i.test(f.name))
      .sort((a, b) => b.name.localeCompare(a.name));

    if (!mp3s.length) {
      showToast(`GitHub ke "${folderPath}" folder mein abhi koi .mp3 file nahi mili.`);
      return;
    }

    selectEl.innerHTML = `<option value="">-- GitHub ${folderPath}/ se MP3 select karein (${mp3s.length} files) --</option>` +
      mp3s.map((f) => {
        const rawUrl = `https://raw.githubusercontent.com/${ghState.owner}/${ghState.repo}/${ghState.branch}/${folderPath}/${encodeURIComponent(f.name)}`;
        const sizeLabel = f.size ? ` (${formatMB(f.size)})` : '';
        return `<option value="${escapeHtml(rawUrl)}" data-fname="${escapeHtml(f.name)}">${escapeHtml(f.name)}${sizeLabel}</option>`;
      }).join('');
    selectEl.classList.remove('hidden');
    showToast(`${mp3s.length} MP3 files GitHub se load ho gayin — apni file select karein!`);
  } catch (err) {
    showToast(`Folder load nahi ho saka: ${err.message}`, 4500);
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = origText;
  }
}

document.getElementById('btn-qa-open-gh-upload')?.addEventListener('click', () => openGitHubUploadPage('audio/quran'));
document.getElementById('btn-qa-pick-gh')?.addEventListener('click', (e) => {
  loadGitHubAudioFolderIntoSelect('audio/quran', document.getElementById('qa-gh-file-select'), e.currentTarget);
});
document.getElementById('qa-gh-file-select')?.addEventListener('change', (e) => {
  const url = e.target.value;
  if (!url) return;
  document.getElementById('qa-audio-url').value = url;
  const opt = e.target.selectedOptions?.[0];
  const fname = opt?.dataset?.fname || '';
  if (fname && !document.getElementById('qa-title').value.trim()) {
    document.getElementById('qa-title').value = fname.replace(/\.mp3$/i, '');
  }
  handleQaUrlAutoFill(url);
  showToast('GitHub MP3 link select ho gaya! Ab "Upload Quran MP3 & Save to GitHub" dabayein.');
});

document.getElementById('btn-naat-open-gh-upload')?.addEventListener('click', () => openGitHubUploadPage('audio'));
document.getElementById('btn-naat-pick-gh')?.addEventListener('click', (e) => {
  loadGitHubAudioFolderIntoSelect('audio', document.getElementById('naat-gh-file-select'), e.currentTarget);
});
document.getElementById('naat-gh-file-select')?.addEventListener('change', (e) => {
  const url = e.target.value;
  if (!url) return;
  document.getElementById('naat-audio-url').value = url;
  const opt = e.target.selectedOptions?.[0];
  const fname = opt?.dataset?.fname || '';
  if (fname && !document.getElementById('naat-title').value.trim()) {
    document.getElementById('naat-title').value = fname.replace(/\.mp3$/i, '');
  }
  showToast('GitHub Naat MP3 select ho gayi! Ab "Save Naat to GitHub" dabayein.');
});

// ==================== 5. HOME, COMPANION, TASBEEH, INSPIRATIONS & DUAS ====================
const ALL_HOME_FEATURES_META = [
  { key: 'quran', label: 'Quran Sharif' },
  { key: 'quran-audio', label: 'Quran MP3' },
  { key: 'naats', label: 'Naat Sharif' },
  { key: 'selected-surahs', label: 'Selected Surahs' },
  { key: 'tasbeeh', label: 'Tasbeeh Counter' },
  { key: 'qibla', label: 'Qibla Finder' },
  { key: 'allah-names', label: '99 Allah Names' },
  { key: 'kalimat', label: '6 Kalimat' },
  { key: 'durood', label: 'Durood Pak' },
  { key: 'duas', label: 'Masnoon Duas' },
  { key: 'calendar', label: 'Islamic Calendar' },
  { key: 'prayer-times', label: 'Prayer Times' },
  { key: 'books', label: 'Islamic Books' },
  { key: 'hadith', label: 'Hadith ﷺ (Sahih Bukhari)' }
];

const ALL_SIDEBAR_ITEMS_META = [
  { key: 'home', label: '🏠 Home Dashboard' },
  { key: 'quran', label: '📖 Quran Sharif' },
  { key: 'quran-audio', label: '🎧 Quran MP3 Audio' },
  { key: 'masajid', label: '🕌 Masajid Jama\'at Times' },
  { key: 'books', label: '📚 Islamic Books' },
  { key: 'hadith', label: '📜 Sahih Bukhari (100 Hadiths)' },
  { key: 'naats', label: '🎵 Naat Sharif' },
  { key: 'allah-names', label: '✨ 99 Names (Allah & Nabi ﷺ)' },
  { key: 'durood', label: '💚 Durood-e-Pak & Fazilat' },
  { key: 'duas', label: '🤲 Masnoon Duas' },
  { key: 'calendar', label: '🌙 Islamic Hijri Calendar' },
  { key: 'qibla', label: '🧭 Qibla Finder' },
  { key: 'tasbeeh', label: '📿 Digital Tasbeeh Counter' },
  { key: 'tool:refresh', label: '↻ Refresh Latest Data' },
  { key: 'tool:night', label: '🌙 Quran Night Mode' },
  { key: 'tool:share', label: '📤 Share App' },
  { key: 'tool:settings', label: '⚙️ Settings & Updates' },
  { key: 'tool:admin', label: '🔒 Admin Panel (PIN)' }
];

const ADMIN_PAKISTAN_CITIES = [
  'Shikarpur', 'Sukkur', 'Larkana', 'Jacobabad', 'Khairpur', 'Ghotki', 'Kandhkot',
  'Karachi', 'Hyderabad', 'Nawabshah', 'Mirpur Khas', 'Dadu', 'Thatta',
  'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta',
  'Gujranwala', 'Sialkot', 'Bahawalpur', 'Sargodha', 'Sahiwal', 'Rahim Yar Khan',
  'Abbottabad', 'Mardan', 'Gujrat', 'Jhelum', 'Dera Ghazi Khan',
  'Makkah', 'Madinah', 'Dubai', 'Riyadh', 'London'
];

async function loadCompanion() {
  const inspList = document.getElementById('insp-admin-list');
  const duasList = document.getElementById('duas-admin-list');
  if (inspList) inspList.innerHTML = '<p class="muted">GitHub se Companion data load ho raha hai...</p>';
  if (duasList) duasList.innerHTML = '<p class="muted">GitHub se Masnoon Duas load ho rahi hain...</p>';

  try {
    docs.companion = await ghGetJson('data/companion.json');
  } catch {
    // Seed from local data/companion.json on first use
    try {
      const localRes = await fetch('./data/companion.json?t=' + Date.now());
      docs.companion = { data: await localRes.json(), sha: null };
    } catch {
      docs.companion = {
        data: { greeting: 'Assalamu Alaikum 👋', defaultCity: 'Shikarpur', defaultCountry: 'Pakistan', defaultSchool: 1, defaultMasjidId: '', visibleFeatures: ALL_HOME_FEATURES_META.map((f) => f.key), inspirations: [], tasbeehAzkar: [], duas: [] },
        sha: null
      };
    }
  }
  if (!docs.masajid.data) {
    try { docs.masajid = await ghGetJson('data/masajid.json'); } catch {}
  }
  renderCompanionAdmin();
}

function renderCompanionAdmin() {
  const d = docs.companion.data;
  if (!d) return;

  const gEl = document.getElementById('comp-greeting');
  const cEl = document.getElementById('comp-city');
  const cSel = document.getElementById('comp-city-select');
  const sSel = document.getElementById('comp-school');
  const hSel = document.getElementById('comp-hijri-offset');
  const mSel = document.getElementById('comp-default-masjid');

  const curCity = d.defaultCity || 'Shikarpur';
  if (gEl) gEl.value = d.greeting || 'Assalamu Alaikum 👋';
  if (cEl) cEl.value = curCity;
  if (cSel) {
    const list = ADMIN_PAKISTAN_CITIES.some((c) => c.toLowerCase() === curCity.toLowerCase())
      ? ADMIN_PAKISTAN_CITIES
      : [curCity, ...ADMIN_PAKISTAN_CITIES];
    cSel.innerHTML = list.map((c) =>
      `<option value="${escapeHtml(c)}" ${c.toLowerCase() === curCity.toLowerCase() ? 'selected' : ''}>${escapeHtml(c)}</option>`
    ).join('');
    cSel.onchange = () => { if (cEl) cEl.value = cSel.value; };
  }
  if (sSel) sSel.value = String(typeof d.defaultSchool === 'number' ? d.defaultSchool : 1);
  if (hSel) hSel.value = String(typeof d.hijriOffset === 'number' ? d.hijriOffset : 0);
  const heroUrlInput = document.getElementById('comp-hero-url');
  const heroPrev = document.getElementById('comp-hero-preview');
  if (heroUrlInput) heroUrlInput.value = d.heroPhotoUrl || '';
  if (heroPrev) heroPrev.src = d.heroPhotoUrl || './assets/hero-madinah.jpg';

  const annPrev = document.getElementById('ann-active-preview');
  if (annPrev) {
    annPrev.innerHTML = d.latestAnnouncement?.body
      ? `<strong>Active Message:</strong> ${escapeHtml(d.latestAnnouncement.title || '')} — ${escapeHtml(d.latestAnnouncement.body)}`
      : 'Abhi koi broadcast message active nahi hai.';
  }

  const latestVerEl = document.getElementById('comp-latest-ver');
  const apkUrlEl = document.getElementById('comp-apk-url');
  const notesEl = document.getElementById('comp-update-notes');
  if (latestVerEl) latestVerEl.value = d.latestVersion || '1.0.0';
  if (apkUrlEl) apkUrlEl.value = d.apkDownloadUrl || '';
  if (notesEl) notesEl.value = d.updateNotes || '';
  if (mSel) {
    const masList = docs.masajid.data?.masajid || [];
    const curMas = d.defaultMasjidId || '';
    mSel.innerHTML = `<option value="">-- City Azan Prayer Times (${escapeHtml(curCity)}) --</option>` +
      masList.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === curMas ? 'selected' : ''}>🕌 ${escapeHtml(m.name)} (${escapeHtml(m.area || '')})</option>`).join('');
  }

  const notifAzanEl = document.getElementById('comp-notif-azan');
  const notifBeforeEl = document.getElementById('comp-notif-before');
  const notifAtTimeEl = document.getElementById('comp-notif-attime');
  const featLimitEl = document.getElementById('comp-feat-limit');
  if (notifAzanEl) notifAzanEl.value = d.notifAzan === false ? '0' : '1';
  if (notifBeforeEl) notifBeforeEl.value = String(typeof d.notifBeforeMin === 'number' ? d.notifBeforeMin : 5);
  if (notifAtTimeEl) notifAtTimeEl.value = d.notifAtTime === false ? '0' : '1';
  if (featLimitEl) featLimitEl.value = String(Number(d.homeFeatureLimit || 0));

  // Left Sidebar Menu Items checkboxes
  const defaultSbKeys = ALL_SIDEBAR_ITEMS_META.map((x) => x.key);
  const sbSet = new Set(Array.isArray(d.sidebarItems) && d.sidebarItems.length ? d.sidebarItems : defaultSbKeys);
  const sbChecksEl = document.getElementById('comp-sidebar-checks');
  if (sbChecksEl) {
    sbChecksEl.innerHTML = ALL_SIDEBAR_ITEMS_META.map((item) => `
      <label class="check-inline" style="background:#FFFEFB;border:1px solid #E3DCCD;padding:0.45rem 0.65rem;border-radius:9px;">
        <input type="checkbox" data-sidebar-key="${item.key}" ${sbSet.has(item.key) ? 'checked' : ''} />
        <span>${escapeHtml(item.label)}</span>
      </label>
    `).join('');
  }

  // Build ordered feature list
  const defaultKeys = ALL_HOME_FEATURES_META.map((f) => f.key);
  let orderedKeys = Array.isArray(d.featureOrder) && d.featureOrder.length
    ? [...d.featureOrder.filter((k) => defaultKeys.includes(k)), ...defaultKeys.filter((k) => !d.featureOrder.includes(k))]
    : [...defaultKeys];
  d.featureOrder = orderedKeys;

  const vis = new Set(Array.isArray(d.visibleFeatures) && d.visibleFeatures.length ? d.visibleFeatures : defaultKeys);
  if (!Array.isArray(d.featureOrder) || (!d.visibleFeatures?.includes('books') && !d.visibleFeatures?.includes('hadith'))) {
    vis.add('books');
    vis.add('hadith');
  }

  const metaMap = new Map(ALL_HOME_FEATURES_META.map((f) => [f.key, f]));
  const checksEl = document.getElementById('comp-features-checks');
  const drawFeatureOrderList = () => {
    if (!checksEl) return;
    checksEl.innerHTML = orderedKeys.map((key, idx) => {
      const f = metaMap.get(key);
      if (!f) return '';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;background:#FFFEFB;border:1px solid #E3DCCD;padding:0.45rem 0.65rem;border-radius:10px;">
          <label class="check-inline" style="margin:0;flex:1;">
            <input type="checkbox" data-feat-key="${f.key}" ${vis.has(f.key) ? 'checked' : ''} />
            <span><strong>${idx + 1}.</strong> ${escapeHtml(f.label)}</span>
          </label>
          <div style="display:flex;gap:0.25rem;">
            <button type="button" class="btn btn-outline btn-sm" data-move-feat-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Move Up">↑</button>
            <button type="button" class="btn btn-outline btn-sm" data-move-feat-dn="${idx}" ${idx === orderedKeys.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
          </div>
        </div>
      `;
    }).join('');

    checksEl.querySelectorAll('[data-feat-key]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) vis.add(cb.dataset.featKey);
        else vis.delete(cb.dataset.featKey);
      });
    });
    checksEl.querySelectorAll('[data-move-feat-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.moveFeatUp);
        if (i > 0) {
          [orderedKeys[i - 1], orderedKeys[i]] = [orderedKeys[i], orderedKeys[i - 1]];
          d.featureOrder = [...orderedKeys];
          drawFeatureOrderList();
        }
      });
    });
    checksEl.querySelectorAll('[data-move-feat-dn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.moveFeatDn);
        if (i < orderedKeys.length - 1) {
          [orderedKeys[i + 1], orderedKeys[i]] = [orderedKeys[i], orderedKeys[i + 1]];
          d.featureOrder = [...orderedKeys];
          drawFeatureOrderList();
        }
      });
    });
  };
  drawFeatureOrderList();

  // Daily Inspirations list
  const inspEl = document.getElementById('insp-admin-list');
  if (inspEl) {
    const list = d.inspirations || [];
    inspEl.innerHTML = list.map((it, i) => `
      <div class="sub-naat-row">
        <div>
          <strong class="rtl-arabic">${escapeHtml(it.arabic)}</strong><br/>
          <span class="muted">${escapeHtml(it.english)} (${escapeHtml(it.ref || '')})</span>
        </div>
        <button class="btn btn-danger" data-del-insp="${i}">Delete</button>
      </div>
    `).join('') || '<p class="muted">Abhi koi Daily Inspiration nahi hai.</p>';

    inspEl.querySelectorAll('[data-del-insp]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        d.inspirations.splice(Number(btn.dataset.delInsp), 1);
        try {
          docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, 'Delete Daily Inspiration');
          renderCompanionAdmin();
          showToast('Daily Inspiration delete ho gayi!');
        } catch (err) { showToast(err.message, 4500); }
      });
    });
  }

  // Tasbeeh Azkar list
  const tasEl = document.getElementById('tasbeeh-admin-list');
  if (tasEl) {
    const list = d.tasbeehAzkar || [];
    tasEl.innerHTML = list.map((it, i) => `
      <div class="sub-naat-row">
        <div>
          <strong class="rtl-arabic">${escapeHtml(it.arabic)}</strong>
          &nbsp; <span class="pill-ok">Target: ${it.target || 100}</span><br/>
          <span class="muted">${escapeHtml(it.english)}</span>
        </div>
        <button class="btn btn-danger" data-del-tas="${i}">Delete</button>
      </div>
    `).join('') || '<p class="muted">Abhi koi Tasbeeh Zikr nahi hai.</p>';

    tasEl.querySelectorAll('[data-del-tas]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        d.tasbeehAzkar.splice(Number(btn.dataset.delTas), 1);
        try {
          docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, 'Delete Tasbeeh Zikr');
          renderCompanionAdmin();
          showToast('Tasbeeh Zikr delete ho gaya!');
        } catch (err) { showToast(err.message, 4500); }
      });
    });
  }

  // Masnoon Duas list
  const duasEl = document.getElementById('duas-admin-list');
  if (duasEl) {
    const list = d.duas || [];
    duasEl.innerHTML = list.map((it, i) => `
      <div class="item-box">
        <div class="item-head">
          <div>
            <div class="item-title">${i + 1}. ${escapeHtml(it.title)} — <span class="rtl-urdu">${escapeHtml(it.titleUrdu || '')}</span></div>
            <div class="item-meta rtl-arabic" style="margin-top:4px;font-size:1rem;color:#064E3B;">${escapeHtml(it.arabic)}</div>
          </div>
          <button class="btn btn-danger" data-del-dua="${i}">Delete</button>
        </div>
      </div>
    `).join('') || '<p class="muted">Abhi koi Masnoon Dua nahi hai.</p>';

    duasEl.querySelectorAll('[data-del-dua]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Is Dua ko delete karein?')) return;
        d.duas.splice(Number(btn.dataset.delDua), 1);
        try {
          docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, 'Delete Masnoon Dua');
          renderCompanionAdmin();
          showToast('Dua delete ho gayi!');
        } catch (err) { showToast(err.message, 4500); }
      });
    });
  }
}

document.getElementById('btn-reload-companion')?.addEventListener('click', loadCompanion);
document.getElementById('btn-reload-duas')?.addEventListener('click', loadCompanion);
document.getElementById('btn-reload-layout')?.addEventListener('click', loadCompanion);

const NTFY_TOPIC_URL = 'https://ntfy.sh/noor_e_islam_abidoflove_2026';

async function sendInstantNtfyPush(title, message, tags = '') {
  try {
    const headers = {
      Title: String(title || 'Noor-e-Islam').replace(/[^\x20-\x7E]/g, '').trim() || 'Noor-e-Islam Alert'
    };
    if (tags) headers.Tags = tags;
    await fetch(NTFY_TOPIC_URL, {
      method: 'POST',
      headers,
      body: String(message || '')
    });
  } catch {}
}

document.getElementById('btn-send-admin-notif')?.addEventListener('click', async (e) => {
  if (!docs.companion.data) await loadCompanion();
  const title = (document.getElementById('ann-title')?.value || '').trim() || 'Noor-e-Islam Alert';
  const body = (document.getElementById('ann-body')?.value || '').trim();
  if (!body) return showToast('Notification ka message likhein!');

  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    // 1. Fire 1-second instant real-time push to ALL mobiles (even when app is closed!)
    await sendInstantNtfyPush(title, body);

    // 2. Also save in GitHub companion.json for Bell Center & Web
    docs.companion.data.latestAnnouncement = {
      id: String(Date.now()),
      title,
      body,
      sentAt: new Date().toLocaleString()
    };
    docs.companion.sha = await ghPutJson('data/companion.json', docs.companion.data, docs.companion.sha, `Send Notification: ${title}`);
    document.getElementById('ann-title').value = '';
    document.getElementById('ann-body').value = '';
    renderCompanionAdmin();
    showToast('📢 Instant Push Notification bhej di gayi! 1 second mein mobile par aa jayegi!', 4500);
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-clear-admin-notif')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  docs.companion.data.latestAnnouncement = null;
  try {
    docs.companion.sha = await ghPutJson('data/companion.json', docs.companion.data, docs.companion.sha, 'Clear Notification');
    renderCompanionAdmin();
    showToast('Active notification clear ho gayi.');
  } catch (err) {
    showToast(err.message, 4500);
  }
});

document.getElementById('btn-save-layout-cfg')?.addEventListener('click', async (e) => {
  if (!docs.companion.data) await loadCompanion();
  const d = docs.companion.data;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    d.homeFeatureLimit = Number(document.getElementById('comp-feat-limit')?.value ?? 0);
    d.featureOrder = Array.from(document.querySelectorAll('[data-feat-key]')).map((c) => c.dataset.featKey);
    d.visibleFeatures = Array.from(document.querySelectorAll('[data-feat-key]:checked')).map((c) => c.dataset.featKey);
    d.homeFeaturesV2 = true;
    d.sidebarItems = Array.from(document.querySelectorAll('[data-sidebar-key]:checked')).map((c) => c.dataset.sidebarKey);

    docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, 'Update Home & Sidebar Menu Layout');
    renderCompanionAdmin();
    showToast('✓ Home Screen aur Sidebar Menu settings GitHub par save ho gayin!');
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-save-mas-notifs')?.addEventListener('click', async (e) => {
  if (!docs.companion.data) await loadCompanion();
  const d = docs.companion.data;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    d.notifAzan = document.getElementById('comp-notif-azan')?.value !== '0';
    d.notifBeforeMin = Number(document.getElementById('comp-notif-before')?.value ?? 5);
    d.notifAtTime = document.getElementById('comp-notif-attime')?.value !== '0';

    docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, 'Update 3-Stage Namaz Notification Timings');
    sendInstantNtfyPush('Sync Companion', JSON.stringify({
      type: 'companion_sync',
      notifAzan: d.notifAzan,
      notifBeforeMin: d.notifBeforeMin,
      notifAtTime: d.notifAtTime,
      defaultMasjidId: d.defaultMasjidId || '',
      ts: Date.now()
    }), 'sync_masajid');
    renderCompanionAdmin();
    showToast('🔔 Azan, Pre-Jama\'at aur Exact Namaz notifications GitHub par save ho gayin!');
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-save-home-cfg')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const d = docs.companion.data;
  const btn = document.getElementById('btn-save-home-cfg');
  btn.disabled = true;
  try {
    const heroFile = document.getElementById('comp-hero-file')?.files?.[0] || null;
    let heroUrl = document.getElementById('comp-hero-url')?.value.trim() || '';
    if (heroFile) {
      const safeName = `${Date.now()}-${sanitizeFileName(heroFile.name)}`;
      heroUrl = await ghUploadBinaryFile(
        `images/hero/${safeName}`,
        heroFile,
        `Upload Dashboard Hero Photo: ${safeName}`,
        (pct, meta) => showUploadProgress('🖼️ Uploading Dashboard Photo...', pct, meta)
      );
      hideUploadProgress(1200);
      document.getElementById('comp-hero-file').value = '';
    }

    d.greeting = document.getElementById('comp-greeting').value.trim() || 'Assalamu Alaikum 👋';
    const typedCity = document.getElementById('comp-city').value.trim();
    const selectedCity = document.getElementById('comp-city-select')?.value || 'Shikarpur';
    d.defaultCity = typedCity || selectedCity || 'Shikarpur';
    d.defaultSchool = Number(document.getElementById('comp-school')?.value ?? 1);
    d.hijriOffset = Number(document.getElementById('comp-hijri-offset')?.value ?? 0);
    d.defaultMasjidId = document.getElementById('comp-default-masjid')?.value || '';
    d.heroPhotoUrl = heroUrl;
    d.notifBeforeMin = Number(document.getElementById('comp-notif-before')?.value ?? 5);
    d.notifAtTime = document.getElementById('comp-notif-attime')?.value !== '0';
    d.homeFeatureLimit = Number(document.getElementById('comp-feat-limit')?.value ?? 0);
    d.featureOrder = Array.from(document.querySelectorAll('[data-feat-key]')).map((c) => c.dataset.featKey);
    d.visibleFeatures = Array.from(document.querySelectorAll('[data-feat-key]:checked')).map((c) => c.dataset.featKey);
    d.homeFeaturesV2 = true;

    docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, `Update Home Settings (City: ${d.defaultCity})`);
    sendInstantNtfyPush('Sync Companion', JSON.stringify({
      type: 'companion_sync',
      notifAzan: d.notifAzan,
      notifBeforeMin: d.notifBeforeMin,
      notifAtTime: d.notifAtTime,
      defaultMasjidId: d.defaultMasjidId || '',
      ts: Date.now()
    }), 'sync_masajid');
    renderCompanionAdmin();
    showToast(`✓ Home Settings${heroFile ? ' aur Dashboard Photo' : ''} GitHub par save ho gayin!`);
  } catch (err) {
    hideUploadProgress(1500);
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-push-ota-live')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const ver = (document.getElementById('comp-latest-ver')?.value || '').trim().replace(/^v/i, '');
  const notes = (document.getElementById('comp-update-notes')?.value || '').trim();
  if (!ver) return showToast('Naya Version number likhein (maslan 1.0.3)');

  const btn = document.getElementById('btn-push-ota-live');
  btn.disabled = true;
  const otaFiles = [
    'index.html', 'admin.html', 'manifest.json', 'sw.js',
    'css/style.css', 'css/admin.css',
    'js/config.js', 'js/dataService.js', 'js/islamicExtras.js',
    'js/namesData.js', 'js/app.js', 'js/admin.js',
    'extra/hadith.js', 'data/hadith.json', 'data/books.json'
  ];

  try {
    for (let i = 0; i < otaFiles.length; i++) {
      const rel = otaFiles[i];
      const pct = Math.round(((i + 1) / (otaFiles.length + 2)) * 100);
      showUploadProgress(`🚀 Pushing Live OTA v${ver}...`, pct, `Uploading ${rel} (${i + 1}/${otaFiles.length})`);
      const res = await fetch(`./${rel}?t=${Date.now()}`);
      if (!res.ok) throw new Error(`${rel} read nahi ho saki`);
      const text = await res.text();
      let existingSha = null;
      try {
        const meta = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/app-update/${rel}?ref=${ghState.branch}`);
        existingSha = meta.sha;
      } catch {}
      await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/app-update/${rel}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: `OTA v${ver}: update ${rel}`,
          content: utf8ToBase64(text),
          branch: ghState.branch,
          ...(existingSha ? { sha: existingSha } : {})
        })
      });
    }

    // Write ota_manifest.json
    showUploadProgress(`🚀 Publishing OTA v${ver}...`, 92, 'Saving ota_manifest.json...');
    let manSha = null;
    try {
      const m = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/app-update/ota_manifest.json?ref=${ghState.branch}`);
      manSha = m.sha;
    } catch {}
    await ghPutJson('app-update/ota_manifest.json', { version: ver, files: otaFiles, updatedAt: new Date().toISOString() }, manSha, `Publish OTA manifest v${ver}`);

    // Update companion.json so users see Update Now in Settings
    const d = docs.companion.data;
    d.latestVersion = ver;
    d.apkDownloadUrl = '';
    d.otaBaseUrl = `https://raw.githubusercontent.com/${ghState.owner}/${ghState.repo}/${ghState.branch}/app-update`;
    d.updateNotes = notes;
    docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, `Publish Live OTA Update v${ver}`);
    await sendInstantNtfyPush(`Noor-e-Islam Update v${ver}`, notes || `Naya update v${ver} available hai — app khol kar Update Now dabayein!`);

    hideUploadProgress(1200);
    renderCompanionAdmin();
    showToast(`🎉 Live OTA Update v${ver} publish ho gaya! Mobile par Settings → Update Now dabate hi 2 sec mein update ho jayegi!`, 5500);
  } catch (err) {
    hideUploadProgress(1500);
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-save-app-update')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const d = docs.companion.data;
  const ver = (document.getElementById('comp-latest-ver')?.value || '').trim().replace(/^v/i, '');
  const apkUrl = (document.getElementById('comp-apk-url')?.value || '').trim();
  const notes = (document.getElementById('comp-update-notes')?.value || '').trim();
  if (!ver) return showToast('Version number likhein (maslan 1.0.1)');

  const btn = document.getElementById('btn-save-app-update');
  btn.disabled = true;
  try {
    d.latestVersion = ver;
    d.apkDownloadUrl = apkUrl;
    d.updateNotes = notes;
    docs.companion.sha = await ghPutJson('data/companion.json', d, docs.companion.sha, `Publish App Update v${ver}`);
    renderCompanionAdmin();
    showToast(`🚀 App Update v${ver} publish ho gaya! Sab users ko Settings mein Update button dikhega.`);
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-add-insp')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const arabic = document.getElementById('insp-arabic').value.trim();
  const english = document.getElementById('insp-en').value.trim();
  const urdu = document.getElementById('insp-ur').value.trim();
  const ref = document.getElementById('insp-ref').value.trim();
  if (!arabic) return showToast('Arabic text likhein!');
  docs.companion.data.inspirations = docs.companion.data.inspirations || [];
  docs.companion.data.inspirations.unshift({ id: `insp-${Date.now()}`, arabic, english, urdu, ref });
  try {
    docs.companion.sha = await ghPutJson('data/companion.json', docs.companion.data, docs.companion.sha, 'Add Daily Inspiration');
    ['insp-arabic', 'insp-en', 'insp-ur', 'insp-ref'].forEach((id) => { document.getElementById(id).value = ''; });
    renderCompanionAdmin();
    showToast('Daily Inspiration GitHub par save ho gayi!');
  } catch (err) { showToast(err.message, 4500); }
});

document.getElementById('btn-add-tasbeeh')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const arabic = document.getElementById('tas-arabic').value.trim();
  const english = document.getElementById('tas-en').value.trim();
  const urdu = document.getElementById('tas-ur').value.trim();
  const target = Number(document.getElementById('tas-target').value) || 100;
  if (!arabic) return showToast('Zikr ka Arabic text likhein!');
  docs.companion.data.tasbeehAzkar = docs.companion.data.tasbeehAzkar || [];
  docs.companion.data.tasbeehAzkar.push({ id: `tas-${Date.now()}`, arabic, english, urdu, target });
  try {
    docs.companion.sha = await ghPutJson('data/companion.json', docs.companion.data, docs.companion.sha, 'Add Tasbeeh Zikr');
    ['tas-arabic', 'tas-en', 'tas-ur'].forEach((id) => { document.getElementById(id).value = ''; });
    renderCompanionAdmin();
    showToast('Tasbeeh Zikr GitHub par save ho gaya!');
  } catch (err) { showToast(err.message, 4500); }
});

document.getElementById('btn-add-dua')?.addEventListener('click', async () => {
  if (!docs.companion.data) await loadCompanion();
  const title = document.getElementById('dua-title').value.trim();
  const titleUrdu = document.getElementById('dua-urdu-title').value.trim();
  const arabic = document.getElementById('dua-arabic').value.trim();
  const urdu = document.getElementById('dua-urdu').value.trim();
  if (!title || !arabic) return showToast('Dua ka Title aur Arabic text zaroori hai!');
  docs.companion.data.duas = docs.companion.data.duas || [];
  docs.companion.data.duas.push({ id: `dua-${Date.now()}`, title, titleUrdu: titleUrdu || title, arabic, urdu });
  try {
    docs.companion.sha = await ghPutJson('data/companion.json', docs.companion.data, docs.companion.sha, `Add Dua: ${title}`);
    ['dua-title', 'dua-urdu-title', 'dua-arabic', 'dua-urdu'].forEach((id) => { document.getElementById(id).value = ''; });
    renderCompanionAdmin();
    showToast('Masnoon Dua GitHub par save ho gayi!');
  } catch (err) { showToast(err.message, 4500); }
});

// ==================== 6. MASAJID JAMA'AT TIMES CMS ====================
async function loadMasajid() {
  const listEl = document.getElementById('masajid-admin-list');
  if (listEl) listEl.innerHTML = '<p class="muted">GitHub se Masajid timings load ho rahe hain...</p>';
  try {
    docs.masajid = await ghGetJson('data/masajid.json');
  } catch {
    try {
      const localRes = await fetch('./data/masajid.json?t=' + Date.now());
      docs.masajid = { data: await localRes.json(), sha: null };
    } catch {
      docs.masajid = { data: { city: 'Sukkur', title: "Masajid Jama'at Times", titleUrdu: 'مساجد اوقاتِ جماعت', masajid: [] }, sha: null };
    }
  }
  renderMasajidAdmin();
}

function resetMasjidForm() {
  ['mas-edit-id', 'mas-name', 'mas-area', 'mas-map', 'mas-photo-file', 'mas-photo-url', 'mas-fajr', 'mas-zuhar', 'mas-asr', 'mas-maghrib', 'mas-isha', 'mas-jummah', 'mas-azan-fajr', 'mas-azan-zuhar', 'mas-azan-asr', 'mas-azan-maghrib', 'mas-azan-isha'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const h = document.getElementById('mas-form-heading');
  if (h) h.textContent = 'Nayi Masjid Add Karein (ya Edit Karein)';
  const sb = document.getElementById('btn-save-masjid');
  if (sb) sb.textContent = '+ Save Masjid to GitHub';
  document.getElementById('btn-cancel-masjid')?.classList.add('hidden');
}

function renderMasajidAdmin() {
  const d = docs.masajid.data;
  if (!d) return;
  const cityInput = document.getElementById('mas-city');
  if (cityInput) cityInput.value = d.city || '';

  const listEl = document.getElementById('masajid-admin-list');
  const list = d.masajid || [];
  if (!list.length) {
    listEl.innerHTML = '<p class="muted">Abhi koi Masjid add nahi hui. Upar form se apni pehli Masjid add karein!</p>';
    return;
  }

  listEl.innerHTML = list.map((m) => `
    <div class="item-box">
      <div class="item-head">
        <div style="display:flex;align-items:center;gap:0.65rem;">
          ${m.photoUrl ? `<img src="${escapeHtml(m.photoUrl)}" alt="" style="width:44px;height:44px;border-radius:10px;object-fit:cover;border:1px solid #D4AF37;" />` : `<span style="font-size:1.5rem;">🕌</span>`}
          <div>
            <div class="item-title">${escapeHtml(m.name)}</div>
            <div class="item-meta">${escapeHtml(m.area || '')} ${m.updatedAt ? `• Updated: ${escapeHtml(m.updatedAt)}` : ''}</div>
          </div>
        </div>
        <div class="btn-row">
          <button class="btn btn-edit" data-edit-masjid="${escapeHtml(m.id)}">✏️ Edit Times</button>
          <button class="btn btn-danger" data-del-masjid="${escapeHtml(m.id)}">Delete</button>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.4rem;font-size:0.75rem;color:#064E3B;font-weight:700;">
        <span class="pill-ok">Fajr: ${escapeHtml(m.fajr || '-')}</span>
        <span class="pill-ok">Zuhar: ${escapeHtml(m.zuhar || '-')}</span>
        <span class="pill-ok">Asr: ${escapeHtml(m.asr || '-')}</span>
        <span class="pill-ok">Maghrib: ${escapeHtml(m.maghrib || '-')}</span>
        <span class="pill-ok">Isha: ${escapeHtml(m.isha || '-')}</span>
        <span class="pill-ok">Jummah: ${escapeHtml(m.jummah || '-')}</span>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('[data-edit-masjid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = (d.masajid || []).find((x) => x.id === btn.dataset.editMasjid);
      if (!m) return;
      document.getElementById('mas-edit-id').value = m.id;
      document.getElementById('mas-name').value = m.name || '';
      document.getElementById('mas-area').value = m.area || '';
      document.getElementById('mas-map').value = m.mapUrl || '';
      document.getElementById('mas-photo-url').value = m.photoUrl || '';
      document.getElementById('mas-fajr').value = m.fajr || '';
      document.getElementById('mas-zuhar').value = m.zuhar || '';
      document.getElementById('mas-asr').value = m.asr || '';
      document.getElementById('mas-maghrib').value = m.maghrib || '';
      document.getElementById('mas-isha').value = m.isha || '';
      document.getElementById('mas-jummah').value = m.jummah || '';
      document.getElementById('mas-azan-fajr').value = m.azanFajr || '';
      document.getElementById('mas-azan-zuhar').value = m.azanZuhar || '';
      document.getElementById('mas-azan-asr').value = m.azanAsr || '';
      document.getElementById('mas-azan-maghrib').value = m.azanMaghrib || '';
      document.getElementById('mas-azan-isha').value = m.azanIsha || '';
      document.getElementById('mas-form-heading').textContent = `✏️ Edit Masjid — ${m.name}`;
      document.getElementById('btn-save-masjid').textContent = '✓ Update Masjid on GitHub';
      document.getElementById('btn-cancel-masjid').classList.remove('hidden');
      document.getElementById('mas-name').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  listEl.querySelectorAll('[data-del-masjid]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Masjid ko delete karein?')) return;
      const delId = btn.dataset.delMasjid;
      d.masajid = (d.masajid || []).filter((x) => x.id !== delId);
      try {
        docs.masajid.sha = await ghPutJson('data/masajid.json', d, docs.masajid.sha, 'Delete Masjid');
        sendInstantNtfyPush('Sync Masajid', JSON.stringify({ type: 'masajid_delete', id: delId, ts: Date.now() }), 'sync_masajid');
        renderMasajidAdmin();
        showToast('Masjid delete ho gayi!');
      } catch (err) { showToast(err.message, 4500); }
    });
  });
}

document.getElementById('btn-reload-masajid')?.addEventListener('click', loadMasajid);
document.getElementById('btn-cancel-masjid')?.addEventListener('click', resetMasjidForm);

document.getElementById('btn-save-mas-city')?.addEventListener('click', async () => {
  if (!docs.masajid.data) await loadMasajid();
  docs.masajid.data.city = document.getElementById('mas-city').value.trim() || 'Sukkur';
  try {
    docs.masajid.sha = await ghPutJson('data/masajid.json', docs.masajid.data, docs.masajid.sha, `Update Masajid city: ${docs.masajid.data.city}`);
    showToast(`City "${docs.masajid.data.city}" GitHub par save ho gaya!`);
  } catch (err) { showToast(err.message, 4500); }
});

function normalizeMasjidTimeInput(raw, defaultPeriod = 'PM') {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return s;
  const h = Number(m[1]);
  const min = m[2];
  if (h > 23 || Number(min) > 59) return s;
  if (m[3]) {
    const hh = String(h === 0 ? 12 : (h > 12 ? h - 12 : h)).padStart(2, '0');
    return `${hh}:${min} ${m[3].toUpperCase()}`;
  }
  if (h >= 13 && h <= 23) return `${String(h - 12).padStart(2, '0')}:${min} PM`;
  if (h === 0) return `12:${min} AM`;
  return `${String(h).padStart(2, '0')}:${min} ${defaultPeriod}`;
}

document.getElementById('btn-save-masjid')?.addEventListener('click', async () => {
  if (!docs.masajid.data) await loadMasajid();
  const editId = document.getElementById('mas-edit-id').value.trim();
  const name = document.getElementById('mas-name').value.trim();
  const area = document.getElementById('mas-area').value.trim();
  const mapUrl = document.getElementById('mas-map').value.trim();
  const photoFile = document.getElementById('mas-photo-file')?.files?.[0] || null;
  let photoUrl = document.getElementById('mas-photo-url').value.trim();
  const fajr = normalizeMasjidTimeInput(document.getElementById('mas-fajr').value, 'AM');
  const zuhar = normalizeMasjidTimeInput(document.getElementById('mas-zuhar').value, 'PM');
  const asr = normalizeMasjidTimeInput(document.getElementById('mas-asr').value, 'PM');
  const maghrib = normalizeMasjidTimeInput(document.getElementById('mas-maghrib').value, 'PM');
  const isha = normalizeMasjidTimeInput(document.getElementById('mas-isha').value, 'PM');
  const jummah = normalizeMasjidTimeInput(document.getElementById('mas-jummah').value, 'PM');
  const azanFajr = normalizeMasjidTimeInput(document.getElementById('mas-azan-fajr')?.value, 'AM');
  const azanZuhar = normalizeMasjidTimeInput(document.getElementById('mas-azan-zuhar')?.value, 'PM');
  const azanAsr = normalizeMasjidTimeInput(document.getElementById('mas-azan-asr')?.value, 'PM');
  const azanMaghrib = normalizeMasjidTimeInput(document.getElementById('mas-azan-maghrib')?.value, 'PM');
  const azanIsha = normalizeMasjidTimeInput(document.getElementById('mas-azan-isha')?.value, 'PM');

  if (!name) return showToast('Masjid ka naam likhna zaroori hai!');

  const btn = document.getElementById('btn-save-masjid');
  btn.disabled = true;
  try {
    if (photoFile) {
      const safeImg = `${Date.now()}-${sanitizeFileName(photoFile.name)}`;
      photoUrl = await ghUploadBinaryFile(
        `images/masajid/${safeImg}`,
        photoFile,
        `Upload Masjid photo: ${name}`,
        (pct, meta) => showUploadProgress(`📷 Uploading Photo: ${name}`, pct, meta)
      );
      hideUploadProgress(1200);
    }

    const nowStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const entry = {
      id: editId || `masjid-${Date.now()}`,
      name,
      area,
      mapUrl: mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${area} ${docs.masajid.data.city || ''}`)}`,
      photoUrl,
      fajr, zuhar, asr, maghrib, isha, jummah,
      azanFajr, azanZuhar, azanAsr, azanMaghrib, azanIsha,
      updatedAt: nowStr
    };

    docs.masajid.data.masajid = docs.masajid.data.masajid || [];
    if (editId) {
      const idx = docs.masajid.data.masajid.findIndex((x) => x.id === editId);
      if (idx >= 0) docs.masajid.data.masajid[idx] = entry;
      else docs.masajid.data.masajid.push(entry);
    } else {
      docs.masajid.data.masajid.push(entry);
    }

    docs.masajid.sha = await ghPutJson('data/masajid.json', docs.masajid.data, docs.masajid.sha, `${editId ? 'Update' : 'Add'} Masjid: ${name}`);
    // Send complete Masjid entry directly inside 1-second silent ntfy push (bypasses GitHub CDN & 60/hr API limits!)
    const lightEntry = { ...entry };
    if (String(lightEntry.photoUrl || '').startsWith('data:')) lightEntry.photoUrl = '';
    sendInstantNtfyPush('Sync Masajid', JSON.stringify({
      type: 'masajid_entry',
      city: docs.masajid.data.city || '',
      entry: lightEntry,
      ts: Date.now()
    }), 'sync_masajid');
    resetMasjidForm();
    renderMasajidAdmin();
    showToast(`✓ ${name} ke Jama'at timings${photoFile ? ' aur Photo' : ''} GitHub par save ho gaye!`);
  } catch (err) {
    hideUploadProgress(1500);
    showToast(err.message, 5000);
  } finally {
    btn.disabled = false;
  }
});

loadSurahCatalog();
loadSavedConfig();


// ==================== 7. ISLAMIC BOOKS LIBRARY ====================
function extractArchiveId(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/archive\.org\/(?:details|download|embed)\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : s.replace(/^\/+|\/+$/g, '');
}

async function loadBooks() {
  const listEl = document.getElementById('books-admin-list');
  if (listEl) listEl.innerHTML = '<p class="muted">GitHub se Islamic Books load ho rahi hain...</p>';
  try {
    docs.books = await ghGetJson('data/books.json');
  } catch {
    try {
      const localRes = await fetch('./data/books.json?t=' + Date.now());
      docs.books = { data: await localRes.json(), sha: null };
    } catch {
      docs.books = { data: { books: [] }, sha: null };
    }
  }
  renderBooksAdmin();
}

let pendingBookPdfUploadIdx = -1;

function renderBooksAdmin() {
  const listEl = document.getElementById('books-admin-list');
  if (!listEl) return;
  const list = docs.books.data?.books || [];
  listEl.innerHTML = list.map((b, i) => {
    const isSavedGh = Boolean((b.githubPdfUrl && isAlreadyOnMyGitHub(b.githubPdfUrl)) || (b.pdfUrl && isAlreadyOnMyGitHub(b.pdfUrl)));
    const extPdf = b.pdfUrl || '';
    return `
      <div class="sub-naat-row">
        <div>
          <strong>${escapeHtml(b.title)}</strong> — <span class="rtl-urdu">${escapeHtml(b.titleUrdu || '')}</span>
          &nbsp; <span class="pill-ok">${b.pages || '?'} Pages</span>
          &nbsp; ${isSavedGh ? '<span class="pill-ok" style="background:#D1FAE5;color:#065F46;">Saved on GitHub ✓</span>' : '<span class="pill-warn">Archive.org Link</span>'}<br/>
          <span class="muted">${escapeHtml(b.author || '')} ${b.archiveId ? `• Archive ID: ${escapeHtml(b.archiveId)}` : ''}</span>
        </div>
        <div class="btn-row">
          ${!isSavedGh && extPdf ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(extPdf)}" target="_blank" rel="noopener" style="text-decoration:none;">⬇ 1. Download PDF</a>` : ''}
          <button class="btn ${isSavedGh ? 'btn-outline' : 'btn-gold'} btn-sm" data-upload-book-pdf="${i}">
            ${isSavedGh ? '↻ Replace GitHub PDF' : '☁ 2. Save PDF to GitHub'}
          </button>
          <button class="btn btn-danger btn-sm" data-del-book="${i}">Delete</button>
        </div>
      </div>
    `;
  }).join('') || '<p class="muted">Abhi koi Islamic Book nahi hai.</p>';

  listEl.querySelectorAll('[data-upload-book-pdf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingBookPdfUploadIdx = Number(btn.dataset.uploadBookPdf);
      const picker = document.getElementById('book-row-pdf-picker');
      if (picker) {
        picker.value = '';
        picker.click();
      }
    });
  });

  listEl.querySelectorAll('[data-del-book]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Islamic Book ko delete karein?')) return;
      docs.books.data.books.splice(Number(btn.dataset.delBook), 1);
      try {
        docs.books.sha = await ghPutJson('data/books.json', docs.books.data, docs.books.sha, 'Delete Islamic Book');
        renderBooksAdmin();
        showToast('Book delete ho gayi!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

document.getElementById('book-row-pdf-picker')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || pendingBookPdfUploadIdx < 0) return;
  const idx = pendingBookPdfUploadIdx;
  pendingBookPdfUploadIdx = -1;
  const book = docs.books.data?.books?.[idx];
  if (!book) return;

  try {
    const safeName = `${book.id || Date.now()}-${sanitizeFileName(file.name)}`;
    const rawUrl = await ghUploadBinaryFile(
      `books/${safeName}`,
      file,
      `Save Book PDF to GitHub: ${book.title}`,
      (pct, meta) => showUploadProgress(`📚 Uploading ${book.title} PDF...`, pct, meta)
    );
    book.githubPdfUrl = rawUrl;
    book.pdfUrl = rawUrl;
    docs.books.sha = await ghPutJson('data/books.json', docs.books.data, docs.books.sha, `Link GitHub PDF for ${book.title}`);
    hideUploadProgress(1200);
    renderBooksAdmin();
    showToast(`✓ "${book.title}" ab hamesha ke liye aapke GitHub mein save ho gayi! App direct GitHub se chalegi.`, 5000);
  } catch (err) {
    hideUploadProgress(1500);
    showToast(err.message, 5000);
  }
});

document.getElementById('btn-book-open-gh-upload')?.addEventListener('click', () => openGitHubUploadPage('books'));

document.getElementById('btn-book-pick-gh')?.addEventListener('click', async (e) => {
  const btnEl = e.currentTarget;
  const selectEl = document.getElementById('book-gh-file-select');
  btnEl.disabled = true;
  const orig = btnEl.textContent;
  btnEl.textContent = '⏳ Loading...';
  try {
    const items = await ghRequest(`/repos/${ghState.owner}/${ghState.repo}/contents/books?ref=${ghState.branch}&t=${Date.now()}`);
    const pdfs = (Array.isArray(items) ? items : [])
      .filter((f) => f.type === 'file' && /\.pdf$/i.test(f.name))
      .sort((a, b) => b.name.localeCompare(a.name));
    if (!pdfs.length) {
      showToast('GitHub ke "books/" folder mein abhi koi .pdf file nahi mili.');
      return;
    }
    selectEl.innerHTML = `<option value="">-- GitHub books/ se PDF select karein (${pdfs.length} files) --</option>` +
      pdfs.map((f) => {
        const rawUrl = `https://raw.githubusercontent.com/${ghState.owner}/${ghState.repo}/${ghState.branch}/books/${encodeURIComponent(f.name)}`;
        return `<option value="${escapeHtml(rawUrl)}">${escapeHtml(f.name)} (${formatMB(f.size || 0)})</option>`;
      }).join('');
    selectEl.classList.remove('hidden');
    showToast(`${pdfs.length} PDF files GitHub se load ho gayin!`);
  } catch (err) {
    showToast(`books/ folder load nahi ho saka: ${err.message}`, 4500);
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = orig;
  }
});

document.getElementById('book-gh-file-select')?.addEventListener('change', (e) => {
  if (e.target.value) {
    document.getElementById('book-pdf-url').value = e.target.value;
    showToast('GitHub PDF link select ho gaya!');
  }
});

document.getElementById('btn-reload-books')?.addEventListener('click', loadBooks);

document.getElementById('btn-sync-default-books')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    if (!docs.books.data) await loadBooks();
    const localRes = await fetch('./data/books.json?t=' + Date.now());
    if (!localRes.ok) throw new Error('Local books.json load nahi ho saki.');
    const localData = await localRes.json();
    const existing = docs.books.data?.books || [];
    const existingIds = new Set(existing.map((b) => b.id));
    const missing = (localData.books || []).filter((b) => !existingIds.has(b.id));
    if (!missing.length) {
      showToast('Tamam default books pehle se GitHub par maujood hain!');
      return;
    }
    docs.books.data.books = [...existing, ...missing];
    docs.books.sha = await ghPutJson('data/books.json', docs.books.data, docs.books.sha, `Add ${missing.length} Islamic Book(s)`);
    renderBooksAdmin();
    showToast(`✓ ${missing.length} nayi kitab GitHub par save ho gayi!`);
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-add-book')?.addEventListener('click', async () => {
  if (!docs.books.data) await loadBooks();
  const title = document.getElementById('book-title')?.value.trim();
  const titleUrdu = document.getElementById('book-title-ur')?.value.trim() || title;
  const author = document.getElementById('book-author')?.value.trim() || '';
  const language = document.getElementById('book-lang')?.value.trim() || 'Urdu / Arabic';
  const archiveId = extractArchiveId(document.getElementById('book-archive-url')?.value || '');
  const pages = Number(document.getElementById('book-pages')?.value || 0) || 100;
  const pdfFile = document.getElementById('book-pdf-file')?.files?.[0] || null;
  let pdfUrl = document.getElementById('book-pdf-url')?.value.trim() || '';
  const subtitle = document.getElementById('book-subtitle')?.value.trim() || `${pages} Pages Complete Book`;

  if (!title || (!archiveId && !pdfUrl && !pdfFile)) {
    return showToast('Book Title aur PDF file (ya Archive.org link) zaroori hai!');
  }

  const btn = document.getElementById('btn-add-book');
  btn.disabled = true;
  try {
    let githubPdfUrl = isAlreadyOnMyGitHub(pdfUrl) ? pdfUrl : '';
    if (pdfFile) {
      const safeName = `${Date.now()}-${sanitizeFileName(pdfFile.name)}`;
      githubPdfUrl = await ghUploadBinaryFile(
        `books/${safeName}`,
        pdfFile,
        `Upload Islamic Book PDF: ${title}`,
        (pct, meta) => showUploadProgress(`📚 Uploading ${title} PDF...`, pct, meta)
      );
      pdfUrl = githubPdfUrl;
      hideUploadProgress(1200);
    }

    docs.books.data.books = docs.books.data.books || [];
    docs.books.data.books.push({
      id: `book-${Date.now()}`,
      title,
      titleUrdu,
      subtitle,
      author,
      language,
      pages,
      archiveId,
      coverUrl: archiveId ? `https://archive.org/services/img/${encodeURIComponent(archiveId)}` : '',
      pdfUrl,
      githubPdfUrl
    });
    docs.books.sha = await ghPutJson('data/books.json', docs.books.data, docs.books.sha, `Add Islamic Book: ${title}`);
    ['book-title', 'book-title-ur', 'book-author', 'book-lang', 'book-archive-url', 'book-pages', 'book-pdf-url', 'book-subtitle'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const fEl = document.getElementById('book-pdf-file');
    if (fEl) fEl.value = '';
    renderBooksAdmin();
    showToast(`📚 "${title}" GitHub par save ho gayi!`);
  } catch (err) {
    hideUploadProgress(1500);
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});


// ==================== 8. HADITH-E-NABAWI (100 SAHIH BUKHARI HADITHS) ====================
async function loadHadith() {
  const listEl = document.getElementById('hadith-admin-list');
  if (listEl) listEl.innerHTML = '<p class="muted">GitHub se Sahih Bukhari Hadiths load ho rahi hain...</p>';
  try {
    docs.hadith = await ghGetJson('data/hadith.json');
  } catch {
    try {
      const localRes = await fetch('./data/hadith.json?t=' + Date.now());
      docs.hadith = { data: await localRes.json(), sha: null };
    } catch {
      docs.hadith = { data: { title: 'Sahih al-Bukhari', titleUrdu: 'صحیح بخاری', items: [] }, sha: null };
    }
  }
  renderHadithAdmin();
}

function renderHadithAdmin() {
  const listEl = document.getElementById('hadith-admin-list');
  const cntEl = document.getElementById('hadith-admin-count');
  if (!listEl) return;
  const list = docs.hadith.data?.items || [];
  if (cntEl) cntEl.textContent = String(list.length);

  listEl.innerHTML = list.map((h, i) => `
    <div class="item-box">
      <div class="item-head">
        <div class="item-title">#${escapeHtml(h.num)} — <span class="rtl-urdu">${escapeHtml(h.ref || `صحیح بخاری: ${h.num}`)}</span></div>
        <button class="btn btn-danger btn-sm" data-del-hadith="${i}">Delete</button>
      </div>
      <div class="rtl-arabic" style="font-size:1.05rem;line-height:1.9;color:#064E3B;margin-top:4px;">${escapeHtml(h.arabic)}</div>
      <div class="rtl-urdu" style="font-size:0.88rem;color:#3B4F47;margin-top:4px;">${escapeHtml(h.urdu)}</div>
    </div>
  `).join('') || '<p class="muted">Abhi koi Hadith nahi hai — upar "✨ Push 100 Sahih Bukhari Hadiths to GitHub" dabayein!</p>';

  listEl.querySelectorAll('[data-del-hadith]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Is Hadith ko delete karein?')) return;
      docs.hadith.data.items.splice(Number(btn.dataset.delHadith), 1);
      try {
        docs.hadith.sha = await ghPutJson('data/hadith.json', docs.hadith.data, docs.hadith.sha, 'Delete Hadith');
        renderHadithAdmin();
        showToast('Hadith delete ho gayi!');
      } catch (err) {
        showToast(err.message, 4500);
      }
    });
  });
}

document.getElementById('btn-reload-hadith')?.addEventListener('click', loadHadith);

document.getElementById('btn-sync-default-hadith')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    if (!docs.hadith.data) await loadHadith();
    const localRes = await fetch('./data/hadith.json?t=' + Date.now());
    if (!localRes.ok) throw new Error('Local hadith.json load nahi ho saki.');
    const localData = await localRes.json();
    const existing = docs.hadith.data?.items || [];
    const existingNums = new Set(existing.map((h) => Number(h.num)));
    const missing = (localData.items || []).filter((h) => !existingNums.has(Number(h.num)));
    if (!missing.length) {
      showToast('Tamam 100 Sahih Bukhari Hadiths pehle se GitHub par maujood hain!');
      return;
    }
    docs.hadith.data.items = [...existing, ...missing].sort((a, b) => Number(a.num || 0) - Number(b.num || 0));
    docs.hadith.sha = await ghPutJson(
      'data/hadith.json',
      docs.hadith.data,
      docs.hadith.sha,
      `Push ${missing.length} Sahih Bukhari Hadiths`
    );
    renderHadithAdmin();
    showToast(`✓ ${missing.length} Sahih Bukhari Hadiths (total ${docs.hadith.data.items.length}) GitHub par save ho gayin!`);
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-add-hadith')?.addEventListener('click', async () => {
  if (!docs.hadith.data) await loadHadith();
  const num = Number(document.getElementById('had-num')?.value || 0) || (docs.hadith.data.items.length + 1);
  const ref = document.getElementById('had-ref')?.value.trim() || `صحیح بخاری: ${num}`;
  const arabic = document.getElementById('had-arabic')?.value.trim();
  const urdu = document.getElementById('had-urdu')?.value.trim();
  if (!arabic || !urdu) return showToast('Arabic text aur Urdu tarjuma dono zaroori hain!');

  const btn = document.getElementById('btn-add-hadith');
  btn.disabled = true;
  try {
    docs.hadith.data.items = docs.hadith.data.items || [];
    docs.hadith.data.items.unshift({
      id: `bukhari-${Date.now()}`,
      num,
      book: 'Sahih al-Bukhari',
      bookUrdu: 'صحیح بخاری',
      ref,
      arabic,
      urdu
    });
    docs.hadith.sha = await ghPutJson('data/hadith.json', docs.hadith.data, docs.hadith.sha, `Add Hadith #${num}`);
    ['had-num', 'had-ref', 'had-arabic', 'had-urdu'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    renderHadithAdmin();
    showToast(`✓ Hadith #${num} GitHub par save ho gayi!`);
  } catch (err) {
    showToast(err.message, 4500);
  } finally {
    btn.disabled = false;
  }
});
