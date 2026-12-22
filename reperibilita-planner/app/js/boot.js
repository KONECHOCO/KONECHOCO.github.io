/**
 * BOOT MULTI-AZIENDA (SaaS)
 * - Accesso con email/password (Firebase Auth)
 * - Ogni utente appartiene a UNA azienda; i dati stanno in companies/{id}/... (Firestore)
 * - Le regole di sicurezza (firestore.rules) impediscono di leggere dati di altre aziende
 * - Senza account: modalita' demo con dati generici, solo su questo dispositivo
 *
 * PIANI (per azienda, contati sui membri con account):
 * - Gratis: fino a 5 membri, con pubblicità
 * - Pro (reperibile_pro, 2,99 € una tantum): fino a 5 membri, senza pubblicità
 * - Team 15 / Team 30 / Illimitato: abbonamenti mensili o annuali, senza pubblicità
 */
import { initializeApp } from "firebase/app";
import { Capacitor } from "@capacitor/core";
import { NativePurchases } from "@capgo/native-purchases";
import {
  initializeAuth, browserLocalPersistence, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendPasswordResetEmail, deleteUser, EmailAuthProvider, reauthenticateWithCredential,
} from "firebase/auth";
import {
  initializeFirestore, doc, getDoc, setDoc, deleteDoc, writeBatch, collection, getDocs, serverTimestamp, Timestamp, increment,
  runTransaction, onSnapshot,
} from "firebase/firestore";
import { startAds, trackAdAction, disableAds, installDebugToggle, privacyOptionsRequired, showPrivacyOptions } from "./ads.js";
import { initReferral, canEnterCode, submitReferralCode, trackPurchase, attachAdMobListeners } from "./referral.js";
import * as webStore from "./web-store.js";

window.__bootStarted = true;
const cfg = window.APP_CONFIG || {};
const app = initializeApp(cfg.firebase);
// Solo localStorage (niente IndexedDB, che nella WebView iOS puo bloccarsi) e nessun resolver popup
const auth = initializeAuth(app, { persistence: browserLocalPersistence });
const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
const t = (s, p) => (window.t ? window.t(s, p) : s);
const native = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform();

// ---------- piani ----------
export const PRO_PRODUCT = "reperibile_pro";
const FREE_LIMIT = 5;
const UNLIMITED = 100000;
const TIERS = {
  free: { name: "Gratis", limit: FREE_LIMIT, ads: true },
  pro: { name: "Pro", limit: FREE_LIMIT, ads: false },
  team15: { name: "Team 15", limit: 15, ads: false },
  team30: { name: "Team 30", limit: 30, ads: false },
  unlimited: { name: "Illimitato", limit: UNLIMITED, ads: false },
};
// abbonamenti in vendita (in ordine di fascia) + vecchi piani "Pro" mensile/annuale, trattati come Illimitato
const SUB_TIER = {
  reperibile_team15_monthly: "team15", reperibile_team15_annual: "team15",
  reperibile_team30_monthly: "team30", reperibile_team30_annual: "team30",
  reperibile_unlimited_monthly: "unlimited", reperibile_unlimited_annual: "unlimited",
  reperibile_pro_monthly: "unlimited", reperibile_pro_annual: "unlimited",
};
const SUBS_FOR_SALE = Object.keys(SUB_TIER).filter((id) => !id.startsWith("reperibile_pro_"));
const TIER_RANK = ["free", "pro", "team15", "team30", "unlimited"];

const APP_SCRIPTS = [
  "data/sensors-data.js", "data/shifts-data.js", "data/manual-data.js",
  "js/map-renderer.js", "js/keypad-simulator.js", "js/shifts-manager.js",
  "js/operators-manager.js", "js/interventions-logger.js", "js/app.js",
];
const STATE_KEYS = ["mm_operators_v1", "mm_shifts_v1", "difarco_interventions_log_v1"];
const root = document.getElementById("authRoot");
let session = null; // { user, companyId, role, companyName, plan }
let deviceOwnsPro = false;

// ---------- utilita' ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (sel, el = root) => el.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.onload = res; s.onerror = () => rej(new Error(t("Errore caricamento") + " " + src));
    document.body.appendChild(s);
  });
}
async function loadAppScripts() { for (const s of APP_SCRIPTS) await loadScript(s); }
const errText = (e) => t({
  "auth/invalid-credential": "Email o password non corretti.",
  "auth/invalid-email": "Email non valida.",
  "auth/email-already-in-use": "Esiste già un account con questa email.",
  "auth/weak-password": "Password troppo corta (minimo 8 caratteri).",
  "auth/too-many-requests": "Troppi tentativi. Riprova tra qualche minuto.",
  "auth/network-request-failed": "Connessione assente. Riprova.",
  "auth/requires-recent-login": "Per sicurezza rifai l'accesso e riprova.",
  "permission-denied": "Operazione non consentita.",
}[e?.code] || e?.message || "Errore imprevisto.");

function screen(html) {
  root.innerHTML = `<div class="auth-backdrop"><div class="auth-card">${html}</div></div>`;
}
function closeScreen() { root.innerHTML = ""; }

function langSelect() {
  const I = window.I18N;
  if (!I) return "";
  return `<label class="auth-lang">🌐 <select id="langSel">${I.SUPPORTED.map((l) =>
    `<option value="${l}"${l === I.lang ? " selected" : ""}>${esc(I.NAMES[l])}</option>`).join("")}</select></label>`;
}
function bindLangSelect() {
  const s = document.getElementById("langSel");
  if (s) s.addEventListener("change", () => window.I18N.setLang(s.value));
}

