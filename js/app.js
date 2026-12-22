import { APP_CONFIG, getDataBaseUrl } from './config.js?v=99';
import {
  fetchAppData,
  patchMasajidMemoryDoc,
  prefetchAllCoreDataOffline,
  isAudioSavedOffline,
  getSavedAudioUrlSet,
  getOfflineAudioBlobUrl,
  saveAudioOffline,
  getOfflineSummary,
  clearOfflineAudioCache
} from './dataService.js?v=99';
import {
  TASBEEH_AZKAR,
  DAILY_INSPIRATIONS,
  MASNOON_DUAS,
  ALLAH_NAMES_99,
  PAKISTAN_CITIES,
  getPrayerPrefs,
  hasCustomPrayerPrefs,
  savePrayerPrefs,
  format12Hour,
  getNextPrayerInfo,
  formatCountdownHMS,
  getCachedPrayerData,
  refreshPrayerTimes,
  calculateQiblaBearing,
  getCompassDirectionName,
  gregorianToHijri,
  getEffectiveHijriOffset,
  setUserHijriOffset,
  getTodayHijriDate
} from './islamicExtras.js?v=99';
import {
  getAllahNameFawaid,
  PROPHET_NAMES_99,
  formatYaAllahName,
  formatYaProphetName,
  buildProphetNameFazilat
} from './namesData.js?v=99';
import { SELECTED_HADITHS } from '../extra/hadith.js?v=99';

const QURAN_FONTS = [
  { id: 'DigitalKhatt', label: 'Digital Khatt', css: "'DigitalKhattIndoPak', 'Scheherazade New', serif" },
  { id: 'Scheherazade', label: 'Naskh Clear', css: "'Scheherazade New', 'Amiri Quran', serif" },
  { id: 'Amiri', label: 'Amiri Quran', css: "'Amiri Quran', 'Scheherazade New', serif" },
  { id: 'NotoNaskh', label: 'Noto Clear', css: "'Noto Naskh Arabic', 'Scheherazade New', serif" }
];

// ==================== STATE ====================
const state = {
  history: [],
  currentView: { name: 'home', params: {} },
  quranTab: 'surah', // 'para' | 'surah'
  quranAudioCat: 'arabic', // 'arabic' | 'urdu' | 'arabic_urdu'
  quranAudioGroup: 'surah', // 'surah' (114 Surahs) | 'para' (30 Paras)
  quranViewMode: 'mushaf', // 'mushaf' | 'tarjuma'
  quranFontIndex: 0,
  searchQuery: '',
  arabicFontSize: 1.85,
  showUrduTranslation: true,
  nightMode: false,
  audio: null,
  audioBlobUrl: null,
  isPlaying: false,
  repeatAudio: false,
  qaPlaylistFilter: 'all', // 'all' | 'fav'
  fsPlayerTab: 'disc', // 'disc' | 'playlist' | 'lyrics'
  volume: 1,
  activeTrack: null // { routeName, params, titleUrdu, subtitle, url }
};

function getFavoriteAudioIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem('noor_fav_qa') || '[]'));
  } catch {
    return new Set();
  }
}

function toggleFavoriteAudioId(itemId) {
  const favs = getFavoriteAudioIds();
  let isFav = false;
  if (favs.has(itemId)) {
    favs.delete(itemId);
    isFav = false;
  } else {
    favs.add(itemId);
    isFav = true;
  }
  try {
    localStorage.setItem('noor_fav_qa', JSON.stringify([...favs]));
  } catch {}
  return isFav;
}

// ==================== DOM REFS ====================
const splashEl = document.getElementById('splash-screen');
const appShellEl = document.getElementById('app-shell');
const mainEl = document.getElementById('main-content');
const btnBack = document.getElementById('btn-back');
const headerTitleUrdu = document.getElementById('header-title-urdu');
const headerTitleEn = document.getElementById('header-title-en');
const navItems = document.querySelectorAll('.nav-item');
const btnSettings = document.getElementById('btn-settings');
const btnAdminLock = document.getElementById('btn-admin-lock');
const adminPinModal = document.getElementById('admin-pin-modal');
const btnClosePin = document.getElementById('btn-close-pin');
const adminPinInput = document.getElementById('admin-pin-input');
const pinErrorEl = document.getElementById('pin-error');
const btnUnlockAdmin = document.getElementById('btn-unlock-admin');
const dataSourcePill = document.getElementById('data-source-pill');
const currentBaseUrlEl = document.getElementById('current-base-url');
const toastEl = document.getElementById('toast');
const miniPlayerEl = document.getElementById('mini-player');
const miniPlayerTitleEl = document.getElementById('mini-player-title');
const miniPlayerSubEl = document.getElementById('mini-player-sub');
const miniBtnToggle = document.getElementById('mini-btn-toggle');
const miniBtnClose = document.getElementById('mini-btn-close');
const miniPlayerOpen = document.getElementById('mini-player-open');

function syncMiniPlayerUI() {
  if (!miniPlayerEl) return;
  const track = state.activeTrack;
  const onSamePlayerScreen =
    track &&
    state.currentView?.name === track.routeName &&
    JSON.stringify(state.currentView?.params) === JSON.stringify(track.params);

  if (!track || !state.audio || onSamePlayerScreen) {
    miniPlayerEl.classList.add('hidden');
    return;
  }

  miniPlayerTitleEl.textContent = track.titleUrdu || '';
  miniPlayerSubEl.textContent = track.subtitle || '';
  miniBtnToggle.textContent = state.isPlaying ? '⏸' : '▶';
  miniPlayerEl.classList.remove('hidden');
}

function updateMediaSession({ title, artist, onPrev = null, onNext = null }) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || APP_CONFIG.appName,
      artist: artist || APP_CONFIG.appNameUrdu,
      album: APP_CONFIG.appName,
      artwork: [
        { src: './assets/icon.svg', sizes: '512x512', type: 'image/svg+xml' }
      ]
    });

    navigator.mediaSession.setActionHandler('play', () => {
      if (state.audio) {
        state.audio.play().then(() => {
          state.isPlaying = true;
          updatePlayIcon(true);
          syncMiniPlayerUI();
        }).catch(() => {});
      }
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (state.audio) {
        state.audio.pause();
        state.isPlaying = false;
        updatePlayIcon(false);
        syncMiniPlayerUI();
      }
    });
    navigator.mediaSession.setActionHandler('seekbackward', () => {
      if (state.audio) state.audio.currentTime = Math.max(0, state.audio.currentTime - 10);
    });
    navigator.mediaSession.setActionHandler('seekforward', () => {
      if (state.audio) state.audio.currentTime = Math.min(state.audio.duration || 0, state.audio.currentTime + 10);
    });
    navigator.mediaSession.setActionHandler('previoustrack', onPrev);
    navigator.mediaSession.setActionHandler('nexttrack', onNext);
  } catch {}
}

// ==================== INIT ====================
function init() {
  registerServiceWorker();
  setupHeaderAndModal();
  setupBottomNav();

  // Splash Screen (2.5 seconds) -> Main Home Screen
  setTimeout(() => {
    splashEl.classList.add('fade-out');
    appShellEl.classList.remove('hidden');
    navigate('home', {}, false);

    // Background mein poora Quran Pak aur sara core data offline save kar lein
    if (navigator.onLine) {
      setTimeout(() => {
        prefetchAllCoreDataOffline().catch(() => {});
      }, 1200);
    }
  }, APP_CONFIG.SPLASH_DURATION_MS);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function setupHeaderAndModal() {
  btnBack.addEventListener('click', goBack);

  btnSettings?.addEventListener('click', () => {
    if (state.currentView?.name === 'settings') return;
    navigate('settings');
  });

  // Admin PIN Modal
  const openPinModal = () => {
    adminPinInput.value = '';
    pinErrorEl.classList.add('hidden');
    adminPinModal.classList.remove('hidden');
    setTimeout(() => adminPinInput.focus(), 60);
  };

  const verifyPinAndOpenAdmin = () => {
    const entered = adminPinInput.value.trim();
    if (entered === String(APP_CONFIG.ADMIN_PIN || '7860')) {
      adminPinModal.classList.add('hidden');
      window.location.href = './admin.html';
    } else {
      pinErrorEl.classList.remove('hidden');
      adminPinInput.value = '';
      adminPinInput.focus();
    }
  };

  btnAdminLock?.addEventListener('click', openPinModal);
  btnClosePin?.addEventListener('click', () => adminPinModal.classList.add('hidden'));
  adminPinModal?.addEventListener('click', (e) => {
    if (e.target === adminPinModal) adminPinModal.classList.add('hidden');
  });
  btnUnlockAdmin?.addEventListener('click', verifyPinAndOpenAdmin);
  adminPinInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') verifyPinAndOpenAdmin();
  });
}

function setupBottomNav() {
  navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      const route = btn.dataset.route;
      state.history = [];
      navigate(route, {}, false);
    });
  });

  // Slide-Out Sidebar Drawer (Left 3-line menu button) — respects Admin's sidebarItems config!
  const sidebarOverlay = document.getElementById('app-sidebar-overlay');
  const openSidebar = () => {
    const vBadge = document.getElementById('sidebar-ver-badge');
    if (vBadge) vBadge.textContent = `v${getInstalledAppVersion()}`;
    const nLbl = document.getElementById('drawer-night-lbl');
    if (nLbl) nLbl.textContent = `Quran Night Mode: ${state.nightMode ? 'ON' : 'OFF'}`;

    // Apply Admin Panel sidebar visibility filter (if configured)
    const allowedSidebar = Array.isArray(liveCompanionDoc?.sidebarItems) && liveCompanionDoc.sidebarItems.length
      ? new Set(liveCompanionDoc.sidebarItems)
      : null;
    sidebarOverlay?.querySelectorAll('[data-drawer-route]').forEach((btn) => {
      const k = btn.dataset.drawerRoute;
      btn.style.display = (!allowedSidebar || allowedSidebar.has(k)) ? '' : 'none';
    });
    sidebarOverlay?.querySelectorAll('[data-drawer-tool]').forEach((btn) => {
      const k = btn.dataset.drawerTool;
      // Always keep settings/admin accessible if admin didn't hide them
      btn.style.display = (!allowedSidebar || allowedSidebar.has(`tool:${k}`)) ? '' : 'none';
    });

    sidebarOverlay?.classList.remove('hidden');
  };
  const closeSidebar = () => sidebarOverlay?.classList.add('hidden');

  document.getElementById('btn-menu-drawer')?.addEventListener('click', openSidebar);
  document.getElementById('btn-close-sidebar')?.addEventListener('click', closeSidebar);
  sidebarOverlay?.addEventListener('click', (e) => {
    if (e.target === sidebarOverlay) closeSidebar();
  });

  sidebarOverlay?.querySelectorAll('[data-drawer-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeSidebar();
      const route = btn.dataset.drawerRoute;
      if (route === 'home') {
        state.history = [];
        navigate('home', {}, false);
      } else {
        navigate(route);
      }
    });
  });

  document.getElementById('drawer-btn-refresh')?.addEventListener('click', () => {
    closeSidebar();
    document.getElementById('btn-refresh-app')?.click();
  });

  document.getElementById('drawer-btn-night')?.addEventListener('click', () => {
    state.nightMode = !state.nightMode;
    const nLbl = document.getElementById('drawer-night-lbl');
    if (nLbl) nLbl.textContent = `Quran Night Mode: ${state.nightMode ? 'ON' : 'OFF'}`;
    showToast(`🌙 Quran Night Mode ${state.nightMode ? 'ON' : 'OFF'}`);
    if (state.currentView.name === 'quran-reader' || state.currentView.name === 'settings') {
      renderCurrentView();
    }
  });

  document.getElementById('drawer-btn-share')?.addEventListener('click', async () => {
    closeSidebar();
    const shareText = `🌙 Noor-e-Islam (نورِ اسلام) — Quran Sharif, Quran MP3, Naat Sharif, 100 Sahih Bukhari Hadiths, Islamic Books, Masajid Jama'at Times & Qibla Finder!`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Noor-e-Islam', text: shareText }); return; } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareText);
      showToast('✓ App details copy ho gayin — ab WhatsApp par share karein!');
    } catch {
      showToast(shareText, 4000);
    }
  });

  document.getElementById('drawer-btn-settings')?.addEventListener('click', () => {
    closeSidebar();
    navigate('settings');
  });

  document.getElementById('drawer-btn-admin')?.addEventListener('click', () => {
    closeSidebar();
    adminPinInput.value = '';
    pinErrorEl.classList.add('hidden');
    adminPinModal.classList.remove('hidden');
    setTimeout(() => adminPinInput.focus(), 100);
  });

  // Notification Bell Icon & Alert Center (Live ntfy Stream + App Updates + Next Namaz / Masjid Alerts)
  const notifModal = document.getElementById('notif-center-modal');
  const notifBody = document.getElementById('notif-center-body');
  const bellBadge = document.getElementById('notif-bell-badge');
  const NTFY_SSE_URL = 'https://ntfy.sh/noor_e_islam_abidoflove_2026/sse?since=24h';
  const NTFY_POLL_URL = 'https://ntfy.sh/noor_e_islam_abidoflove_2026/json?poll=1&since=24h';
  let liveNtfyMessages = [];

  const getSeenNtfyId = () => {
    try { return localStorage.getItem('noor_seen_ntfy_id_v1') || ''; } catch { return ''; }
  };

  const applyRealtimeMasajidSync = (rawPayload, msgTimeSec, isRealtime) => {
    let payload = null;
    try { payload = JSON.parse(rawPayload); } catch {}
    const payloadTs = Number(payload?.ts || (msgTimeSec ? msgTimeSec * 1000 : 0) || 0);
    let lastTs = 0;
    try { lastTs = Number(localStorage.getItem('noor_last_masjid_sync_ts') || 0); } catch {}
    if (!isRealtime && (!payloadTs || payloadTs <= lastTs)) return;
    if (payloadTs > lastTs) {
      try { localStorage.setItem('noor_last_masjid_sync_ts', String(payloadTs)); } catch {}
    }

    if (payload?.type === 'masajid_entry' && payload.entry) {
      const entry = payload.entry;
      patchMasajidMemoryDoc(entry, payloadTs || Date.now(), false);
      const saved = getHomeMasjid();
      if (saved && (saved.id === entry.id || (saved.name && entry.name && saved.name === entry.name))) {
        try { localStorage.setItem(HOME_MASJID_KEY, JSON.stringify(entry)); } catch {}
      }
      if (adminDefaultMasjidObj && (adminDefaultMasjidObj.id === entry.id || (adminDefaultMasjidObj.name && adminDefaultMasjidObj.name === entry.name))) {
        adminDefaultMasjidObj = entry;
      } else if (liveCompanionDoc?.defaultMasjidId === entry.id) {
        adminDefaultMasjidObj = entry;
      }
      syncNativePrayerAlarms();
      if (state.currentView.name === 'home' || state.currentView.name === 'prayer-times' || state.currentView.name === 'masajid') {
        renderCurrentView();
      }
      return;
    }

    if (payload?.type === 'masajid_delete' && payload.id) {
      patchMasajidMemoryDoc(payload.id, payloadTs || Date.now(), true);
      syncNativePrayerAlarms();
      if (state.currentView.name === 'home' || state.currentView.name === 'prayer-times' || state.currentView.name === 'masajid') {
        renderCurrentView();
      }
      return;
    }

    if (payload?.type === 'companion_sync') {
      if (!liveCompanionDoc) liveCompanionDoc = {};
      if (typeof payload.notifAzan === 'boolean') liveCompanionDoc.notifAzan = payload.notifAzan;
      if (typeof payload.notifBeforeMin === 'number') liveCompanionDoc.notifBeforeMin = payload.notifBeforeMin;
      if (typeof payload.notifAtTime === 'boolean') liveCompanionDoc.notifAtTime = payload.notifAtTime;
      if (typeof payload.defaultMasjidId === 'string') {
        liveCompanionDoc.defaultMasjidId = payload.defaultMasjidId;
        fetchAppData('masajid').then((mDoc) => {
          syncHomeMasjidFromDoc(mDoc);
          syncNativePrayerAlarms();
          if (state.currentView.name === 'home' || state.currentView.name === 'prayer-times' || state.currentView.name === 'masajid') {
            renderCurrentView();
          }
        }).catch(() => {});
      } else {
        syncNativePrayerAlarms();
      }
      return;
    }

    if (isRealtime) {
      fetchAppData('masajid', { forceRefresh: true, bypassThrottle: true }).then((freshMas) => {
        if (freshMas) {
          syncHomeMasjidFromDoc(freshMas);
          syncNativePrayerAlarms();
          if (state.currentView.name === 'home' || state.currentView.name === 'prayer-times' || state.currentView.name === 'masajid') {
            renderCurrentView();
          }
        }
      }).catch(() => {});
    }
  };

  const ingestNtfyMessage = (msg, isRealtime = false) => {
    if (!msg || msg.event !== 'message' || !msg.message) return;
    // Silent 1-second Masjid/Azan time sync signal (never clutters user's bell inbox!)
    if (Array.isArray(msg.tags) && msg.tags.includes('sync_masajid')) {
      applyRealtimeMasajidSync(msg.message, msg.time, isRealtime);
      return;
    }
    if (liveNtfyMessages.some((m) => m.id === msg.id)) return;
    const item = {
      id: msg.id,
      title: msg.title || '📢 Noor-e-Islam Alert',
      body: msg.message,
      time: msg.time ? new Date(msg.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
    };
    liveNtfyMessages.unshift(item);
    if (liveNtfyMessages.length > 10) liveNtfyMessages = liveNtfyMessages.slice(0, 10);

    // If this push is a New App Update (e.g. "Noor-e-Islam Update v1.0.23"), unlock Update Now in 1 SECOND (zero CDN wait)!
    const verMatch = String(item.title || '').match(/Update\s+v?(\d+\.\d+(?:\.\d+)?)/i);
    if (verMatch) {
      const pushedVer = verMatch[1];
      if (!liveCompanionDoc) liveCompanionDoc = {};
      if (compareAppVersions(pushedVer, liveCompanionDoc.latestVersion || '1.0.0') > 0) {
        liveCompanionDoc.latestVersion = pushedVer;
        liveCompanionDoc.updateNotes = item.body || liveCompanionDoc.updateNotes || '';
      }
      if (compareAppVersions(pushedVer, getInstalledAppVersion()) > 0) {
        showInstantUpdateBanner(pushedVer, (liveCompanionDoc.apkDownloadUrl || '').trim(), item.body || '');
        if (state.currentView.name === 'settings') renderSettings();
      }
    }

    updateBellBadge();
    if (isRealtime) {
      showToast(`🔔 ${item.title}: ${item.body}`, 4000);
    }
  };

  // Initial fast poll + real-time EventSource so Bell Icon ALWAYS shows live messages instantly!
  const pollNtfyOnce = async () => {
    if (!navigator.onLine) return;
    try {
      const r = await fetch(NTFY_POLL_URL, { cache: 'no-store' });
      if (!r.ok) return;
      const txt = await r.text();
      txt.trim().split('\n').forEach((line) => {
        if (!line.trim()) return;
        try { ingestNtfyMessage(JSON.parse(line), false); } catch {}
      });
    } catch {}
  };

  try {
    const es = new EventSource(NTFY_SSE_URL);
    es.onmessage = (ev) => {
      try { ingestNtfyMessage(JSON.parse(ev.data), true); } catch {}
    };
  } catch {}
  setTimeout(pollNtfyOnce, 600);

  const updateBellBadge = () => {
    if (!bellBadge) return;
    const curVer = getInstalledAppVersion();
    const latVer = String(liveCompanionDoc?.latestVersion || curVer).replace(/^v/i, '');
    const hasUpd = compareAppVersions(latVer, curVer) > 0;
    const hm = getHomeMasjid() || adminDefaultMasjidObj;
    const pData = getCachedPrayerData();
    const nextInfo = getNextPrayerInfo(hm ? getMasjidTimingsAs24h(hm) : pData.timings);
    const soonNamaz = nextInfo && nextInfo.remainingSec <= 1800; // within 30 min
    const ann = liveCompanionDoc?.latestAnnouncement;
    const seenAnnId = (() => { try { return localStorage.getItem('noor_seen_bell_ann_v1') || ''; } catch { return ''; } })();
    const hasUnreadAnn = Boolean(ann?.id && ann?.body && ann.id !== seenAnnId);
    const seenNtfy = getSeenNtfyId();
    const unreadNtfyCount = liveNtfyMessages.length
      ? (seenNtfy ? Math.max(0, liveNtfyMessages.findIndex((m) => m.id === seenNtfy)) : liveNtfyMessages.length)
      : 0;
    const count = (hasUpd ? 1 : 0) + (soonNamaz ? 1 : 0) + (unreadNtfyCount > 0 ? unreadNtfyCount : (hasUnreadAnn ? 1 : 0));
    if (count > 0) {
      bellBadge.textContent = String(count);
      bellBadge.classList.remove('hidden');
    } else {
      bellBadge.classList.add('hidden');
    }
  };
  window.__updateBellBadge = updateBellBadge;

  const openNotifCenter = async () => {
    if (!notifModal || !notifBody) return;
    await pollNtfyOnce();
    if (!liveCompanionDoc && navigator.onLine) {
      await ensureCompanionDoc();
    }
    if (liveNtfyMessages.length) {
      try { localStorage.setItem('noor_seen_ntfy_id_v1', liveNtfyMessages[0].id); } catch {}
    }
    updateBellBadge();
    const curVer = getInstalledAppVersion();
    const latVer = String(liveCompanionDoc?.latestVersion || curVer).replace(/^v/i, '');
    const hasUpd = compareAppVersions(latVer, curVer) > 0;
    const apkUrl = (liveCompanionDoc?.apkDownloadUrl || '').trim();
    const notes = (liveCompanionDoc?.updateNotes || '').trim();

    const hm = getHomeMasjid() || adminDefaultMasjidObj;
    const pData = getCachedPrayerData();
    const activeTimings = hm ? getMasjidTimingsAs24h(hm) : pData.timings;
    const nextInfo = getNextPrayerInfo(activeTimings);
    const placeName = hm ? hm.name : (pData.city || 'Your City');
    const notifOn = isPrayerNotifEnabled();
    const azanOn = liveCompanionDoc?.notifAzan !== false;
    const minPre = typeof liveCompanionDoc?.notifBeforeMin === 'number' ? liveCompanionDoc.notifBeforeMin : 5;
    const atTimeOn = liveCompanionDoc?.notifAtTime !== false;

    const ann = liveCompanionDoc?.latestAnnouncement;
    if (ann?.id) {
      try { localStorage.setItem('noor_seen_bell_ann_v1', ann.id); } catch {}
      updateBellBadge();
    }

    const ntfyHtml = liveNtfyMessages.length
      ? liveNtfyMessages.slice(0, 5).map((m) => `
          <div class="notif-item-card" style="background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border:1.5px solid #D4AF37;">
            <div class="notif-item-title" style="color:#78350F;">
              <span>📢 ${escapeHtml(m.title)}</span>
              <span style="font-size:0.68rem;font-weight:600;">${escapeHtml(m.time)}</span>
            </div>
            <div class="notif-item-desc" style="color:#451A03;font-size:0.82rem;margin-top:0.3rem;">${escapeHtml(m.body)}</div>
          </div>
        `).join('')
      : (ann?.body ? `
          <div class="notif-item-card" style="background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border:1.5px solid #D4AF37;">
            <div class="notif-item-title" style="color:#78350F;">
              <span>📢 ${escapeHtml(ann.title || 'Admin Message')}</span>
              <span style="font-size:0.68rem;font-weight:600;">${escapeHtml(ann.sentAt || '')}</span>
            </div>
            <div class="notif-item-desc" style="color:#451A03;font-size:0.82rem;margin-top:0.35rem;">${escapeHtml(ann.body)}</div>
          </div>
        ` : '');

    notifBody.innerHTML = `
      ${ntfyHtml}
      ${hasUpd ? `
        <div class="notif-item-card urgent">
          <div class="notif-item-title">
            <span>🔴 New App Update Available</span>
            <span>v${escapeHtml(latVer)}</span>
          </div>
          <div class="notif-item-desc">${escapeHtml(notes || 'Naye features aur improvements ke liye abhi update karein.')}</div>
          <button id="bell-btn-update-now" class="pin-submit-btn" style="margin-top:0.55rem;background:linear-gradient(135deg,#DC2626,#B91C1C);color:#FFF;">
            ⬇ Update Now (v${escapeHtml(latVer)})
          </button>
        </div>
      ` : `
        <div class="notif-item-card" style="background:#ECFDF5;border-color:#10B981;">
          <div class="notif-item-title" style="color:#065F46;">
            <span>✓ App Latest Version par hai</span>
            <span>v${escapeHtml(curVer)}</span>
          </div>
          <div class="notif-item-desc" style="color:#047857;">Koi pending update nahi hai.</div>
        </div>
      `}

      <div class="notif-item-card">
        <div class="notif-item-title">
          <span>🕌 Next Namaz Alert — ${escapeHtml(nextInfo.name)}</span>
          <span class="tag-pill">${escapeHtml(nextInfo.time12)}</span>
        </div>
        <div class="notif-item-desc">
          <strong>${escapeHtml(placeName)}</strong> • Baqi waqt: <strong>${formatCountdownHMS(nextInfo.remainingSec)}</strong><br/>
          Alerts (${notifOn ? 'ON ✓' : 'OFF'}):
          ${azanOn ? 'Azan ✓' : 'Azan ✕'} •
          ${minPre > 0 ? `${minPre}m Pehle ✓` : 'Pre-Alert ✕'} •
          ${atTimeOn ? 'Start Time ✓' : 'Start ✕'}
        </div>
        <div style="display:flex;gap:0.45rem;margin-top:0.55rem;">
          <button id="bell-btn-prayer" class="tool-btn active" style="flex:1;padding:0.45rem;">🕌 Prayer Times</button>
          <button id="bell-btn-settings" class="tool-btn" style="flex:1;padding:0.45rem;">⚙️ Settings</button>
        </div>
      </div>
    `;

    notifModal.classList.remove('hidden');

    document.getElementById('bell-btn-update-now')?.addEventListener('click', (e) => {
      performAppUpdate(apkUrl, latVer, e.currentTarget);
    });
    document.getElementById('bell-btn-prayer')?.addEventListener('click', () => {
      notifModal.classList.add('hidden');
      navigate('prayer-times');
    });
    document.getElementById('bell-btn-settings')?.addEventListener('click', () => {
      notifModal.classList.add('hidden');
      navigate('settings');
    });
  };

  document.getElementById('btn-notif-bell')?.addEventListener('click', openNotifCenter);
  document.getElementById('btn-close-notif-center')?.addEventListener('click', () => notifModal?.classList.add('hidden'));
  notifModal?.addEventListener('click', (e) => {
    if (e.target === notifModal) notifModal.classList.add('hidden');
  });

  // Auto-check GitHub live on startup, on tab/app resume, and every 30s so Update Bell & Alert trigger INSTANTLY!
  let lastNotifiedUpdateVer = '';
  const showInstantUpdateBanner = (newVer, apkUrl, notes) => {
    if (lastNotifiedUpdateVer === newVer) return;
    lastNotifiedUpdateVer = newVer;
    if (window.AndroidBridge?.sendTestNotification) {
      try {
        window.AndroidBridge.sendTestNotification(
          `🔴 Noor-e-Islam Update v${newVer}`,
          notes || 'Naya update available hai — app khol kar Update Now par click karein!'
        );
      } catch {}
    }
    document.getElementById('live-update-alert-banner')?.remove();
    const b = document.createElement('div');
    b.id = 'live-update-alert-banner';
    b.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);width:min(94vw,430px);z-index:340;background:#FEF2F2;color:#991B1B;border:1.5px solid #EF4444;border-radius:14px;padding:0.75rem 0.9rem;box-shadow:0 12px 28px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:space-between;gap:0.6rem;';
    b.innerHTML = `
      <div style="min-width:0;">
        <div style="font-weight:800;font-size:0.84rem;">🔴 New Update v${escapeHtml(newVer)} Available!</div>
        <div style="font-size:0.74rem;color:#7F1D1D;margin-top:2px;">${escapeHtml(notes || 'Naye features ke liye abhi update karein.')}</div>
      </div>
      <div style="display:flex;gap:0.35rem;align-items:center;">
        <button id="btn-banner-update-now" style="border:none;background:#DC2626;color:#FFF;font-weight:700;font-size:0.74rem;padding:0.42rem 0.65rem;border-radius:9px;cursor:pointer;white-space:nowrap;">⬇ Update</button>
        <button id="btn-banner-update-close" style="border:none;background:transparent;color:#991B1B;font-weight:700;font-size:0.95rem;padding:0.2rem 0.35rem;cursor:pointer;">✕</button>
      </div>
    `;
    document.body.appendChild(b);
    b.querySelector('#btn-banner-update-now')?.addEventListener('click', (e) => {
      performAppUpdate(apkUrl, newVer, e.currentTarget);
    });
    b.querySelector('#btn-banner-update-close')?.addEventListener('click', () => b.remove());
  };

  const checkLiveUpdateForBell = async () => {
    if (navigator.onLine) {
      try {
        await pollNtfyOnce();
        const freshComp = await fetchAppData('companion', { forceRefresh: true });
        if (freshComp && typeof freshComp === 'object') {
          liveCompanionDoc = freshComp;
          const curVer = getInstalledAppVersion();
          const latVer = String(freshComp.latestVersion || curVer).replace(/^v/i, '');
          if (compareAppVersions(latVer, curVer) > 0) {
            showInstantUpdateBanner(latVer, (freshComp.apkDownloadUrl || '').trim(), (freshComp.updateNotes || '').trim());
          }
          // Check for new Admin Broadcast Announcement!
          const ann = freshComp.latestAnnouncement;
          if (ann?.id && ann?.body) {
            let lastPushedAnn = '';
            try { lastPushedAnn = localStorage.getItem('noor_last_ann_id_v1') || ''; } catch {}
            if (lastPushedAnn !== String(ann.id)) {
              try { localStorage.setItem('noor_last_ann_id_v1', String(ann.id)); } catch {}
              triggerPrayerNotificationWithAzan(ann.title || '📢 Noor-e-Islam Message', ann.body, false);
            }
          }
        }
        const freshMas = await fetchAppData('masajid', { forceRefresh: true }).catch(() => null);
        if (freshMas) {
          syncHomeMasjidFromDoc(freshMas);
          if (state.currentView.name === 'home' || state.currentView.name === 'prayer-times' || state.currentView.name === 'masajid') {
            renderCurrentView();
          }
        }
        syncNativePrayerAlarms();
      } catch {}
    }
    updateBellBadge();
  };

  setTimeout(checkLiveUpdateForBell, 900);
  setInterval(checkLiveUpdateForBell, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkLiveUpdateForBell();
  });
  window.addEventListener('focus', () => checkLiveUpdateForBell());

  // Header Refresh button (force-refreshes live data, updates Home Masjid times & current view)
  document.getElementById('btn-refresh-app')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.style.opacity = '0.5';
    showToast('↻ Latest data refresh ho raha hai...');
    try {
      await pollNtfyOnce();
      const [freshComp, freshMas] = await Promise.all([
        fetchAppData('companion', { forceRefresh: true, bypassThrottle: true }).catch(() => null),
        fetchAppData('masajid', { forceRefresh: true, bypassThrottle: true }).catch(() => null)
      ]);
      if (freshComp) liveCompanionDoc = freshComp;
      if (freshMas) syncHomeMasjidFromDoc(freshMas);
      await Promise.allSettled([
        fetchAppData('books', { forceRefresh: true }),
        fetchAppData('hadith', { forceRefresh: true }),
        fetchAppData('naats', { forceRefresh: true }),
        fetchAppData('quranAudio', { forceRefresh: true })
      ]);
      syncNativePrayerAlarms();
      if (window.__updateBellBadge) window.__updateBellBadge();
      await renderCurrentView();
      showToast('✓ App aur latest Masjid timings refresh ho gayin!');
    } catch {
      showToast('Internet check karein.');
    } finally {
      btn.style.opacity = '1';
    }
  });

  // Mini-Player controls (background playback across screens)
  miniBtnToggle?.addEventListener('click', () => {
    if (!state.audio) return;
    if (state.isPlaying) {
      state.audio.pause();
      state.isPlaying = false;
    } else {
      state.audio.play().then(() => {
        state.isPlaying = true;
        syncMiniPlayerUI();
      }).catch(() => {});
    }
    syncMiniPlayerUI();
  });

  miniBtnClose?.addEventListener('click', () => {
    stopAudio();
    syncMiniPlayerUI();
  });

  miniPlayerOpen?.addEventListener('click', () => {
    if (!state.activeTrack) return;
    navigate(state.activeTrack.routeName, state.activeTrack.params);
  });
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2400);
}

