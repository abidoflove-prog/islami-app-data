/**
 * ============================================================
 *  NOOR-E-ISLAM — DATA & GITHUB CONFIGURATION
 * ============================================================
 *
 *  Yahan se aap decide kar sakte hain ke app ka data Local
 *  folder (`./data/`) se load ho ya aapke GitHub Repository se.
 *
 *  GITHUB PAR DATA LAGANE KA TARIQA:
 *  1. GitHub par ek public repository banayein (maslan: `islami-app-data`).
 *  2. Is project ka poora `data/` folder us repository mein upload kar dein.
 *  3. Neeche `DATA_SOURCE` ko `'local'` se badal kar `'github'` kar dein.
 *  4. `GITHUB_RAW_BASE_URL` mein apna GitHub Username aur Repo Name likh dein:
 *     Example:
 *     'https://raw.githubusercontent.com/apna-username/islami-app-data/main/data'
 *
 *  Iske baad jab bhi aap GitHub par JSON file update karenge,
 *  app mein naya data khud-ba-khud update ho jayega!
 * ============================================================
 */

export const APP_CONFIG = {
  appName: 'Noor-e-Islam',
  appNameUrdu: 'نورِ اسلام',
  appVersion: '1.0.16',

  // 'local'  => testing ke liye local ./data/ folder use karega
  // 'github' => aapke GitHub repository se live JSON load karega
  DATA_SOURCE: 'github',

  // Local folder path (testing ke liye)
  LOCAL_DATA_BASE_URL: './data',

  // ========================================================
  // YAHAN APNA GITHUB RAW LINK LAGAYEIN (aakhir mein `/` na lagayein)
  // ========================================================
  GITHUB_RAW_BASE_URL: 'https://raw.githubusercontent.com/abidoflove-prog/islami-app-data/main/data',

  // JSON file names (GitHub repo aur local data/ folder dono mein yehi naam rakhein)
  FILES: {
    quranParas: 'quran_paras.json',
    quranSurahs: 'quran_surahs.json',
    quranFullIndopak: 'quran_full_indopak.json',
    quranFullUrdu: 'quran_full_urdu.json',
    quranAudio: 'quran_audio.json',
    selectedSurahs: 'selected_surahs.json',
    kalimat: 'kalimat.json',
    durood: 'durood.json',
    naats: 'naats.json',
    companion: 'companion.json',
    masajid: 'masajid.json',
    books: 'books.json',
    hadith: 'hadith.json'
  },

  // Splash screen kitni dair nazar aaye (milliseconds: 1500 = 1.5 seconds)
  SPLASH_DURATION_MS: 1500,

  // Admin Panel kholne ka 6-digit PIN code (yahan se kabhi bhi change kar sakte hain)
  ADMIN_PIN: '248460'
};

export function getDataBaseUrl() {
  return APP_CONFIG.DATA_SOURCE === 'github'
    ? APP_CONFIG.GITHUB_RAW_BASE_URL.replace(/\/+$/, '')
    : APP_CONFIG.LOCAL_DATA_BASE_URL.replace(/\/+$/, '');
}