// ---------- accesso ----------
function showLogin(msg = "") {
  screen(`
    <h2>${t("Reperibilità Planner")}</h2>
    <p class="auth-sub">${t("Accedi con l'account della tua azienda")}</p>
    ${msg ? `<div class="auth-msg">${esc(msg)}</div>` : ""}
    <form id="loginForm">
      <label>${t("Email")}<input type="email" id="email" autocomplete="username" required></label>
      <label>${t("Password")}<input type="password" id="password" autocomplete="current-password" minlength="8" required></label>
      <div class="auth-error" id="err"></div>
      <button class="auth-primary" type="submit">${t("Accedi")}</button>
      <button class="auth-secondary" type="button" id="btnRegister">${t("Crea un account")}</button>
      <button class="auth-link" type="button" id="btnReset">${t("Password dimenticata?")}</button>
      <button class="auth-link" type="button" id="btnDemo">${t("Prova la demo (senza account)")}</button>
    </form>
    ${langSelect()}`);
  bindLangSelect();
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await signInWithEmailAndPassword(auth, $("#email").value.trim(), $("#password").value); }
    catch (er) { $("#err").textContent = errText(er); }
  });
  $("#btnRegister").addEventListener("click", showRegister);
  $("#btnReset").addEventListener("click", async () => {
    const email = $("#email").value.trim();
    if (!email) { $("#err").textContent = t("Inserisci prima la tua email."); return; }
    try { await sendPasswordResetEmail(auth, email); $("#err").textContent = t("Ti abbiamo inviato un'email per reimpostare la password."); }
    catch (er) { $("#err").textContent = errText(er); }
  });
  $("#btnDemo").addEventListener("click", startDemo);
}

function showRegister() {
  screen(`
    <h2>${t("Crea il tuo account")}</h2>
    <p class="auth-sub">${t("Dopo la registrazione potrai creare la tua azienda oppure entrare con un codice invito.")}</p>
    <form id="regForm">
      <label>${t("Email")}<input type="email" id="email" autocomplete="username" required></label>
      <label>${t("Password (min. 8 caratteri)")}<input type="password" id="password" autocomplete="new-password" minlength="8" required></label>
      <label class="auth-check"><input type="checkbox" id="accept" required> <span>${t("Accetto l'informativa privacy")} (<a href="${esc(privacyUrl())}" target="_blank" rel="noopener">${t("leggi")}</a>)</span></label>
      <div class="auth-error" id="err"></div>
      <button class="auth-primary" type="submit">${t("Registrati")}</button>
      <button class="auth-link" type="button" id="btnBack">${t("Ho già un account")}</button>
    </form>`);
  $("#regForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await createUserWithEmailAndPassword(auth, $("#email").value.trim(), $("#password").value); }
    catch (er) { $("#err").textContent = errText(er); }
  });
  $("#btnBack").addEventListener("click", () => showLogin());
}

function privacyUrl() {
  return "https://konechoco.github.io/reperibilita-planner/privacy.html";
}

// ---------- scelta azienda ----------
function showJoinOrCreate() {
  screen(`
    <h2>${t("Benvenuto")}</h2>
    <p class="auth-sub">${t("Il tuo account non è ancora collegato a un'azienda.")}</p>
    <button class="auth-primary" id="btnCreate">${t("Registra la mia azienda")}</button>
    <div class="auth-or">${t("oppure")}</div>
    <form id="joinForm">
      <label>${t("Codice invito")}<input id="code" maxlength="12" autocapitalize="characters" placeholder="${t("Es.")} K7M2QX9P" required></label>
      <div class="auth-error" id="err"></div>
      <button class="auth-secondary" type="submit">${t("Entra con un codice invito")}</button>
    </form>
    <button class="auth-link" id="btnOut">${t("Esci")}</button>`);
  $("#btnCreate").addEventListener("click", showWizard);
  $("#btnOut").addEventListener("click", () => signOut(auth));
  $("#joinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("#code").value.trim().toUpperCase();
    try { await joinWithCode(code); await bootstrapUser(auth.currentUser); }
    catch (er) {
      $("#err").textContent = er.code === "permission-denied"
        ? t("Codice non valido, scaduto o già usato, oppure l'azienda ha raggiunto il limite di membri del suo piano.")
        : errText(er);
    }
  });
}

async function joinWithCode(code) {
  const user = auth.currentUser;
  const inv = await getDoc(doc(db, "invites", code));
  if (!inv.exists()) throw { message: t("Codice non valido.") };
  const d = inv.data();
  if (d.used || d.expiresAt.toMillis() < Date.now()) throw { message: t("Codice scaduto o già usato.") };
  const batch = writeBatch(db);
  batch.set(doc(db, "companies", d.companyId, "members", user.uid), { role: d.role, email: user.email, joinedAt: serverTimestamp(), inviteCode: code });
  batch.update(doc(db, "companies", d.companyId), { memberCount: increment(1) });
  batch.set(doc(db, "users", user.uid), { companyId: d.companyId, role: d.role, email: user.email });
  batch.update(doc(db, "invites", code), { used: true, usedBy: user.uid });
  await batch.commit();
}

// ---------- procedura guidata: dati di default parametrizzabili ----------
function showWizard() {
  const today = new Date().toISOString().slice(0, 10);
  screen(`
    <h2>${t("Configura la tua azienda")}</h2>
    <p class="auth-sub">${t("Partiamo da dati generici che potrai modificare in qualsiasi momento.")}</p>
    <form id="wizForm">
      <label>${t("Nome azienda")}<input id="companyName" maxlength="60" required></label>
      <label>${t("Nome sede")}<input id="siteName" maxlength="60" value="${esc(t("Sede principale"))}" required></label>
      <label>${t("Centrale allarme (modello)")}<input id="alarmSystem" maxlength="60" placeholder="${t("Es.")} ATS, Galaxy, Lares"></label>
      <div class="auth-row">
        <label>${t("Numero depositi")}<input type="number" id="depotCount" min="1" max="6" value="2"></label>
        <label>${t("Baie per deposito")}<input type="number" id="baysPerDepot" min="2" max="30" value="8"></label>
      </div>
      <label>${t("Operatori reperibili (uno per riga)")}<textarea id="operators" rows="4" placeholder="Mario Rossi&#10;Anna Bianchi"></textarea></label>
      <label>${t("Inizio rotazione turni")}<input type="date" id="startDate" value="${today}"></label>
      <div class="auth-error" id="err"></div>
      <button class="auth-primary" type="submit">${t("Crea azienda")}</button>
      <button class="auth-link" type="button" id="btnBack">${t("Indietro")}</button>
    </form>`);
  $("#btnBack").addEventListener("click", showJoinOrCreate);
  $("#wizForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const params = {
      companyName: $("#companyName").value.trim(), siteName: $("#siteName").value.trim(),
      alarmSystem: $("#alarmSystem").value.trim() || t("Centrale allarme"),
      depotCount: $("#depotCount").value, baysPerDepot: $("#baysPerDepot").value,
      operators: $("#operators").value.split("\n"), startDate: $("#startDate").value,
    };
    try { await createCompany(params); await bootstrapUser(auth.currentUser); }
    catch (er) { $("#err").textContent = errText(er); }
  });
}

