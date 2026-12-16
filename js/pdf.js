// PDF-printversie van een toets, in de browser gemaakt (geen server, geen externe dienst).
// De toets wordt in examenopmaak (dezelfde weergave als het voorbeeld) op A4-pagina's gezet,
// met dezelfde indeling als de Word-export: voorblad, elke opgave op een nieuwe pagina,
// "toets gaat door op de volgende pagina ►►►" alleen op de een na laatste toetspagina,
// één lege pagina, het bronnengedeelte met eigen paginanummers en de uitwerkbijlage.
// Elke pagina wordt scherp (ca. 240 dpi) omgezet naar een afbeelding en met pdf-lib tot één PDF samengevoegd.
(function () {
  const R = window.TM_RENDER;
  const BASIS = (document.currentScript && document.currentScript.src || '').replace(/js\/pdf\.js.*$/, '');
  const W = 794, H = 1123, MARGE = 76, VOET = 46;            // A4 in CSS-pixels (96 dpi), marges 2 cm
  const RUIMTE = H - 2 * MARGE - VOET;                          // beschikbare hoogte voor inhoud
  const SCHAAL = 2.5;                                          // 2,5 × 96 dpi = 240 dpi

  const CSS = `
    .pdfpagina { width:${W}px; height:${H}px; box-sizing:border-box; padding:${MARGE}px ${MARGE}px 0; position:relative; background:#fff; overflow:hidden;
      font-family: Arial, 'Liberation Sans', Helvetica, sans-serif; font-size:14px; line-height:1.4; color:#000; }
    .pdfpagina * { box-sizing:border-box; }
    .pdfinhoud { width:${W - 2 * MARGE}px; }
    .blok { display:flow-root; }
    .voet { position:absolute; left:${MARGE}px; right:${MARGE}px; bottom:${Math.round(MARGE * 0.55)}px; text-align:right; }
    .voet .door { font-weight:bold; font-size:13.5px; margin-bottom:5px; }
    .voet .code { font-size:10.5px; color:#333; }
    h3.opg-kop { font-size:17px; margin:0 0 10px; } h3.opg-kop i { font-weight:bold; }
    p.ctx { margin:0 0 8px 60px; }
    .vraag { display:grid; grid-template-columns:44px 22px 1fr; gap:4px; margin:10px 0; }
    .vp { font-weight:bold; font-size:12.5px; padding-top:1px; } .vnr { font-weight:bold; }
    .bron { margin:10px 0 14px; } .bron-kop { margin-bottom:4px; font-weight:bold; }
    .bron-tabel { border-collapse:collapse; font-size:13px; }
    .bron-tabel th, .bron-tabel td { border:1px solid #000; padding:3px 8px; } .bron-tabel th { background:#ededed; }
    .bron-tabel td.num { text-align:right; }
    .bron-fig { max-width:100%; max-height:820px; height:auto; display:block; }
    .fig-ontbreekt { border:1px dashed #b3261e; color:#b3261e; padding:10px; font-style:italic; }
    .bronopg { font-size:15px; font-weight:bold; margin:6px 0 6px; } .bronopg i { font-weight:bold; }
    .vb { display:flex; flex-direction:column; }
    .vb-rechts { text-align:right; margin-left:auto; width:60%; font-size:14px; line-height:1.45; }
    .vb-soort { font-size:21px; font-weight:bold; } .vb-jaar { font-size:44px; font-weight:bold; line-height:1.1; margin:2px 0 14px; }
    .vb-balk { background:#000; color:#fff; font-weight:bold; font-size:17px; text-align:right; padding:3px 10px; margin:16px 0 0; letter-spacing:.3px; }
    .vb-titel { font-size:16px; font-weight:bold; margin:16px 0 4px; } .vb-stof { font-size:13.5px; }
    .vb-bijl { margin:60px 0 0; }
    .vb-tekst { margin-top:auto; font-size:13.5px; } .vb-tekst p { margin:0; } .vb-tekst p.ruim { margin-top:12px; }
    .vb-kop { font-weight:bold; margin:16px 0 2px; }
    .einde { text-align:right; font-weight:bold; margin-top:26px; }
    .kop-groot { font-size:22px; font-weight:bold; margin:0 0 4px; }
    .naamklas { margin:16px 0 22px; }`;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function naarDataUrl(url) {
    try {
      const r = await fetch(url); if (!r.ok) return null;
      const b = await r.blob();
      return await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => res(null); f.readAsDataURL(b); });
    } catch (e) { return null; }
  }
  // alle afbeeldingen in een element vervangen door data-URL's (nodig om de pagina naar een afbeelding om te zetten)
  async function inlineAfbeeldingen(el) {
    for (const img of el.querySelectorAll('img')) {
      img.removeAttribute('loading');
      const d = img.src.startsWith('data:') ? img.src : await naarDataUrl(img.src);
      if (d) img.src = d; else img.replaceWith(Object.assign(document.createElement('div'), { className: 'fig-ontbreekt', textContent: '[ Figuur ontbreekt ]' }));
    }
  }

  // voorblad in de stijl van het centraal examen: rechts uitgelijnde kop, zwarte balk met het vak in wit, instructies onderaan
  function voorbladHtml(t, info, datumTijd) {
    const vb = { papier: 'lijntjespapier', hulpmiddelen: ['woordenboek Nederlands', 'niet-grafische rekenmachine'], extra: '', ...(t.voorblad || {}) };
    const hulp = [...(vb.hulpmiddelen || []), ...String(vb.extra || '').split(/\n/).map(x => x.trim()).filter(Boolean)];
    const p = s => `<p>${esc(s)}</p>`;
    const kop = t.type === 'proef' ? 'Proeftoets' : (t.soort || 'Toets');
    const regels = [[t.leerjaar || t.niveau, t.periode && 'periode ' + t.periode].filter(Boolean).join(' · '), ...datumTijd(t), `versie ${t.versie || 'A'}${t.duur ? ' · ' + t.duur + ' minuten' : ''}`, t.weging ? 'wegingsfactor ' + t.weging : ''].filter(Boolean);
    return `<div class="vb" style="height:${RUIMTE - 2}px">
      <div class="vb-rechts"><div class="vb-soort">${esc(kop)}</div><div class="vb-jaar">${esc(t.schooljaar || '')}</div>
        ${regels.map(r => `<div>${esc(r)}</div>`).join('')}</div>
      <div class="vb-balk">${esc((t.vak || 'economie').toLowerCase())}</div>
      <div class="vb-titel">${esc(t.titel)}</div>
      ${info.toetsstof ? `<div class="vb-stof">Toetsstof: ${esc(info.toetsstof)}</div>` : ''}
      ${info.bijlage ? '<p class="vb-bijl">Bij deze toets hoort een uitwerkbijlage.</p>' : ''}
      <div class="vb-tekst">
        ${p(`Deze toets bestaat uit ${info.opgaven} opgaven met in totaal ${info.vragen} vragen.`)}${p(`Voor deze toets zijn maximaal ${info.punten} punten te behalen.`)}
        ${p('Voor elk vraagnummer staat hoeveel punten met een goed antwoord behaald kunnen worden.')}
        ${t.taxonomie && t.taxonomie !== 'geen' ? p(`Achter het aantal punten staat tussen haakjes het ${t.taxonomie}-niveau van de vraag.`) : ''}
        <p class="ruim">Als bij een vraag een verklaring, uitleg of berekening gevraagd wordt, worden aan het antwoord geen punten toegekend als deze verklaring, uitleg of berekening ontbreekt.</p>
        <p class="ruim">Geef niet meer antwoorden (redenen, voorbeelden e.d.) dan er worden gevraagd. Als er bijvoorbeeld twee redenen worden gevraagd en je geeft meer dan twee redenen, dan worden alleen de eerste twee in de beoordeling meegeteld.</p>
        ${info.bronnen ? '<p class="ruim">De tabellen en figuren waar de vragen naar verwijzen, staan in het bronnengedeelte achter in deze toets.</p>' : ''}
        <div class="vb-kop">Hulpmiddelen en papier</div>
        ${vb.papier ? p('Papier: ' + vb.papier) : ''}${p('Toegestane hulpmiddelen: ' + (hulp.length ? hulp.join(', ') : 'geen'))}</div></div>`;
  }

  // blokken per deel: { html, nieuw (nieuwe pagina), houd (bij het volgende blok houden) }
  function maakDelen(t, items, info, datumTijd) {
    const teller = { tabel: 0, figuur: 0 }; let nr = 1;
    const toets = [{ html: voorbladHtml(t, info, datumTijd) }], bronnen = [], bijlage = [];
    const tmp = document.createElement('div');
    items.forEach((it, i) => {
      const r = R.opgave(it.opgave, { bank: it.bank, nrStart: nr, opgaveNr: i + 1, tax: t.taxonomie, weggelaten: it.weggelaten, teller, bijlageApart: true, antwoord: false });
      nr = r.nrEind;
      tmp.innerHTML = r.html;
      const delen = [...tmp.querySelector('section').children];
      const eigenBronnen = delen.filter(e => e.classList.contains('bron'));
      if (eigenBronnen.length) {
        bronnen.push({ html: `<div class="bronopg">Opgave ${i + 1} <i>${esc(it.opgave.titel)}</i></div>`, houd: true, ruimte: bronnen.length > 0 });
        eigenBronnen.forEach(b => bronnen.push({ html: b.outerHTML }));
      }
      delen.filter(e => !e.classList.contains('bron')).forEach((e, j, lijst) => {
        toets.push({ html: e.outerHTML, nieuw: j === 0, houd: e.tagName === 'H3' || (e.classList.contains('ctx') && lijst[j + 1] && lijst[j + 1].classList.contains('vraag')) });
      });
      if (r.bijlage) { tmp.innerHTML = r.bijlage; [...tmp.children].forEach(e => bijlage.push({ html: e.outerHTML })); }
    });
    toets.push({ html: '<div class="einde">einde ■</div>' });
    return { toets, bronnen, bijlage };
  }

  // verdeelt blokken over pagina's; geeft per pagina de lijst blok-elementen
  async function verdeel(blokken, meet) {
    const els = blokken.map(b => { const d = document.createElement('div'); d.className = 'blok'; d.innerHTML = b.html; if (b.ruimte) d.style.marginTop = '22px'; meet.appendChild(d); return d; });
    // wachten tot de afbeeldingen geladen zijn, anders kloppen de hoogtes niet
    await Promise.all([...meet.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    const hoog = els.map(e => e.getBoundingClientRect().height + (parseFloat(e.style.marginTop) || 0));
    // te hoog voor één pagina: verkleinen
    els.forEach((e, i) => { if (hoog[i] > RUIMTE) { const z = RUIMTE / hoog[i]; e.style.zoom = z; hoog[i] = RUIMTE; } });
    const paginas = []; let huidig = [], gebruikt = 0;
    const nieuwe = () => { if (huidig.length) paginas.push(huidig); huidig = []; gebruikt = 0; };
    blokken.forEach((b, i) => {
      if (b.nieuw) nieuwe();
      let h = hoog[i];
      if (b.houd && i + 1 < blokken.length && !blokken[i + 1].nieuw) h += hoog[i + 1];
      if (huidig.length && gebruikt + Math.min(h, RUIMTE) > RUIMTE) nieuwe();
      if (!huidig.length && b.ruimte) { els[i].style.marginTop = '0'; hoog[i] -= 22; }
      huidig.push(els[i]); gebruikt += hoog[i];
    });
    nieuwe();
    return paginas;
  }

  function pagina(blokEls, voet) {
    const p = document.createElement('div'); p.className = 'pdfpagina';
    const inhoud = document.createElement('div'); inhoud.className = 'pdfinhoud'; blokEls.forEach(e => inhoud.appendChild(e)); p.appendChild(inhoud);
    if (voet) {
      const v = document.createElement('div'); v.className = 'voet';
      v.innerHTML = `${voet.door ? '<div class="door">toets gaat door op de volgende pagina ►►►</div>' : ''}<div class="code">${esc(voet.code)}&nbsp;&nbsp;&nbsp; ${voet.nr} / ${voet.van}</div>`;
      p.appendChild(v);
    }
    return p;
  }

  async function naarJpeg(p) {
    const xml = new XMLSerializer().serializeToString(p);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCHAAL}" height="${H * SCHAAL}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${CSS}</style>${xml}</div></foreignObject></svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas'); c.width = W * SCHAAL; c.height = H * SCHAAL;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    return new Uint8Array(await blob.arrayBuffer());
  }

  function laadPdfLib() {
    if (window.PDFLib) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = BASIS + 'vendor/pdf-lib.min.js'; s.onload = res; s.onerror = () => rej(new Error('De PDF-bibliotheek kon niet worden geladen.')); document.head.appendChild(s); });
  }

  /** t: toets (versie al ingevuld), items: [{opgave, bank, weggelaten}], info: telling + bronnen/bijlage/toetsstof */
  async function maakPdf(t, items, info, voortgang = () => {}) {
    await laadPdfLib();
    const datumTijd = window.TM_EXPORT.datumTijd;
    const code = `${t.type === 'proef' ? 'PROEFTOETS' : 'TOETS'} · ${t.titel} · versie ${t.versie || 'A'}`;
    const delen = maakDelen(t, items, info, datumTijd);
    // meetvlak buiten beeld, met dezelfde opmaak als de pagina
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-20000px;top:0;';
    host.innerHTML = `<style>${CSS}</style><div class="pdfpagina" style="height:auto"><div class="pdfinhoud"></div></div>`;
    document.body.appendChild(host);
    const meet = host.querySelector('.pdfinhoud');
    try {
      // eerst alle afbeeldingen inlinen in de HTML van de blokken
      for (const deel of [delen.toets, delen.bronnen, delen.bijlage]) for (const b of deel) {
        if (!b.html.includes('<img')) continue;
        const d = document.createElement('div'); d.innerHTML = b.html; await inlineAfbeeldingen(d); b.html = d.innerHTML;
      }
      voortgang('Pagina\'s indelen…');
      const pags = [];
      const zet = blokken => { meet.innerHTML = ''; return verdeel(blokken, meet); };
      const toetsPag = await zet(delen.toets);
      toetsPag.forEach((p, i) => pags.push(pagina(p, { code, nr: i + 1, van: toetsPag.length, door: i === toetsPag.length - 2 })));
      if (delen.bronnen.length) {
        pags.push(pagina([], null)); // altijd één lege pagina tussen toets en bronnen
        const kop = { html: `<div class="kop-groot">Bronnen</div><p style="margin:0 0 18px">${esc(t.titel)} · versie ${esc(t.versie || 'A')}</p>` };
        const bronPag = await zet([kop, ...delen.bronnen]);
        bronPag.forEach((p, i) => pags.push(pagina(p, { code: code + ' · bronnen', nr: i + 1, van: bronPag.length })));
      }
      if (delen.bijlage.length) {
        if (pags.length % 2) pags.push(pagina([], null)); // uitwerkbijlage op een eigen vel bij dubbelzijdig printen
        const kop = { html: `<div class="kop-groot">Uitwerkbijlage</div><p style="margin:0">${esc(t.titel)} · versie ${esc(t.versie || 'A')}</p><div class="naamklas">Naam: ............................................................ &nbsp;&nbsp; Klas: ............</div>` };
        const bijlPag = await zet([kop, ...delen.bijlage]);
        bijlPag.forEach((p, i) => pags.push(pagina(p, { code: code + ' · uitwerkbijlage', nr: i + 1, van: bijlPag.length })));
      }
      const pdf = await window.PDFLib.PDFDocument.create();
      pdf.setTitle(code); pdf.setCreator('Toetsenmaker Kennemer Lyceum');
      for (let i = 0; i < pags.length; i++) {
        voortgang(`Pagina ${i + 1} van ${pags.length} maken…`);
        const jpg = await pdf.embedJpg(await naarJpeg(pags[i]));
        const pg = pdf.addPage([595.28, 841.89]);
        pg.drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
      }
      return { blob: new Blob([await pdf.save()], { type: 'application/pdf' }), paginas: pags.length };
    } finally { host.remove(); }
  }

  function bewaar(blob, naam) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: naam.normalize('NFD').replace(/[\u0300-\u036f]/g, '') });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  window.TM_PDF = { maakPdf, bewaar };
})();