// ==================== ROUTING ====================
function navigate(name, params = {}, pushHistory = true) {
  if (pushHistory && state.currentView) {
    state.history.push(state.currentView);
  }
  state.currentView = { name, params };
  state.searchQuery = '';
  renderCurrentView();
  syncMiniPlayerUI();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function goBack() {
  if (state.history.length > 0) {
    state.currentView = state.history.pop();
    renderCurrentView();
    syncMiniPlayerUI();
  } else {
    navigate('home', {}, false);
  }
}

function setHeader(urduTitle, enTitle, showBack = true) {
  headerTitleUrdu.textContent = urduTitle;
  headerTitleUrdu.classList.toggle('is-long', String(urduTitle || '').length > 18);
  headerTitleEn.textContent = enTitle;
  btnBack.classList.toggle('hidden', !showBack);
}

function updateBottomNavActive(routeKey) {
  navItems.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === routeKey);
  });
}

function showLoading() {
  mainEl.innerHTML = `
    <div class="loading-spinner">
      <div class="spinner-ring"></div>
      <p>Data load ho raha hai...</p>
    </div>
  `;
}

function showError(err) {
  mainEl.innerHTML = `
    <div class="info-notice">
      <strong>Data Load Error</strong><br/>
      ${escapeHtml(err.message)}<br/><br/>
      Barah-e-karam <code>js/config.js</code> mein apna GitHub URL ya local server check karein.
    </div>
  `;
}

// Track active background MP3 downloads (url -> pct 0..100) so progress persists across screens
const activeDownloads = new Map();
const DL_RING_CIRC = 2 * Math.PI * 16; // r=16 inside 38x38 svg

function renderDownloadIconInner(isSaved, pct = null) {
  if (pct !== null) {
    const offset = (DL_RING_CIRC * (1 - pct / 100)).toFixed(1);
    return `
      <svg class="dl-ring-svg" viewBox="0 0 38 38">
        <circle class="dl-ring-bg" cx="19" cy="19" r="16"></circle>
        <circle class="dl-ring-fg" cx="19" cy="19" r="16"
          stroke-dasharray="${DL_RING_CIRC.toFixed(1)}"
          stroke-dashoffset="${offset}"></circle>
      </svg>
      <span class="dl-pct-text">${Math.round(pct)}%</span>
    `;
  }
  if (isSaved) {
    // Headphone icon when already downloaded offline!
    return `
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 18v-6a9 9 0 0 1 18 0v6"/>
        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>
      </svg>
    `;
  }
  // Download icon when not downloaded yet!
  return `
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
      <polyline points="7 10 12 15 17 10"/>
      <line x1="12" y1="15" x2="12" y2="3"/>
    </svg>
  `;
}

function triggerBackgroundDownload(audioUrl, btnEl, onComplete) {
  if (!audioUrl || activeDownloads.has(audioUrl)) return;
  activeDownloads.set(audioUrl, 1);

  const updateBtn = (pct, done = false) => {
    // Update the button if still in DOM
    document.querySelectorAll(`[data-dl-url="${CSS.escape(audioUrl)}"]`).forEach((b) => {
      if (done) {
        b.classList.remove('downloading');
        b.classList.add('saved');
        b.innerHTML = renderDownloadIconInner(true, null);
      } else {
        b.classList.add('downloading');
        b.innerHTML = renderDownloadIconInner(false, pct);
      }
    });
  };

  updateBtn(2, false);
  showToast('Offline download shuru ho gaya...');

  saveAudioOffline(audioUrl, (pct) => {
    activeDownloads.set(audioUrl, pct);
    updateBtn(pct, false);
  }).then((ok) => {
    activeDownloads.delete(audioUrl);
    if (ok) {
      updateBtn(100, true);
      showToast('✓ Offline download complete!');
      if (onComplete) onComplete();
    } else {
      document.querySelectorAll(`[data-dl-url="${CSS.escape(audioUrl)}"]`).forEach((b) => {
        b.classList.remove('downloading');
        b.innerHTML = renderDownloadIconInner(false, null);
      });
      showToast('Download nahi ho saka — internet check karein.');
    }
  });
}

let homePrayerTimer = null;
let qiblaOrientHandler = null;

function cleanupCompanionListeners() {
  if (homePrayerTimer) {
    clearInterval(homePrayerTimer);
    homePrayerTimer = null;
  }
  if (qiblaOrientHandler) {
    window.removeEventListener('deviceorientation', qiblaOrientHandler, true);
    qiblaOrientHandler = null;
  }
}

async function renderCurrentView() {
  const { name, params } = state.currentView;
  mainEl.classList.remove('reader-night');
  cleanupCompanionListeners();

  switch (name) {
    case 'home':
      updateBottomNavActive('home');
      renderHome();
      break;
    case 'quran':
      updateBottomNavActive('quran');
      await renderQuranHome();
      break;
    case 'quran-reader':
      updateBottomNavActive('quran');
      await renderQuranReader(params);
      break;
    case 'quran-audio':
      updateBottomNavActive('quran');
      await renderQuranAudioHome();
      break;
    case 'quran-audio-player':
      updateBottomNavActive('quran');
      await renderQuranAudioPlayer(params.catId, params.itemId);
      break;
    case 'selected-surahs':
      updateBottomNavActive('quran');
      await renderSelectedSurahs();
      break;
    case 'kalimat':
      updateBottomNavActive('home');
      await renderKalimat();
      break;
    case 'durood':
      updateBottomNavActive('home');
      await renderDurood();
      break;
    case 'naats':
      updateBottomNavActive('naats');
      await renderNaatReciters();
      break;
    case 'naat-list':
      updateBottomNavActive('naats');
      await renderNaatList(params.reciterId);
      break;
    case 'naat-detail':
      updateBottomNavActive('naats');
      await renderNaatDetail(params.reciterId, params.naatId);
      break;
    case 'tasbeeh':
      updateBottomNavActive('tasbeeh');
      renderTasbeeh();
      break;
    case 'qibla':
      updateBottomNavActive('qibla');
      renderQibla();
      break;
    case 'allah-names':
      updateBottomNavActive('home');
      renderAllahNames();
      break;
    case 'duas':
      updateBottomNavActive('home');
      renderDuas();
      break;
    case 'calendar':
      updateBottomNavActive('home');
      renderCalendar();
      break;
    case 'prayer-times':
      updateBottomNavActive('home');
      await renderPrayerTimes();
      break;
    case 'masajid':
      updateBottomNavActive('home');
      await renderMasajidHome();
      break;
    case 'masjid-detail':
      updateBottomNavActive('home');
      await renderMasjidDetail(params.masjidId);
      break;
    case 'books':
      updateBottomNavActive('home');
      await renderBooksHome();
      break;
    case 'book-reader':
      updateBottomNavActive('home');
      await renderBookReader(params.bookId);
      break;
    case 'hadith':
      updateBottomNavActive('home');
      await renderHadith();
      break;
    case 'settings':
      updateBottomNavActive('home');
      await renderSettings();
      break;
    default:
      renderHome();
  }
  syncMiniPlayerUI();
}

// ==================== 1. MODERN ISLAMIC HOME SCREEN ====================
function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  if (h < 21) return 'Good Evening';
  return 'Good Night';
}

let liveCompanionDoc = null;
let adminDefaultMasjidObj = null;

async function ensureCompanionDoc() {
  try {
    const doc = await fetchAppData('companion');
    if (doc && typeof doc === 'object') {
      liveCompanionDoc = doc;
      if (doc.defaultMasjidId) {
        try {
          const mDoc = await getMasajidDoc();
          adminDefaultMasjidObj = (mDoc?.masajid || []).find((x) => x.id === doc.defaultMasjidId) || null;
        } catch {}
      } else {
        adminDefaultMasjidObj = null;
      }
      return doc;
    }
  } catch {}
  return liveCompanionDoc;
}

function renderHome() {
  setHeader('اَلصَّلٰوۃُ وَالسَّلَامُ عَلَیْکَ یَا رَسُوْلَ اللّٰہ ﷺ', APP_CONFIG.appName, false);

  const comp = liveCompanionDoc || {};
  const greetingText = comp.greeting || 'Assalamu Alaikum 👋';
  const inspList = (comp.inspirations && comp.inspirations.length) ? comp.inspirations : DAILY_INSPIRATIONS;
  const visibleSet = Array.isArray(comp.visibleFeatures) && comp.visibleFeatures.length
    ? new Set(comp.visibleFeatures)
    : null;

  let prayerData = getCachedPrayerData();
  const homeMasjid = getHomeMasjid() || adminDefaultMasjidObj;
  const activeTimings = homeMasjid ? getMasjidTimingsAs24h(homeMasjid) : prayerData.timings;
  const nextInfo = getNextPrayerInfo(activeTimings);
  const [timeNum, timeAmPm] = nextInfo.time12.split(' ');
  const insp = inspList[new Date().getDate() % inspList.length];

  const allFeatures = [
    { route: 'quran', label: 'Quran Sharif', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 5a2 2 0 012-2h6a2 2 0 012 2v15a1 1 0 00-1-1H4a2 2 0 01-2-2V5z"/><path d="M22 5a2 2 0 00-2-2h-6a2 2 0 00-2 2v15a1 1 0 011-1h7a2 2 0 002-2V5z"/></svg>` },
    { route: 'quran-audio', label: 'Quran MP3', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 18v-6a9 9 0 0118 0v6"/><path d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z"/></svg>` },
    { route: 'naats', label: 'Naat Sharif', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>` },
    { route: 'selected-surahs', label: 'Selected Surahs', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg>` },
    { route: 'tasbeeh', label: 'Tasbeeh Counter', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="10" r="6"/><circle cx="12" cy="19" r="2"/><line x1="12" y1="16" x2="12" y2="17"/><circle cx="9.5" cy="6" r="0.8" fill="currentColor"/><circle cx="14.5" cy="6" r="0.8" fill="currentColor"/><circle cx="7" cy="10" r="0.8" fill="currentColor"/><circle cx="17" cy="10" r="0.8" fill="currentColor"/></svg>` },
    { route: 'qibla', label: 'Qibla Finder', icon: `<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="6" width="14" height="13" rx="2" fill="#18221E"/><rect x="5" y="9" width="14" height="2.4" fill="#D4AF37"/><path d="M9 19v-4h6v4" fill="#D4AF37" opacity="0.85"/></svg>` },
    { route: 'allah-names', label: 'Allah Names', icon: `<span style="font-family:var(--font-mushaf);font-size:1.45rem;font-weight:700;color:#064E3B;line-height:1;">اللّٰه</span>` },
    { route: 'kalimat', label: '6 Kalimat', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>` },
    { route: 'durood', label: 'Durood Pak', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>` },
    { route: 'duas', label: 'Duas', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M7 11V6a1 1 0 012 0v4"/><path d="M9 10V5a1 1 0 012 0v6"/><path d="M13 11V5a1 1 0 012 0v5"/><path d="M15 10V6a1 1 0 012 0v5"/><path d="M5 13c0 4 3 7 7 7s7-3 7-7v-1H5v1z"/></svg>` },
    { route: 'calendar', label: 'Calendar', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>` },
    { route: 'prayer-times', label: 'Prayer Times', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>` },
    { route: 'books', label: 'Islamic Books', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/><line x1="9" y1="7" x2="16" y2="7"/><line x1="9" y1="11" x2="15" y2="11"/></svg>` },
    { route: 'hadith', label: 'Hadith ﷺ', icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="14" y2="17"/></svg>` }
  ];

  // Apply Admin's custom feature order (if set)
  let orderedFeatures = allFeatures;
  if (Array.isArray(comp.featureOrder) && comp.featureOrder.length) {
    const orderIdx = new Map(comp.featureOrder.map((k, idx) => [k, idx]));
    orderedFeatures = [...allFeatures].sort((a, b) => {
      const ia = orderIdx.has(a.route) ? orderIdx.get(a.route) : 999;
      const ib = orderIdx.has(b.route) ? orderIdx.get(b.route) : 999;
      return ia - ib;
    });
  }

  // Apply Admin's show/hide filter (keep newly added books/hadith visible unless explicitly configured via homeFeaturesV2)
  const isV2Vis = Boolean(comp.homeFeaturesV2) || (visibleSet && (visibleSet.has('books') || visibleSet.has('hadith')));
  const enabledFeatures = visibleSet
    ? orderedFeatures.filter((f) => (isV2Vis ? visibleSet.has(f.route) : (f.route === 'books' || f.route === 'hadith' ? true : visibleSet.has(f.route))))
    : orderedFeatures;

  // Apply Admin's display limit (e.g. 3, 6, 8, 12, or 0 = All) + More/Less tile
  const featLimit = Number(comp.homeFeatureLimit || 0);
  const needsMoreToggle = featLimit > 0 && enabledFeatures.length > featLimit;
  const shownFeatures = (needsMoreToggle && !state.homeFeaturesExpanded)
    ? enabledFeatures.slice(0, featLimit)
    : enabledFeatures;

  const moreTileHtml = needsMoreToggle ? (
    state.homeFeaturesExpanded
      ? `<button class="feature-tile" id="btn-home-toggle-more"><div class="feature-tile-box" style="background:#EEF5F1;color:#064E3B;font-weight:700;font-size:1.1rem;">▲</div><span class="feature-tile-label">Less</span></button>`
      : `<button class="feature-tile" id="btn-home-toggle-more"><div class="feature-tile-box" style="background:linear-gradient(135deg,#064E3B,#047857);color:#FFE999;font-weight:700;font-size:1.15rem;">+${enabledFeatures.length - featLimit}</div><span class="feature-tile-label">More</span></button>`
  ) : '';
  const features = shownFeatures;

  mainEl.innerHTML = `
    <div class="modern-home-wrap">
      <!-- Clean Greeting Row -->
      <div class="modern-greeting-row">
        <div>
          <div class="modern-greeting-title">${escapeHtml(greetingText)}</div>
          <div class="modern-greeting-sub">${getTimeGreeting()} • ${escapeHtml(getTodayHijriDate(getEffectiveHijriOffset(comp.hijriOffset || 0)))}</div>
        </div>
      </div>

      <!-- Next Prayer Hero Card with Blessed Madinah Photo (Admin-customizable) -->
      <section class="prayer-hero-card" id="home-prayer-card" role="button" tabindex="0" ${comp.heroPhotoUrl ? `style="background-image:linear-gradient(95deg, rgba(3, 44, 33, 0.90) 0%, rgba(4, 58, 44, 0.72) 42%, rgba(4, 58, 44, 0.14) 76%, rgba(4, 58, 44, 0.04) 100%), url('${escapeHtml(comp.heroPhotoUrl)}');"` : ''}>
        <div class="prayer-hero-left">
          <span class="prayer-hero-kicker">${homeMasjid ? `🕌 ${escapeHtml(homeMasjid.name)}` : `Next Prayer • ${escapeHtml(prayerData.city || comp.defaultCity || 'Shikarpur')}`}</span>
          <div class="prayer-hero-name" id="home-prayer-name">${escapeHtml(nextInfo.name)}</div>
          <div class="prayer-hero-time" id="home-prayer-time">${escapeHtml(timeNum)} <span>${escapeHtml(timeAmPm || '')}</span></div>
          <div class="prayer-hero-countdown" id="home-prayer-cd">${formatCountdownHMS(nextInfo.remainingSec)}</div>
          <div class="prayer-hero-rem-lbl">Remaining</div>
        </div>
      </section>

      <!-- All Features 4-Column Crisp Grid -->
      <div class="modern-sec-head">
        <span class="modern-sec-title">All Features</span>
        <button class="modern-sec-link" id="btn-home-masajid">🕌 Masajid Jama'at →</button>
      </div>

      <section class="features-4grid">
        ${features.map((f) => `
          <button class="feature-tile" data-open="${f.route}">
            <div class="feature-tile-box">${f.icon}</div>
            <span class="feature-tile-label">${escapeHtml(f.label)}</span>
          </button>
        `).join('')}
        ${moreTileHtml}
      </section>

      <!-- Daily Inspiration Card -->
      <div class="modern-sec-head">
        <span class="modern-sec-title">Daily Inspiration</span>
      </div>

      <section class="daily-insp-card">
        <div class="daily-insp-body">
          <div class="daily-insp-arabic">${escapeHtml(insp.arabic)}</div>
          <div class="daily-insp-en">${escapeHtml(insp.english)}</div>
          <div class="daily-insp-ur urdu-text">${escapeHtml(insp.urdu)}</div>
          <div class="daily-insp-ref">(${escapeHtml(insp.ref)})</div>
        </div>
        <svg class="daily-insp-lantern" viewBox="0 0 50 90" fill="none" aria-hidden="true">
          <line x1="25" y1="0" x2="25" y2="18" stroke="#33413B" stroke-width="2"/>
          <path d="M18 24 C18 18 32 18 32 24 Z" fill="#1F2E27"/>
          <rect x="13" y="24" width="24" height="5" rx="2" fill="#1F2E27"/>
          <path d="M14 29 L11 66 L39 66 L36 29 Z" fill="#1F2E27"/>
          <path d="M18 34 L16 61 L34 61 L32 34 Z" fill="#FDE68A"/>
          <ellipse cx="25" cy="48" rx="4" ry="7" fill="#F59E0B"/>
          <rect x="12" y="66" width="26" height="5" rx="2" fill="#1F2E27"/>
          <path d="M20 71 L25 81 L30 71 Z" fill="#1F2E27"/>
        </svg>
      </section>
    </div>
  `;

  mainEl.querySelectorAll('[data-open]').forEach((card) => {
    card.addEventListener('click', () => navigate(card.dataset.open));
  });
  document.getElementById('btn-home-toggle-more')?.addEventListener('click', () => {
    state.homeFeaturesExpanded = !state.homeFeaturesExpanded;
    renderHome();
  });
  document.getElementById('home-prayer-card')?.addEventListener('click', () => navigate('prayer-times'));
  document.getElementById('btn-home-masajid')?.addEventListener('click', () => navigate('masajid'));

  const updatePrayerCard = () => {
    const hm = getHomeMasjid() || adminDefaultMasjidObj;
    const info = getNextPrayerInfo(hm ? getMasjidTimingsAs24h(hm) : prayerData.timings);
    const [tn, ap] = info.time12.split(' ');
    const nEl = document.getElementById('home-prayer-name');
    const tEl = document.getElementById('home-prayer-time');
    const cEl = document.getElementById('home-prayer-cd');
    if (nEl) nEl.textContent = info.name;
    if (tEl) tEl.innerHTML = `${escapeHtml(tn)} <span>${escapeHtml(ap || '')}</span>`;
    if (cEl) cEl.textContent = formatCountdownHMS(info.remainingSec);
  };

  homePrayerTimer = setInterval(updatePrayerCard, 1000);
  const adminCity = comp.defaultCity || 'Shikarpur';
  const adminSchool = typeof comp.defaultSchool === 'number' ? comp.defaultSchool : 1;
  refreshPrayerTimes(null, null, { defaultCity: adminCity, school: hasCustomPrayerPrefs() ? undefined : adminSchool }).then((fresh) => {
    prayerData = fresh;
    updatePrayerCard();
    syncNativePrayerAlarms();
  });
  if (!liveCompanionDoc) {
    ensureCompanionDoc().then((doc) => {
      if (doc && state.currentView.name === 'home') {
        const dc = doc.defaultCity || 'Shikarpur';
        const ds = typeof doc.defaultSchool === 'number' ? doc.defaultSchool : 1;
        refreshPrayerTimes(null, null, {
          defaultCity: dc,
          city: hasCustomPrayerPrefs() ? undefined : dc,
          school: hasCustomPrayerPrefs() ? undefined : ds
        }).then(() => {
          if (state.currentView.name === 'home') renderHome();
        });
      }
    });
  }
}

// ==================== COMPANION SCREEN A: DIGITAL TASBEEH COUNTER ====================
const TASBEEH_STORE_KEY = 'noor_tasbeeh_state_v1';

function loadTasbeehState() {
  try {
    const raw = localStorage.getItem(TASBEEH_STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { zikrId: TASBEEH_AZKAR[0].id, count: 0, target: 100 };
}

function saveTasbeehState(st) {
  try { localStorage.setItem(TASBEEH_STORE_KEY, JSON.stringify(st)); } catch {}
}

function renderTasbeeh() {
  setHeader('تسبیح کاؤنٹر', 'Tasbeeh Counter', true);
  const baseAzkar = (liveCompanionDoc?.tasbeehAzkar?.length) ? liveCompanionDoc.tasbeehAzkar : TASBEEH_AZKAR;
  const tState = loadTasbeehState();
  const azkarList = tState.customZikr ? [tState.customZikr, ...baseAzkar] : baseAzkar;
  const zikr = azkarList.find((z) => z.id === tState.zikrId) || azkarList[0];

  mainEl.innerHTML = `
    <div class="tasbeeh-screen">
      <div class="tasbeeh-zikr-chips">
        ${azkarList.map((z) => `
          <button class="tasbeeh-chip ${z.id === zikr.id ? 'active' : ''}" data-zikr="${z.id}">${escapeHtml(z.arabic.split(' ').slice(0, 2).join(' '))}</button>
        `).join('')}
      </div>

      <div class="tasbeeh-zikr-card">
        <div class="tasbeeh-zikr-ar">${escapeHtml(zikr.arabic)}</div>
        <div class="tasbeeh-zikr-en">${escapeHtml(zikr.english)}</div>
        <div class="urdu-text" style="font-size:0.88rem;color:#5E736A;margin-top:0.15rem;">${escapeHtml(zikr.urdu)}</div>
      </div>

      <!-- Realistic Emerald Digital Tally Counter -->
      <div class="tasbeeh-device">
        <div class="tasbeeh-brand-lbl">NOOR-E-ISLAM DIGITAL</div>
        <div class="tasbeeh-lcd-bezel">
          <div class="tasbeeh-lcd-screen" id="tasbeeh-lcd">${String(tState.count).padStart(6, '0')}</div>
        </div>
        <div class="tasbeeh-device-mid">
          <button class="tasbeeh-mini-reset" id="btn-tasbeeh-mini-reset" title="Reset Count"></button>
        </div>
        <button class="tasbeeh-tap-btn" id="btn-tasbeeh-tap" aria-label="Count +1"></button>
      </div>

      <div class="tasbeeh-controls-row">
        <button class="tasbeeh-pill-btn" id="btn-tasbeeh-reset">↺ Reset</button>
        <button class="tasbeeh-pill-btn" id="btn-tasbeeh-target">Target: ${tState.target}</button>
      </div>
    </div>
  `;

  const lcd = document.getElementById('tasbeeh-lcd');
  const doTap = () => {
    tState.count += 1;
    saveTasbeehState(tState);
    if (lcd) lcd.textContent = String(tState.count).padStart(6, '0');
    if (navigator.vibrate) navigator.vibrate(22);
    if (tState.count === tState.target) {
      if (navigator.vibrate) navigator.vibrate([60, 40, 80]);
      showToast(`MashaAllah! Target ${tState.target} mukammal ho gaya!`);
    }
  };

  const doReset = () => {
    tState.count = 0;
    saveTasbeehState(tState);
    if (lcd) lcd.textContent = '000000';
    showToast('Tasbeeh reset ho gayi');
  };

  document.getElementById('btn-tasbeeh-tap')?.addEventListener('click', doTap);
  document.getElementById('btn-tasbeeh-reset')?.addEventListener('click', doReset);
  document.getElementById('btn-tasbeeh-mini-reset')?.addEventListener('click', doReset);

  document.getElementById('btn-tasbeeh-target')?.addEventListener('click', (e) => {
    const targets = [33, 100, 1000];
    const nextIdx = (targets.indexOf(tState.target) + 1) % targets.length;
    tState.target = targets[nextIdx];
    saveTasbeehState(tState);
    e.currentTarget.textContent = `Target: ${tState.target}`;
  });

  mainEl.querySelectorAll('[data-zikr]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const found = azkarList.find((z) => z.id === chip.dataset.zikr);
      if (!found) return;
      tState.zikrId = found.id;
      tState.target = found.target || 100;
      saveTasbeehState(tState);
      renderTasbeeh();
    });
  });

  if (!liveCompanionDoc) {
    ensureCompanionDoc().then((doc) => {
      if (doc && state.currentView.name === 'tasbeeh') renderTasbeeh();
    });
  }
}

// ==================== COMPANION SCREEN B: QIBLA FINDER ====================
function renderQibla() {
  setHeader('قبلہ نما', 'Qibla Finder', true);
  // Default to Pakistan (Karachi/Lahore average ~265°) until GPS refines exact bearing
  let qiblaDeg = Math.round(calculateQiblaBearing(24.8607, 67.0011));
  let locationLabel = 'Pakistan (Default) — GPS se exact degree lein';

  mainEl.innerHTML = `
    <div class="qibla-screen">
      <div class="qibla-top-meta">
        <div>
          <div class="qibla-facing-lbl">Qibla Direction</div>
          <div class="qibla-facing-val" id="qibla-dir-name">${getCompassDirectionName(qiblaDeg)}</div>
        </div>
        <div class="qibla-deg-val" id="qibla-deg-txt">${qiblaDeg}°</div>
      </div>

      <div class="qibla-compass-stage">
        <div class="qibla-arrow-rotator" id="qibla-rotator" style="transform:rotate(${qiblaDeg}deg);">
          <svg viewBox="0 0 200 250" fill="none">
            <path d="M100 12 L176 96 H134 V238 H66 V96 H24 Z" fill="#0B5D44"/>
            <circle cx="100" cy="112" r="36" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
            <!-- Kaaba Icon -->
            <rect x="81" y="95" width="38" height="34" rx="4" fill="#18221E"/>
            <rect x="81" y="103" width="38" height="6" fill="#D4AF37"/>
            <rect x="94" y="116" width="12" height="13" fill="#D4AF37" opacity="0.88"/>
          </svg>
        </div>
      </div>

      <div class="qibla-info-pill" id="qibla-status-txt">
        📍 ${escapeHtml(locationLabel)}
      </div>

      <button class="pin-submit-btn" id="btn-qibla-gps" style="max-width:290px;">📍 Detect My Exact Qibla (GPS)</button>
    </div>
  `;

  const applyBearing = (deg, msg) => {
    qiblaDeg = Math.round(deg);
    const dn = document.getElementById('qibla-dir-name');
    const dt = document.getElementById('qibla-deg-txt');
    const rot = document.getElementById('qibla-rotator');
    const st = document.getElementById('qibla-status-txt');
    if (dn) dn.textContent = getCompassDirectionName(qiblaDeg);
    if (dt) dt.textContent = `${qiblaDeg}°`;
    if (rot) rot.style.transform = `rotate(${qiblaDeg}deg)`;
    if (st && msg) st.textContent = msg;
  };

  // Live phone compass sensor rotation
  qiblaOrientHandler = (ev) => {
    const heading = typeof ev.webkitCompassHeading === 'number'
      ? ev.webkitCompassHeading
      : (typeof ev.alpha === 'number' ? (360 - ev.alpha) % 360 : null);
    if (heading === null) return;
    const rot = document.getElementById('qibla-rotator');
    if (rot) rot.style.transform = `rotate(${Math.round(qiblaDeg - heading)}deg)`;
  };
  window.addEventListener('deviceorientation', qiblaOrientHandler, true);

  document.getElementById('btn-qibla-gps')?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('Is device par GPS available nahi hai.');
      return;
    }
    showToast('GPS location check ho rahi hai...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const b = calculateQiblaBearing(pos.coords.latitude, pos.coords.longitude);
        applyBearing(b, `✓ Exact Qibla from your GPS location: ${Math.round(b)}° (${getCompassDirectionName(b)})`);
        refreshPrayerTimes(pos.coords.latitude, pos.coords.longitude);
      },
      () => showToast('Location permission allow karein exact Qibla ke liye.')
    );
  });
}