async function createCompany(params) {
  const user = auth.currentUser;
  const data = TenantStore.clean(window.buildDefaultCompany(params));
  const companyRef = doc(collection(db, "companies"));
  const cid = companyRef.id;
  const batch = writeBatch(db);
  batch.set(companyRef, { name: data.company.name, ownerUid: user.uid, createdAt: serverTimestamp(), memberCount: 1 });
  batch.set(doc(db, "companies", cid, "members", user.uid), { role: "admin", email: user.email, joinedAt: serverTimestamp() });
  batch.set(doc(db, "users", user.uid), { companyId: cid, role: "admin", email: user.email });
  await batch.commit();
  await saveState(cid, "company", JSON.stringify({ company: data.company, depositi: data.depositi, sensors: data.sensors }), user.uid);
  await saveState(cid, "mm_operators_v1", JSON.stringify(data.operators), user.uid);
  await saveState(cid, "mm_shifts_v1", JSON.stringify(data.shifts), user.uid);
}

// ---------- persistenza ----------
function saveState(cid, key, json, uid) {
  return setDoc(doc(db, "companies", cid, "state", key), { data: json, updatedAt: serverTimestamp(), updatedBy: uid });
}
async function loadCompany(cid) {
  const [companySnap, subSnap, proSnap] = await Promise.all([
    getDoc(doc(db, "companies", cid)),
    getDoc(doc(db, "companies", cid, "state", "subscription")).catch(() => null),
    getDoc(doc(db, "companies", cid, "state", "pro")).catch(() => null),
  ]);
  const cdata = companySnap.exists() ? companySnap.data() : {};
  const plan = {
    memberCount: Number(cdata.memberCount || 1),
    hasMemberCount: typeof cdata.memberCount === "number",
    subProduct: subSnap && subSnap.exists() ? subSnap.data().productId : "",
    expiresAt: subSnap && subSnap.exists() ? subSnap.data().expiresAt.toMillis() : 0,
    pro: !!(proSnap && proSnap.exists()),
  };
  const [cfgSnap, ...others] = await Promise.all([
    getDoc(doc(db, "companies", cid, "state", "company")),
    ...STATE_KEYS.map((k) => getDoc(doc(db, "companies", cid, "state", k))),
  ]);
  const shared = {};
  STATE_KEYS.forEach((k, i) => { if (others[i].exists()) shared[k] = others[i].data().data; });
  const base = cfgSnap.exists() ? JSON.parse(cfgSnap.data().data) : window.buildDefaultCompany({});
  const company = TenantStore.clean({
    company: base.company, depositi: base.depositi, sensors: base.sensors,
    operators: shared.mm_operators_v1 ? JSON.parse(shared.mm_operators_v1) : (base.operators || []),
    shifts: shared.mm_shifts_v1 ? JSON.parse(shared.mm_shifts_v1) : (base.shifts || []),
  });
  return { company, shared, plan };
}

// Fusione a tre vie di liste di oggetti con "id" (turni, operatori, registro):
// base = ultima versione letta dal cloud, local = versione modificata su questo dispositivo,
// remote = versione attuale nel cloud. Vince la modifica locale solo per gli elementi
// effettivamente cambiati qui; tutto il resto resta com'e' nel cloud (cosi' un dispositivo
// con dati vecchi non riporta indietro le modifiche fatte da altri).
function mergeById(baseJson, localJson, remoteJson) {
  let base, local, remote;
  try { base = JSON.parse(baseJson || "[]"); local = JSON.parse(localJson); remote = JSON.parse(remoteJson || "[]"); }
  catch (e) { return localJson; }
  const ok = (a) => Array.isArray(a) && a.every((x) => x && typeof x === "object" && x.id != null);
  if (!ok(base) || !ok(local) || !ok(remote)) return localJson;
  const map = (a) => new Map(a.map((x) => [String(x.id), x]));
  const B = map(base), L = map(local), R = map(remote);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const out = [];
  const ids = [...L.keys(), ...[...R.keys()].filter((id) => !L.has(id))];
  for (const id of ids) {
    const l = L.get(id), r = R.get(id), b = B.get(id);
    if (l && r) out.push(b && same(l, b) ? r : l);
    else if (l) { if (!(b && same(l, b))) out.push(l); }        // cancellato altrove: resta solo se modificato qui
    else if (r) { if (!b || !same(r, b)) out.push(r); }         // cancellato qui: torna solo se modificato altrove
  }
  return JSON.stringify(out);
}

// Avviso ben visibile quando le modifiche non arrivano nel cloud (prima i rifiuti erano silenziosi:
// le modifiche sparivano alla riapertura dell'app).
function saveProblem(kind) {
  let bar = document.getElementById("saveProblemBar");
  if (!kind) { if (bar) bar.remove(); return; }
  const msg = {
    denied: t("Modifiche NON salvate: il cloud ha rifiutato il salvataggio. Le modifiche fatte ora andranno perse alla riapertura dell'app. Avvisa l'amministratore."),
    over: t("L'azienda supera il limite di membri del piano: le modifiche non vengono salvate. Scegli un piano più grande o rimuovi dei membri dalla schermata Account."),
    offline: t("Modifiche non ancora salvate: nessuna connessione. Riprovo automaticamente, non chiudere l'app."),
  }[kind];
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "saveProblemBar";
    bar.setAttribute("role", "alert");
    document.body.prepend(bar);
  }
  bar.className = "save-problem-bar " + (kind === "offline" ? "warn" : "error");
  bar.textContent = "⚠️ " + msg;
}
window.__saveProblem = saveProblem; // usato solo per prove manuali dalla console

