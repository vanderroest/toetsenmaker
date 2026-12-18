// Automatisch toetsvoorstel op basis van de toetsmatrijs. Geen AI: een zoekalgoritme dat
// opgaven uit de bank combineert tot de matrijs zo goed mogelijk gevuld is.
//
// Invoer (alles al omgerekend door app.js):
//   kandidaten: [{ id, vragen: [{ nr, punten, cellen: [[sleutel, punten], ...] }], vergelijkbaar: [{ id, score }] }]
//   vast:       [{ id, weggelaten: [nr] , ...zelfde vorm als kandidaat }]  (blijven altijd staan, ongewijzigd)
//   doelen:     { sleutel: doelpunten }   (sleutel = "rij|kolom"; cellen zonder doel tellen als 0 met lager gewicht)
//   totaal:     doel voor het totaal aantal punten (optioneel)
//   opgaven:    [min, max] (optioneel),  vragen: [min, max] (optioneel)
//   losseVragen: mogen vragen worden weggelaten (min. 2 per opgave)
//   drempel:    gelijkenis vanaf waar twee opgaven niet samen mogen
//   seed:       voor variatie ("Ander voorstel"); vermijd: lijst eerdere voorstellen (arrays van id's)
(function (root) {
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function voorbereiden(inv) {
    const sleutels = new Map(); const idx = k => { if (!sleutels.has(k)) sleutels.set(k, sleutels.size); return sleutels.get(k); };
    Object.keys(inv.doelen).forEach(idx);
    const prep = o => ({ id: o.id, bron: o, examen: !!o.examen, maxWeg: o.maxWeg ?? Math.max(0, Math.min(Math.floor(o.vragen.length / 2), o.vragen.length - 2)),
      vragen: o.vragen.map(v => ({ nr: v.nr, punten: v.punten, vast: !!v.vast, cellen: v.cellen.map(([k, p]) => [idx(k), p]) })),
      verg: new Map((o.vergelijkbaar || []).map(v => [v.id, v.score])) });
    const kand = inv.kandidaten.map(prep), vast = (inv.vast || []).map(o => ({ ...prep(o), weg: new Set(o.weggelaten || []), vast: true }));
    const n = sleutels.size, doel = new Float64Array(n), gewicht = new Float64Array(n);
    for (let i = 0; i < n; i++) gewicht[i] = 0.6;
    Object.entries(inv.doelen).forEach(([k, d]) => { const i = sleutels.get(k); doel[i] = d; gewicht[i] = 1; });
    return { kand, vast, n, doel, gewicht, sleutels };
  }

  function maakRekenaar(P, inv) {
    const [omin, omax] = inv.opgaven || [], [vmin, vmax] = inv.vragen || [];
    const buiten = (x, lo, hi) => (lo && x < lo ? lo - x : 0) + (hi && x > hi ? x - hi : 0);
    // kosten van een selectie: [{ o, weg:Set }]
    function vector(sel) {
      const R = new Float64Array(P.n); let punten = 0, vragen = 0;
      sel.forEach(s => s.o.vragen.forEach(v => { if (s.weg.has(v.nr)) return; vragen++; punten += v.punten; v.cellen.forEach(([i, p]) => { R[i] += p; }); }));
      return { R, punten, vragen };
    }
    function kosten(sel) {
      const { R, punten, vragen } = vector(sel); let k = 0;
      for (let i = 0; i < P.n; i++) { const d = R[i] - P.doel[i]; k += P.gewicht[i] * d * d; }
      if (inv.totaal) k += 0.5 * (punten - inv.totaal) ** 2;
      k += 25 * buiten(sel.length, omin, omax) ** 2 + 4 * buiten(vragen, vmin, vmax) ** 2;
      if (inv.examen != null) k += 30 * (sel.filter(s => s.o.examen).length - inv.examen) ** 2;
      // voorkeur voor minder, grotere opgaven (zoals in echte toetsen): kleine straf per opgave, extra voor opgaven met minder dan 3 vragen
      sel.forEach(s => { k += 0.8; if (s.o.vragen.length - s.weg.size < 3) k += 1.5; });
      return k;
    }
    return { kosten, vector };
  }

  // zelfde bronopgave (origineel en nieuwe variant, bijv. LEV-01.04-ORIG en LEV-01.04-T) toetst hetzelfde: niet samen
  const bron = id => id.replace(/-(ORIG|P|T)$/, '');
  const conflict = (a, b, drempel) => bron(a.id) === bron(b.id) || (a.verg.get(b.id) || 0) >= drempel || (b.verg.get(a.id) || 0) >= drempel;

  function zoek(inv) {
    const P = voorbereiden(inv), { kosten } = maakRekenaar(P, inv);
    const drempel = inv.drempel ?? 0.55, maxOpg = (inv.opgaven && inv.opgaven[1]) || 12;
    const vermijd = (inv.vermijd || []).map(l => [...l].sort().join(','));

    // beste versie van opgave o (welke vragen weglaten) gegeven de rest van de selectie
    function bijsnijden(rest, o, start) {
      let weg = new Set(start || []), best = kosten([...rest, { o, weg }]);
      if (!inv.losseVragen) return { o, weg, k: best };
      for (;;) {
        let beter = null;
        o.vragen.forEach(v => {
          const w = new Set(weg); if (w.has(v.nr)) w.delete(v.nr); else { if (v.vast || w.size >= o.maxWeg || o.vragen.length - w.size <= 2) return; w.add(v.nr); }
          const k = kosten([...rest, { o, weg: w }]); if (k < best - 1e-9) { best = k; beter = w; }
        });
        if (!beter) return { o, weg, k: best };
        weg = beter;
      }
    }
    const vrij = (sel, c) => !sel.some(s => s.o.id === c.id || conflict(s.o, c, drempel));

    function eenRonde(r) {
      let sel = P.vast.map(v => ({ o: v, weg: v.weg, vast: true })), k = kosten(sel);
      // 1. gulzig opbouwen: telkens de opgave die de kosten het meest verlaagt (bij variatie: willekeurig uit de beste drie)
      while (sel.length < maxOpg) {
        const opties = [];
        P.kand.forEach(c => { if (!vrij(sel, c)) return; const b = bijsnijden(sel, c); if (b.k < k - 1e-9) opties.push(b); });
        if (!opties.length) break;
        opties.sort((a, b) => a.k - b.k);
        const keuze = r ? opties[Math.floor(r() * Math.min(3, opties.length))] : opties[0];
        sel.push({ o: keuze.o, weg: keuze.weg }); k = keuze.k;
      }
      // 2. verbeteren: wisselen, weghalen, toevoegen en opnieuw bijsnijden zolang het beter wordt
      for (let ronde = 0; ronde < 40; ronde++) {
        let beste = null;
        const probeer = (nieuw) => { const kk = kosten(nieuw); if (kk < (beste ? beste.k : k) - 1e-9) beste = { sel: nieuw, k: kk }; };
        sel.forEach((s, i) => {
          if (s.vast) return;
          const rest = sel.filter((_, j) => j !== i);
          probeer(rest);
          const b = bijsnijden(rest, s.o, s.weg); if (b.k < k - 1e-9) probeer([...rest.slice(0, i), { o: s.o, weg: b.weg }, ...rest.slice(i)]);
          P.kand.forEach(c => { if (!vrij(rest, c)) return; const b2 = bijsnijden(rest, c); if (b2.k < (beste ? beste.k : k) - 1e-9) beste = { sel: [...rest.slice(0, i), { o: c, weg: b2.weg }, ...rest.slice(i)], k: b2.k }; });
        });
        if (sel.length < maxOpg) P.kand.forEach(c => { if (!vrij(sel, c)) return; const b = bijsnijden(sel, c); if (b.k < (beste ? beste.k : k) - 1e-9) beste = { sel: [...sel, { o: c, weg: b.weg }], k: b.k }; });
        if (!beste) break;
        sel = beste.sel; k = beste.k;
      }
      return { sel, k };
    }

    const rondes = [];
    const aantal = inv.rondes || 6;
    for (let i = 0; i < aantal; i++) rondes.push(eenRonde(i === 0 && !inv.seed ? null : rng((inv.seed || 1) * 7919 + i)));
    rondes.sort((a, b) => a.k - b.k);
    const sig = x => x.sel.map(s => s.o.id).sort().join(',');
    const gekozen = rondes.find(x => !vermijd.includes(sig(x))) || rondes[0];
    return { selectie: gekozen.sel.map(s => ({ id: s.o.id, weggelaten: [...s.weg].sort((a, b) => a - b), vast: !!s.vast })), kosten: gekozen.k, nieuw: !vermijd.includes(sig(gekozen)) };
  }

  // alternatieven voor één opgave uit de huidige toets (index i), beste eerst
  function vervangers(inv, i, aantal = 3) {
    const drempel = inv.drempel ?? 0.55;
    // huidige opgaven en kandidaten samen voorbereiden, zodat alle cellen een index hebben
    const alle = voorbereiden({ ...inv, kandidaten: [...inv.kandidaten, ...inv.huidig.filter(h => !inv.kandidaten.some(c => c.id === h.id))], vast: [] });
    const rek = maakRekenaar(alle, inv);
    const opg = id => alle.kand.find(c => c.id === id);
    const sel = inv.huidig.map(h => ({ o: opg(h.id), weg: new Set(h.weggelaten || []) }));
    const rest = sel.filter((_, j) => j !== i), nu = rek.kosten(sel);
    const uit = [];
    alle.kand.forEach(c => {
      if (inv.huidig.some(h => h.id === c.id) || rest.some(s => conflict(s.o, c, drempel))) return;
      let weg = new Set(), best = rek.kosten([...rest, { o: c, weg }]);
      if (inv.losseVragen) for (;;) {
        let beter = null;
        c.vragen.forEach(v => { if (weg.has(v.nr) || v.vast || weg.size >= c.maxWeg || c.vragen.length - weg.size <= 2) return; const w = new Set(weg); w.add(v.nr); const k = rek.kosten([...rest, { o: c, weg: w }]); if (k < best - 1e-9) { best = k; beter = w; } });
        if (!beter) break; weg = beter;
      }
      uit.push({ id: c.id, weggelaten: [...weg].sort((a, b) => a - b), kosten: best, verschil: best - nu });
    });
    return uit.sort((a, b) => a.kosten - b.kosten).slice(0, aantal);
  }

  root.TM_VOORSTEL = { zoek, vervangers };
  if (typeof module !== 'undefined') module.exports = root.TM_VOORSTEL;
})(typeof window !== 'undefined' ? window : globalThis);