// ==================== COMPANION SCREEN C: 99 ALLAH NAMES & 99 PROPHET NAMES ﷺ ====================
function openNameDetailPopup(item, isProphet) {
  document.getElementById('name-detail-modal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'name-detail-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-card" style="max-width:400px;">
      <div class="modal-header">
        <h3>${isProphet ? `اسماءُ النبی ﷺ (#${item.num})` : `اسماءُ الحسنیٰ (#${item.num})`}</h3>
        <button id="btn-close-name-modal" class="icon-btn-dark" aria-label="Close">✕</button>
      </div>
      <div class="modal-body" style="text-align:center;">
        <div class="name-ar" style="font-size:2.1rem;margin-bottom:0.2rem;">${escapeHtml(item.ar)}</div>
        <div class="name-en" style="font-size:1rem;color:#0E6B4E;">${escapeHtml(item.en)}</div>
        <div class="urdu-text" style="font-size:1.05rem;font-weight:700;color:#064E3B;margin:0.35rem 0 0.85rem;">${escapeHtml(item.ur)}</div>

        <div class="urdu-block" style="text-align:right;margin-bottom:0.9rem;">
          <span class="urdu-block-label urdu-text">${isProphet ? 'تشریح، فضیلت اور تسبیح:' : 'فوائد و فضیلت (وظیفہ):'}</span>
          <div class="urdu-block-text urdu-text" style="font-size:0.95rem;line-height:2.1;white-space:pre-line;">${escapeHtml(item.fawaid)}</div>
        </div>

        <button id="btn-name-to-tasbeeh" class="pin-submit-btn">📿 Tasbeeh Counter mein Parhein</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const close = () => modal.remove();
  modal.querySelector('#btn-close-name-modal')?.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  modal.querySelector('#btn-name-to-tasbeeh')?.addEventListener('click', () => {
    close();
    const st = loadTasbeehState();
    st.customZikr = {
      id: `custom-${Date.now()}`,
      arabic: item.ar,
      english: item.en,
      urdu: item.ur,
      target: 100
    };
    st.zikrId = st.customZikr.id;
    st.count = 0;
    st.target = 100;
    saveTasbeehState(st);
    navigate('tasbeeh');
  });
}

function renderAllahNames() {
  let activeTab = state.namesTab || 'allah'; // 'allah' | 'prophet'
  let searchQ = '';

  const draw = () => {
    state.namesTab = activeTab;
    const isProphet = activeTab === 'prophet';
    setHeader(isProphet ? 'اسماءُ النبی ﷺ' : 'اسماءُ الحسنیٰ', isProphet ? '99 Names of Muhammad ﷺ' : '99 Names of Allah', true);

    mainEl.innerHTML = `
      <div class="segmented-tabs" style="margin-bottom:0.8rem;">
        <button class="tab-btn ${!isProphet ? 'active' : ''}" id="tab-names-allah">
          <span>اللّٰه (99 Names)</span>
          <span class="urdu-sub">اسماءُ الحسنیٰ</span>
        </button>
        <button class="tab-btn ${isProphet ? 'active' : ''}" id="tab-names-prophet">
          <span>مُحَمَّد ﷺ (99 Names)</span>
          <span class="urdu-sub">اسماءُ النبی ﷺ</span>
        </button>
      </div>

      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input type="text" id="names-search" value="${escapeHtml(searchQ)}" placeholder="${isProphet ? 'Search Name of Muhammad ﷺ...' : 'Search Name of Allah...'}" />
      </div>

      <div style="text-align:center;font-size:0.74rem;color:#5E736A;margin-bottom:0.65rem;">
        Kisi bhi Mubarak Naam par <strong>click</strong> karein uski <strong>Fazilat aur Fawaid</strong> dekhne ke liye
      </div>

      <div class="names-grid" id="names-grid"></div>
    `;

    const grid = document.getElementById('names-grid');
    const sourceList = isProphet
      ? PROPHET_NAMES_99.map((n, i) => {
          const { yaAr, yaEn } = formatYaProphetName(n[0], n[1]);
          return { num: i + 1, ar: yaAr, en: yaEn, ur: n[2], fawaid: buildProphetNameFazilat(n[3], yaAr) };
        })
      : ALLAH_NAMES_99.map((n, i) => {
          const { yaAr, yaEn } = formatYaAllahName(n[0], n[1]);
          return { num: i + 1, ar: yaAr, en: yaEn, ur: n[2], fawaid: getAllahNameFawaid(i + 1, yaAr, n[2]) };
        });

    const drawGrid = (q = '') => {
      searchQ = q;
      const lq = q.trim().toLowerCase();
      const list = sourceList.filter((n) =>
        !lq || n.en.toLowerCase().includes(lq) || n.ar.includes(q) || n.ur.includes(q) || String(n.num) === lq
      );

      grid.innerHTML = list.map((n) => `
        <div class="name-card" data-name-num="${n.num}" role="button" tabindex="0">
          <span class="name-num">${n.num}</span>
          <div class="name-ar">${escapeHtml(n.ar)}</div>
          <div class="name-en">${escapeHtml(n.en)}</div>
          <div class="name-ur urdu-text">${escapeHtml(n.ur)}</div>
        </div>
      `).join('') || `<div class="info-notice" style="grid-column:1/-1;">Koi naam nahi mila.</div>`;

      grid.querySelectorAll('[data-name-num]').forEach((card) => {
        card.addEventListener('click', () => {
          const found = sourceList.find((x) => x.num === Number(card.dataset.nameNum));
          if (found) openNameDetailPopup(found, isProphet);
        });
      });
    };

    drawGrid(searchQ);
    document.getElementById('tab-names-allah')?.addEventListener('click', () => { activeTab = 'allah'; searchQ = ''; draw(); });
    document.getElementById('tab-names-prophet')?.addEventListener('click', () => { activeTab = 'prophet'; searchQ = ''; draw(); });
    document.getElementById('names-search')?.addEventListener('input', (e) => drawGrid(e.target.value));
  };

  draw();
}

// ==================== COMPANION SCREEN D: MASNOON DUAS ====================
function renderDuas() {
  setHeader('مسنون دعائیں', 'Masnoon Duas', true);
  const duasList = (liveCompanionDoc?.duas?.length) ? liveCompanionDoc.duas : MASNOON_DUAS;
  mainEl.innerHTML = duasList.map((d, i) => `
    <article class="content-card">
      <div class="content-card-head">
        <div>
          <div class="content-title-en">${i + 1}. ${escapeHtml(d.title)}</div>
          <div class="content-title-ur urdu-text">${escapeHtml(d.titleUrdu)}</div>
        </div>
        <span class="badge-gold">دعا</span>
      </div>
      <div class="arabic-block arabic-text">${escapeHtml(d.arabic)}</div>
      <div class="urdu-block">
        <span class="urdu-block-label urdu-text">اردو ترجمہ:</span>
        <div class="urdu-block-text urdu-text">${escapeHtml(d.urdu)}</div>
      </div>
    </article>
  `).join('');

  if (!liveCompanionDoc) {
    ensureCompanionDoc().then((doc) => {
      if (doc && state.currentView.name === 'duas') renderDuas();
    });
  }
}

// ==================== COMPANION SCREEN E: ISLAMIC HIJRI CALENDAR ====================
function getHijriPartsForDate(dt, offsetDays = 0) {
  return gregorianToHijri(dt, offsetDays);
}

function renderCalendar() {
  setHeader('اسلامی کیلنڈر', 'Islamic Calendar', true);
  const realToday = new Date();
  let viewYear = realToday.getFullYear();
  let viewMonth = realToday.getMonth();

  const draw = () => {
    const hOffset = getEffectiveHijriOffset(liveCompanionDoc?.hijriOffset || 0);
    const firstDate = new Date(viewYear, viewMonth, 1);
    const lastDate = new Date(viewYear, viewMonth + 1, 0);
    const monthName = firstDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
    const firstDow = firstDate.getDay();
    const daysInMonth = lastDate.getDate();

    const hStart = getHijriPartsForDate(firstDate, hOffset);
    const hEnd = getHijriPartsForDate(lastDate, hOffset);
    const hijriSpan = hStart.month === hEnd.month
      ? `${hStart.month} ${hStart.year} AH`
      : `${hStart.month} – ${hEnd.month} ${hEnd.year} AH`;

    let cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map((d, idx) => `<div class="cal-dow ${idx === 5 ? 'fri' : ''}">${d}</div>`).join('');

    for (let i = 0; i < firstDow; i++) cells += `<div class="cal-day empty"></div>`;

    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(viewYear, viewMonth, d);
      const isToday =
        d === realToday.getDate() &&
        viewMonth === realToday.getMonth() &&
        viewYear === realToday.getFullYear();
      const isFri = cellDate.getDay() === 5;
      const h = getHijriPartsForDate(cellDate, hOffset);
      const isNewHijri = h.day === 1;
      cells += `
        <div class="cal-day ${isToday ? 'today' : ''} ${isFri ? 'fri' : ''} ${isNewHijri ? 'hijri-first' : ''}" data-cal-full="${escapeHtml(h.full)}" data-cal-greg="${escapeHtml(cellDate.toDateString())}">
          <span class="cal-greg-num">${d}</span>
          <span class="cal-hijri-num">${h.day}</span>
        </div>
      `;
    }

    mainEl.innerHTML = `
      <div class="reader-banner" style="margin-bottom:0.85rem;">
        <div class="reader-banner-arabic" id="cal-hero-hijri" style="font-family:var(--font-ui);font-size:1.25rem;font-weight:800;">${escapeHtml(getTodayHijriDate(hOffset))}</div>
        <div class="reader-banner-meta" id="cal-hero-greg">${escapeHtml(realToday.toDateString())}</div>
      </div>

      <div class="cal-nav-bar">
        <button class="tool-btn" id="btn-cal-prev">‹ Prev</button>
        <div style="text-align:center;">
          <div class="modern-sec-title" style="font-size:0.95rem;">${escapeHtml(monthName)}</div>
          <div style="font-size:0.74rem;font-weight:700;color:#0E6B4E;">${escapeHtml(hijriSpan)}</div>
        </div>
        <button class="tool-btn" id="btn-cal-next">Next ›</button>
      </div>

      <div class="cal-grid">${cells}</div>

      <div class="settings-card" style="margin-top:0.75rem;padding:0.6rem 0.85rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
        <span style="font-size:0.76rem;font-weight:700;color:#064E3B;">🌙 Chaand Adjust:</span>
        <div style="display:flex;gap:0.3rem;">
          ${[-2, -1, 0, 1, 2].map((v) => `
            <button type="button" class="tool-btn ${hOffset === v ? 'active' : ''}" data-hijri-adj="${v}" style="padding:0.25rem 0.5rem;">${v > 0 ? `+${v}` : v}</button>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('btn-cal-prev')?.addEventListener('click', () => {
      viewMonth -= 1;
      if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      draw();
    });
    document.getElementById('btn-cal-next')?.addEventListener('click', () => {
      viewMonth += 1;
      if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
      draw();
    });
    mainEl.querySelectorAll('[data-hijri-adj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.hijriAdj);
        setUserHijriOffset(val);
        showToast(`🌙 Hijri Date ${val === 0 ? 'Auto (0)' : (val > 0 ? `+${val} din` : `${val} din`)} set ho gayi!`);
        draw();
      });
    });
    mainEl.querySelectorAll('.cal-day[data-cal-full]').forEach((el) => {
      el.addEventListener('click', () => {
        const hh = document.getElementById('cal-hero-hijri');
        const hg = document.getElementById('cal-hero-greg');
        if (hh) hh.textContent = el.dataset.calFull;
        if (hg) hg.textContent = el.dataset.calGreg;
      });
    });
  };

  draw();
}

// ==================== COMPANION SCREEN F: PRAYER TIMES ====================
async function renderPrayerTimes() {
  setHeader('اوقاتِ نماز', 'Prayer Times', true);
  if (!liveCompanionDoc) await ensureCompanionDoc();
  let prefs = getPrayerPrefs(liveCompanionDoc?.defaultCity || 'Shikarpur', liveCompanionDoc?.defaultSchool);
  let data = getCachedPrayerData();

  const draw = () => {
    const myMasjid = getHomeMasjid() || adminDefaultMasjidObj;
    const effectiveTimings = myMasjid ? getMasjidTimingsAs24h(myMasjid) : data.timings;
    const next = getNextPrayerInfo(effectiveTimings);
    const fiqhLabel = prefs.school === 1 ? 'Hanafi (Pakistan)' : 'Shafi’i / Standard';

    const rows = myMasjid
      ? [
          { key: 'Fajr', ur: 'فجر', mainTime: myMasjid.fajr || format12Hour(data.timings.Fajr), subTime: `Azan: ${myMasjid.azanFajr || format12Hour(data.timings.Fajr)}` },
          { key: 'Sunrise', ur: 'طلوعِ آفتاب', mainTime: format12Hour(data.timings.Sunrise), subTime: '' },
          { key: 'Dhuhr', ur: 'ظہر', mainTime: myMasjid.zuhar || format12Hour(data.timings.Dhuhr), subTime: `Azan: ${myMasjid.azanZuhar || format12Hour(data.timings.Dhuhr)}` },
          { key: 'Asr', ur: 'عصر', mainTime: myMasjid.asr || format12Hour(data.timings.Asr), subTime: `Azan: ${myMasjid.azanAsr || format12Hour(data.timings.Asr)}` },
          { key: 'Maghrib', ur: 'مغرب', mainTime: myMasjid.maghrib || format12Hour(data.timings.Maghrib), subTime: `Azan: ${myMasjid.azanMaghrib || format12Hour(data.timings.Maghrib)}` },
          { key: 'Isha', ur: 'عشاء', mainTime: myMasjid.isha || format12Hour(data.timings.Isha), subTime: `Azan: ${myMasjid.azanIsha || format12Hour(data.timings.Isha)}` },
          ...(myMasjid.jummah ? [{ key: 'Jummah', ur: 'جمعہ', mainTime: myMasjid.jummah, subTime: "Jama'at Time" }] : [])
        ]
      : [
          { key: 'Fajr', ur: 'فجر', mainTime: format12Hour(data.timings.Fajr), subTime: '' },
          { key: 'Sunrise', ur: 'طلوعِ آفتاب', mainTime: format12Hour(data.timings.Sunrise), subTime: '' },
          { key: 'Dhuhr', ur: 'ظہر', mainTime: format12Hour(data.timings.Dhuhr), subTime: '' },
          { key: 'Asr', ur: 'عصر', mainTime: format12Hour(data.timings.Asr), subTime: '' },
          { key: 'Maghrib', ur: 'مغرب', mainTime: format12Hour(data.timings.Maghrib), subTime: '' },
          { key: 'Isha', ur: 'عشاء', mainTime: format12Hour(data.timings.Isha), subTime: '' }
        ];

    const citiesList = PAKISTAN_CITIES.some((c) => c.toLowerCase() === (prefs.city || '').toLowerCase())
      ? PAKISTAN_CITIES
      : [prefs.city, ...PAKISTAN_CITIES];

    const cityOpts = citiesList.map((c) =>
      `<option value="${escapeHtml(c)}" ${c.toLowerCase() === (prefs.city || '').toLowerCase() ? 'selected' : ''}>${escapeHtml(c)}</option>`
    ).join('');

    const myMasjidBanner = myMasjid
      ? `<div class="settings-card" style="margin-bottom:0.85rem;padding:0.75rem 0.9rem;border-color:var(--gold-400);background:linear-gradient(135deg,#FFFFFF,#FCF8EE);">
           <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
             <div>
               <div style="font-size:0.72rem;font-weight:800;color:#0E6B4E;">🕌 ACTIVE MASJID JAMA'AT TIMES</div>
               <div style="font-size:0.95rem;font-weight:800;color:#064E3B;">${escapeHtml(myMasjid.name)}</div>
             </div>
             <div style="display:flex;gap:0.35rem;">
               <button id="btn-open-my-masjid" class="tool-btn active">Details</button>
               ${getHomeMasjid() ? `<button id="btn-clear-my-masjid" class="tool-btn" title="Switch to City Azan">✕</button>` : ''}
             </div>
           </div>
         </div>`
      : '';

    mainEl.innerHTML = `
      <div class="segmented-tabs" style="margin-bottom:0.85rem;">
        <button class="tab-btn active" id="tab-pt-city">
          <span>Prayer Times</span>
          <span class="urdu-sub">اوقاتِ نماز</span>
        </button>
        <button class="tab-btn" id="tab-pt-masajid">
          <span>🕌 Masajid Jama'at</span>
          <span class="urdu-sub">مساجد جماعت ٹائم</span>
        </button>
      </div>

      ${myMasjidBanner}

      <div class="reader-banner" style="margin-bottom:0.85rem;">
        <div class="reader-banner-arabic" style="font-family:var(--font-ui);font-size:1.22rem;font-weight:800;">Next: ${escapeHtml(next.name)} — ${escapeHtml(next.time12)}</div>
        <div class="reader-banner-meta">${myMasjid ? `🕌 ${escapeHtml(myMasjid.name)}` : `${escapeHtml(data.city || prefs.city)} • ${fiqhLabel}`} • ${escapeHtml(getTodayHijriDate(getEffectiveHijriOffset(liveCompanionDoc?.hijriOffset || 0)))}</div>
      </div>

      <!-- City & Fiqh Selector -->
      <div class="settings-card" style="margin-bottom:0.85rem;padding:0.75rem 0.85rem;">
        <div style="display:flex;gap:0.45rem;align-items:center;margin-bottom:0.5rem;">
          <select id="prayer-city-select" style="flex:1;padding:0.5rem 0.65rem;border-radius:10px;border:1.4px solid var(--border-gold);font-family:var(--font-ui);font-weight:700;color:var(--emerald-900);background:#FFF;">
            ${cityOpts}
          </select>
          <button id="btn-prayer-fiqh" class="tool-btn active" style="padding:0.5rem 0.7rem;white-space:nowrap;">${prefs.school === 1 ? 'Hanafi' : 'Shafi’i'}</button>
        </div>
        <div style="display:flex;gap:0.45rem;">
          <input id="prayer-custom-city" name="custom_city_search" type="text" autocomplete="off" spellcheck="false" placeholder="Ya apna shehar likhein (e.g. Okara, Gujrat)..." style="flex:1;padding:0.45rem 0.65rem;border-radius:10px;border:1px solid #D5CEC0;font-size:0.8rem;" />
          <button id="btn-prayer-apply-city" class="tool-btn active" style="padding:0.45rem 0.75rem;">Set</button>
        </div>
      </div>

      ${rows.map((r) => `
        <div class="prayer-row-card ${r.key === next.name ? 'next-up' : ''}">
          <div>
            <div class="prayer-row-name">${r.key}</div>
            <div class="urdu-text" style="font-size:0.85rem;opacity:0.85;">${r.ur}</div>
          </div>
          <div style="text-align:right;">
            <div class="prayer-row-time">${escapeHtml(r.mainTime)}</div>
            ${r.subTime ? `<div style="font-size:0.68rem;opacity:0.78;margin-top:2px;">${escapeHtml(r.subTime)}</div>` : ''}
          </div>
        </div>
      `).join('')}
      <button class="pin-submit-btn" id="btn-prayer-gps" style="margin-top:0.5rem;">📍 Detect by GPS</button>
    `;

    const applyCity = async (newCity) => {
      if (!newCity) return;
      prefs = { ...prefs, city: newCity };
      savePrayerPrefs(prefs);
      showToast(`${newCity} ke Namaz timings load ho rahe hain...`);
      data = await refreshPrayerTimes(null, null, { city: newCity, school: prefs.school, force: true });
      draw();
      showToast(`✓ ${newCity} (${prefs.school === 1 ? 'Hanafi' : 'Shafi’i'}) timings update ho gaye!`);
    };

    document.getElementById('tab-pt-masajid')?.addEventListener('click', () => navigate('masajid'));
    document.getElementById('btn-open-my-masjid')?.addEventListener('click', () => {
      const mm = getHomeMasjid() || adminDefaultMasjidObj;
      if (mm) navigate('masjid-detail', { masjidId: mm.id });
    });
    document.getElementById('btn-clear-my-masjid')?.addEventListener('click', () => {
      setHomeMasjid(null);
      showToast('Home Masjid hata di gayi — ab City Prayer Times chalenge.');
      draw();
    });
    document.getElementById('prayer-city-select')?.addEventListener('change', (e) => applyCity(e.target.value));
    document.getElementById('btn-prayer-apply-city')?.addEventListener('click', () => {
      const val = document.getElementById('prayer-custom-city')?.value.trim();
      if (val) applyCity(val);
    });
    document.getElementById('btn-prayer-fiqh')?.addEventListener('click', async () => {
      prefs = { ...prefs, school: prefs.school === 1 ? 0 : 1 };
      savePrayerPrefs(prefs);
      data = await refreshPrayerTimes(null, null, { city: prefs.city, school: prefs.school, force: true });
      draw();
      showToast(`Fiqh changed: ${prefs.school === 1 ? 'Hanafi (Pakistan)' : 'Shafi’i'}`);
    });
    document.getElementById('btn-prayer-gps')?.addEventListener('click', () => {
      if (!navigator.geolocation) return showToast('GPS unavailable');
      showToast('GPS timings update ho rahe hain...');
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          data = await refreshPrayerTimes(pos.coords.latitude, pos.coords.longitude, { school: prefs.school, force: true });
          draw();
          showToast('✓ Aapki GPS location ke exact timings update ho gaye!');
        },
        () => showToast('Location permission allow karein.')
      );
    });
  };

  draw();
  const fresh = await refreshPrayerTimes(null, null, { city: prefs.city, school: prefs.school });
  if (fresh) {
    data = fresh;
    draw();
  }
}

// ==================== COMPANION SCREEN G: MASAJID JAMA'AT TIMES ====================
const PINNED_MASAJID_KEY = 'noor_pinned_masajid_v1';
const HOME_MASJID_KEY = 'noor_home_masjid_v1';