function cloudBackend(cid, uid, initial) {
  const timers = {};
  const base = { ...(initial || {}) };   // ultima versione nota del cloud, per chiave
  const pending = {};                    // ultimo valore locale da salvare, per chiave
  const ref = (key) => doc(db, "companies", cid, "state", key);

  const failed = {}; // chiavi il cui ultimo salvataggio non e' riuscito
  const retryTimers = {};
  async function flush(key) {
    const local = pending[key];
    if (local == null) return;
    delete pending[key];
    try {
      const merged = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(key));
        const remote = snap.exists() ? snap.data().data : null;
        const value = remote == null ? local : mergeById(base[key], local, remote);
        tx.set(ref(key), { data: value, updatedAt: serverTimestamp(), updatedBy: uid });
        return value;
      });
      base[key] = merged;
      delete failed[key];
      if (!Object.keys(failed).length) saveProblem(null);
      if (!pending[key]) TenantStore.applyRemote(key, merged);
    } catch (e) {
      console.warn("salvataggio non riuscito", key, e);
      failed[key] = true;
      if (e && e.code === "permission-denied") {
        // rifiuto definitivo: le modifiche restano solo su questo dispositivo finche' non si risolve
        saveProblem(planStatus().over ? "over" : "denied");
      } else {
        // rete assente o servizio non raggiungibile: si riprova da soli
        if (pending[key] == null) pending[key] = local;
        saveProblem("offline");
        clearTimeout(retryTimers[key]);
        retryTimers[key] = setTimeout(() => flush(key), 15000);
      }
    }
  }
  window.addEventListener("online", () => { for (const k of Object.keys(pending)) flush(k); });

  // Aggiornamenti in tempo reale dagli altri dispositivi dell'azienda
  for (const key of STATE_KEYS) {
    onSnapshot(ref(key), (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites || pending[key]) return;
      const value = snap.data().data;
      base[key] = value;
      TenantStore.applyRemote(key, value);
    }, (e) => console.warn("ascolto aggiornamenti", key, e));
  }

  return {
    save(key, value) { // scrittura ritardata (debounce) per non sovraccaricare Firestore
      pending[key] = value;
      clearTimeout(timers[key]);
      timers[key] = setTimeout(() => flush(key), 600);
    },
    remove(key) { deleteDoc(ref(key)).catch(() => undefined); },
  };
}

// L'admin riallinea il contatore dei membri (aziende create prima dei piani a fasce, membri rimossi)
async function recountMembers() {
  if (!session || session.role !== "admin") return;
  try {
    const snap = await getDocs(collection(db, "companies", session.companyId, "members"));
    const n = snap.size || 1;
    if (n !== session.plan.memberCount || !session.plan.hasMemberCount) {
      await setDoc(doc(db, "companies", session.companyId), { memberCount: n }, { merge: true });
      session.plan.memberCount = n;
      session.plan.hasMemberCount = true;
      refreshPlanPill();
    }
  } catch (e) { console.warn("conteggio membri", e); }
}

// ---------- avvio applicazione ----------
async function bootstrapUser(user) {
  screen(`<h2>${t("Caricamento…")}</h2>`);
  const u = await getDoc(doc(db, "users", user.uid));
  if (!u.exists()) return showJoinOrCreate();
  const { companyId, role } = u.data();
  let loaded;
  try { loaded = await loadCompany(companyId); }
  catch (e) { return showLogin(t("Impossibile caricare i dati dell'azienda:") + " " + errText(e)); }
  window.COMPANY = loaded.company;
  TenantStore.attach(cloudBackend(companyId, user.uid, loaded.shared), loaded.shared);
  session = { user, companyId, role, plan: loaded.plan, companyName: loaded.company.company?.name || t("Azienda") };
  try { await startApp(); }
  catch (e) {
    console.error(e);
    screen(`<h2>${t("Errore")}</h2><p class="auth-sub">${t("Impossibile avviare l'app con i dati dell'azienda. Riprova o contatta l'amministratore.")}</p><button class="auth-secondary" id="btnOut">${t("Esci")}</button>`);
    $("#btnOut").addEventListener("click", async () => { await signOut(auth); location.reload(); });
  }
}

async function startDemo() {
  window.COMPANY = window.buildDefaultCompany({
    companyName: t("Azienda Demo"), siteName: t("Sede principale"), alarmSystem: t("Centrale allarme"),
    operators: [1, 2, 3].map((n) => `${t("Operatore")} ${n}`),
  });
  const local = {}; // dati demo solo su questo dispositivo
  STATE_KEYS.forEach((k) => { const v = localStorage.getItem("demo_" + k); if (v) local[k] = v; });
  TenantStore.attach({
    save: (k, v) => localStorage.setItem("demo_" + k, v),
    remove: (k) => localStorage.removeItem("demo_" + k),
  }, local);
  session = null;
  await startApp(true);
}

async function startApp(demo = false) {
  closeScreen();
  await loadAppScripts();
  window.startReperibilitaApp();
  window.AdsManager = { onNavigate: () => { trackAdAction(); webStore.onNavigate(); } };
  addAccountButton(demo);
  addPlanPill();
  installDebugToggle(document.querySelector(".mm-brand-box"), t);
  if (demo) {
    const bar = document.createElement("div");
    bar.className = "demo-bar";
    bar.innerHTML = `${t("Modalità demo: dati generici, salvati solo su questo dispositivo.")} <button id="demoLogin">${t("Accedi / Registrati")}</button>`;
    document.body.prepend(bar);
    bar.querySelector("#demoLogin").addEventListener("click", () => location.reload());
  } else {
    recountMembers();
    if (session.role === "admin") syncPurchases().then((changed) => { if (changed) location.reload(); });
  }
  // Pubblicità solo nel piano gratuito e se questo dispositivo non ha comprato il Pro
  await Promise.race([refreshDevicePro(), sleep(4000)]);
  const adFree = !planStatus().ads || deviceOwnsPro;
  if (native) {
    await startAds({ adFree, onReady: (AdMob, events) => attachAdMobListeners(AdMob, events) });
    initReferral();
    if (canEnterCode()) addReferralHint();
  } else {
    webStore.startWebAds({ adFree });
  }
}

// ---------- piano dell'azienda ----------
function companyTier() {
  const p = session && session.plan;
  if (!p) return deviceOwnsPro ? "pro" : "free";
  if (p.expiresAt > Date.now() && SUB_TIER[p.subProduct]) return SUB_TIER[p.subProduct];
  if (p.pro) return "pro";
  return "free";
}

