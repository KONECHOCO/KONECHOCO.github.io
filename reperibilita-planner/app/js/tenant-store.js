/**
 * TenantStore: archivio dati dell'azienda corrente.
 * Le chiavi condivise (operatori, turni, registro) vivono nel cloud (Firestore) della sola azienda
 * dell'utente autenticato; in modalita' demo restano solo su questo dispositivo.
 * Le altre chiavi (preferenze del dispositivo) restano in localStorage.
 */
(function () {
  const SHARED_KEYS = ["mm_operators_v1", "mm_shifts_v1", "difarco_interventions_log_v1"];
  const cache = {};
  let backend = null; // { save(key, value), remove(key) }

  // Neutralizza caratteri HTML pericolosi nei dati testuali (difesa in profondita' contro XSS)
  function clean(v) {
    if (typeof v === "string") {
      return v.replace(/</g, "‹").replace(/>/g, "›").replace(/"/g, "″").replace(/`/g, "'");
    }
    if (Array.isArray(v)) return v.map(clean);
    if (v && typeof v === "object") {
      const o = {};
      for (const k of Object.keys(v)) o[k] = clean(v[k]);
      return o;
    }
    return v;
  }

  window.TenantStore = {
    clean,
    isShared: (k) => SHARED_KEYS.includes(k),
    attach(be, initial) {
      backend = be;
      for (const k of Object.keys(cache)) delete cache[k];
      Object.assign(cache, initial || {});
    },
    getItem(key) {
      if (!SHARED_KEYS.includes(key)) return localStorage.getItem(key);
      return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null;
    },
    setItem(key, value) {
      if (!SHARED_KEYS.includes(key)) return localStorage.setItem(key, value);
      let safe = value;
      try { safe = JSON.stringify(clean(JSON.parse(value))); } catch (e) { /* valore non JSON */ }
      cache[key] = safe;
      if (backend) backend.save(key, safe);
    },
    // Dato arrivato dal cloud (altro dispositivo o fusione dopo un salvataggio): aggiorna la cache
    // senza riscriverlo e avvisa i moduli, che ricaricano la loro copia in memoria.
    applyRemote(key, value) {
      if (!SHARED_KEYS.includes(key) || cache[key] === value) return;
      cache[key] = value;
      window.dispatchEvent(new CustomEvent("tenantDataChanged", { detail: { key } }));
      if (key === "mm_operators_v1") {
        try { window.dispatchEvent(new CustomEvent("operatorsUpdated", { detail: JSON.parse(value) })); } catch (e) { /* ignora */ }
      }
    },
    removeItem(key) {
      if (!SHARED_KEYS.includes(key)) return localStorage.removeItem(key);
      delete cache[key];
      if (backend) backend.remove(key);
    },
  };
})();