function getHomeMasjid() {
  try {
    const raw = localStorage.getItem(HOME_MASJID_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function setHomeMasjid(m) {
  try {
    if (!m) localStorage.removeItem(HOME_MASJID_KEY);
    else localStorage.setItem(HOME_MASJID_KEY, JSON.stringify(m));
  } catch {}
  syncNativePrayerAlarms();
}

function getMasjidTimingsAs24h(m) {
  const to24 = (s, fallback, defaultPeriod) => {
    const mins = parse12hToMinutes(s, defaultPeriod);
    if (mins < 0) return fallback;
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return `${String(h).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };
  return {
    Fajr: to24(m.fajr, '05:30', 'AM'),
    Dhuhr: to24(m.zuhar, '13:15', 'PM'),
    Asr: to24(m.asr, '16:30', 'PM'),
    Maghrib: to24(m.maghrib, '17:35', 'PM'),
    Isha: to24(m.isha, '19:15', 'PM')
  };
}

function getPinnedMasajidSet() {
  try { return new Set(JSON.parse(localStorage.getItem(PINNED_MASAJID_KEY) || '[]')); } catch { return new Set(); }
}

function togglePinnedMasjid(id) {
  const set = getPinnedMasajidSet();
  if (set.has(id)) set.delete(id); else set.add(id);
  try { localStorage.setItem(PINNED_MASAJID_KEY, JSON.stringify([...set])); } catch {}
  return set.has(id);
}

function syncHomeMasjidFromDoc(mDoc) {
  if (!mDoc || !Array.isArray(mDoc.masajid)) return;
  const saved = getHomeMasjid();
  if (saved) {
    const fresh = mDoc.masajid.find((x) => x.id === saved.id || (saved.name && x.name === saved.name));
    if (fresh) {
      try { localStorage.setItem(HOME_MASJID_KEY, JSON.stringify(fresh)); } catch {}
    }
  }
  if (liveCompanionDoc?.defaultMasjidId) {
    adminDefaultMasjidObj = mDoc.masajid.find((x) => x.id === liveCompanionDoc.defaultMasjidId) || adminDefaultMasjidObj;
  }
}

async function getMasajidDoc() {
  try {
    const doc = await fetchAppData('masajid');
    syncHomeMasjidFromDoc(doc);
    return doc;
  } catch {
    try {
      const r = await fetch('./data/masajid.json');
      if (r.ok) {
        const doc = await r.json();
        syncHomeMasjidFromDoc(doc);
        return doc;
      }
    } catch {}
    return { city: 'Sukkur', masajid: [] };
  }
}

function parse12hToMinutes(str, defaultPeriod = '') {
  const clean = String(str || '').trim();
  const m = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return -1;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  if (h > 23 || mins > 59) return -1;
  const period = (m[3] || (h <= 12 ? defaultPeriod : '') || '').toUpperCase();
  if (period === 'AM' || period === 'PM') {
    h = h % 12;
    if (period === 'PM') h += 12;
  }
  return h * 60 + mins;
}

function detectNextJamaatKey(m) {
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const order = ['fajr', 'zuhar', 'asr', 'maghrib', 'isha'];
  for (const k of order) {
    const mins = parse12hToMinutes(m[k], k === 'fajr' ? 'AM' : 'PM');
    if (mins > nowMin) return k;
  }
  return 'fajr';
}

function renderMasjidThumbHtml(m) {
  return m.photoUrl
    ? `<img class="masjid-thumb-img" src="${escapeHtml(m.photoUrl)}" alt="${escapeHtml(m.name)}" />`
    : `<div class="masjid-thumb">🕌</div>`;
}

async function renderMasajidHome() {
  setHeader('مساجد اوقاتِ جماعت', "Masajid Jama'at Times", true);
  showLoading();
  const doc = await getMasajidDoc();
  let viewTab = 'list'; // 'list' | 'chart'
  let chartPrayerKey = 'fajr';
  let searchQ = '';

  const prayerTabs = [
    { key: 'fajr', label: '🌅 Fajr (فجر)' },
    { key: 'zuhar', label: '☀️ Zuhar (ظہر)' },
    { key: 'asr', label: '🌤️ Asr (عصر)' },
    { key: 'maghrib', label: '🌆 Maghrib (مغرب)' },
    { key: 'isha', label: '🌙 Isha (عشاء)' },
    { key: 'jummah', label: '⭐ Jummah (جمعہ)' }
  ];

  const draw = () => {
    const pinned = getPinnedMasajidSet();
    const rawList = doc.masajid || [];
    const sorted = [...rawList].sort((a, b) => (pinned.has(b.id) ? 1 : 0) - (pinned.has(a.id) ? 1 : 0));
    const filtered = sorted.filter((m) => {
      const q = searchQ.trim().toLowerCase();
      return !q || (m.name || '').toLowerCase().includes(q) || (m.area || '').toLowerCase().includes(q);
    });

    let contentHtml = '';
    if (viewTab === 'list') {
      contentHtml = filtered.length
        ? filtered.map((m) => {
            const isPin = pinned.has(m.id);
            return `
              <div class="masjid-card ${isPin ? 'pinned' : ''}" data-open-masjid="${escapeHtml(m.id)}">
                ${renderMasjidThumbHtml(m)}
                <div class="masjid-card-body">
                  <div class="masjid-card-name">${escapeHtml(m.name)}</div>
                  <div class="masjid-card-area">${escapeHtml(m.area || doc.city || '')}</div>
                  ${m.mapUrl ? `<a class="masjid-map-chip" href="${escapeHtml(m.mapUrl)}" target="_blank" onclick="event.stopPropagation()">📍 Map</a>` : ''}
                </div>
                <div class="masjid-card-actions">
                  <span class="masjid-jamaat-pill">Jama'at Time ›</span>
                  <button type="button" class="tool-btn" style="padding:0.2rem 0.5rem;font-size:0.7rem;" data-pin-masjid="${escapeHtml(m.id)}">${isPin ? '📌 Pinned' : '📌 Pin'}</button>
                </div>
              </div>
            `;
          }).join('')
        : `<div class="info-notice">Koi Masjid nahi mili. Admin Panel → <strong>🕌 Masajid Jama'at</strong> se apne shehar ki masajid add karein!</div>`;
    } else {
      // Time-grouped Combined Chart matching user's exact screenshot!
      const activePrayerMeta = prayerTabs.find((p) => p.key === chartPrayerKey) || prayerTabs[0];
      const groupsMap = new Map();
      for (const m of filtered) {
        const t = (m[chartPrayerKey] || '').trim();
        if (!t) continue;
        if (!groupsMap.has(t)) groupsMap.set(t, []);
        groupsMap.get(t).push(m);
      }
      const sortedGroups = [...groupsMap.entries()].sort((a, b) => {
        const ma = parse12hToMinutes(a[0]);
        const mb = parse12hToMinutes(b[0]);
        return (ma < 0 ? 9999 : ma) - (mb < 0 ? 9999 : mb);
      });

      const pillsHtml = `
        <div class="chart-prayer-pills">
          ${prayerTabs.map((p) => `
            <button type="button" class="chart-prayer-pill ${p.key === chartPrayerKey ? 'active' : ''}" data-chart-prayer="${p.key}">${p.label}</button>
          `).join('')}
        </div>
      `;

      const groupsHtml = sortedGroups.length
        ? sortedGroups.map(([timeStr, masList]) => `
            <div class="chart-group-card">
              <div class="chart-group-top">
                <span class="chart-time-badge">${escapeHtml(timeStr)}</span>
                <span style="font-size:0.74rem;color:#5E736A;font-weight:700;">(${masList.length} ${masList.length === 1 ? 'Masjid' : 'Masajid'})</span>
              </div>
              ${masList.map((m) => `
                <div class="chart-group-row" data-open-masjid="${escapeHtml(m.id)}">
                  ${renderMasjidThumbHtml(m)}
                  <div class="masjid-card-body">
                    <div class="masjid-card-name">${escapeHtml(m.name)}</div>
                    <div class="masjid-card-area">${escapeHtml(m.area || doc.city || '')}</div>
                  </div>
                  <span style="color:#0E6B4E;font-weight:800;font-size:1.1rem;">›</span>
                </div>
              `).join('')}
            </div>
          `).join('')
        : `<div class="info-notice">Is namaz ka koi time abhi set nahi hai.</div>`;

      contentHtml = `
        ${pillsHtml}
        <div class="chart-section-head">
          <strong style="font-size:0.95rem;">${activePrayerMeta.label}</strong>
          <span style="font-size:0.74rem;background:rgba(255,255,255,0.16);padding:0.2rem 0.65rem;border-radius:999px;font-weight:700;">${filtered.length} Masajid</span>
        </div>
        ${groupsHtml}
      `;
    }

    mainEl.innerHTML = `
      <div class="masjid-hero-banner">
        <div class="masjid-hero-title">Masajid Jama'at Times (${escapeHtml(doc.city || 'My City')})</div>
        <div class="masjid-hero-sub">Kisi bhi Masjid par click karein mukammal اوقاتِ جماعت dekhne ke liye</div>
      </div>

      <div class="segmented-tabs" style="margin-bottom:0.75rem;">
        <button class="tab-btn ${viewTab === 'list' ? 'active' : ''}" id="btn-mas-list"><span>Individual Masajid</span></button>
        <button class="tab-btn ${viewTab === 'chart' ? 'active' : ''}" id="btn-mas-chart"><span>Combined Chart</span></button>
      </div>

      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input type="text" id="masjid-search-input" value="${escapeHtml(searchQ)}" placeholder="Search masjid name or area..." />
      </div>

      <div id="masjid-list-body">${contentHtml}</div>
    `;

    document.getElementById('btn-mas-list')?.addEventListener('click', () => { viewTab = 'list'; draw(); });
    document.getElementById('btn-mas-chart')?.addEventListener('click', () => { viewTab = 'chart'; draw(); });
    mainEl.querySelectorAll('[data-chart-prayer]').forEach((btn) => {
      btn.addEventListener('click', () => { chartPrayerKey = btn.dataset.chartPrayer; draw(); });
    });
    document.getElementById('masjid-search-input')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      draw();
      const inp = document.getElementById('masjid-search-input');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    mainEl.querySelectorAll('[data-pin-masjid]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pinnedNow = togglePinnedMasjid(btn.dataset.pinMasjid);
        showToast(pinnedNow ? '📌 Masjid top par pin ho gayi!' : 'Pin hata diya gaya');
        draw();
      });
    });
    mainEl.querySelectorAll('[data-open-masjid]').forEach((row) => {
      row.addEventListener('click', () => navigate('masjid-detail', { masjidId: row.dataset.openMasjid }));
    });
  };

  draw();
}

async function renderMasjidDetail(masjidId) {
  const doc = await getMasajidDoc();
  const m = (doc.masajid || []).find((x) => x.id === masjidId);
  if (!m) {
    showError(new Error('Masjid not found'));
    return;
  }

  setHeader(m.name, `Masajid Jama'at (${doc.city || ''})`, true);
  const nextKey = detectNextJamaatKey(m);
  const isPinned = getPinnedMasajidSet().has(m.id);
  const isHomeMasjid = getHomeMasjid()?.id === m.id;

  const rows = [
    { key: 'fajr', label: 'Fajr (فجر)', icon: '🌅', val: m.fajr },
    { key: 'zuhar', label: 'Zuhar (ظہر)', icon: '☀️', val: m.zuhar },
    { key: 'asr', label: 'Asr (عصر)', icon: '🌤️', val: m.asr },
    { key: 'maghrib', label: 'Maghrib (مغرب)', icon: '🌆', val: m.maghrib },
    { key: 'isha', label: 'Isha (عشاء)', icon: '🌙', val: m.isha },
    { key: 'jummah', label: 'Jummah (جمعہ)', icon: '⭐', val: m.jummah }
  ];

  mainEl.innerHTML = `
    <div class="masjid-detail-head">
      <div style="display:flex;align-items:center;gap:0.75rem;">
        ${renderMasjidThumbHtml(m)}
        <div>
          <div class="masjid-card-name" style="font-size:1.08rem;">${escapeHtml(m.name)}</div>
          <div class="masjid-card-area">${escapeHtml(m.area || doc.city || '')}</div>
        </div>
      </div>

      <div class="masjid-quick-btns">
        <button class="masjid-qbtn ${isHomeMasjid ? 'active' : ''}" id="btn-md-home"><span>🕌</span><span>${isHomeMasjid ? 'Home ✓' : 'Set Home'}</span></button>
        <button class="masjid-qbtn ${isPinned ? 'active' : ''}" id="btn-md-pin"><span>📌</span><span>${isPinned ? 'Pinned' : 'Pin'}</span></button>
        <button class="masjid-qbtn" id="btn-md-share"><span>📤</span><span>Share</span></button>
        <a class="masjid-qbtn" href="${escapeHtml(m.mapUrl || '#')}" target="_blank"><span>📍</span><span>Map</span></a>
      </div>
    </div>

    <div class="masjid-times-box">
      <div class="masjid-times-header">
        <span>Prayer Name</span>
        <span>Jama'at Time</span>
      </div>
      ${rows.map((r) => `
        <div class="masjid-time-row ${r.key === nextKey ? 'is-next' : ''}">
          <div>
            <span style="margin-right:0.35rem;">${r.icon}</span>
            <strong style="color:#0F2D23;font-size:0.94rem;">${r.label}</strong>
            ${r.key === nextKey ? '<span class="masjid-next-badge">NEXT</span>' : ''}
          </div>
          <div style="text-align:right;">
            <span class="masjid-time-pill">${escapeHtml(r.val || '--:--')}</span>
            ${m.updatedAt ? `<div style="font-size:0.65rem;color:#64748B;margin-top:3px;">Updated: ${escapeHtml(m.updatedAt)}</div>` : ''}
          </div>
        </div>
      `).join('')}
    </div>
  `;

  document.getElementById('btn-md-home')?.addEventListener('click', () => {
    if (getHomeMasjid()?.id === m.id) {
      setHomeMasjid(null);
      showToast('Home Masjid hata di gayi.');
    } else {
      setHomeMasjid(m);
      showToast(`✓ ${m.name} aapki Home Masjid set ho gayi! Ab Home screen par iske Jama'at timings chalenge.`);
    }
    renderMasjidDetail(masjidId);
  });

  document.getElementById('btn-md-pin')?.addEventListener('click', () => {
    const p = togglePinnedMasjid(m.id);
    showToast(p ? '📌 Masjid pin ho gayi!' : 'Pin hata diya gaya');
    renderMasjidDetail(masjidId);
  });

  document.getElementById('btn-md-all')?.addEventListener('click', () => goBack());

  document.getElementById('btn-md-share')?.addEventListener('click', async () => {
    const text = `🕌 ${m.name} (${m.area || doc.city})\nFajr: ${m.fajr}\nZuhar: ${m.zuhar}\nAsr: ${m.asr}\nMaghrib: ${m.maghrib}\nIsha: ${m.isha}\nJummah: ${m.jummah}`;
    if (navigator.share) {
      try { await navigator.share({ title: m.name, text }); return; } catch {}
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('✓ Jama\'at timings copy ho gaye — kahin bhi share karein!');
    } catch {
      showToast(text, 5000);
    }
  });
}

// ==================== 2. QURAN SHARIF (PARA-WISE & SURAH-WISE) ====================
async function renderQuranHome() {
  setHeader('قرآنِ شریف', 'Quran Sharif', true);
  showLoading();

  try {
    const [parasData, surahsData] = await Promise.all([
      fetchAppData('quranParas'),
      fetchAppData('quranSurahs')
    ]);

    const renderList = () => {
      const q = state.searchQuery.trim().toLowerCase();
      const listEl = document.getElementById('quran-list-container');

      if (state.quranTab === 'para') {
        const filtered = parasData.paras.map(applyIndoPakParaBounds).filter((p) =>
          String(p.number).includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.nameArabic.includes(q) ||
          p.nameUrdu.includes(q)
        );

        listEl.innerHTML = filtered.map((p) => `
          <div class="list-card ${state.lastOpenedPara === p.number ? 'now-playing' : ''}" data-para="${p.number}">
            <div class="number-medallion">${p.number}</div>
            <div class="list-card-body">
              <div class="list-card-title">Para ${p.number} — ${escapeHtml(p.name)}</div>
              <div class="list-card-sub urdu-text" style="font-size:0.8rem;line-height:1.6;">${escapeHtml(p.range)}</div>
            </div>
            <div class="list-card-arabic">${escapeHtml(p.nameArabic)}</div>
          </div>
        `).join('') || `<div class="info-notice">Koi Para nahi mila.</div>`;

        listEl.querySelectorAll('[data-para]').forEach((el) => {
          el.addEventListener('click', () => {
            const pNum = Number(el.dataset.para);
            state.lastOpenedPara = pNum;
            navigate('quran-reader', { mode: 'para', id: pNum });
          });
        });

        if (!q && state.lastOpenedPara) {
          requestAnimationFrame(() => {
            const activeCard = listEl.querySelector(`[data-para="${state.lastOpenedPara}"]`);
            if (activeCard) activeCard.scrollIntoView({ behavior: 'auto', block: 'center' });
          });
        }
      } else {
        const filtered = surahsData.surahs.filter((s) =>
          String(s.number).includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.nameArabic.includes(q) ||
          s.nameUrdu.includes(q)
        );

        listEl.innerHTML = filtered.map((s) => `
          <div class="list-card ${state.lastOpenedSurah === s.number ? 'now-playing' : ''}" data-surah="${s.number}">
            <div class="number-medallion">${s.number}</div>
            <div class="list-card-body">
              <div class="list-card-title">${escapeHtml(s.name)}</div>
              <div class="list-card-sub">
                <span class="tag-pill">${escapeHtml(s.type)}</span>
                &nbsp; ${s.ayahCount} Ayat
              </div>
            </div>
            <div class="list-card-arabic">${escapeHtml(s.nameArabic)}</div>
          </div>
        `).join('') || `<div class="info-notice">Koi Surah nahi mili.</div>`;

        listEl.querySelectorAll('[data-surah]').forEach((el) => {
          el.addEventListener('click', () => {
            const sNum = Number(el.dataset.surah);
            state.lastOpenedSurah = sNum;
            navigate('quran-reader', { mode: 'surah', id: sNum });
          });
        });

        if (!q && state.lastOpenedSurah) {
          requestAnimationFrame(() => {
            const activeCard = listEl.querySelector(`[data-surah="${state.lastOpenedSurah}"]`);
            if (activeCard) activeCard.scrollIntoView({ behavior: 'auto', block: 'center' });
          });
        }
      }
    };

    mainEl.innerHTML = `
      <div class="segmented-tabs">
        <button class="tab-btn ${state.quranTab === 'para' ? 'active' : ''}" id="tab-para">
          <span>Para-wise (30)</span>
          <span class="urdu-sub">پارہ کے حساب سے</span>
        </button>
        <button class="tab-btn ${state.quranTab === 'surah' ? 'active' : ''}" id="tab-surah">
          <span>Surah-wise (114)</span>
          <span class="urdu-sub">سورت کے حساب سے</span>
        </button>
      </div>

      <div class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="quran-search" type="search" placeholder="Search Surah or Para (e.g. Yaseen, Mulk, 30)..." />
      </div>

      <div id="quran-list-container" class="list-stack"></div>
    `;

    document.getElementById('tab-para').addEventListener('click', () => {
      state.quranTab = 'para';
      document.getElementById('tab-para').classList.add('active');
      document.getElementById('tab-surah').classList.remove('active');
      renderList();
    });

    document.getElementById('tab-surah').addEventListener('click', () => {
      state.quranTab = 'surah';
      document.getElementById('tab-surah').classList.add('active');
      document.getElementById('tab-para').classList.remove('active');
      renderList();
    });

    document.getElementById('quran-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderList();
    });

    renderList();
  } catch (err) {
    showError(err);
  }
}

// ==================== QURAN READER (CLASSIC SCROLLABLE MUSHAF + TAP-TO-HIGHLIGHT LINES) ====================
function syncMushafTypography() {
  const size = state.arabicFontSize;
  const fontObj = QURAN_FONTS[state.quranFontIndex] || QURAN_FONTS[0];
  document.documentElement.style.setProperty('--arabic-size', `${size}rem`);
  document.documentElement.style.setProperty('--mushaf-font-size', `${size}rem`);
  document.documentElement.style.setProperty('--font-mushaf', fontObj.css);
  document.documentElement.style.setProperty('--font-arabic', fontObj.css);
}

// Offscreen canvas to measure exact pixel width of Arabic words
const _measureCanvas = document.createElement('canvas');
const _measureCtx = _measureCanvas.getContext('2d');

// Normalize legacy fawazahmed0 IndoPak marks into clean standard Unicode for DigitalKhattIndoPak
function normalizeQuranText(str) {
  return String(str || '')
    .replace(/\u06E1/g, '\u0652')  // Small high dotless khah -> standard Jazm/Sukun (ْ)
    .replace(/\u0658/g, '\u0653')  // Misplaced Noon Ghunna -> proper Maddah (ٓ)
    .replace(/\u08E2/g, '')        // Remove unsupported extended mark
    .replace(/\u200F/g, '');       // Remove stray RLM
}

/**
 * Split ayahs into pixel-balanced full-width Mushaf lines (zero ugly gaps, zero wrap overflow)
 */
function buildMushafLines(ayahs, containerPxWidth, fontSizeRem) {
  const fontPx = fontSizeRem * 16;
  const fontObj = QURAN_FONTS[state.quranFontIndex] || QURAN_FONTS[0];
  _measureCtx.font = `400 ${fontPx}px ${fontObj.css}`;
  const maxLinePx = Math.max(200, containerPxWidth - 36);
  const spacePx = Math.max(5, _measureCtx.measureText(' ').width * 1.15);
  const badgePx = fontPx * 1.05;

  const rows = [];
  let currentTokens = [];
  let currentPx = 0;

  const flushLine = (isLastInBlock = false) => {
    if (currentTokens.length > 0) {
      rows.push({
        type: 'line',
        html: currentTokens.join(' '),
        isLastInBlock
      });
      currentTokens = [];
      currentPx = 0;
    }
  };

  for (const a of ayahs) {
    if (a.surah) {
      flushLine(true);
      rows.push({ type: 'surah-head', text: a.surah });
    }

    const cleanArabic = normalizeQuranText(a.arabic);
    const words = cleanArabic.trim().split(/\s+/).filter(Boolean);
    const badgeHtml = `<span class="mushaf-ayah-end"><span class="mushaf-ayah-circle">${toArabicDigits(a.number)}</span></span>`;

    words.forEach((w, idx) => {
      const isLastWord = idx === words.length - 1;
      const tokenHtml = isLastWord ? `${escapeHtml(w)}${badgeHtml}` : escapeHtml(w);
      const wordPx = _measureCtx.measureText(w).width + (isLastWord ? badgePx : 0);
      const addedPx = currentTokens.length > 0 ? spacePx + wordPx : wordPx;

      if (currentTokens.length > 0 && currentPx + addedPx > maxLinePx) {
        flushLine(false);
      }
      currentTokens.push(tokenHtml);
      currentPx += (currentTokens.length === 1 ? wordPx : spacePx + wordPx);
    });
  }

  flushLine(true);
  return rows;
}

function getSavedHighlightLine(mode, id) {
  try {
    const val = localStorage.getItem(`noor_hl_${mode}_${id}`);
    return val !== null ? Number(val) : null;
  } catch {
    return null;
  }
}

function saveHighlightLine(mode, id, lineIdx) {
  try {
    const key = `noor_hl_${mode}_${id}`;
    if (lineIdx === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(lineIdx));
  } catch {}
}

// Exact Indo-Pak Mushaf Para boundaries (ensures 100% accurate start/end ayahs even if remote JSON had Madani offsets)
const INDOPAK_PARA_BOUNDS = {
  3:  { end: { chapter: 3, verse: 91 }, range: 'سورۃ البقرہ ۲۵۳ تا آل عمران ۹۱' },
  4:  { start: { chapter: 3, verse: 92 }, range: 'آل عمران ۹۲ تا النساء ۲۳' },
  6:  { end: { chapter: 5, verse: 82 }, range: 'النساء ۱۴۸ تا المائدہ ۸۲' },
  7:  { start: { chapter: 5, verse: 83 }, range: 'المائدہ ۸۳ تا الانعام ۱۱۰' },
  10: { end: { chapter: 9, verse: 93 }, range: 'الانفال ۴۱ تا التوبہ ۹۳' },
  11: { start: { chapter: 9, verse: 94 }, range: 'التوبہ ۹۴ تا ہود ۵' },
  13: { end: { chapter: 15, verse: 1 }, range: 'یوسف ۵۳ تا الحجر ۱' },
  14: { start: { chapter: 15, verse: 2 }, range: 'الحجر ۲ تا النحل ۱۲۸' },
  19: { end: { chapter: 27, verse: 59 }, range: 'الفرقان ۲۱ تا النمل ۵۹' },
  20: { start: { chapter: 27, verse: 60 }, end: { chapter: 29, verse: 44 }, range: 'النمل ۶۰ تا العنکبوت ۴۴' },
  21: { start: { chapter: 29, verse: 45 }, range: 'العنکبوت ۴۵ تا الاحزاب ۳۰' },
  22: { end: { chapter: 36, verse: 21 }, range: 'الاحزاب ۳۱ تا یٰسٓ ۲۱' },
  23: { start: { chapter: 36, verse: 22 }, range: 'یٰسٓ ۲۲ تا الزمر ۳۱' }
};

function applyIndoPakParaBounds(para) {
  const fix = INDOPAK_PARA_BOUNDS[para?.number];
  if (!fix) return para;
  return {
    ...para,
    start: fix.start || para.start,
    end: fix.end || para.end,
    range: fix.range || para.range
  };
}

