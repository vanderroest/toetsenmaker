// Testdatabase in het geheugen (alleen voor lokaal testen: test/demo.html). Bootst de regels van de echte database na.
window.TM_DB_MOCK = function () {
  const T = { instellingen: [{ sleutel: 'drempel_dubbel', waarde: 0.8 }, { sleutel: 'drempel_lijkt', waarde: 0.55 }, { sleutel: 'minuten_per_punt', waarde: 2 }],
    lesbrieven: [], hoofdstukken: [], leerdoelen: [], opgaven_toets: [], opgaven_proef: [], opgave_versies: [], mappen: [], sjablonen: [], toetsen: [], toets_opgaven: [], logboek: [] };
  const fig = new Map(), maat = new Map();
  const uuid = () => crypto.randomUUID();
  const key = { lesbrieven: r => r.code, leerdoelen: r => r.code, opgaven_toets: r => r.id, opgaven_proef: r => r.id, hoofdstukken: r => r.lesbrief_code + '|' + r.nummer, instellingen: r => r.sleutel };
  const kopie = x => JSON.parse(JSON.stringify(x));
  const tbl = b => b === 'proef' ? 'opgaven_proef' : 'opgaven_toets';
  function upsert(t, rijen) {
    for (const r of rijen) {
      if (t === 'opgaven_toets' && T.opgaven_proef.some(x => x.id === r.id)) throw new Error(`Opgave ${r.id} staat in de proefbank en kan nooit in de toetsbank komen`);
      if (t === 'opgaven_proef' && T.opgaven_toets.some(x => x.id === r.id)) throw new Error(`Opgave ${r.id} staat in de toetsbank`);
      const i = T[t].findIndex(x => key[t](x) === key[t](r));
      if (i >= 0) T[t][i] = { ...T[t][i], ...kopie(r) }; else T[t].push(kopie(r));
    }
  }
  const lijstKol = o => { const { data, zoektekst, ...r } = o; return kopie({ ...r, vergelijkbaar: (data && data.vergelijkbaar) || [] }); };
  return {
    echt: false,
    async instellingen() { return Object.fromEntries(T.instellingen.map(x => [x.sleutel, x.waarde])); },
    async zetInstelling(sleutel, waarde) { upsert('instellingen', [{ sleutel, waarde }]); },
    async lesbrieven() { return kopie(T.lesbrieven); },
    async hoofdstukken() { return kopie(T.hoofdstukken); },
    async leerdoelen() { return kopie(T.leerdoelen); },
    async opgavenLijst(b) { return T[tbl(b)].map(lijstKol).sort((a, c) => a.id.localeCompare(c.id)); },
    async opgaven(b, ids) { return kopie(T[tbl(b)].filter(o => ids.includes(o.id))); },
    async zoekTekst(b, z) { return T[tbl(b)].filter(o => o.zoektekst.includes(z.toLowerCase())).map(o => o.id); },
    async upsert(t, r) { upsert(t, r); },
    async upsertOpgaven(b, r) { upsert(tbl(b), r); },
    async bewaarVersie() {},
    async toetsen() { return kopie(T.toetsen).map(t => ({ ...t, toets_opgaven: [{ count: T.toets_opgaven.filter(x => x.toets_id === t.id).length }] })).sort((a, b) => b.bijgewerkt_op.localeCompare(a.bijgewerkt_op)); },
    async toets(id) { return kopie(T.toetsen.find(t => t.id === id)); },
    async toetsOpgavenVan(ids) { return kopie(T.toets_opgaven.filter(x => ids.includes(x.toets_id))); },
    async toetsOpgaven(id) { return kopie(T.toets_opgaven.filter(x => x.toets_id === id).sort((a, b) => a.volgorde - b.volgorde)); },
    async nieuweToets(t) { const r = { id: uuid(), versie: 'A', taxonomie: 'geen', status: 'concept', toetsstof: [], voorblad: { papier: 'lijntjespapier', hulpmiddelen: ['woordenboek Nederlands', 'niet-grafische rekenmachine'], extra: '' }, aangemaakt_op: new Date().toISOString(), bijgewerkt_op: new Date().toISOString(), ...t }; T.toetsen.push(r); return kopie(r); },
    async bewaarToets(id, v) { const t = T.toetsen.find(x => x.id === id); if (v.type && v.type !== t.type) throw new Error('Het type kan niet worden gewijzigd'); Object.assign(t, kopie(v), { bijgewerkt_op: new Date().toISOString() }); },
    async verwijderToets(id) { T.toetsen = T.toetsen.filter(t => t.id !== id); T.toets_opgaven = T.toets_opgaven.filter(x => x.toets_id !== id); },
    async zetToetsOpgaven(id, type, regels) {
      const t = T.toetsen.find(x => x.id === id);
      regels.forEach(r => { if (type !== t.type) throw new Error('Een opgave uit de proefbank kan nooit in een toets worden opgenomen'); if (!T[tbl(type)].some(o => o.id === r.id)) throw new Error('Opgave niet in de juiste bank: ' + r.id); });
      T.toets_opgaven = T.toets_opgaven.filter(x => x.toets_id !== id).concat(regels.map((r, i) => ({ id: uuid(), toets_id: id, volgorde: i, [type === 'toets' ? 'opgave_toets_id' : 'opgave_proef_id']: r.id, weggelaten_vragen: r.weggelaten || [] })));
    },
    async markeerAfgenomen(id, datum, wie) {
      const t = T.toetsen.find(x => x.id === id);
      T.toets_opgaven.filter(x => x.toets_id === id).forEach(x => { const o = T[tbl(t.type)].find(o => o.id === (x.opgave_toets_id || x.opgave_proef_id)); x.snapshot = { ...kopie(o.data), id: o.id, titel: o.titel, bank: t.type }; });
      Object.assign(t, { status: 'afgenomen', afgenomen_op: datum, bijgewerkt_door: wie });
    },
    async vrijgeven(id, ids, wie) {
      const t = T.toetsen.find(x => x.id === id);
      if (t.type !== 'toets' || !['afgenomen', 'vrijgegeven'].includes(t.status)) throw new Error('Vrijgeven kan alleen na afname');
      let n = 0;
      for (const oid of ids) {
        T.toets_opgaven.forEach(x => { if (x.opgave_toets_id === oid && x.snapshot) x.opgave_toets_id = null; });
        T.toets_opgaven = T.toets_opgaven.filter(x => x.opgave_toets_id !== oid);
        const o = T.opgaven_toets.find(x => x.id === oid); if (!o) continue;
        T.opgaven_toets = T.opgaven_toets.filter(x => x.id !== oid);
        T.opgaven_proef.push({ ...o, herkomst: (o.herkomst || '') + ' · vrijgegeven uit toets', data: { ...o.data, figuren_bucket: 'tm-toets' } }); n++;
      }
      t.status = 'vrijgegeven'; return n;
    },
    async vergelijk() { return []; },
    async sjablonen() { return kopie(T.sjablonen); },
    async nieuwSjabloon(r) { const x = { id: uuid(), aangemaakt_op: new Date().toISOString(), ...kopie(r) }; T.sjablonen.push(x); return kopie(x); },
    async hernoemSjabloon(id, naam) { T.sjablonen.find(x => x.id === id).naam = naam; },
    async verwijderSjabloon(id) { T.sjablonen = T.sjablonen.filter(x => x.id !== id); },
    async mappen() { return kopie(T.mappen); },
    async nieuweMap(naam, parent_id) { const m = { id: uuid(), naam, parent_id }; T.mappen.push(m); return m; },
    async hernoemMap(id, naam) { T.mappen.find(m => m.id === id).naam = naam; },
    async verwijderMap(id) { T.mappen = T.mappen.filter(m => m.id !== id); T.toetsen.forEach(t => { if (t.map_id === id) t.map_id = null; }); },
    async log(wie, actie, object, details) { T.logboek.unshift({ op: new Date().toISOString(), wie, actie, object, details }); },
    async logboek() { return kopie(T.logboek); },
    async uploadFiguur(bucket, pad, bestand) { fig.set(bucket + '/' + pad, URL.createObjectURL(bestand)); maat.set(bucket + '/' + pad, bestand.size); },
    async figurenLijst(bank) { const p = 'tm-' + bank + '/'; return new Map([...maat].filter(([k]) => k.startsWith(p)).map(([k, v]) => [k.slice(p.length), v])); },
    async kopieerFiguur(van, pad, naar) { if (fig.has(van + '/' + pad)) fig.set(naar + '/' + pad, fig.get(van + '/' + pad)); },
    figuurUrl: (bucket, pad) => fig.get(bucket + '/' + pad) || `data:,ontbreekt`,
    _T: T
  };
};
