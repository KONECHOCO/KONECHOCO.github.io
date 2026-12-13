/**
 * Pubblicità AdMob per il piano gratuito (fino a 5 membri).
 * Il Pro (2,99 € una tantum) e i piani Team/Illimitato tolgono TUTTA la pubblicità.
 *
 * - ID reali dalle variabili ADMOB_* (Codemagic → www/config.js). Senza, ID di test Google.
 * - Ordine dei consensi: UMP (GDPR) → ATT (iOS), attesa ATT massimo 10 s.
 * - Frequenze (procedura Ikonet): app open all'avvio (interstitial se il plugin non lo supporta), banner fisso,
 *   interstitial ogni 2 cambi scheda a distanza di almeno 45 s, app open al rientro dopo 20 s.
 * - Debug: 7 tocchi sul logo = annunci di test on/off + pannello "ADS DEBUG".
 * - Nel browser (sito / Microsoft Store) gli annunci sono gestiti da web-ads (Adsterra).
 */
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { AdMob, AdmobConsentStatus, BannerAdPluginEvents, BannerAdPosition, BannerAdSize, InterstitialAdPluginEvents } from "@capacitor-community/admob";

// Il plugin per Capacitor 7 non ha gli annunci "app open": all'avvio e al rientro si usa l'interstitial.
const HAS_APP_OPEN = typeof AdMob.loadAppOpen === "function";

const native = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform();
const cfg = window.APP_CONFIG || {};

const TEST_IDS = {
  android: {
    banner: "ca-app-pub-3940256099942544/9214589741",
    appOpen: "ca-app-pub-3940256099942544/9257395921",
    interstitial: "ca-app-pub-3940256099942544/1033173712",
  },
  ios: {
    banner: "ca-app-pub-3940256099942544/2435281174",
    appOpen: "ca-app-pub-3940256099942544/5575463023",
    interstitial: "ca-app-pub-3940256099942544/4411468910",
  },
};
const REAL_IDS = (cfg.admob || {})[platform === "ios" ? "ios" : "android"] || {};

const INTERSTITIAL_EVERY_N_ACTIONS = 2;
const MIN_GAP_MS = 45 * 1000;
const APP_OPEN_MIN_BACKGROUND_MS = 20 * 1000;
const APP_OPEN_LOAD_TIMEOUT_MS = 8000;
const TEST_ADS_KEY = "rp.testAds";

const readTestFlag = () => { try { return localStorage.getItem(TEST_ADS_KEY) === "1"; } catch (e) { return false; } };
const USE_TEST_ADS = !REAL_IDS.banner || readTestFlag();
const AD_IDS = USE_TEST_ADS ? TEST_IDS[platform] || TEST_IDS.android : REAL_IDS;

let started = false;
let adsReady = false;
let adFree = false;
let lastFullscreenAt = 0;
let actionCount = 0;
let backgroundedAt = 0;
let interstitialLoaded = false;
let appOpenLoaded = false;
let fullscreenShowing = false;
const diagLines = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function diag(msg) {
  const line = `${new Date().toLocaleTimeString()} ${msg}`;
  console.info("[ads]", line);
  diagLines.push(line);
  if (diagLines.length > 40) diagLines.shift();
  const panel = document.getElementById("adsDebugLog");
  if (panel) panel.textContent = diagLines.join("\n");
}

const allowed = () => native && adsReady && !adFree;

async function prepareInterstitial() {
  try {
    await AdMob.prepareInterstitial({ adId: AD_IDS.interstitial, isTesting: USE_TEST_ADS });
    interstitialLoaded = true;
    diag("interstitial caricato");
  } catch (e) { interstitialLoaded = false; diag("interstitial non disponibile: " + (e?.message || e)); }
}

async function loadAppOpen() {
  if (!HAS_APP_OPEN) return;
  try { await AdMob.loadAppOpen({ adId: AD_IDS.appOpen }); appOpenLoaded = true; diag("app open caricato"); }
  catch (e) { appOpenLoaded = false; diag("app open non disponibile: " + (e?.message || e)); }
}

async function showAppOpen() {
  if (!allowed() || fullscreenShowing) return;
  if (!HAS_APP_OPEN) { await showInterstitialNow(); return; }
  if (!appOpenLoaded) await Promise.race([loadAppOpen(), sleep(APP_OPEN_LOAD_TIMEOUT_MS)]);
  if (!appOpenLoaded) return;
  try { fullscreenShowing = true; appOpenLoaded = false; await AdMob.showAppOpen(); lastFullscreenAt = Date.now(); }
  catch (e) { fullscreenShowing = false; }
}

async function showInterstitialNow() {
  if (!interstitialLoaded) { prepareInterstitial(); return; }
  try { fullscreenShowing = true; interstitialLoaded = false; await AdMob.showInterstitial(); lastFullscreenAt = Date.now(); }
  catch (e) { /* nessun annuncio */ }
  finally { fullscreenShowing = false; prepareInterstitial(); }
}

function setBannerSpace(px) {
  document.documentElement.style.setProperty("--ad-banner-h", `${px || 0}px`);
}

async function showBanner() {
  if (!allowed()) return;
  try {
    await AdMob.showBanner({ adId: AD_IDS.banner, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 0, isTesting: USE_TEST_ADS });
    diag("banner richiesto");
  } catch (e) { diag("banner errore: " + (e?.message || e)); }
}