async function renderQuranReader({ mode, id, startAyah = null, endAyah = null, customTitleUrdu = null, customTitleEn = null, customArabic = null, fazilat = null }) {
  showLoading();
  try {
    const [parasData, surahsData, fullIndopak, fullUrdu] = await Promise.all([
      fetchAppData('quranParas'),
      fetchAppData('quranSurahs'),
      fetchAppData('quranFullIndopak'),
      state.quranViewMode === 'tarjuma' ? fetchAppData('quranFullUrdu') : Promise.resolve(null)
    ]);

    const surahMap = new Map(surahsData.surahs.map((s) => [s.number, s]));

    let titleUrdu = '';
    let titleEn = '';
    let topRightPill = '';
    let topCenterPill = '';
    let topLeftPill = '';
    let rightCircleTop = '';
    let rightCircleNum = '';
    let centerTitle = '';
    let leftCircleTop = '';
    let leftCircleNum = '';
    let footerLabel = '';
    let showBismillah = false;
    let ayahs = [];

    if (mode === 'para') {
      const rawPara = parasData.paras.find((p) => p.number === id);
      const para = applyIndoPakParaBounds(rawPara);
      if (!para) throw new Error('Para not found');

      const startSurahObj = surahMap.get(para.start.chapter);
      titleUrdu = para.nameUrdu;
      titleEn = `Para ${para.number} • ${para.name}`;
      topRightPill = para.nameArabic;
      topCenterPill = toArabicDigits(para.number);
      topLeftPill = startSurahObj ? startSurahObj.nameArabic : 'القرآن';
      rightCircleTop = 'پَارَہ';
      rightCircleNum = toArabicDigits(para.number);
      centerTitle = para.nameArabic;
      leftCircleTop = 'جُزء';
      leftCircleNum = toArabicDigits(para.number);
      footerLabel = para.range;
      // Show Bismillah at top of every mid-surah Para (Paras starting at verse 1 already display Bismillah under the Surah title; Para 1 Ayah 1 is Bismillah itself)
      showBismillah = para.start.verse > 1;

      for (let ch = para.start.chapter; ch <= para.end.chapter; ch++) {
        const chAyahs = fullIndopak[String(ch)] || [];
        const chUrdu = fullUrdu ? (fullUrdu[String(ch)] || []) : [];
        const sObj = surahMap.get(ch);
        const startV = ch === para.start.chapter ? para.start.verse : 1;
        const endV = ch === para.end.chapter ? para.end.verse : chAyahs.length;

        for (let i = startV - 1; i < endV; i++) {
          const item = chAyahs[i];
          if (!item) continue;
          const isNewSurahStart = item.v === 1 && !(para.number === 1 && ch === 1);
          ayahs.push({
            surah: isNewSurahStart && sObj ? `سُورَةُ ${sObj.nameArabic}` : null,
            surahNumber: ch,
            number: item.v,
            arabic: item.t,
            urdu: chUrdu[i]?.t || ''
          });
        }
      }
    } else {
      const surah = surahMap.get(id);
      if (!surah) throw new Error('Surah not found');

      const isPartial = startAyah !== null && endAyah !== null;
      const revArabic = surah.type === 'مدنی' ? 'مَدَنِيَّةٌ' : 'مَكِّيَّةٌ';
      titleUrdu = customTitleUrdu || surah.nameUrdu;
      titleEn = customTitleEn || `Surah ${surah.number} • ${surah.name}`;
      topRightPill = `سُورَةُ ${surah.nameArabic}`;
      topCenterPill = isPartial ? `${toArabicDigits(startAyah)}-${toArabicDigits(endAyah)}` : toArabicDigits(surah.number);
      topLeftPill = revArabic;
      rightCircleTop = 'آيَاتُهَا';
      rightCircleNum = toArabicDigits(isPartial ? (endAyah - startAyah + 1) : surah.ayahCount);
      centerTitle = customArabic || `سُورَةُ ${surah.nameArabic}`;
      leftCircleTop = 'سُورَۃ';
      leftCircleNum = toArabicDigits(surah.number);
      footerLabel = isPartial
        ? `${titleUrdu} • آیت ${toArabicDigits(startAyah)} تا ${toArabicDigits(endAyah)}`
        : `${surah.nameUrdu} • کل آیات ${toArabicDigits(surah.ayahCount)}`;
      showBismillah = !isPartial && surah.number !== 1 && surah.number !== 9;

      const chAyahs = fullIndopak[String(surah.number)] || [];
      const chUrdu = fullUrdu ? (fullUrdu[String(surah.number)] || []) : [];

      const fromIdx = isPartial ? Math.max(0, startAyah - 1) : 0;
      const toIdx = isPartial ? Math.min(chAyahs.length, endAyah) : chAyahs.length;

      ayahs = chAyahs.slice(fromIdx, toIdx).map((item, i) => ({
        surah: null,
        surahNumber: surah.number,
        number: item.v,
        arabic: item.t,
        urdu: chUrdu[fromIdx + i]?.t || ''
      }));
    }

    setHeader(titleUrdu, titleEn, true);
    syncMushafTypography();
    mainEl.classList.toggle('reader-night', state.nightMode);

    const hlKeyId = startAyah !== null ? `${id}_${startAyah}_${endAyah}` : id;
    const savedLine = getSavedHighlightLine(mode, hlKeyId);
    const fazilatBoxHtml = fazilat ? `
      <div class="urdu-block" style="margin-bottom:0.75rem;">
        <span class="urdu-block-label urdu-text">فضیلت:</span>
        <div class="urdu-block-text urdu-text">${escapeHtml(fazilat)}</div>
      </div>
    ` : '';
    let bodyHtml = '';

    if (state.quranViewMode === 'mushaf') {
      const flowHtml = ayahs.map((a, idx) => {
        const isHl = savedLine === idx;
        const showInlineBis = a.surah && a.surahNumber !== 1 && a.surahNumber !== 9;
        const surahBanner = a.surah
          ? `<div class="clean-surah-break">${escapeHtml(a.surah)}</div>${showInlineBis ? `<div class="clean-bismillah">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</div>` : ''}`
          : '';
        const ayahText = escapeHtml(normalizeQuranText(a.arabic));
        const endMark = `<span class="clean-ayah-end"><span class="clean-ayah-ring">${toArabicDigits(a.number)}</span></span>`;
        return `${surahBanner}<span class="clean-ayah${isHl ? ' highlighted' : ''}" data-ayah-idx="${idx}">${ayahText} ${endMark} </span>`;
      }).join('');

      bodyHtml = `
        <section class="clean-mushaf-page" id="clean-mushaf-page">
          ${showBismillah ? `<div class="clean-bismillah">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</div>` : ''}
          <div class="clean-ayah-flow">${flowHtml}</div>
        </section>
      `;
    } else {
      bodyHtml = `
        <div class="reader-banner">
          <div class="reader-banner-arabic arabic-text">${escapeHtml(centerTitle)}</div>
          <div class="reader-banner-meta urdu-text">${escapeHtml(footerLabel)}</div>
        </div>
        ${showBismillah ? `<div class="bismillah-box arabic-text">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ</div>` : ''}
        ${ayahs.map((a) => `
          ${a.surah ? `<div class="surah-divider arabic-text">${escapeHtml(a.surah)}</div>` : ''}
          <div class="ayah-card">
            <div class="ayah-arabic arabic-text">
              ${escapeHtml(normalizeQuranText(a.arabic))}
              <span class="ayah-num-badge">۝${toArabicDigits(a.number)}</span>
            </div>
            ${a.urdu ? `<div class="ayah-urdu urdu-text">${escapeHtml(a.urdu)}</div>` : ''}
          </div>
        `).join('')}
      `;
    }

    const currentFont = QURAN_FONTS[state.quranFontIndex] || QURAN_FONTS[0];
    const readerParams = { mode, id, startAyah, endAyah, customTitleUrdu, customTitleEn, customArabic, fazilat };

    mainEl.innerHTML = `
      <div class="clean-reader-bar">
        <div class="clean-reader-left">
          <button class="clean-tool-pill" id="btn-font-dec" title="Smaller Font">A-</button>
          <button class="clean-tool-pill" id="btn-font-inc" title="Larger Font">A+</button>
          <button class="clean-tool-pill" id="btn-font-cycle" title="Change Arabic Font">${currentFont.label}</button>
        </div>
        <div class="clean-reader-right">
          <button class="clean-tool-pill ${state.quranViewMode === 'mushaf' ? 'active' : ''}" id="btn-mode-mushaf">Mushaf</button>
          <button class="clean-tool-pill ${state.quranViewMode === 'tarjuma' ? 'active' : ''}" id="btn-mode-tarjuma">Tarjuma</button>
          <button class="clean-tool-pill ${state.nightMode ? 'active' : ''}" id="btn-toggle-night">Night</button>
          <button class="clean-circle-nav" id="btn-scroll-top" title="Top">↑</button>
          <button class="clean-circle-nav" id="btn-scroll-down" title="Scroll Down">↓</button>
        </div>
      </div>

      ${fazilatBoxHtml}
      <div id="ayahs-container">${bodyHtml}</div>
    `;

    // Tap any Ayah in clean Mushaf to highlight & save reading position
    const cleanPage = document.getElementById('clean-mushaf-page');
    if (cleanPage) {
      cleanPage.addEventListener('click', (e) => {
        const ayahEl = e.target.closest('.clean-ayah');
        if (!ayahEl) return;

        const idx = Number(ayahEl.dataset.ayahIdx);
        const alreadyHl = ayahEl.classList.contains('highlighted');

        cleanPage.querySelectorAll('.clean-ayah.highlighted').forEach((el) => {
          el.classList.remove('highlighted');
        });

        if (alreadyHl) {
          saveHighlightLine(mode, hlKeyId, null);
          showToast('Highlight hata diya gaya');
        } else {
          ayahEl.classList.add('highlighted');
          saveHighlightLine(mode, hlKeyId, idx);
          showToast(`Ayah #${ayahs[idx]?.number || idx + 1} bookmark ho gayi`);
        }
      });
    }

    // Top / Smooth Scroll Down buttons (matching screenshot arrows)
    document.getElementById('btn-scroll-top')?.addEventListener('click', () => {
      mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('btn-scroll-down')?.addEventListener('click', () => {
      mainEl.scrollBy({ top: Math.round(mainEl.clientHeight * 0.72), behavior: 'smooth' });
    });

    // Auto-scroll gently to saved highlighted ayah when reopening
    if (savedLine !== null && state.quranViewMode === 'mushaf') {
      requestAnimationFrame(() => {
        const target = document.querySelector(`.clean-ayah[data-ayah-idx="${savedLine}"]`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    document.getElementById('btn-font-dec').addEventListener('click', () => {
      state.arabicFontSize = Math.max(1.3, +(state.arabicFontSize - 0.14).toFixed(2));
      renderQuranReader(readerParams);
    });
    document.getElementById('btn-font-inc').addEventListener('click', () => {
      state.arabicFontSize = Math.min(2.4, +(state.arabicFontSize + 0.14).toFixed(2));
      renderQuranReader(readerParams);
    });
    document.getElementById('btn-font-cycle').addEventListener('click', () => {
      state.quranFontIndex = (state.quranFontIndex + 1) % QURAN_FONTS.length;
      showToast(`Font: ${QURAN_FONTS[state.quranFontIndex].label}`);
      renderQuranReader(readerParams);
    });
    document.getElementById('btn-mode-mushaf').addEventListener('click', () => {
      state.quranViewMode = 'mushaf';
      renderQuranReader(readerParams);
    });
    document.getElementById('btn-mode-tarjuma').addEventListener('click', () => {
      state.quranViewMode = 'tarjuma';
      renderQuranReader(readerParams);
    });
    document.getElementById('btn-toggle-night').addEventListener('click', () => {
      state.nightMode = !state.nightMode;
      mainEl.classList.toggle('reader-night', state.nightMode);
      document.getElementById('btn-toggle-night').classList.toggle('active', state.nightMode);
    });
  } catch (err) {
    showError(err);
  }
}

// ==================== QURAN SHARIF MP3 (ARABIC / URDU / ARABIC+URDU) ====================
const DEFAULT_QURAN_AUDIO = {
  title: 'Quran Sharif MP3',
  titleUrdu: 'قرآنِ شریف آڈیو',
  categories: [
    { id: 'arabic', name: 'Arabic Only', nameUrdu: 'صرف عربی تلاوت', subtitle: 'خوبصورت عربی تلاوتِ قرآنِ پاک', items: [] },
    { id: 'urdu', name: 'Urdu Only', nameUrdu: 'صرف اردو ترجمہ', subtitle: 'قرآنِ پاک کا آسان اردو ترجمہ آڈیو', items: [] },
    { id: 'arabic_urdu', name: 'Arabic + Urdu', nameUrdu: 'عربی مع اردو ترجمہ', subtitle: 'عربی تلاوت کے ساتھ اردو ترجمہ', items: [] }
  ]
};

async function getQuranAudioDoc() {
  try {
    return await fetchAppData('quranAudio');
  } catch {
    return DEFAULT_QURAN_AUDIO;
  }
}

async function renderQuranAudioHome() {
  setHeader('قرآنِ شریف آڈیو', 'Quran Sharif MP3', true);
  showLoading();

  try {
    const data = await getQuranAudioDoc();
    const categories = data.categories || DEFAULT_QURAN_AUDIO.categories;

    const renderCatList = async () => {
      const cat = categories.find((c) => c.id === state.quranAudioCat) || categories[0];
      const listEl = document.getElementById('quran-audio-list');
      const allItems = cat.items || [];
      const items = allItems.filter((it) => (it.group || 'surah') === state.quranAudioGroup);

      if (!items.length) {
        const groupLabel = state.quranAudioGroup === 'para' ? 'Para-wise (30 Paras)' : 'Surah-wise (114 Surahs)';
        listEl.innerHTML = `
          <div class="info-notice">
            <strong>${escapeHtml(cat.name)} — ${groupLabel}</strong><br/><br/>
            Is section mein abhi koi Quran MP3 upload nahi hui.<br/>
            <strong>Admin Panel (🔒) -> 🎧 Quran MP3</strong> mein <strong>${groupLabel}</strong> select karke MP3 upload karein!
          </div>
        `;
        return;
      }

      const savedSet = await getSavedAudioUrlSet();
      const savedFlags = items.map((it) => Boolean(it.audioUrl && savedSet.has(it.audioUrl)));

      listEl.innerHTML = items.map((it, idx) => {
        const isSaved = savedFlags[idx];
        const dlPct = activeDownloads.has(it.audioUrl) ? activeDownloads.get(it.audioUrl) : null;
        const btnCls = dlPct !== null ? 'downloading' : (isSaved ? 'saved' : '');
        return `
        <div class="list-card pro-audio-card" data-qa-item="${escapeHtml(it.id)}">
          <button class="dl-action-btn ${btnCls}" data-dl-url="${escapeHtml(it.audioUrl || '')}" title="${isSaved ? 'Offline Ready' : 'Download for Offline'}">
            ${renderDownloadIconInner(isSaved, dlPct)}
          </button>
          <div class="pro-card-content">
            <div class="pro-card-ur urdu-text">${escapeHtml(it.titleUrdu || it.title)}</div>
            <div class="pro-card-en">${escapeHtml(it.title)}</div>
            <div class="pro-card-meta">
              ${it.reciter ? `<span>${escapeHtml(it.reciter)}</span>` : ''}
              <span class="tag-pill">${escapeHtml(it.duration || 'MP3')}</span>
              ${isSaved ? '<span class="offline-pill">✓ Offline Ready</span>' : ''}
            </div>
          </div>
        </div>
      `;
      }).join('');

      listEl.querySelectorAll('[data-dl-url]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const url = btn.dataset.dlUrl;
          if (!url || btn.classList.contains('saved')) {
            if (btn.classList.contains('saved')) showToast('Yeh audio pehle se offline saved hai ✓');
            return;
          }
          triggerBackgroundDownload(url, btn, () => renderCatList());
        });
      });

      listEl.querySelectorAll('[data-qa-item]').forEach((el) => {
        el.addEventListener('click', () => {
          navigate('quran-audio-player', { catId: cat.id, itemId: el.dataset.qaItem });
        });
      });
    };

    mainEl.innerHTML = `
      <div class="segmented-tabs" style="grid-template-columns: repeat(3, 1fr); margin-bottom:0.55rem;">
        <button class="tab-btn ${state.quranAudioCat === 'arabic' ? 'active' : ''}" data-qa-tab="arabic">
          <span>Arabic Only</span>
          <span class="urdu-sub">صرف عربی</span>
        </button>
        <button class="tab-btn ${state.quranAudioCat === 'urdu' ? 'active' : ''}" data-qa-tab="urdu">
          <span>Urdu Only</span>
          <span class="urdu-sub">صرف اردو</span>
        </button>
        <button class="tab-btn ${state.quranAudioCat === 'arabic_urdu' ? 'active' : ''}" data-qa-tab="arabic_urdu">
          <span>Arabic + Urdu</span>
          <span class="urdu-sub">عربی + اردو</span>
        </button>
      </div>

      <div class="segmented-tabs" style="grid-template-columns: 1fr 1fr;">
        <button class="tab-btn ${state.quranAudioGroup === 'surah' ? 'active' : ''}" data-qa-group="surah">
          <span>Surah-wise (114)</span>
          <span class="urdu-sub">سورت کے حساب سے</span>
        </button>
        <button class="tab-btn ${state.quranAudioGroup === 'para' ? 'active' : ''}" data-qa-group="para">
          <span>Para-wise (30)</span>
          <span class="urdu-sub">پارہ کے حساب سے</span>
        </button>
      </div>

      <div id="quran-audio-list" class="list-stack"></div>
    `;

    mainEl.querySelectorAll('[data-qa-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.quranAudioCat = btn.dataset.qaTab;
        mainEl.querySelectorAll('[data-qa-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.qaTab === state.quranAudioCat);
        });
        renderCatList();
      });
    });

    mainEl.querySelectorAll('[data-qa-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.quranAudioGroup = btn.dataset.qaGroup;
        mainEl.querySelectorAll('[data-qa-group]').forEach((b) => {
          b.classList.toggle('active', b.dataset.qaGroup === state.quranAudioGroup);
        });
        renderCatList();
      });
    });

    await renderCatList();
  } catch (err) {
    showError(err);
  }
}

// ==================== REAL AUDIO-REACTIVE LED EQUALIZER (WEB AUDIO ANALYSER) ====================
let eqAnimId = null;
let audioCtx = null;
let audioAnalyser = null;
let audioFreqData = null;
let connectedAudioEl = null;

const EQ_BARS = 24;
const eqLevels = new Array(EQ_BARS).fill(0.03);
const eqPeaks = new Array(EQ_BARS).fill(0.04);

function connectAudioAnalyser(audioEl) {
  if (!audioEl || connectedAudioEl === audioEl) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const source = audioCtx.createMediaElementSource(audioEl);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128; // 64 frequency bins
    analyser.smoothingTimeConstant = 0.78;

    source.connect(analyser);
    analyser.connect(audioCtx.destination);

    audioAnalyser = analyser;
    audioFreqData = new Uint8Array(analyser.frequencyBinCount);
    connectedAudioEl = audioEl;
  } catch {
    // Fallback gracefully if browser restricts Web Audio on this element
    audioAnalyser = null;
    audioFreqData = null;
  }
}

function stopEqVisualizer() {
  if (eqAnimId) {
    cancelAnimationFrame(eqAnimId);
    eqAnimId = null;
  }
}

function startEqVisualizer() {
  stopEqVisualizer();
  let phase = 0;

  const drawFrame = () => {
    const canvas = document.getElementById('fs-eq-canvas');
    if (!canvas) {
      eqAnimId = null;
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 340;
    const h = canvas.clientHeight || 82;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const aud = state.audio;
    // Bars ONLY move when audio is ACTUALLY producing sound (not buffering at 0:00!)
    const playing = Boolean(
      state.isPlaying &&
      aud &&
      !aud.paused &&
      aud.readyState >= 3 &&
      aud.currentTime > 0
    );
    const volScale = Math.max(0, Math.min(1, state.volume));
    if (playing) phase += 0.11;

    // Read real-time frequency spectrum from the playing Quran/Naat audio!
    let hasRealSignal = false;
    if (playing && audioAnalyser && audioFreqData) {
      audioAnalyser.getByteFrequencyData(audioFreqData);
      for (let k = 0; k < 32; k++) {
        if (audioFreqData[k] > 2) {
          hasRealSignal = true;
          break;
        }
      }
    }

    const baselineY = h * 0.72;
    const maxBarH = baselineY - 4;
    const gap = 3;
    const barW = Math.max(4, (w - gap * (EQ_BARS - 1)) / EQ_BARS);
    const segH = 3.2;
    const segGap = 1.6;
    const segStep = segH + segGap;

    for (let i = 0; i < EQ_BARS; i++) {
      let target = 0.03;

      if (playing && volScale > 0) {
        if (hasRealSignal) {
          // Map voice frequency range (bins 1..40 where human recitation/naat energy lives)
          const binIdx = Math.min(audioFreqData.length - 1, Math.floor(1 + (i / EQ_BARS) * 34));
          const rawVal = audioFreqData[binIdx] / 255; // 0.0 (silence) -> 1.0 (loud)
          // Boost slight voice dynamics & scale directly by volume slider
          target = Math.min(1, Math.pow(rawVal, 0.85) * 1.15 * volScale);
        } else if (audioAnalyser) {
          // Real analyser connected, reciter is currently pausing/silent between ayahs -> bars drop low!
          target = 0.04;
        } else {
          // Non-CORS fallback scaled by actual volume
          const centerWeight = 1 - Math.abs((i - (EQ_BARS - 1) / 2) / (EQ_BARS / 1.7)) * 0.4;
          const wave = 0.45 + Math.sin(phase * 1.2 + i * 0.6) * 0.28 + Math.cos(phase * 2.1 - i * 0.9) * 0.2;
          target = Math.min(0.95, Math.max(0.05, wave * centerWeight * volScale));
        }
      }

      eqLevels[i] += (target - eqLevels[i]) * (target > eqLevels[i] ? 0.45 : 0.2);

      if (eqLevels[i] >= eqPeaks[i]) {
        eqPeaks[i] = eqLevels[i];
      } else {
        eqPeaks[i] = Math.max(eqLevels[i], eqPeaks[i] - 0.016);
      }

      const x = i * (barW + gap);
      const activeSegs = Math.max(1, Math.round((eqLevels[i] * maxBarH) / segStep));
      const peakSeg = Math.max(activeSegs, Math.round((eqPeaks[i] * maxBarH) / segStep));

      // Draw segmented LED blocks (Gold -> Emerald Teal -> Bright Cyan)
      for (let s = 0; s < activeSegs; s++) {
        const ratio = s / Math.max(1, Math.floor(maxBarH / segStep));
        let color = '#D4AF37';
        if (ratio > 0.65) color = '#38BDF8';
        else if (ratio > 0.32) color = '#2DD4BF';
        ctx.fillStyle = color;
        const y = baselineY - (s + 1) * segStep;
        ctx.fillRect(x, y, barW, segH);
      }

      // Peak-hold cap
      if (peakSeg > activeSegs && eqPeaks[i] > 0.08) {
        ctx.fillStyle = '#F5E5AE';
        const peakY = baselineY - (peakSeg + 1) * segStep;
        if (peakY >= 0) ctx.fillRect(x, peakY, barW, segH * 0.85);
      }

      // Mirror reflection below baseline
      const reflSegs = Math.min(4, Math.ceil(activeSegs * 0.45));
      for (let r = 0; r < reflSegs; r++) {
        ctx.fillStyle = `rgba(212, 175, 55, ${(0.28 - r * 0.065).toFixed(2)})`;
        const ry = baselineY + 2 + r * segStep;
        if (ry + segH <= h) ctx.fillRect(x, ry, barW, segH * 0.85);
      }
    }

    eqAnimId = requestAnimationFrame(drawFrame);
  };

  eqAnimId = requestAnimationFrame(drawFrame);
}

// Parse Naat lyrics into syncable lines (supports multi-timestamps [00:12][00:24], {x2}/{x3}/{x4} repeat badges, AND automatic plain-text sync!)
function parseSyncLyrics(rawText) {
  const rawLines = String(rawText || '').split(/\r?\n/);
  const lines = [];
  let hasTimestamps = false;

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      lines.push({ isGap: true });
      continue;
    }

    let rest = trimmed;
    const times = [];
    while (true) {
      const m = rest.match(/^\[(\d{1,2}):(\d{2})(?:\.\d+)?\]\s*/);
      if (!m) break;
      hasTimestamps = true;
      times.push(Number(m[1]) * 60 + Number(m[2]));
      rest = rest.slice(m[0].length);
    }

    let repeat = 1;
    const rm = rest.match(/^\{x([2-9])\}\s*/i);
    if (rm) {
      repeat = Number(rm[1]);
      rest = rest.slice(rm[0].length);
    } else if (times.length > 1) {
      repeat = times.length;
    }

    lines.push({
      isGap: false,
      time: times.length ? times[0] : null,
      times,
      repeat,
      text: rest.trim()
    });
  }
  return { lines, hasTimestamps };
}

// ==================== UNIFIED FULL-SCREEN MODERN PLAYER (QURAN SURAH/PARA & NAAT SHARIF) ====================
let playerLoadSeq = 0;