function planStatus() {
  const tier = companyTier();
  const info = TIERS[tier];
  const members = session ? session.plan.memberCount : 1;
  const limitLabel = info.limit >= UNLIMITED ? "∞" : info.limit;
  return {
    tier, ads: info.ads, limit: info.limit, members,
    over: members > info.limit,
    label: session ? `${t(info.name)} · ${members}/${limitLabel} ${t("membri")}` : `${t("Demo")} · ${t(info.name)}`,
  };
}

function addPlanPill() {
  const host = document.querySelector(".header-container") || document.body;
  const b = document.createElement("button");
  b.id = "planPill";
  b.addEventListener("click", showPaywall);
  host.appendChild(b);
  refreshPlanPill();
}
function refreshPlanPill() {
  const b = document.getElementById("planPill");
  if (!b) return;
  const st = planStatus();
  b.className = "plan-pill plan-" + (st.over ? "expired" : st.tier === "free" ? "trial" : "active");
  b.textContent = st.over ? `⚠️ ${st.label}` : st.label;
}

// Registra il piano sull'azienda (StoreKit 2 / Google Play hanno gia' validato l'acquisto sul dispositivo)
async function recordSubscription(tx) {
  let productId, expires = 0, orig = "";
  if (typeof tx === "string") {
    const parts = tx.split(".");
    if (parts.length !== 3) throw new Error(t("Transazione non valida."));
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(decodeURIComponent(escape(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)))));
    if (p.bundleId && p.bundleId !== "com.ikonet.reperibile") throw new Error(t("Transazione di un'altra app."));
    productId = p.productId; expires = Number(p.expiresDate || 0); orig = String(p.originalTransactionId || "");
  } else {
    productId = tx.productIdentifier;
    expires = tx.expirationDate ? new Date(tx.expirationDate).getTime() : 0;
    if (!expires && tx.purchaseDate) { // Google Play: scadenza dal periodo del piano
      const start = new Date(tx.purchaseDate).getTime();
      expires = start + (String(productId).endsWith("annual") ? 366 : 32) * 86400000;
    }
    orig = String(tx.orderId || tx.transactionId || tx.purchaseToken || "").slice(0, 200);
  }
  if (!SUB_TIER[productId]) throw new Error(t("Prodotto non riconosciuto."));
  if (!expires || expires <= Date.now()) throw new Error(t("Abbonamento non attivo."));
  await setDoc(doc(db, "companies", session.companyId, "state", "subscription"), {
    expiresAt: Timestamp.fromMillis(expires), productId,
    originalTransactionId: orig, updatedAt: serverTimestamp(), updatedBy: session.user.uid,
  });
  session.plan.subProduct = productId;
  session.plan.expiresAt = expires;
}

async function recordPro(tx) {
  const id = String((tx && (tx.transactionId || tx.orderId || tx.purchaseToken)) || "device").slice(0, 200);
  await setDoc(doc(db, "companies", session.companyId, "state", "pro"), {
    productId: PRO_PRODUCT, transactionId: id, updatedAt: serverTimestamp(), updatedBy: session.user.uid,
  });
  session.plan.pro = true;
}

const isValidSub = (p) => SUB_TIER[p.productIdentifier] && (p.jwsRepresentation || p.purchaseToken || p.orderId)
  && (p.isActive || (p.expirationDate && new Date(p.expirationDate) > new Date()) || (platform === "android" && p.purchaseState !== "0" && !p.expirationDate));
const ownsProIn = (list) => (list || []).some((p) => p.productIdentifier === PRO_PRODUCT && (platform !== "android" || p.purchaseState == null || p.purchaseState === "1" || p.purchaseState === 1));

// Google Play rimborsa da solo gli acquisti non confermati (acknowledge) entro 3 giorni.
// L'auto-acknowledge di @capgo/native-purchases chiude il client di billing prima che la conferma
// arrivi: si conferma qui esplicitamente, aspettando l'esito, dopo l'acquisto e a ogni avvio.
async function acknowledgePending(purchases) {
  if (platform !== "android") return;
  for (const p of purchases || []) {
    if (!p || String(p.purchaseState) !== "1" || p.isAcknowledged !== false || !p.purchaseToken) continue;
    try { await NativePurchases.acknowledgePurchase({ purchaseToken: p.purchaseToken }); }
    catch (e) { console.warn("acknowledge acquisto", e); }
  }
}

async function refreshDevicePro() {
  try {
    if (native) {
      const { purchases } = await NativePurchases.getPurchases({ productType: "inapp" });
      await acknowledgePending(purchases);
      deviceOwnsPro = ownsProIn(purchases);
    } else {
      deviceOwnsPro = await webStore.ownsPro(PRO_PRODUCT);
    }
  } catch (e) { /* offline: niente Pro locale */ }
  refreshPlanPill();
}

// Sincronizza acquisti del dispositivo → azienda (solo admin). Restituisce true se il piano e' cambiato.
async function syncPurchases() {
  if (!session || session.role !== "admin") return false;
  const before = companyTier();
  try {
    if (native) {
      const { purchases } = await NativePurchases.getPurchases({ productType: "subs" });
      await acknowledgePending(purchases);
      const active = (purchases || []).filter(isValidSub);
      active.sort((a, b) => TIER_RANK.indexOf(SUB_TIER[b.productIdentifier]) - TIER_RANK.indexOf(SUB_TIER[a.productIdentifier])
        || new Date(b.expirationDate || 0) - new Date(a.expirationDate || 0));
      if (active.length && !(session.plan.expiresAt > Date.now() && session.plan.subProduct === active[0].productIdentifier)) {
        await recordSubscription(active[0].jwsRepresentation || active[0]);
      }
    } else if (webStore.available()) {
      // Microsoft Store: listPurchases contiene solo gli abbonamenti in corso → si rinnova la scadenza registrata
      const ids = await webStore.activeSubs(Object.keys(SUB_TIER));
      ids.sort((a, b) => TIER_RANK.indexOf(SUB_TIER[b]) - TIER_RANK.indexOf(SUB_TIER[a]));
      if (ids.length && !(session.plan.subProduct === ids[0] && session.plan.expiresAt > Date.now() + 7 * 86400000)) {
        await recordSubscription({ productIdentifier: ids[0], purchaseDate: new Date().toISOString(), orderId: "msstore-" + ids[0] });
      }
    }
    await Promise.race([refreshDevicePro(), sleep(4000)]);
    if (deviceOwnsPro && !session.plan.pro) await recordPro(null);
  } catch (e) { console.warn("sync acquisti", e); }
  return companyTier() !== before;
}

