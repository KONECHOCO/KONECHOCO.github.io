// Programma ambasciatori Ikonet: configurazione per Reperibilità Planner (logica comune in referral-core.js).
// La chiave identifica l'app verso partner.ikonetsolutions.com, non è un segreto.
import { Capacitor } from "@capacitor/core";
import { configureReferral, getReferralState, canEnterCode as coreCanEnter, setReferralCode } from "./referral-core.js";

configureReferral({
  api: "https://partner.ikonetsolutions.com",
  key: "2dI8R0pbIqHEoUaXxoeJr7giZbSGNgtt",
  appId: "reperibile",
  appVersion: "1.1.0",
});

export { initReferral, trackPurchase, attachAdMobListeners } from "./referral-core.js";

/** Campo codice: solo nell'app, nei primi 7 giorni e finché non è stato accettato un codice. */
export const canEnterCode = () => Capacitor.isNativePlatform() && coreCanEnter(getReferralState());

/** Restituisce { ok, error } con error = invalid | network | expired. */
export async function submitReferralCode(code) {
  const res = await setReferralCode(code);
  return res === "ok" ? { ok: true } : { ok: false, error: res };
}