async function renderFullScreenAudioPlayer({
  routeName,
  params,
  albumLabel,
  tracks,
  currentIdx,
  onSelectTrack,
  autoPlayNow = false
}) {
  const mySeq = ++playerLoadSeq;
  const item = tracks[currentIdx];
  if (!item) throw new Error('Audio track not found');

  const isResumingSameTrack =
    state.audio &&
    state.activeTrack &&
    state.activeTrack.routeName === routeName &&
    JSON.stringify(state.activeTrack.params) === JSON.stringify(params);

  if (!isResumingSameTrack) {
    stopAudio();
  }

  const hasAudio = Boolean(item.audioUrl && item.audioUrl.trim().length > 0);
  let alreadyOffline = hasAudio ? await isAudioSavedOffline(item.audioUrl) : false;
  if (mySeq !== playerLoadSeq) return; // User already switched track — abort stale load!
  const favSet = getFavoriteAudioIds();
  const isFav = favSet.has(item.id);
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx < tracks.length - 1;
  const hasLyrics = Boolean(item.lyrics && item.lyrics.trim().length > 0);
  const volPct = Math.round(state.volume * 100);
  const ringCircumference = 2 * Math.PI * 98; // r=98 inside 210x210 svg

  if (state.fsPlayerTab === 'lyrics' && !hasLyrics) {
    state.fsPlayerTab = 'disc';
  }

  const parsedLyrics = hasLyrics ? parseSyncLyrics(item.lyrics) : { lines: [], hasTimestamps: false };
  const playableLyricLines = parsedLyrics.lines.filter((l) => !l.isGap);
  let activeLyricKey = '';

  const buildLyricsHtml = () => {
    let idxCounter = 0;
    return parsedLyrics.lines.map((l) => {
      if (l.isGap) return `<div class="lyric-gap"></div>`;
      const idx = idxCounter++;
      const repBadge = l.repeat > 1
        ? `<span class="lyric-repeat-badge" data-rep-badge="${idx}">${l.repeat}×</span>`
        : '';
      return `<div class="lyric-line urdu-text" data-lyric-idx="${idx}">${repBadge}<span>${escapeHtml(l.text)}</span></div>`;
    }).join('');
  };

  const syncLyricsHighlight = (audio) => {
    if (!hasLyrics || state.fsPlayerTab !== 'lyrics' || !audio || !playableLyricLines.length) return;
    const cur = audio.currentTime || 0;
    const dur = (lockedDuration || audio.duration || 0);
    let nextIdx = 0;
    let activeRepNum = 0;

    if (parsedLyrics.hasTimestamps) {
      let bestTime = -1;
      for (let i = 0; i < playableLyricLines.length; i++) {
        const tsList = playableLyricLines[i].times || [];
        for (let r = 0; r < tsList.length; r++) {
          if (cur >= tsList[r] && tsList[r] >= bestTime) {
            bestTime = tsList[r];
            nextIdx = i;
            activeRepNum = r + 1;
          }
        }
      }
    } else if (dur > 0) {
      // Smooth proportional auto-sync across the duration of the Naat
      const ratio = Math.min(0.999, Math.max(0, cur / dur));
      nextIdx = Math.floor(ratio * playableLyricLines.length);
    }

    const nextKey = `${nextIdx}:${activeRepNum}`;
    if (nextKey === activeLyricKey) return;
    const prevIdx = activeLyricKey ? Number(activeLyricKey.split(':')[0]) : -1;
    activeLyricKey = nextKey;

    const allEls = document.querySelectorAll('#fs-lyrics-box .lyric-line');
    allEls.forEach((el) => {
      const i = Number(el.dataset.lyricIdx);
      const isAct = i === nextIdx;
      el.classList.toggle('active-lyric', isAct);
      el.classList.toggle('past', i < nextIdx);
      const badge = el.querySelector('[data-rep-badge]');
      if (badge) {
        const repTotal = playableLyricLines[i]?.repeat || 1;
        badge.textContent = (isAct && activeRepNum > 0) ? `${activeRepNum}/${repTotal}×` : `${repTotal}×`;
      }
    });

    if (nextIdx !== prevIdx) {
      const activeEl = document.querySelector(`#fs-lyrics-box .lyric-line[data-lyric-idx="${nextIdx}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const buildTrackRowsHtml = () => {
    const filtered = tracks
      .map((t, idx) => ({ t, idx, fav: favSet.has(t.id) }))
      .filter((row) => state.qaPlaylistFilter === 'all' || row.fav);

    if (!filtered.length) {
      return `<div style="text-align:center;padding:2rem 1rem;color:rgba(255,255,255,0.7);font-size:0.85rem;">Abhi koi Favorite save nahi hai.</div>`;
    }

    return filtered.map(({ t, idx, fav }) => {
      const active = idx === currentIdx;
      return `
        <div class="fs-track-row ${active ? 'active' : ''}" data-fs-idx="${idx}">
          <div class="fs-track-num">${active ? '▶' : idx + 1}</div>
          <div class="fs-track-meta">
            <div class="fs-track-name">${escapeHtml(t.title)}</div>
            <div class="fs-track-dur">${escapeHtml(t.duration || 'MP3')}${fav ? ' • ♥' : ''}</div>
          </div>
          <div class="urdu-text" style="color:var(--gold-200);font-size:0.9rem;max-width:130px;text-align:right;">
            ${escapeHtml(t.titleUrdu || t.title)}
          </div>
        </div>
      `;
    }).join('');
  };

  const renderScreenMarkup = () => {
    const playSvg = state.isPlaying
      ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
      : '<polygon points="6 4 20 12 6 20 6 4"/>';

    const middleHtml = state.fsPlayerTab === 'disc'
      ? `
        <div class="fs-disc-view">
          <div class="fs-disc-wrap">
            <svg class="fs-ring-svg" viewBox="0 0 210 210">
              <circle class="fs-ring-track" cx="105" cy="105" r="98"></circle>
              <circle id="fs-ring-progress" class="fs-ring-progress" cx="105" cy="105" r="98"
                stroke-dasharray="${ringCircumference.toFixed(1)}"
                stroke-dashoffset="${ringCircumference.toFixed(1)}"></circle>
            </svg>
            <div id="fs-disc-inner" class="fs-disc-inner ${state.isPlaying ? 'spinning' : ''}"></div>
            <button class="fs-disc-center-btn" style="position:absolute;" id="btn-disc-play" aria-label="Play or Pause">
              <svg id="disc-play-icon" viewBox="0 0 24 24" fill="currentColor">${playSvg}</svg>
            </button>
          </div>
          <div class="fs-track-title-ur urdu-text">${escapeHtml(item.titleUrdu || item.title)}</div>
          <div class="fs-track-title-en">${escapeHtml(item.title)}</div>
          <div class="fs-track-artist">${escapeHtml(item.artist || albumLabel)} (${currentIdx + 1}/${tracks.length})</div>

          <!-- Live Animated Segmented LED Equalizer Bars -->
          <div class="fs-eq-wrap">
            <canvas id="fs-eq-canvas" class="fs-eq-canvas"></canvas>
          </div>
        </div>
      `
      : state.fsPlayerTab === 'lyrics'
      ? `
        <div class="fs-list-view">
          <div class="fs-list-header">
            <span style="font-size:0.8rem;font-weight:700;color:var(--gold-200);">📜 Live Synced Lyrics • کلامِ نعت</span>
            <button class="fs-sheet-toggle-btn" id="btn-back-disc">● Player View</button>
          </div>
          <div class="fs-list-scroll">
            <div id="fs-lyrics-box" class="fs-lyrics-box">${buildLyricsHtml()}</div>
          </div>
        </div>
      `
      : `
        <div class="fs-list-view">
          <div class="fs-list-header">
            <span style="font-size:0.8rem;font-weight:700;color:var(--gold-200);">Playlist (${tracks.length})</span>
            <div class="playlist-filter-btns">
              <button class="playlist-pill-btn ${state.qaPlaylistFilter === 'all' ? 'active' : ''}" id="btn-pl-all">All</button>
              <button class="playlist-pill-btn ${state.qaPlaylistFilter === 'fav' ? 'active' : ''}" id="btn-pl-fav">♥ (${favSet.size})</button>
            </div>
          </div>
          <div id="fs-playlist-scroll" class="fs-list-scroll">
            ${buildTrackRowsHtml()}
          </div>
        </div>
      `;

    const fsPlayerAlreadyOpen = Boolean(document.querySelector('.fs-player-screen'));
    mainEl.innerHTML = `
      <div class="fs-player-screen" ${fsPlayerAlreadyOpen ? 'style="animation:none;"' : ''}>
        <div class="fs-top-bar">
          <button class="fs-icon-btn" id="btn-fs-minimize" title="Minimize (Background Play)">⌄</button>
          <div class="fs-album-label">${escapeHtml(albumLabel)}</div>
          <button class="fs-icon-btn ${state.fsPlayerTab === 'playlist' ? 'active' : ''}" id="btn-fs-playlist" title="Playlist">☰</button>
        </div>

        ${middleHtml}

        <!-- Crisp White Control Deck -->
        <div class="fs-controls-deck">
          <div class="fs-seek-row">
            <span class="fs-time" id="time-current">0:00</span>
            <input type="range" id="audio-seek" min="0" max="100" value="0" />
            <span class="fs-time" id="time-total">${escapeHtml(item.duration || '0:00')}</span>
          </div>
          <!-- Sleek thin offline-download progress line right under seek bar -->
          <div class="fs-offline-track" title="Offline Download Progress">
            <div id="fs-offline-fill" class="fs-offline-fill" style="width:${alreadyOffline ? '100%' : '0%'}"></div>
          </div>

          <div class="fs-main-btns">
            <button class="fs-deck-btn ${state.repeatAudio ? 'active' : ''}" id="btn-repeat" title="Repeat">🔁</button>
            <button class="fs-deck-btn" id="btn-prev-track" title="Previous" ${!hasPrev ? 'disabled' : ''}>⏮</button>
            <button class="fs-deck-play" id="btn-play-pause" aria-label="Play or Pause">
              <svg id="play-icon" viewBox="0 0 24 24" fill="currentColor">${playSvg}</svg>
            </button>
            <button class="fs-deck-btn" id="btn-next-track" title="Next" ${!hasNext ? 'disabled' : ''}>⏭</button>
            <button class="fs-deck-btn ${isFav ? 'fav-on' : ''}" id="btn-fav-track" title="Favorite">${isFav ? '♥' : '♡'}</button>
          </div>

          <div class="fs-deck-footer">
            <div class="fs-vol-row">
              <button class="vol-btn" style="color:var(--emerald-900);" id="btn-vol-mute" title="Mute">${volPct === 0 ? '🔇' : '🔊'}</button>
              <input type="range" id="audio-volume" min="0" max="100" value="${volPct}" />
            </div>
            <div style="display:flex;gap:0.4rem;">
              ${hasLyrics ? `<button class="fs-sheet-toggle-btn" id="btn-fs-lyrics">${state.fsPlayerTab === 'lyrics' ? '● Disc' : '📜 Lyrics'}</button>` : ''}
              <button class="fs-sheet-toggle-btn" id="btn-fs-list-toggle">${state.fsPlayerTab === 'playlist' ? '● Disc View' : '☰ Playlist'}</button>
            </div>
          </div>
        </div>
      </div>
    `;
  };

  renderScreenMarkup();
  if (state.fsPlayerTab === 'disc') startEqVisualizer();
  else stopEqVisualizer();

  const syncPlayIcons = (playing) => {
    const svgInner = playing
      ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
      : '<polygon points="6 4 20 12 6 20 6 4"/>';
    const p1 = document.getElementById('play-icon');
    const p2 = document.getElementById('disc-play-icon');
    const disc = document.getElementById('fs-disc-inner');
    if (p1) p1.innerHTML = svgInner;
    if (p2) p2.innerHTML = svgInner;
    if (disc) disc.classList.toggle('spinning', playing);
    syncMiniPlayerUI();
  };

  let lockedDuration = null;

  const updateProgressUI = (audio, allowDurationUpdate = false) => {
    if (!audio) return;
    const rawDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
    if (rawDur > 0 && (lockedDuration === null || allowDurationUpdate)) {
      // Lock duration once loaded so VBR streaming doesn't cause total time to jump around
      if (lockedDuration === null) lockedDuration = rawDur;
    }
    const effectiveDur = lockedDuration || rawDur;
    const sk = document.getElementById('audio-seek');
    const tc = document.getElementById('time-current');
    const tt = document.getElementById('time-total');
    const ring = document.getElementById('fs-ring-progress');

    if (tc) tc.textContent = formatTime(audio.currentTime || 0);
    if (effectiveDur > 0) {
      const pct = Math.min(100, ((audio.currentTime || 0) / effectiveDur) * 100);
      if (sk) sk.value = Math.floor(pct);
      if (tt) tt.textContent = formatTime(effectiveDur);
      if (ring) ring.style.strokeDashoffset = (ringCircumference * (1 - pct / 100)).toFixed(1);
    }
    syncLyricsHighlight(audio);
  };

  const scrollToActiveInFsList = () => {
    const box = document.getElementById('fs-playlist-scroll');
    const activeRow = box?.querySelector('.fs-track-row.active');
    if (box && activeRow) {
      box.scrollTop = Math.max(0, activeRow.offsetTop - box.offsetTop - 10);
    }
  };
  if (state.fsPlayerTab === 'playlist') requestAnimationFrame(scrollToActiveInFsList);

  const playPrevTrack = () => { if (hasPrev) onSelectTrack(currentIdx - 1, true); };
  const playNextTrack = () => { if (hasNext) onSelectTrack(currentIdx + 1, true); };

  const bindUIEvents = (audio, startPlayback) => {
    document.getElementById('btn-fs-minimize')?.addEventListener('click', goBack);

    const toggleTab = (targetTab) => {
      state.fsPlayerTab = state.fsPlayerTab === targetTab ? 'disc' : targetTab;
      activeLyricKey = '';
      renderScreenMarkup();
      if (state.fsPlayerTab === 'disc') startEqVisualizer();
      else stopEqVisualizer();
      bindUIEvents(audio, startPlayback);
      if (audio) updateProgressUI(audio);
      if (state.fsPlayerTab === 'playlist') requestAnimationFrame(scrollToActiveInFsList);
    };

    document.getElementById('btn-fs-playlist')?.addEventListener('click', () => toggleTab('playlist'));
    document.getElementById('btn-fs-list-toggle')?.addEventListener('click', () => toggleTab('playlist'));
    document.getElementById('btn-fs-lyrics')?.addEventListener('click', () => toggleTab('lyrics'));
    document.getElementById('btn-back-disc')?.addEventListener('click', () => toggleTab('disc'));

    document.querySelectorAll('[data-fs-idx]').forEach((row) => {
      row.addEventListener('click', () => onSelectTrack(Number(row.dataset.fsIdx), true));
    });

    // Tap any lyric line to jump straight to that line & highlight it!
    document.querySelectorAll('#fs-lyrics-box .lyric-line').forEach((lineEl) => {
      lineEl.addEventListener('click', () => {
        if (!audio) return;
        const idx = Number(lineEl.dataset.lyricIdx);
        const targetLine = playableLyricLines[idx];
        const dur = lockedDuration || audio.duration || 0;
        if (targetLine && targetLine.time !== null) {
          audio.currentTime = targetLine.time;
        } else if (dur > 0 && playableLyricLines.length > 0) {
          audio.currentTime = (idx / playableLyricLines.length) * dur;
        }
        activeLyricKey = '';
        syncLyricsHighlight(audio);
      });
    });

    document.getElementById('btn-pl-all')?.addEventListener('click', () => {
      state.qaPlaylistFilter = 'all';
      renderScreenMarkup();
  if (state.fsPlayerTab === 'disc') startEqVisualizer();
  else stopEqVisualizer();
      bindUIEvents(audio, startPlayback);
      if (audio) updateProgressUI(audio);
      requestAnimationFrame(scrollToActiveInFsList);
    });
    document.getElementById('btn-pl-fav')?.addEventListener('click', () => {
      state.qaPlaylistFilter = 'fav';
      renderScreenMarkup();
  if (state.fsPlayerTab === 'disc') startEqVisualizer();
  else stopEqVisualizer();
      bindUIEvents(audio, startPlayback);
      if (audio) updateProgressUI(audio);
    });

    document.getElementById('btn-prev-track')?.addEventListener('click', playPrevTrack);
    document.getElementById('btn-next-track')?.addEventListener('click', playNextTrack);

    document.getElementById('btn-repeat')?.addEventListener('click', () => {
      state.repeatAudio = !state.repeatAudio;
      document.getElementById('btn-repeat')?.classList.toggle('active', state.repeatAudio);
      showToast(state.repeatAudio ? '🔁 Repeat ON' : 'Repeat OFF');
    });

    document.getElementById('btn-fav-track')?.addEventListener('click', () => {
      const nowFav = toggleFavoriteAudioId(item.id);
      if (nowFav) favSet.add(item.id);
      else favSet.delete(item.id);
      const favBtn = document.getElementById('btn-fav-track');
      if (favBtn) {
        favBtn.classList.toggle('fav-on', nowFav);
        favBtn.textContent = nowFav ? '♥' : '♡';
      }
      showToast(nowFav ? '♥ Favorite mein save ho gayi!' : 'Favorite se hata di gayi');
    });

    const togglePlay = () => {
      if (!audio) {
        showToast('Is item ki MP3 Admin Panel se upload karein.');
        return;
      }
      if (state.isPlaying) {
        audio.pause();
        state.isPlaying = false;
        syncPlayIcons(false);
      } else {
        startPlayback();
      }
    };

    document.getElementById('btn-play-pause')?.addEventListener('click', togglePlay);
    document.getElementById('btn-disc-play')?.addEventListener('click', togglePlay);

    const seekInput = document.getElementById('audio-seek');
    seekInput?.addEventListener('input', () => {
      if (audio && audio.duration) audio.currentTime = (seekInput.value / 100) * audio.duration;
    });

    let lastNonZeroVol = state.volume || 1;
    const volSlider = document.getElementById('audio-volume');
    const volMuteBtn = document.getElementById('btn-vol-mute');
    volSlider?.addEventListener('input', () => {
      const v = Number(volSlider.value) / 100;
      state.volume = v;
      if (v > 0) lastNonZeroVol = v;
      if (audio) audio.volume = v;
      if (volMuteBtn) volMuteBtn.textContent = v === 0 ? '🔇' : '🔊';
    });
    volMuteBtn?.addEventListener('click', () => {
      if (state.volume > 0) {
        lastNonZeroVol = state.volume;
        state.volume = 0;
      } else {
        state.volume = lastNonZeroVol || 1;
      }
      if (audio) audio.volume = state.volume;
      if (volSlider) volSlider.value = Math.round(state.volume * 100);
      if (volMuteBtn) volMuteBtn.textContent = state.volume === 0 ? '🔇' : '🔊';
    });
  };

  if (hasAudio) {
    let audio = state.audio;
    let triedCorsFallback = false;
    let savingInProgress = false;

    let maxOfflineBarPct = alreadyOffline ? 100 : 0;
    const setOfflineBarForward = (pct) => {
      maxOfflineBarPct = Math.max(maxOfflineBarPct, Math.min(100, Math.round(pct)));
      const bar = document.getElementById('fs-offline-fill');
      if (bar) bar.style.width = `${maxOfflineBarPct}%`;
    };

    const attachAudioHandlers = (el, useAnalyser) => {
      el.onplay = () => {
        if (mySeq !== playerLoadSeq || state.audio !== el) {
          el.pause();
          el.src = '';
          return;
        }
        state.isPlaying = true;
        syncPlayIcons(true);
      };
      el.onpause = () => {
        if (state.audio !== el) return;
        state.isPlaying = false;
        syncPlayIcons(false);
      };
      el.onloadedmetadata = () => updateProgressUI(el, true);
      el.ontimeupdate = () => {
        if (state.audio !== el) return;
        updateProgressUI(el, false);
        // Start background offline save AFTER audio has smoothly played at least 3 seconds
        if (!alreadyOffline && !savingInProgress && !activeDownloads.has(item.audioUrl) && el.currentTime >= 3) {
          const targetUrl = item.audioUrl;
          savingInProgress = true;
          saveAudioOffline(targetUrl, (pct) => {
            if (state.activeTrack?.url !== targetUrl) return;
            setOfflineBarForward(pct);
          }).then((ok) => {
            savingInProgress = false;
            if (ok) {
              alreadyOffline = true;
              if (state.activeTrack?.url === targetUrl) setOfflineBarForward(100);
            }
          });
        }
      };
      el.onended = () => {
        if (state.audio !== el) return;
        if (state.repeatAudio) {
          el.currentTime = 0;
          startPlayback();
        } else if (hasNext) {
          playNextTrack();
        } else {
          state.isPlaying = false;
          syncPlayIcons(false);
        }
      };
      el.onerror = () => {
        if (mySeq !== playerLoadSeq || state.audio !== el) return;
        // If CORS anonymous failed on a redirected external server, switch to a clean fresh Audio element
        if (!triedCorsFallback && useAnalyser && !el.src.startsWith('blob:')) {
          triedCorsFallback = true;
          audioAnalyser = null;
          audioFreqData = null;
          connectedAudioEl = null;
          const fresh = new Audio(item.audioUrl);
          fresh.preload = 'auto';
          fresh.volume = state.volume;
          audio = fresh;
          state.audio = fresh;
          attachAudioHandlers(fresh, false);
          bindUIEvents(fresh, startPlayback);
          if (autoPlayNow) startPlayback();
          return;
        }
        showToast(navigator.onLine ? 'Audio load nahi ho saka.' : 'Offline hain — yeh file pehle save nahi hui.');
        state.isPlaying = false;
        syncPlayIcons(false);
      };
    };

    const startPlayback = () => {
      if (!audio || mySeq !== playerLoadSeq || state.audio !== audio) return;
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const targetAudio = audio;
      targetAudio.play().then(() => {
        if (mySeq !== playerLoadSeq || state.audio !== targetAudio) {
          targetAudio.pause();
          targetAudio.src = '';
          return;
        }
        state.isPlaying = true;
        // Connect real voice-reactive analyser once playback actually starts
        if (targetAudio.crossOrigin === 'anonymous' || targetAudio.src.startsWith('blob:')) {
          connectAudioAnalyser(targetAudio);
        }
        syncPlayIcons(true);
      }).catch(() => {
        if (mySeq === playerLoadSeq) showToast('Play button dabayein.');
      });
    };

    if (!isResumingSameTrack) {
      let srcToPlay = item.audioUrl;
      let nextBlobUrl = null;
      if (alreadyOffline) {
        nextBlobUrl = await getOfflineAudioBlobUrl(item.audioUrl);
        if (mySeq !== playerLoadSeq) {
          if (nextBlobUrl) URL.revokeObjectURL(nextBlobUrl);
          return;
        }
        if (nextBlobUrl) srcToPlay = nextBlobUrl;
      }
      if (mySeq !== playerLoadSeq) {
        if (nextBlobUrl) URL.revokeObjectURL(nextBlobUrl);
        return;
      }
      stopAudio(); // Stop any old audio FIRST, then assign the fresh blobUrl!
      state.audioBlobUrl = nextBlobUrl;
      audio = new Audio();
      audio.preload = 'auto';
      // Only enable CORS anonymous on GitHub Raw (Archive.org redirects stall under CORS anonymous)
      const canTryCors = srcToPlay.startsWith('blob:') || srcToPlay.includes('raw.githubusercontent.com');
      if (canTryCors && !srcToPlay.startsWith('blob:')) {
        audio.crossOrigin = 'anonymous';
      }
      audio.src = srcToPlay;
      audio.volume = state.volume;
      state.audio = audio;
      state.activeTrack = {
        routeName,
        params,
        titleUrdu: item.titleUrdu || item.title,
        subtitle: item.artist || albumLabel,
        url: item.audioUrl
      };
      attachAudioHandlers(audio, canTryCors);
    } else {
      attachAudioHandlers(audio, Boolean(audioAnalyser));
    }

    syncMiniPlayerUI();
    updateMediaSession({
      title: item.titleUrdu || item.title,
      artist: item.artist || albumLabel,
      onPrev: hasPrev ? playPrevTrack : null,
      onNext: hasNext ? playNextTrack : null
    });

    bindUIEvents(audio, startPlayback);
    updateProgressUI(audio, false);

    if (autoPlayNow && !isResumingSameTrack) {
      startPlayback();
    }
  } else {
    bindUIEvents(null, () => {});
  }
}

async function renderQuranAudioPlayer(catId, itemId, autoPlayNow = true) {
  try {
    const data = await getQuranAudioDoc();
    const cat = (data.categories || []).find((c) => c.id === catId);
    const allCatItems = cat?.items || [];
    const clickedItem = allCatItems.find((it) => it.id === itemId);
    if (!clickedItem) throw new Error('Quran Audio item not found');

    const activeGroup = clickedItem.group || 'surah';
    const items = allCatItems.filter((it) => (it.group || 'surah') === activeGroup);
    const currentIdx = items.findIndex((it) => it.id === itemId);

    const tracks = items.map((it) => ({
      id: it.id,
      title: it.title,
      titleUrdu: it.titleUrdu || it.title,
      artist: it.reciter || cat.name,
      duration: it.duration || 'MP3',
      audioUrl: it.audioUrl || '',
      lyrics: ''
    }));

    const albumLabel = `${cat.name} • ${activeGroup === 'para' ? 'Para-wise' : 'Surah-wise'}`;

    const openIndexInstant = (idx, play) => {
      const nextId = items[idx].id;
      const nextParams = { catId, itemId: nextId };
      state.currentView = { name: 'quran-audio-player', params: nextParams };
      // Instant in-memory track switch — ZERO loading spinner, ZERO JSON refetch!
      renderFullScreenAudioPlayer({
        routeName: 'quran-audio-player',
        params: nextParams,
        albumLabel,
        tracks,
        currentIdx: idx,
        autoPlayNow: play,
        onSelectTrack: openIndexInstant
      });
    };

    await renderFullScreenAudioPlayer({
      routeName: 'quran-audio-player',
      params: { catId, itemId },
      albumLabel,
      tracks,
      currentIdx,
      autoPlayNow,
      onSelectTrack: openIndexInstant
    });
  } catch (err) {
    showError(err);
  }
}

// ==================== 3. SELECTED SURAHS ====================
async function renderSelectedSurahs() {
  setHeader('منتخب سورتیں و آیات', 'Selected Surahs', true);
  showLoading();

  try {
    const data = await fetchAppData('selectedSurahs');

    mainEl.innerHTML = `
      <div class="list-stack">
        ${data.items.map((item, idx) => `
          <div class="content-card" data-selected-idx="${idx}" style="cursor:pointer;">
            <div class="content-card-head">
              <div>
                <div class="content-card-title-en">${escapeHtml(item.name)}</div>
                <div class="list-card-sub">
                  <span class="tag-pill">${escapeHtml(item.type)}</span>
                  &nbsp; ${item.ayahCount} Ayat
                  ${item.startAyah ? ` • (آیت ${item.startAyah}${item.endAyah !== item.startAyah ? `-${item.endAyah}` : ''})` : ''}
                </div>
              </div>
              <div class="list-card-arabic" style="font-size:1.45rem;">${escapeHtml(item.nameArabic)}</div>
            </div>
            <div class="urdu-block">
              <span class="urdu-block-label urdu-text">فضیلت:</span>
              <div class="urdu-block-text urdu-text">${escapeHtml(item.fazilat)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    mainEl.querySelectorAll('[data-selected-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const item = data.items[Number(card.dataset.selectedIdx)];
        if (!item) return;
        navigate('quran-reader', {
          mode: 'surah',
          id: Number(item.surahNumber),
          startAyah: item.startAyah ?? null,
          endAyah: item.endAyah ?? null,
          customTitleUrdu: item.nameUrdu,
          customTitleEn: item.name,
          customArabic: item.nameArabic,
          fazilat: item.fazilat
        });
      });
    });
  } catch (err) {
    showError(err);
  }
}

// ==================== 4. KALIMAT (6 KALMAS) ====================
async function renderKalimat() {
  setHeader('چھ کلمے', '6 Kalimat', true);
  showLoading();

  try {
    const data = await fetchAppData('kalimat');

    mainEl.innerHTML = data.items.map((k) => `
      <article class="content-card">
        <div class="content-card-head">
          <div>
            <span class="tag-pill">${escapeHtml(k.number)}</span>
            <div class="content-card-title-en" style="margin-top:4px;">${escapeHtml(k.title)}</div>
          </div>
          <div style="text-align:right;">
            <div class="content-card-title-ur urdu-text">${escapeHtml(k.titleUrdu)}</div>
            <div class="list-card-sub urdu-text" style="line-height:1.5;">${escapeHtml(k.meaning)}</div>
          </div>
        </div>

        <div class="arabic-block arabic-text">${escapeHtml(k.arabic)}</div>

        <div class="urdu-block">
          <span class="urdu-block-label urdu-text">اردو ترجمہ:</span>
          <div class="urdu-block-text urdu-text">${escapeHtml(k.urdu)}</div>
        </div>
      </article>
    `).join('');
  } catch (err) {
    showError(err);
  }
}

// ==================== 5. SALAWAT & FAZILAT (DUROOD PAK) ====================
async function renderDurood() {
  setHeader('درودِ پاک اور فضیلت', 'Salawat & Fazilat', true);
  showLoading();

  try {
    const data = await fetchAppData('durood');

    const bookBanner = `
      <div class="book-card" id="open-barkat-book-from-durood" style="margin-bottom:0.85rem;border:1.5px solid #D4AF37;background:linear-gradient(135deg,#FFFDF7,#F7F3E6);">
        <img class="book-cover-thumb" src="https://archive.org/services/img/barkat-ul-salat" alt="Barkat-ul-Salat" onerror="this.style.display='none'" />
        <div class="book-card-body">
          <div>
            <div class="book-card-title-ur urdu-text">برکاتُ الصَّلٰوۃ (مکمل کتاب)</div>
            <div class="book-card-title-en">Barkat-ul-Salat — Complete Book</div>
            <div class="book-card-sub">Durood Pak jo Kamil ain Mukammal Majmuo • 365 Pages</div>
          </div>
          <div class="book-card-foot">
            <span class="tag-pill" style="background:#064E3B;color:#FFE999;">📖 Mukammal Kitab Parhein →</span>
          </div>
        </div>
      </div>
    `;

    mainEl.innerHTML = bookBanner + data.items.map((d) => `
      <article class="content-card">
        <div class="content-card-head">
          <div>
            <span class="tag-pill urdu-text" style="line-height:1.5;">${escapeHtml(d.tag)}</span>
            <div class="content-card-title-en" style="margin-top:4px;">${escapeHtml(d.title)}</div>
          </div>
          <div class="content-card-title-ur urdu-text">${escapeHtml(d.titleUrdu)}</div>
        </div>

        <div class="arabic-block arabic-text">${escapeHtml(d.arabic)}</div>

        <div class="urdu-block">
          <span class="urdu-block-label urdu-text">فضیلت:</span>
          <div class="urdu-block-text urdu-text">${escapeHtml(d.fazilatUrdu)}</div>
        </div>
      </article>
    `).join('');

    document.getElementById('open-barkat-book-from-durood')?.addEventListener('click', () => {
      navigate('book-reader', { bookId: 'barkat-ul-salat' });
    });
  } catch (err) {
    showError(err);
  }
}

// ==================== 5B. ISLAMIC BOOKS LIBRARY & FULL PAGE READER ====================
const DEFAULT_BOOKS_LIST = [
  {
    id: 'barkat-ul-salat',
    title: 'Barkat-ul-Salat',
    titleUrdu: 'برکاتُ الصَّلٰوۃ',
    subtitle: 'Durood Pak jo Kamil ain Mukammal Majmuo (365 Pages)',
    subtitleUrdu: 'درودِ پاک جو کامل ۽ مکمل مجموعو',
    author: 'Faqir Muhammad Ismail Naqshbandi (Rahmatullah Alaih)',
    language: 'Sindhi / Arabic',
    pages: 365,
    archiveId: 'barkat-ul-salat',
    coverUrl: 'https://archive.org/services/img/barkat-ul-salat',
    pdfUrl: 'https://archive.org/download/barkat-ul-salat/Barkat%20ul%20Salat_text.pdf',
    pdfHdUrl: 'https://archive.org/download/barkat-ul-salat/Barkat%20ul%20Salat.pdf',
    description: 'Durood-e-Pak ka nihayat mashhoor, mustanad aur mukammal majmua (365 safhaat) — rozana wird aur wazaif ke liye.'
  },
  {
    id: 'qisas-ul-anbiya',
    title: 'Qisas-ul-Anbiya',
    titleUrdu: 'قصص الانبیاء',
    subtitle: 'Hazrat Adam (AS) se Hazrat Muhammad ﷺ tak Ambiya-e-Kiram ki Mustanad Tareekh',
    subtitleUrdu: 'حضرت آدم کان وٺي حضرت محمد ﷺ تائين نبين سڳورن جي حياتي',
    author: 'Maulana Abdul Karim Azad Samejo',
    language: 'Sindhi',
    pages: 0,
    archiveId: '',
    coverUrl: 'https://s3.g.s4.mega.io/iilmi5iksupt5qpgq4r5473e76ktn3jwadhws/library-sindhi-sp-2020/covers/69b25f8dc9283.png',
    pdfUrl: 'https://kitaab.sindh.org/%D9%82%D8%B5%D8%B5_%D8%A7%D9%84%D8%A7%D9%86%D8%A8%D9%8A%D8%A7%D8%A1-%D9%85%D9%88%D9%84%D8%A7%D9%86%D8%A7_%D8%B9%D8%A8%D8%AF%D8%A7%D9%84%DA%AA%D8%B1%D9%8A%D9%85_%D8%A2%D8%B2%D8%A7%D8%AF_%D8%B3%D9%85%D9%8A%D8%AC%D9%88-2015-%D8%B5%D8%A7%D9%81.pdf',
    githubPdfUrl: '',
    description: 'Hazrat Adam (AS) se lekar Hazrat Muhammad Mustafa ﷺ tak tamam Ambiya-e-Kiram ki zindagi aur daawat-e-haq ki mustanad tareekh (Sindhi, 2015).'
  }
];

const BOOK_PROGRESS_KEY = 'noor_book_progress_v1';

function getBookProgressMap() {
  try { return JSON.parse(localStorage.getItem(BOOK_PROGRESS_KEY) || '{}'); } catch { return {}; }
}

function saveBookProgress(bookId, patch) {
  try {
    const map = getBookProgressMap();
    map[bookId] = { ...(map[bookId] || {}), ...patch };
    localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(map));
  } catch {}
}

async function getBooksList() {
  try {
    const doc = await fetchAppData('books');
    if (doc && Array.isArray(doc.books) && doc.books.length) return doc.books;
  } catch {}
  return DEFAULT_BOOKS_LIST;
}

async function renderBooksHome() {
  setHeader('اسلامی کتب', 'Islamic Books', true);
  showLoading();

  const books = await getBooksList();
  const progMap = getBookProgressMap();

  mainEl.innerHTML = `
    <div class="section-label">
      <span class="section-label-en">Complete Islamic Books</span>
      <span class="section-label-ur urdu-text">مکمل اسلامی کتب</span>
    </div>
    <div class="list-stack">
      ${books.map((b) => {
        const prog = progMap[b.id] || {};
        const lastPage = prog.page || 1;
        const bmCount = Array.isArray(prog.bookmarks) ? prog.bookmarks.length : 0;
        const cover = b.coverUrl || (b.archiveId ? `https://archive.org/services/img/${encodeURIComponent(b.archiveId)}` : './assets/icon.svg');
        return `
          <article class="book-card" data-open-book="${escapeHtml(b.id)}">
            <img class="book-cover-thumb" src="${escapeHtml(cover)}" alt="${escapeHtml(b.title)}" onerror="this.src='./assets/icon.svg'" />
            <div class="book-card-body">
              <div>
                <div class="book-card-title-ur urdu-text">${escapeHtml(b.titleUrdu || b.title)}</div>
                <div class="book-card-title-en">${escapeHtml(b.title)}</div>
                ${b.author ? `<div class="book-card-sub">${escapeHtml(b.author)}</div>` : ''}
                ${b.subtitle ? `<div class="book-card-sub" style="margin-top:2px;">${escapeHtml(b.subtitle)}</div>` : ''}
              </div>
              <div class="book-card-foot">
                <span class="tag-pill">${b.pages ? `${b.pages} Pages` : 'PDF Book'}</span>
                ${b.language ? `<span class="tag-pill">${escapeHtml(b.language)}</span>` : ''}
                ${lastPage > 1 ? `<span class="offline-pill">📖 Page ${lastPage}</span>` : ''}
                ${bmCount > 0 ? `<span class="tag-pill">★ ${bmCount}</span>` : ''}
              </div>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;

  mainEl.querySelectorAll('[data-open-book]').forEach((card) => {
    card.addEventListener('click', () => {
      navigate('book-reader', { bookId: card.dataset.openBook });
    });
  });
}

const BOOKS_CACHE_NAME = 'noor-offline-books-v1';
let pdfJsLoadPromise = null;

function ensurePdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsLoadPromise) return pdfJsLoadPromise;
  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    sc.onload = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } else {
        reject(new Error('PDF viewer load nahi ho saka'));
      }
    };
    sc.onerror = () => reject(new Error('PDF viewer load karne ke liye internet zaroori hai'));
    document.head.appendChild(sc);
  });
  return pdfJsLoadPromise;
}

async function fetchPdfBytesWithOfflineCache(url, onStatus) {
  if ('caches' in window) {
    try {
      const cache = await caches.open(BOOKS_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        if (onStatus) onStatus('📖 Offline saved book khul rahi hai...');
        return await cached.arrayBuffer();
      }
    } catch {}
  }
  if (onStatus) onStatus('☁ Kitab download ho rahi hai (ek baar offline save hogi)...');
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`PDF download failed (HTTP ${res.status})`);
  const buf = await res.arrayBuffer();
  if ('caches' in window) {
    try {
      const cache = await caches.open(BOOKS_CACHE_NAME);
      await cache.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/pdf' } }));
    } catch {}
  }
  return buf;
}

async function renderBookReader(bookId) {
  const books = await getBooksList();
  const book = books.find((b) => b.id === bookId) || books[0];
  if (!book) {
    showError(new Error('Book not found'));
    return;
  }

  setHeader(book.titleUrdu || book.title, book.title, true);

  const ghPdfUrl = (book.githubPdfUrl || (book.pdfUrl && book.pdfUrl.includes('raw.githubusercontent.com') ? book.pdfUrl : '')).trim();
  const usePdfMode = Boolean(ghPdfUrl);
  let totalPages = Math.max(1, Number(book.pages) || 365);
  const prog = getBookProgressMap()[book.id] || {};
  let currentPage = Math.min(totalPages, Math.max(1, Number(prog.page) || 1));
  let bookmarks = Array.isArray(prog.bookmarks) ? [...prog.bookmarks] : [];
  let zoomLevel = 1; // 1 | 1.35 | 1.75
  let tone = prog.tone || 'light'; // 'light' | 'sepia' | 'night'
  let pdfDoc = null;
  let pdfRenderTask = null;

  const getPageImgUrl = (pageNum, highRes = false) => {
    const idx = Math.max(0, pageNum - 1);
    const width = highRes ? 1200 : 800;
    if (book.archiveId) {
      return `https://archive.org/download/${encodeURIComponent(book.archiveId)}/page/n${idx}_w${width}.jpg`;
    }
    return '';
  };

  // Preload next 2 pages silently so page turns feel instant (Archive image mode)
  const preloadPages = (fromPage) => {
    if (usePdfMode || !book.archiveId) return;
    [fromPage + 1, fromPage + 2].forEach((p) => {
      if (p <= totalPages) {
        const im = new Image();
        im.src = getPageImgUrl(p, false);
      }
    });
  };

  const renderPageShell = () => {
    const isBm = bookmarks.includes(currentPage);
    const downloadHref = ghPdfUrl || book.pdfUrl || '';
    mainEl.innerHTML = `
      <div class="book-reader-toolbar">
        <div class="book-page-jump">
          <span>Page</span>
          <input type="number" id="book-jump-input" min="1" max="${totalPages}" value="${currentPage}" />
          <span id="book-total-lbl">/ ${totalPages}</span>
          <button id="book-jump-btn" class="tool-btn" style="padding:0.25rem 0.5rem;">Go</button>
        </div>
        <div class="book-reader-tools">
          <button id="book-bm-btn" class="tool-btn ${isBm ? 'active' : ''}" title="Bookmark Page">${isBm ? '★ Saved' : '☆ Mark'}</button>
          <button id="book-zoom-btn" class="tool-btn" title="Zoom">${Math.round(zoomLevel * 100)}%</button>
          <button id="book-tone-btn" class="tool-btn" title="Reading Mode">${tone === 'night' ? '🌙 Night' : (tone === 'sepia' ? '📜 Sepia' : '☀️ Light')}</button>
          ${downloadHref ? `<button id="book-pdf-btn" class="tool-btn" title="Download Complete PDF">⬇ PDF</button>` : ''}
        </div>
      </div>

      ${(usePdfMode || book.archiveId) ? `
        <div class="book-page-stage ${tone === 'sepia' ? 'tone-sepia' : (tone === 'night' ? 'tone-night' : '')}" id="book-stage">
          <div class="book-page-loader" id="book-loader">
            <span>📖 Page ${currentPage} load ho raha hai...</span>
          </div>
          ${usePdfMode
            ? `<canvas id="book-pdf-canvas" class="book-page-img" style="width:${Math.round(zoomLevel * 100)}%;max-width:none;"></canvas>`
            : `<img id="book-page-img" class="book-page-img" alt="Page ${currentPage}" style="width:${Math.round(zoomLevel * 100)}%;max-width:none;" />`
          }
        </div>

        <div class="book-nav-bar">
          <button id="book-prev-btn" class="book-nav-btn" ${currentPage <= 1 ? 'disabled' : ''}>‹ Prev</button>
          <input id="book-slider" class="book-slider" type="range" min="1" max="${totalPages}" value="${currentPage}" />
          <button id="book-next-btn" class="book-nav-btn" ${currentPage >= totalPages ? 'disabled' : ''}>Next ›</button>
        </div>

        <div class="book-bookmarks-bar" id="book-bm-bar"></div>
      ` : `
        <div class="book-page-stage" style="padding:0;min-height:70vh;overflow:hidden;">
          <iframe
            src="https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(downloadHref)}"
            style="width:100%;height:70vh;border:0;border-radius:12px;background:#FFF;"
            title="${escapeHtml(book.title)}"
          ></iframe>
        </div>
        <div style="margin-top:0.65rem;text-align:center;">
          <a class="pin-submit-btn" href="${escapeHtml(downloadHref || '#')}" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none;width:100%;">⬇ Download Complete PDF</a>
        </div>
      `}
    `;

    const imgEl = document.getElementById('book-page-img');
    const canvasEl = document.getElementById('book-pdf-canvas');
    const loaderEl = document.getElementById('book-loader');
    const stageEl = document.getElementById('book-stage');
    const sliderEl = document.getElementById('book-slider');
    const jumpInput = document.getElementById('book-jump-input');
    const totalLbl = document.getElementById('book-total-lbl');
    const prevBtn = document.getElementById('book-prev-btn');
    const nextBtn = document.getElementById('book-next-btn');
    const bmBtn = document.getElementById('book-bm-btn');
    const bmBar = document.getElementById('book-bm-bar');

    const drawBookmarks = () => {
      if (!bmBar) return;
      if (!bookmarks.length) {
        bmBar.innerHTML = `<span style="font-size:0.72rem;color:#5E736A;">Tip: Swipe ya Next/Prev se safha paltein • ☆ Mark dabakar page bookmark karein</span>`;
        return;
      }
      const sorted = [...bookmarks].sort((a, b) => a - b);
      bmBar.innerHTML = `<span style="font-size:0.74rem;font-weight:700;color:#064E3B;">Bookmarks:</span>` +
        sorted.map((p) => `<button class="book-bm-chip ${p === currentPage ? 'active' : ''}" data-bm-page="${p}">★ p.${p}</button>`).join('');
      bmBar.querySelectorAll('[data-bm-page]').forEach((chip) => {
        chip.addEventListener('click', () => loadPage(Number(chip.dataset.bmPage)));
      });
    };

    const loadPage = async (pageNum) => {
      currentPage = Math.min(totalPages, Math.max(1, Number(pageNum) || 1));
      saveBookProgress(book.id, { page: currentPage, bookmarks, tone });

      if (jumpInput) jumpInput.value = String(currentPage);
      if (sliderEl) sliderEl.value = String(currentPage);
      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

      if (bmBtn) {
        const saved = bookmarks.includes(currentPage);
        bmBtn.classList.toggle('active', saved);
        bmBtn.textContent = saved ? '★ Saved' : '☆ Mark';
      }
      drawBookmarks();

      if (!loaderEl) return;

      // ===== MODE A: GITHUB HOSTED PDF (PERMANENT + OFFLINE READY) =====
      if (usePdfMode && canvasEl) {
        loaderEl.style.display = 'flex';
        try {
          if (!pdfDoc) {
            loaderEl.innerHTML = `<span>📖 Book reader tayyar ho raha hai...</span>`;
            const pdfjs = await ensurePdfJs();
            const pdfBytes = await fetchPdfBytesWithOfflineCache(ghPdfUrl, (msg) => {
              loaderEl.innerHTML = `<span>${escapeHtml(msg)}</span>`;
            });
            pdfDoc = await pdfjs.getDocument({ data: pdfBytes }).promise;
            totalPages = pdfDoc.numPages || totalPages;
            if (jumpInput) jumpInput.max = String(totalPages);
            if (sliderEl) sliderEl.max = String(totalPages);
            if (totalLbl) totalLbl.textContent = `/ ${totalPages}`;
            if (currentPage > totalPages) currentPage = totalPages;
          }
          loaderEl.innerHTML = `<span>📖 Page ${currentPage} / ${totalPages} load ho raha hai...</span>`;
          if (pdfRenderTask) {
            try { pdfRenderTask.cancel(); } catch {}
          }
          const page = await pdfDoc.getPage(currentPage);
          const scale = (zoomLevel > 1 ? 2.2 : 1.65);
          const viewport = page.getViewport({ scale });
          const ctx = canvasEl.getContext('2d');
          canvasEl.width = viewport.width;
          canvasEl.height = viewport.height;
          canvasEl.style.width = `${Math.round(zoomLevel * 100)}%`;
          pdfRenderTask = page.render({ canvasContext: ctx, viewport });
          await pdfRenderTask.promise;
          loaderEl.style.display = 'none';
          if (stageEl) stageEl.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        } catch (err) {
          if (err?.name === 'RenderingCancelledException') return;
          loaderEl.style.display = 'flex';
          loaderEl.innerHTML = `
            <span>Page load nahi ho saka: ${escapeHtml(err?.message || 'Internet check karein')}</span>
            <button id="book-retry-btn" class="tool-btn active" style="margin-top:0.3rem;">↻ Retry</button>
          `;
          document.getElementById('book-retry-btn')?.addEventListener('click', () => loadPage(currentPage));
        }
        return;
      }

      // ===== MODE B: ARCHIVE.ORG PAGE IMAGES =====
      if (!imgEl) return;
      loaderEl.style.display = 'flex';
      loaderEl.innerHTML = `<span>📖 Page ${currentPage} / ${totalPages} load ho raha hai...</span>`;
      imgEl.style.opacity = '0.25';

      const url = getPageImgUrl(currentPage, zoomLevel > 1);
      imgEl.onload = () => {
        loaderEl.style.display = 'none';
        imgEl.style.opacity = '1';
        if (stageEl) stageEl.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        preloadPages(currentPage);
      };
      imgEl.onerror = () => {
        loaderEl.style.display = 'flex';
        loaderEl.innerHTML = `
          <span>Page ${currentPage} load nahi ho saka (Internet check karein)</span>
          <button id="book-retry-btn" class="tool-btn active" style="margin-top:0.3rem;">↻ Retry</button>
        `;
        document.getElementById('book-retry-btn')?.addEventListener('click', () => loadPage(currentPage));
      };
      imgEl.src = url;
    };

    prevBtn?.addEventListener('click', () => loadPage(currentPage - 1));
    nextBtn?.addEventListener('click', () => loadPage(currentPage + 1));

    sliderEl?.addEventListener('input', () => {
      if (jumpInput) jumpInput.value = sliderEl.value;
    });
    sliderEl?.addEventListener('change', () => loadPage(Number(sliderEl.value)));

    document.getElementById('book-jump-btn')?.addEventListener('click', () => {
      loadPage(Number(jumpInput?.value || currentPage));
    });
    jumpInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadPage(Number(jumpInput.value));
    });

    bmBtn?.addEventListener('click', () => {
      if (bookmarks.includes(currentPage)) {
        bookmarks = bookmarks.filter((p) => p !== currentPage);
        showToast(`Page ${currentPage} bookmark hata diya gaya.`);
      } else {
        bookmarks.push(currentPage);
        showToast(`★ Page ${currentPage} bookmark ho gaya!`);
      }
      saveBookProgress(book.id, { page: currentPage, bookmarks, tone });
      bmBtn.classList.toggle('active', bookmarks.includes(currentPage));
      bmBtn.textContent = bookmarks.includes(currentPage) ? '★ Saved' : '☆ Mark';
      drawBookmarks();
    });

    document.getElementById('book-zoom-btn')?.addEventListener('click', (e) => {
      zoomLevel = zoomLevel === 1 ? 1.35 : (zoomLevel === 1.35 ? 1.75 : 1);
      e.currentTarget.textContent = `${Math.round(zoomLevel * 100)}%`;
      if (usePdfMode && canvasEl) {
        canvasEl.style.width = `${Math.round(zoomLevel * 100)}%`;
        loadPage(currentPage);
      } else if (imgEl) {
        imgEl.style.width = `${Math.round(zoomLevel * 100)}%`;
        if (zoomLevel > 1) imgEl.src = getPageImgUrl(currentPage, true);
      }
    });

    document.getElementById('book-tone-btn')?.addEventListener('click', (e) => {
      tone = tone === 'light' ? 'sepia' : (tone === 'sepia' ? 'night' : 'light');
      saveBookProgress(book.id, { page: currentPage, bookmarks, tone });
      e.currentTarget.textContent = tone === 'night' ? '🌙 Night' : (tone === 'sepia' ? '📜 Sepia' : '☀️ Light');
      if (stageEl) {
        stageEl.classList.toggle('tone-sepia', tone === 'sepia');
        stageEl.classList.toggle('tone-night', tone === 'night');
      }
    });

    document.getElementById('book-pdf-btn')?.addEventListener('click', () => {
      showToast('⬇ Mukammal PDF download shuru ho rahi hai...');
      window.open(downloadHref, '_blank', 'noopener');
    });

    // Touch swipe support (only when not zoomed in so panning still works!)
    let touchStartX = 0;
    let touchStartY = 0;
    stageEl?.addEventListener('touchstart', (e) => {
      if (zoomLevel > 1 || e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    stageEl?.addEventListener('touchend', (e) => {
      if (zoomLevel > 1 || !touchStartX) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      touchStartX = 0;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        // Urdu/Sindhi RTL book: swipe right -> next page, swipe left -> prev page
        if (dx > 0) loadPage(currentPage + 1);
        else loadPage(currentPage - 1);
      }
    }, { passive: true });

    loadPage(currentPage);
  };

  renderPageShell();
}

// ==================== 5C. SAHIH AL-BUKHARI (100 HADITHS — SEARCHABLE + GITHUB LIVE) ====================
async function renderHadith() {
  setHeader('صحیح بخاری', 'Sahih al-Bukhari (100 Hadiths)', true);
  showLoading();

  let items = SELECTED_HADITHS;
  try {
    const doc = await fetchAppData('hadith');
    if (doc && Array.isArray(doc.items) && doc.items.length) {
      items = doc.items;
    }
  } catch {
    // Fallback directly to bundled local 100 Sahih Bukhari Hadiths if GitHub hasn't been synced yet!
    try {
      const locRes = await fetch('./data/hadith.json');
      if (locRes.ok) {
        const locDoc = await locRes.json();
        if (locDoc && Array.isArray(locDoc.items) && locDoc.items.length) {
          items = locDoc.items;
        }
      }
    } catch {}
  }

  let searchQ = '';
  let shownCount = 20;
  let langMode = state.hadithLangMode || 'both'; // 'both' | 'arabic' | 'urdu'

  const draw = () => {
    state.hadithLangMode = langMode;
    const lq = searchQ.trim().toLowerCase();
    const filtered = items.filter((h) =>
      !lq ||
      String(h.num || '').includes(lq) ||
      (h.ref || '').toLowerCase().includes(lq) ||
      (h.title || '').toLowerCase().includes(lq) ||
      (h.titleUrdu || '').includes(searchQ.trim()) ||
      (h.arabic || '').includes(searchQ.trim()) ||
      (h.urdu || '').includes(searchQ.trim())
    );
    const slice = filtered.slice(0, shownCount);

    mainEl.innerHTML = `
      <div class="segmented-tabs" style="grid-template-columns:repeat(3,1fr);margin-bottom:0.65rem;gap:0.3rem;">
        <button class="tab-btn ${langMode === 'both' ? 'active' : ''}" data-had-lang="both" style="padding:0.45rem 0.25rem;">
          <span style="font-size:0.75rem;">Arabic + Urdu</span>
          <span class="urdu-sub" style="font-size:0.74rem;">عربی + اردو</span>
        </button>
        <button class="tab-btn ${langMode === 'arabic' ? 'active' : ''}" data-had-lang="arabic" style="padding:0.45rem 0.25rem;">
          <span style="font-size:0.75rem;">Arabic Only</span>
          <span class="urdu-sub" style="font-size:0.74rem;">صرف عربی</span>
        </button>
        <button class="tab-btn ${langMode === 'urdu' ? 'active' : ''}" data-had-lang="urdu" style="padding:0.45rem 0.25rem;">
          <span style="font-size:0.75rem;">Urdu Only</span>
          <span class="urdu-sub" style="font-size:0.74rem;">صرف اردو</span>
        </button>
      </div>

      <div class="search-box" style="margin-bottom:0.65rem;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input type="text" id="hadith-search" value="${escapeHtml(searchQ)}" placeholder="Search Sahih Bukhari (e.g. 1, 25, یا اردو لفظ)..." />
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;color:#5E736A;margin-bottom:0.65rem;padding:0 0.2rem;">
        <span>Total: <strong>${filtered.length}</strong> Sahih Bukhari Hadiths</span>
        <span class="urdu-text" style="color:#064E3B;font-weight:700;">صحیح بخاری شریف</span>
      </div>
      <div id="hadith-list-wrap">
        ${slice.map((h) => `
          <article class="content-card">
            <div class="content-card-head" style="align-items:center;">
              <span class="tag-pill" style="white-space:nowrap;">Sahih Bukhari #${escapeHtml(h.num)}</span>
              <div class="content-card-title-ur urdu-text" style="white-space:nowrap;font-size:0.95rem;">${escapeHtml(h.ref || `صحیح بخاری: ${h.num}`)}</div>
            </div>
            ${langMode !== 'urdu' ? `<div class="arabic-block arabic-text">${escapeHtml(h.arabic)}</div>` : ''}
            ${langMode !== 'arabic' ? `
              <div class="urdu-block">
                <span class="urdu-block-label urdu-text">اردو ترجمہ:</span>
                <div class="urdu-block-text urdu-text">${escapeHtml(h.urdu)}</div>
              </div>
            ` : ''}
          </article>
        `).join('') || `<div class="info-notice">Koi Hadith nahi mili.</div>`}
      </div>
      ${filtered.length > shownCount ? `
        <button id="btn-hadith-more" class="pin-submit-btn" style="margin-top:0.5rem;">
          ↓ Load More Hadiths (${filtered.length - shownCount} baqi)
        </button>
      ` : ''}
    `;

    mainEl.querySelectorAll('[data-had-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        langMode = btn.dataset.hadLang;
        draw();
      });
    });

    const sInput = document.getElementById('hadith-search');
    if (sInput) {
      if (searchQ) {
        sInput.focus();
        sInput.setSelectionRange(sInput.value.length, sInput.value.length);
      }
      sInput.addEventListener('input', (e) => {
        searchQ = e.target.value;
        shownCount = 20;
        draw();
      });
    }
    document.getElementById('btn-hadith-more')?.addEventListener('click', () => {
      shownCount += 25;
      draw();
    });
  };

  draw();
}

// ==================== 6. NAAT SHARIF (RECITERS -> NAATS -> PLAYER + LYRICS) ====================
async function renderNaatReciters() {
  setHeader('نعتِ شریف', 'Naat Khawan', true);
  showLoading();

  try {
    const data = await fetchAppData('naats');

    mainEl.innerHTML = `
      <div class="section-label">
        <span class="section-label-en">Select Naat Khawan</span>
        <span class="section-label-ur urdu-text">نعت خواں منتخب کریں</span>
      </div>
      <div class="list-stack">
        ${data.reciters.map((r, idx) => `
          <div class="list-card pro-audio-card" data-reciter="${escapeHtml(r.id)}">
            <div class="number-medallion">${idx + 1}</div>
            <div class="pro-card-content">
              <div class="pro-card-ur urdu-text">${escapeHtml(r.nameUrdu)}</div>
              <div class="pro-card-en">${escapeHtml(r.name)}</div>
              <div class="pro-card-meta">
                <span class="tag-pill">${r.naats.length} Naats</span>
                ${r.subtitle ? `<span class="urdu-text" style="font-size:0.8rem;line-height:1.5;">${escapeHtml(r.subtitle)}</span>` : ''}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    mainEl.querySelectorAll('[data-reciter]').forEach((el) => {
      el.addEventListener('click', () => navigate('naat-list', { reciterId: el.dataset.reciter }));
    });
  } catch (err) {
    showError(err);
  }
}

async function renderNaatList(reciterId) {
  showLoading();
  try {
    const data = await fetchAppData('naats');
    const reciter = data.reciters.find((r) => r.id === reciterId);
    if (!reciter) throw new Error('Naat Khawan not found');

    setHeader(reciter.nameUrdu, reciter.name, true);

    const savedSet = await getSavedAudioUrlSet();
    const savedFlags = reciter.naats.map((n) => Boolean(n.audioUrl && savedSet.has(n.audioUrl)));

    mainEl.innerHTML = `
      <div class="list-stack">
        ${reciter.naats.map((n, idx) => {
          const isSaved = savedFlags[idx];
          const dlPct = activeDownloads.has(n.audioUrl) ? activeDownloads.get(n.audioUrl) : null;
          const btnCls = dlPct !== null ? 'downloading' : (isSaved ? 'saved' : '');
          return `
          <div class="list-card pro-audio-card" data-naat="${escapeHtml(n.id)}">
            ${n.audioUrl ? `
              <button class="dl-action-btn ${btnCls}" data-dl-url="${escapeHtml(n.audioUrl)}" title="${isSaved ? 'Offline Ready' : 'Download for Offline'}">
                ${renderDownloadIconInner(isSaved, dlPct)}
              </button>
            ` : `<div class="number-medallion">♪</div>`}
            <div class="pro-card-content">
              <div class="pro-card-ur urdu-text">${escapeHtml(n.titleUrdu)}</div>
              <div class="pro-card-en">${escapeHtml(n.title)}</div>
              <div class="pro-card-meta">
                <span class="tag-pill">${escapeHtml(n.duration || 'Audio + Lyrics')}</span>
                ${isSaved ? '<span class="offline-pill">✓ Offline Ready</span>' : ''}
              </div>
            </div>
          </div>
        `;
        }).join('')}
      </div>
    `;

    mainEl.querySelectorAll('[data-dl-url]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const url = btn.dataset.dlUrl;
        if (!url || btn.classList.contains('saved')) {
          if (btn.classList.contains('saved')) showToast('Yeh Naat pehle se offline saved hai ✓');
          return;
        }
        triggerBackgroundDownload(url, btn, () => renderNaatList(reciterId));
      });
    });

    mainEl.querySelectorAll('[data-naat]').forEach((el) => {
      el.addEventListener('click', () => {
        navigate('naat-detail', { reciterId, naatId: el.dataset.naat });
      });
    });
  } catch (err) {
    showError(err);
  }
}

