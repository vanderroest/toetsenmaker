// Inlezen van de importbestanden (toetsenmaker-import-v1) en de figuren.
(function () {
  const C = window.TM_CONFIG;
  const prefix = code => String(code).split('.')[0];
  const opgPrefix = id => String(id).split('-')[0];
  const vakVan = code => /^BE/.test(code) ? 'bedrijfseconomie' : 'economie';

  function zoektekst(o) {
    return [o.titel, ...(o.context || []), ...o.vragen.map(v => (v.tussentekst || '') + ' ' + v.tekst)].join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function valideer(o, bank, bekend) {
    const fouten = [];
    if (o.bank && o.bank !== bank) fouten.push(`staat in de lijst opgaven_${bank}, maar heeft bank "${o.bank}"`);
    if (!Array.isArray(o.vragen) || !o.vragen.length) fouten.push('heeft geen vragen');
    let som = 0;
    (o.vragen || []).forEach(v => {
      if (!Number.isInteger(v.punten) || v.punten < 1) fouten.push(`vraag ${v.nr}: punten moeten een geheel getal ≥ 1 zijn`);
      const st = (v.antwoordmodel?.stappen || []).reduce((s, x) => s + (x.p || 0), 0);
      if (st !== v.punten) fouten.push(`vraag ${v.nr}: stappen (${st}) ≠ maximumscore (${v.punten})`);
      if (!(v.leerdoelen || []).length) fouten.push(`vraag ${v.nr}: geen leerdoel`);
      (v.leerdoelen || []).forEach(c => { if (!bekend.has(c)) fouten.push(`vraag ${v.nr}: onbekend leerdoel ${c}`); });
      som += v.punten || 0;
    });
    if (o.totaal_punten !== som) fouten.push(`totaal_punten (${o.totaal_punten}) ≠ som van de vragen (${som})`);
    return fouten;
  }

  async function leesBestanden(lijst, melding) {
    const json = [], figuren = new Map();
    for (const f of lijst) {
      const pad = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
      if (/\.json$/i.test(f.name)) json.push({ naam: f.name, tekst: await f.text() });
      else if (/\.png$/i.test(f.name) && /figuren\//i.test(pad)) figuren.set(pad.slice(pad.toLowerCase().lastIndexOf('figuren/')), f);
      else if (/\.zip$/i.test(f.name)) {
        if (!window.JSZip) throw new Error('Zip-bestanden kunnen niet worden gelezen (JSZip niet geladen).');
        melding(`${f.name} uitpakken…`);
        const zip = await JSZip.loadAsync(f);
        for (const naam of Object.keys(zip.files)) {
          const n = naam.replace(/\\/g, '/');
          if (/\.png$/i.test(n) && /figuren\//i.test(n)) figuren.set(n.slice(n.toLowerCase().lastIndexOf('figuren/')), await zip.files[naam].async('blob'));
          else if (/_import\.json$/i.test(n) || /leerdoelen.*\.json$/i.test(n)) json.push({ naam: n, tekst: await zip.files[naam].async('string') });
        }
      }
    }
    return { json, figuren };
  }

  /** Analyseert de bestanden en geeft een plan terug (nog niets opgeslagen).
   *  aanwezig = wat er al in de database staat: { leerdoelen: Map, figuren: { toets: Map(pad → grootte), proef: Map } } */
  function analyseer({ json, figuren }, aanwezig = {}) {
    const inDb = f => aanwezig.figuren && aanwezig.figuren[f.bank] ? aanwezig.figuren[f.bank].get(f.pad.replace(/^figuren\//, '')) : undefined;
    const leerdoelen = new Map(), opgaven = { toets: new Map(), proef: new Map() }, lesbriefTitels = new Map();
    const fouten = [], waarschuwingen = [];
    for (const { naam, tekst } of json) {
      let d;
      try { d = JSON.parse(tekst); } catch (e) { fouten.push(`${naam}: geen geldig JSON-bestand`); continue; }
      const lijstLD = Array.isArray(d) ? d : d.leerdoelen || [];
      lijstLD.forEach(l => {
        if (!l.code) return;
        leerdoelen.set(l.code, l);
        if (l.soort !== 'syllabus' && l.lesbrief && !lesbriefTitels.has(prefix(l.code))) lesbriefTitels.set(prefix(l.code), l.lesbrief);
      });
      if (Array.isArray(d)) continue;
      if (d.schema !== 'toetsenmaker-import-v1') { waarschuwingen.push(`${naam}: onbekend schema "${d.schema}", toch ingelezen`); }
      for (const bank of ['toets', 'proef'])
        (d['opgaven_' + bank] || []).forEach(o => opgaven[bank].set(o.id, { ...o, _lesbrief: d.lesbrief, _bestand: naam }));
    }
    const bekend = new Set([...leerdoelen.keys(), ...(aanwezig.leerdoelen ? aanwezig.leerdoelen.keys() : [])]);
    for (const id of opgaven.toets.keys()) if (opgaven.proef.has(id)) fouten.push(`${id} staat in beide banken`);
    for (const bank of ['toets', 'proef'])
      for (const o of opgaven[bank].values()) { const f = valideer(o, bank, bekend); if (f.length) fouten.push(`${o._bestand} · ${o.id}: ${f.join('; ')}`); }
    // regel: nooit "P.S." in een opgave (schrijf "Indien je … niet hebt kunnen berekenen, gebruik dan …")
    for (const bank of ['toets', 'proef'])
      for (const o of opgaven[bank].values()) { const { _bestand, ...rest } = o; if (/\bP\.\s?S\./.test(JSON.stringify(rest))) waarschuwingen.push(`${o.id} bevat "P.S."; vervang dit door een gewone zin, bijv. "Indien je … niet hebt kunnen berekenen, gebruik dan …".`); }

    // lesbrieven = voorvoegsel van de leerdoelcodes; niveaus uit de opgaven die ze gebruiken
    const niveaus = new Map(), leerjaren = new Map();
    for (const bank of ['toets', 'proef']) for (const o of opgaven[bank].values())
      for (const v of o.vragen) for (const c of v.leerdoelen || []) {
        const p = prefix(c); if (/^CVTE/.test(p)) continue;
        (o.niveau || []).forEach(n => {
          if (!niveaus.has(p)) { niveaus.set(p, new Set()); leerjaren.set(p, new Set()); }
          niveaus.get(p).add(n.split(' ')[0]); leerjaren.get(p).add(n);
        });
      }
    const lesbrieven = [...lesbriefTitels].map(([code, titel], i) => ({
      code, titel, vak: vakVan(code), niveaus: [...(niveaus.get(code) || [])].sort(), leerjaren: [...(leerjaren.get(code) || [])].sort(), volgorde: i
    }));
    const hoofdstukken = new Map();
    for (const l of leerdoelen.values()) if (l.soort !== 'syllabus' && l.hoofdstuk != null) {
      const k = prefix(l.code) + '|' + l.hoofdstuk;
      if (!hoofdstukken.has(k)) hoofdstukken.set(k, { lesbrief_code: prefix(l.code), nummer: String(l.hoofdstuk) });
    }
    const hfLijst = [...hoofdstukken.values()].sort((a, b) => a.lesbrief_code.localeCompare(b.lesbrief_code) || a.nummer.localeCompare(b.nummer, 'nl', { numeric: true }))
      .map((h, i) => ({ ...h, volgorde: i }));

    const nodigFig = [];
    for (const bank of ['toets', 'proef']) for (const o of opgaven[bank].values()) {
      const refs = [...(o.bronnen || []).map(b => b.afbeelding), ...o.vragen.flatMap(v => (v.antwoordmodel?.figuren || []).map(f => f.afbeelding))].filter(Boolean);
      refs.forEach(r => nodigFig.push({ bank, pad: r }));
    }
    const ontbrekend = nodigFig.filter(f => !figuren.has(f.pad) && inDb(f) === undefined);
    if (ontbrekend.length) waarschuwingen.push(`${ontbrekend.length} figuren zijn niet bij de gekozen bestanden gevonden (map "figuren"); die opgaven tonen dan "figuur ontbreekt".`);
    if (!opgaven.toets.size && !opgaven.proef.size && !leerdoelen.size) fouten.push('In de gekozen bestanden zijn geen opgaven of leerdoelen gevonden.');
    return { leerdoelen: [...leerdoelen.values()], opgaven, lesbrieven, hoofdstukken: hfLijst, figuren, aantalFig: nodigFig.length,
      nodigFig: nodigFig.filter(f => figuren.has(f.pad) && figuren.get(f.pad).size !== inDb(f)), fouten, waarschuwingen };
  }

  function opgaveRij(o, wie) {
    const ld = [...new Set(o.vragen.flatMap(v => v.leerdoelen || []))];
    const telling = {}; ld.forEach(c => { const p = prefix(c); if (!/^CVTE/.test(p)) telling[p] = (telling[p] || 0) + 1; });
    const lesbrief = Object.entries(telling).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const { id, titel, herkomst, flags, niveau, totaal_punten, _lesbrief, _bestand, bank, ...rest } = o;
    return {
      id, titel, herkomst, vak: vakVan(opgPrefix(id)), lesbrief_code: lesbrief, niveau: niveau || [], flags: flags || [],
      leerdoelen: ld, totaal_punten, aantal_vragen: o.vragen.length,
      data: { ...rest, lesbrief_naam: _lesbrief }, zoektekst: zoektekst(o), bijgewerkt_door: wie, bijgewerkt_op: new Date().toISOString()
    };
  }

  async function voerUit(plan, wie, voortgang) {
    const db = window.TM_DB;
        voortgang('Lesbrieven en hoofdstukken opslaan…', 0);
    // een gedeeltelijke import mag de bestaande volgorde en niveaus niet veranderen
    const [oudeLb, oudeHf] = await Promise.all([db.lesbrieven(), db.hoofdstukken()]);
    const lbVan = new Map(oudeLb.map(l => [l.code, l]));
    let volg = Math.max(-1, ...oudeLb.map(l => l.volgorde || 0));
    const samen = (a, b) => [...new Set([...(a || []), ...(b || [])])].sort();
    await db.upsert('lesbrieven', plan.lesbrieven.map(l => { const o = lbVan.get(l.code);
      return { ...l, volgorde: o ? o.volgorde : ++volg, niveaus: samen(o && o.niveaus, l.niveaus), leerjaren: samen(o && o.leerjaren, l.leerjaren) }; }));
    const hf = new Map([...oudeHf, ...plan.hoofdstukken].map(h => [h.lesbrief_code + '|' + h.nummer, { lesbrief_code: h.lesbrief_code, nummer: String(h.nummer) }]));
    await db.upsert('hoofdstukken', [...hf.values()].sort((a, b) => a.lesbrief_code.localeCompare(b.lesbrief_code) || a.nummer.localeCompare(b.nummer, 'nl', { numeric: true })).map((h, i) => ({ ...h, volgorde: i })), 'lesbrief_code,nummer');
    const bekendeLesbrieven = new Set([...lbVan.keys(), ...plan.lesbrieven.map(l => l.code)]);
    voortgang('Leerdoelen opslaan…', 0.05);
    await db.upsert('leerdoelen', plan.leerdoelen.map(l => ({
      code: l.code, soort: l.soort, omschrijving: l.omschrijving, bron: l.bron || null,
      lesbrief_code: l.soort === 'syllabus' || !bekendeLesbrieven.has(prefix(l.code)) ? null : prefix(l.code),
      hoofdstuk: l.hoofdstuk == null ? null : String(l.hoofdstuk), begrippen: l.begrippen || null, versie: l.versie || null
    })));
    let n = 0; const totaal = plan.nodigFig.length;
    // vier figuren tegelijk uploaden
    const rij = [...plan.nodigFig];
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let f; (f = rij.shift());) {
        await db.uploadFiguur(C.buckets[f.bank], f.pad.replace(/^figuren\//, ''), plan.figuren.get(f.pad));
        if (++n % 5 === 0 || n === totaal) voortgang(`Figuren uploaden: ${n} van ${totaal}`, 0.1 + 0.5 * n / Math.max(totaal, 1));
      }
    }));
    for (const bank of ['toets', 'proef']) {
      const rijen = [...plan.opgaven[bank].values()].map(o => opgaveRij(o, wie));
      for (let i = 0; i < rijen.length; i += 200) {
        await db.upsertOpgaven(bank, rijen.slice(i, i + 200));
        voortgang(`Opgaven ${bank === 'toets' ? 'toetsbank' : 'proefbank'}: ${Math.min(i + 200, rijen.length)} van ${rijen.length}`, bank === 'toets' ? 0.6 + 0.25 * i / rijen.length : 0.85 + 0.15 * i / rijen.length);
      }
    }
    await db.log(wie, 'import', null, { toets: plan.opgaven.toets.size, proef: plan.opgaven.proef.size, figuren: totaal, leerdoelen: plan.leerdoelen.length });
    voortgang('Klaar', 1);
  }

  window.TM_IMPORT = { leesBestanden, analyseer, voerUit, zoektekst, opgaveRij };
})();
