/**
 * OPERATORI E TURNI - caricati dall'azienda dell'utente (vedi js/boot.js).
 */
const DEFAULT_OPERATORS = window.COMPANY.operators;
const INITIAL_SHIFTS = window.COMPANY.shifts;

function getStoredOperators() {
  const saved = TenantStore.getItem("mm_operators_v1");
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error("Errore lettura operatori", e);
    }
  }
  return [...DEFAULT_OPERATORS];
}

function saveStoredOperators(operators) {
  TenantStore.setItem("mm_operators_v1", JSON.stringify(operators));
  window.dispatchEvent(new CustomEvent("operatorsUpdated", { detail: operators }));
}

let TECHNICIANS = getStoredOperators();