async function renderNaatDetail(reciterId, naatId, autoPlayNow = true) {
  try {
    const data = await fetchAppData('naats');
    const reciter = data.reciters.find((r) => r.id === reciterId);
    const naats = reciter?.naats || [];
    const currentIdx = naats.findIndex((n) => n.id === naatId);
    if (currentIdx < 0) throw new Error('Naat not found');

    const tracks = naats.map((n) => ({
      id: n.id,
      title: n.title,
      titleUrdu: n.titleUrdu || n.title,
      artist: reciter.name,
      duration: n.duration || '05:00',
      audioUrl: n.audioUrl || '',
      lyrics: n.lyrics || ''
    }));

    const openIndexInstant = (idx, play) => {
      const nextId = naats[idx].id;
      const nextParams = { reciterId, naatId: nextId };
      state.currentView = { name: 'naat-detail', params: nextParams };
      // Instant in-memory track switch — ZERO loading spinner, ZERO JSON refetch!
      renderFullScreenAudioPlayer({
        routeName: 'naat-detail',
        params: nextParams,
        albumLabel: reciter.name,
        tracks,
        currentIdx: idx,
        autoPlayNow: play,
        onSelectTrack: openIndexInstant
      });
    };

    await renderFullScreenAudioPlayer({
      routeName: 'naat-detail',
      params: { reciterId, naatId },
      albumLabel: reciter.name,
      tracks,
      currentIdx,
      autoPlayNow,
      onSelectTrack: openIndexInstant
    });
  } catch (err) {
    showError(err);
  }
}

// ==================== PRAYER NOTIFICATIONS HELPER (5 MIN BEFORE NAMAZ — WORKS IN BACKGROUND ON APK) ====================
const NOTIF_PREF_KEY = 'noor_prayer_notif_enabled_v1';

function isPrayerNotifEnabled() {
  try {
    const v = localStorage.getItem(NOTIF_PREF_KEY);
    return v === null ? true : v === '1';
  } catch { return true; }
}

function setPrayerNotifEnabled(on) {
  try { localStorage.setItem(NOTIF_PREF_KEY, on ? '1' : '0'); } catch {}
}

