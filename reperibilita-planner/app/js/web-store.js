/**
 * Versione web / app del Microsoft Store (PWA impacchettata con PWABuilder).
 * - Acquisti: Digital Goods API di Edge (add-on Partner Center con gli stessi ID degli store mobili:
 *   reperibile_pro = Durable, reperibile_team*_monthly|annual = abbonamenti).
 *   Nel browser normale getDigitalGoodsService non esiste: i piani si comprano dalle app.
 * - Pubblicità del piano gratuito: Native Banner Adsterra in un iframe (ad.html), come StreamTrack.
 *   La chiave arriva da APP_CONFIG.webAds.nativeKey (vuota = nessun annuncio).
 */
const BILLING = "https://store.microsoft.com/billing";
const cfg = (window.APP_CONFIG || {}).webAds || {};
let adsOn = false;

export const available = () => typeof window.getDigitalGoodsService === "function";
const service = () => window.getDigitalGoodsService(BILLING);

function toProduct(it) {
  const cur = (it.price && it.price.currency) || "EUR";
  const val = Number((it.price && it.price.value) || 0);
  let priceString = `${val} ${cur}`;
  try { priceString = new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "currency", currency: cur }).format(val); } catch (e) { /* formato base */ }
  return { identifier: it.itemId, title: it.title || it.itemId, price: val, priceString };
}

export async function detailsMany(skus) {
  if (!available()) return [];
  try { return (await (await service()).getDetails(skus)).map(toProduct); }
  catch (e) { console.warn("Microsoft Store", e); return []; }
}
export async function details(sku) { return (await detailsMany([sku]))[0] || null; }

export async function ownsPro(sku) {
  if (!available()) return false;
  try { return (await (await service()).listPurchases()).some((p) => p.itemId === sku); }
  catch (e) { return false; }
}

/** Abbonamenti attivi dell'account Microsoft (lo Store elenca solo i diritti in corso). */
export async function activeSubs(skus) {
  if (!available()) return [];
  try { return (await (await service()).listPurchases()).map((p) => p.itemId).filter((id) => skus.includes(id)); }
  catch (e) { return []; }
}

/** true se dopo il pagamento il prodotto risulta acquistato; false se l'utente annulla. */
export async function buy(sku) {
  const methods = [{ supportedMethods: BILLING, data: { sku } }];
  let request;
  try { request = new PaymentRequest(methods); }
  catch (_) { request = new PaymentRequest(methods, { total: { label: "Total", amount: { currency: "EUR", value: "0" } } }); }
  try {
    const response = await request.show();
    if (response.complete) await response.complete("success");
  } catch (e) {
    if (e && e.name === "AbortError") return false;
    throw e;
  }
  return ownsPro(sku);
}

/** Banner fisso in basso (solo piano gratuito, solo se è configurata una chiave Adsterra). */
export function startWebAds({ adFree }) {
  if (adFree || !cfg.nativeKey || document.getElementById("webAdSlot")) return;
  const slot = document.createElement("div");
  slot.id = "webAdSlot";
  slot.className = "web-ad-slot";
  const frame = document.createElement("iframe");
  frame.setAttribute("scrolling", "no");
  frame.setAttribute("title", "Ad");
  frame.src = "ad.html?k=" + encodeURIComponent(cfg.nativeKey);
  slot.appendChild(frame);
  document.body.appendChild(slot);
  document.documentElement.style.setProperty("--ad-banner-h", "120px");
  adsOn = true;
}

export function disableWebAds() {
  document.getElementById("webAdSlot")?.remove();
  document.documentElement.style.setProperty("--ad-banner-h", "0px");
  adsOn = false;
}

/** Ricarica il banner ogni 3 cambi scheda (nuova impressione, nessun popup). */
let nav = 0;
export function onNavigate() {
  if (!adsOn) return;
  nav += 1;
  if (nav % 3) return;
  const f = document.querySelector("#webAdSlot iframe");
  if (f) f.src = f.src;
}
