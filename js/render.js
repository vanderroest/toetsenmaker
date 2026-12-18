// Weergave van opgaven in examenstijl (scherm). De Word-export staat in export.js.
(function () {
  const C = window.TM_CONFIG;

  // vergelijkingen (Qv = -0,2L + 7, TO = P × Q, MK ≥ 10) nooit over twee regels: de spaties erin worden vaste spaties
  const TERM = String.raw`(?:€\s?)?(?:\d[\d.,]*%?[A-Za-zΔ∆²³']*|[A-Za-zΔ∆][A-Za-z0-9Δ∆_'’²³]*|\([^()\n]{1,40}\))`;
  const OP = String.raw`\s*(?:=|≤|≥|≈|\+|-|−|–|×|\*|\/|·|:)\s*`;
  const VGL = new RegExp(String.raw`(?<![\wÀ-ÿ])(?:[A-Za-zΔ∆][A-Za-z0-9Δ∆_'’]{0,6})\s*(?:=|≤|≥|≈)\s*[-−–+]?\s*${TERM}(?:${OP}[-−–]?${TERM})*`, 'g');
  const vast = s => String(s ?? '').replace(VGL, m => m.replace(/ /g, '\u00a0'));

  function esc(s) {
    return vast(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
      .replace(/&lt;(\/?)(sup|sub)&gt;/g, '<$1$2>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  }

  function bucketVan(opgave, bank) { return (opgave.data && opgave.data.figuren_bucket) || C.buckets[bank]; }
  function figuurPad(rel) { return String(rel || '').replace(/^figuren\//, ''); }
  function figuurUrl(opgave, bank, rel) { return rel ? TM_DB.figuurUrl(bucketVan(opgave, bank), figuurPad(rel)) : null; }

  // nummers: vraag-nr in opgave -> doorlopend nr in toets
  function hernummer(tekst, map) {
    if (!map) return tekst;
    let s = String(tekst || '').replace(/\b(vraag|vragen)\s+(\d+)/gi, (m, w, n) => map[n] ? `${w} ${map[n]}` : m);
    // verwijzingen naar figuren/tabellen/bronnen van examenopgaven ('ref') volgen de nummering in de toets
    if (map.__b) s = s.replace(/\b(informatiebron|figuur|tabel|bron)\s+(\d+)\b/gi, (m, w, n) => {
      const l = map.__b[(w + ' ' + n).toLowerCase()]; if (!l) return m;
      return w[0] === w[0].toUpperCase() ? l : l[0].toLowerCase() + l.slice(1);
    });
    return s;
  }
  // labels van de bronnen (Tabel n / Figuur n, doorlopend in de toets); verwijzingen ('ref') komen in map.__b
  function bronLabels(d, teller, map) {
    return (d.bronnen || []).map(b => {
      if (b.uitwerkbijlage) return '';
      const soort = b.type === 'tabel' ? 'tabel' : 'figuur';
      teller[soort] = (teller[soort] || 0) + 1;
      const label = (soort === 'tabel' ? 'Tabel ' : 'Figuur ') + teller[soort];
      if (b.ref && map) { map.__b = map.__b || {}; map.__b[String(b.ref).toLowerCase()] = label; }
      return label;
    });
  }

  function tabelHtml(b) {
    const kop = (b.kop || []).some(k => String(k).trim()) ? `<tr>${b.kop.map(k => `<th>${esc(k)}</th>`).join('')}</tr>` : '';
    const rijen = (b.rijen || []).map(r => `<tr>${r.map((c, i) => `<td class="${i && /^[-−+]?[\d.,%€ ]+$/.test(c) ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('');
    return `<table class="bron-tabel">${kop}${rijen}</table>`;
  }

  function bronHtml(b, opgave, bank, label, map) {
    const titel = b.uitwerkbijlage ? hernummer(b.titel || 'Uitwerkbijlage', map) : (b.titel || '');
    let inhoud;
    if (b.type === 'tabel' && !b.afbeelding) inhoud = tabelHtml(b);
    else {
      const url = figuurUrl(opgave, bank, b.afbeelding);
      inhoud = url ? `<img class="bron-fig" src="${url}" alt="${esc(titel || label)}" loading="lazy" style="max-width:${Math.min(b.breedte || 560, 560)}px">`
                   : `<div class="fig-ontbreekt">Figuur ontbreekt nog${b.opmerking ? ' — ' + esc(b.opmerking) : ''}</div>`;
    }
    return `<div class="bron${b.uitwerkbijlage ? ' bijlage' : ''}"><div class="bron-kop"><b>${b.uitwerkbijlage ? '' : label}</b> ${esc(titel)}</div>${inhoud}</div>`;
  }

  // Regels voor het weglaten van losse vragen (gebruikt door het voorstel, de editor en de export):
  // - de tussentekst van een weggelaten vraag blijft altijd staan (behalve een 'Tip'), want daar staan vaak gegevens;
  // - een 'Toon aan'-vraag met nog vragen erna wordt niet weggelaten (latere vragen gebruiken de uitkomst);
  // - een vraag waar een latere vraag naar verwijst ('vraag 3', 'je antwoord op de vorige vraag') wordt niet weggelaten;
  // - per opgave wordt hoogstens de helft van de vragen weggelaten, en er blijven er altijd minstens twee.
  const tussentekstBlijft = t => !!t && !/^\s*\(?tip\b/i.test(t);
  function weglaatRegels(d) {
    const vr = d.vragen || [], vast = new Set();
    vr.forEach((v, i) => {
      const later = vr.slice(i + 1);
      if (later.length && /toon\b.{0,80}\baan\b/i.test(v.tekst)) vast.add(v.nr);
      later.forEach((w, j) => {
        const t = `${w.tussentekst || ''} ${w.tekst}`.toLowerCase();
        if (new RegExp(`\\bvraag ${v.nr}\\b`).test(t)) vast.add(v.nr);
        if (j === 0 && /vorige vraag|je antwoord op|het antwoord op|uitkomst van|gebruik je antwoord|je berekende|je hebt berekend|je (net )?berekend hebt|berekende uitkomst/.test(t)) vast.add(v.nr);
      });
    });
    return { vast, maxWeg: Math.max(0, Math.min(Math.floor(vr.length / 2), vr.length - 2)) };
  }

  /**
   * opts: { bank, nrStart=1, opgaveNr, tax='geen', weggelaten=[], antwoord=false, meta=false, teller={tabel,figuur}, bijlageApart=false }
   * geeft { html, bijlage, antwoord, nrEind, nummers }
   */
  function opgave(o, opts = {}) {
    const d = o.data || o;
    const bank = opts.bank || 'toets';
    const weg = new Set(opts.weggelaten || []);
    const teller = opts.teller || { tabel: 0, figuur: 0 };
    let nr = opts.nrStart || 1;
    const map = {};
    d.vragen.forEach(v => { if (!weg.has(v.nr)) map[v.nr] = nr++; });
    const nrEind = nr;

    const kop = `<h3 class="opg-kop">Opgave${opts.opgaveNr ? ' ' + opts.opgaveNr : ''} <i>${esc(o.titel || d.titel)}</i></h3>`;
    const labels = bronLabels(d, teller, map);
    const ctx = (d.context || []).map(c => `<p class="ctx">${esc(hernummer(c, map))}</p>`).join('');
    let bronnen = '', bijlage = '';
    (d.bronnen || []).forEach((b, i) => {
      if (b.uitwerkbijlage) {
        const h = bronHtml(b, o, bank, '', map);
        if (opts.bijlageApart) bijlage += h; else bronnen += h;
      } else bronnen += bronHtml(b, o, bank, labels[i], map);
    });
    const vragen = d.vragen.map(v => {
      if (weg.has(v.nr)) return tussentekstBlijft(v.tussentekst) ? `<p class="ctx">${esc(hernummer(v.tussentekst, map))}</p>` : '';
      const tax = opts.tax === 'RTTI' ? ` (${v.rtti})` : opts.tax === 'OBIT' ? ` (${v.obit})` : '';
      // leerdoelen tonen met hun omschrijving, zonder code
      const ldNaam = c => (window.TM_LEERDOEL_NAAM && window.TM_LEERDOEL_NAAM(c)) || '';
      const lds = (v.leerdoelen || []).map(ldNaam).filter(Boolean);
      const meta = opts.meta ? `<div class="vraag-meta">RTTI ${esc(v.rtti)} · OBIT ${esc(v.obit)}${lds.length ? ' · ' + lds.map(esc).join('; ') : ''}</div>` : '';
      return `${v.tussentekst ? `<p class="ctx">${esc(hernummer(v.tussentekst, map))}</p>` : ''}
        <div class="vraag"><span class="vp">${v.punten}p${tax}</span><span class="vnr">${map[v.nr]}</span>
        <div class="vtekst">${esc(hernummer(v.tekst, map))}${meta}</div></div>`;
    }).join('');

    let antwoord = '';
    if (opts.antwoord !== false) {
      antwoord = d.vragen.filter(v => !weg.has(v.nr)).map(v => {
        const am = v.antwoordmodel || {};
        const figs = (am.figuren || []).map(f => { const u = figuurUrl(o, bank, f.afbeelding); return u ? `<img class="bron-fig" src="${u}" loading="lazy" style="max-width:${Math.min(f.breedte || 480, 480)}px">` : ''; }).join('');
        return `<div class="am-vraag"><div class="am-kop"><b>${map[v.nr]}</b> &nbsp;maximumscore ${v.punten}</div>
          ${am.voorbeeld ? `<p class="am-vb">${esc(hernummer(am.voorbeeld, map))}</p>` : ''}
          <ul class="am-stappen">${(am.stappen || []).map(s => `<li><span>${esc(hernummer(s.tekst, map))}</span><b>${s.p}</b></li>`).join('')}</ul>
          ${figs}${am.opmerking ? `<p class="am-opm">Opmerking voor de docent: ${esc(hernummer(am.opmerking, map))}</p>` : ''}</div>`;
      }).join('');
    }
    return { html: `<section class="opgave">${kop}${ctx}${bronnen}${vragen}</section>`, bijlage, antwoord, nrEind, nummers: map };
  }

  window.TM_RENDER = { bronLabels, esc, vast, weglaatRegels, tussentekstBlijft, opgave, figuurUrl, figuurPad, bucketVan, hernummer };
})();
