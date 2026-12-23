// Word-export in examenstijl: toets, uitwerkbijlage, antwoordmodel en toetsmatrijs.
(function () {
  const D = window.docx;
  const R = window.TM_RENDER;
  const F = 'Arial';
  const W = 9638; // tekstbreedte A4 met marges van 2 cm (twips)

  function runs(tekst, o = {}) {
    const uit = [];
    // harde regeleinden worden een nieuwe regel binnen dezelfde alinea
    const delen = String(R.vast(tekst)).split(/\s*\n\s*/);
    if (delen.length > 1) return delen.flatMap((d, i) => [...(i ? [new D.TextRun({ text: '', break: 1 })] : []), ...runs(d, o)]);
    R.vast(tekst).split(/(<sup>.*?<\/sup>|<sub>.*?<\/sub>|\*[^*\n]+\*)/).forEach(deel => {
      if (!deel) return;
      let m;
      if ((m = deel.match(/^<sup>(.*)<\/sup>$/))) uit.push(new D.TextRun({ text: m[1], font: F, size: o.size || 21, superScript: true }));
      else if ((m = deel.match(/^<sub>(.*)<\/sub>$/))) uit.push(new D.TextRun({ text: m[1], font: F, size: o.size || 21, subScript: true }));
      else if ((m = deel.match(/^\*(.*)\*$/))) uit.push(new D.TextRun({ text: m[1], font: F, size: o.size || 21, italics: true, bold: o.bold }));
      else uit.push(new D.TextRun({ text: deel, font: F, size: o.size || 21, bold: o.bold, italics: o.italics, color: o.color }));
    });
    return uit;
  }
  const P = (tekst, o = {}) => new D.Paragraph({
    children: Array.isArray(tekst) ? tekst : runs(tekst, o),
    spacing: { after: o.after ?? 100, before: o.before ?? 0 }, indent: o.indent, alignment: o.align,
    keepNext: o.keepNext, pageBreakBefore: o.pageBreak, tabStops: o.tabStops, border: o.border
  });

  const dun = { style: D.BorderStyle.SINGLE, size: 4, color: '000000' };
  const randen = { top: dun, bottom: dun, left: dun, right: dun };

  function tabel(b) {
    const kolommen = Math.max(...[b.kop || [], ...(b.rijen || [])].map(r => r.length), 1);
    const eerste = kolommen > 1 ? Math.round(W * 0.4) : W;
    const rest = kolommen > 1 ? Math.floor((W - eerste) / (kolommen - 1)) : 0;
    const breedtes = b.breedtes || Array.from({ length: kolommen }, (_, i) => i ? rest : eerste);
    const cel = (t, i, kop) => new D.TableCell({
      width: { size: breedtes[i], type: D.WidthType.DXA }, borders: randen,
      shading: kop ? { type: D.ShadingType.CLEAR, fill: 'EDEDED', color: 'auto' } : undefined,
      margins: { top: 40, bottom: 40, left: 80, right: 80 },
      children: [P(String(t ?? ''), { size: 19, bold: kop, after: 0, align: i && /^[-−+]?[\d.,%€ ]+$/.test(t) ? D.AlignmentType.RIGHT : undefined })]
    });
    const rij = (r, kop) => new D.TableRow({ tableHeader: kop, children: breedtes.map((_, i) => cel(r[i] ?? '', i, kop)) });
    const rows = [];
    if ((b.kop || []).some(k => String(k).trim())) rows.push(rij(b.kop, true));
    (b.rijen || []).forEach(r => rows.push(rij(r, false)));
    return new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: breedtes, rows });
  }

  async function plaatje(url, bw, bh, maxw = 560) {
    try {
      const r = await fetch(url); if (!r.ok) return null;
      const data = await r.arrayBuffer();
      let w = Math.min(maxw, bw || maxw), h = bw && bh ? Math.round(w * bh / bw) : Math.round(w * 0.55);
      if (h > 760) { w = Math.round(w * 760 / h); h = 760; }
      return new D.Paragraph({ children: [new D.ImageRun({ type: 'png', data, transformation: { width: w, height: h } })], spacing: { after: 120 } });
    } catch (e) { return null; }
  }

  async function bron(b, label, o, bank, map) {
    const titel = b.uitwerkbijlage ? R.hernummer(b.titel || 'Uitwerkbijlage', map) : (b.titel || '');
    const uit = [P([new D.TextRun({ text: label ? label + '  ' : '', font: F, size: 20, bold: true }), new D.TextRun({ text: titel, font: F, size: 20, bold: true })], { keepNext: true, before: 120, after: 60 })];
    if (b.type === 'tabel' && !b.afbeelding) { uit.push(tabel(b)); uit.push(P('', { after: 60 })); }
    else {
      const url = R.figuurUrl(o, bank, b.afbeelding);
      const p = url && await plaatje(url, b.breedte, b.hoogte);
      uit.push(p || P('[ Figuur ontbreekt ]', { italics: true, color: 'B3261E' }));
    }
    return uit;
  }

  const kantlijn = [{ type: D.TabStopType.LEFT, position: 560 }, { type: D.TabStopType.LEFT, position: 1000 }];

  const DOORGAAN = '§DOORGAAN§'; // wordt bij het downloaden vervangen door een Word-veld (zie download)
  const DOORGAAN_TEKST = 'toets gaat door op de volgende pagina ►►►';
  function voettekst(code, opties = {}) {
    const kinderen = [];
    if (opties.doorgaan) kinderen.push(new D.Paragraph({ alignment: D.AlignmentType.RIGHT, spacing: { after: 80 }, children: [new D.TextRun({ text: DOORGAAN, font: F, size: 20, bold: true })] }));
    kinderen.push(new D.Paragraph({ alignment: D.AlignmentType.RIGHT, children: [
      new D.TextRun({ text: code + '    ', font: F, size: 16 }),
      new D.TextRun({ children: [D.PageNumber.CURRENT, ' / ', opties.perSectie ? D.PageNumber.TOTAL_PAGES_IN_SECTION : D.PageNumber.TOTAL_PAGES], font: F, size: 16 })] }));
    return new D.Footer({ children: kinderen });
  }
  const PAGINA = { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } };
  const sectie = (children, code, opties = {}) => ({
    properties: { ...(opties.nieuwePagina ? { type: D.SectionType.NEXT_PAGE } : {}), page: { ...PAGINA, ...(opties.herstart ? { pageNumbers: { start: 1 } } : {}) } },
    footers: { default: opties.geenVoet ? new D.Footer({ children: [new D.Paragraph({ children: [] })] }) : voettekst(code, opties) }, children });
  const doc = secties => new D.Document({ styles: { default: { document: { run: { font: F, size: 21 } } } }, sections: secties });

  // "Woensdag 16 december 2026" en "09:00 - 11:00" (eindtijd zo nodig uit begintijd + duur)
  function datumTijd(t) {
    const uit = [], vb = t.voorblad || {};
    if (t.datum) { const d = new Date(t.datum + 'T12:00:00').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); uit.push(d.charAt(0).toUpperCase() + d.slice(1)); }
    let b = vb.begintijd || '', e = vb.eindtijd || '';
    if (b && !e && t.duur) { const [u, m] = b.split(':').map(Number); const x = u * 60 + m + Number(t.duur); e = `${String(Math.floor(x / 60) % 24).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; }
    if (b) uit.push(e ? `${b} - ${e}` : b);
    return uit;
  }

  // voorblad in de stijl van het centraal examen: rechts uitgelijnde kop, zwarte balk met het vak in wit, instructies onderaan
  function voorblad(t, info) {
    const R_ = D.AlignmentType.RIGHT;
    const kop = t.type === 'proef' ? 'Proeftoets' : (t.soort || 'Toets');
    const rechts = [[t.leerjaar || t.niveau, t.periode && 'periode ' + t.periode].filter(Boolean).join(' · '), ...datumTijd(t),
      `versie ${t.versie || 'A'}${t.duur ? ' · ' + t.duur + ' minuten' : ''}`, t.weging ? 'wegingsfactor ' + t.weging : ''].filter(Boolean);
    const geen = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const balk = new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: [W], rows: [new D.TableRow({ children: [new D.TableCell({
      width: { size: W, type: D.WidthType.DXA }, shading: { type: D.ShadingType.CLEAR, fill: '000000', color: 'auto' },
      borders: { top: geen, bottom: geen, left: geen, right: geen }, margins: { top: 40, bottom: 40, left: 120, right: 160 },
      children: [new D.Paragraph({ alignment: R_, children: [new D.TextRun({ text: (t.vak || 'economie').toLowerCase(), font: F, size: 26, bold: true, color: 'FFFFFF' })] })] })] })] });
    const regels = [
      P(kop, { size: 32, bold: true, align: R_, after: 0 }),
      P(t.schooljaar || '', { size: 66, bold: true, align: R_, after: 200 }),
      ...rechts.map(r => P(r, { size: 21, align: R_, after: 20 })),
      P('', { after: 200 }), balk,
      P(t.titel, { size: 24, bold: true, before: 240, after: 60 })];
    if (info.toetsstof) regels.push(P('Toetsstof: ' + info.toetsstof, { size: 20 }));
    if (info.bijlage) regels.push(P('Bij deze toets hoort een uitwerkbijlage.', { before: 900 }));
    // instructies onderaan het voorblad
    const vb = { papier: 'lijntjespapier', hulpmiddelen: ['woordenboek Nederlands', 'niet-grafische rekenmachine'], extra: '', ...(t.voorblad || {}) };
    const hulp = [...(vb.hulpmiddelen || []), ...String(vb.extra || '').split(/\n/).map(x => x.trim()).filter(Boolean)];
    const k = (tekst, o = {}) => P(tekst, { size: 20, after: 0, ...o });
    regels.push(k(`Deze toets bestaat uit ${info.opgaven} opgaven met in totaal ${info.vragen} vragen.`, { before: info.bijlage ? 3600 : 4800 }));
    regels.push(k(`Voor deze toets zijn maximaal ${info.punten} punten te behalen.`));
    regels.push(k('Voor elk vraagnummer staat hoeveel punten met een goed antwoord behaald kunnen worden.'));
    if (t.taxonomie !== 'geen') regels.push(k(`Achter het aantal punten staat tussen haakjes het ${t.taxonomie}-niveau van de vraag.`));
    regels.push(k('Als bij een vraag een verklaring, uitleg of berekening gevraagd wordt, worden aan het antwoord geen punten toegekend als deze verklaring, uitleg of berekening ontbreekt.', { before: 200 }));
    regels.push(k('Geef niet meer antwoorden (redenen, voorbeelden e.d.) dan er worden gevraagd. Als er bijvoorbeeld twee redenen worden gevraagd en je geeft meer dan twee redenen, dan worden alleen de eerste twee in de beoordeling meegeteld.', { before: 200 }));
    if (info.bronnen) regels.push(k('De tabellen en figuren waar de vragen naar verwijzen, staan in het bronnengedeelte achter in deze toets.', { before: 200 }));
    regels.push(k('Hulpmiddelen en papier', { bold: true, before: 300, keepNext: true }));
    if (vb.papier) regels.push(k(`Papier: ${vb.papier}`));
    regels.push(k(`Toegestane hulpmiddelen: ${hulp.length ? hulp.join(', ') : 'geen'}`));
    return regels;
  }

  // items: [{opgave, bank, weggelaten}]
  async function maakToets(t, items, info) {
    const teller = { tabel: 0, figuur: 0 };
    let nr = 1; const body = voorblad(t, info); const bijlage = []; const antwoord = []; const bronnen = [];
    for (let i = 0; i < items.length; i++) {
      const { opgave: o, bank, weggelaten } = items[i];
      const d = o.data; const weg = new Set(weggelaten || []);
      const map = {}; d.vragen.forEach(v => { if (!weg.has(v.nr)) map[v.nr] = nr++; });
      const labels = R.bronLabels(d, teller, map);
      body.push(P([new D.TextRun({ text: `Opgave ${i + 1}  `, font: F, size: 26, bold: true }), new D.TextRun({ text: o.titel, font: F, size: 26, bold: true, italics: true })], { pageBreak: true, before: 0, after: 120, keepNext: true }));
      (d.context || []).forEach(c => body.push(P(R.hernummer(c, map), { indent: { left: 1000 } })));
      // bronnen (tabellen en figuren) gaan naar het bronnenboekje achter de toets
      const eigen = (d.bronnen || []).filter(b => !b.uitwerkbijlage);
      if (eigen.length) {
        bronnen.push(P([new D.TextRun({ text: `Opgave ${i + 1}  `, font: F, size: 24, bold: true }), new D.TextRun({ text: o.titel, font: F, size: 24, bold: true, italics: true })], { before: bronnen.length ? 360 : 0, after: 120, keepNext: true }));
      }
      for (const [bi, b] of (d.bronnen || []).entries()) {
        if (b.uitwerkbijlage) { bijlage.push(...await bron(b, '', o, bank, map)); continue; }
        bronnen.push(...await bron(b, labels[bi], o, bank, map));
      }
      for (const v of d.vragen) {
        if (weg.has(v.nr)) { if (R.tussentekstBlijft(v.tussentekst)) body.push(P(R.hernummer(v.tussentekst, map), { indent: { left: 1000 }, before: 80 })); continue; }
        if (v.tussentekst) body.push(P(R.hernummer(v.tussentekst, map), { indent: { left: 1000 }, before: 80 }));
        const tax = t.taxonomie === 'RTTI' ? ` (${v.rtti})` : t.taxonomie === 'OBIT' ? ` (${v.obit})` : '';
        body.push(new D.Paragraph({ tabStops: kantlijn, indent: { left: 1000, hanging: 1000 }, spacing: { before: 120, after: 120 },
          children: [new D.TextRun({ text: `${v.punten}p${tax}`, font: F, size: 19, bold: true }), new D.TextRun({ text: `\t${map[v.nr]}\t`, font: F, size: 21, bold: true }), ...runs(R.hernummer(v.tekst, map))] }));
        const am = v.antwoordmodel || {};
        antwoord.push(P([new D.TextRun({ text: `${map[v.nr]}   `, font: F, size: 21, bold: true }), new D.TextRun({ text: `maximumscore ${v.punten}`, font: F, size: 21 })], { before: 200, keepNext: true }));
        if (am.voorbeeld) antwoord.push(P(R.hernummer(am.voorbeeld, map), { indent: { left: 400 } }));
        (am.stappen || []).forEach(s => antwoord.push(new D.Paragraph({
          tabStops: [{ type: D.TabStopType.RIGHT, position: W }], indent: { left: 700, hanging: 300 }, spacing: { after: 60 },
          children: [new D.TextRun({ text: '•  ', font: F, size: 21 }), ...runs(R.hernummer(R.stap(s.tekst), map)), new D.TextRun({ text: `\t${s.p}`, font: F, size: 21 })] })));
        for (const f of am.figuren || []) { const u = R.figuurUrl(o, bank, f.afbeelding); const p = u && await plaatje(u, f.breedte, f.hoogte, 480); if (p) antwoord.push(p); }
        if (am.opmerking) antwoord.push(P('Opmerking: ' + R.hernummer(am.opmerking, map), { italics: true, indent: { left: 400 } }));
      }
    }
    body.push(P('einde ■', { align: D.AlignmentType.RIGHT, before: 400, bold: true }));
    const code = `${t.type === 'proef' ? 'PROEFTOETS' : 'TOETS'} · ${t.titel} · versie ${t.versie || 'A'}`;
    // toets → altijd één lege pagina → bronnenboekje. Zo kunnen de bronnen bij dubbelzijdig printen los van de toets.
    const secties = [sectie(body, code, { doorgaan: true, perSectie: true })];
    if (bronnen.length) {
      secties.push(sectie([P('', { after: 0 })], code, { nieuwePagina: true, geenVoet: true }));
      secties.push(sectie([P('Bronnen', { size: 32, bold: true, after: 60 }), P(`${t.titel} · versie ${t.versie || 'A'}`, { after: 300 }), ...bronnen],
        code + ' · bronnen', { nieuwePagina: true, herstart: true, perSectie: true }));
    }
    const toetsDoc = doc(secties);
    const bijlageInhoud = () => [P('Uitwerkbijlage', { size: 32, bold: true, after: 120 }), P(t.titel + ' · versie ' + (t.versie || 'A'), { after: 200 }),
      P('Naam: ............................................................    Klas: ............', { after: 400 }), ...bijlage];
    const bijlageDoc = bijlage.length ? doc([sectie(bijlageInhoud(), code + ' · uitwerkbijlage')]) : null;
    // bij versie B: welke vraag in versie B hoort bij welke vraag in versie A (opgaven in omgekeerde volgorde)
    const omzetting = info.omzetting && info.omzetting.length ? [
      P('Versie B', { bold: true, before: 120, after: 60, keepNext: true }),
      P('Versie B heeft dezelfde opgaven in omgekeerde volgorde. Vraagnummer in versie B = vraagnummer in dit antwoordmodel (versie A):', { after: 80, keepNext: true }),
      P(info.omzetting.map(([b, a]) => `B${b} = A${a}`).join('   ·   '), { after: 200 })] : [];
    const amInhoud = () => [P('Antwoordmodel', { size: 32, bold: true, after: 120 }), P(`${t.titel} · versie ${t.versie || 'A'} · ${info.punten} punten`, { after: 120 }),
      ...(t.taxonomie !== 'geen' ? [P(`Taxonomie: ${t.taxonomie}`)] : []),
      P('Opmerkingen bij de vragen zijn bedoeld voor de docent.', { italics: true, after: 200 }), ...omzetting, ...antwoord];
    const amDoc = doc([sectie(amInhoud(), code + ' · antwoordmodel')]);
    // één Word-bestand: toets (met bronnen en uitwerkbijlage) en daarachter het antwoordmodel
    const combiDoc = doc([...secties,
      ...(bijlage.length ? [sectie(bijlageInhoud(), code + ' · uitwerkbijlage', { nieuwePagina: true, herstart: true, perSectie: true })] : []),
      sectie(amInhoud(), code + ' · antwoordmodel', { nieuwePagina: true, herstart: true, perSectie: true })]);
    return { toetsDoc, bijlageDoc, amDoc, combiDoc };
  }

  function maakMatrijs(t, regels, totaal, mat) {
    const kop = ['Vraag', 'Punten', 'Leerdoel(en)', 'Hoofdstuk', 'RTTI', 'OBIT'];
    const rows = [kop, ...regels.map(r => [String(r.nr), String(r.punten), r.leerdoelen.join(', '), r.hoofdstukken.join(', '), r.rtti, r.obit])];
    const samen = {};
    regels.forEach(r => { samen['RTTI ' + r.rtti] = (samen['RTTI ' + r.rtti] || 0) + r.punten; r.hoofdstukken.forEach(h => samen[h] = (samen[h] || 0) + r.punten); });
    const som = Object.entries(samen).sort().map(([k, v]) => [k, String(v), Math.round(100 * v / totaal) + '%']);
    return doc([sectie([P('Toetsmatrijs', { size: 32, bold: true }), P(t.titel + ' · versie ' + (t.versie || 'A'), { after: 200 }),
      tabel({ kop: rows[0], rijen: rows.slice(1), breedtes: [900, 900, 3638, 1800, 1200, 1200] }), P('', {}), P('Samenvatting', { bold: true, before: 200 }),
      tabel({ kop: ['', 'Punten', 'Aandeel'], rijen: som, breedtes: [5638, 2000, 2000] }),
      ...(mat ? [P('Matrijs: gekozen / doel (punten)', { bold: true, before: 300 }), tabel({ kop: mat.kop, rijen: mat.rijen, breedtes: [W - (mat.kop.length - 1) * 1100, ...mat.kop.slice(1).map(() => 1100)] })] : [])], 'toetsmatrijs')]);
  }

  // Vervangt de markering in de voettekst door het Word-veld
  // { IF { PAGE } = { = { SECTIONPAGES } - 1 } "toets gaat door op de volgende pagina ►►►" "" },
  // zodat de pijltjes alleen op de een na laatste pagina van de toets staan.
  async function zetDoorgaanVeld(blob) {
    const zip = await JSZip.loadAsync(blob);
    const namen = Object.keys(zip.files).filter(n => /^word\/footer\d*\.xml$/.test(n));
    let gewijzigd = false;
    for (const n of namen) {
      let xml = await zip.file(n).async('string');
      const re = /<w:r>(<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t[^>]*>§DOORGAAN§<\/w:t><\/w:r>/;
      const m = xml.match(re); if (!m) continue;
      const rPr = m[1] || '';
      const r = inhoud => `<w:r>${rPr}${inhoud}</w:r>`;
      const instr = t => r(`<w:instrText xml:space="preserve">${t}</w:instrText>`);
      const fc = t => r(`<w:fldChar w:fldCharType="${t}"/>`);
      const tekst = t => r(`<w:t xml:space="preserve">${t}</w:t>`);
      const veld = (code, waarde) => fc('begin') + instr(` ${code} `) + fc('separate') + tekst(waarde) + fc('end');
      const formule = fc('begin') + instr(' = ') + veld('SECTIONPAGES', '') + instr(' - 1 ') + fc('separate') + tekst('') + fc('end');
      const vervang = fc('begin') + instr(' IF ') + veld('PAGE', '') + instr(' = ') + formule +
        instr(` "${DOORGAAN_TEKST}" "" `) + fc('separate') + tekst('') + fc('end');
      xml = xml.replace(re, vervang); zip.file(n, xml); gewijzigd = true;
    }
    return gewijzigd ? zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) : blob;
  }

  async function download(document, naam) {
    let blob = await D.Packer.toBlob(document);
    if (window.JSZip) blob = await zetDoorgaanVeld(blob);
    // geen accenten in de bestandsnaam (sommige browsers maken van "Financiële" anders "download" zonder extensie)
    const a = Object.assign(window.document.createElement('a'), { href: URL.createObjectURL(blob), download: naam.normalize('NFD').replace(/[\u0300-\u036f]/g, '') });
    window.document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  window.TM_EXPORT = { maakToets, maakMatrijs, download, datumTijd };
})();
