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
    filters: { toets: {}, proef: {} }, overzicht: { zoek: '', status: '', schooljaar: '' },
    mapKeuze: 'alle'
  };

  const LEERJAREN = ['havo 4', 'havo 5', 'vwo 4', 'vwo 5', 'vwo 6', 'klas 1', 'klas 2', 'klas 3'];
  const FLAGTEKST = {
    figuur_ontbreekt: 'figuur ontbreekt', staat_in_adapt: 'staat in Adapt', antwoordmodel_gecorrigeerd: 'antwoordmodel gecorrigeerd',
    controle_gewenst: 'controle gewenst', puntentelling_aangepast: 'puntentelling aangepast', vraag_gereconstrueerd: 'vraag gereconstrueerd',
    toelichting: 'toelichting', dubbel: 'vrijwel gelijk aan andere opgave', lijkt_sterk: 'lijkt op andere opgave', nieuw: 'nieuw'
  };
  const WFLAGS = new Set(['figuur_ontbreekt', 'controle_gewenst', 'dubbel', 'lijkt_sterk']);
  const STATUS = { concept: 'Concept', ter_beoordeling: 'Ter beoordeling', klaar: 'Klaar', afgenomen: 'Afgenomen', vrijgegeven: 'Vrijgegeven', gearchiveerd: 'Gearchiveerd' };
  const ARCHIEF = ['afgenomen', 'vrijgegeven', 'gearchiveerd'];
  const STANDAARD_HULPMIDDELEN = ['woordenboek Nederlands', 'niet-grafische rekenmachine'];
  const voorbladVan = t => ({ papier: 'lijntjespapier', hulpmiddelen: [...STANDAARD_HULPMIDDELEN], extra: '', ...(t.voorblad || {}) });
  const RTTI_KLEUR = { R: '#d0d9d6', T1: '#4b6d87', T2: '#e9a04e', I: '#39576e' };
  const ik = n => `<i class="ti ti-${n}" aria-hidden="true"></i>`;
  const banklabel = b => b === 'toets' ? `<span class="banklabel toets">${ik('lock')} Toets · toetsbank</span>` : `<span class="banklabel proef">${ik('pencil')} Proeftoets · proefbank</span>`;

  // ---------- hulpfuncties ----------
  function venster(html, opties = {}) {
    const a = document.createElement('div'); a.className = 'venster-achter';
    a.innerHTML = `<div class="venster" style="${opties.breed ? 'max-width:1000px' : ''}">${html}</div>`;
    document.body.appendChild(a);
    const sluit = () => a.remove();
    a.addEventListener('click', e => { if (e.target === a && !opties.vast) sluit(); });
    $$('[data-sluit]', a).forEach(b => b.onclick = sluit);
    return { el: a, sluit };
  }
  function bevestig(titel, tekst, knop = 'Doorgaan', gevaar = false) {
    return new Promise(res => {
      const v = venster(`<h2>${esc(titel)}</h2><p>${tekst}</p><div class="knoppen" style="justify-content:flex-end">
        <button class="knop" data-sluit>Annuleren</button><button class="knop ${gevaar ? 'gevaar' : 'hoofd'}" id="ja">${esc(knop)}</button></div>`);
      $('[data-sluit]', v.el).onclick = () => { v.sluit(); res(false); };
      $('#ja', v.el).onclick = () => { v.sluit(); res(true); };
    });
  }
  function invoer(titel, label, waarde = '') {
    return new Promise(res => {
      const v = venster(`<h2>${esc(titel)}</h2><label class="veld">${esc(label)}<input id="inv" value="${esc(waarde)}"></label>
        <div class="knoppen" style="justify-content:flex-end;margin-top:14px"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="ok">Opslaan</button></div>`);
      const ok = () => { const w = $('#inv', v.el).value.trim(); v.sluit(); res(w || null); };
      $('#ok', v.el).onclick = ok; $('#inv', v.el).onkeydown = e => { if (e.key === 'Enter') ok(); };
      $('[data-sluit]', v.el).onclick = () => { v.sluit(); res(null); };
      $('#inv', v.el).focus();
    });
  }
  function fout(e) { console.error(e); venster(`<h2>Er ging iets mis</h2><div class="melding fout">${esc(e.message || e)}</div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`); }
  const ldHoofdstuk = code => { const l = S.leerdoelen.get(code); return l && l.lesbrief_code && l.hoofdstuk ? `${l.lesbrief_code} H${l.hoofdstuk}` : null; };
  const lesbriefTitel = code => (S.lesbrieven.find(l => l.code === code) || {}).titel || code;
  const schooljaarNu = () => { const d = new Date(), j = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${j}-${j + 1}`; };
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
  function dekking(o) { const per = {}; o.data.vragen.forEach(v => v.leerdoelen.forEach(c => { per[c] = (per[c] || 0) + v.punten; })); return per; }

  // label met info-bolletje: bij "vrijwel gelijk" en "lijkt op" staat bij hoveren welke opgave(n) het zijn
  function labelHtml(o, x, bank) {
    const tekst = esc(FLAGTEKST[x] || x);
    if (x !== 'dubbel' && x !== 'lijkt_sterk') return `<span class="lbl ${WFLAGS.has(x) ? 'w' : ''}">${tekst}</span>`;
    const ondergrens = x === 'dubbel' ? S.inst.drempel_dubbel : S.inst.drempel_lijkt;
    const bovengrens = x === 'dubbel' ? 2 : S.inst.drempel_dubbel;
    let lijst = (o.vergelijkbaar || (o.data && o.data.vergelijkbaar) || []).filter(v => v.oordeel ? v.oordeel === x : v.score >= ondergrens && v.score < bovengrens);
    if (!lijst.length) lijst = (o.vergelijkbaar || (o.data && o.data.vergelijkbaar) || []).slice(0, 3);
    const naam = id => { for (const b of [bank, bank === 'toets' ? 'proef' : 'toets']) { const r = (S.bank[b] || []).find(y => y.id === id); if (r) return `${r.titel}${b !== bank ? ` (${b === 'toets' ? 'toetsbank' : 'proefbank'})` : ''}`; } return ''; };
    const tip = lijst.length ? `${x === 'dubbel' ? 'Vrijwel gelijk aan' : 'Lijkt op'}:<br>` + lijst.map(v => `${esc(v.id)}${naam(v.id) ? ' · ' + esc(naam(v.id)) : ''} (${komma(Number(v.score).toFixed(2))})`).join('<br>') : 'Geen gegevens over de vergelijkbare opgave.';
    return `<span class="lbl w">${tekst}<span class="info" tabindex="0" onclick="event.stopPropagation()">i<span class="tip">${tip}</span></span></span>`;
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
    const a = $('#avatar'); const d = S.wie.trim().split(/\s+/);
    a.textContent = S.wie ? (d.length > 1 ? d[0][0] + d[d.length - 1][0] : S.wie.slice(0, 2)).toUpperCase() : '?';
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
    try {
      if (d[0] === 'start' || !d[0]) await schermStart();
      else if (d[0] === 'toetsen') await schermToetsen(d[1] || 'toets');
      else if (d[0] === 'toets') await schermToets(d[1], +(q.get('stap') || 0));
      else if (d[0] === 'bank') await schermBank(d[1] === 'proef' ? 'proef' : 'toets', q.get('kies'));
      else if (d[0] === 'leerdoelen') await schermLeerdoelen();
      else if (d[0] === 'beheer') await schermBeheer();
      else location.hash = '#/start';
    } catch (e) { fout(e); }
  }
  function kader({ titel, sub = '', knoppen = '', tabs = '' }) {
    hoofd.innerHTML = `<div class="kopvlak"><div class="rij"><h1><span id="kopTitel">${titel}</span>${sub ? `<div class="sub" style="font-size:14px;font-weight:400;margin-top:4px">${sub}</div>` : ''}</h1>${knoppen}</div>${tabs ? `<div class="tabs">${tabs}</div>` : ''}</div><div class="inhoud" id="inhoud"></div>`;
    if (!tabs) $('.kopvlak .rij').style.paddingBottom = '18px';
    return $('#inhoud');
  }

  // ---------- start ----------
  async function schermStart() {
    const el = kader({ titel: `Goedendag${S.wie ? ', ' + esc(S.wie) : ''}`, sub: 'Toetsen en proeftoetsen samenstellen uit de vraagbank van de sectie',
      knoppen: `<div class="knoppen"><button class="knop" id="nProef">${ik('plus')} Nieuwe proeftoets</button><button class="knop hoofd" id="nToets">${ik('plus')} Nieuwe toets</button></div>` });
    $('#nToets').onclick = () => nieuweToets('toets'); $('#nProef').onclick = () => nieuweToets('proef');
    el.innerHTML = '<p>Laden…</p>';
    const [toetsen, lt, lp] = await Promise.all([db.toetsen(), bankLijst('toets'), bankLijst('proef')]);
    const recent = toetsen.filter(t => !ARCHIEF.includes(t.status)).slice(0, 6);
    el.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:22px;align-items:start">
      <div><h2 style="font-size:17px;font-weight:500;color:var(--kl-blauw);margin:0 0 12px">Laatst bewerkt</h2>
        ${recent.length ? `<div class="kaarten">${recent.map(kaartToets).join('')}</div>` : '<div class="leeg">Nog geen toetsen. Begin met "Nieuwe toets" of "Nieuwe proeftoets".</div>'}
        <p style="margin-top:14px"><a href="#/toetsen">Alle toetsen en proeftoetsen bekijken ${ik('arrow-right')}</a></p></div>
      <div class="paneel"><h2>Vraagbank</h2>
        <div class="regel" data-ga="#/bank/toets"><span class="banklabel toets">${ik('lock')} Toetsbank</span><span class="hoofdtekst"></span><b>${lt.length}</b></div>
        <div class="regel" data-ga="#/bank/proef"><span class="banklabel proef">${ik('pencil')} Proefbank</span><span class="hoofdtekst"></span><b>${lp.length}</b></div>
        <p class="sub" style="margin-top:12px">${S.lesbrieven.length} lesbrieven · ${S.leerdoelen.size} leerdoelen</p></div></div>`;
    $$('[data-ga]', el).forEach(r => r.onclick = () => { location.hash = r.dataset.ga; });
  }
  function kaartToets(t) {
    const n = (t.toets_opgaven && t.toets_opgaven[0] && t.toets_opgaven[0].count) || 0;
    return `<a class="kaart" href="#/toets/${t.id}"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center">${t.type === 'toets' ? `<span class="banklabel toets" style="font-size:11px;padding:2px 9px">${ik('lock')} Toets</span>` : `<span class="banklabel proef" style="font-size:11px;padding:1px 8px">${ik('pencil')} Proeftoets</span>`}<span class="status ${t.status}">${STATUS[t.status]}</span></div>
      <h3>${esc(t.titel)}</h3><div class="sub">${esc([t.vak, t.leerjaar, t.schooljaar].filter(Boolean).join(' · '))}</div>
      <div class="sub" style="margin-top:8px">${n} opgaven · bewerkt door ${esc(t.bijgewerkt_door || t.aangemaakt_door || '–')}, ${datumTekst(t.bijgewerkt_op)}</div></a>`;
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
      <select class="zoekveld" id="jaar" style="width:auto"><option value="">Alle schooljaren</option>${jaren.map(j => `<option ${f.schooljaar === j ? 'selected' : ''}>${j}</option>`).join('')}</select></div>
      <div id="lijst"></div></div></div>`;
    const tekenMappen = () => {
      const k = S.mapKeuze;
      const kind = (pid, diepte) => mappen.filter(m => (m.parent_id || null) === pid).map(m =>
        `<div class="map ${k === m.id ? 'actief' : ''}" data-map="${m.id}" style="padding-left:${10 + diepte * 14}px"><span>${ik('folder')} ${esc(m.naam)}</span><span>${toetsen.filter(t => t.map_id === m.id).length}</span></div>${kind(m.id, diepte + 1)}`).join('');
      $('#mappen').innerHTML = `<h2>Mappen</h2><div class="map ${k === 'alle' ? 'actief' : ''}" data-map="alle"><span>Alle</span><span>${toetsen.length}</span></div>
        <div class="map ${k === 'geen' ? 'actief' : ''}" data-map="geen"><span>Zonder map</span><span>${toetsen.filter(t => !t.map_id).length}</span></div>${kind(null, 0)}
        <div class="knoppen" style="margin-top:12px"><button class="knop klein" id="nieuweMap">${ik('folder-plus')} Map</button>${mappen.some(m => m.id === k) ? `<button class="knop ikoon" id="hernoem" title="Hernoemen">${ik('edit')}</button><button class="knop ikoon gevaar" id="weg" title="Verwijderen">${ik('trash')}</button>` : ''}</div>`;
      $$('[data-map]', $('#mappen')).forEach(d => d.onclick = () => { S.mapKeuze = d.dataset.map; tekenMappen(); tekenLijst(); });
      $('#nieuweMap').onclick = async () => { const naam = await invoer('Nieuwe map', 'Naam (bijvoorbeeld 2026-2027, 5 vwo of SE)'); if (naam) { await db.nieuweMap(naam, mappen.some(m => m.id === k) ? k : null); schermToetsen(tab); } };
      if ($('#hernoem')) $('#hernoem').onclick = async () => { const naam = await invoer('Map hernoemen', 'Nieuwe naam', mappen.find(m => m.id === k).naam); if (naam) { await db.hernoemMap(k, naam); schermToetsen(tab); } };
      if ($('#weg')) $('#weg').onclick = async () => { if (await bevestig('Map verwijderen', 'De map en eventuele submappen worden verwijderd. De toetsen erin blijven bestaan, zonder map.', 'Verwijderen', true)) { await db.verwijderMap(k); S.mapKeuze = 'alle'; schermToetsen(tab); } };
    };
    const tekenLijst = () => {
      const k = S.mapKeuze, z = f.zoek.toLowerCase();
      const lijst = toetsen.filter(t => (k === 'alle' || (k === 'geen' ? !t.map_id : t.map_id === k)) && (!f.status || tab === 'archief' || t.status === f.status) && (!f.schooljaar || t.schooljaar === f.schooljaar) && (!z || t.titel.toLowerCase().includes(z)));
      const n = t => (t.toets_opgaven && t.toets_opgaven[0] && t.toets_opgaven[0].count) || 0;
      $('#lijst').innerHTML = lijst.length ? `<div class="regels">${lijst.map(t => `<div class="regel" data-id="${t.id}">
          ${tab === 'archief' ? (t.type === 'toets' ? `<span class="banklabel toets" style="font-size:11px">${ik('lock')}</span>` : `<span class="banklabel proef" style="font-size:11px">${ik('pencil')}</span>`) : ''}
          <div class="hoofdtekst"><div class="titel">${esc(t.titel)}</div><div class="meta">${esc([t.soort, t.vak, t.leerjaar, t.schooljaar, t.periode && 'periode ' + t.periode].filter(Boolean).join(' · '))} · ${n(t)} opgaven</div></div>
          <span class="status ${t.status}">${STATUS[t.status]}${t.afgenomen_op ? ' ' + datumTekst(t.afgenomen_op) : ''}</span>
          <span class="sub" style="min-width:130px;text-align:right">${esc(t.bijgewerkt_door || '')}<br>${datumTekst(t.bijgewerkt_op)}</span></div>`).join('')}</div>`
        : `<div class="leeg">${tab === 'archief' ? 'Hier komen toetsen die zijn afgenomen of gearchiveerd.' : `Nog geen ${tab === 'toets' ? 'toetsen' : 'proeftoetsen'} in deze selectie.`}</div>`;
      $$('[data-id]', $('#lijst')).forEach(d => d.onclick = () => { location.hash = '#/toets/' + d.dataset.id; });
    };
    $('#zoek').oninput = e => { f.zoek = e.target.value; tekenLijst(); };
    if ($('#status')) $('#status').onchange = e => { f.status = e.target.value; tekenLijst(); };
    $('#jaar').onchange = e => { f.schooljaar = e.target.value; tekenLijst(); };
    tekenMappen(); tekenLijst();
  }

  async function nieuweToets(type) {
    const v = venster(`<h2>Nieuwe ${type === 'toets' ? 'toets' : 'proeftoets'}</h2><p>${banklabel(type)}</p>
      <p class="sub">Een ${type === 'toets' ? 'toets bevat alleen opgaven uit de toetsbank' : 'proeftoets bevat alleen opgaven uit de proefbank'}. Dit ligt vast en kan later niet worden gewijzigd.</p>
      <div class="raster"><label class="veld" style="grid-column:1/-1">Titel<input id="t_titel" placeholder="SE 2 Markt en overheid"></label>
      <label class="veld">Soort (voorblad)<input id="t_soort" value="${type === 'toets' ? 'Schoolexamen' : 'Proeftoets'}"></label>
      <label class="veld">Vak<select id="t_vak"><option>economie</option><option>bedrijfseconomie</option></select></label>
      <label class="veld">Leerjaar<select id="t_leerjaar">${LEERJAREN.map(x => `<option>${x}</option>`).join('')}</select></label>
      <label class="veld">Schooljaar<input id="t_jaar" value="${schooljaarNu()}"></label></div>
      <div class="knoppen" style="margin-top:18px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="maak">Aanmaken en opgaven kiezen</button></div>`);
    $('#t_titel', v.el).focus();
    $('#maak', v.el).onclick = async () => {
      const titel = $('#t_titel', v.el).value.trim(); if (!titel) { $('#t_titel', v.el).focus(); return; }
      const lj = $('#t_leerjaar', v.el).value;
      try {
        const t = await db.nieuweToets({ type, titel, soort: $('#t_soort', v.el).value, vak: $('#t_vak', v.el).value, leerjaar: lj, niveau: lj.split(' ')[0],
          schooljaar: $('#t_jaar', v.el).value, map_id: ['alle', 'geen'].includes(S.mapKeuze) ? null : S.mapKeuze, aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
        await db.log(S.wie, 'toets aangemaakt', t.id, { titel });
        S.filters[type] = { leerjaar: LEERJAREN.slice(0, 5).includes(lj) ? lj : '', vak: $('#t_vak', v.el).value, niv: LEERJAREN.slice(0, 5).includes(lj) ? lj.split(' ')[0] : '' };
        v.sluit(); location.hash = `#/bank/${type}?kies=${t.id}`;
      } catch (e) { fout(e); }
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
    let vragen = 0, punten = 0; const rtti = {}, stof = {};
    items.forEach(it => it.opgave.data.vragen.forEach(v => {
      if (it.weggelaten.includes(v.nr)) return;
      vragen++; punten += v.punten; rtti[v.rtti] = (rtti[v.rtti] || 0) + v.punten;
      const hfs = [...new Set(v.leerdoelen.map(ldHoofdstuk).filter(Boolean))];
      hfs.forEach(h => { stof[h] = (stof[h] || 0) + v.punten / hfs.length; });
    }));
    return { opgaven: items.length, vragen, punten, minuten: Math.round(punten * (S.inst.minuten_per_punt || 2)), rtti, stof };
  }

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
  const celStatus = (doel, nu) => doel === null ? (nu > 0 ? 'extra' : '') : Math.abs(nu - doel) <= 1 ? 'ok' : 'af';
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
    return `<table class="mtabel klein"><tr><th></th>${kols.map(k => `<th>${k === 'punten' ? 'p' : k}</th>`).join('')}</tr>${rijen.map(r => `<tr><td class="rijnaam" ${r.overig ? '' : `data-mrij="${esc(r.sleutel)}"`} title="${esc(r.label)}">${esc(r.label)}</td>${r.cellen.map(c => `<td class="${celStatus(c.doel, c.nu)}">${getal(c.nu)}${c.doel !== null ? `<span>/${getal(c.doel)}</span>` : ''}</td>`).join('')}</tr>`).join('')}</table>
      <p class="sub" style="font-size:12px;margin-top:6px">Gekozen / doel. Klik op een rij om passende opgaven te zoeken.</p>`;
  }
  function matGrootHtml(t, items) {
    const { kols, rijen } = matOverzicht(t, items);
    const som = (r, f) => r.cellen.reduce((a, c) => a + (f(c) || 0), 0);
    return `<table class="mtabel"><tr><th>${t.matrijs.rijen === 'leerdoel' ? 'Leerdoel' : 'Hoofdstuk'}</th>${kols.map(k => `<th>${k === 'punten' ? 'Punten' : k}</th>`).join('')}<th>Totaal</th></tr>
      ${rijen.map(r => `<tr><td>${esc(r.label)}</td>${r.cellen.map(c => `<td class="${celStatus(c.doel, c.nu)}">${getal(c.nu)}${c.doel !== null ? ` <span>/ ${getal(c.doel)}</span>` : ''}</td>`).join('')}<td><b>${getal(som(r, c => c.nu))}</b>${r.overig ? '' : ` <span>/ ${getal(som(r, c => c.doel))}</span>`}</td></tr>`).join('')}</table>`;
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

  async function waarschuwingen(t, items) {
    const uit = [];
    const ids = new Set(items.map(i => i.opgave.id));
    items.forEach(it => (it.opgave.data.vergelijkbaar || []).forEach(v => {
      if (ids.has(v.id) && it.opgave.id < v.id && v.score >= S.inst.drempel_lijkt) uit.push(`${it.opgave.id} en ${v.id} lijken sterk op elkaar (${komma(v.score.toFixed(2))}). Neem er maar één op.`);
    }));
    const afw = matAfwijkingen(t, items); if (afw) uit.push(`Matrijs: ${afw} ${afw === 1 ? 'cel wijkt' : 'cellen wijken'} meer dan 1 punt af van het doel.`);
    if (items.some(i => (i.opgave.flags || []).includes('figuur_ontbreekt'))) uit.push('Een of meer opgaven missen nog een figuur. In Word staat daar "[ Figuur ontbreekt ]".');
    if (t.type === 'toets' && t.leerjaar && items.length) {
      const proef = (await db.toetsen()).filter(x => x.type === 'proef' && x.leerjaar === t.leerjaar && x.schooljaar === t.schooljaar);
      if (proef.length) {
        const gebruikt = new Map();
        (await db.toetsOpgavenVan(proef.map(p => p.id))).forEach(r => { if (r.opgave_proef_id) gebruikt.set(r.opgave_proef_id, proef.find(p => p.id === r.toets_id).titel); });
        items.forEach(it => (it.opgave.data.vergelijkbaar || []).forEach(v => {
          if (gebruikt.has(v.id) && v.score >= S.inst.drempel_lijkt) uit.push(`${it.opgave.id} lijkt sterk op ${v.id} uit de proeftoets "${gebruikt.get(v.id)}" van dit leerjaar.`);
        }));
      }
    }
    return uit;
  }
  function samenvattingHtml(t, tl, meld, items) {
    const r = Object.entries(tl.rtti).sort();
    const stof = Object.entries(tl.stof).sort((a, b) => a[0].localeCompare(b[0], 'nl', { numeric: true }));
    return `<div class="paneel samenvatting plak"><h2>Samenvatting</h2>
      <div class="cijfers"><div class="cijfer"><span>Opgaven</span><b>${tl.opgaven}</b></div><div class="cijfer"><span>Vragen</span><b>${tl.vragen}</b></div>
      <div class="cijfer"><span>Punten</span><b>${tl.punten}</b></div><div class="cijfer"><span>Minuten (schatting)</span><b>±${tl.minuten}${t.duur ? `<span style="display:inline;font-size:13px"> / ${t.duur}</span>` : ''}</b></div></div>
      ${tl.punten ? `<h3>RTTI-verdeling</h3><div class="verdeling">${r.map(([k, p]) => `<div style="width:${100 * p / tl.punten}%;background:${RTTI_KLEUR[k] || '#999'}" title="${k}: ${p}p"></div>`).join('')}</div>
      <div class="legenda">${r.map(([k, p]) => `<span><i style="background:${RTTI_KLEUR[k] || '#999'}"></i>${k} ${Math.round(100 * p / tl.punten)}%</span>`).join('')}</div>
      <h3>Toetsstof (punten)</h3>${stof.map(([h, p]) => { const [lb, hf] = h.split(' '); return `<div class="stofregel"><span>${esc(lesbriefTitel(lb))} ${hf}</span><b>${Math.round(p)}</b></div>`; }).join('')}` : '<p class="sub">Nog geen opgaven gekozen.</p>'}
      ${t.matrijs && t.matrijs.aan ? `<h3>Matrijs</h3>${matKleinHtml(t, items)}` : ''}
      ${meld.map(m => `<div class="melding" style="font-size:13px">${esc(m)}</div>`).join('')}</div>`;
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
    const klaar = () => { $('#opgeslagen').innerHTML = `${ik('check')} Opgeslagen`; };
    const bewaarVelden = velden => {
      Object.assign(t, velden); clearTimeout(bewaarTimer); $('#opgeslagen').textContent = 'Opslaan…';
      bewaarTimer = setTimeout(async () => { try { await db.bewaarToets(t.id, { ...velden, bijgewerkt_door: S.wie }); klaar(); } catch (e) { fout(e); } }, 400);
    };
    const bewaarOpgaven = async () => {
      $('#opgeslagen').textContent = 'Opslaan…';
      try { await db.zetToetsOpgaven(t.id, bank, items.map(i => ({ id: i.opgave.id, weggelaten: i.weggelaten }))); await db.bewaarToets(t.id, { bijgewerkt_door: S.wie }); klaar(); }
      catch (e) { fout(e); }
    };

    el.innerHTML = `<div class="stappen">${stapNamen.map((n, i) => `<a href="#/toets/${t.id}?stap=${i + 1}" class="${stap === i + 1 ? 'actief' : ''}"><span class="nr">${i + 1}</span>${n}</a>`).join('')}</div>
      ${alleenLezen ? `<div class="melding info">Deze ${bank === 'toets' ? 'toets' : 'proeftoets'} is ${STATUS[t.status].toLowerCase()}${t.afgenomen_op ? ' op ' + datumTekst(t.afgenomen_op) : ''} en kan niet meer worden gewijzigd. Downloaden kan wel.</div>` : ''}
      <div class="indeling-editor"><div id="werk"></div><div id="samenvatting"></div></div>`;
    const werk = $('#werk');
    const tekenSamenvatting = async () => {
      $('#samenvatting').innerHTML = samenvattingHtml(t, telling(items), await waarschuwingen(t, items), items);
      $$('[data-mrij]', $('#samenvatting')).forEach(td => td.onclick = () => {
        if (alleenLezen) return;
        const k = td.dataset.mrij, hf = t.matrijs.rijen === 'leerdoel' ? ldHoofdstuk(k) : k;
        S.filters[bank] = { vak: t.vak, niv: t.niveau || '', lesbrief: (hf || '').split(' ')[0], hoofdstuk: hf || '', leerdoel: t.matrijs.rijen === 'leerdoel' ? k : '' };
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
        <label class="veld">Eindtijd<input type="time" id="vb_eind" value="${esc(vb.eindtijd || '')}" ${dis}></label>
        ${veld('weging', 'Wegingsfactor (optioneel)', 'text', 'placeholder="bijv. 3 of 15%" maxlength="20"')}
        ${sel('versie', 'Versie', [['A', 'A'], ['B', 'B']])}${sel('taxonomie', 'Taxonomie achter de punten', [['geen', 'geen'], ['RTTI', 'RTTI'], ['OBIT', 'OBIT']])}
        ${sel('map_id', 'Map', [['', '(geen map)'], ...mappen.map(m => [m.id, m.naam])])}
        ${sel('status', 'Status', Object.entries(STATUS).filter(([k]) => alleenLezen || ['concept', 'ter_beoordeling', 'klaar'].includes(k)))}</div>
        <h2 style="margin-top:22px">Hulpmiddelen en papier (voorblad)</h2>
        <div class="raster">
          <label class="veld">Papier<input id="vb_papier" value="${esc(vb.papier)}" placeholder="bijv. lijntjespapier" ${dis}></label>
          <div class="veld"><span style="font-size:13px;color:var(--tekst-2)">Toegestane hulpmiddelen</span>${[...new Set([...STANDAARD_HULPMIDDELEN, ...vb.hulpmiddelen])].map(h => `<label style="display:block;margin:4px 0;font-size:14px"><input type="checkbox" class="vb_hm" value="${esc(h)}" ${vb.hulpmiddelen.includes(h) ? 'checked' : ''} ${dis}> ${esc(h)}</label>`).join('')}</div>
          <label class="veld" style="grid-column:1/-1">Extra hulpmiddelen (optioneel)<textarea id="vb_extra" rows="2" placeholder="bijv. formulekaart, BINAS" ${dis}>${esc(vb.extra)}</textarea></label>
        </div>
        ${!alleenLezen ? `<div class="knoppen" style="margin-top:18px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=2">Verder: matrijs ${ik('arrow-right')}</a></div>` : ''}</div>`;
      const bewaarVoorblad = () => bewaarVelden({ voorblad: { papier: $('#vb_papier').value.trim(), hulpmiddelen: $$('.vb_hm:checked', werk).map(c => c.value), extra: $('#vb_extra').value.trim(), begintijd: $('#vb_begin').value, eindtijd: $('#vb_eind').value } });
      // eindtijd automatisch invullen uit begintijd + duur, zolang de docent hem niet zelf heeft ingevuld
      $('#vb_begin').onchange = () => {
        const b = $('#vb_begin').value, d = parseInt($('[data-veld="duur"]').value, 10);
        if (b && d && !$('#vb_eind').value) { const [u, m] = b.split(':').map(Number); const e = u * 60 + m + d; $('#vb_eind').value = `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; }
        bewaarVoorblad();
      };
      $('#vb_eind').onchange = bewaarVoorblad;
      $('#vb_papier').onchange = bewaarVoorblad; $('#vb_extra').onchange = bewaarVoorblad; $$('.vb_hm', werk).forEach(c => c.onchange = bewaarVoorblad);
      $$('[data-veld]', werk).forEach(inp => inp.onchange = () => {
        let w = inp.value; const k = inp.dataset.veld;
        if (k === 'duur') w = w ? parseInt(w, 10) : null;
        if (k === 'map_id' || k === 'datum' || k === 'weging') w = (w || '').trim() || null;
        const velden = { [k]: w }; if (k === 'leerjaar') velden.niveau = w.split(' ')[0];
        bewaarVelden(velden); if (k === 'titel') $('#kopTitel').textContent = w;
        if (k === 'duur' || k === 'leerjaar') tekenSamenvatting();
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
          <div style="overflow-x:auto;margin-top:14px"><table class="mtabel invoer"><tr><th>${m.rijen === 'leerdoel' ? 'Leerdoel' : 'Hoofdstuk'}</th>${kols.map(k => `<th>${k === 'punten' ? 'Punten' : k}</th>`).join('')}<th>Totaal</th><th></th></tr>
            ${(m.rijlijst || []).map(r => `<tr><td>${esc(rijLabel(r, m.rijen))}</td>${kols.map(k => { const d = doelPunten(m, r, k), nu = g.cel[r]?.[k] || 0; return `<td class="${celStatus(d, nu)}"><input type="number" min="0" step="1" data-cel="${esc(r)}|${k}" value="${m.cellen?.[r]?.[k] ?? ''}" ${dis}><span class="nu">nu ${getal(nu)}p${m.invoer === 'procent' && d !== null ? ` · doel ${getal(d)}p` : ''}</span></td>`; }).join('')}
              <td><b>${getal(nuRij(r))}</b> <span class="sub">/ ${getal(doelRij(r))}p</span></td><td>${!alleenLezen ? `<button class="knop ikoon gevaar" data-weg="${esc(r)}" title="Rij verwijderen">${ik('x')}</button>` : ''}</td></tr>`).join('')}
            <tr class="totaal"><td>Totaal</td>${kols.map(k => `<td><b>${getal(invoerSom(k))}${eenheid}</b></td>`).join('')}<td><b>${getal(kols.reduce((a, k) => a + invoerSom(k), 0))}${eenheid}</b>${m.invoer === 'procent' ? ` <span class="sub">(${getal(tot)}p)</span>` : ''}</td><td></td></tr>
          </table></div>
          ${!alleenLezen ? `<div class="knoppen" style="margin-top:12px"><select class="zoekveld" id="mRij" style="width:auto;max-width:420px"><option value="">${m.rijen === 'leerdoel' ? '+ Leerdoelen van een hoofdstuk toevoegen…' : '+ Hoofdstuk toevoegen…'}</option>
              ${keuze.map(gp => `<optgroup label="${esc(gp.lesbrief.titel)}">${gp.hoofdstukken.map(h => `<option value="${esc(h)}" ${m.rijen === 'hoofdstuk' && (m.rijlijst || []).includes(h) ? 'disabled' : ''}>${esc(gp.lesbrief.titel)} ${esc(h.split(' ')[1])}</option>`).join('')}</optgroup>`).join('')}</select></div>
            <div class="knoppen" style="margin-top:18px;justify-content:space-between;border-top:1px solid var(--lijn);padding-top:14px">
              <div class="knoppen"><button class="knop" id="mSjabloon">${ik('device-floppy')} Opslaan als sectiesjabloon</button><button class="knop stil" id="mUit">${ik('table-off')} Matrijs niet gebruiken</button></div>
              <a class="knop hoofd" href="#/toets/${t.id}?stap=3">Verder: opgaven ${ik('arrow-right')}</a></div>` : ''}</div>`;
        if (alleenLezen) return;
        const na = () => { bewaarM(); tekenM(); tekenSamenvatting(); };
        $$('[data-cel]', werk).forEach(inp => inp.onchange = () => {
          const [r, k] = inp.dataset.cel.split('|'); m.cellen = m.cellen || {}; m.cellen[r] = m.cellen[r] || {};
          if (inp.value === '') delete m.cellen[r][k]; else m.cellen[r][k] = Math.max(0, Number(inp.value));
          na();
        });
        $$('[data-weg]', werk).forEach(b => b.onclick = () => { m.rijlijst = m.rijlijst.filter(x => x !== b.dataset.weg); delete m.cellen?.[b.dataset.weg]; na(); });
        $('#mRij').onchange = e => {
          const h = e.target.value; if (!h) return;
          const nieuw = m.rijen === 'leerdoel' ? leerdoelenVan(h) : [h];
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
        $('#mSjabloon').onclick = async () => {
          const naam = await invoer('Opslaan als sectiesjabloon', 'Naam van het sjabloon (bijv. SE2 havo 5)', `${t.soort || 'Toets'} ${t.leerjaar || ''}`.trim());
          if (!naam) return;
          try { await db.nieuwSjabloon({ naam, vak: t.vak, leerjaar: t.leerjaar, matrijs: { rijen: m.rijen, invoer: m.invoer, totaal: m.totaal, rijlijst: m.rijlijst, cellen: m.cellen }, aangemaakt_door: S.wie }); venster(`<h2>Opgeslagen</h2><p>Het sjabloon "${esc(naam)}" is nu voor de hele sectie beschikbaar.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`); }
          catch (e) { fout(e); }
        };
      };
      await tekenM();
    }

    if (stap === 3) {
      const teken = () => {
        if (!items.length) werk.innerHTML = `<div class="leeg"><p>Nog geen opgaven in deze ${bank === 'toets' ? 'toets' : 'proeftoets'}.</p>${!alleenLezen ? `<button class="knop hoofd" id="kies">${ik('search')} Opgaven kiezen uit de ${bank === 'toets' ? 'toetsbank' : 'proefbank'}</button>` : ''}</div>`;
        else {
          let nr = 1;
          werk.innerHTML = `<div class="knoppen" style="justify-content:space-between;margin-bottom:10px"><span class="sub">${alleenLezen ? '' : 'Sleep een opgave om de volgorde te wijzigen. Haal een vinkje weg om een vraag over te slaan.'}</span>
            ${!alleenLezen ? `<button class="knop hoofd" id="kies">${ik('plus')} Opgaven kiezen</button>` : ''}</div>` +
            items.map((it, i) => {
              const d = it.opgave.data;
              const pt = d.vragen.filter(v => !it.weggelaten.includes(v.nr)).reduce((s, v) => s + v.punten, 0);
              const vr = d.vragen.map(v => { const aan = !it.weggelaten.includes(v.nr); const s = aan ? nr++ : null;
                return `<label title="${esc(v.tekst)}"><input type="checkbox" data-v="${i}|${v.nr}" ${aan ? 'checked' : ''} ${alleenLezen ? 'disabled' : ''}> ${aan ? 'vraag ' + s : '<s>overgeslagen</s>'} · ${v.punten}p ${esc(v.rtti)}</label>`; }).join('');
              return `<div class="opg-regel" data-i="${i}" ${alleenLezen ? '' : 'draggable="true"'}><div class="kop">${alleenLezen ? '' : `<span class="greep" title="Slepen">${ik('grip-vertical')}</span>`}<span class="nr">${i + 1}</span>
                <div style="flex:1;min-width:0"><div style="font-weight:500;color:var(--kl-blauw)">${esc(it.opgave.titel)}</div><div class="sub">${esc(it.opgave.id)}${it.archief ? ' · archief' : ''}</div></div>
                <b style="color:var(--kl-blauw)">${pt}p</b>
                <button class="knop ikoon" data-bekijk="${i}" title="Bekijken">${ik('eye')}</button>
                ${!alleenLezen ? `<button class="knop ikoon" data-op="${i}" title="Omhoog">${ik('chevron-up')}</button><button class="knop ikoon" data-neer="${i}" title="Omlaag">${ik('chevron-down')}</button><button class="knop ikoon gevaar" data-weg="${i}" title="Uit de toets halen">${ik('trash')}</button>` : ''}</div>
                <div class="vragen">${vr}</div></div>`;
            }).join('') + (!alleenLezen ? `<div class="knoppen" style="margin-top:16px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=4">Verder: controleren ${ik('arrow-right')}</a></div>` : '');
        }
        if ($('#kies')) $('#kies').onclick = () => { location.hash = `#/bank/${bank}?kies=${t.id}`; };
        $$('[data-v]', werk).forEach(cb => cb.onchange = () => {
          const [i, n] = cb.dataset.v.split('|').map(Number); const it = items[i];
          if (!cb.checked) { if (it.opgave.data.vragen.length - it.weggelaten.length <= 2) { cb.checked = true; venster('<h2>Minimaal twee vragen</h2><p>Een opgave houdt altijd minimaal twee vragen en de bijbehorende context.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>'); return; } it.weggelaten.push(n); }
          else it.weggelaten = it.weggelaten.filter(x => x !== n);
          na();
        });
        const verplaats = (van, naar) => { if (naar < 0 || naar >= items.length || van === naar) return; const [x] = items.splice(van, 1); items.splice(naar, 0, x); na(); };
        $$('[data-op]', werk).forEach(b => b.onclick = () => verplaats(+b.dataset.op, +b.dataset.op - 1));
        $$('[data-neer]', werk).forEach(b => b.onclick = () => verplaats(+b.dataset.neer, +b.dataset.neer + 1));
        $$('[data-weg]', werk).forEach(b => b.onclick = () => { items.splice(+b.dataset.weg, 1); na(); });
        $$('[data-bekijk]', werk).forEach(b => b.onclick = () => { const it = items[+b.dataset.bekijk]; const r = R.opgave(it.opgave, { bank: it.bank, weggelaten: it.weggelaten, meta: true }); venster(`<div class="knoppen" style="justify-content:flex-end"><button class="knop" data-sluit>Sluiten</button></div><div class="examen">${r.html}<h3 style="margin-top:22px">Antwoordmodel</h3>${r.antwoord}</div>`, { breed: true }); });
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
    }

    if (stap === 4) {
      const teller = { tabel: 0, figuur: 0 }; let nr = 1, bijl = '', am = '';
      const html = items.map((it, i) => { const r = R.opgave(it.opgave, { bank: it.bank, nrStart: nr, opgaveNr: i + 1, tax: t.taxonomie, weggelaten: it.weggelaten, teller, bijlageApart: true }); nr = r.nrEind; bijl += r.bijlage; am += r.antwoord; return r.html; }).join('');
      werk.innerHTML = items.length ? `${t.matrijs && t.matrijs.aan ? `<div class="paneel" style="margin-bottom:16px"><h2>Matrijs: gekozen / doel</h2><div style="overflow-x:auto">${matGrootHtml(t, items)}</div></div>` : ''}<div class="knoppen" style="margin-bottom:12px"><label><input type="checkbox" id="toonAm"> Antwoordmodel tonen</label></div>
        <div class="blad examen">${html}${bijl ? `<h3 style="margin-top:30px">Uitwerkbijlage</h3>${bijl}` : ''}<div id="am" class="verborgen"><h3 style="margin-top:30px;border-top:2px solid #000;padding-top:8px">Antwoordmodel</h3>${am}</div></div>
        ${!alleenLezen ? `<div class="knoppen" style="margin-top:16px;justify-content:flex-end"><a class="knop hoofd" href="#/toets/${t.id}?stap=5">Verder: downloaden ${ik('arrow-right')}</a></div>` : ''}`
        : '<div class="leeg">Kies eerst opgaven in stap 3.</div>';
      if ($('#toonAm')) $('#toonAm').onchange = e => $('#am').classList.toggle('verborgen', !e.target.checked);
    }

    if (stap === 5) {
      const bijlage = items.some(it => (it.opgave.data.bronnen || []).some(b => b.uitwerkbijlage));
      werk.innerHTML = `<div class="paneel"><h2>Downloaden als Word</h2><p class="sub">In de opmaak van het centraal examen. Figuren worden uit de database gehaald; dat duurt soms even.</p>
        <div class="knoppen"><button class="knop hoofd" data-x="alles">${ik('download')} Alles downloaden</button><button class="knop" data-x="toets">${ik('file-text')} Toets</button>${bijlage ? `<button class="knop" data-x="bijlage">${ik('file')} Uitwerkbijlage</button>` : ''}<button class="knop" data-x="am">${ik('checklist')} Antwoordmodel</button><button class="knop" data-x="matrijs">${ik('table')} Toetsmatrijs</button></div>
        <p id="xstatus" class="sub"></p></div>
        <div class="paneel" style="margin-top:16px"><h2>Afronden</h2>
        ${!alleenLezen ? `<p class="sub">Na de afname legt u de ${bank === 'toets' ? 'toets' : 'proeftoets'} vast. Daarna kan hij niet meer worden gewijzigd.${bank === 'toets' ? ' De opgaven kunt u daarna vrijgeven voor de proefbank.' : ''}</p>
          <div class="knoppen"><button class="knop" id="afgenomen" ${items.length ? '' : 'disabled'}>${ik('calendar-check')} Markeer als afgenomen</button></div>` : ''}
        ${bank === 'toets' && ['afgenomen', 'vrijgegeven'].includes(t.status) && items.some(i => !i.archief) ? `<div class="knoppen"><button class="knop" id="vrijgeven">${ik('arrow-forward-up')} Vrijgeven naar proefbank</button></div>` : ''}
        <div class="knoppen" style="margin-top:14px;border-top:1px solid var(--lijn);padding-top:14px"><button class="knop" id="dupliceer">${ik('copy')} Dupliceren</button>
        ${!alleenLezen ? `<button class="knop" id="archiveer">${ik('archive')} Archiveren</button><button class="knop gevaar" id="verwijder">${ik('trash')} Verwijderen</button>` : ''}</div></div>`;
      $$('[data-x]', werk).forEach(b => b.onclick = () => exporteer(t, items, b.dataset.x));
      if ($('#afgenomen')) $('#afgenomen').onclick = async () => {
        const datum = t.datum || new Date().toISOString().slice(0, 10);
        if (!await bevestig('Markeer als afgenomen', `De ${bank === 'toets' ? 'toets' : 'proeftoets'} wordt vastgelegd als afgenomen op ${datumTekst(datum)}. Daarna kan hij niet meer worden gewijzigd, wel gedownload.`, 'Markeren als afgenomen')) return;
        try { await db.markeerAfgenomen(t.id, datum, S.wie); schermToets(t.id, 5); } catch (e) { fout(e); }
      };
      if ($('#vrijgeven')) $('#vrijgeven').onclick = () => vrijgeven(t, items.filter(i => !i.archief));
      $('#dupliceer').onclick = async () => {
        try {
          const n = await db.nieuweToets({ type: t.type, titel: t.titel + ' (kopie)', soort: t.soort, vak: t.vak, niveau: t.niveau, leerjaar: t.leerjaar, schooljaar: t.schooljaar, periode: t.periode, duur: t.duur, weging: t.weging, voorblad: voorbladVan(t), matrijs: t.matrijs || null, versie: t.versie, taxonomie: t.taxonomie, map_id: t.map_id, aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
          await db.zetToetsOpgaven(n.id, bank, items.filter(i => !i.archief).map(i => ({ id: i.opgave.id, weggelaten: i.weggelaten })));
          location.hash = '#/toets/' + n.id + '?stap=1';
        } catch (e) { fout(e); }
      };
      if ($('#archiveer')) $('#archiveer').onclick = async () => { await db.bewaarToets(t.id, { status: 'gearchiveerd', bijgewerkt_door: S.wie }); location.hash = '#/toetsen/archief'; };
      if ($('#verwijder')) $('#verwijder').onclick = async () => {
        if (!await bevestig('Verwijderen', 'De toets wordt definitief verwijderd. De opgaven blijven in de vraagbank staan.', 'Verwijderen', true)) return;
        try { await db.verwijderToets(t.id); await db.log(S.wie, 'toets verwijderd', t.id, { titel: t.titel }); location.hash = '#/toetsen/' + bank; } catch (e) { fout(e); }
      };
    }
    tekenSamenvatting();
  }

  async function vrijgeven(t, items) {
    const v = venster(`<h2>Vrijgeven naar de proefbank</h2>
      <p>De gekozen opgaven worden <b>verplaatst</b> van de toetsbank naar de proefbank. Ze kunnen daarna <b>nooit meer</b> in een echte toets worden gebruikt. Deze toets blijft in het archief bewaard.</p>
      ${items.map(i => `<label style="display:block;margin:6px 0"><input type="checkbox" value="${esc(i.opgave.id)}" checked> ${esc(i.opgave.titel)} <span class="sub">${esc(i.opgave.id)}</span></label>`).join('')}
      <div class="knoppen" style="margin-top:16px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofd" id="ok">Vrijgeven</button></div>`);
    $('#ok', v.el).onclick = async () => {
      const ids = $$('input:checked', v.el).map(c => c.value); if (!ids.length) return;
      try {
        for (const it of items.filter(i => ids.includes(i.opgave.id))) {
          const d = it.opgave.data;
          const paden = [...(d.bronnen || []).map(b => b.afbeelding), ...d.vragen.flatMap(q => (q.antwoordmodel?.figuren || []).map(f => f.afbeelding))].filter(Boolean);
          for (const p of paden) await db.kopieerFiguur(TM_CONFIG.buckets.toets, R.figuurPad(p), TM_CONFIG.buckets.proef);
        }
        const n = await db.vrijgeven(t.id, ids, S.wie);
        S.bank.toets = S.bank.proef = null; ids.forEach(id => S.volledig.delete('toets|' + id));
        v.sluit(); venster(`<h2>Vrijgegeven</h2><div class="melding goed">${n} opgave(n) staan nu in de proefbank.</div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`);
        schermToets(t.id, 5);
      } catch (e) { fout(e); }
    };
  }

  async function exporteer(t, items, w) {
    const st = $('#xstatus');
    if (!items.length) { fout('De toets bevat nog geen opgaven.'); return; }
    const tl = telling(items);
    const bijlage = items.some(it => (it.opgave.data.bronnen || []).some(b => b.uitwerkbijlage));
    const perLesbrief = {}; Object.keys(tl.stof).forEach(h => { const [lb, hf] = h.split(' '); (perLesbrief[lb] = perLesbrief[lb] || new Set()).add(hf); });
    const toetsstof = Object.entries(perLesbrief).map(([lb, h]) => `${lesbriefTitel(lb)} ${[...h].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })).join(', ')}`).join('; ');
    const naam = s => `${t.type === 'proef' ? 'PROEFTOETS' : 'TOETS'} ${t.titel} versie ${t.versie || 'A'}${s ? ' - ' + s : ''}.docx`.replace(/[\\/:*?"<>|]/g, '-');
    st.textContent = 'Bezig met maken…';
    try {
      const bronnen = items.some(it => (it.opgave.data.bronnen || []).some(b => !b.uitwerkbijlage));
      const docs = await X.maakToets(t, items, { ...tl, bijlage, bronnen, toetsstof });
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
      sub: toets ? `${banklabel(bank)} &nbsp; <b id="nGekozen">${gekozen.length}</b> opgaven gekozen` : (bank === 'toets' ? 'Opgaven voor echte toetsen' : 'Opgaven voor proeftoetsen en oefenen'),
      knoppen: toets ? `<a class="knop hoofd" href="#/toets/${toets.id}?stap=3">${ik('check')} Klaar, terug naar de toets</a>` : '' });
    el.innerHTML = '<p>Vraagbank laden…</p>';
    const lijst = await bankLijst(bank);
    const f = S.filters[bank];
    el.innerHTML = `<div class="indeling-bank">
      <div class="paneel filterkolom plak"><div class="groep"><input type="search" class="zoekveld" id="f_zoek" placeholder="Zoek op titel of code" value="${esc(f.zoek || '')}">
        <label style="display:block;margin-top:6px;font-size:13px"><input type="checkbox" id="f_tekst" ${f.tekst ? 'checked' : ''}> ook in de opgavetekst zoeken</label></div>
        <div class="groep"><b>Boekjes</b><div class="boom" id="boom"></div></div>
        <div class="groep"><b>Leerjaar</b><select id="f_leerjaar"></select></div>
        <div class="groep"><b>Label</b><select id="f_label"><option value="">Alle opgaven</option>${Object.entries(FLAGTEKST).filter(([k]) => k !== 'nieuw').map(([k, v]) => `<option value="${k}" ${f.label === k ? 'selected' : ''}>${v}</option>`).join('')}<option value="-figuur_ontbreekt" ${f.label === '-figuur_ontbreekt' ? 'selected' : ''}>zonder ontbrekende figuur</option></select></div>
        <button class="knop klein" id="f_wis">${ik('filter-off')} Filters wissen</button></div>
      <div><div class="sub" id="aantal" style="margin-bottom:8px"></div><div id="resultaten"></div></div>
      <div class="paneel voorbeeld plak" id="detail"><div class="leeg" style="border:0">Klik op een opgave om hem in examenopmaak te bekijken.</div></div></div>`;

    let tekstTreffers = null, aantalTonen = 50, actief = null;
    const basisFilter = o => (!f.vak || o.vak === f.vak) && (!f.niv || o.niveau.some(x => x.startsWith(f.niv))) && (!f.leerjaar || o.niveau.includes(f.leerjaar));
    const gefilterd = () => {
      const z = (f.zoek || '').toLowerCase();
      return lijst.filter(o => basisFilter(o) && (!f.lesbrief || o.lesbrieven.includes(f.lesbrief)) && (!f.hoofdstuk || o.hoofdstukken.includes(f.hoofdstuk)) &&
        (!f.leerdoel || o.leerdoelen.includes(f.leerdoel)) &&
        (!f.label || (f.label[0] === '-' ? !o.flags.includes(f.label.slice(1)) : o.flags.includes(f.label))) &&
        (tekstTreffers ? tekstTreffers.has(o.id) : (!z || o.titel.toLowerCase().includes(z) || o.id.toLowerCase().includes(z))));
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
      `<div class="knoop d${diepte} ${open ? 'open' : ''} ${f[niveau] === waarde && NIVEAUS[niveau].every(k => !f[k]) ? 'actief' : ''}" data-niveau="${niveau}" data-waarde="${esc(waarde)}">${niveau === 'leerdoel' ? '' : `<span class="pijl">${ik('chevron-right')}</span>`}<span class="ldtekst">${extra}${tekst}</span><span class="aantal">${aantal}</span></div>`;
    const tekenBoom = () => {
      const opLeerjaar = lijst.filter(o => !f.leerjaar || o.niveau.includes(f.leerjaar));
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
      $('#boom').innerHTML = `<div class="knoop d0 ${!f.vak ? 'actief' : ''}" data-niveau="alles"><span class="ldtekst">Alle opgaven</span><span class="aantal">${opLeerjaar.length}</span></div>` + (html || '<p class="sub">Geen opgaven.</p>');
      $$('.knoop', $('#boom')).forEach(n => n.onclick = () => {
        if (n.dataset.niveau === 'alles') { ['vak', 'niv', 'lesbrief', 'hoofdstuk', 'leerdoel'].forEach(k => f[k] = ''); aantalTonen = 50; tekenBoom(); tekenResultaten(); }
        else kies(n.dataset.niveau, n.dataset.waarde);
      });
      const lj = $('#f_leerjaar');
      if (lj) lj.innerHTML = `<option value="">Alle leerjaren</option>` + LEERJAREN.slice(0, 5).filter(x => !f.niv || x.startsWith(f.niv)).map(x => `<option ${f.leerjaar === x ? 'selected' : ''}>${x}</option>`).join('');
    };
    const tekenResultaten = () => {
      const r = gefilterd();
      $('#aantal').textContent = `${r.length} opgaven${tekstTreffers ? ' (gezocht in de tekst)' : ''}`;
      const gk = new Set(gekozen.map(g => g.id));
      $('#resultaten').innerHTML = r.length ? `<div class="regels">${r.slice(0, aantalTonen).map(o => `<div class="regel ${actief === o.id ? 'gekozen' : ''}" data-o="${esc(o.id)}">
          <div class="hoofdtekst"><div class="titel">${esc(o.titel)}</div><div class="meta">${esc(o.id)} · ${o.aantal_vragen} vragen · ${esc(o.niveau.join(', '))} · ${esc(o.hoofdstukken.join(', '))}</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${gk.has(o.id) ? `<span class="lbl in">${ik('check')} in de toets</span>` : ''}${o.flags.filter(x => x !== 'nieuw' && x !== 'toelichting').map(x => labelHtml(o, x, bank)).join('')}</div></div>
          <span class="punten">${o.totaal_punten}p</span></div>`).join('')}</div>`
        + (r.length > aantalTonen ? `<div style="margin-top:10px"><button class="knop" id="meer">Meer tonen (nog ${r.length - aantalTonen})</button></div>` : '') : '<div class="leeg">Geen opgaven gevonden met deze filters.</div>';
      $$('[data-o]').forEach(k => k.onclick = () => toonDetail(k.dataset.o));
      if ($('#meer')) $('#meer').onclick = () => { aantalTonen += 50; tekenResultaten(); };
    };
    const toonDetail = async id => {
      actief = id; $$('[data-o]').forEach(k => k.classList.toggle('gekozen', k.dataset.o === id));
      $('#detail').innerHTML = '<p>Laden…</p>';
      const [o] = await volledige(bank, [id]);
      const r = R.opgave(o, { bank, meta: true });
      const dk = dekking(o);
      const inToets = gekozen.some(g => g.id === id);
      const lijktOp = (o.data.vergelijkbaar || []).filter(v => v.score >= S.inst.drempel_lijkt && gekozen.some(g => g.id === v.id));
      $('#detail').innerHTML = `<div class="knoppen" style="justify-content:space-between">
          <span style="display:flex;gap:4px;flex-wrap:wrap;align-items:center"><span class="lbl">${esc(o.id)} · ${o.totaal_punten}p</span>${(o.flags || []).filter(x => x !== 'nieuw' && x !== 'toelichting').map(x => labelHtml(o, x, bank)).join('')}</span>
          ${toets ? (inToets ? `<button class="knop" id="uit">${ik('minus')} Uit de toets halen</button>` : lijktOp.length ? '' : `<button class="knop hoofd" id="in">${ik('plus')} Toevoegen aan toets</button>`) : ''}</div>
        ${lijktOp.length ? `<div class="melding">Deze opgave lijkt sterk op ${lijktOp.map(v => esc(v.id)).join(', ')}, die al in de toets staat. Twee zulke opgaven komen niet samen in één toets.</div>` : ''}
        ${toets && toets.matrijs && toets.matrijs.aan ? (() => { const g = gerealiseerd(toets, [{ opgave: o, weggelaten: [] }], toets.matrijs); const delen = [...Object.entries(g.cel).flatMap(([r, ks]) => Object.entries(ks).map(([k, p]) => `${esc(rijLabel(r, toets.matrijs.rijen))}${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)), ...Object.entries(g.overig).map(([k, p]) => `buiten de matrijs${k === 'punten' ? '' : ' · ' + k}: ${getal(p)}p`)]; return `<div class="bijdrage"><b>Bijdrage aan de matrijs</b>${delen.map(x => `<div>${x}</div>`).join('')}</div>`; })() : ''}
        <details style="margin:10px 0"><summary class="sub" style="cursor:pointer">Leerdoelen, herkomst en vergelijkbare opgaven</summary>
          <p class="sub">${esc(o.herkomst || '')}</p>
          <div class="dekking">${Object.entries(dk).map(([c, p]) => `<div><span>${esc((S.leerdoelen.get(c) || {}).omschrijving || c)}</span><b>${p}p</b></div>`).join('')}</div>
          ${(o.data.vergelijkbaar || []).length ? `<p class="sub">Vergelijkbaar: ${o.data.vergelijkbaar.slice(0, 5).map(v => `${esc(v.id)} (${komma(v.score.toFixed(2))})`).join(', ')}</p>` : ''}</details>
        <div class="examen">${r.html}</div>
        <details style="margin-top:14px"><summary style="cursor:pointer;color:var(--kl-blauw);font-weight:500">Antwoordmodel</summary><div class="examen">${r.antwoord}</div></details>`;
      if ($('#in')) $('#in').onclick = async () => { gekozen.push({ id, weggelaten: [] }); await bewaar(); toonDetail(id); };
      if ($('#uit')) $('#uit').onclick = async () => { gekozen = gekozen.filter(g => g.id !== id); await bewaar(); toonDetail(id); };
    };
    const bewaar = async () => {
      try { await db.zetToetsOpgaven(toets.id, bank, gekozen); await db.bewaarToets(toets.id, { bijgewerkt_door: S.wie }); $('#nGekozen').textContent = gekozen.length; tekenResultaten(); }
      catch (e) { fout(e); }
    };
    let zoekTimer;
    const zoek = () => {
      clearTimeout(zoekTimer);
      zoekTimer = setTimeout(async () => {
        const z = (f.zoek || '').trim();
        try { tekstTreffers = f.tekst && z.length >= 3 ? new Set(await db.zoekTekst(bank, z)) : null; } catch (e) { fout(e); }
        aantalTonen = 50; tekenResultaten();
      }, 250);
    };
    $('#f_zoek').oninput = e => { f.zoek = e.target.value; zoek(); };
    $('#f_tekst').onchange = e => { f.tekst = e.target.checked; zoek(); };
    ['leerjaar', 'label'].forEach(k => $('#f_' + k).onchange = e => { f[k] = e.target.value; aantalTonen = 50; tekenBoom(); tekenResultaten(); });
    $('#f_wis').onclick = () => { S.filters[bank] = {}; schermBank(bank, kiesToets); };
    tekenBoom(); tekenResultaten(); if (f.tekst && f.zoek) zoek();
  }

  // ---------- leerdoelen ----------
  async function schermLeerdoelen() {
    const el = kader({ titel: 'Leerdoelen en lesbrieven', sub: 'Per hoofdstuk de leerdoelen, met het aantal opgaven in de toetsbank (T) en de proefbank (P)' });
    el.innerHTML = '<p>Laden…</p>';
    const [lt, lp] = await Promise.all([bankLijst('toets'), bankLijst('proef')]);
    const tel = (lijst, c) => lijst.filter(o => o.leerdoelen.includes(c)).length;
    const groepen = {};
    S.lesbrieven.forEach(l => { const k = `${l.vak} · ${(l.niveaus || []).join(' en ') || 'overig'}`; (groepen[k] = groepen[k] || []).push(l); });
    el.innerHTML = S.lesbrieven.length ? Object.entries(groepen).map(([g, lbs]) => `<h2 style="font-size:17px;font-weight:500;color:var(--kl-blauw);margin:22px 0 10px">${esc(g.replace(/^./, c => c.toUpperCase()))}</h2>` + lbs.map(l => {
      const hfs = S.hoofdstukken.filter(h => h.lesbrief_code === l.code);
      return `<details class="paneel" style="margin-bottom:8px;padding:12px 18px"><summary style="cursor:pointer"><b style="color:var(--kl-blauw)">${esc(l.titel)}</b> <span class="sub">${hfs.length} hoofdstukken</span></summary>` +
        hfs.map(h => { const lds = [...S.leerdoelen.values()].filter(x => x.lesbrief_code === l.code && String(x.hoofdstuk) === String(h.nummer));
          return `<h3 style="margin:16px 0 6px;font-size:14px;color:var(--kl-blauw)">Hoofdstuk ${esc(h.nummer)}</h3><table class="lijst"><tr><th>Leerdoel</th><th style="width:40px">T</th><th style="width:40px">P</th></tr>${lds.map(x => `<tr><td>${esc(x.omschrijving)}${x.begrippen ? `<div class="sub">${esc(x.begrippen.join(', '))}</div>` : ''}</td><td>${tel(lt, x.code)}</td><td>${tel(lp, x.code)}</td></tr>`).join('')}</table>`; }).join('') + '</details>';
    }).join('')).join('') : '<div class="leeg">Nog geen lesbrieven. Lees eerst de importbestanden in via Beheer.</div>';
  }

  // ---------- beheer ----------
  async function schermBeheer() {
    const el = kader({ titel: 'Beheer', sub: 'Vraagbank bijwerken, instellingen en logboek' });
    const [lt, lp] = await Promise.all([bankLijst('toets'), bankLijst('proef')]);
    el.innerHTML = `<div class="paneel" style="margin-bottom:18px"><h2>Vraagbank bijwerken</h2>
      <div class="melding info">De vraagbank bevat ${lt.length} opgaven in de toetsbank en ${lp.length} in de proefbank. Opnieuw importeren is alleen nodig bij nieuwe of verbeterde importbestanden; bestaande opgaven worden dan bijgewerkt, niet verdubbeld.</div>
      <p>Kies de map <b>Claude outputs</b> (met de <code>*_import.json</code>-bestanden en de map <code>figuren</code>), of kies losse JSON-bestanden en eventueel <code>figuren.zip</code>.</p>
      <div class="knoppen"><label class="knop">${ik('folder')} Map kiezen…<input type="file" id="map" webkitdirectory multiple hidden></label>
      <label class="knop">${ik('files')} Bestanden kiezen…<input type="file" id="bestanden" accept=".json,.zip" multiple hidden></label></div>
      <div id="rapport" style="margin-top:14px"></div></div>
      <div class="paneel" style="margin-bottom:18px"><h2>Instellingen</h2>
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
        const plan = I.analyseer(gelezen);
        rap.innerHTML = `<table class="lijst" style="max-width:520px"><tr><td>Importbestanden</td><td>${gelezen.json.length}</td></tr><tr><td>Lesbrieven</td><td>${plan.lesbrieven.length}</td></tr><tr><td>Hoofdstukken</td><td>${plan.hoofdstukken.length}</td></tr><tr><td>Leerdoelen</td><td>${plan.leerdoelen.length}</td></tr>
          <tr><td>Opgaven toetsbank</td><td>${plan.opgaven.toets.size}</td></tr><tr><td>Opgaven proefbank</td><td>${plan.opgaven.proef.size}</td></tr><tr><td>Figuren</td><td>${plan.nodigFig.length}</td></tr></table>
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
        Object.assign(S.inst, w); venster('<h2>Opgeslagen</h2><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>');
      } catch (e) { fout(e); }
    };
    try {
      const log = await db.logboek();
      $('#log').innerHTML = log.length ? `<table class="lijst"><tr><th>Wanneer</th><th>Wie</th><th>Actie</th><th>Details</th></tr>${log.map(l => `<tr><td>${new Date(l.op).toLocaleString('nl-NL')}</td><td>${esc(l.wie || '')}</td><td>${esc(l.actie)}</td><td class="sub">${esc(JSON.stringify(l.details || {}).slice(0, 120))}</td></tr>`).join('')}</table>` : '<p class="sub">Nog geen activiteiten.</p>';
    } catch (e) { $('#log').textContent = e.message; }
  }

  // ---------- start ----------
  async function start() {
    toonWie();
    try { await laadBasis(); }
    catch (e) { hoofd.innerHTML = `<div class="inhoud"><div class="melding fout"><b>Geen verbinding met de database.</b><br>${esc(e.message)}</div></div>`; return; }
    if (!S.wie) await vraagNaam();
    window.addEventListener('hashchange', route);
    route();
  }
  start();
})();