function getEffectiveAzanTimings(hm, cityTimings) {
  const to24 = (s, fb, defaultPeriod) => {
    const mins = parse12hToMinutes(s, defaultPeriod);
    if (mins < 0) return fb;
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  };
  return {
    Fajr: hm?.azanFajr ? to24(hm.azanFajr, cityTimings.Fajr, 'AM') : cityTimings.Fajr,
    Dhuhr: hm?.azanZuhar ? to24(hm.azanZuhar, cityTimings.Dhuhr, 'PM') : cityTimings.Dhuhr,
    Asr: hm?.azanAsr ? to24(hm.azanAsr, cityTimings.Asr, 'PM') : cityTimings.Asr,
    Maghrib: hm?.azanMaghrib ? to24(hm.azanMaghrib, cityTimings.Maghrib, 'PM') : cityTimings.Maghrib,
    Isha: hm?.azanIsha ? to24(hm.azanIsha, cityTimings.Isha, 'PM') : cityTimings.Isha
  };
}

function syncNativePrayerAlarms() {
  if (!window.AndroidBridge) return;
  if (!isPrayerNotifEnabled()) {
    try { window.AndroidBridge.cancelPrayerAlarms(); } catch {}
    return;
  }
  const hm = getHomeMasjid() || adminDefaultMasjidObj;
  const pData = getCachedPrayerData();
  const azanTimings = getEffectiveAzanTimings(hm, pData.timings);
  const jamaatTimings = hm ? getMasjidTimingsAs24h(hm) : pData.timings;
  const placeName = hm ? hm.name : (pData.city || 'Your City');
  const azanAlert = liveCompanionDoc?.notifAzan !== false;
  const minBefore = typeof liveCompanionDoc?.notifBeforeMin === 'number' ? liveCompanionDoc.notifBeforeMin : 5;
  const atTimeAlert = liveCompanionDoc?.notifAtTime !== false;

  const payload = {
    place: placeName,
    azanAlert,
    minutesBefore: minBefore,
    atTimeAlert,
    prayers: [
      { name: 'Fajr', time24: jamaatTimings.Fajr, time12: hm?.fajr || format12Hour(jamaatTimings.Fajr), azan24: azanTimings.Fajr, azan12: hm?.azanFajr || format12Hour(azanTimings.Fajr) },
      { name: 'Dhuhr', time24: jamaatTimings.Dhuhr, time12: hm?.zuhar || format12Hour(jamaatTimings.Dhuhr), azan24: azanTimings.Dhuhr, azan12: hm?.azanZuhar || format12Hour(azanTimings.Dhuhr) },
      { name: 'Asr', time24: jamaatTimings.Asr, time12: hm?.asr || format12Hour(jamaatTimings.Asr), azan24: azanTimings.Asr, azan12: hm?.azanAsr || format12Hour(azanTimings.Asr) },
      { name: 'Maghrib', time24: jamaatTimings.Maghrib, time12: hm?.maghrib || format12Hour(jamaatTimings.Maghrib), azan24: azanTimings.Maghrib, azan12: hm?.azanMaghrib || format12Hour(azanTimings.Maghrib) },
      { name: 'Isha', time24: jamaatTimings.Isha, time12: hm?.isha || format12Hour(jamaatTimings.Isha), azan24: azanTimings.Isha, azan12: hm?.azanIsha || format12Hour(azanTimings.Isha) }
    ]
  };
  try {
    window.AndroidBridge.schedulePrayerAlarms(JSON.stringify(payload));
  } catch {}
}

// ==================== 7. PROFESSIONAL SETTINGS & APP INFO SCREEN ====================
function compareAppVersions(vNew, vCur) {
  const a = String(vNew || '1.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(vCur || '1.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getInstalledAppVersion() {
  const baseVer = APP_CONFIG.appVersion || '1.0.2';
  try {
    const otaVer = window.AndroidBridge?.getOtaVersion ? String(window.AndroidBridge.getOtaVersion() || '').trim() : '';
    if (otaVer && compareAppVersions(otaVer, baseVer) > 0) return otaVer;
  } catch {}
  return baseVer;
}

function getDefaultOtaBaseUrl() {
  return APP_CONFIG.GITHUB_RAW_BASE_URL.replace(/\/data\/?$/i, '') + '/app-update';
}

async function performAppUpdate(apkUrl, latestVer, btnEl = null) {
  // 1. Native In-App Live OTA Update (ZERO APK Reinstall!)
  if (window.AndroidBridge?.downloadOtaUpdate && !apkUrl) {
    const otaBase = (liveCompanionDoc?.otaBaseUrl || getDefaultOtaBaseUrl()).trim();
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⬇ Updating App... 0%';
    }
    showToast('⬇ In-app update shuru ho gayi (APK install ki zaroorat nahi)...');

    window.__onOtaProgress = (pct) => {
      if (btnEl) btnEl.textContent = `⬇ Updating App... ${pct}%`;
    };
    window.__onOtaUpdateResult = async (ok, info) => {
      if (ok) {
        if (btnEl) btnEl.textContent = `✓ Updated to v${info || latestVer}! Reloading...`;
        showToast(`🎉 App v${info || latestVer} par update ho gayi! Reload ho rahi hai...`, 3500);
        // Clear stale Service Worker shell caches (keep offline audio & books 100% safe!) so new OTA files load immediately!
        try {
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
          }
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(
              keys
                .filter((k) => k !== 'noor-offline-audio-v1' && k !== 'noor-offline-books-v1' && k !== 'noor-offline-data-v1')
                .map((k) => caches.delete(k))
            );
          }
        } catch {}
        setTimeout(() => window.location.reload(true), 450);
      } else {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.textContent = `⬇ Update Now (v${latestVer})`;
        }
        showToast(`Update fail ho gayi: ${info || 'Internet check karein'}`, 4500);
      }
    };

    try {
      window.AndroidBridge.downloadOtaUpdate(otaBase, latestVer || '');
    } catch {
      if (btnEl) btnEl.disabled = false;
      showToast('Update start nahi ho saki.');
    }
    return;
  }

  // 2. Explicit APK Download URL (only when Admin provided a full APK link)
  if (apkUrl) {
    showToast('⬇ Naya APK update download ho raha hai...');
    window.open(apkUrl, '_blank', 'noopener');
    return;
  }

  // 3. Web / PWA Cache Refresh
  showToast('↻ App update ho rahi hai...');
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== 'noor-offline-audio-v1' && k !== 'noor-offline-books-v1')
          .map((k) => caches.delete(k))
      );
    }
  } catch {}
  setTimeout(() => window.location.reload(), 500);
}

async function renderSettings() {
  setHeader('ترتیبات و معلومات', 'Settings & App Info', true);
  const s = await getOfflineSummary();
  const isOnline = navigator.onLine;
  const notifOn = isPrayerNotifEnabled();
  const curPrefs = getPrayerPrefs(liveCompanionDoc?.defaultCity || 'Shikarpur');
  const activeMas = getHomeMasjid() || adminDefaultMasjidObj;

  const currentVer = getInstalledAppVersion();
  const latestVer = String(liveCompanionDoc?.latestVersion || currentVer).replace(/^v/i, '');
  const apkDownloadUrl = (liveCompanionDoc?.apkDownloadUrl || '').trim();
  const updateNotes = (liveCompanionDoc?.updateNotes || '').trim();
  const hasUpdate = compareAppVersions(latestVer, currentVer) > 0;

  mainEl.innerHTML = `
    <section class="settings-hero">
      <img src="./assets/icon.svg" alt="Noor-e-Islam Logo" class="settings-app-logo" />
      <div class="settings-app-name-ur urdu-text">${escapeHtml(APP_CONFIG.appNameUrdu)}</div>
      <div class="settings-app-name-en">${escapeHtml(APP_CONFIG.appName)}</div>
      <div class="settings-app-ver">Version ${escapeHtml(currentVer)} • Islamic Mobile App</div>
    </section>

    <section class="settings-card">
      <div class="settings-card-title">
        <span>🔔 Prayer Notifications &amp; Location</span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Namaz Alert (5 Min Before)</span>
        <button id="btn-set-notif" class="tool-btn ${notifOn ? 'active' : ''}">${notifOn ? 'ON ✓' : 'OFF'}</button>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Active Alert Source</span>
        <span class="settings-stat-val">${escapeHtml(activeMas ? activeMas.name : curPrefs.city)}</span>
      </div>
      ${window.AndroidBridge?.getServiceStatus ? `
        <div class="settings-stat-row">
          <span class="settings-stat-label">Background Monitor</span>
          <span class="settings-stat-val" style="font-size:0.74rem;color:#047857;">${escapeHtml(window.AndroidBridge.getServiceStatus())}</span>
        </div>
      ` : ''}
      <div class="settings-btn-group">
        <button id="btn-set-test-notif" class="tool-btn" style="padding:0.55rem;width:100%;">🕌 Test Azan &amp; Notification (Now)</button>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.45rem;">
          <button id="btn-set-test-bg-azan" class="tool-btn active" style="padding:0.55rem;font-size:0.75rem;">⏰ Closed-App Azan (10s)</button>
          <button id="btn-set-test-bg-bell" class="tool-btn active" style="padding:0.55rem;font-size:0.75rem;">🔔 Closed-App Bell (10s)</button>
        </div>
        <button id="btn-set-bg-perm" class="tool-btn" style="padding:0.55rem;width:100%;background:#FEF3C7;color:#92400E;border-color:#F59E0B;">🔋 Allow Background / Auto-Launch (OPPO/Realme)</button>
        <button id="btn-set-location" class="pin-submit-btn">📍 Allow Location &amp; Detect My City</button>
      </div>
    </section>

    <section class="settings-card">
      <div class="settings-card-title">
        <span>💾 Offline Storage & Downloads</span>
        <span class="offline-pill">${isOnline ? 'Online' : 'Offline Mode'}</span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Quran Pak & App Data</span>
        <span class="settings-stat-val">${s.dataFiles} / ${s.totalCoreFiles} Files Saved</span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Downloaded Offline Audio</span>
        <span class="settings-stat-val">${s.audioFiles} MP3s (${s.audioMB} MB)</span>
      </div>
      <div class="settings-btn-group">
        <button id="btn-set-sync-quran" class="pin-submit-btn">✓ Save Full Quran Offline</button>
        <button id="btn-set-clear-audio" class="clear-audio-btn" ${s.audioFiles === 0 ? 'disabled style="opacity:0.5;"' : ''}>
          🗑 Clear Offline Audio (${s.audioMB} MB)
        </button>
      </div>
    </section>

    <section class="settings-card">
      <div class="settings-card-title">
        <span>📖 Reading Preferences</span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Quran Reading Mode</span>
        <button id="btn-set-quran-mode" class="tool-btn active">
          ${state.quranViewMode === 'mushaf' ? 'Mushaf View' : 'Urdu Tarjuma'}
        </button>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Quran Night Mode</span>
        <button id="btn-set-night" class="tool-btn ${state.nightMode ? 'active' : ''}">
          ${state.nightMode ? 'ON' : 'OFF'}
        </button>
      </div>
    </section>

    <section class="settings-card">
      <div class="settings-card-title">
        <span>ℹ️ App Details &amp; Features</span>
        <span class="offline-pill" style="${hasUpdate ? 'background:#FEE2E2;color:#B91C1C;border-color:#EF4444;' : 'background:#D1FAE5;color:#065F46;border-color:#10B981;'}">
          ${hasUpdate ? `🔴 Update v${escapeHtml(latestVer)}` : `✓ Latest Version`}
        </span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">App Name</span>
        <span class="settings-stat-val">${escapeHtml(APP_CONFIG.appName)} (${escapeHtml(APP_CONFIG.appNameUrdu)})</span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">App Version</span>
        <span class="settings-stat-val">
          v${escapeHtml(currentVer)}
          ${hasUpdate
            ? `<span style="color:#DC2626;font-size:0.74rem;font-weight:700;margin-left:5px;">• Update Available (v${escapeHtml(latestVer)})</span>`
            : `<span style="color:#059669;font-size:0.74rem;font-weight:700;margin-left:5px;">• Latest Version ✓</span>`
          }
        </span>
      </div>
      <div class="settings-stat-row">
        <span class="settings-stat-label">Includes</span>
        <span class="settings-stat-val" style="text-align:right;font-size:0.78rem;">30 Paras • 114 Surahs • Audio MP3<br/>Masajid Times • Books • 100 Hadiths • Naats</span>
      </div>
      ${hasUpdate ? `
        <div style="margin:0.7rem 0 0.5rem;padding:0.75rem 0.85rem;border-radius:12px;background:#FEF2F2;border:1.5px solid #EF4444;">
          <div style="font-weight:700;font-size:0.86rem;color:#991B1B;">🔴 Naya Update Available Hai (v${escapeHtml(latestVer)})</div>
          ${updateNotes ? `<div style="font-size:0.76rem;color:#7F1D1D;margin-top:0.25rem;line-height:1.45;">${escapeHtml(updateNotes)}</div>` : ''}
          <button id="btn-set-update-now" class="pin-submit-btn" style="margin-top:0.6rem;background:linear-gradient(135deg,#DC2626,#B91C1C);color:#FFFFFF;">
            ⬇ Update Now (v${escapeHtml(latestVer)})
          </button>
        </div>
      ` : ''}
      <div class="settings-btn-group">
        <button id="btn-set-check-update" class="tool-btn" style="padding:0.58rem;width:100%;">
          ${hasUpdate ? '↻ Re-Check Update' : '✓ Latest Version — Check Again'}
        </button>
        <button id="btn-set-admin" class="tool-btn" style="padding:0.65rem;width:100%;">🔒 Open Admin Panel (PIN Required)</button>
      </div>
    </section>
  `;

  document.getElementById('btn-set-notif')?.addEventListener('click', async () => {
    const nextVal = !isPrayerNotifEnabled();
    setPrayerNotifEnabled(nextVal);
    if (nextVal) {
      if (window.AndroidBridge?.requestPermissions) {
        window.AndroidBridge.requestPermissions();
      } else if ('Notification' in window && Notification.permission !== 'granted') {
        try { await Notification.requestPermission(); } catch {}
      }
      syncNativePrayerAlarms();
      showToast('🔔 Namaz Notifications ON — har namaz se 5 minute pehle alert aayega!');
    } else {
      syncNativePrayerAlarms();
      showToast('Namaz Notifications OFF kar di gayin.');
    }
    renderSettings();
  });

  document.getElementById('btn-set-test-notif')?.addEventListener('click', async () => {
    const place = activeMas ? activeMas.name : curPrefs.city;
    const msg = `${place} mein Namaz / Azan ka waqt ho gaya hai.`;
    if ('Notification' in window && Notification.permission !== 'granted') {
      try { await Notification.requestPermission(); } catch {}
    }
    triggerPrayerNotificationWithAzan('🕌 Azan & Namaz Alert Test', msg, true);
  });

  document.getElementById('btn-set-test-bg-azan')?.addEventListener('click', () => {
    if (window.AndroidBridge?.scheduleTestBackgroundAlarm) {
      window.AndroidBridge.scheduleTestBackgroundAlarm(10, true);
      showToast('⏰ 10-second Background Azan set ho gayi! Ab app close kar dein — 10 sec mein Azan bajegi!', 5000);
    } else {
      showToast('Yeh Background Alarm test Android APK par chalta hai.');
    }
  });

  document.getElementById('btn-set-test-bg-bell')?.addEventListener('click', () => {
    if (window.AndroidBridge?.scheduleTestBackgroundAlarm) {
      window.AndroidBridge.scheduleTestBackgroundAlarm(10, false);
      showToast('🔔 10-second Background Namaz Bell set ho gayi! Ab app close kar dein!', 5000);
    } else {
      showToast('Yeh Background Alarm test Android APK par chalta hai.');
    }
  });

  document.getElementById('btn-set-bg-perm')?.addEventListener('click', () => {
    if (window.AndroidBridge?.openAppSettingsForAlarms) {
      showToast('Battery → Allow Background Activity & Auto-Launch ON karein!', 4500);
      window.AndroidBridge.openAppSettingsForAlarms();
    } else {
      showToast('Phone Settings → Apps → Noor-e-Islam → Battery → Allow background activity ON karein.', 4500);
    }
  });

  document.getElementById('btn-set-location')?.addEventListener('click', () => {
    if (window.AndroidBridge?.requestPermissions) {
      window.AndroidBridge.requestPermissions();
    }
    if (!navigator.geolocation) {
      showToast('Location sensor available nahi hai.');
      return;
    }
    showToast('📍 Aapki location detect ho rahi hai...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await refreshPrayerTimes(pos.coords.latitude, pos.coords.longitude, { school: curPrefs.school, force: true });
        syncNativePrayerAlarms();
        showToast('✓ Location set ho gayi — Namaz aur Qibla update ho gaye!');
        renderSettings();
      },
      () => showToast('Phone Settings mein Location permission allow karein.')
    );
  });

  document.getElementById('btn-set-sync-quran')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Saving Full Quran Offline...';
    const count = await prefetchAllCoreDataOffline();
    showToast(`✓ ${count} Quran & App files offline save ho gayin!`);
    renderSettings();
  });

  document.getElementById('btn-set-clear-audio')?.addEventListener('click', async () => {
    if (!confirm('Tamam downloaded offline MP3 audio files delete karein? (Quran Pak text safe rahega)')) return;
    await clearOfflineAudioCache();
    showToast('Offline audio storage saaf kar diya gaya!');
    renderSettings();
  });

  document.getElementById('btn-set-quran-mode')?.addEventListener('click', () => {
    state.quranViewMode = state.quranViewMode === 'mushaf' ? 'tarjuma' : 'mushaf';
    renderSettings();
  });

  document.getElementById('btn-set-night')?.addEventListener('click', () => {
    state.nightMode = !state.nightMode;
    renderSettings();
  });

  document.getElementById('btn-set-update-now')?.addEventListener('click', (e) => {
    performAppUpdate(apkDownloadUrl, latestVer, e.currentTarget);
  });

  document.getElementById('btn-set-check-update')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '↻ Checking for updates...';
    try {
      const freshDoc = await fetchAppData('companion', { forceRefresh: true });
      if (freshDoc) liveCompanionDoc = freshDoc;
      const newVer = String(freshDoc?.latestVersion || currentVer).replace(/^v/i, '');
      if (compareAppVersions(newVer, currentVer) > 0) {
        showToast(`🎉 Naya update v${newVer} available hai! Update Now par click karein.`, 4000);
      } else {
        showToast(`✓ Aapki app bilkul latest version (v${currentVer}) par hai!`);
      }
      renderSettings();
    } catch {
      showToast('Internet connection check karein.');
      btn.disabled = false;
      btn.textContent = '↻ Check for App Update';
    }
  });

  document.getElementById('btn-set-admin')?.addEventListener('click', () => {
    adminPinInput.value = '';
    pinErrorEl.classList.add('hidden');
    adminPinModal.classList.remove('hidden');
    setTimeout(() => adminPinInput.focus(), 100);
  });

  // Silently check for latest version once when opening Settings
  if (!liveCompanionDoc && navigator.onLine) {
    ensureCompanionDoc().then((doc) => {
      if (doc && state.currentView.name === 'settings') {
        const lv = String(doc.latestVersion || currentVer).replace(/^v/i, '');
        if (compareAppVersions(lv, currentVer) > 0) renderSettings();
      }
    });
  }
}

function updatePlayIcon(playing) {
  const icon = document.getElementById('play-icon');
  if (!icon) return;
  icon.innerHTML = playing
    ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
    : '<polygon points="6 4 20 12 6 20 6 4"/>';
}

function stopAudio() {
  if (state.audio) {
    state.audio.pause();
    state.audio.src = '';
    state.audio = null;
  }
  connectedAudioEl = null;
  audioAnalyser = null;
  audioFreqData = null;
  if (state.audioBlobUrl) {
    URL.revokeObjectURL(state.audioBlobUrl);
    state.audioBlobUrl = null;
  }
  state.isPlaying = false;
  state.activeTrack = null;
  syncMiniPlayerUI();
}

// ==================== HELPERS ====================
function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => (n < 10 ? `0${n}` : `${n}`);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function toArabicDigits(num) {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)]);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== LIVE AZAN & FOREGROUND PRAYER ALERT WATCHER ====================
const AZAN_LOCAL_URL = './assets/azan.mp3';
const AZAN_FALLBACK_URL = 'https://www.islamcan.com/audio/adhan/azan1.mp3';
let azanAudioEl = null;

function stopAzanAudio() {
  if (window.AndroidBridge?.stopNativeAzan) {
    try { window.AndroidBridge.stopNativeAzan(); } catch {}
  }
  if (azanAudioEl) {
    try { azanAudioEl.pause(); azanAudioEl.currentTime = 0; } catch {}
  }
  document.getElementById('azan-live-banner')?.remove();
}
window.stopAzanAudio = stopAzanAudio;

function triggerPrayerNotificationWithAzan(title, body, playAzan = true) {
  // 1. Native Android notification or Browser System Notification
  if (window.AndroidBridge?.sendTestNotification) {
    try { window.AndroidBridge.sendTestNotification(title, body); } catch {}
  } else if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: './assets/icon.svg' }); } catch {}
  }

  // 2. Play Azan Audio (Native Android Alarm stream on APK; local offline MP3 on Browser!)
  let browserAutoplayBlocked = false;
  if (playAzan) {
    if (window.AndroidBridge?.playNativeAzan) {
      try { window.AndroidBridge.playNativeAzan(); } catch {}
    } else {
      try {
        stopAzanAudio();
        azanAudioEl = new Audio(AZAN_LOCAL_URL);
        azanAudioEl.volume = 1.0;
        azanAudioEl.onerror = () => {
          if (azanAudioEl && azanAudioEl.src !== AZAN_FALLBACK_URL) {
            azanAudioEl.src = AZAN_FALLBACK_URL;
            azanAudioEl.play().catch(() => {});
          }
        };
        const p = azanAudioEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            browserAutoplayBlocked = true;
            const playBtn = document.getElementById('btn-play-azan-banner');
            if (playBtn) playBtn.style.display = 'inline-block';
          });
        }
      } catch {}
    }
  }

  // 3. Crisp In-App Live Alert Banner with Play/Stop Azan button
  document.getElementById('azan-live-banner')?.remove();
  const banner = document.createElement('div');
  banner.id = 'azan-live-banner';
  banner.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);width:min(94vw,430px);z-index:350;background:linear-gradient(135deg,#064E3B,#047857);color:#FFF;border:1.5px solid #D4AF37;border-radius:14px;padding:0.8rem 0.95rem;box-shadow:0 12px 30px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:space-between;gap:0.6rem;';
  banner.innerHTML = `
    <div style="min-width:0;">
      <div style="font-weight:700;font-size:0.86rem;color:#FFE999;">${escapeHtml(title)}</div>
      <div style="font-size:0.76rem;opacity:0.95;margin-top:2px;">${escapeHtml(body)}</div>
    </div>
    <div style="display:flex;gap:0.35rem;align-items:center;">
      ${playAzan ? `<button id="btn-play-azan-banner" style="display:${browserAutoplayBlocked ? 'inline-block' : 'none'};border:none;background:#D4AF37;color:#052E16;font-weight:800;font-size:0.74rem;padding:0.4rem 0.65rem;border-radius:9px;cursor:pointer;white-space:nowrap;">🔊 Play</button>` : ''}
      <button id="btn-stop-azan-banner" style="border:none;background:#DC2626;color:#FFF;font-weight:700;font-size:0.74rem;padding:0.4rem 0.65rem;border-radius:9px;cursor:pointer;white-space:nowrap;">${playAzan ? '🔇 Stop' : '✕ Close'}</button>
    </div>
  `;
  document.body.appendChild(banner);
  banner.querySelector('#btn-play-azan-banner')?.addEventListener('click', (e) => {
    e.currentTarget.style.display = 'none';
    if (azanAudioEl) azanAudioEl.play().catch(() => {});
  });
  banner.querySelector('#btn-stop-azan-banner')?.addEventListener('click', stopAzanAudio);
  setTimeout(() => { if (!azanAudioEl || azanAudioEl.paused) banner.remove(); }, 35000);
}

function startLivePrayerWatcher() {
  if (startLivePrayerWatcher._started) return;
  startLivePrayerWatcher._started = true;

  const checkNow = () => {
    if (!isPrayerNotifEnabled()) return;
    const now = new Date();
    const curMin = now.getHours() * 60 + now.getMinutes();
    const todayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    let firedMap = {};
    try { firedMap = JSON.parse(localStorage.getItem('noor_fired_alerts_v1') || '{}'); } catch {}

    const hm = getHomeMasjid() || adminDefaultMasjidObj;
    const pData = getCachedPrayerData();
    const azanTimings = getEffectiveAzanTimings(hm, pData.timings);
    const jamaatTimings = hm ? getMasjidTimingsAs24h(hm) : pData.timings;
    const place = hm ? hm.name : (pData.city || 'Your City');
    const azanOn = liveCompanionDoc?.notifAzan !== false;
    const minPre = typeof liveCompanionDoc?.notifBeforeMin === 'number' ? liveCompanionDoc.notifBeforeMin : 5;
    const atTimeOn = liveCompanionDoc?.notifAtTime !== false;

    const toMin = (t24) => {
      const m = String(t24 || '').match(/(\d{1,2}):(\d{2})/);
      return m ? (Number(m[1]) * 60 + Number(m[2])) : -1;
    };

    const prayers = [
      { name: 'Fajr', j24: jamaatTimings.Fajr, j12: hm?.fajr || format12Hour(jamaatTimings.Fajr), a24: azanTimings.Fajr, a12: format12Hour(azanTimings.Fajr) },
      { name: 'Dhuhr', j24: jamaatTimings.Dhuhr, j12: hm?.zuhar || format12Hour(jamaatTimings.Dhuhr), a24: azanTimings.Dhuhr, a12: format12Hour(azanTimings.Dhuhr) },
      { name: 'Asr', j24: jamaatTimings.Asr, j12: hm?.asr || format12Hour(jamaatTimings.Asr), a24: azanTimings.Asr, a12: format12Hour(azanTimings.Asr) },
      { name: 'Maghrib', j24: jamaatTimings.Maghrib, j12: hm?.maghrib || format12Hour(jamaatTimings.Maghrib), a24: azanTimings.Maghrib, a12: format12Hour(azanTimings.Maghrib) },
      { name: 'Isha', j24: jamaatTimings.Isha, j12: hm?.isha || format12Hour(jamaatTimings.Isha), a24: azanTimings.Isha, a12: format12Hour(azanTimings.Isha) }
    ];

    let changed = false;
    for (const p of prayers) {
      const aMin = toMin(p.a24);
      const jMin = toMin(p.j24);

      if (azanOn && aMin >= 0 && curMin === aMin) {
        const k = `${todayKey}-azan-${p.name}-${aMin}`;
        if (!firedMap[k]) {
          firedMap[k] = 1; changed = true;
          triggerPrayerNotificationWithAzan(`🕌 ${place} — ${p.name} Azan`, `${p.name} ki Azan ho gayi hai (${p.a12}).`, true);
        }
      }
      if (minPre > 0 && jMin >= 0 && curMin === (jMin - minPre)) {
        const k = `${todayKey}-pre-${p.name}-${jMin}`;
        if (!firedMap[k]) {
          firedMap[k] = 1; changed = true;
          triggerPrayerNotificationWithAzan(`🕌 ${place} — ${p.name} (${minPre} min baqi)`, `${p.name} Jama'at mein ${minPre} minute baqi hain (${p.j12}).`, false);
        }
      }
      if (atTimeOn && jMin >= 0 && curMin === jMin) {
        const k = `${todayKey}-start-${p.name}-${jMin}`;
        if (!firedMap[k]) {
          firedMap[k] = 1; changed = true;
          triggerPrayerNotificationWithAzan(`🕌 ${place} — ${p.name} Jama'at Start!`, `${p.name} ka waqt shuru ho gaya hai (${p.j12}).`, true);
        }
      }
    }
    if (changed) {
      try { localStorage.setItem('noor_fired_alerts_v1', JSON.stringify(firedMap)); } catch {}
    }
  };

  setTimeout(checkNow, 2000);
  setInterval(checkNow, 15000);
}

// Start live watcher immediately
startLivePrayerWatcher();

// Start App
init();