function planCard(id, title, price, note, extra = "") {
  return `<button class="plan-card" data-id="${esc(id)}" ${extra}><span class="plan-card-main"><strong>${esc(title)}</strong><small>${esc(note)}</small></span><span>${esc(price)}</span></button>`;
}

async function showPaywall() {
  const st = planStatus();
  const admin = !session || session.role === "admin";
  const storeOk = native || webStore.available();
  const limitTxt = (n) => (n >= UNLIMITED ? t("membri illimitati") : t("fino a {n} membri", { n }));
  screen(`
    <h2>${t("Piani Reperibilità Planner")}</h2>
    <p class="auth-sub">${t("Piano attuale")}: <strong>${esc(st.label)}</strong></p>
    ${st.over ? `<div class="auth-msg">${t("L'azienda ha {m} membri ma il piano ne consente {l}: scegli un piano più grande o rimuovi dei membri.", { m: st.members, l: st.limit })}</div>` : ""}
    <table class="plan-table">
      <tr><th>${t("Membri")}</th><th>${t("Piano")}</th><th>${t("Prezzo")}</th></tr>
      <tr><td>1–5</td><td>${t("Gratis")}</td><td>${t("con pubblicità")}</td></tr>
      <tr><td>1–5</td><td>Pro</td><td>2,99 € ${t("una tantum")}</td></tr>
      <tr><td>6–15</td><td>Team 15</td><td>4,99 €/${t("mese")}</td></tr>
      <tr><td>16–30</td><td>Team 30</td><td>9,99 €/${t("mese")}</td></tr>
      <tr><td>31+</td><td>${t("Illimitato")}</td><td>19,99 €/${t("mese")}</td></tr>
    </table>
    <p class="auth-sub">${t("Tutti i piani a pagamento tolgono la pubblicità per tutti i membri dell'azienda. Annuale = 2 mesi gratis.")}</p>
    <div id="plans" class="plan-cards"></div>
    <div class="auth-error" id="err"></div>
    ${storeOk && admin ? `<button class="auth-secondary" id="btnRestore">${t("Ripristina acquisti")}</button>` : ""}
    <p class="paywall-legal">${t("Gli abbonamenti si rinnovano automaticamente alla fine di ogni periodo (mensile o annuale) salvo disdetta almeno 24 ore prima della scadenza. Il pagamento viene addebitato sul tuo account dello store alla conferma dell'acquisto. Puoi gestire o annullare l'abbonamento dalle impostazioni del tuo account. Il Pro è un acquisto unico, senza rinnovo.")}
      <br><a href="${platform === "ios" ? "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" : platform === "android" ? "https://play.google.com/intl/it/about/play-terms/" : "https://learn.microsoft.com/legal/windows/standard-application-license-terms"}" target="_blank" rel="noopener">${t("Condizioni d'uso")}</a> · <a href="${esc(privacyUrl())}" target="_blank" rel="noopener">${t("Privacy")}</a></p>
    <button class="auth-link" id="btnClose">${t("Chiudi")}</button>`);
  $("#btnClose").addEventListener("click", closeScreen);
  const plansBox = $("#plans");
  if (!admin) { plansBox.innerHTML = `<p class="auth-sub">${t("Solo l'amministratore dell'azienda può gestire il piano.")}</p>`; return; }
  if (!storeOk) { plansBox.innerHTML = `<p class="auth-sub">${t("I piani si acquistano dall'app per iPhone, Android o Windows.")}</p>`; return; }

  const r = $("#btnRestore");
  if (r) r.addEventListener("click", async () => {
    $("#err").textContent = t("Ripristino in corso…");
    if (native) { try { await NativePurchases.restorePurchases(); } catch (e) { /* sincronizza comunque */ } }
    const changed = session ? await syncPurchases() : (await refreshDevicePro(), deviceOwnsPro);
    if (changed || deviceOwnsPro) { alert(t("Acquisti ripristinati.")); location.reload(); }
    else $("#err").textContent = t("Nessun acquisto attivo trovato.");
  });

  const cards = [];
  // Pro una tantum: ha senso finché l'azienda resta entro 5 membri
  const proOwned = st.tier !== "free" || deviceOwnsPro;
  try {
    const pro = native
      ? (await NativePurchases.getProduct({ productIdentifier: PRO_PRODUCT, productType: "inapp" })).product
      : await webStore.details(PRO_PRODUCT);
    if (pro && !proOwned && st.members <= FREE_LIMIT) {
      cards.push(planCard(PRO_PRODUCT, "Pro", pro.priceString, `${t("Senza pubblicità")} · ${limitTxt(FREE_LIMIT)} · ${t("una tantum")}`, 'data-kind="inapp"'));
    }
  } catch (e) { /* Pro non disponibile */ }
  if (session) {
    try {
      const products = native
        ? (await NativePurchases.getProducts({ productIdentifiers: SUBS_FOR_SALE, productType: "subs" })).products || []
        : await webStore.detailsMany(SUBS_FOR_SALE);
      const curRank = TIER_RANK.indexOf(st.tier);
      products
        .filter((p) => TIER_RANK.indexOf(SUB_TIER[p.identifier]) >= Math.max(curRank, 2))
        .sort((a, b) => TIER_RANK.indexOf(SUB_TIER[a.identifier]) - TIER_RANK.indexOf(SUB_TIER[b.identifier]) || a.price - b.price)
        .forEach((p) => {
          const tier = SUB_TIER[p.identifier];
          const annual = p.identifier.endsWith("annual");
          cards.push(planCard(p.identifier, `${t(TIERS[tier].name)} · ${annual ? t("Annuale") : t("Mensile")}`,
            `${p.priceString} / ${annual ? t("anno") : t("mese")}`, `${limitTxt(TIERS[tier].limit)} · ${t("Senza pubblicità")}`, 'data-kind="subs"'));
        });
    } catch (e) { /* abbonamenti non disponibili */ }
  } else {
    cards.push(`<p class="auth-sub">${t("Per i piani Team crea un account e registra la tua azienda.")}</p>`);
  }
  plansBox.innerHTML = cards.length ? cards.join("") : `<p class="auth-sub">${t("Prodotti non disponibili al momento. Riprova più tardi.")}</p>`;
  root.querySelectorAll(".plan-card").forEach((btn) => btn.addEventListener("click", () => buy(btn.dataset.id, btn.dataset.kind)));
}