async function waitUntilActive() {
  const { isActive } = await CapApp.getState();
  if (isActive) return;
  await new Promise((resolve) => {
    const h = CapApp.addListener("appStateChange", ({ isActive: a }) => { if (a) { h.then((x) => x.remove()); resolve(); } });
  });
}

async function requestTracking() {
  if (platform !== "ios") return;
  try {
    await waitUntilActive();
    for (let waited = 0; waited <= 10000; waited += 1000) {
      const { status } = await AdMob.trackingAuthorizationStatus();
      if (status !== "notDetermined") { diag("ATT: " + status); return; }
      if (waited === 0 || waited === 3000) AdMob.requestTrackingAuthorization().catch(() => undefined);
      await sleep(1000);
    }
    diag("ATT: nessuna risposta in 10 s, si prosegue");
  } catch (e) { diag("ATT errore: " + (e?.message || e)); }
}

let privacyOptionsNeeded = false;
/** true se l'utente (SEE/UK/CH) deve poter rivedere il consenso GDPR. */
export function privacyOptionsRequired() { return native && privacyOptionsNeeded; }
/** Riapre il modulo del consenso (link di revoca richiesto da Google). */
export async function showPrivacyOptions() {
  try { await AdMob.showPrivacyOptionsForm(); } catch (e) { diag("privacy options errore: " + (e?.message || e)); }
}

async function gatherConsent() {
  let canRequestAds = true;
  try {
    let info = await Promise.race([AdMob.requestConsentInfo(), sleep(10000).then(() => { throw new Error("UMP timeout"); })]);
    diag(`UMP: stato=${info.status} modulo=${info.isConsentFormAvailable} canRequestAds=${info.canRequestAds}`);
    if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
      info = await AdMob.showConsentForm();
      diag(`UMP dopo il modulo: stato=${info.status} canRequestAds=${info.canRequestAds}`);
    }
    canRequestAds = info.canRequestAds !== false;
    privacyOptionsNeeded = info.privacyOptionsRequirementStatus === "REQUIRED";
  } catch (e) { diag("UMP errore: " + (e?.message || e)); }
  await requestTracking();
  return canRequestAds;
}

/** Avvia gli annunci una sola volta, quando si conosce il piano dell'azienda. */
export async function startAds({ adFree: free = false, onReady } = {}) {
  adFree = !!free;
  if (!native || started || adFree) return;
  started = true;
  diag(`avvio: test=${USE_TEST_ADS} piattaforma=${platform}`);
  const canRequestAds = await gatherConsent();
  if (!canRequestAds && !USE_TEST_ADS) { diag("annunci non consentiti (consenso GDPR mancante)"); return; }
  try { await AdMob.initialize({ initializeForTesting: USE_TEST_ADS }); }
  catch (e) { diag("AdMob initialize errore: " + (e?.message || e)); return; }
  adsReady = true;
  diag("AdMob pronto");
  if (onReady) { try { onReady(AdMob, { BannerAdPluginEvents, InterstitialAdPluginEvents }); } catch (e) { /* listener facoltativi */ } }

  AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => setBannerSpace(s?.height));
  AdMob.addListener(BannerAdPluginEvents.Loaded, () => diag("banner caricato"));
  AdMob.addListener(BannerAdPluginEvents.FailedToLoad, (e) => diag("banner fallito: " + (e?.message || e?.code || JSON.stringify(e))));

  showBanner();
  await prepareInterstitial();
  await showAppOpen();

  CapApp.addListener("appStateChange", ({ isActive }) => {
    if (!isActive) { backgroundedAt = Date.now(); return; }
    const away = backgroundedAt ? Date.now() - backgroundedAt : 0;
    if (away >= APP_OPEN_MIN_BACKGROUND_MS && Date.now() - lastFullscreenAt >= MIN_GAP_MS) showAppOpen();
  });
}

/** Cambio scheda: interstitial ogni N azioni, con distanza minima. */
export async function trackAdAction() {
  if (!allowed() || fullscreenShowing) return;
  actionCount += 1;
  if (actionCount % INTERSTITIAL_EVERY_N_ACTIONS !== 0) return;
  if (Date.now() - lastFullscreenAt < MIN_GAP_MS) return;
  await showInterstitialNow();
}

/** Dopo un acquisto: toglie subito il banner. */
export async function disableAds() {
  adFree = true;
  if (!native) return;
  try { await AdMob.removeBanner(); } catch (e) { /* nessun banner */ }
  setBannerSpace(0);
}

/** 7 tocchi sul logo: annunci di test on/off (serve riaprire l'app) + pannello diagnostico. */
export function installDebugToggle(el, t = (s) => s) {
  if (!el || !native) return;
  let taps = 0, timer = null;
  el.addEventListener("click", () => {
    taps += 1;
    clearTimeout(timer);
    timer = setTimeout(() => { taps = 0; }, 2500);
    if (taps < 7) return;
    taps = 0;
    const next = !readTestFlag();
    try { localStorage.setItem(TEST_ADS_KEY, next ? "1" : "0"); } catch (e) { /* storage */ }
    let panel = document.getElementById("adsDebug");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "adsDebug";
      panel.className = "ads-debug";
      panel.innerHTML = `<strong>ADS DEBUG</strong> <button type="button">✖</button><pre id="adsDebugLog"></pre>`;
      panel.querySelector("button").addEventListener("click", () => panel.remove());
      document.body.appendChild(panel);
    }
    document.getElementById("adsDebugLog").textContent =
      `${t("Annunci di test")}: ${next ? "ON" : "OFF"} — ${t("riapri l'app per applicare")}\n\n` + diagLines.join("\n");
  });
}
