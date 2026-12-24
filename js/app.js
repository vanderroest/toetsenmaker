// Toetsenmaker – schermen en interactie (huisstijl Kennemer Lyceum)
(function () {
  const db = window.TM_DB, R = window.TM_RENDER, X = window.TM_EXPORT, I = window.TM_IMPORT;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = R.esc;
  const hoofd = $('#hoofd');

  const S = {
    wie: localStorage.getItem('tm_naam') || '',
    inst: { drempel_dubbel: 0.8, drempel_lijkt: 0.55, minuten_per_punt: 2 },
    lesbrieven: [], hoofdstukken: [], leerdoelen: new Map(),
    bank: { toets: null, proef: null }, volledig: new Map(),
    filters: { toets: {}, proef: {} }, overzicht: { zoek: '', status: '', schooljaar: '', vak: '', leerjaar: '' },
    mapKeuze: 'alle', bezig: 0
  };

  const LEERJAREN = ['klas 1', 'klas 2', 'klas 3', 'havo 4', 'havo 5', 'vwo 4', 'vwo 5', 'vwo 6'];
  const BOVENBOUW = LEERJAREN.filter(x => !x.startsWith('klas'));
  const FLAGTEKST = {
    figuur_ontbreekt: 'figuur ontbreekt', staat_in_adapt: 'staat in Adapt', examenopgave: 'examenopgave', examenstijl: 'examenstijl', antwoordmodel_gecorrigeerd: 'antwoordmodel gecorrigeerd',
    controle_gewenst: 'controle gewenst', puntentelling_aangepast: 'puntentelling aangepast', vraag_gereconstrueerd: 'vraag gereconstrueerd',
    toelichting: 'toelichting', dubbel: 'vrijwel gelijk aan andere opgave', lijkt_sterk: 'lijkt op andere opgave', nieuw: 'nieuw'
  };
  const WFLAGS = new Set(['figuur_ontbreekt', 'controle_gewenst', 'dubbel', 'lijkt_sterk']);
  const STATUS = { concept: 'Concept', ter_beoordeling: 'Ter beoordeling', klaar: 'Klaar', afgenomen: 'Afgenomen', vrijgegeven: 'Vrijgegeven', gearchiveerd: 'Gearchiveerd' };
  const ARCHIEF = ['afgenomen', 'vrijgegeven', 'gearchiveerd'];
  const STANDAARD_HULPMIDDELEN = ['woordenboek Nederlands', 'niet-grafische rekenmachine'];
  const voorbladVan = t => ({ papier: 'lijntjespapier', hulpmiddelen: [...STANDAARD_HULPMIDDELEN], extra: '', ...(t.voorblad || {}) });
  const TAX_KLEUR = { RTTI: { R: '#a9bdb5', T1: '#7d9cb3', T2: '#e9a04e', I: '#39576e' }, OBIT: { O: '#a9bdb5', B: '#7d9cb3', I: '#39576e', T: '#e9a04e' } };
  const duizend = n => Number(n || 0).toLocaleString('nl-NL');
  const aantal = (n, een, meer) => `${duizend(n)} ${n === 1 ? een : meer}`;
  const nOpg = n => aantal(n, 'opgave', 'opgaven');
  const nVr = n => aantal(n, 'vraag', 'vragen');
  // opslaan van de opgavenlijst gebeurt altijd na elkaar; twee snelle wijzigingen kunnen elkaar dan niet kruisen
  let opslagRij = Promise.resolve();
  const inRij = werk => { S.bezig++; const p = opslagRij.then(werk); opslagRij = p.catch(() => {}).then(() => { S.bezig--; }); return p; };
  const onthoud = (k, w) => { try { if (w === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, w); } catch (e) { /* geen opslag beschikbaar */ } return ''; };
  const ik = n => `<i class="ti ti-${n}" aria-hidden="true"></i>`;
  const banklabel = b => b === 'toets' ? `<span class="banklabel toets">${ik('lock')} Toets · toetsbank</span>` : `<span class="banklabel proef">${ik('pencil')} Proeftoets · proefbank</span>`;

  // ---------- hulpfuncties ----------
  // venster: sluit met Esc of een klik ernaast (niet als er iets kan worden ingevuld, dan zou de invoer verloren gaan)
  const vensters = [];
  function venster(html, opties = {}) {
    const vorige = document.activeElement;
    const a = document.createElement('div'); a.className = 'venster-achter';
    a.innerHTML = `<div class="venster" role="dialog" aria-modal="true" tabindex="-1" style="${opties.breed ? 'max-width:1000px' : ''}">${html}</div>`;
    document.body.appendChild(a); document.body.classList.add('met-venster');
    const v = { el: a, vast: !!opties.vast };
    v.sluit = () => {
      if (!a.isConnected) return;
      a.remove(); vensters.splice(vensters.indexOf(v), 1);
      if (!vensters.length) document.body.classList.remove('met-venster');
      if (vorige && vorige.isConnected && vorige.focus) vorige.focus({ preventScroll: true });
      if (opties.bijSluiten) opties.bijSluiten();
    };
    a.addEventListener('mousedown', e => { if (e.target === a && !opties.vast && !$('input:not([type=checkbox]), textarea, select', a)) v.sluit(); });
    $$('[data-sluit]', a).forEach(b => b.onclick = v.sluit);
    const kop = $('h2', a); if (kop) $('.venster', a).setAttribute('aria-label', kop.textContent.trim());
    vensters.push(v);
    ($('.knop.hoofd', a) || $('.venster', a)).focus({ preventScroll: true });
    return v;
  }
  document.addEventListener('keydown', e => {
    const v = vensters[vensters.length - 1];
    if (v && e.key === 'Escape' && !v.vast) { e.preventDefault(); v.sluit(); return; }
    if (v && e.key === 'Tab') { // de focus blijft binnen het venster
      const f = $$('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, summary, [tabindex="0"]', v.el).filter(x => x.offsetParent);
      if (!f.length) return;
      const nu = document.activeElement, buiten = !v.el.contains(nu);
      if (e.shiftKey && (nu === f[0] || buiten)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (nu === f[f.length - 1] || buiten)) { e.preventDefault(); f[0].focus(); }
      return;
    }
    // klikbare regels werken ook met Enter en de spatiebalk
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches(KLIKBAAR)) { e.preventDefault(); e.target.click(); }
  });
  const KLIKBAAR = '.regel[data-o], .regel[data-id], .regel[data-ga], .regel[data-sj], .map, .knoop, [data-mrij]';
  new MutationObserver(() => $$(KLIKBAAR).forEach(x => { if (!x.hasAttribute('tabindex')) { x.tabIndex = 0; if (!$('button', x)) x.setAttribute('role', 'button'); } })).observe(document.body, { childList: true, subtree: true });
  function bevestig(titel, tekst, knop = 'Doorgaan', gevaar = false) {
    return new Promise(res => {
      let antwoord = false;
      const v = venster(`<h2>${esc(titel)}</h2><p>${tekst}</p><div class="knoppen" style="justify-content:flex-end">
        <button class="knop" data-sluit>Annuleren</button><button class="knop ${gevaar ? 'gevaar' : 'hoofd'}" id="ja">${esc(knop)}</button></div>`, { bijSluiten: () => res(antwoord) });
      $('#ja', v.el).onclick = () => { antwoord = true; v.sluit(); };
    });
  }
  function invoer(titel, label, waarde = '') {
    return new Promise(res => {
      let antwoord = null;
      const v = venster(`<h2>${esc(titel)}</h2><label class="veld">${esc(label)}<input id="inv" value="${esc(waarde)}"></label>
        <div class="knoppen" style="justify-content:flex-end;margin-top:14px"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="ok">Opslaan</button></div>`, { bijSluiten: () => res(antwoord) });
      const ok = () => { antwoord = $('#inv', v.el).value.trim() || null; v.sluit(); };
      $('#ok', v.el).onclick = ok; $('#inv', v.el).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
      $('#inv', v.el).focus(); $('#inv', v.el).select();
    });
  }
  // opgave met antwoordmodel in een venster
  function toonOpgave(o, bank, weggelaten) {
    const r = R.opgave(o, { bank, weggelaten, meta: true });
    venster(`<div class="vensterkop"><span class="sub">${esc(herkomstKort(o))}</span><button class="knop" data-sluit>${ik('x')} Sluiten</button></div><div class="examen">${r.html}<h3 style="margin-top:22px">Antwoordmodel</h3>${r.antwoord}</div>`, { breed: true });
  }
  function fout(e) { console.error(e); venster(`<h2>Er ging iets mis</h2><div class="melding fout">${esc(e.message || e)}</div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`); }
  const ldHoofdstuk = code => { const l = S.leerdoelen.get(code); return l && l.lesbrief_code && l.hoofdstuk ? `${l.lesbrief_code} H${l.hoofdstuk}` : null; };
  const lesbriefTitel = code => (S.lesbrieven.find(l => l.code === code) || {}).titel || code;
  const schooljaarNu = () => { const d = new Date(), j = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${j}-${j + 1}`; };
  // Markering van toetsopgaven (17-12-2026): een opgave uit een afgenomen toets is drie schooljaren gemarkeerd.
  // Gemarkeerde opgaven worden niet automatisch voorgesteld; handmatig kiezen kan, met een waarschuwing.
  const MARKEER_JAREN = 3;
  const schooljaarVan = d => { const x = new Date(d), j = x.getMonth() >= 7 ? x.getFullYear() : x.getFullYear() - 1; return j; };
  async function markeringen(behalveToets) {
    const nu = schooljaarVan(new Date()), map = new Map();
    const ts = (await db.toetsen()).filter(x => x.type === 'toets' && x.id !== behalveToets && x.afgenomen_op && ['afgenomen', 'vrijgegeven', 'gearchiveerd'].includes(x.status) && nu - schooljaarVan(x.afgenomen_op) < MARKEER_JAREN);
    if (!ts.length) return map;
    (await db.toetsOpgavenVan(ts.map(x => x.id))).forEach(r => {
      if (!r.opgave_toets_id) return;
      const t = ts.find(x => x.id === r.toets_id), j = schooljaarVan(t.afgenomen_op) + MARKEER_JAREN;
      if (!map.has(r.opgave_toets_id)) map.set(r.opgave_toets_id, []);
      map.get(r.opgave_toets_id).push({ titel: t.titel, datum: t.afgenomen_op, vrij: `${j}-${j + 1}` });
    });
    return map;
  }
  const markeringTekst = m => m.map(x => `${esc(x.titel)} (afgenomen ${datumTekst(x.datum)})`).join(', ') + `. Vrij vanaf schooljaar ${m.map(x => x.vrij).sort().pop()}.`;
  const datumTekst = s => s ? new Date(s).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const komma = x => String(x).replace('.', ',');

  async function laadBasis() {
    const [inst, lb, hf, ld] = await Promise.all([db.instellingen(), db.lesbrieven(), db.hoofdstukken(), db.leerdoelen()]);
    Object.assign(S.inst, Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, Number(v)])));
    S.lesbrieven = lb; S.hoofdstukken = hf; S.leerdoelen = new Map(ld.map(l => [l.code, l]));
    window.TM_LEERDOEL_NAAM = c => (S.leerdoelen.get(c) || {}).omschrijving || '';
  }
  async function bankLijst(bank, opnieuw = false) {
    if (!S.bank[bank] || opnieuw) {
      const rijen = await db.opgavenLijst(bank);
      rijen.forEach(r => {
        r.hoofdstukken = [...new Set(r.leerdoelen.map(ldHoofdstuk).filter(Boolean))];
        r.lesbrieven = [...new Set(r.leerdoelen.map(c => (S.leerdoelen.get(c) || {}).lesbrief_code).filter(Boolean))];
      });
      S.bank[bank] = rijen;
    }
    return S.bank[bank];
  }
  async function volledige(bank, ids) {
    const nodig = ids.filter(id => !S.volledig.has(bank + '|' + id));
    if (nodig.length) (await db.opgaven(bank, nodig)).forEach(o => S.volledig.set(bank + '|' + o.id, o));
    return ids.map(id => S.volledig.get(bank + '|' + id)).filter(Boolean);
  }
  // leesbare herkomst in plaats van interne codes (de code staat in de tooltip)
  function herkomstKort(o) {
    const m = /Centraal examen (havo|vwo) [a-z]+ (\d{4}), tijdvak (\d)/i.exec(o.herkomst || '');
    if (m) return `Examen ${m[1]} ${m[2]}-${m[3]}`;
    const lds = o.leerdoelen || (o.data ? [...new Set(o.data.vragen.flatMap(v => v.leerdoelen))] : []);
    const per = {};
    lds.forEach(c => { const l = S.leerdoelen.get(c); if (l && l.lesbrief_code) (per[l.lesbrief_code] = per[l.lesbrief_code] || new Set()).add('H' + l.hoofdstuk); });
    const t = Object.entries(per).map(([lb, hs]) => `${lesbriefTitel(lb)} ${[...hs].sort().join(', ')}`).join(' · ');
    return (examen(o) ? 'Examenopgave · ' : stijl(o) ? 'Examenstijl · ' : '') + (t || o.id);
  }
  // ['vwo 4','vwo 5','vwo 6'] → 'vwo 4-6'
  const niveauKort = n => ['klas', 'havo', 'vwo'].map(x => { const j = n.filter(y => y.startsWith(x)).map(y => y.split(' ')[1]).sort(); return j.length ? `${x} ${j.length > 2 ? j[0] + '-' + j[j.length - 1] : j.join(', ')}` : ''; }).filter(Boolean).join(' · ');
  const examen = o => (o.flags || []).includes('examenopgave');       // uit een centraal examen
  const stijl = o => (o.flags || []).includes('examenstijl');         // zelf gemaakt in de stijl van het examen
  const examenniveau = o => examen(o) || stijl(o);
  const soortFilter = (soort, o) => !soort || ({ beide: examenniveau(o), examen: examen(o), stijl: stijl(o), geen: !examenniveau(o) })[soort];
  const opgaveNaam = id => { for (const b of ['toets', 'proef']) { const r = (S.bank[b] || []).find(y => y.id === id); if (r) return `"${r.titel}"`; } const v = [...S.volledig.values()].find(o => o.id === id); return v ? `"${v.titel}"` : id; };
  // korte melding onderaan met eventueel een knop (bijv. ongedaan maken)
  function toast(tekst, knop, actie) {
    $$('.toast').forEach(x => x.remove());
    const d = document.createElement('div'); d.className = 'toast';
    d.innerHTML = `<span>${tekst}</span>${knop ? `<button class="knop klein">${esc(knop)}</button>` : ''}`;
    document.body.appendChild(d);
    const weg = () => d.remove(); const tm = setTimeout(weg, 7000);
    if (knop) $('button', d).onclick = () => { clearTimeout(tm); weg(); actie(); };
  }
  function dekking(o) { const per = {}; o.data.vragen.forEach(v => v.leerdoelen.forEach(c => { per[c] = (per[c] || 0) + v.punten; })); return per; }

  // de herkomst vermeldt al of het een examenopgave of examenstijl is; dat hoeft niet ook nog als label
  const toonLabel = x => !['nieuw', 'toelichting', 'examenopgave', 'examenstijl'].includes(x);
  // label met info-bolletje: bij "vrijwel gelijk" en "lijkt op" staat bij hoveren welke opgave(n) het zijn
  function labelHtml(o, x, bank) {
    const tekst = esc(FLAGTEKST[x] || x);
    if (x !== 'dubbel' && x !== 'lijkt_sterk') return `<span class="lbl ${WFLAGS.has(x) ? 'w' : ''}">${tekst}</span>`;
    const ondergrens = x === 'dubbel' ? S.inst.drempel_dubbel : S.inst.drempel_lijkt;
    const bovengrens = x === 'dubbel' ? 2 : S.inst.drempel_dubbel;
    let lijst = (o.vergelijkbaar || (o.data && o.data.vergelijkbaar) || []).filter(v => v.oordeel ? v.oordeel === x : v.score >= ondergrens && v.score < bovengrens);
    if (!lijst.length) lijst = (o.vergelijkbaar || (o.data && o.data.vergelijkbaar) || []).slice(0, 3);
    const naam = id => { for (const b of [bank, bank === 'toets' ? 'proef' : 'toets']) { const r = (S.bank[b] || []).find(y => y.id === id); if (r) return `${r.titel}${b !== bank ? ` (${b === 'toets' ? 'toetsbank' : 'proefbank'})` : ''}`; } return ''; };
    const tip = lijst.length ? `${x === 'dubbel' ? 'Vrijwel gelijk aan' : 'Lijkt op'}:<br>` + lijst.map(v => `${esc(naam(v.id) || v.id)} (${komma(Number(v.score).toFixed(2))})`).join('<br>') : 'Geen gegevens over de vergelijkbare opgave.';
    return `<span class="lbl w">${tekst}<span class="infobol" tabindex="0" onclick="event.stopPropagation()">i<span class="tip">${tip}</span></span></span>`;
  }

  // ---------- naam ----------
  function vraagNaam() {
    return new Promise(res => {
      const v = venster(`<h2>Welkom bij de Toetsenmaker</h2><p>Vul eenmalig uw naam of afkorting in. Die wordt bewaard in deze browser en gebruikt in het logboek.</p>
        <label class="veld">Naam of afkorting<input id="naam" maxlength="40" value="${esc(S.wie)}"></label>
        <div class="knoppen" style="margin-top:14px;justify-content:flex-end"><button class="knop hoofd" id="ok">Opslaan</button></div>`, { vast: true });
      const ok = () => { const n = $('#naam', v.el).value.trim(); if (!n) return; localStorage.setItem('tm_naam', n); S.wie = n; v.sluit(); toonWie(); res(); };
      $('#ok', v.el).onclick = ok; $('#naam', v.el).onkeydown = e => { if (e.key === 'Enter') ok(); };
      $('#naam', v.el).focus();
    });
  }
  function toonWie() {
    const a = $('#avatar'); const d = S.wie.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    a.textContent = d.length ? (d.length > 1 ? d[0][0] + d[d.length - 1][0] : d[0].slice(0, 2)).toUpperCase() : '?';
    a.title = `${S.wie} · klik om te wijzigen`; a.onclick = () => vraagNaam();
  }

  // ---------- router en paginakop ----------
  async function route() {
    const [pad, query] = location.hash.replace(/^#\/?/, '').split('?');
    const q = new URLSearchParams(query || '');
    const d = pad.split('/');
    const sectie = d[0] === 'toets' || d[0] === 'toetsen' ? 'toets' : d[0];
    $$('.balk [data-nav]').forEach(a => a.classList.toggle('actief', a.dataset.nav === sectie));
    window.scrollTo(0, 0);
    document.body.classList.add('laadt'); $$('.toast').forEach(x => x.remove());
    try {
      if (S.flush) await S.flush();
      await opslagRij; // eerst alles opslaan, dan pas het volgende scherm laden
      if (d[0] === 'start' || !d[0]) await schermStart();
      else if (d[0] === 'toetsen') await schermToetsen(d[1] || 'toets');
      else if (d[0] === 'toets') await schermToets(d[1], +(q.get('stap') || 0));
      else if (d[0] === 'bank') await schermBank(d[1] === 'proef' ? 'proef' : 'toets', q.get('kies'));
      else if (d[0] === 'leerdoelen') await schermLeerdoelen();
      else if (d[0] === 'beheer') await schermBeheer();
      else location.hash = '#/start';
    } catch (e) { fout(e); }
    finally { document.body.classList.remove('laadt'); }
  }
  function kader({ titel, sub = '', knoppen = '', tabs = '' }) {
    hoofd.innerHTML = `<div class="kopvlak"><div class="rij"><h1><span id="kopTitel">${titel}</span>${sub ? `<div class="sub" style="font-size:14px;font-weight:400;margin-top:4px">${sub}</div>` : ''}</h1>${knoppen}</div>${tabs ? `<div class="tabs">${tabs}</div>` : ''}</div><div class="inhoud" id="inhoud"></div>`;
    if (!tabs) $('.kopvlak .rij').style.paddingBottom = '18px';
    document.title = `${$('#kopTitel').textContent.trim()} · Toetsenmaker`;
    return $('#inhoud');
  }

  // ---------- start ----------
  async function schermStart() {
    const el = kader({ titel: `Goedendag${S.wie ? ', ' + esc(S.wie) : ''}`, sub: 'Toetsen en proeftoetsen samenstellen uit de vraagbank van de sectie',
      knoppen: `<div class="knoppen"><button class="knop" id="nProef">${ik('plus')} Nieuwe proeftoets</button><button class="knop hoofd" id="nToets">${ik('plus')} Nieuwe toets</button></div>` });
    $('#nToets').onclick = () => nieuweToets('toets'); $('#nProef').onclick = () => nieuweToets('proef');
    el.innerHTML = '<p>Laden…</p>';
    const [toetsen, lt, lp] = await Promise.all([db.toetsen(), bankLijst('toets'), bankLijst('proef')]);
    const actief = toetsen.filter(t => !ARCHIEF.includes(t.status));
    const mijn = actief.filter(t => S.wie && (t.bijgewerkt_door === S.wie || t.aangemaakt_door === S.wie)).slice(0, 6);
    const recent = actief.filter(t => !mijn.includes(t)).slice(0, 6);
    const nEx = lt.filter(examen).length, nSt = lt.filter(stijl).length;
    const blok = (titel, lijst, leeg) => `<h2 class="blokkop">${titel}</h2>
        ${lijst.length ? `<div class="kaarten">${lijst.map(kaartToets).join('')}</div>` : `<div class="leeg" style="padding:20px">${leeg}</div>`}`;
    el.innerHTML = `<div class="indeling-start">
      <div>${blok('Mijn toetsen', mijn, 'U heeft nog geen toetsen bewerkt. Begin met "Nieuwe toets" of "Nieuwe proeftoets".')}
        ${recent.length ? `<div style="margin-top:24px">${blok('Laatst bewerkt door collega\'s', recent, '')}</div>` : ''}
        <p style="margin-top:14px"><a href="#/toetsen">Alle toetsen en proeftoetsen bekijken ${ik('arrow-right')}</a></p></div>
      <div class="startzij"><div class="paneel"><h2>Vraagbank</h2>
        <div class="regel" data-ga="#/bank/toets"><span class="banklabel toets">${ik('lock')} Toetsbank</span><span class="hoofdtekst"></span><b>${duizend(lt.length)}</b>${ik('chevron-right')}</div>
        <div class="regel" data-ga="#/bank/proef"><span class="banklabel proef">${ik('pencil')} Proefbank</span><span class="hoofdtekst"></span><b>${duizend(lp.length)}</b>${ik('chevron-right')}</div>
        <p class="sub" style="margin-top:12px">${S.lesbrieven.length} lesbrieven · <a href="#/leerdoelen">${duizend(S.leerdoelen.size)} leerdoelen</a></p></div>
        ${nEx || nSt ? `<div class="paneel"><h2>Examenopgaven</h2><p class="sub" style="margin-top:0">De toetsbank bevat ${[nEx ? `${duizend(nEx)} opgaven uit de centrale examens van havo en vwo` : '', nSt ? `${nSt} zelf ontwikkelde opgaven in examenstijl` : ''].filter(Boolean).join(' en ')}, met bronnen, uitwerkbijlagen en antwoordmodel.</p>
          <button class="knop" id="naarEx">${ik('certificate')} Bekijk examenopgaven</button></div>` : ''}</div></div>`;
    if ($('#naarEx')) $('#naarEx').onclick = () => { S.filters.toets = { soort: 'beide' }; location.hash = '#/bank/toets'; };
    $$('[data-ga]', el).forEach(r => r.onclick = () => { location.hash = r.dataset.ga; });
  }
  function kaartToets(t) {
    const n = (t.toets_opgaven && t.toets_opgaven[0] && t.toets_opgaven[0].count) || 0;
    return `<a class="kaart" href="#/toets/${t.id}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center">${t.type === 'toets' ? `<span class="banklabel toets" style="font-size:11px;padding:2px 9px">${ik('lock')} Toets</span>` : `<span class="banklabel proef" style="font-size:11px;padding:1px 8px">${ik('pencil')} Proeftoets</span>`}<span class="status ${t.status}">${STATUS[t.status]}</span></div>
      <h3>${esc(t.titel)}</h3><div class="sub">${esc([t.vak, t.leerjaar, t.schooljaar].filter(Boolean).join(' · '))}</div>
      <div class="sub" style="margin-top:8px">${nOpg(n)} · bewerkt door ${esc(t.bijgewerkt_door || t.aangemaakt_door || '–')}, ${datumTekst(t.bijgewerkt_op)}</div></a>`;
  }

  // ---------- toetsoverzicht ----------
  async function schermToetsen(tab) {
    const tabs = ['toets', 'proef', 'archief'].map(t => `<a href="#/toetsen/${t}" class="${tab === t ? 'actief' : ''}">${{ toets: `${ik('lock')} Toetsen`, proef: `${ik('pencil')} Proeftoetsen`, archief: `${ik('archive')} Archief` }[t]}</a>`).join('');
    const el = kader({ titel: 'Toetsen', tabs,
      knoppen: tab === 'archief' ? '' : `<div class="knoppen"><button class="knop hoofd" id="nieuw">${ik('plus')} Nieuwe ${tab === 'toets' ? 'toets' : 'proeftoets'}</button></div>` });
    if ($('#nieuw')) $('#nieuw').onclick = () => nieuweToets(tab);
    const [alle, mappen] = await Promise.all([db.toetsen(), db.mappen()]);
    const toetsen = tab === 'archief' ? alle.filter(t => ARCHIEF.includes(t.status)) : alle.filter(t => t.type === tab && !ARCHIEF.includes(t.status));
    const f = S.overzicht;
    const jaren = [...new Set(alle.map(t => t.schooljaar).filter(Boolean))].sort().reverse();
    el.innerHTML = `<div class="indeling-overzicht"><div class="paneel mappen" id="mappen"></div><div>
      <div class="knoppen" style="margin-bottom:14px"><input type="search" class="zoekveld" id="zoek" placeholder="Zoek op titel" value="${esc(f.zoek)}" style="max-width:300px">
      ${tab !== 'archief' ? `<select class="zoekveld" id="status" style="width:auto"><option value="">Alle statussen</option>${['concept', 'ter_beoordeling', 'klaar'].map(k => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${STATUS[k]}</option>`).join('')}</select>` : ''}
      <select class="zoekveld" id="jaar" style="width:auto"><option value="">Alle schooljaren</option>${jaren.map(j => `<option ${f.schooljaar === j ? 'selected' : ''}>${j}</option>`).join('')}</select>
      <select class="zoekveld" id="fvak" style="width:auto"><option value="">Alle vakken</option>${['economie', 'bedrijfseconomie'].map(j => `<option ${f.vak === j ? 'selected' : ''}>${j}</option>`).join('')}</select>
      <select class="zoekveld" id="flj" style="width:auto"><option value="">Alle leerjaren</option>${LEERJAREN.map(j => `<option ${f.leerjaar === j ? 'selected' : ''}>${j}</option>`).join('')}</select>
      <button class="knop klein stil verborgen" id="oWis">${ik('filter-off')} Filters wissen</button></div>
      <div id="lijst"></div></div></div>`;
    const tekenMappen = () => {
      const k = S.mapKeuze;
      const kind = (pid, diepte) => mappen.filter(m => (m.parent_id || null) === pid).map(m =>
        `<div class="map ${k === m.id ? 'actief' : ''}" data-map="${m.id}" style="padding-left:${10 + diepte * 14}px"><span>${ik('folder')} ${esc(m.naam)}</span><span>${toetsen.filter(t => t.map_id === m.id).length}</span></div>${kind(m.id, diepte + 1)}`).join('');
      $('#mappen').innerHTML = `<h2>Mappen</h2><div class="map ${k === 'alle' ? 'actief' : ''}" data-map="alle"><span>Alle</span><span>${toetsen.length}</span></div>
        <div class="map ${k === 'geen' ? 'actief' : ''}" data-map="geen"><span>Zonder map</span><span>${toetsen.filter(t => !t.map_id).length}</span></div>${kind(null, 0)}
        <div class="knoppen" style="margin-top:12px"><button class="knop klein" id="nieuweMap">${ik('folder-plus')} Nieuwe map</button>${mappen.some(m => m.id === k) ? `<button class="knop ikoon" id="hernoem" title="Hernoemen">${ik('edit')}</button><button class="knop ikoon gevaar" id="weg" title="Verwijderen">${ik('trash')}</button>` : ''}</div>`;
      $$('[data-map]', $('#mappen')).forEach(d => d.onclick = () => { S.mapKeuze = d.dataset.map; tekenMappen(); tekenLijst(); });
      $('#nieuweMap').onclick = async () => { const naam = await invoer('Nieuwe map', 'Naam (bijvoorbeeld 2026-2027, 5 vwo of SE)'); if (naam) { await db.nieuweMap(naam, mappen.some(m => m.id === k) ? k : null); schermToetsen(tab); } };
      if ($('#hernoem')) $('#hernoem').onclick = async () => { const naam = await invoer('Map hernoemen', 'Nieuwe naam', mappen.find(m => m.id === k).naam); if (naam) { await db.hernoemMap(k, naam); schermToetsen(tab); } };
      if ($('#weg')) $('#weg').onclick = async () => { if (await bevestig('Map verwijderen', 'De map en eventuele submappen worden verwijderd. De toetsen erin blijven bestaan, zonder map.', 'Verwijderen', true)) { await db.verwijderMap(k); S.mapKeuze = 'alle'; schermToetsen(tab); } };
    };
    const tekenLijst = () => {
      const k = S.mapKeuze, z = f.zoek.toLowerCase();
      const lijst = toetsen.filter(t => (k === 'alle' || (k === 'geen' ? !t.map_id : t.map_id === k)) && (!f.status || tab === 'archief' || t.status === f.status) && (!f.schooljaar || t.schooljaar === f.schooljaar) && (!f.vak || t.vak === f.vak) && (!f.leerjaar || t.leerjaar === f.leerjaar) && (!z || t.titel.toLowerCase().includes(z)));
      const n = t => (t.toets_opgaven && t.toets_opgaven[0] && t.toets_opgaven[0].count) || 0;
      const gefilterd = !!(z || f.schooljaar || f.vak || f.leerjaar || (f.status && tab !== 'archief'));
      $('#oWis').classList.toggle('verborgen', !gefilterd);
      $('#lijst').innerHTML = lijst.length ? `<div class="regels">${lijst.map(t => `<div class="regel" data-id="${t.id}">
          ${tab === 'archief' ? (t.type === 'toets' ? `<span class="banklabel toets" style="font-size:11px">${ik('lock')}</span>` : `<span class="banklabel proef" style="font-size:11px">${ik('pencil')}</span>`) : ''}
          <div class="hoofdtekst"><div class="titel">${esc(t.titel)}</div><div class="meta">${esc([t.soort, t.vak, t.leerjaar, t.schooljaar, t.periode && 'periode ' + t.periode].filter(Boolean).join(' · '))} · ${nOpg(n(t))}</div></div>
          <span class="status ${t.status}">${STATUS[t.status]}${t.afgenomen_op ? ' ' + datumTekst(t.afgenomen_op) : ''}</span>
          <span class="sub" style="min-width:130px;text-align:right">${esc(t.bijgewerkt_door || '')}<br>${datumTekst(t.bijgewerkt_op)}</span></div>`).join('')}</div>`
        : `<div class="leeg"><p>${gefilterd ? 'Geen resultaten met deze filters.' : tab === 'archief' ? 'Hier komen toetsen die zijn afgenomen of gearchiveerd.' : k === 'alle' ? `Nog geen ${tab === 'toets' ? 'toetsen' : 'proeftoetsen'}.` : `Nog geen ${tab === 'toets' ? 'toetsen' : 'proeftoetsen'} in deze map.`}</p>
          ${gefilterd ? `<button class="knop" id="oWis2">${ik('filter-off')} Filters wissen</button>` : tab !== 'archief' ? `<button class="knop" id="nieuw2">${ik('plus')} Nieuwe ${tab === 'toets' ? 'toets' : 'proeftoets'}</button>` : ''}</div>`;
      const wis = () => { S.overzicht = { zoek: '', status: '', schooljaar: '', vak: '', leerjaar: '' }; schermToetsen(tab); };
      $('#oWis').onclick = wis; if ($('#oWis2')) $('#oWis2').onclick = wis; if ($('#nieuw2')) $('#nieuw2').onclick = () => nieuweToets(tab);
      $$('[data-id]', $('#lijst')).forEach(d => d.onclick = () => { location.hash = '#/toets/' + d.dataset.id; });
    };
    $('#zoek').oninput = e => { f.zoek = e.target.value; tekenLijst(); };
    if ($('#status')) $('#status').onchange = e => { f.status = e.target.value; tekenLijst(); };
    $('#jaar').onchange = e => { f.schooljaar = e.target.value; tekenLijst(); };
    $('#fvak').onchange = e => { f.vak = e.target.value; tekenLijst(); };
    $('#flj').onchange = e => { f.leerjaar = e.target.value; tekenLijst(); };
    tekenMappen(); tekenLijst();
  }

  async function nieuweToets(type) {
    const lVak = onthoud('tm_vak') || 'economie', lLj = onthoud('tm_leerjaar');
    const v = venster(`<h2>Nieuwe ${type === 'toets' ? 'toets' : 'proeftoets'}</h2><p>${banklabel(type)}</p>
      <p class="sub">Een ${type === 'toets' ? 'toets bevat alleen opgaven uit de toetsbank' : 'proeftoets bevat alleen opgaven uit de proefbank'}. Dit ligt vast en kan later niet worden gewijzigd.</p>
      <div class="raster"><label class="veld" style="grid-column:1/-1">Titel<input id="t_titel" placeholder="Bijvoorbeeld: SE 2 Markt en overheid"><span class="veldfout verborgen" id="t_fout">Vul een titel in.</span></label>
      <label class="veld">Soort (voorblad)<input id="t_soort" value="${type === 'toets' ? 'Schoolexamen' : 'Proeftoets'}"></label>
      <label class="veld">Vak<select id="t_vak">${['economie', 'bedrijfseconomie'].map(x => `<option ${x === lVak ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="veld">Leerjaar<select id="t_leerjaar"><option value="">Kies een leerjaar…</option>${LEERJAREN.map(x => `<option ${x === lLj ? 'selected' : ''}>${x}</option>`).join('')}</select><span class="veldfout verborgen" id="t_fout2">Kies een leerjaar.</span></label>
      <label class="veld">Schooljaar<input id="t_jaar" value="${schooljaarNu()}"></label></div>
      <div class="knoppen" style="margin-top:18px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="maak">Aanmaken</button></div>`);
    $('#t_titel', v.el).focus();
    $$('input', v.el).forEach(x => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#maak', v.el).click(); } });
    $('#maak', v.el).onclick = async () => {
      const titel = $('#t_titel', v.el).value.trim(), lj = $('#t_leerjaar', v.el).value;
      $('#t_fout', v.el).classList.toggle('verborgen', !!titel); $('#t_fout2', v.el).classList.toggle('verborgen', !!lj);
      if (!titel) { $('#t_titel', v.el).focus(); return; }
      if (!lj) { $('#t_leerjaar', v.el).focus(); return; }
      $('#maak', v.el).disabled = true; onthoud('tm_vak', $('#t_vak', v.el).value); onthoud('tm_leerjaar', lj);
      try {
        const t = await db.nieuweToets({ type, titel, soort: $('#t_soort', v.el).value, vak: $('#t_vak', v.el).value, leerjaar: lj, niveau: lj.split(' ')[0],
          schooljaar: $('#t_jaar', v.el).value, map_id: ['alle', 'geen'].includes(S.mapKeuze) ? null : S.mapKeuze, aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
        await db.log(S.wie, 'toets aangemaakt', t.id, { titel });
        v.sluit(); location.hash = `#/toets/${t.id}?stap=1`; // eerst gegevens (en daarna eventueel de matrijs)
      } catch (e) { $('#maak', v.el).disabled = false; fout(e); }
    };
  }

  // ---------- toetseditor ----------
  async function laadToetsItems(t) {
    const regels = await db.toetsOpgaven(t.id);
    const ids = regels.map(r => r.opgave_toets_id || r.opgave_proef_id).filter(Boolean);
    await volledige(t.type, ids);
    return regels.map(r => {
      const id = r.opgave_toets_id || r.opgave_proef_id;
      const o = id ? S.volledig.get(t.type + '|' + id) : null;
      const opgave = o || (r.snapshot ? { id: r.snapshot.id, titel: r.snapshot.titel, flags: [], data: r.snapshot } : null);
      return opgave && { opgave, bank: (r.snapshot && r.snapshot.bank) || t.type, weggelaten: r.weggelaten_vragen || [], archief: !o };
    }).filter(Boolean);
  }
  function telling(items) {
    let vragen = 0, punten = 0; const rtti = {}, obit = {}, stof = {};
    items.forEach(it => it.opgave.data.vragen.forEach(v => {
      if (it.weggelaten.includes(v.nr)) return;
      vragen++; punten += v.punten; rtti[v.rtti] = (rtti[v.rtti] || 0) + v.punten; if (v.obit) obit[v.obit] = (obit[v.obit] || 0) + v.punten;
      const hfs = [...new Set(v.leerdoelen.map(ldHoofdstuk).filter(Boolean))];
      hfs.forEach(h => { stof[h] = (stof[h] || 0) + v.punten / hfs.length; });
    }));
    return { opgaven: items.length, vragen, punten, minuten: Math.round(punten * (S.inst.minuten_per_punt || 2)), rtti, obit, stof };
  }
  // verdeling over de gekozen taxonomie (zonder keuze: RTTI), altijd in de vaste volgorde
  function taxVerdeling(t, tl) {
    const naam = t.taxonomie === 'OBIT' ? 'OBIT' : 'RTTI', w = naam === 'OBIT' ? tl.obit : tl.rtti;
    return { naam, lijst: TAXKOL[naam].filter(k => w[k]).map(k => [k, w[k]]), kleur: TAX_KLEUR[naam] };
  }
  const vraagTax = (t, v) => (t.taxonomie === 'OBIT' ? v.obit : v.rtti) || '';

  // ---------- toetsmatrijs ----------
  // t.matrijs = { aan, rijen: 'hoofdstuk'|'leerdoel', invoer: 'punten'|'procent', totaal, rijlijst: [sleutel], cellen: { sleutel: { kolom: waarde } } }
  const TAXKOL = { RTTI: ['R', 'T1', 'T2', 'I'], OBIT: ['O', 'B', 'I', 'T'], geen: ['punten'] };
  const matKolommen = t => TAXKOL[t.taxonomie] || TAXKOL.geen;
  const vraagKolom = (t, v) => t.taxonomie === 'RTTI' ? v.rtti : t.taxonomie === 'OBIT' ? v.obit : 'punten';
  const vraagRijen = (v, rijen) => rijen === 'leerdoel' ? [...new Set(v.leerdoelen)] : [...new Set(v.leerdoelen.map(ldHoofdstuk).filter(Boolean))];
  const rijLabel = (sleutel, rijen) => { if (rijen === 'leerdoel') return (S.leerdoelen.get(sleutel) || {}).omschrijving || sleutel; const [lb, hf] = sleutel.split(' '); return `${lesbriefTitel(lb)} ${hf}`; };
  const getal = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
  function matTotaal(m) {
    if (m.totaal) return Number(m.totaal);
    if (m.invoer === 'punten') return Object.values(m.cellen || {}).reduce((s, r) => s + Object.values(r).reduce((a, b) => a + (Number(b) || 0), 0), 0);
    return 0;
  }
  function doelPunten(m, rij, kol) {
    const v = m.cellen?.[rij]?.[kol];
    if (v === undefined || v === null || v === '') return null;
    return m.invoer === 'procent' ? Number(v) / 100 * matTotaal(m) : Number(v);
  }
  function gerealiseerd(t, items, m) {
    const cel = {}, overig = {}; const inMatrijs = new Set(m.rijlijst || []);
    items.forEach(it => it.opgave.data.vragen.forEach(v => {
      if (it.weggelaten.includes(v.nr)) return;
      const kol = vraagKolom(t, v), rijen = vraagRijen(v, m.rijen);
      if (!rijen.length) { overig[kol] = (overig[kol] || 0) + v.punten; return; }
      rijen.forEach(r => {
        const doel = inMatrijs.has(r) ? (cel[r] = cel[r] || {}) : overig;
        doel[kol] = (doel[kol] || 0) + v.punten / rijen.length;
      });
    }));
    return { cel, overig };
  }
  // op doel: afwijking hoogstens 1 punt bij een doel van 4 punten of meer, hoogstens een half punt bij kleinere doelen
  const marge = doel => doel >= 4 ? 1 : 0.5;
  const celStatus = (doel, nu) => doel === null ? (nu > 0 ? 'extra' : '') : Math.abs(nu - doel) <= marge(doel) + 1e-9 ? 'ok' : 'af';
  function matAfwijkingen(t, items) {
    const m = t.matrijs; if (!m || !m.aan) return 0;
    const g = gerealiseerd(t, items, m); let n = 0;
    (m.rijlijst || []).forEach(r => matKolommen(t).forEach(k => { const d = doelPunten(m, r, k); if (d !== null && celStatus(d, g.cel[r]?.[k] || 0) === 'af') n++; }));
    return n;
  }
  // tabel doel ↔ gerealiseerd (voor samenvatting, controleren en Word)
  function matOverzicht(t, items) {
    const m = t.matrijs, kols = matKolommen(t), g = gerealiseerd(t, items, m);
    const rijen = (m.rijlijst || []).map(r => ({ sleutel: r, label: rijLabel(r, m.rijen), cellen: kols.map(k => ({ doel: doelPunten(m, r, k), nu: g.cel[r]?.[k] || 0 })) }));
    if (Object.keys(g.overig).length) rijen.push({ sleutel: '', label: m.rijen === 'leerdoel' ? 'Overige leerdoelen' : 'Overige hoofdstukken', overig: true, cellen: kols.map(k => ({ doel: null, nu: g.overig[k] || 0 })) });
    return { kols, rijen };
  }
  function matKleinHtml(t, items) {
    const o = matOverzicht(t, items), kols = o.kols;
    // alleen rijen met een doel of met gekozen punten, anders wordt de lijst per leerdoel te lang
    const rijen = o.rijen.filter(r => r.cellen.some(c => c.doel !== null || c.nu > 0));
    if (o.rijen.length && !rijen.length) return '<p class="sub">Nog geen doelen ingevuld en nog geen punten gekozen.</p>';
    if (!rijen.length) return '<p class="sub">De matrijs heeft nog geen rijen.</p>';
    const perLd = t.matrijs.rijen === 'leerdoel';
    const cellen = r => r.cellen.map(c => `<td class="${celStatus(c.doel, c.nu)}">${getal(c.nu)}${c.doel !== null ? `<span>/${getal(c.doel)}</span>` : ''}</td>`).join('');
    const kop = `<tr>${perLd ? '' : '<th class="rijnaam"></th>'}${kols.map(k => `<th>${k === 'punten' ? 'punten' : k}</th>`).join('')}</tr>`;
    let vorig = null;
    const body = rijen.map(r => {
      if (perLd) return `<tr class="groep"><td colspan="${kols.length}" ${r.overig ? '' : `data-mrij="${esc(r.sleutel)}"`}>${esc(r.label)}</td></tr><tr>${cellen(r)}</tr>`;
      if (r.overig) return `<tr class="groep"><td colspan="${kols.length + 1}">Buiten de matrijs</td></tr><tr><td class="rijnaam"></td>${cellen(r)}</tr>`;
      const [lb, hf] = r.sleutel.split(' '), nieuw = lb !== vorig; vorig = lb;
      return `${nieuw ? `<tr class="groep"><td colspan="${kols.length + 1}">${esc(lesbriefTitel(lb))}</td></tr>` : ''}<tr><td class="rijnaam" data-mrij="${esc(r.sleutel)}" title="Opgaven zoeken bij ${esc(r.label)}">${esc(hf)}</td>${cellen(r)}</tr>`;
    }).join('');
    return `<table class="mtabel klein">${kop}${body}</table>
      <p class="sub" style="font-size:12px;margin-top:6px">Gekozen / doel in punten. Klik op een ${perLd ? 'leerdoel' : 'hoofdstuk'} om passende opgaven te zoeken.</p>`;
  }
  function matGrootHtml(t, items) {
    const { kols, rijen } = matOverzicht(t, items);
    const som = (r, f) => r.cellen.reduce((a, c) => a + (f(c) || 0), 0), totKol = kols.length > 1;
    return `<table class="mtabel"><tr><th>${t.matrijs.rijen === 'leerdoel' ? 'Leerdoel' : 'Hoofdstuk'}</th>${kols.map(k => `<th>${k === 'punten' ? 'Punten (gekozen / doel)' : k}</th>`).join('')}${totKol ? '<th>Totaal</th>' : ''}</tr>
      ${rijen.map(r => `<tr><td>${esc(r.label)}</td>${r.cellen.map(c => `<td class="${celStatus(c.doel, c.nu)}">${getal(c.nu)}${c.doel !== null ? ` <span>/ ${getal(c.doel)}</span>` : ''}</td>`).join('')}${totKol ? `<td><b>${getal(som(r, c => c.nu))}</b>${r.overig ? '' : ` <span>/ ${getal(som(r, c => c.doel))}</span>`}</td>` : ''}</tr>`).join('')}</table>`;
  }
  function matWordTabel(t, items) {
    const { kols, rijen } = matOverzicht(t, items);
    return { kop: [t.matrijs.rijen === 'leerdoel' ? 'Leerdoel' : 'Hoofdstuk', ...kols.map(k => k === 'punten' ? 'Punten' : k), 'Totaal'],
      rijen: rijen.map(r => [r.label, ...r.cellen.map(c => c.doel !== null ? `${getal(c.nu)} / ${getal(c.doel)}` : getal(c.nu)), `${getal(r.cellen.reduce((a, c) => a + c.nu, 0))}${r.overig ? '' : ' / ' + getal(r.cellen.reduce((a, c) => a + (c.doel || 0), 0))}`]) };
  }
  // hoofdstukken die bij vak en niveau van de toets passen, gegroepeerd per lesbrief
  async function matKeuzeHoofdstukken(t) {
    const lijst = await bankLijst(t.type), set = new Set();
    lijst.filter(o => o.vak === t.vak && (!t.niveau || o.niveau.some(n => n.startsWith(t.niveau)))).forEach(o => o.hoofdstukken.forEach(h => set.add(h)));
    const per = {}; [...set].forEach(h => { const [lb] = h.split(' '); (per[lb] = per[lb] || []).push(h); });
    return S.lesbrieven.filter(l => per[l.code]).map(l => ({ lesbrief: l, hoofdstukken: per[l.code].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })) }));
  }
  const leerdoelenVan = hfSleutel => { const [lb, hf] = hfSleutel.split(' '); return [...S.leerdoelen.values()].filter(x => x.lesbrief_code === lb && 'H' + x.hoofdstuk === hf).map(x => x.code); };

  // ---------- automatisch voorstel uit de matrijs (js/voorstel.js) ----------
  const V = window.TM_VOORSTEL;
  const VOORSTEL_STANDAARD = { omin: '', omax: '', vmin: '', vmax: '', losse: true, recent: true, proefklas: true, figuur: true, adapt: false, examen: '' };
  const vorigSchooljaar = sj => { const m = /^(\d{4})-(\d{4})$/.exec(sj || ''); return m ? `${+m[1] - 1}-${+m[2] - 1}` : ''; };
  const matDoelen = t => { const m = t.matrijs, d = {}; (m.rijlijst || []).forEach(r => matKolommen(t).forEach(k => { const p = doelPunten(m, r, k); if (p !== null) d[r + '|' + k] = p; })); return d; };
  // een opgave omzetten naar punten per matrijscel
  function voorstelVorm(t, o, id) {
    const m = t.matrijs, rows = new Set(m.rijlijst || []), regels = R.weglaatRegels(o.data);
    return { id: id || o.id, examen: examenniveau(o), vergelijkbaar: (o.data && o.data.vergelijkbaar) || [], maxWeg: regels.maxWeg, vragen: o.data.vragen.map(v => {
      const kol = vraagKolom(t, v), rs = vraagRijen(v, m.rijen);
      return { nr: v.nr, punten: v.punten, vast: regels.vast.has(v.nr), cellen: rs.length ? rs.map(r => [(rows.has(r) ? r : 'overig') + '|' + kol, v.punten / rs.length]) : [['overig|' + kol, v.punten]] };
    }) };
  }
  // kandidaten uit de bank die bij vak, niveau en de rijen van de matrijs passen, met de gekozen uitsluitingen
  async function voorstelKandidaten(t, opt) {
    const m = t.matrijs, rows = new Set(m.rijlijst || []);
    const uitsluiten = new Set(), proefIds = new Set(); let recentAantal = 0;
    if (opt.recent || (opt.proefklas && t.type === 'toets')) {
      const alle = (await db.toetsen()).filter(x => x.id !== t.id);
      const sj = t.schooljaar || schooljaarNu(), jaren = [sj, vorigSchooljaar(sj)];
      const recent = opt.recent ? alle.filter(x => x.type === t.type && jaren.includes(x.schooljaar)) : [];
      const proef = opt.proefklas && t.type === 'toets' && t.leerjaar ? alle.filter(x => x.type === 'proef' && x.leerjaar === t.leerjaar && x.schooljaar === t.schooljaar) : [];
      const rset = new Set(recent.map(x => x.id));
      (await db.toetsOpgavenVan([...recent, ...proef].map(x => x.id))).forEach(r => {
        const id = r.opgave_toets_id || r.opgave_proef_id; if (!id) return;
        if (rset.has(r.toets_id)) uitsluiten.add(id); else proefIds.add(id);
      });
      recentAantal = uitsluiten.size;
    }
    const gemarkeerd = t.type === 'toets' ? await markeringen(t.id) : new Map();
    const lijst = (await bankLijst(t.type)).filter(o => o.vak === t.vak && (!t.niveau || (o.niveau || []).some(n => n.startsWith(t.niveau)))
      && (m.rijen === 'leerdoel' ? o.leerdoelen.some(c => rows.has(c)) : o.hoofdstukken.some(h => rows.has(h)))
      && !uitsluiten.has(o.id) && !gemarkeerd.has(o.id)
      && !(opt.figuur && (o.flags || []).includes('figuur_ontbreekt'))
      && !(opt.adapt && (o.flags || []).includes('staat_in_adapt'))
      && !(proefIds.size && (o.vergelijkbaar || []).some(v => proefIds.has(v.id) && v.score >= S.inst.drempel_lijkt)));
    const vol = await volledige(t.type, lijst.map(o => o.id));
    return { kandidaten: vol.map(o => voorstelVorm(t, o)), recentAantal, gemarkeerd: gemarkeerd.size };
  }
  const getalOf = x => { const n = parseInt(x, 10); return Number.isFinite(n) && n > 0 ? n : null; };
  function voorstelInvoer(t, opt, kand, vast, extra = {}) {
    return { kandidaten: kand, vast, doelen: matDoelen(t), totaal: matTotaal(t.matrijs) || null,
      opgaven: [getalOf(opt.omin), getalOf(opt.omax)], vragen: [getalOf(opt.vmin), getalOf(opt.vmax)],
      examen: opt.examen === '' || opt.examen == null ? null : Math.max(0, parseInt(opt.examen, 10) || 0),
      losseVragen: !!opt.losse, drempel: S.inst.drempel_lijkt, ...extra };
  }
  // volgorde in de toets: naar de eerste matrijsrij waar de opgave de meeste punten in heeft
  function sorteerOpMatrijs(t, lijst) {
    const rl = t.matrijs.rijlijst || [];
    const plek = it => { const g = gerealiseerd(t, [it], t.matrijs); let best = rl.length, max = -1; Object.entries(g.cel).forEach(([r, ks]) => { const p = Object.values(ks).reduce((a, b) => a + b, 0); const i = rl.indexOf(r); if (p > max || (p === max && i < best)) { max = p; best = i; } }); return best; };
    return lijst.map((it, i) => ({ it, p: plek(it), i })).sort((a, b) => a.p - b.p || a.i - b.i).map(x => x.it);
  }
  function bijdrageTekst(t, opgave, weggelaten) {
    const g = gerealiseerd(t, [{ opgave, weggelaten }], t.matrijs);
    return [...Object.entries(g.cel).flatMap(([r, ks]) => Object.entries(ks).map(([k, p]) => `${rijLabel(r, t.matrijs.rijen)}${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)),
      ...Object.entries(g.overig).map(([k, p]) => `buiten de matrijs${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)];
  }

  async function voorstelVenster(t, items, toepassen) {
    const m = t.matrijs;
    if (!m || !m.aan) {
      const v = venster(`<h2>Eerst een matrijs</h2><p>Een automatisch voorstel gaat uit van de toetsmatrijs: hoeveel punten u per ${'hoofdstuk of leerdoel'} en per niveau wilt toetsen. Maak die eerst in stap 2.</p>
        <div class="knoppen" style="justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><a class="knop hoofd" href="#/toets/${t.id}?stap=2">Naar de matrijs</a></div>`);
      $$('a', v.el).forEach(a => a.onclick = () => v.sluit());
      return;
    }
    if (!Object.keys(matDoelen(t)).length) {
      venster(`<h2>Nog geen doelen</h2><p>Vul in stap 2 in hoeveel punten u per cel wilt. Daarna kan de app een toets voorstellen.</p><div class="knoppen" style="justify-content:flex-end"><button class="knop" data-sluit>Sluiten</button></div>`);
      return;
    }
    const opt = { ...VOORSTEL_STANDAARD, ...(m.opties || {}) };
    const vastIds = new Set(m.vast || []);
    const vastItems = items.filter(it => vastIds.has(it.opgave.id));
    const v = venster('', { breed: true });
    let seed = 0; const eerder = []; let kand = null;

    const optiesHtml = () => {
      const nr = (k, ph) => `<input type="number" min="1" step="1" id="o_${k}" value="${esc(opt[k])}" placeholder="${ph}" style="width:90px">`;
      const cb = (k, tekst) => `<label style="display:block;margin:6px 0"><input type="checkbox" id="o_${k}" ${opt[k] ? 'checked' : ''}> ${tekst}</label>`;
      return `<h2>${ik('wand')} Toets voorstellen</h2>
        <p>De app zoekt in de ${t.type === 'toets' ? 'toetsbank' : 'proefbank'} de combinatie van opgaven die uw matrijs (${getal(matTotaal(m))} punten) het best vult. U kunt het voorstel daarna nog aanpassen.</p>
        <div class="raster" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <div class="veld">Aantal opgaven (optioneel)<div>van ${nr('omin', 'min')} tot ${nr('omax', 'max')}</div></div>
          <div class="veld">Aantal vragen (optioneel)<div>van ${nr('vmin', 'min')} tot ${nr('vmax', 'max')}</div></div>
          <div class="veld">Aantal examenopgaven (optioneel)<div><input type="number" min="0" step="1" id="o_examen" value="${esc(opt.examen)}" placeholder="vrij" style="width:90px"> <span class="sub">uit een centraal examen of in examenstijl; leeg = geen voorkeur, 0 = geen</span></div></div></div>
        <div style="margin-top:10px">
          ${cb('losse', 'Losse vragen mogen worden weggelaten (een opgave houdt altijd minimaal twee vragen)')}
          ${cb('recent', 'Geen opgaven die dit of vorig schooljaar al in een andere ' + (t.type === 'toets' ? 'toets' : 'proeftoets') + ' staan')}
          ${t.type === 'toets' ? '<p class="sub" style="margin:6px 0">Opgaven uit toetsen die in de afgelopen drie schooljaren zijn afgenomen, zijn gemarkeerd en worden nooit voorgesteld. U kunt ze wel zelf kiezen in de vraagbank.</p>' : ''}
          ${t.type === 'toets' ? cb('proefklas', 'Geen opgaven die lijken op een opgave uit een proeftoets van dit leerjaar') : ''}
          ${cb('adapt', 'Geen opgaven die in Adapt staan')}</div>
        <div class="melding info" style="margin-top:12px">${vastItems.length ? `${vastItems.length} vastgezette ${vastItems.length === 1 ? 'opgave blijft' : 'opgaven blijven'} staan. ` : ''}${items.length - vastItems.length ? `De ${items.length - vastItems.length} andere ${items.length - vastItems.length === 1 ? 'opgave' : 'opgaven'} in de toets ${items.length - vastItems.length === 1 ? 'wordt' : 'worden'} vervangen als u het voorstel overneemt. Zet een opgave vast met het speldje om hem te houden.` : 'De gekozen opgaven komen in de toets als u het voorstel overneemt.'}</div>
        <div class="knoppen" style="margin-top:16px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="o_start">${ik('wand')} Stel voor</button></div>`;
    };
    const leesOpties = () => {
      ['omin', 'omax', 'vmin', 'vmax', 'examen'].forEach(k => { opt[k] = $('#o_' + k, v.el).value; });
      ['losse', 'recent', 'proefklas', 'figuur', 'adapt'].forEach(k => { const c = $('#o_' + k, v.el); if (c) opt[k] = c.checked; });
      m.opties = { ...opt }; db.bewaarToets(t.id, { matrijs: m }).catch(fout);
    };
    const toonOpties = () => {
      $('.venster', v.el).innerHTML = optiesHtml();
      $$('[data-sluit]', v.el).forEach(b => b.onclick = () => v.sluit());
      $('#o_start', v.el).onclick = async () => { leesOpties(); kand = null; seed = 0; eerder.length = 0; await reken(); };
    };
    const zet = html => { const doel = $('.venster', v.el); doel.innerHTML = html; $$('[data-sluit]', v.el).forEach(b => b.onclick = () => v.sluit()); };

    async function reken() {
      zet(`<h2>${ik('wand')} Toets voorstellen</h2><p class="sub">Bezig met zoeken naar de beste combinatie van opgaven…</p>`);
      await new Promise(r => setTimeout(r, 30));
      try {
        if (!kand) kand = await voorstelKandidaten(t, opt);
        const vast = vastItems.map(it => ({ ...voorstelVorm(t, it.opgave), weggelaten: it.weggelaten }));
        const kandidaten = kand.kandidaten.filter(c => !vastIds.has(c.id));
        if (!kandidaten.length && !vast.length) {
          zet(`<h2>Geen passende opgaven</h2><p>In de bank staan met deze instellingen geen opgaven bij de rijen van de matrijs. Zet een van de uitsluitingen uit of voeg rijen toe aan de matrijs.</p><div class="knoppen" style="justify-content:flex-end"><button class="knop" id="o_terug">Opties wijzigen</button></div>`);
          $('#o_terug', v.el).onclick = toonOpties; return;
        }
        await new Promise(r => setTimeout(r, 10));
        const uit = V.zoek(voorstelInvoer(t, opt, kandidaten, vast, { seed, vermijd: eerder }));
        eerder.push(uit.selectie.map(s => s.id));
        toonUitkomst(uit, kandidaten, vast);
      } catch (e) { v.sluit(); fout(e); }
    }

    function toonUitkomst(uit, kandidaten, vast) {
      const voorstel = uit.selectie.map(s => {
        const it = s.vast ? vastItems.find(x => x.opgave.id === s.id) : null;
        return { opgave: it ? it.opgave : S.volledig.get(t.type + '|' + s.id), bank: t.type, weggelaten: s.weggelaten, archief: false, vast: s.vast };
      }).filter(x => x.opgave);
      const geordend = sorteerOpMatrijs(t, voorstel);
      const tl = telling(geordend);
      // per cel: wat zit er maximaal in de bank (verklaart afwijkingen)
      const pool = {}; [...kandidaten, ...vast].forEach(c => c.vragen.forEach(q => q.cellen.forEach(([k, p]) => { pool[k] = (pool[k] || 0) + p; })));
      const ov = matOverzicht(t, geordend), afw = [];
      let binnen = 0, metDoel = 0;
      ov.rijen.forEach(r => r.cellen.forEach((c, i) => {
        if (c.doel === null) return; metDoel++;
        if (celStatus(c.doel, c.nu) === 'ok') { binnen++; return; }
        const k = r.sleutel + '|' + ov.kols[i], cel = `${r.label}${ov.kols[i] === 'punten' ? '' : ' · ' + ov.kols[i]}`;
        afw.push(c.nu < c.doel && (pool[k] || 0) < c.doel - 1 ? `${cel}: ${getal(c.nu)} van ${getal(c.doel)}p. In de bank is hiervoor met deze instellingen maar ${getal(pool[k] || 0)}p beschikbaar.`
          : `${cel}: ${getal(c.nu)} in plaats van ${getal(c.doel)}p. Met hele opgaven (en minimaal twee vragen per opgave) komt geen combinatie dichter bij de hele matrijs.`);
      }));
      const T = matTotaal(m);
      zet(`<h2>${ik('wand')} Voorstel</h2>
        <div class="cijfers" style="margin-bottom:12px;grid-template-columns:repeat(4,1fr)"><div class="cijfer"><span>Opgaven</span><b>${tl.opgaven}</b></div><div class="cijfer"><span>Vragen</span><b>${tl.vragen}</b></div>
          <div class="cijfer"><span>Punten</span><b>${tl.punten}${T ? `<span style="display:inline;font-size:13px"> / ${getal(T)}</span>` : ''}</b></div><div class="cijfer"><span>Cellen op doel</span><b>${binnen}<span style="display:inline;font-size:13px"> / ${metDoel}</span></b></div></div>
        ${uit.nieuw ? '' : '<div class="melding info">Er is geen ander voorstel gevonden dat even goed past; dit is weer het beste voorstel.</div>'}
        <div class="regels">${geordend.map((it, i) => { const d = it.opgave.data, pt = d.vragen.filter(q => !it.weggelaten.includes(q.nr)).reduce((a, q) => a + q.punten, 0);
          return `<div class="regel"><div class="hoofdtekst"><div class="titel">${i + 1}. ${esc(it.opgave.titel)} ${it.vast ? `<span class="lbl">${ik('pin')} vastgezet</span>` : ''}</div>
            <div class="meta" title="${esc(it.opgave.id)}">${esc(herkomstKort(it.opgave))} · ${d.vragen.length - it.weggelaten.length} van ${d.vragen.length} vragen${it.weggelaten.length ? ` (vraag ${it.weggelaten.join(', ')} weggelaten)` : ''}</div>
            <div class="meta">${esc(bijdrageTekst(t, it.opgave, it.weggelaten).join(' · '))}</div></div><b style="color:var(--kl-blauw)">${pt}p</b>
            <button class="knop ikoon" data-bekijk="${i}" title="Bekijken">${ik('eye')}</button></div>`; }).join('')}</div>
        <h3 style="margin-top:16px">Matrijs: voorstel / doel</h3><div style="overflow-x:auto">${matGrootHtml(t, geordend)}</div>
        ${afw.length ? `<div class="melding" style="margin-top:10px"><b>Niet helemaal gehaald</b>${afw.map(a => `<div>${esc(a)}</div>`).join('')}</div>` : '<div class="melding info" style="margin-top:10px">Alle cellen van de matrijs zijn op doel.</div>'}
        <p class="sub" style="font-size:13px">Controleer het voorstel altijd: bij weggelaten vragen kan een latere vraag naar een eerdere verwijzen.</p>
        <div class="knoppen" style="margin-top:14px;justify-content:space-between"><div class="knoppen"><button class="knop" id="o_terug">${ik('adjustments')} Opties wijzigen</button><button class="knop" id="o_ander">${ik('refresh')} Ander voorstel</button></div>
          <div class="knoppen"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="o_neem">${ik('check')} Overnemen</button></div></div>`);
      $$('[data-bekijk]', v.el).forEach(b => b.onclick = () => { const it = geordend[+b.dataset.bekijk]; toonOpgave(it.opgave, it.bank, it.weggelaten); });
      $('#o_terug', v.el).onclick = toonOpties;
      $('#o_ander', v.el).onclick = () => { seed++; reken(); };
      $('#o_neem', v.el).onclick = () => { v.sluit(); toepassen(geordend.map(({ vast: _v, ...it }) => it)); };
    }
    toonOpties();
  }

  // alternatieven voor één opgave in de toets
  async function vervangVenster(t, items, i, toepassen) {
    const v = venster(`<h2>Vervangen</h2><p class="sub">Bezig met zoeken naar opgaven die de matrijs even goed of beter vullen…</p>`, { breed: true });
    await new Promise(r => setTimeout(r, 30));
    try {
      const opt = { ...VOORSTEL_STANDAARD, ...(t.matrijs.opties || {}) };
      const { kandidaten } = await voorstelKandidaten(t, opt);
      const huidig = items.map(it => ({ ...voorstelVorm(t, it.opgave), weggelaten: it.weggelaten }));
      const alt = V.vervangers(voorstelInvoer(t, opt, kandidaten, [], { huidig }), i, 3);
      const nu = items[i];
      const inhoud = $('.venster', v.el);
      inhoud.innerHTML = `<h2>Vervangen: ${esc(nu.opgave.titel)}</h2>
        <p class="sub">Nu: ${esc(bijdrageTekst(t, nu.opgave, nu.weggelaten).join(' · '))}</p>
        ${alt.length ? `<div class="regels">${alt.map((a, j) => { const o = S.volledig.get(t.type + '|' + a.id), pt = o.data.vragen.filter(q => !a.weggelaten.includes(q.nr)).reduce((s, q) => s + q.punten, 0);
          const oordeel = a.verschil < -0.25 ? 'past beter in de matrijs' : a.verschil <= 0.25 ? 'past even goed' : 'past iets minder goed';
          return `<div class="regel"><div class="hoofdtekst"><div class="titel">${esc(o.titel)} <span class="lbl ${a.verschil > 0.25 ? 'w' : ''}">${oordeel}</span></div>
            <div class="meta" title="${esc(o.id)}">${esc(herkomstKort(o))} · ${o.data.vragen.length - a.weggelaten.length} van ${o.data.vragen.length} vragen${a.weggelaten.length ? ` (vraag ${a.weggelaten.join(', ')} weggelaten)` : ''}</div>
            <div class="meta">${esc(bijdrageTekst(t, o, a.weggelaten).join(' · '))}</div></div><b style="color:var(--kl-blauw)">${pt}p</b>
            <button class="knop ikoon" data-bekijk="${j}" title="Bekijken">${ik('eye')}</button><button class="knop klein hoofd" data-kies="${j}">Kiezen</button></div>`; }).join('')}</div>`
          : '<div class="melding">Er zijn met de huidige instellingen geen andere passende opgaven in de bank.</div>'}
        <div class="knoppen" style="margin-top:14px;justify-content:flex-end"><button class="knop" data-sluit>Sluiten</button></div>`;
      $$('[data-sluit]', v.el).forEach(b => b.onclick = () => v.sluit());
      $$('[data-bekijk]', v.el).forEach(b => b.onclick = () => { const a = alt[+b.dataset.bekijk], o = S.volledig.get(t.type + '|' + a.id); toonOpgave(o, t.type, a.weggelaten); });
      $$('[data-kies]', v.el).forEach(b => b.onclick = () => { const a = alt[+b.dataset.kies]; v.sluit(); toepassen({ opgave: S.volledig.get(t.type + '|' + a.id), bank: t.type, weggelaten: a.weggelaten, archief: false }); });
    } catch (e) { v.sluit(); fout(e); }
  }

  // "Verdeel punten": totaal over de rijen en volgens een taxonomieverdeling in hele punten (of procenten) over de cellen zetten
  const STANDAARD_TAX = { RTTI: { R: 10, T1: 40, T2: 30, I: 20 }, OBIT: { O: 10, B: 30, T: 40, I: 20 }, geen: { punten: 100 } };
  function verdeelVenster(t, m, na) {
    const rijen = m.rijlijst || [], kols = matKolommen(t);
    if (!rijen.length) { venster('<h2>Nog geen rijen</h2><p>Voeg eerst hoofdstukken of leerdoelen toe aan de matrijs.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>'); return; }
    const tax = STANDAARD_TAX[t.taxonomie] || STANDAARD_TAX.geen, gelijk = Math.round(1000 / rijen.length) / 10;
    const v = venster(`<h2>${ik('chart-pie')} Verdeel punten</h2>
      <p class="sub">De app verdeelt het totaal over de rijen en ${kols.length > 1 ? 'over de ' + t.taxonomie + '-niveaus' : 'zet de punten in de kolom'}, in hele ${m.invoer === 'procent' ? 'procenten' : 'punten'}. Ingevulde waarden worden overschreven; daarna kunt u alles nog aanpassen.</p>
      <label class="veld" style="max-width:260px">Totaal aantal punten<input type="number" min="1" step="1" id="vd_tot" value="${matTotaal(m) || ''}"></label>
      ${kols.length > 1 ? `<h3 style="margin:16px 0 6px;font-size:15px;color:var(--kl-blauw)">Verdeling over ${t.taxonomie} (%)</h3><div class="knoppen">${kols.map(k => `<label class="veld" style="width:90px">${k}<input type="number" min="0" step="1" data-vk="${k}" value="${tax[k] ?? 0}"></label>`).join('')}</div>` : ''}
      <h3 style="margin:16px 0 6px;font-size:15px;color:var(--kl-blauw)">Aandeel per rij (%)</h3>
      <div style="max-height:300px;overflow:auto">${rijen.map(r => `<div class="knoppen" style="justify-content:space-between;margin:3px 0"><span style="flex:1;font-size:14px">${esc(rijLabel(r, m.rijen))}</span><input type="number" min="0" step="1" data-vr="${esc(r)}" value="${gelijk}" style="width:80px"></div>`).join('')}</div>
      <div id="vd_melding"></div>
      <div class="knoppen" style="margin-top:16px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="vd_ok">Verdelen</button></div>`, { breed: true });
    $('#vd_ok', v.el).onclick = () => {
      const T = parseInt($('#vd_tot', v.el).value, 10);
      if (!T || T < 1) { $('#vd_melding', v.el).innerHTML = '<div class="melding">Vul het totaal aantal punten in.</div>'; return; }
      const kw = {}; kols.forEach(k => { const i = $(`[data-vk="${k}"]`, v.el); kw[k] = i ? Math.max(0, Number(i.value) || 0) : 1; });
      const rw = {}; rijen.forEach(r => { rw[r] = Math.max(0, Number($(`[data-vr="${CSS.escape(r)}"]`, v.el).value) || 0); });
      const sk = Object.values(kw).reduce((a, b) => a + b, 0), sr = Object.values(rw).reduce((a, b) => a + b, 0);
      if (!sk || !sr) { $('#vd_melding', v.el).innerHTML = '<div class="melding">De percentages mogen niet allemaal 0 zijn.</div>'; return; }
      const doel = m.invoer === 'procent' ? 100 : T;
      // hele getallen die precies optellen tot het doel (grootste-restmethode)
      const cellen = [];
      rijen.forEach(r => kols.forEach(k => { const x = doel * (rw[r] / sr) * (kw[k] / sk); cellen.push({ r, k, x, v: Math.floor(x) }); }));
      let rest = doel - cellen.reduce((a, c) => a + c.v, 0);
      [...cellen].sort((a, b) => (b.x - b.v) - (a.x - a.v)).slice(0, rest).forEach(c => c.v++);
      m.cellen = {}; cellen.forEach(c => { if (c.v > 0) (m.cellen[c.r] = m.cellen[c.r] || {})[c.k] = c.v; });
      m.totaal = T; v.sluit(); na();
    };
  }

  async function waarschuwingen(t, items) {
    const uit = [];
    const ids = new Set(items.map(i => i.opgave.id));
    items.forEach(it => (it.opgave.data.vergelijkbaar || []).forEach(v => {
      if (ids.has(v.id) && it.opgave.id < v.id && v.score >= S.inst.drempel_lijkt) uit.push(`"${it.opgave.titel}" en ${opgaveNaam(v.id)} lijken sterk op elkaar. Neem er maar één op.`);
    }));
    const afw = items.length ? matAfwijkingen(t, items) : 0; if (afw) uit.push(`Matrijs: ${afw} ${afw === 1 ? 'cel wijkt' : 'cellen wijken'} te veel af van het doel.`);
    const tl = telling(items), doel = t.matrijs && t.matrijs.aan ? matTotaal(t.matrijs) : 0;
    if (items.length && doel && Math.abs(tl.punten - doel) > Math.max(2, doel * 0.05)) uit.push(`De toets heeft ${tl.punten} punten; het doel in de matrijs is ${getal(doel)} punten.`);
    if (items.length && t.duur && tl.minuten > t.duur) uit.push(`De geschatte tijd (±${tl.minuten} minuten) is langer dan de duur van ${t.duur} minuten.`);
    if (items.some(i => (i.opgave.flags || []).includes('figuur_ontbreekt'))) uit.push('Een of meer opgaven missen nog een figuur. In Word staat daar "[ Figuur ontbreekt ]".');
    if (t.type === 'toets' && t.leerjaar && items.length) {
      const proef = (await db.toetsen()).filter(x => x.type === 'proef' && x.leerjaar === t.leerjaar && x.schooljaar === t.schooljaar);
      if (proef.length) {
        const gebruikt = new Map();
        (await db.toetsOpgavenVan(proef.map(p => p.id))).forEach(r => { if (r.opgave_proef_id) gebruikt.set(r.opgave_proef_id, proef.find(p => p.id === r.toets_id).titel); });
        items.forEach(it => (it.opgave.data.vergelijkbaar || []).forEach(v => {
          if (gebruikt.has(v.id) && v.score >= S.inst.drempel_lijkt) uit.push(`"${it.opgave.titel}" lijkt sterk op ${opgaveNaam(v.id)} uit de proeftoets "${gebruikt.get(v.id)}" van dit leerjaar.`);
        }));
      }
    }
    return uit;
  }
  // controlelijst voor stap 4: per onderdeel goed (ok) of aandachtspunt (let)
  async function controlelijst(t, items) {
    const tl = telling(items), uit = [], rij = (ok, tekst, stap, actie) => uit.push({ ok, tekst, stap, actie });
    const doel = t.matrijs && t.matrijs.aan ? matTotaal(t.matrijs) : 0;
    rij(!doel || Math.abs(tl.punten - doel) <= Math.max(2, doel * 0.05), doel ? `Punten: ${tl.punten} (doel ${getal(doel)})` : `Punten: ${tl.punten} (geen doel ingesteld in de matrijs)`, 3, 'Opgaven aanpassen');
    rij(!t.duur || tl.minuten <= t.duur, t.duur ? `Tijd: ±${tl.minuten} minuten geschat, beschikbaar ${t.duur} minuten` : `Tijd: ±${tl.minuten} minuten geschat (geen duur ingevuld)`, 3, 'Opgaven aanpassen');
    if (t.matrijs && t.matrijs.aan) { const a = matAfwijkingen(t, items); rij(!a, a ? `Matrijs: ${a} ${a === 1 ? 'cel wijkt' : 'cellen wijken'} af van het doel` : 'Matrijs: alle cellen op doel', 3, 'Opgaven aanpassen'); }
    const tv = taxVerdeling(t, tl);
    rij(true, `${tv.naam}-verdeling: ${tv.lijst.map(([k, p]) => `${k} ${Math.round(100 * p / (tl.punten || 1))}%`).join(' · ') || '–'}`);
    const fig = items.filter(i => (i.opgave.flags || []).includes('figuur_ontbreekt'));
    rij(!fig.length, fig.length ? `Figuur ontbreekt bij: ${fig.map(i => '"' + esc(i.opgave.titel) + '"').join(', ')}` : 'Alle figuren aanwezig');
    if (t.type === 'toets') {
      const merk = await markeringen(t.id).catch(() => new Map());
      const g = items.filter(i => merk.has(i.opgave.id));
      rij(!g.length, g.length ? `Gemarkeerd (recent afgenomen): ${g.map(i => '"' + esc(i.opgave.titel) + '" in ' + markeringTekst(merk.get(i.opgave.id))).join(' ')}` : 'Geen opgaven die recent in een afgenomen toets stonden', 3, 'Opgaven aanpassen');
    }
    const lijkt = (await waarschuwingen(t, items)).filter(w => /lijkt|lijken/.test(w));
    rij(!lijkt.length, lijkt.length ? esc(lijkt.join(' ')) : 'Geen opgaven die sterk op elkaar lijken', 3, 'Opgaven aanpassen');
    rij(!!t.datum, t.datum ? `Datum: ${datumTekst(t.datum)}` : 'Nog geen datum ingevuld', 1, 'Datum invullen');
    rij(true, voorbladVan(t).versieB ? 'Versie B wordt ook gemaakt' : 'Alleen versie A (versie B aanzetten kan bij Gegevens)');
    return uit;
  }
  function samenvattingHtml(t, tl, meld, items, stap) {
    const tv = taxVerdeling(t, tl), metMatrijs = !!(t.matrijs && t.matrijs.aan), doel = metMatrijs ? matTotaal(t.matrijs) : 0;
    const stof = Object.entries(tl.stof).sort((a, b) => a[0].localeCompare(b[0], 'nl', { numeric: true }));
    const klein = x => `<span class="doel"> / ${x}</span>`;
    // bij stap 2 en 4 staan de matrijs en de aandachtspunten al op het scherm zelf
    return `<div class="paneel samenvatting plak"><h2>Samenvatting</h2>
      <div class="cijfers"><div class="cijfer"><span>Opgaven</span><b>${tl.opgaven}</b></div><div class="cijfer"><span>Vragen</span><b>${tl.vragen}</b></div>
      <div class="cijfer"><span>Punten${doel ? ' / doel' : ''}</span><b>${tl.punten}${doel ? klein(getal(doel)) : ''}</b></div><div class="cijfer"><span>Minuten${t.duur ? ' / duur' : ' (schatting)'}</span><b>±${tl.minuten}${t.duur ? klein(t.duur) : ''}</b></div></div>
      ${tl.punten ? `<h3>${tv.naam}-verdeling</h3><div class="verdeling">${tv.lijst.map(([k, p]) => `<div style="width:${100 * p / tl.punten}%;background:${tv.kleur[k]}" title="${k}: ${p}p"></div>`).join('')}</div>
      <div class="legenda">${tv.lijst.map(([k, p]) => `<span><i style="background:${tv.kleur[k]}"></i>${k} ${Math.round(100 * p / tl.punten)}%</span>`).join('')}</div>
      ${metMatrijs ? '' : `<h3>Toetsstof (punten)</h3>${stof.map(([h, p]) => { const [lb, hf] = h.split(' '); return `<div class="stofregel"><span>${esc(lesbriefTitel(lb))} ${hf}</span><b>${Math.round(p)}</b></div>`; }).join('')}`}` : '<p class="sub">Nog geen opgaven gekozen.</p>'}
      ${metMatrijs && stap !== 2 && stap !== 4 ? `<h3>Matrijs</h3>${matKleinHtml(t, items)}` : ''}
      ${stap === 4 ? '' : meld.map(m => `<div class="melding" style="font-size:13px">${esc(m)}</div>`).join('')}</div>`;
  }

  async function schermToets(id, stap) {
    const t = await db.toets(id);
    const bank = t.type;
    const items = await laadToetsItems(t);
    const alleenLezen = ARCHIEF.includes(t.status);
    if (!stap) stap = alleenLezen ? 5 : items.length ? 3 : 1;
    const stapNamen = ['Gegevens', 'Matrijs', 'Opgaven', 'Controleren', 'Downloaden'];
    const el = kader({ titel: esc(t.titel), sub: `${banklabel(bank)} &nbsp; ${esc([t.vak, t.leerjaar, t.schooljaar].filter(Boolean).join(' · '))} &nbsp; <span class="status ${t.status}">${STATUS[t.status]}</span>`,
      knoppen: `<span class="opgeslagen" id="opgeslagen"></span><a class="knop stil" href="#/toetsen/${alleenLezen ? 'archief' : bank}">${ik('arrow-left')} Overzicht</a>` });
    let bewaarTimer = null;
    const klaar = () => { tekenStappen(); $('#opgeslagen').innerHTML = `${ik('check')} Opgeslagen`; };
    let wachtend = {};
    const bewaarNu = async () => {
      clearTimeout(bewaarTimer); S.flush = null;
      const velden = wachtend; wachtend = {}; if (!Object.keys(velden).length) return;
      try { await db.bewaarToets(t.id, { ...velden, bijgewerkt_door: S.wie }); if ($('#opgeslagen')) klaar(); } catch (e) { fout(e); }
    };
    const bewaarVelden = velden => {
      Object.assign(t, velden); Object.assign(wachtend, velden); clearTimeout(bewaarTimer); $('#opgeslagen').textContent = 'Opslaan…';
      S.flush = bewaarNu; // bij wisselen van scherm eerst opslaan
      bewaarTimer = setTimeout(bewaarNu, 400);
    };
    const bewaarOpgaven = async () => {
      $('#opgeslagen').textContent = 'Opslaan…';
      const regels = items.map(i => ({ id: i.opgave.id, weggelaten: [...i.weggelaten] }));
      try { await inRij(async () => { await db.zetToetsOpgaven(t.id, bank, regels); await db.bewaarToets(t.id, { bijgewerkt_door: S.wie }); }); if ($('#opgeslagen')) klaar(); }
      catch (e) { fout(e); }
    };

    // een stap krijgt een vinkje als hij is ingevuld
    const tekenStappen = () => {
      const af = [!!(t.titel && t.leerjaar && t.duur && t.datum), !!(t.matrijs && t.matrijs.aan && Object.keys(matDoelen(t)).length), items.length > 0, false, ['klaar', ...ARCHIEF].includes(t.status)];
      const n = $('#stappen'); if (!n) return;
      n.innerHTML = stapNamen.map((x, i) => `<a href="#/toets/${t.id}?stap=${i + 1}" class="${stap === i + 1 ? 'actief' : ''} ${af[i] ? 'af' : ''}" ${stap === i + 1 ? 'aria-current="step"' : ''}><span class="nr">${af[i] && stap !== i + 1 ? ik('check') : i + 1}</span>${x}</a>`).join('');
      const nu = $('.actief', n); if (nu && n.scrollWidth > n.clientWidth) n.scrollLeft = nu.offsetLeft - n.offsetLeft - 20;
    };
    el.innerHTML = `<nav class="stappen" id="stappen" aria-label="Stappen"></nav>
      ${alleenLezen ? `<div class="melding info">Deze ${bank === 'toets' ? 'toets' : 'proeftoets'} is ${STATUS[t.status].toLowerCase()}${t.afgenomen_op ? ' op ' + datumTekst(t.afgenomen_op) : ''} en kan niet meer worden gewijzigd. Downloaden kan wel.</div>` : ''}
      <div class="indeling-editor"><div id="werk"></div><div id="samenvatting"></div></div>`;
    tekenStappen();
    const werk = $('#werk');
    const tekenSamenvatting = async () => {
      $('#samenvatting').innerHTML = samenvattingHtml(t, telling(items), await waarschuwingen(t, items), items, stap);
      $$('[data-mrij]', $('#samenvatting')).forEach(td => td.onclick = () => {
        if (alleenLezen) return;
        const k = td.dataset.mrij, hf = t.matrijs.rijen === 'leerdoel' ? ldHoofdstuk(k) : k;
        S.filters[bank] = { vak: t.vak, niv: t.niveau || '', lesbrief: (hf || '').split(' ')[0], hoofdstuk: hf || '', leerdoel: t.matrijs.rijen === 'leerdoel' ? k : '', _toets: t.id };
        location.hash = `#/bank/${bank}?kies=${t.id}`;
      });
    };

    if (stap === 1) {
      const dis = alleenLezen ? 'disabled' : '';
      const veld = (k, label, type = 'text', extra = '') => `<label class="veld">${label}<input data-veld="${k}" type="${type}" value="${esc(t[k] ?? '')}" ${dis} ${extra}></label>`;
      const sel = (k, label, opties) => `<label class="veld">${label}<select data-veld="${k}" ${dis}>${opties.map(o => `<option value="${esc(o[0])}" ${String(t[k] ?? '') === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
      const mappen = await db.mappen(); const vb = voorbladVan(t);
      werk.innerHTML = `<div class="paneel"><h2>Gegevens</h2><div class="raster">
        <div style="grid-column:1/-1">${veld('titel', 'Titel')}</div>${veld('soort', 'Soort (voorblad)')}
        ${sel('vak', 'Vak', [['economie', 'economie'], ['bedrijfseconomie', 'bedrijfseconomie']])}${sel('leerjaar', 'Leerjaar', LEERJAREN.map(x => [x, x]))}
        ${veld('schooljaar', 'Schooljaar')}${veld('periode', 'Periode')}${veld('datum', 'Datum', 'date')}${veld('duur', 'Duur (minuten)', 'number', 'min="10" step="5"')}
        <label class="veld">Begintijd<input type="time" id="vb_begin" value="${esc(vb.begintijd || '')}" ${dis}></label>
        <label class="veld">Eindtijd (begintijd + duur)<input type="time" id="vb_eind" value="${esc(vb.eindtijd || '')}" readonly tabindex="-1" style="background:#f3f5f4"></label>
        ${veld('weging', 'Wegingsfactor (optioneel)', 'text', 'placeholder="bijv. 3 of 15%" maxlength="20"')}
        <label class="veld" style="justify-content:flex-end"><span style="font-size:13px;color:var(--tekst-2)">Versies</span><span style="font-size:14px;padding:8px 0;display:flex;gap:8px;align-items:flex-start;color:var(--tekst)"><input type="checkbox" id="vb_versieB" style="width:auto;margin-top:3px" ${vb.versieB ? 'checked' : ''} ${dis}><span>Ook versie B maken (dezelfde opgaven in omgekeerde volgorde)</span></span></label>${sel('taxonomie', 'Taxonomie achter de punten', [['geen', 'geen'], ['RTTI', 'RTTI'], ['OBIT', 'OBIT']])}
        ${sel('map_id', 'Map', [['', '(geen map)'], ...mappen.map(m => [m.id, m.naam])])}
        <div class="veld" style="font-size:13px;color:var(--tekst-2);display:flex;flex-direction:column;gap:5px">Status<span style="padding:9px 0"><span class="status ${t.status}">${STATUS[t.status]}</span> <a href="#/toets/${t.id}?stap=5" style="font-size:13px;margin-left:6px">wijzigen bij stap 5</a></span></div></div>
        <h2 style="margin-top:22px">Hulpmiddelen en papier (voorblad)</h2>
        <div class="raster">
          <label class="veld">Papier<input id="vb_papier" value="${esc(vb.papier)}" placeholder="bijv. lijntjespapier" ${dis}></label>
          <div class="veld"><span style="font-size:13px;color:var(--tekst-2)">Toegestane hulpmiddelen</span>${[...new Set([...STANDAARD_HULPMIDDELEN, ...vb.hulpmiddelen])].map(h => `<label style="display:block;margin:4px 0;font-size:14px"><input type="checkbox" class="vb_hm" value="${esc(h)}" ${vb.hulpmiddelen.includes(h) ? 'checked' : ''} ${dis}> ${esc(h)}</label>`).join('')}</div>
          <label class="veld" style="grid-column:1/-1">Extra hulpmiddelen (optioneel)<textarea id="vb_extra" rows="2" placeholder="bijv. formulekaart, BINAS" ${dis}>${esc(vb.extra)}</textarea></label>
        </div>
        ${!alleenLezen ? `<div class="knoppen" style="margin-top:18px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=2">Verder: matrijs ${ik('arrow-right')}</a></div>` : ''}</div>`;
      const bewaarVoorblad = () => bewaarVelden({ voorblad: { papier: $('#vb_papier').value.trim(), hulpmiddelen: $$('.vb_hm:checked', werk).map(c => c.value), extra: $('#vb_extra').value.trim(), begintijd: $('#vb_begin').value, eindtijd: $('#vb_eind').value, versieB: $('#vb_versieB').checked } });
      // eindtijd volgt altijd uit begintijd + duur
      const berekenEind = () => {
        const b = $('#vb_begin').value, d = parseInt($('[data-veld="duur"]').value, 10);
        if (b && d) { const [u, m] = b.split(':').map(Number); const e = u * 60 + m + d; $('#vb_eind').value = `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; }
        else $('#vb_eind').value = '';
      };
      $('#vb_begin').onchange = () => { berekenEind(); bewaarVoorblad(); };
      $('[data-veld="duur"]').addEventListener('change', () => { berekenEind(); bewaarVoorblad(); });
      $('#vb_versieB').onchange = () => { bewaarVoorblad(); bewaarVelden({ versie: 'A' }); };
      $('#vb_papier').onchange = bewaarVoorblad; $('#vb_extra').onchange = bewaarVoorblad; $$('.vb_hm', werk).forEach(c => c.onchange = bewaarVoorblad);
      $$('[data-veld]', werk).forEach(inp => inp.onchange = () => {
        let w = inp.value; const k = inp.dataset.veld;
        if (k === 'duur') w = w ? parseInt(w, 10) : null;
        if (k === 'map_id' || k === 'datum' || k === 'weging') w = (w || '').trim() || null;
        if (k === 'titel') { w = w.trim(); if (!w) { inp.value = t.titel; toast('Een toets heeft altijd een titel; de oude titel is teruggezet.'); return; } }
        const velden = { [k]: w }; if (k === 'leerjaar') velden.niveau = w.split(' ')[0];
        bewaarVelden(velden); if (k === 'titel') $('#kopTitel').textContent = w;
        if (k === 'duur' || k === 'leerjaar' || k === 'taxonomie') tekenSamenvatting();
      });
    }

    if (stap === 2) {
      const dis = alleenLezen ? 'disabled' : '';
      const bewaarM = () => bewaarVelden({ matrijs: t.matrijs });
      const tekenM = async () => {
        const m = t.matrijs;
        if (!m || !m.aan) {
          const sjablonen = (await db.sjablonen()).filter(x => !x.vak || x.vak === t.vak);
          werk.innerHTML = `<div class="paneel"><h2>Toetsmatrijs (optioneel)</h2>
            <p>Met een matrijs legt u vooraf vast hoeveel punten u per ${'hoofdstuk of leerdoel'} en per ${t.taxonomie === 'geen' ? 'onderdeel' : t.taxonomie + '-niveau'} wilt toetsen. Tijdens het kiezen van opgaven ziet u rechts of de toets daaraan voldoet. U kunt deze stap ook overslaan.</p>
            ${!alleenLezen ? `<div class="knoppen"><button class="knop hoofd" id="mLeeg">${ik('table-plus')} Matrijs maken</button><a class="knop" href="#/toets/${t.id}?stap=3">Overslaan ${ik('arrow-right')}</a></div>
            ${sjablonen.length ? `<h3 style="margin-top:20px;font-size:15px;color:var(--kl-blauw)">Of begin met een sectiesjabloon</h3><div class="regels">${sjablonen.map(x => `<div class="regel" data-sj="${x.id}"><div class="hoofdtekst"><div class="titel">${esc(x.naam)}</div><div class="meta">${esc([x.vak, x.leerjaar, x.matrijs.rijen === 'leerdoel' ? 'per leerdoel' : 'per hoofdstuk', x.matrijs.invoer === 'procent' ? 'in procenten' : 'in punten', x.aangemaakt_door && 'door ' + x.aangemaakt_door].filter(Boolean).join(' · '))}</div></div><span class="knop klein">Gebruiken</span></div>`).join('')}</div>` : ''}` : ''}</div>`;
          if ($('#mLeeg')) $('#mLeeg').onclick = () => {
            const rijlijst = [...new Set(items.flatMap(it => it.opgave.data.vragen.flatMap(v => vraagRijen(v, 'hoofdstuk'))))];
            t.matrijs = { ...(m || {}), aan: true, rijen: m?.rijen || 'hoofdstuk', invoer: m?.invoer || 'punten', totaal: m?.totaal || null, rijlijst: m?.rijlijst?.length ? m.rijlijst : rijlijst, cellen: m?.cellen || {} };
            bewaarM(); tekenM(); tekenSamenvatting();
          };
          $$('[data-sj]', werk).forEach(r => r.onclick = () => { const x = sjablonen.find(y => y.id === r.dataset.sj); t.matrijs = { ...JSON.parse(JSON.stringify(x.matrijs)), aan: true }; bewaarM(); tekenM(); tekenSamenvatting(); });
          return;
        }
        const kols = matKolommen(t), g = gerealiseerd(t, items, m), keuze = await matKeuzeHoofdstukken(t);
        const tot = matTotaal(m), eenheid = m.invoer === 'procent' ? '%' : 'p';
        const doelRij = r => kols.reduce((a, k) => a + (doelPunten(m, r, k) || 0), 0);
        const nuRij = r => kols.reduce((a, k) => a + (g.cel[r]?.[k] || 0), 0);
        const invoerSom = k => (m.rijlijst || []).reduce((a, r) => a + (Number(m.cellen?.[r]?.[k]) || 0), 0);
        werk.innerHTML = `<div class="paneel"><h2>Toetsmatrijs</h2>
          <div class="raster" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            <label class="veld">Rijen<select id="mRijen" ${dis}><option value="hoofdstuk" ${m.rijen === 'hoofdstuk' ? 'selected' : ''}>per hoofdstuk</option><option value="leerdoel" ${m.rijen === 'leerdoel' ? 'selected' : ''}>per leerdoel</option></select></label>
            <label class="veld">Invullen in<select id="mInvoer" ${dis}><option value="punten" ${m.invoer === 'punten' ? 'selected' : ''}>punten</option><option value="procent" ${m.invoer === 'procent' ? 'selected' : ''}>procenten</option></select></label>
            <label class="veld">Totaal aantal punten (doel)<input type="number" min="1" step="1" id="mTotaal" value="${m.totaal ?? ''}" placeholder="${m.invoer === 'punten' ? 'som van de cellen' : 'verplicht bij procenten'}" ${dis}></label>
          </div>
          ${m.invoer === 'procent' && !m.totaal ? '<div class="melding">Vul het totaal aantal punten in; daarmee rekent de app de procenten om naar punten.</div>' : ''}
          ${(() => { const s = kols.reduce((a, k) => a + invoerSom(k), 0); if (!(m.rijlijst || []).length || !s) return '';
            if (m.invoer === 'procent' && Math.abs(s - 100) > 0.05) return `<div class="melding">De percentages tellen samen op tot ${getal(s)}%. Pas ze aan zodat ze samen 100% zijn; anders klopt het doel per hoofdstuk niet.</div>`;
            if (m.invoer === 'punten' && m.totaal && Math.abs(s - m.totaal) > 0.05) return `<div class="melding">De cellen tellen samen op tot ${getal(s)} punten, maar het totaal (doel) is ${getal(m.totaal)} punten.</div>`;
            return ''; })()}
          <div style="overflow-x:auto;margin-top:14px"><table class="mtabel invoer"><tr><th>${m.rijen === 'leerdoel' ? 'Leerdoel' : 'Hoofdstuk'}</th>${kols.map(k => `<th>${k === 'punten' ? 'Punten' : k}</th>`).join('')}<th>Totaal</th><th></th></tr>
            ${(m.rijlijst || []).map(r => `<tr><td>${esc(rijLabel(r, m.rijen))}</td>${kols.map(k => { const d = doelPunten(m, r, k), nu = g.cel[r]?.[k] || 0; return `<td class="${celStatus(d, nu)}"><input type="number" min="0" step="1" data-cel="${esc(r)}|${k}" value="${m.cellen?.[r]?.[k] ?? ''}" ${dis}><span class="nu">nu ${getal(nu)}p${m.invoer === 'procent' && d !== null ? ` · doel ${getal(d)}p` : ''}</span></td>`; }).join('')}
              <td><b>${getal(nuRij(r))}</b> <span class="sub">/ ${getal(doelRij(r))}p</span></td><td>${!alleenLezen ? `<button class="knop ikoon gevaar" data-weg="${esc(r)}" title="Rij verwijderen">${ik('x')}</button>` : ''}</td></tr>`).join('')}
            <tr class="totaal"><td>Totaal</td>${kols.map(k => `<td><b>${getal(invoerSom(k))}${eenheid}</b></td>`).join('')}${(() => { const s = kols.reduce((a, k) => a + invoerSom(k), 0), fout = m.invoer === 'procent' ? Math.abs(s - 100) > 0.05 : m.totaal && Math.abs(s - m.totaal) > 0.05;
              return `<td class="${s && fout ? 'af' : ''}"><b>${getal(s)}${eenheid}</b>${m.invoer === 'procent' ? ` <span class="sub">= ${getal(s / 100 * tot)}p van ${getal(tot)}p</span>` : m.totaal ? ` <span class="sub">doel ${getal(m.totaal)}p</span>` : ''}</td>`; })()}<td></td></tr>
          </table></div>
          ${!alleenLezen ? `<div class="knoppen" style="margin-top:12px"><select class="zoekveld" id="mRij" style="width:auto;max-width:420px"><option value="">${m.rijen === 'leerdoel' ? '+ Leerdoelen van een hoofdstuk toevoegen…' : '+ Hoofdstuk toevoegen…'}</option>
              ${keuze.map(gp => `<optgroup label="${esc(gp.lesbrief.titel)}"><option value="boek:${esc(gp.hoofdstukken.join('||'))}">${esc(gp.lesbrief.titel)}: heel boek (alle hoofdstukken)</option>${gp.hoofdstukken.map(h => `<option value="${esc(h)}" ${m.rijen === 'hoofdstuk' && (m.rijlijst || []).includes(h) ? 'disabled' : ''}>${esc(gp.lesbrief.titel)} ${esc(h.split(' ')[1])}</option>`).join('')}</optgroup>`).join('')}</select></div>
            <div class="knoppen" style="margin-top:18px;justify-content:space-between;border-top:1px solid var(--lijn);padding-top:14px">
              <div class="knoppen"><button class="knop" id="mVerdeel">${ik('chart-pie')} Verdeel punten</button><button class="knop" id="mSjabloon">${ik('device-floppy')} Opslaan als sectiesjabloon</button><button class="knop stil" id="mUit">${ik('table-off')} Matrijs niet gebruiken</button></div>
              <div class="knoppen"><button class="knop" id="mVoorstel">${ik('wand')} Stel toets voor</button><a class="knop hoofd" href="#/toets/${t.id}?stap=3">Verder: opgaven ${ik('arrow-right')}</a></div></div>` : ''}</div>`;
        if (alleenLezen) return;
        const na = () => { bewaarM(); tekenM(); tekenSamenvatting(); };
        $$('[data-cel]', werk).forEach(inp => inp.onchange = () => {
          const [r, k] = inp.dataset.cel.split('|'); m.cellen = m.cellen || {}; m.cellen[r] = m.cellen[r] || {};
          if (inp.value === '') delete m.cellen[r][k]; else m.cellen[r][k] = Math.max(0, Number(inp.value));
          bewaarM(); tekenSamenvatting();
          // pas na het verspringen van de cursor opnieuw tekenen, zodat Tab naar de volgende cel gaat
          setTimeout(async () => { const f = document.activeElement, c = f && f.dataset ? f.dataset.cel : null; await tekenM(); if (c) { const x = $(`[data-cel="${CSS.escape(c)}"]`, werk); if (x) { x.focus(); x.select(); } } }, 0);
        });
        $$('[data-weg]', werk).forEach(b => b.onclick = () => { const k = b.dataset.weg, i = m.rijlijst.indexOf(k), oud = m.cellen?.[k];
          m.rijlijst = m.rijlijst.filter(x => x !== k); delete m.cellen?.[k]; na();
          toast(`"${esc(rijLabel(k, m.rijen))}" is uit de matrijs gehaald.`, 'Ongedaan maken', () => { m.rijlijst.splice(i, 0, k); if (oud) (m.cellen = m.cellen || {})[k] = oud; na(); });
        });
        $('#mRij').onchange = e => {
          const h = e.target.value; if (!h) return;
          const hfs = h.startsWith('boek:') ? h.slice(5).split('||') : [h];
          const nieuw = m.rijen === 'leerdoel' ? hfs.flatMap(leerdoelenVan) : hfs;
          m.rijlijst = [...new Set([...(m.rijlijst || []), ...nieuw])]; na();
        };
        $('#mTotaal').onchange = e => { m.totaal = e.target.value ? Math.max(1, parseInt(e.target.value, 10)) : null; na(); };
        $('#mInvoer').onchange = e => {
          const naar = e.target.value, T = matTotaal(m);
          if (naar === 'procent' && !T) { m.invoer = naar; m.cellen = {}; return na(); }
          Object.values(m.cellen || {}).forEach(rij => Object.keys(rij).forEach(k => { rij[k] = naar === 'procent' ? Math.round(rij[k] / T * 1000) / 10 : Math.round(rij[k] / 100 * T * 10) / 10; }));
          if (naar === 'procent' && !m.totaal) m.totaal = T;
          m.invoer = naar; na();
        };
        $('#mRijen').onchange = async e => {
          const naar = e.target.value;
          const gevuld = Object.values(m.cellen || {}).some(r => Object.keys(r).length);
          if (gevuld && !await bevestig('Rijen wijzigen', 'De ingevulde waarden horen bij de huidige rijen en worden gewist.', 'Wijzigen')) { e.target.value = m.rijen; return; }
          const hfs = (m.rijlijst || []).map(r => m.rijen === 'leerdoel' ? ldHoofdstuk(r) : r).filter(Boolean);
          m.rijlijst = naar === 'leerdoel' ? [...new Set(hfs.flatMap(leerdoelenVan))] : [...new Set(hfs)];
          m.rijen = naar; m.cellen = {}; na();
        };
        $('#mUit').onclick = () => { m.aan = false; na(); };
        $('#mVerdeel').onclick = () => verdeelVenster(t, m, na);
        $('#mVoorstel').onclick = () => { S.voorstelOpenen = t.id; location.hash = `#/toets/${t.id}?stap=3`; };
        $('#mSjabloon').onclick = async () => {
          const naam = await invoer('Opslaan als sectiesjabloon', 'Naam van het sjabloon (bijv. SE2 havo 5)', `${t.soort || 'Toets'} ${t.leerjaar || ''}`.trim());
          if (!naam) return;
          try { await db.nieuwSjabloon({ naam, vak: t.vak, leerjaar: t.leerjaar, matrijs: { rijen: m.rijen, invoer: m.invoer, totaal: m.totaal, rijlijst: m.rijlijst, cellen: m.cellen }, aangemaakt_door: S.wie }); toast(`Het sjabloon "${esc(naam)}" is opgeslagen voor de hele sectie.`); }
          catch (e) { fout(e); }
        };
      };
      await tekenM();
    }

    if (stap === 3) {
      const metMatrijs = !!(t.matrijs && t.matrijs.aan);
      let vast = new Set(metMatrijs ? t.matrijs.vast || [] : []);
      const bewaarVast = () => { t.matrijs.vast = items.map(i => i.opgave.id).filter(id => vast.has(id)); vast = new Set(t.matrijs.vast); bewaarVelden({ matrijs: t.matrijs }); };
      const teken = () => {
        if (!items.length) werk.innerHTML = `<div class="leeg"><p>Nog geen opgaven in deze ${bank === 'toets' ? 'toets' : 'proeftoets'}.</p>${!alleenLezen ? `<div class="knoppen" style="justify-content:center"><button class="knop hoofd" id="stelVoor">${ik('wand')} Stel toets voor uit de matrijs</button><button class="knop" id="kies">${ik('search')} Zelf opgaven kiezen uit de ${bank === 'toets' ? 'toetsbank' : 'proefbank'}</button></div>` : ''}</div>`;
        else {
          let nr = 1; const lang = onthoud('tm_vraagtekst') === '1';
          werk.innerHTML = `<div class="knoppen kopregel" style="justify-content:space-between;margin-bottom:10px"><span class="sub">${alleenLezen ? '' : 'Sleep een opgave of gebruik de pijlen om de volgorde te wijzigen. Haal een vinkje weg om een vraag over te slaan.'} <label class="teksten"><input type="checkbox" id="metTekst" ${onthoud('tm_vraagtekst') === '1' ? 'checked' : ''}> Vraagteksten tonen</label></span>
            ${!alleenLezen ? `<div class="knoppen"><button class="knop" id="stelVoor">${ik('wand')} Stel toets voor</button><button class="knop hoofd" id="kies">${ik('plus')} Opgaven kiezen</button></div>` : ''}</div>` +
            items.map((it, i) => {
              const d = it.opgave.data;
              const pt = d.vragen.filter(v => !it.weggelaten.includes(v.nr)).reduce((s, v) => s + v.punten, 0);
              const vr = d.vragen.map(v => { const aan = !it.weggelaten.includes(v.nr); const s = aan ? nr++ : null;
                const kort = v.tekst.split(/\s+/).slice(0, 4).join(' ') + '…';
                return `<label title="${esc(v.tekst)}" class="${aan ? '' : 'uit'}"><input type="checkbox" data-v="${i}|${v.nr}" ${aan ? 'checked' : ''} ${alleenLezen ? 'disabled' : ''}> ${aan ? 'vraag ' + s : `<s>${esc(kort)}</s> <i>(overgeslagen)</i>`} · ${v.punten}p ${esc(vraagTax(t, v))}${lang && aan ? `<span class="vtekst">${esc(v.tekst)}</span>` : ''}</label>`; }).join('');
              return `<div class="opg-regel" data-i="${i}" ${alleenLezen ? '' : 'draggable="true"'}><div class="kop">${alleenLezen ? '' : `<span class="greep" title="Slepen">${ik('grip-vertical')}</span>`}<span class="nr">${i + 1}</span>
                <div style="flex:1;min-width:0"><div style="font-weight:500;color:var(--kl-blauw)">${esc(it.opgave.titel)}</div><div class="sub" title="${esc(it.opgave.id)}">${esc(herkomstKort(it.opgave))}${it.archief ? ' · archief' : ''}</div></div>
                <b style="color:var(--kl-blauw)">${pt}p</b>
                <button class="knop ikoon" data-bekijk="${i}" title="Bekijken">${ik('eye')}</button>
                ${!alleenLezen && metMatrijs ? `<button class="knop ikoon ${vast.has(it.opgave.id) ? 'vast' : ''}" data-vast="${i}" title="${vast.has(it.opgave.id) ? 'Vastgezet: blijft staan bij een nieuw voorstel. Klik om los te maken.' : 'Vastzetten: blijft staan bij een nieuw voorstel'}">${ik(vast.has(it.opgave.id) ? 'pinned' : 'pin')}</button><button class="knop ikoon" data-vervang="${i}" title="Vervangen door een andere opgave die in de matrijs past">${ik('replace')}</button>` : ''}
                ${!alleenLezen ? `<button class="knop ikoon" data-op="${i}" title="Omhoog" ${i ? '' : 'disabled'}>${ik('arrow-up')}</button><button class="knop ikoon" data-neer="${i}" title="Omlaag" ${i < items.length - 1 ? '' : 'disabled'}>${ik('arrow-down')}</button><span class="scheiding"></span><button class="knop ikoon gevaar" data-weg="${i}" title="Uit de toets halen (ongedaan maken kan)">${ik('trash')}</button>` : ''}</div>
                <div class="vragen ${lang ? 'lang' : ''}">${vr}</div></div>`;
            }).join('') + (!alleenLezen ? `<div class="knoppen" style="margin-top:16px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=4">Verder: controleren ${ik('arrow-right')}</a></div>` : '');
        }
        if ($('#metTekst')) $('#metTekst').onchange = e => { onthoud('tm_vraagtekst', e.target.checked ? '1' : '0'); teken(); };
        $$('[data-op]', werk).forEach(b => b.onclick = () => { const i = +b.dataset.op; verplaats(i, i - 1); const x = $(`[data-op="${i - 1}"]:not(:disabled)`, werk) || $(`[data-neer="${i - 1}"]`, werk); if (x) x.focus(); });
        $$('[data-neer]', werk).forEach(b => b.onclick = () => { const i = +b.dataset.neer; verplaats(i, i + 1); const x = $(`[data-neer="${i + 1}"]:not(:disabled)`, werk) || $(`[data-op="${i + 1}"]`, werk); if (x) x.focus(); });
        if ($('#kies')) $('#kies').onclick = () => { location.hash = `#/bank/${bank}?kies=${t.id}`; };
        if ($('#stelVoor')) $('#stelVoor').onclick = () => voorstelVenster(t, items, nieuw => { items.splice(0, items.length, ...nieuw); if (metMatrijs) bewaarVast(); na(); });
        $$('[data-vast]', werk).forEach(b => b.onclick = () => { const id = items[+b.dataset.vast].opgave.id; if (vast.has(id)) vast.delete(id); else vast.add(id); bewaarVast(); teken(); });
        $$('[data-vervang]', werk).forEach(b => b.onclick = () => { const i = +b.dataset.vervang; vervangVenster(t, items, i, nieuw => { const oud = items[i].opgave.id; items[i] = nieuw; if (vast.delete(oud)) bewaarVast(); na(); }); });
        $$('[data-v]', werk).forEach(cb => cb.onchange = () => {
          const [i, n] = cb.dataset.v.split('|').map(Number); const it = items[i];
          const regels = R.weglaatRegels(it.opgave.data);
          if (!cb.checked && regels.vast.has(n)) { cb.checked = true; venster('<h2>Deze vraag kan niet weg</h2><p>Een latere vraag in deze opgave bouwt voort op deze vraag (bijvoorbeeld een "Toon aan"-vraag of een verwijzing naar dit antwoord). Laat eerst de latere vraag weg, of houd beide vragen.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>'); return; }
          if (!cb.checked && it.weggelaten.length >= regels.maxWeg) { cb.checked = true; venster(`<h2>Al genoeg vragen weggelaten</h2><p>Van deze opgave mag hoogstens de helft van de vragen weg (${regels.maxWeg} van ${it.opgave.data.vragen.length}); anders blijft er een lange context over voor te weinig vragen. Kies liever een andere opgave.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`); return; }
          if (!cb.checked) { if (it.opgave.data.vragen.length - it.weggelaten.length <= 2) { cb.checked = true; venster('<h2>Minimaal twee vragen</h2><p>Een opgave houdt altijd minimaal twee vragen en de bijbehorende context.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>'); return; } it.weggelaten.push(n); }
          else it.weggelaten = it.weggelaten.filter(x => x !== n);
          na();
        });
        const verplaats = (van, naar) => { if (naar < 0 || naar >= items.length || van === naar) return; const [x] = items.splice(van, 1); items.splice(naar, 0, x); na(); };
        $$('[data-weg]', werk).forEach(b => b.onclick = () => {
          const i = +b.dataset.weg, [x] = items.splice(i, 1); na();
          toast(`"${esc(x.opgave.titel)}" is uit de toets gehaald.`, 'Ongedaan maken', () => { items.splice(i, 0, x); na(); });
        });
        $$('[data-bekijk]', werk).forEach(b => b.onclick = () => { const it = items[+b.dataset.bekijk]; toonOpgave(it.opgave, it.bank, it.weggelaten); });
        let sleepVan = null;
        $$('.opg-regel[draggable]', werk).forEach(r => {
          r.ondragstart = e => { sleepVan = +r.dataset.i; r.classList.add('sleep'); e.dataTransfer.effectAllowed = 'move'; };
          r.ondragend = () => { r.classList.remove('sleep'); $$('.boven-doel', werk).forEach(x => x.classList.remove('boven-doel')); };
          r.ondragover = e => { e.preventDefault(); $$('.boven-doel', werk).forEach(x => x.classList.remove('boven-doel')); r.classList.add('boven-doel'); };
          r.ondrop = e => { e.preventDefault(); if (sleepVan !== null) verplaats(sleepVan, +r.dataset.i); sleepVan = null; };
        });
      };
      const na = () => { teken(); tekenSamenvatting(); bewaarOpgaven(); };
      teken();
      if (S.voorstelOpenen === t.id && !alleenLezen) { S.voorstelOpenen = null; $('#stelVoor') && $('#stelVoor').click(); }
    }

    if (stap === 4) {
      const teller = { tabel: 0, figuur: 0 }; let nr = 1, bijl = '', am = '';
      const html = items.map((it, i) => { const r = R.opgave(it.opgave, { bank: it.bank, nrStart: nr, opgaveNr: i + 1, tax: t.taxonomie, weggelaten: it.weggelaten, teller, bijlageApart: true }); nr = r.nrEind; bijl += r.bijlage; am += r.antwoord; return r.html; }).join('');
      const lijst = items.length ? await controlelijst(t, items) : [];
      const nLet = lijst.filter(x => !x.ok).length;
      werk.innerHTML = items.length ? `<div class="paneel" style="margin-bottom:16px"><h2>Controlelijst</h2>
        <p class="sub" style="margin-top:-6px">${nLet ? `${nLet} ${nLet === 1 ? 'punt vraagt' : 'punten vragen'} aandacht.` : 'Alles in orde.'}</p>
        <ul class="controle">${lijst.map(x => `<li class="${x.ok ? 'ok' : 'let'}">${ik(x.ok ? 'circle-check' : 'alert-triangle')}<span>${x.tekst}</span>${!x.ok && x.stap && !alleenLezen ? `<a class="naarstap" href="#/toets/${t.id}?stap=${x.stap}">${x.actie}</a>` : ''}</li>`).join('')}</ul></div>
        ${t.matrijs && t.matrijs.aan ? `<div class="paneel" style="margin-bottom:16px"><h2>Matrijs: gekozen / doel</h2><div style="overflow-x:auto">${matGrootHtml(t, items)}</div></div>` : ''}<div class="knoppen" style="margin-bottom:12px"><label><input type="checkbox" id="toonAm"> Antwoordmodel tonen</label></div>
        <div class="blad examen">${html}${bijl ? `<h3 style="margin-top:30px">Uitwerkbijlage</h3>${bijl}` : ''}<div id="am" class="verborgen"><h3 style="margin-top:30px;border-top:2px solid #000;padding-top:8px">Antwoordmodel</h3>${am}</div></div>
        ${!alleenLezen ? `<div class="knoppen" style="margin-top:16px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=5">Verder: downloaden ${ik('arrow-right')}</a></div>` : ''}`
        : '<div class="leeg">Kies eerst opgaven in stap 3.</div>';
      if ($('#toonAm')) $('#toonAm').onchange = e => $('#am').classList.toggle('verborgen', !e.target.checked);
    }

    if (stap === 5) {
      const bijlage = items.some(it => (it.opgave.data.bronnen || []).some(b => b.uitwerkbijlage));
      const versieB = !!voorbladVan(t).versieB, definitief = ['klaar', 'afgenomen', 'vrijgegeven'].includes(t.status);
      const nLet = items.length && !alleenLezen && !definitief ? (await controlelijst(t, items)).filter(x => !x.ok).length : 0;
      werk.innerHTML = `${t.status === 'gearchiveerd' ? `<div class="paneel" style="margin-bottom:16px"><h2>Gearchiveerd</h2><p class="sub">Deze ${bank === 'toets' ? 'toets' : 'proeftoets'} is gearchiveerd zonder afname. Zet hem terug om hem weer te kunnen wijzigen.</p><button class="knop" data-status="concept">${ik('arrow-back-up')} Terugzetten naar concept</button></div>` : ''}
        <div class="paneel" style="margin-bottom:16px"><h2>Definitieve bestanden</h2>
        ${!items.length ? '<div class="melding">Deze toets bevat nog geen opgaven. Kies die eerst bij stap 3.</div>' : ''}
        ${nLet ? `<div class="melding">${nLet === 1 ? 'Er is nog 1 aandachtspunt' : `Er zijn nog ${nLet} aandachtspunten`} in de controlelijst. <a href="#/toets/${t.id}?stap=4">Bekijk de controlelijst</a></div>` : ''}
        ${definitief ? `<p class="sub">De ${bank === 'toets' ? 'toets' : 'proeftoets'} is definitief. Download de printbestanden${versieB ? ' van versie A en B' : ''} en de toets in Word met het antwoordmodel.</p>
          <div class="knoppen"><button class="knop hoofd" data-x="definitief">${ik('download')} ${versieB ? 'Alle drie downloaden' : 'Beide downloaden'}</button>
          <button class="knop" data-x="pdfA">${ik('printer')} PDF printversie A</button>${versieB ? `<button class="knop" data-x="pdfB">${ik('printer')} PDF printversie B</button>` : ''}
          <button class="knop" data-x="combi">${ik('file-text')} Word: toets + antwoordmodel (versie A)</button></div>
          ${versieB ? '<p class="sub" style="font-size:13px;margin-top:8px">Versie B heeft dezelfde opgaven in omgekeerde volgorde. Het antwoordmodel in Word geeft aan welk vraagnummer in versie B bij welk vraagnummer in versie A hoort.</p>' : ''}
          ${!alleenLezen && t.status === 'klaar' ? `<p style="margin-top:10px"><button class="knop stil klein" data-status="concept">${ik('arrow-back-up')} Terug naar concept</button></p>` : ''}`
        : `<p class="sub">Is de ${bank === 'toets' ? 'toets' : 'proeftoets'} klaar? Maak hem dan definitief. Daarna kunt u de printbestanden (PDF${versieB ? ', versie A en B' : ''}) en de toets in Word met het antwoordmodel downloaden.${versieB ? '' : ' Wilt u ook een versie B, zet dan bij Gegevens het vinkje "Ook versie B maken" aan.'}</p>
          ${!alleenLezen ? `<div class="knoppen"><button class="knop hoofd" id="definitief" ${items.length ? '' : 'disabled'}>${ik('circle-check')} Definitief maken</button>
            ${t.status === 'ter_beoordeling' ? `<button class="knop" data-status="concept">${ik('arrow-back-up')} Terug naar concept</button>` : `<button class="knop" data-status="ter_beoordeling" ${items.length ? '' : 'disabled'}>${ik('eye-check')} Ter beoordeling aanbieden</button>`}</div>` : ''}`}
        <p id="xstatus2" class="sub"></p></div>
        <div class="paneel"><h2>Losse Word-bestanden</h2><p class="sub">In de opmaak van het centraal examen, versie A. Figuren worden uit de database gehaald; dat duurt soms even.</p>
        <div class="knoppen"><button class="knop" data-x="alles">${ik('download')} Alles downloaden</button><button class="knop" data-x="toets">${ik('file-text')} Toets</button>${bijlage ? `<button class="knop" data-x="bijlage">${ik('file')} Uitwerkbijlage</button>` : ''}<button class="knop" data-x="am">${ik('checklist')} Antwoordmodel</button><button class="knop" data-x="matrijs">${ik('table')} Toetsmatrijs</button></div>
        <p id="xstatus" class="sub"></p></div>
        <div class="paneel" style="margin-top:16px"><h2>Afronden</h2>
        ${!alleenLezen ? `<p class="sub">Na de afname legt u de ${bank === 'toets' ? 'toets' : 'proeftoets'} vast. Daarna kan hij niet meer worden gewijzigd.${bank === 'toets' ? ' De opgaven worden dan drie schooljaren gemarkeerd: het voorstel kiest ze in die tijd niet.' : ''}</p>
          <div class="knoppen"><button class="knop" id="afgenomen" ${items.length && definitief ? '' : 'disabled'}>${ik('calendar-check')} Markeer als afgenomen</button>${definitief ? '' : '<span class="sub">Kan pas nadat de toets definitief is gemaakt.</span>'}</div>` : ''}
        <div class="knoppen" style="margin-top:14px;border-top:1px solid var(--lijn);padding-top:14px;justify-content:space-between"><div class="knoppen"><button class="knop" id="dupliceer">${ik('copy')} Dupliceren</button>
        ${!alleenLezen ? `<button class="knop" id="archiveer">${ik('archive')} Archiveren</button>` : ''}</div>
        ${!alleenLezen ? `<button class="knop stil gevaar-tekst" id="verwijder">${ik('trash')} ${bank === 'toets' ? 'Toets' : 'Proeftoets'} verwijderen</button>` : ''}</div></div>`;
      $$('[data-x]', werk).forEach(b => b.onclick = () => exporteer(t, items, b.dataset.x));
      $$('[data-status]', werk).forEach(b => b.onclick = async () => { try { await db.bewaarToets(t.id, { status: b.dataset.status, bijgewerkt_door: S.wie }); await db.log(S.wie, 'status ' + b.dataset.status, t.id, {}); schermToets(t.id, 5); } catch (e) { fout(e); } });
      if ($('#definitief')) $('#definitief').onclick = async () => {
        const fig = items.some(i => (i.opgave.flags || []).includes('figuur_ontbreekt'));
        if (!await bevestig('Definitief maken', `De ${bank === 'toets' ? 'toets' : 'proeftoets'} krijgt de status "Klaar". Daarna kunt u de printbestanden downloaden. Wijzigen blijft mogelijk tot de toets als afgenomen is gemarkeerd.${fig ? '<br><br><b>Let op:</b> een of meer opgaven missen nog een figuur.' : ''}`, 'Definitief maken')) return;
        try { await db.bewaarToets(t.id, { status: 'klaar', versie: 'A', bijgewerkt_door: S.wie }); await db.log(S.wie, 'definitief', t.id, {}); schermToets(t.id, 5); } catch (e) { fout(e); }
      };
      if ($('#afgenomen')) $('#afgenomen').onclick = async () => {
        const datum = t.datum || new Date().toISOString().slice(0, 10);
        if (!await bevestig('Markeer als afgenomen', `De ${bank === 'toets' ? 'toets' : 'proeftoets'} wordt vastgelegd als afgenomen op ${datumTekst(datum)}. Daarna kan hij niet meer worden gewijzigd, wel gedownload.${bank === 'toets' ? ' De opgaven worden drie schooljaren gemarkeerd.' : ''}`, 'Markeren als afgenomen')) return;
        try { await db.markeerAfgenomen(t.id, datum, S.wie); schermToets(t.id, 5); } catch (e) { fout(e); }
      };
      $('#dupliceer').onclick = async () => {
        try {
          const n = await db.nieuweToets({ type: t.type, titel: t.titel + ' (kopie)', soort: t.soort, vak: t.vak, niveau: t.niveau, leerjaar: t.leerjaar, schooljaar: t.schooljaar, periode: t.periode, duur: t.duur, weging: t.weging, voorblad: voorbladVan(t), matrijs: t.matrijs || null, versie: t.versie, taxonomie: t.taxonomie, map_id: t.map_id, aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
          await db.zetToetsOpgaven(n.id, bank, items.filter(i => !i.archief).map(i => ({ id: i.opgave.id, weggelaten: i.weggelaten })));
          location.hash = '#/toets/' + n.id + '?stap=1';
        } catch (e) { fout(e); }
      };
      if ($('#archiveer')) $('#archiveer').onclick = async () => { if (!await bevestig('Archiveren', 'De toets gaat naar het archief en kan daar niet worden gewijzigd. U kunt hem later terugzetten naar concept.', 'Archiveren')) return; await db.bewaarToets(t.id, { status: 'gearchiveerd', bijgewerkt_door: S.wie }); location.hash = '#/toetsen/archief'; };
      if ($('#verwijder')) $('#verwijder').onclick = async () => {
        if (!await bevestig('Verwijderen', 'De toets wordt definitief verwijderd. De opgaven blijven in de vraagbank staan.', 'Verwijderen', true)) return;
        try { await db.verwijderToets(t.id); await db.log(S.wie, 'toets verwijderd', t.id, { titel: t.titel }); location.hash = '#/toetsen/' + bank; } catch (e) { fout(e); }
      };
    }
    tekenSamenvatting();
  }

  async function exporteer(t, items, w) {
    if (!items.length) { fout('De toets bevat nog geen opgaven.'); return; }
    const tl = telling(items);
    const bijlage = items.some(it => (it.opgave.data.bronnen || []).some(b => b.uitwerkbijlage));
    const perLesbrief = {}; Object.keys(tl.stof).forEach(h => { const [lb, hf] = h.split(' '); (perLesbrief[lb] = perLesbrief[lb] || new Set()).add(hf); });
    const toetsstof = Object.entries(perLesbrief).map(([lb, h]) => `${lesbriefTitel(lb)} ${[...h].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })).join(', ')}`).join('; ');
    const versieB = !!voorbladVan(t).versieB;
    const tA = versieB ? { ...t, versie: 'A' } : t;
    const naam = (s, v = tA.versie || 'A', ext = 'docx') => `${t.type === 'proef' ? 'PROEFTOETS' : 'TOETS'} ${t.titel} versie ${v}${s ? ' - ' + s : ''}.${ext}`.replace(/[\\/:*?"<>|]/g, '-');
    const st = $(['pdfA', 'pdfB', 'combi', 'definitief'].includes(w) ? '#xstatus2' : '#xstatus');
    st.textContent = 'Bezig met maken…';
    $$('[data-x]').forEach(b => b.disabled = true);
    try {
      const bronnen = items.some(it => (it.opgave.data.bronnen || []).some(b => !b.uitwerkbijlage));
      const info = { ...tl, bijlage, bronnen, toetsstof };
      // versie B: dezelfde opgaven in omgekeerde volgorde
      const itemsB = [...items].reverse();
      const nummers = lijst => { const m = new Map(); let n = 1; lijst.forEach(it => it.opgave.data.vragen.forEach(q => { if (!it.weggelaten.includes(q.nr)) m.set(it.opgave.id + '|' + q.nr, n++); })); return m; };
      const omzetting = versieB ? (() => { const a = nummers(items), b = nummers(itemsB); return [...b.entries()].sort((x, y) => x[1] - y[1]).map(([k, nb]) => [nb, a.get(k)]); })() : null;
      const pdf = async (v, lijst) => { const r = await TM_PDF.maakPdf({ ...t, versie: v }, lijst, info, x => { st.textContent = `Versie ${v}: ${x}`; }); TM_PDF.bewaar(r.blob, naam('print', v, 'pdf')); };
      if (w === 'pdfA' || w === 'definitief') await pdf('A', items);
      if (w === 'pdfB' || (w === 'definitief' && versieB)) await pdf('B', itemsB);
      if (w === 'combi' || w === 'definitief') {
        st.textContent = 'Word-bestand maken…';
        const d = await X.maakToets(tA, items, { ...info, omzetting });
        await X.download(d.combiDoc, naam('toets en antwoordmodel'));
      }
      if (['pdfA', 'pdfB', 'combi', 'definitief'].includes(w)) { st.textContent = 'Klaar. De bestanden staan in uw map Downloads.'; db.log(S.wie, 'export', t.id, { soort: w }); return; }
      const docs = await X.maakToets(tA, items, info);
      if (w === 'toets' || w === 'alles') await X.download(docs.toetsDoc, naam(''));
      if ((w === 'bijlage' || w === 'alles') && docs.bijlageDoc) await X.download(docs.bijlageDoc, naam('uitwerkbijlage'));
      if (w === 'am' || w === 'alles') await X.download(docs.amDoc, naam('antwoordmodel'));
      if (w === 'matrijs' || w === 'alles') {
        let nr = 1; const regels = [];
        items.forEach(it => it.opgave.data.vragen.forEach(q => { if (!it.weggelaten.includes(q.nr)) regels.push({ nr: nr++, punten: q.punten, leerdoelen: q.leerdoelen, hoofdstukken: [...new Set(q.leerdoelen.map(ldHoofdstuk).filter(Boolean))], rtti: q.rtti, obit: q.obit }); }));
        await X.download(X.maakMatrijs(t, regels, tl.punten, t.matrijs && t.matrijs.aan ? matWordTabel(t, items) : null), naam('toetsmatrijs'));
      }
      st.textContent = 'Klaar. De bestanden staan in uw map Downloads.';
      db.log(S.wie, 'export', t.id, { soort: w });
    } catch (e) { st.textContent = ''; fout(e); }
    finally { $$('[data-x]').forEach(b => b.disabled = false); }
  }

  // ---------- vraagbank ----------
  async function schermBank(bank, kiesToets) {
    let toets = null, gekozen = [];
    if (kiesToets) {
      toets = await db.toets(kiesToets);
      if (toets.type !== bank) { location.hash = `#/bank/${toets.type}?kies=${toets.id}`; return; }
      gekozen = (await db.toetsOpgaven(toets.id)).map(r => ({ id: r.opgave_toets_id || r.opgave_proef_id, weggelaten: r.weggelaten_vragen || [] })).filter(r => r.id);
    }
    const tabs = toets ? '' : ['toets', 'proef'].map(b => `<a href="#/bank/${b}" class="${bank === b ? 'actief' : ''}">${b === 'toets' ? `${ik('lock')} Toetsbank` : `${ik('pencil')} Proefbank`}</a>`).join('');
    const el = kader({ titel: toets ? `Opgaven kiezen voor ${esc(toets.titel)}` : 'Vraagbank', tabs,
      sub: toets ? `${banklabel(bank)} &nbsp; <span id="kiesStand">${nOpg(gekozen.length)} gekozen</span>` : (bank === 'toets' ? 'Opgaven voor echte toetsen' : 'Opgaven voor proeftoetsen en oefenen'),
      knoppen: toets ? `<a class="knop hoofd" href="#/toets/${toets.id}?stap=3">${ik('check')} Klaar, terug naar de toets</a>` : '' });
    el.innerHTML = '<p>Vraagbank laden…</p>';
    const lijst = await bankLijst(bank);
    const metMatrijs = !!(toets && toets.matrijs && toets.matrijs.aan && (toets.matrijs.rijlijst || []).length);
    // bij het kiezen voor een toets: begin met het vak, het niveau en (als die er is) de matrijs van die toets
    if (toets && S.filters[bank]._toets !== toets.id) S.filters[bank] = { vak: toets.vak || '', niv: ['havo', 'vwo'].includes(toets.niveau) ? toets.niveau : '', matrijs: metMatrijs, _toets: toets.id };
    const f = S.filters[bank];
    if (!metMatrijs) f.matrijs = false;
    if (toets) { const kv = $('.kopvlak'); kv.classList.add('vast'); document.documentElement.style.setProperty('--kop', kv.offsetHeight + 'px'); }
    el.innerHTML = `<div class="indeling-bank">
      <button class="knop toonfilters" id="toonFilters" aria-expanded="false">${ik('filter')} Zoeken en filteren</button>
      <div class="paneel filterkolom plak" id="filterkolom"><div class="groep"><input type="search" class="zoekveld" id="f_zoek" placeholder="Zoek op titel of examenjaar" value="${esc(f.zoek || '')}">
        <label style="display:block;margin-top:6px;font-size:13px"><input type="checkbox" id="f_tekst" ${f.tekst ? 'checked' : ''}> ook in de opgavetekst zoeken</label></div>
        ${metMatrijs ? `<div class="groep"><label class="matfilter"><input type="checkbox" id="f_matrijs" ${f.matrijs ? 'checked' : ''}><span>Alleen opgaven die bij de matrijs van deze toets passen</span></label></div>` : ''}
        <div class="groep"><b>Boekjes</b><div class="boom" id="boom"></div></div>
        <div class="groep"><b>Leerjaar</b><select id="f_leerjaar"></select></div>
        <div class="groep"><b>Soort opgave</b><select id="f_soort"><option value="">Alle opgaven</option>${[['beide', 'Examenopgaven en examenstijl'], ['examen', 'Alleen centrale examens'], ['stijl', 'Alleen examenstijl (zelf ontwikkeld)'], ['geen', 'Geen examenopgaven of examenstijl']].map(([v, t]) => `<option value="${v}" ${f.soort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="groep"><b>Punten</b><select id="f_punten"><option value="">Alle</option>${[['k', 'tot en met 6'], ['m', '7 tot en met 10'], ['g', '11 of meer']].map(([k, v]) => `<option value="${k}" ${f.punten === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="groep"><b>Label</b><select id="f_label"><option value="">Alle opgaven</option>${Object.entries(FLAGTEKST).filter(([k]) => k !== 'nieuw').map(([k, v]) => `<option value="${k}" ${f.label === k ? 'selected' : ''}>${v}</option>`).join('')}<option value="-figuur_ontbreekt" ${f.label === '-figuur_ontbreekt' ? 'selected' : ''}>zonder ontbrekende figuur</option></select></div>
        <button class="knop klein" id="f_wis">${ik('filter-off')} Filters wissen</button></div>
      <div><div class="knoppen" style="justify-content:space-between;margin-bottom:8px"><span class="sub" id="aantal"></span>
        <select class="zoekveld" id="f_sort" style="width:auto;padding:5px 9px;font-size:13px"><option value="">Sorteren: ${metMatrijs ? 'best passend' : 'standaard'}</option><option value="titel" ${f.sort === 'titel' ? 'selected' : ''}>op titel</option><option value="pmin" ${f.sort === 'pmin' ? 'selected' : ''}>minste punten eerst</option><option value="pmax" ${f.sort === 'pmax' ? 'selected' : ''}>meeste punten eerst</option><option value="jaar" ${f.sort === 'jaar' ? 'selected' : ''}>nieuwste examens eerst</option></select></div><div class="chips" id="chips"></div><div id="resultaten"></div></div>
      <div class="paneel voorbeeld plak" id="detail"><div class="leeg" style="border:0">Klik op een opgave om hem in examenopmaak te bekijken.<br><span class="sub">Met de pijltjestoetsen gaat u daarna naar de volgende of vorige opgave.</span></div></div></div>`;

    let tekstTreffers = null, aantalTonen = 50, actief = null;
    const merk = bank === 'toets' ? await markeringen(toets ? toets.id : null).catch(() => new Map()) : new Map();
    const merkLabel = id => merk.has(id) ? `<span class="lbl w" title="${esc(markeringTekst(merk.get(id)))}">${ik('clock')} gemarkeerd t/m ${merk.get(id).map(x => x.vrij).sort().pop().replace(/^(\d{4})-(\d{4})$/, (a, b, c) => `${b - 1}-${c - 1}`)}</span>` : '';
    const matRijen = new Set(metMatrijs ? toets.matrijs.rijlijst : []);
    const inMatrijs = o => !f.matrijs || (toets.matrijs.rijen === 'leerdoel' ? o.leerdoelen : o.hoofdstukken).some(x => matRijen.has(x));
    const aandeel = o => { const l = toets.matrijs.rijen === 'leerdoel' ? o.leerdoelen : o.hoofdstukken; return l.filter(x => matRijen.has(x)).length / (l.length || 1); };
    // alle filters behalve de boekjesboom; de aantallen in de boom volgen deze filters
    const overigFilter = () => {
      const z = (f.zoek || '').toLowerCase().trim();
      const pt = o => !f.punten || (f.punten === 'k' ? o.totaal_punten <= 6 : f.punten === 'm' ? o.totaal_punten >= 7 && o.totaal_punten <= 10 : o.totaal_punten >= 11);
      return o => (!f.leerjaar || o.niveau.includes(f.leerjaar)) && inMatrijs(o) && pt(o) && soortFilter(f.soort, o) &&
        (!f.label || (f.label[0] === '-' ? !o.flags.includes(f.label.slice(1)) : o.flags.includes(f.label))) &&
        (tekstTreffers ? tekstTreffers.has(o.id) : (!z || o.titel.toLowerCase().includes(z) || o.id.toLowerCase().includes(z) || (o.herkomst || '').toLowerCase().includes(z)));
    };
    const gefilterd = () => {
      const jaar = o => { const m = /(\d{4}), tijdvak (\d)/.exec(o.herkomst || ''); return m ? +m[1] * 10 + +m[2] : 0; };
      const r = lijst.filter(overigFilter()).filter(o => (!f.vak || o.vak === f.vak) && (!f.niv || o.niveau.some(x => x.startsWith(f.niv))) && (!f.lesbrief || o.lesbrieven.includes(f.lesbrief)) &&
        (!f.hoofdstuk || o.hoofdstukken.includes(f.hoofdstuk)) && (!f.leerdoel || o.leerdoelen.includes(f.leerdoel)));
      const srt = { titel: (a, b) => a.titel.localeCompare(b.titel, 'nl'), pmin: (a, b) => a.totaal_punten - b.totaal_punten, pmax: (a, b) => b.totaal_punten - a.totaal_punten, jaar: (a, b) => jaar(b) - jaar(a) }[f.sort]
        // met een matrijs: opgaven die het meest binnen de rijen van de matrijs vallen eerst
        || (f.matrijs ? (a, b) => aandeel(b) - aandeel(a) : null);
      return srt ? [...r].sort(srt) : r;
    };
    // boom: vak → havo/vwo → lesbrief → hoofdstuk → leerdoel. Er is steeds één pad open;
    // nogmaals klikken op een open onderdeel vouwt het in, klikken op een ander onderdeel vouwt het vorige in.
    const NIVEAUS = { lesbrief: ['hoofdstuk', 'leerdoel'], hoofdstuk: ['leerdoel'], leerdoel: [], niv: ['lesbrief', 'hoofdstuk', 'leerdoel'], vak: ['niv', 'lesbrief', 'hoofdstuk', 'leerdoel'] };
    const kies = (niveau, waarde) => {
      if (f[niveau] === waarde) f[niveau] = ''; else f[niveau] = waarde;
      NIVEAUS[niveau].forEach(k => { f[k] = ''; });
      if (niveau !== 'leerdoel' && f.leerjaar && f.niv && !f.leerjaar.startsWith(f.niv)) f.leerjaar = '';
      aantalTonen = 50; tekenBoom(); tekenResultaten();
    };
    const knoop = (niveau, waarde, tekst, aantal, diepte, open, extra = '') =>
      `<div class="knoop d${diepte} ${open ? 'open' : ''} ${f[niveau] === waarde && NIVEAUS[niveau].every(k => !f[k]) ? 'actief' : ''}" data-niveau="${niveau}" data-waarde="${esc(waarde)}">${niveau === 'leerdoel' ? '' : `<span class="pijl">${ik('chevron-right')}</span>`}<span class="ldtekst">${extra}${tekst}</span><span class="aantal">${duizend(aantal)}</span></div>`;
    const tekenBoom = () => {
      const opLeerjaar = lijst.filter(overigFilter());
      const tel = (rij, fn) => rij.filter(fn).length;
      const heeftNiv = (o, n) => o.niveau.some(x => x.startsWith(n));
      let html = '';
      [['economie', 'Economie'], ['bedrijfseconomie', 'Bedrijfseconomie']].forEach(([vak, vakNaam]) => {
        const inVak = opLeerjaar.filter(o => o.vak === vak);
        if (!inVak.length) return;
        const vakOpen = f.vak === vak;
        html += knoop('vak', vak, vakNaam, inVak.length, 0, vakOpen);
        if (!vakOpen) return;
        ['havo', 'vwo'].forEach(niv => {
          const inNiv = inVak.filter(o => heeftNiv(o, niv));
          if (!inNiv.length) return;
          const nivOpen = f.niv === niv;
          html += knoop('niv', niv, niv, inNiv.length, 1, nivOpen);
          if (!nivOpen) return;
          S.lesbrieven.forEach(l => {
            const inLb = inNiv.filter(o => o.lesbrieven.includes(l.code));
            if (!inLb.length) return;
            const lbOpen = f.lesbrief === l.code;
            html += knoop('lesbrief', l.code, esc(l.titel), inLb.length, 2, lbOpen);
            if (!lbOpen) return;
            S.hoofdstukken.filter(h => h.lesbrief_code === l.code).forEach(h => {
              const k = `${l.code} H${h.nummer}`;
              const inHf = inLb.filter(o => o.hoofdstukken.includes(k));
              if (!inHf.length) return;
              const hfOpen = f.hoofdstuk === k;
              html += knoop('hoofdstuk', k, `Hoofdstuk ${esc(h.nummer)}${h.titel ? ' · ' + esc(h.titel) : ''}`, inHf.length, 3, hfOpen);
              if (!hfOpen) return;
              [...S.leerdoelen.values()].filter(x => x.lesbrief_code === l.code && String(x.hoofdstuk) === String(h.nummer)).forEach(x => {
                const n = tel(inHf, o => o.leerdoelen.includes(x.code));
                if (n) html += knoop('leerdoel', x.code, esc(x.omschrijving), n, 4, false);
              });
            });
          });
        });
      });
      $('#boom').innerHTML = `<div class="knoop d0 ${!f.vak ? 'actief' : ''}" data-niveau="alles"><span class="ldtekst">Alle opgaven</span><span class="aantal">${duizend(opLeerjaar.length)}</span></div>` + (html || '<p class="sub">Geen opgaven.</p>');
      $$('.knoop', $('#boom')).forEach(n => n.onclick = () => {
        if (n.dataset.niveau === 'alles') { ['vak', 'niv', 'lesbrief', 'hoofdstuk', 'leerdoel'].forEach(k => f[k] = ''); aantalTonen = 50; tekenBoom(); tekenResultaten(); }
        else kies(n.dataset.niveau, n.dataset.waarde);
      });
      const lj = $('#f_leerjaar');
      if (lj) lj.innerHTML = `<option value="">Alle leerjaren</option>` + BOVENBOUW.filter(x => !f.niv || x.startsWith(f.niv)).map(x => `<option ${f.leerjaar === x ? 'selected' : ''}>${x}</option>`).join('');
    };
    // actieve filters als chips boven de lijst; met het kruisje gaat er één weg
    const SOORT = { beide: 'Examenopgaven en examenstijl', examen: 'Centrale examens', stijl: 'Examenstijl', geen: 'Geen examenopgaven' }, PUNT = { k: 't/m 6 punten', m: '7 t/m 10 punten', g: '11 of meer punten' };
    const tekenChips = () => {
      const c = [];
      if (f.zoek) c.push(['zoek', `"${f.zoek}"`]);
      if (f.matrijs) c.push(['matrijs', 'Past bij de matrijs']);
      if (f.vak) c.push(['vak', f.vak]);
      if (f.niv) c.push(['niv', f.niv]);
      if (f.lesbrief) c.push(['lesbrief', lesbriefTitel(f.lesbrief)]);
      if (f.hoofdstuk) c.push(['hoofdstuk', 'Hoofdstuk ' + f.hoofdstuk.split(' H')[1]]);
      if (f.leerdoel) c.push(['leerdoel', (S.leerdoelen.get(f.leerdoel) || {}).omschrijving || 'leerdoel']);
      if (f.leerjaar) c.push(['leerjaar', f.leerjaar]);
      if (f.soort) c.push(['soort', SOORT[f.soort]]);
      if (f.punten) c.push(['punten', PUNT[f.punten]]);
      if (f.label) c.push(['label', f.label[0] === '-' ? 'zonder ontbrekende figuur' : FLAGTEKST[f.label] || f.label]);
      $('#chips').innerHTML = c.map(([k, t]) => `<button class="chip" data-chip="${k}" title="Filter verwijderen: ${esc(t)}"><span>${esc(t)}</span>${ik('x')}</button>`).join('') + (c.length > 1 ? `<button class="chip alles" data-chip="*">Alles wissen</button>` : '');
      $$('[data-chip]', $('#chips')).forEach(b => b.onclick = () => {
        const k = b.dataset.chip;
        if (k === '*') return wisFilters();
        f[k] = ''; (NIVEAUS[k] || []).forEach(x => { f[x] = ''; });
        if (k === 'zoek') { $('#f_zoek').value = ''; tekstTreffers = null; }
        if (k === 'matrijs') $('#f_matrijs').checked = false;
        if (['soort', 'punten', 'label'].includes(k)) $('#f_' + k).value = '';
        aantalTonen = 50; tekenBoom(); tekenResultaten();
      });
    };
    const wisFilters = () => { S.filters[bank] = toets ? { _toets: toets.id } : {}; schermBank(bank, kiesToets); };
    const lijktInToets = o => (o.vergelijkbaar || (o.data && o.data.vergelijkbaar) || []).filter(v => v.score >= S.inst.drempel_lijkt && gekozen.some(g => g.id === v.id));
    const tekenResultaten = () => {
      const r = gefilterd(); tekenChips();
      $('#aantal').textContent = `${nOpg(r.length)}${tekstTreffers ? ' (gezocht in de tekst)' : ''}`;
      const gk = new Set(gekozen.map(g => g.id));
      $('#resultaten').innerHTML = r.length ? `<div class="regels">${r.slice(0, aantalTonen).map(o => `<div class="regel ${actief === o.id ? 'gekozen' : ''}" data-o="${esc(o.id)}">
          <div class="hoofdtekst"><div class="titel">${esc(o.titel)}</div><div class="meta" title="${esc(herkomstKort(o))}">${nVr(o.aantal_vragen)} · ${esc(niveauKort(o.niveau))} · ${esc(herkomstKort(o))}</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${gk.has(o.id) ? `<span class="lbl in">${ik('check')} in de toets</span>` : ''}${merkLabel(o.id)}${o.flags.filter(toonLabel).map(x => labelHtml(o, x, bank)).join('')}</div></div>
          <span class="punten">${o.totaal_punten}p</span>${toets ? (gk.has(o.id) ? `<button class="knop ikoon snel in" data-snel="${esc(o.id)}" title="Uit de toets halen" aria-label="${esc(o.titel)} uit de toets halen">${ik('check')}</button>` : `<button class="knop ikoon snel" data-snel="${esc(o.id)}" title="Toevoegen aan de toets" aria-label="${esc(o.titel)} toevoegen aan de toets">${ik('plus')}</button>`) : ''}</div>`).join('')}</div>`
        + (r.length > aantalTonen ? `<div style="margin-top:10px"><button class="knop" id="meer">Meer tonen (nog ${duizend(r.length - aantalTonen)})</button></div>` : '') : `<div class="leeg"><p>Geen opgaven gevonden met deze filters.</p>${f.zoek && !f.tekst ? '<p class="sub">Er is alleen in de titel gezocht. Zet "ook in de opgavetekst zoeken" aan om verder te zoeken.</p>' : ''}<button class="knop" id="wis2">${ik('filter-off')} Filters wissen</button></div>`;
      if ($('#wis2')) $('#wis2').onclick = wisFilters;
      $$('[data-snel]').forEach(b => b.onclick = async e => {
        e.stopPropagation(); const id = b.dataset.snel;
        if (gekozen.some(g => g.id === id)) await haalUit(id); else await voegToe(id);
        const n = $(`[data-snel="${CSS.escape(id)}"]`); if (n) n.focus({ preventScroll: true });
      });
      $$('.regel[data-o]').forEach(k => k.addEventListener('keydown', e => {
        if (e.target !== k || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        const n = e.key === 'ArrowDown' ? k.nextElementSibling : k.previousElementSibling;
        e.preventDefault(); if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); toonDetail(n.dataset.o); }
      }));
      $$('[data-o]').forEach(k => k.onclick = () => toonDetail(k.dataset.o));
      $('#detail').classList.toggle('verborgen', smal());
      if ($('#meer')) $('#meer').onclick = () => { aantalTonen += 50; tekenResultaten(); };
    };
    // op smalle schermen opent het voorbeeld in een venster, anders verschijnt het onder de lijst buiten beeld
    const smal = () => window.matchMedia('(max-width: 1000px)').matches;
    let detailVenster = null;
    const toonDetail = async id => {
      actief = id; $$('[data-o]').forEach(k => k.classList.toggle('gekozen', k.dataset.o === id));
      let doel = $('#detail');
      if (smal()) {
        if (!detailVenster || !document.body.contains(detailVenster.el)) detailVenster = venster('<div class="detailV"></div>', { breed: true });
        doel = $('.detailV', detailVenster.el);
      }
      doel.innerHTML = '<p>Laden…</p>';
      const [o] = await volledige(bank, [id]);
      if (actief !== id || !doel.isConnected) return; // intussen is een andere opgave gekozen
      const r = R.opgave(o, { bank, meta: true });
      const dk = dekking(o);
      const inToets = gekozen.some(g => g.id === id);
      const lijktOp = lijktInToets(o);
      doel.innerHTML = `<div class="knoppen" style="justify-content:space-between">
          <span style="display:flex;gap:4px;flex-wrap:wrap;align-items:center">${smal() ? '<button class="knop klein" data-sluitd>Sluiten</button>' : ''}<span class="lbl" title="${esc(o.id)}">${esc(herkomstKort(o))} · ${o.totaal_punten}p</span>${(o.flags || []).filter(toonLabel).map(x => labelHtml(o, x, bank)).join('')}</span>
          ${toets ? (inToets ? `<button class="knop" id="uit">${ik('minus')} Uit de toets halen</button>` : lijktOp.length ? '' : `<button class="knop hoofd" id="in">${ik('plus')} Toevoegen aan toets</button>`) : ''}</div>
        ${merk.has(id) ? `<div class="melding">Gemarkeerd: deze opgave stond in ${markeringTekst(merk.get(id))} Het voorstel kiest hem daarom niet; u kunt hem wel zelf toevoegen.</div>` : ''}
        ${lijktOp.length ? `<div class="melding">Deze opgave lijkt sterk op ${lijktOp.map(v => esc(opgaveNaam(v.id))).join(', ')}, die al in de toets staat. Twee zulke opgaven komen niet samen in één toets.</div>` : ''}
        ${toets && toets.matrijs && toets.matrijs.aan ? (() => { const g = gerealiseerd(toets, [{ opgave: o, weggelaten: [] }], toets.matrijs); const delen = [...Object.entries(g.cel).flatMap(([r, ks]) => Object.entries(ks).map(([k, p]) => `${esc(rijLabel(r, toets.matrijs.rijen))}${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)), ...Object.entries(g.overig).map(([k, p]) => `buiten de matrijs${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)]; return `<div class="bijdrage"><b>Bijdrage aan de matrijs</b>${delen.map(x => `<div>${x}</div>`).join('')}</div>`; })() : ''}
        <details style="margin:10px 0"><summary class="sub" style="cursor:pointer">Leerdoelen, herkomst en vergelijkbare opgaven</summary>
          <p class="sub">${esc(o.herkomst || '')}</p>
          <div class="dekking">${Object.entries(dk).map(([c, p]) => `<div><span>${esc((S.leerdoelen.get(c) || {}).omschrijving || c)}</span><b>${p}p</b></div>`).join('')}</div>
          ${(o.data.vergelijkbaar || []).length ? `<p class="sub">Vergelijkbaar: ${o.data.vergelijkbaar.slice(0, 5).map(v => `${esc(opgaveNaam(v.id))} (${komma(v.score.toFixed(2))})`).join(', ')}</p>` : ''}</details>
        <div class="examen">${r.html}</div>
        <details style="margin-top:14px"><summary style="cursor:pointer;color:var(--kl-blauw);font-weight:500">Antwoordmodel</summary><div class="examen">${r.antwoord}</div></details>`;
      doel.scrollTop = 0;
      if ($('[data-sluitd]', doel)) $('[data-sluitd]', doel).onclick = () => detailVenster && detailVenster.sluit();
      if ($('#in', doel)) $('#in', doel).onclick = () => voegToe(id);
      if ($('#uit', doel)) $('#uit', doel).onclick = () => haalUit(id);
    };
    const voegToe = async id => {
      const o = lijst.find(x => x.id === id), lijkt = lijktInToets(o);
      if (lijkt.length) { toast(`Deze opgave lijkt sterk op ${esc(lijkt.map(v => opgaveNaam(v.id)).join(', '))} in uw toets en is daarom niet toegevoegd.`); return toonDetail(id); }
      if (merk.has(id) && !await bevestig('Gemarkeerde opgave', `Deze opgave stond in ${markeringTekst(merk.get(id))}<br><br>Toch toevoegen?`, 'Toch toevoegen')) return;
      gekozen.push({ id, weggelaten: [] }); await bewaar(id);
    };
    const haalUit = async id => {
      const i = gekozen.findIndex(g => g.id === id), [oud] = gekozen.splice(i, 1); await bewaar(id);
      toast(`"${esc((lijst.find(x => x.id === id) || {}).titel || 'De opgave')}" is uit de toets gehaald.`, 'Ongedaan maken', () => { gekozen.splice(i, 0, oud); bewaar(id); });
    };
    const tekenStand = async () => {
      if (!toets) return;
      const vol = await volledige(bank, gekozen.map(g => g.id));
      const tl = telling(vol.map(o => ({ opgave: o, weggelaten: (gekozen.find(g => g.id === o.id) || { weggelaten: [] }).weggelaten })));
      const doel = metMatrijs ? matTotaal(toets.matrijs) : 0, n = $('#kiesStand');
      if (n) n.innerHTML = `<b>${nOpg(tl.opgaven)}</b> gekozen · <b>${tl.punten}</b>${doel ? ` van ${getal(doel)}` : ''} punten · ±${tl.minuten}${toets.duur ? ` van ${toets.duur}` : ''} minuten`;
    };
    const bewaar = async id => {
      const regels = gekozen.map(g => ({ ...g }));
      tekenResultaten(); if (actief === id && (!smal() || (detailVenster && detailVenster.el.isConnected))) toonDetail(id);
      tekenStand().catch(fout);
      try { await inRij(async () => { await db.zetToetsOpgaven(toets.id, bank, regels); await db.bewaarToets(toets.id, { bijgewerkt_door: S.wie }); }); }
      catch (e) { fout(e); }
    };
    let zoekTimer;
    const zoek = () => {
      clearTimeout(zoekTimer);
      zoekTimer = setTimeout(async () => {
        const z = (f.zoek || '').trim();
        try { tekstTreffers = f.tekst && z.length >= 3 ? new Set(await db.zoekTekst(bank, z)) : null; } catch (e) { fout(e); }
        aantalTonen = 50; tekenBoom(); tekenResultaten();
      }, 250);
    };
    $('#f_zoek').oninput = e => { f.zoek = e.target.value; zoek(); };
    $('#f_tekst').onchange = e => { f.tekst = e.target.checked; zoek(); };
    ['leerjaar', 'label', 'soort', 'punten', 'sort'].forEach(k => $('#f_' + k).onchange = e => { f[k] = e.target.value; aantalTonen = 50; tekenBoom(); tekenResultaten(); });
    $('#f_wis').onclick = wisFilters;
    if ($('#f_matrijs')) $('#f_matrijs').onchange = e => { f.matrijs = e.target.checked; aantalTonen = 50; tekenBoom(); tekenResultaten(); };
    $('#toonFilters').onclick = e => { const open = $('#filterkolom').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', open); };
    tekenStand().catch(fout);
    tekenBoom(); tekenResultaten(); if (f.tekst && f.zoek) zoek();
  }

  // ---------- leerdoelen ----------
  async function schermLeerdoelen() {
    const el = kader({ titel: 'Leerdoelen en lesbrieven', sub: 'Per hoofdstuk de leerdoelen met het aantal opgaven. Klik op een aantal om die opgaven in de vraagbank te bekijken.' });
    el.innerHTML = '<p>Laden…</p>';
    const [lt, lp] = await Promise.all([bankLijst('toets'), bankLijst('proef')]);
    const tel = (lijst, c) => lijst.filter(o => o.leerdoelen.includes(c)).length;
    const telLb = (lijst, c) => lijst.filter(o => o.lesbrieven.includes(c)).length;
    const groepen = {};
    S.lesbrieven.forEach(l => { const k = `${l.vak} · ${(l.niveaus || []).join(' en ') || 'nog zonder opgaven'}`; (groepen[k] = groepen[k] || []).push(l); });
    if (!S.lesbrieven.length) { el.innerHTML = '<div class="leeg">Nog geen lesbrieven. Lees eerst de importbestanden in via Beheer.</div>'; return; }
    const naar = (bank, n, l, hf, ld) => n ? `<button class="tellink" data-bank="${bank}" data-lb="${esc(l.code)}" data-hf="${esc(hf || '')}" data-ld="${esc(ld || '')}" title="Bekijk in de ${bank === 'toets' ? 'toetsbank' : 'proefbank'}">${duizend(n)}</button>` : '<span class="nul">0</span>';
    el.innerHTML = `<input type="search" class="zoekveld" id="ldZoek" placeholder="Zoek een leerdoel of begrip (bijv. prijselasticiteit)" style="max-width:480px">
      <div id="ldLijst">${Object.entries(groepen).map(([g, lbs]) => `<h2 class="ldgroep blokkop">${esc(g.replace(/^./, c => c.toUpperCase()))}</h2>` + lbs.map(l => {
      const hfs = S.hoofdstukken.filter(h => h.lesbrief_code === l.code);
      return `<details class="paneel ldboek" style="margin-bottom:8px;padding:12px 18px"><summary style="cursor:pointer;display:flex;gap:10px;align-items:baseline"><b style="color:var(--kl-blauw)">${esc(l.titel)}</b> <span class="sub">${aantal(hfs.length, 'hoofdstuk', 'hoofdstukken')}</span><span class="sub ldtel">Toetsbank ${naar('toets', telLb(lt, l.code), l)} · Proefbank ${naar('proef', telLb(lp, l.code), l)}</span></summary>` +
        hfs.map(h => { const lds = [...S.leerdoelen.values()].filter(x => x.lesbrief_code === l.code && String(x.hoofdstuk) === String(h.nummer));
          return `<div class="ldhf"><h3 style="margin:16px 0 6px;font-size:14px;color:var(--kl-blauw)">Hoofdstuk ${esc(h.nummer)}</h3><table class="lijst"><tr><th>Leerdoel</th><th style="width:90px">Toetsbank</th><th style="width:90px">Proefbank</th></tr>${lds.map(x => `<tr class="ldrij" data-z="${esc((x.omschrijving + ' ' + (x.begrippen || []).join(' ')).toLowerCase())}"><td>${esc(x.omschrijving)}${x.begrippen ? `<div class="sub">${esc(x.begrippen.join(', '))}</div>` : ''}</td><td>${naar('toets', tel(lt, x.code), l, h.nummer, x.code)}</td><td>${naar('proef', tel(lp, x.code), l, h.nummer, x.code)}</td></tr>`).join('')}</table></div>`; }).join('') + '</details>';
    }).join('')).join('')}</div><p class="sub verborgen" id="ldGeen">Geen leerdoelen gevonden.</p>`;
    $$('.tellink', el).forEach(b => b.onclick = e => {
      e.preventDefault(); e.stopPropagation(); const l = S.lesbrieven.find(x => x.code === b.dataset.lb), d = b.dataset;
      S.filters[d.bank] = { vak: l.vak, niv: (l.niveaus || []).length === 1 ? l.niveaus[0] : '', lesbrief: l.code, hoofdstuk: d.hf ? `${l.code} H${d.hf}` : '', leerdoel: d.ld || '' };
      location.hash = '#/bank/' + d.bank;
    });
    $('#ldZoek').oninput = e => {
      const z = e.target.value.trim().toLowerCase(); let n = 0;
      $$('.ldrij', el).forEach(r => { const ok = !z || r.dataset.z.includes(z); r.classList.toggle('verborgen', !ok); if (ok) n++; });
      $$('.ldhf', el).forEach(h => h.classList.toggle('verborgen', !!z && !$$('.ldrij:not(.verborgen)', h).length));
      $$('.ldboek', el).forEach(d => { const heeft = $$('.ldrij:not(.verborgen)', d).length; d.classList.toggle('verborgen', !!z && !heeft); d.open = !!z && heeft > 0; });
      $$('.ldgroep', el).forEach(h => { let x = h.nextElementSibling, zicht = false; while (x && x.classList.contains('ldboek')) { if (!x.classList.contains('verborgen')) zicht = true; x = x.nextElementSibling; } h.classList.toggle('verborgen', !zicht); });
      $('#ldGeen').classList.toggle('verborgen', !z || n > 0);
    };
  }

  // ---------- beheer ----------
  async function schermBeheer() {
    const el = kader({ titel: 'Beheer', sub: 'Vraagbank bijwerken, instellingen en logboek' });
    const [lt, lp] = await Promise.all([bankLijst('toets'), bankLijst('proef')]);
    el.innerHTML = `<div class="paneel" style="margin-bottom:18px"><h2>Vraagbank bijwerken</h2>
      <div class="melding info">De vraagbank bevat <b>${duizend(lt.length)}</b> opgaven in de toetsbank en <b>${duizend(lp.length)}</b> in de proefbank.<span id="laatsteImport"></span></div>
      <p>Zijn er nieuwe of verbeterde importbestanden, kies dan de map <b>Claude outputs</b> of losse bestanden (JSON of zip). Bestaande opgaven worden bijgewerkt, niet verdubbeld. Opgaven die niet in de gekozen bestanden staan, blijven zoals ze zijn. Figuren die al in de database staan, worden overgeslagen.</p>
      <div class="knoppen"><label class="knop">${ik('folder')} Map kiezen…<input type="file" id="map" webkitdirectory multiple hidden></label>
      <label class="knop">${ik('files')} Bestanden kiezen…<input type="file" id="bestanden" accept=".json,.zip" multiple hidden></label></div>
      <div id="rapport" style="margin-top:14px"></div></div>
      <div class="paneel" style="margin-bottom:18px"><h2>Instellingen</h2>
      <p class="sub">Opgaven krijgen een overeenkomst tussen 0 (verschillend) en 1 (gelijk). Boven de eerste drempel heten ze "vrijwel gelijk", boven de tweede "lijkt sterk". De minuten per punt bepalen de geschatte tijd van een toets. Deze instellingen gelden voor de hele sectie.</p>
      <div class="raster"><label class="veld">Drempel "vrijwel gelijk"<input type="number" step="0.01" min="0" max="1" id="i_dubbel" value="${S.inst.drempel_dubbel}"></label>
      <label class="veld">Drempel "lijkt sterk"<input type="number" step="0.01" min="0" max="1" id="i_lijkt" value="${S.inst.drempel_lijkt}"></label>
      <label class="veld">Minuten per punt<input type="number" step="0.1" min="0.5" id="i_min" value="${S.inst.minuten_per_punt}"></label></div>
      <div class="knoppen" style="margin-top:14px"><button class="knop" id="i_bewaar">Instellingen opslaan</button></div></div>
      <div class="paneel" style="margin-bottom:18px"><h2>Sectiesjablonen voor de toetsmatrijs</h2><div id="sjablonen">Laden…</div>
        <p class="sub" style="margin-top:8px">Een sjabloon maakt u in een toets bij stap 2 (Matrijs) met "Opslaan als sectiesjabloon".</p></div>
      <div class="paneel"><h2>Logboek</h2><div id="log">Laden…</div></div>`;
    const tekenSjablonen = async () => {
      const lijst = await db.sjablonen();
      $('#sjablonen').innerHTML = lijst.length ? `<div class="regels">${lijst.map(x => `<div class="regel"><div class="hoofdtekst"><div class="titel">${esc(x.naam)}</div><div class="meta">${esc([x.vak, x.leerjaar, x.matrijs.rijen === 'leerdoel' ? 'per leerdoel' : 'per hoofdstuk', x.matrijs.invoer === 'procent' ? 'in procenten' : 'in punten', (x.matrijs.rijlijst || []).length + ' rijen', x.aangemaakt_door && 'door ' + x.aangemaakt_door].filter(Boolean).join(' · '))}</div></div>
        <button class="knop ikoon" data-hernoem="${x.id}" title="Hernoemen">${ik('edit')}</button><button class="knop ikoon gevaar" data-verwijder="${x.id}" title="Verwijderen">${ik('trash')}</button></div>`).join('')}</div>` : '<p class="sub">Nog geen sjablonen.</p>';
      $$('[data-hernoem]', $('#sjablonen')).forEach(b => b.onclick = async () => { const x = lijst.find(y => y.id === b.dataset.hernoem); const naam = await invoer('Sjabloon hernoemen', 'Nieuwe naam', x.naam); if (naam) { await db.hernoemSjabloon(x.id, naam); tekenSjablonen(); } });
      $$('[data-verwijder]', $('#sjablonen')).forEach(b => b.onclick = async () => { const x = lijst.find(y => y.id === b.dataset.verwijder); if (await bevestig('Sjabloon verwijderen', `Het sjabloon "${esc(x.naam)}" wordt verwijderd. Toetsen die het al gebruiken, houden hun eigen matrijs.`, 'Verwijderen', true)) { await db.verwijderSjabloon(x.id); tekenSjablonen(); } });
    };
    tekenSjablonen().catch(e => { $('#sjablonen').textContent = e.message; });
    const kies = async lijst => {
      const rap = $('#rapport'); rap.innerHTML = '<p>Bestanden lezen…</p>';
      try {
        const gelezen = await I.leesBestanden([...lijst], m => rap.innerHTML = `<p>${esc(m)}</p>`);
        const [ft, fp] = await Promise.all([db.figurenLijst('toets'), db.figurenLijst('proef')].map(p => p.catch(() => new Map())));
        const plan = I.analyseer(gelezen, { leerdoelen: S.leerdoelen, figuren: { toets: ft, proef: fp } });
        rap.innerHTML = `<table class="lijst" style="max-width:520px"><tr><td>Importbestanden</td><td>${gelezen.json.length}</td></tr><tr><td>Lesbrieven</td><td>${plan.lesbrieven.length}</td></tr><tr><td>Hoofdstukken</td><td>${plan.hoofdstukken.length}</td></tr><tr><td>Leerdoelen</td><td>${plan.leerdoelen.length}</td></tr>
          <tr><td>Opgaven toetsbank</td><td>${plan.opgaven.toets.size}</td></tr><tr><td>Opgaven proefbank</td><td>${plan.opgaven.proef.size}</td></tr><tr><td>Figuren</td><td>${duizend(plan.aantalFig)}${plan.aantalFig > plan.nodigFig.length ? ` <span class="sub">(${duizend(plan.nodigFig.length)} nieuw of gewijzigd)</span>` : ''}</td></tr></table>
          ${plan.waarschuwingen.map(w => `<div class="melding">${esc(w)}</div>`).join('')}
          ${plan.fouten.length ? `<div class="melding fout"><b>${plan.fouten.length} fouten; er wordt niets opgeslagen.</b><ul>${plan.fouten.slice(0, 50).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : `<div class="knoppen" style="margin-top:12px"><button class="knop hoofd" id="start">${ik('upload')} Importeren</button></div>`}
          <div id="vg" class="verborgen" style="margin-top:12px"><div class="voortgang"><div></div></div><p id="vgt" class="sub"></p></div>`;
        if ($('#start')) $('#start').onclick = async () => {
          $('#start').disabled = true; $('#vg').classList.remove('verborgen');
          try {
            await I.voerUit(plan, S.wie, (t, p) => { $('#vgt').textContent = t; $('.voortgang div').style.width = Math.round(p * 100) + '%'; });
            await laadBasis(); S.bank = { toets: null, proef: null }; S.volledig.clear();
            rap.insertAdjacentHTML('beforeend', '<div class="melding goed">De import is gelukt.</div>');
          } catch (e) { fout(e); $('#start').disabled = false; }
        };
      } catch (e) { fout(e); }
    };
    $('#map').onchange = e => kies(e.target.files);
    $('#bestanden').onchange = e => kies(e.target.files);
    $('#i_bewaar').onclick = async () => {
      try {
        const w = { drempel_dubbel: +$('#i_dubbel').value, drempel_lijkt: +$('#i_lijkt').value, minuten_per_punt: +$('#i_min').value };
        for (const [k, v] of Object.entries(w)) await db.zetInstelling(k, v);
        Object.assign(S.inst, w); toast('De instellingen zijn opgeslagen.');
      } catch (e) { fout(e); }
    };
    try {
      const [log, ts] = await Promise.all([db.logboek(), db.toetsen()]);
      const titel = new Map(ts.map(t => [t.id, t.titel]));
      const li = log.find(l => l.actie === 'import');
      if (li) $('#laatsteImport').textContent = ` Laatst bijgewerkt op ${datumTekst(li.op)}.`;
      const ACTIE = { import: 'Vraagbank bijgewerkt', export: 'Bestanden gedownload', definitief: 'Definitief gemaakt', 'status concept': 'Terug naar concept', 'status ter_beoordeling': 'Ter beoordeling aangeboden' };
      const SRT = { definitief: 'alle definitieve bestanden', pdfA: 'PDF printversie A', pdfB: 'PDF printversie B', combi: 'Word: toets en antwoordmodel', alles: 'alle losse Word-bestanden', toets: 'toets', bijlage: 'uitwerkbijlage', am: 'antwoordmodel', matrijs: 'toetsmatrijs' };
      const detail = l => { const d = l.details || {};
        if (l.actie === 'import') return `${duizend(d.toets)} toetsopgaven, ${duizend(d.proef)} proefopgaven, ${duizend(d.figuren)} figuren`;
        return [d.titel || titel.get(l.object), d.soort && (SRT[d.soort] || d.soort)].filter(Boolean).join(' · '); };
      const regel = l => `<tr><td>${new Date(l.op).toLocaleString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(l.wie || '')}</td><td>${esc(ACTIE[l.actie] || l.actie.replace(/^./, c => c.toUpperCase()))}</td><td class="sub">${esc(detail(l))}</td></tr>`;
      const teken = n => {
        $('#log').innerHTML = log.length ? `<div class="tabelscroll"><table class="lijst"><tr><th>Wanneer</th><th>Wie</th><th>Wat</th><th>Toelichting</th></tr>${log.slice(0, n).map(regel).join('')}</table></div>${log.length > n ? '<button class="knop klein" id="logMeer" style="margin-top:10px">Meer tonen</button>' : ''}` : '<p class="sub">Nog geen activiteiten.</p>';
        if ($('#logMeer')) $('#logMeer').onclick = () => teken(200);
      };
      teken(15);
    } catch (e) { $('#log').textContent = e.message; }
  }

  // ---------- start ----------
  async function start() {
    toonWie();
    try { await laadBasis(); }
    catch (e) { hoofd.innerHTML = `<div class="inhoud"><div class="melding fout"><b>Geen verbinding met de database.</b><br>${esc(e.message)}</div></div>`; return; }
    if (!S.wie) await vraagNaam();
    window.addEventListener('hashchange', route);
    window.addEventListener('beforeunload', e => { if (S.flush || S.bezig) { if (S.flush) S.flush(); e.preventDefault(); } });
    route();
  }
  start();
})();