async function buy(id, kind) {
  const err = $("#err");
  err.textContent = t("Acquisto in corso…");
  try {
    let tx;
    if (native) {
      tx = kind === "subs"
        ? await NativePurchases.purchaseProduct({ productIdentifier: id, planIdentifier: id.endsWith("annual") ? "annual" : "monthly", productType: "subs" })
        : await NativePurchases.purchaseProduct({ productIdentifier: id, productType: "inapp", quantity: 1 });
      await acknowledgePending([tx]);
    } else {
      const ok = await webStore.buy(id);
      if (!ok) { err.textContent = ""; return; }
      tx = kind === "subs"
        ? { productIdentifier: id, purchaseDate: new Date().toISOString(), orderId: "msstore-" + Date.now() }
        : { productIdentifier: id, transactionId: "msstore" };
    }
    if (kind === "subs") await recordSubscription(tx.jwsRepresentation || tx);
    else { deviceOwnsPro = true; if (session) await recordPro(tx); }
    trackPurchase();
    await disableAds();
    webStore.disableWebAds();
    alert(t("Acquisto completato. Grazie!"));
    location.reload();
  } catch (e) { err.textContent = /cancel/i.test(e?.message || "") ? "" : errText(e); }
}

// ---------- codice invito ambasciatori (programma partner Ikonet) ----------
function addReferralHint() {
  const host = document.querySelector(".header-container") || document.body;
  const b = document.createElement("button");
  b.className = "plan-pill";
  b.id = "refPill";
  b.textContent = "🎁 " + t("Hai un codice invito?");
  b.addEventListener("click", showReferralForm);
  host.appendChild(b);
}
function showReferralForm() {
  screen(`
    <h2>🎁 ${t("Codice invito")}</h2>
    <p class="auth-sub">${t("Se qualcuno ti ha consigliato l'app, inserisci il suo codice. Facoltativo: non sblocca nulla, serve solo a ringraziare chi ti ha invitato.")}</p>
    <form id="refForm">
      <label>${t("Codice")}<input id="refCode" maxlength="20" autocapitalize="characters" required></label>
      <div class="auth-error" id="err"></div>
      <button class="auth-primary" type="submit">${t("Invia")}</button>
    </form>
    <button class="auth-link" id="btnClose">${t("Chiudi")}</button>`);
  $("#btnClose").addEventListener("click", closeScreen);
  $("#refForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await submitReferralCode($("#refCode").value.trim().toUpperCase()).catch((er) => ({ ok: false, error: er?.message }));
    if (res && res.ok) {
      alert(t("Grazie! Codice registrato."));
      document.getElementById("refPill")?.remove();
      closeScreen();
    } else $("#err").textContent = t("Codice non valido.");
  });
}

// ---------- account ----------
function addAccountButton(demo) {
  const host = document.querySelector(".header-container") || document.body;
  const btn = document.createElement("button");
  btn.className = "account-btn";
  btn.textContent = demo ? "👤 " + t("Demo") : "👤 " + t("Account");
  btn.addEventListener("click", () => (demo ? showDemoAccount() : showAccount()));
  host.appendChild(btn);
}

function showDemoAccount() {
  screen(`
    <h2>${t("Modalità demo")}</h2>
    <p class="auth-sub">${t("Modalità demo: dati generici, salvati solo su questo dispositivo.")}</p>
    <button class="auth-primary" id="btnLogin">${t("Accedi / Registrati")}</button>
    <button class="auth-secondary" id="btnPlan">${t("Piani e prezzi")}</button>
    ${langSelect()}
    <button class="auth-link" id="btnClose">${t("Chiudi")}</button>`);
  bindLangSelect();
  $("#btnLogin").addEventListener("click", () => location.reload());
  $("#btnPlan").addEventListener("click", showPaywall);
  $("#btnClose").addEventListener("click", closeScreen);
}

async function showAccount() {
  const s = session;
  const admin = s.role === "admin";
  const st = planStatus();
  screen(`
    <h2>${esc(s.companyName)}</h2>
    <p class="auth-sub">${esc(s.user.email)} · ${admin ? t("Amministratore") : t("Operatore")}</p>
    <p class="auth-sub">${t("Piano")}: <strong>${esc(st.label)}</strong></p>
    ${admin ? `
      <h3>${t("Inviti")}</h3>
      <p class="auth-sub">${t("Genera un codice per far entrare un collega nella tua azienda (valido 14 giorni, monouso).")}</p>
      <button class="auth-secondary" id="btnInvite">${t("Genera codice invito")}</button>
      <div id="inviteOut" class="invite-out"></div>
      <h3>${t("Membri")}</h3><ul id="members" class="member-list"></ul>
      <h3>${t("Dati")}</h3>
      <button class="auth-secondary" id="btnExport">${t("Esporta dati (JSON)")}</button>
      <label class="auth-file">${t("Importa dati (JSON)")}<input type="file" id="importFile" accept="application/json"></label>` : ""}
    <button class="auth-secondary" id="btnPlan">${t("Piani e prezzi")}</button>
    ${privacyOptionsRequired() ? `<button class="auth-secondary" id="btnPrivacy">${t("Opzioni privacy")}</button>` : ""}
    ${langSelect()}
    <div class="auth-error" id="err"></div>
    <button class="auth-secondary" id="btnLogout">${t("Esci")}</button>
    <button class="auth-danger" id="btnDelete">${t("Elimina il mio account")}</button>
    <button class="auth-link" id="btnClose">${t("Chiudi")}</button>`);
  bindLangSelect();
  $("#btnClose").addEventListener("click", closeScreen);
  $("#btnPlan").addEventListener("click", showPaywall);
  $("#btnPrivacy")?.addEventListener("click", showPrivacyOptions);
  $("#btnLogout").addEventListener("click", async () => { await signOut(auth); location.reload(); });
  $("#btnDelete").addEventListener("click", deleteAccountFlow);
  if (!admin) return;

  $("#btnInvite").addEventListener("click", async () => {
    const cur = planStatus();
    if (cur.members >= cur.limit) {
      $("#inviteOut").innerHTML = `<span class="auth-error">${t("Hai raggiunto il limite di {l} membri del piano {p}.", { l: cur.limit, p: t(TIERS[cur.tier].name) })}</span>
        <button class="auth-primary" id="btnUpgrade">${t("Passa a un piano più grande")}</button>`;
      $("#btnUpgrade").addEventListener("click", showPaywall);
      return;
    }
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => chars[b % chars.length]).join("");
    try {
      await setDoc(doc(db, "invites", code), {
        companyId: s.companyId, role: "operator", createdBy: s.user.uid, used: false,
        expiresAt: Timestamp.fromMillis(Date.now() + 14 * 86400000),
      });
      $("#inviteOut").innerHTML = `${t("Codice")}: <strong>${esc(code)}</strong>`;
    } catch (e) { $("#err").textContent = errText(e); }
  });
  $("#btnExport").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({
      company: window.COMPANY.company, depositi: window.COMPANY.depositi, sensors: window.COMPANY.sensors,
      operators: JSON.parse(TenantStore.getItem("mm_operators_v1") || "[]"),
      shifts: JSON.parse(TenantStore.getItem("mm_shifts_v1") || "[]"),
    }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "dati-azienda.json"; a.click();
  });
  $("#importFile").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      if (f.size > 900000) throw { message: t("File troppo grande (max 900 KB).") };
      const d = JSON.parse(await f.text());
      if (!d.depositi || !Array.isArray(d.sensors) || !Array.isArray(d.operators) || !Array.isArray(d.shifts)) throw { message: t("Formato file non valido.") };
      if (!confirm(t("L'import sostituisce depositi, sensori, operatori e turni attuali dell'azienda. Continuare?"))) return;
      const c = TenantStore.clean(d);
      await saveState(s.companyId, "company", JSON.stringify({ company: c.company || { name: s.companyName }, depositi: c.depositi, sensors: c.sensors }), s.user.uid);
      await saveState(s.companyId, "mm_operators_v1", JSON.stringify(c.operators), s.user.uid);
      await saveState(s.companyId, "mm_shifts_v1", JSON.stringify(c.shifts), s.user.uid);
      location.reload();
    } catch (er) { $("#err").textContent = errText(er); }
  });
  renderMembers();
}

async function renderMembers() {
  const s = session;
  const list = $("#members");
  if (!list) return;
  try {
    const snap = await getDocs(collection(db, "companies", s.companyId, "members"));
    list.innerHTML = snap.docs.map((d) => `<li>${esc(d.data().email)} <em>${esc(t(d.data().role === "admin" ? "Amministratore" : "Operatore"))}</em>
      ${d.id !== s.user.uid ? `<button class="member-remove" data-uid="${esc(d.id)}" title="${esc(t("Rimuovi"))}">✖</button>` : ""}</li>`).join("");
    list.querySelectorAll(".member-remove").forEach((b) => b.addEventListener("click", async () => {
      if (!confirm(t("Rimuovere questo membro dall'azienda?"))) return;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, "companies", s.companyId, "members", b.dataset.uid));
        batch.update(doc(db, "companies", s.companyId), { memberCount: increment(-1) });
        await batch.commit();
        s.plan.memberCount = Math.max(1, s.plan.memberCount - 1);
        refreshPlanPill();
        renderMembers();
      } catch (e) { $("#err").textContent = errText(e); }
    }));
  } catch (e) { /* elenco non disponibile */ }
}

async function deleteAccountFlow() {
  const s = session;
  if (!confirm(t("Eliminare definitivamente il tuo account? L'operazione non è reversibile."))) return;
  const pwd = prompt(t("Per conferma inserisci la tua password:"));
  if (!pwd) return;
  try {
    await reauthenticateWithCredential(s.user, EmailAuthProvider.credential(s.user.email, pwd));
    const members = await getDocs(collection(db, "companies", s.companyId, "members"));
    const onlyMe = members.size === 1;
    if (onlyMe) { // ultimo membro: elimina anche i dati dell'azienda
      for (const k of ["company", ...STATE_KEYS]) await deleteDoc(doc(db, "companies", s.companyId, "state", k)).catch(() => undefined);
      await deleteDoc(doc(db, "companies", s.companyId)).catch(() => undefined); // finché sono ancora admin
      await deleteDoc(doc(db, "companies", s.companyId, "members", s.user.uid));
    } else {
      const batch = writeBatch(db);
      batch.delete(doc(db, "companies", s.companyId, "members", s.user.uid));
      batch.update(doc(db, "companies", s.companyId), { memberCount: increment(-1) });
      await batch.commit();
    }
    await deleteDoc(doc(db, "users", s.user.uid));
    await deleteUser(s.user);
    location.reload();
  } catch (e) { const el = document.getElementById("err"); if (el) el.textContent = errText(e); }
}

// ---------- ingresso ----------
let started = false;
let authResolved = false;
screen(`<h2>${t("Reperibilità Planner")}</h2><p class="auth-sub">${t("Caricamento…")}</p>`);
window.addEventListener("error", (e) => { if (!authResolved) showLogin(t("Errore di avvio:") + " " + (e.message || "?")); });
window.addEventListener("unhandledrejection", (e) => { if (!authResolved) showLogin(t("Errore di avvio:") + " " + (e.reason?.message || e.reason || "?")); });
setTimeout(() => { if (!authResolved) showLogin(t("Connessione lenta o assente: puoi riprovare o usare la demo.")); }, 8000);
onAuthStateChanged(auth, async (user) => {
  authResolved = true;
  if (started && !user) return location.reload();
  if (!user) return showLogin();
  if (started) return;
  started = true;
  try { await bootstrapUser(user); } catch (e) { started = false; showLogin(errText(e)); }
});
