// Toetsenmaker – schermen en interactie (fase 1)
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
    filters: { toets: {}, proef: {} }, toonAantal: 60,
    mapKeuze: { toets: 'alle', proef: 'alle' }, weergave: localStorage.getItem('tm_weergave') || 'kaarten'
  };

  const BANKNAAM = { toets: 'Toets', proef: 'Proeftoets' };
  const FLAGTEKST = {
    figuur_ontbreekt: 'figuur ontbreekt', staat_in_adapt: 'staat in Adapt', antwoordmodel_gecorrigeerd: 'antwoordmodel gecorrigeerd',
    controle_gewenst: 'controle gewenst', puntentelling_aangepast: 'puntentelling aangepast', vraag_gereconstrueerd: 'vraag gereconstrueerd',
    toelichting: 'toelichting', dubbel: 'vrijwel gelijk aan andere opgave', lijkt_sterk: 'lijkt op andere opgave', nieuw: 'nieuw'
  };
  const WFLAGS = new Set(['figuur_ontbreekt', 'controle_gewenst', 'dubbel', 'lijkt_sterk']);
  const STATUS = { concept: 'Concept', ter_beoordeling: 'Ter beoordeling', klaar: 'Klaar', afgenomen: 'Afgenomen', vrijgegeven: 'Vrijgegeven', gearchiveerd: 'Gearchiveerd' };

  // ---------- hulpfuncties ----------
  function venster(html, opties = {}) {
    const a = document.createElement('div'); a.className = 'venster-achter';
    a.innerHTML = `<div class="venster" style="${opties.breed ? 'max-width:1100px' : ''}">${html}</div>`;
    document.body.appendChild(a);
    const sluit = () => a.remove();
    a.addEventListener('click', e => { if (e.target === a && !opties.vast) sluit(); });
    $$('[data-sluit]', a).forEach(b => b.onclick = sluit);
    return { el: a, sluit };
  }
  function bevestig(titel, tekst, knop = 'Doorgaan', gevaar = false) {
    return new Promise(res => {
      const v = venster(`<h2>${esc(titel)}</h2><p>${tekst}</p><div class="knoppen" style="justify-content:flex-end">
        <button class="knop" data-sluit>Annuleren</button><button class="knop hoofdknop ${gevaar ? 'gevaar' : ''}" id="ja">${esc(knop)}</button></div>`);
      $('[data-sluit]', v.el).onclick = () => { v.sluit(); res(false); };
      $('#ja', v.el).onclick = () => { v.sluit(); res(true); };
    });
  }
  function fout(e) { console.error(e); venster(`<h2>Er ging iets mis</h2><div class="melding fout">${esc(e.message || e)}</div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`); }
  const ldHoofdstuk = code => { const l = S.leerdoelen.get(code); return l && l.lesbrief_code && l.hoofdstuk ? `${l.lesbrief_code} H${l.hoofdstuk}` : null; };
  const lesbriefTitel = code => (S.lesbrieven.find(l => l.code === code) || {}).titel || code;
  const nu = () => new Date().toISOString();
  const schooljaarNu = () => { const d = new Date(), j = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return `${j}-${j + 1}`; };
  function datumTekst(s) { return s ? new Date(s).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }

  async function laadBasis() {
    const [inst, lb, hf, ld] = await Promise.all([db.instellingen(), db.lesbrieven(), db.hoofdstukken(), db.leerdoelen()]);
    Object.assign(S.inst, Object.fromEntries(Object.entries(inst).map(([k, v]) => [k, Number(v)])));
    S.lesbrieven = lb; S.hoofdstukken = hf; S.leerdoelen = new Map(ld.map(l => [l.code, l]));
  }
  async function bankLijst(bank, opnieuw = false) {
    if (!S.bank[bank] || opnieuw) {
      const rijen = await db.opgavenLijst(bank);
      rijen.forEach(r => { r.hoofdstukken = [...new Set(r.leerdoelen.map(ldHoofdstuk).filter(Boolean))]; r.lesbrieven = [...new Set(r.leerdoelen.map(c => (S.leerdoelen.get(c) || {}).lesbrief_code).filter(Boolean))]; });
      S.bank[bank] = rijen;
    }
    return S.bank[bank];
  }
  async function volledige(bank, ids) {
    const nodig = ids.filter(id => !S.volledig.has(bank + '|' + id));
    if (nodig.length) (await db.opgaven(bank, nodig)).forEach(o => S.volledig.set(bank + '|' + o.id, o));
    return ids.map(id => S.volledig.get(bank + '|' + id)).filter(Boolean);
  }
  function dekking(o) {
    const per = {};
    o.data.vragen.forEach(v => v.leerdoelen.forEach(c => { per[c] = (per[c] || 0) + v.punten; }));
    return per;
  }

  // ---------- naam ----------
  function vraagNaam() {
    return new Promise(res => {
      const v = venster(`<h2>Welkom bij de Toetsenmaker</h2><p>Vul eenmalig uw naam of afkorting in. Deze wordt gebruikt in het logboek (wie heeft wat gemaakt of bewerkt).</p>
        <label class="veld">Naam of afkorting<input id="naam" maxlength="40" autofocus></label>
        <div class="knoppen" style="margin-top:14px;justify-content:flex-end"><button class="knop hoofdknop" id="ok">Opslaan</button></div>`, { vast: true });
      const ok = () => { const n = $('#naam', v.el).value.trim(); if (!n) return; localStorage.setItem('tm_naam', n); S.wie = n; v.sluit(); toonWie(); res(); };
      $('#ok', v.el).onclick = ok; $('#naam', v.el).onkeydown = e => { if (e.key === 'Enter') ok(); };
    });
  }
  function toonWie() { $('#wie').innerHTML = S.wie ? `Ingelogd als <b>${esc(S.wie)}</b> · <a href="#" id="andere">wijzigen</a>` : ''; const a = $('#andere'); if (a) a.onclick = e => { e.preventDefault(); localStorage.removeItem('tm_naam'); vraagNaam(); }; }

  // ---------- router ----------
  async function route() {
    const [pad, query] = location.hash.replace(/^#\/?/, '').split('?');
    const q = new URLSearchParams(query || '');
    const delen = pad.split('/');
    $$('.zijbalk a').forEach(a => a.classList.toggle('actief', pad.startsWith(a.dataset.nav)));
    try {
      if (delen[0] === 'toetsen') await schermToetsen(delen[1] === 'proef' ? 'proef' : 'toets');
      else if (delen[0] === 'toets') await schermToets(delen[1]);
      else if (delen[0] === 'bank') await schermBank(delen[1] === 'proef' ? 'proef' : 'toets', q.get('kies'));
      else if (delen[0] === 'leerdoelen') await schermLeerdoelen();
      else if (delen[0] === 'archief') await schermArchief();
      else if (delen[0] === 'beheer') await schermBeheer();
      else location.hash = '#/toetsen/toets';
    } catch (e) { fout(e); }
  }
  function kader(bank, titel, knoppen = '') {
    hoofd.innerHTML = `${bank ? `<div class="bankbalk ${bank}"></div>` : ''}<div class="kop">${bank ? `<span class="label-bank ${bank}">${bank === 'toets' ? 'TOETS' : 'PROEFTOETS'}</span>` : ''}<h1>${titel}</h1>${knoppen}</div><div class="inhoud" id="inhoud"></div>`;
    return $('#inhoud');
  }

  // ---------- toetsoverzicht ----------
  async function schermToetsen(type) {
    const el = kader(type, type === 'toets' ? 'Toetsen' : 'Proeftoetsen',
      `<div class="knoppen"><button class="knop" id="wissel">${S.weergave === 'kaarten' ? 'Lijstweergave' : 'Kaartweergave'}</button><button class="knop hoofdknop" id="nieuw">＋ Nieuwe ${type === 'toets' ? 'toets' : 'proeftoets'}</button></div>`);
    const [alle, mappen] = await Promise.all([db.toetsen(), db.mappen()]);
    const toetsen = alle.filter(t => t.type === type && t.status !== 'gearchiveerd');
    $('#nieuw').onclick = () => nieuweToets(type);
    $('#wissel').onclick = () => { S.weergave = S.weergave === 'kaarten' ? 'lijst' : 'kaarten'; localStorage.setItem('tm_weergave', S.weergave); schermToetsen(type); };
    const f = S.filters['overzicht_' + type] || (S.filters['overzicht_' + type] = { zoek: '', status: '', schooljaar: '' });
    const jaren = [...new Set(toetsen.map(t => t.schooljaar).filter(Boolean))].sort().reverse();
    el.innerHTML = `<div class="overzicht"><div class="mappen paneel" id="mappen"></div><div>
      <div class="filters"><input type="search" id="zoek" placeholder="Zoek op titel…" value="${esc(f.zoek)}">
      <select id="status"><option value="">Alle statussen</option>${Object.entries(STATUS).filter(([k]) => k !== 'gearchiveerd').map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select id="jaar"><option value="">Alle schooljaren</option>${jaren.map(j => `<option ${f.schooljaar === j ? 'selected' : ''}>${j}</option>`).join('')}</select></div>
      <div id="lijst"></div></div></div>`;
    const tekenMappen = () => {
      const k = S.mapKeuze[type];
      const kind = (pid, diepte) => mappen.filter(m => (m.parent_id || null) === pid).map(m =>
        `<div class="map ${k === m.id ? 'actief' : ''}" data-map="${m.id}" style="padding-left:${10 + diepte * 14}px"><span>📁 ${esc(m.naam)}</span><span>${toetsen.filter(t => t.map_id === m.id).length}</span></div>${kind(m.id, diepte + 1)}`).join('');
      $('#mappen').innerHTML = `<div class="map ${k === 'alle' ? 'actief' : ''}" data-map="alle"><span>Alle</span><span>${toetsen.length}</span></div>
        <div class="map ${k === 'geen' ? 'actief' : ''}" data-map="geen"><span>Zonder map</span><span>${toetsen.filter(t => !t.map_id).length}</span></div>${kind(null, 0)}
        <div class="knoppen" style="margin-top:12px"><button class="knop klein" id="nieuweMap">＋ Map</button>${mappen.some(m => m.id === k) ? '<button class="knop klein" id="hernoem">Hernoemen</button><button class="knop klein gevaar" id="weg">Verwijderen</button>' : ''}</div>`;
      $$('[data-map]', $('#mappen')).forEach(d => d.onclick = () => { S.mapKeuze[type] = d.dataset.map; tekenMappen(); tekenLijst(); });
      $('#nieuweMap').onclick = async () => {
        const naam = prompt('Naam van de nieuwe map (bijv. 2026-2027, Economie, 5 vwo):'); if (!naam) return;
        await db.nieuweMap(naam.trim(), mappen.some(m => m.id === k) ? k : null); schermToetsen(type);
      };
      if ($('#hernoem')) $('#hernoem').onclick = async () => { const naam = prompt('Nieuwe naam:', mappen.find(m => m.id === k).naam); if (naam) { await db.hernoemMap(k, naam.trim()); schermToetsen(type); } };
      if ($('#weg')) $('#weg').onclick = async () => { if (await bevestig('Map verwijderen', 'De map en eventuele submappen worden verwijderd. De toetsen erin blijven bestaan (zonder map).', 'Verwijderen', true)) { await db.verwijderMap(k); S.mapKeuze[type] = 'alle'; schermToetsen(type); } };
    };
    const tekenLijst = () => {
      const k = S.mapKeuze[type];
      const z = f.zoek.toLowerCase();
      const lijst = toetsen.filter(t => (k === 'alle' || (k === 'geen' ? !t.map_id : t.map_id === k)) && (!f.status || t.status === f.status) && (!f.schooljaar || t.schooljaar === f.schooljaar) && (!z || t.titel.toLowerCase().includes(z)));
      const aantal = t => (t.toets_opgaven && t.toets_opgaven[0] && t.toets_opgaven[0].count) || 0;
      if (!lijst.length) { $('#lijst').innerHTML = `<div class="leeg">Nog geen ${type === 'toets' ? 'toetsen' : 'proeftoetsen'} in deze selectie. Klik op "＋ Nieuwe ${type === 'toets' ? 'toets' : 'proeftoets'}".</div>`; return; }
      $('#lijst').innerHTML = S.weergave === 'kaarten'
        ? `<div class="kaarten">${lijst.map(t => `<div class="kaart klik" data-id="${t.id}"><h3>${esc(t.titel)}</h3>
            <div class="sub">${esc([t.soort, t.vak, t.leerjaar || t.niveau, t.schooljaar, t.periode && 'periode ' + t.periode].filter(Boolean).join(' · '))}</div>
            <div>${aantal(t)} opgaven · versie ${esc(t.versie)}</div>
            <div class="labels"><span class="lbl status-${t.status}">${STATUS[t.status]}</span></div>
            <div class="sub" style="margin-top:8px">Laatst bewerkt door ${esc(t.bijgewerkt_door || t.aangemaakt_door || '–')} op ${datumTekst(t.bijgewerkt_op)}</div></div>`).join('')}</div>`
        : `<table class="lijst"><tr><th>Titel</th><th>Vak / niveau</th><th>Schooljaar</th><th>Opgaven</th><th>Status</th><th>Laatst bewerkt</th></tr>${lijst.map(t => `<tr class="klik" data-id="${t.id}"><td><b>${esc(t.titel)}</b><br><span class="sub">${esc(t.soort || '')}</span></td><td>${esc([t.vak, t.leerjaar || t.niveau].filter(Boolean).join(' · '))}</td><td>${esc(t.schooljaar || '')}</td><td>${aantal(t)}</td><td><span class="lbl status-${t.status}">${STATUS[t.status]}</span></td><td>${esc(t.bijgewerkt_door || '')}<br><span class="sub">${datumTekst(t.bijgewerkt_op)}</span></td></tr>`).join('')}</table>`;
      $$('[data-id]', $('#lijst')).forEach(d => d.onclick = () => { location.hash = '#/toets/' + d.dataset.id; });
    };
    $('#zoek').oninput = e => { f.zoek = e.target.value; tekenLijst(); };
    $('#status').onchange = e => { f.status = e.target.value; tekenLijst(); };
    $('#jaar').onchange = e => { f.schooljaar = e.target.value; tekenLijst(); };
    tekenMappen(); tekenLijst();
  }

  async function nieuweToets(type) {
    const v = venster(`<h2>Nieuwe ${type === 'toets' ? 'toets' : 'proeftoets'}</h2>
      <p class="sub">Een ${type === 'toets' ? 'toets bevat alleen opgaven uit de toetsbank' : 'proeftoets bevat alleen opgaven uit de proefbank'}. Dit kan later niet worden gewijzigd.</p>
      <div class="raster"><label class="veld">Titel<input id="t_titel" placeholder="bijv. SE 2 Markt en overheid"></label>
      <label class="veld">Soort<input id="t_soort" value="${type === 'toets' ? 'Schoolexamen' : 'Proeftoets'}"></label>
      <label class="veld">Vak<select id="t_vak"><option>economie</option><option>bedrijfseconomie</option></select></label>
      <label class="veld">Leerjaar<select id="t_leerjaar">${['havo 4', 'havo 5', 'vwo 4', 'vwo 5', 'vwo 6', 'klas 1', 'klas 2', 'klas 3'].map(x => `<option>${x}</option>`).join('')}</select></label>
      <label class="veld">Schooljaar<input id="t_jaar" value="${schooljaarNu()}"></label></div>
      <div class="knoppen" style="margin-top:16px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofdknop" id="maak">Aanmaken</button></div>`);
    $('#maak', v.el).onclick = async () => {
      const titel = $('#t_titel', v.el).value.trim(); if (!titel) { $('#t_titel', v.el).focus(); return; }
      const lj = $('#t_leerjaar', v.el).value;
      try {
        const t = await db.nieuweToets({ type, titel, soort: $('#t_soort', v.el).value, vak: $('#t_vak', v.el).value, leerjaar: lj, niveau: lj.split(' ')[0],
          schooljaar: $('#t_jaar', v.el).value, map_id: ['alle', 'geen'].includes(S.mapKeuze[type]) ? null : S.mapKeuze[type], aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
        await db.log(S.wie, 'toets aangemaakt', t.id, { titel });
        v.sluit(); location.hash = '#/toets/' + t.id;
      } catch (e) { fout(e); }
    };
  }

  // ---------- toetseditor ----------
  async function laadToetsItems(t) {
    const regels = await db.toetsOpgaven(t.id);
    const bank = t.type;
    const ids = regels.map(r => r.opgave_toets_id || r.opgave_proef_id).filter(Boolean);
    await volledige(bank, ids);
    return regels.map(r => {
      const id = r.opgave_toets_id || r.opgave_proef_id;
      const o = id ? S.volledig.get(bank + '|' + id) : null;
      const opgave = o || (r.snapshot ? { id: r.snapshot.id, titel: r.snapshot.titel, data: r.snapshot } : null);
      return opgave && { opgave, bank: (r.snapshot && r.snapshot.bank) || bank, weggelaten: r.weggelaten_vragen || [], archief: !o };
    }).filter(Boolean);
  }

  function telling(items) {
    let vragen = 0, punten = 0;
    items.forEach(it => it.opgave.data.vragen.forEach(v => { if (!it.weggelaten.includes(v.nr)) { vragen++; punten += v.punten; } }));
    return { opgaven: items.length, vragen, punten, minuten: Math.round(punten * (S.inst.minuten_per_punt || 2)) };
  }

  function conflicten(items) {
    const uit = [];
    const ids = new Set(items.map(i => i.opgave.id));
    items.forEach(it => (it.opgave.data.vergelijkbaar || []).forEach(v => {
      if (ids.has(v.id) && it.opgave.id < v.id && v.score >= S.inst.drempel_lijkt) uit.push(`${it.opgave.id} en ${v.id} lijken sterk op elkaar (${v.score.toFixed(2).replace('.', ',')}); neem er maar één op.`);
    }));
    return uit;
  }

  async function schermToets(id) {
    const t = await db.toets(id);
    const bank = t.type;
    const items = await laadToetsItems(t);
    const alleenLezen = ['afgenomen', 'vrijgegeven', 'gearchiveerd'].includes(t.status);
    const [mappen] = await Promise.all([db.mappen()]);
    const el = kader(bank, esc(t.titel), `<span class="opgeslagen" id="opgeslagen"></span><div class="knoppen">
      <button class="knop" id="voorbeeld">Voorbeeld</button><button class="knop" id="export">Download Word</button>
      ${!alleenLezen ? `<button class="knop hoofdknop" id="toevoegen">＋ Opgaven toevoegen</button>` : ''}</div>`);

    let bewaarTimer = null;
    const bewaarVelden = velden => {
      Object.assign(t, velden); clearTimeout(bewaarTimer);
      $('#opgeslagen').textContent = 'Opslaan…';
      bewaarTimer = setTimeout(async () => { try { await db.bewaarToets(t.id, { ...velden, bijgewerkt_door: S.wie }); $('#opgeslagen').textContent = 'Opgeslagen'; } catch (e) { fout(e); } }, 500);
    };
    const bewaarOpgaven = async () => {
      $('#opgeslagen').textContent = 'Opslaan…';
      try {
        await db.zetToetsOpgaven(t.id, bank, items.map(i => ({ id: i.opgave.id, weggelaten: i.weggelaten })));
        await db.bewaarToets(t.id, { bijgewerkt_door: S.wie }); $('#opgeslagen').textContent = 'Opgeslagen';
      } catch (e) { fout(e); }
    };

    const veld = (k, label, type = 'text', extra = '') => `<label class="veld">${label}<input data-veld="${k}" type="${type}" value="${esc(t[k] ?? '')}" ${alleenLezen ? 'disabled' : ''} ${extra}></label>`;
    const sel = (k, label, opties) => `<label class="veld">${label}<select data-veld="${k}" ${alleenLezen ? 'disabled' : ''}>${opties.map(o => `<option value="${esc(o[0])}" ${String(t[k] ?? '') === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
    el.innerHTML = `
      ${alleenLezen ? `<div class="melding">Deze toets is ${STATUS[t.status].toLowerCase()} (${datumTekst(t.afgenomen_op)}) en kan niet meer worden gewijzigd. U kunt hem wel downloaden${t.type === 'toets' && t.status === 'afgenomen' ? ' of opgaven vrijgeven voor de proefbank' : ''}.</div>` : ''}
      <details class="paneel" ${items.length ? '' : 'open'}><summary><b>Gegevens van de ${bank === 'toets' ? 'toets' : 'proeftoets'}</b> · ${esc([t.soort, t.vak, t.leerjaar, t.schooljaar].filter(Boolean).join(' · '))}</summary>
        <div class="raster" style="margin-top:12px">${veld('titel', 'Titel')}${veld('soort', 'Soort (voorblad)')}${sel('vak', 'Vak', [['economie', 'economie'], ['bedrijfseconomie', 'bedrijfseconomie']])}
        ${sel('leerjaar', 'Leerjaar', ['havo 4', 'havo 5', 'vwo 4', 'vwo 5', 'vwo 6', 'klas 1', 'klas 2', 'klas 3'].map(x => [x, x]))}${veld('schooljaar', 'Schooljaar')}${veld('periode', 'Periode')}
        ${veld('datum', 'Datum', 'date')}${veld('duur', 'Duur (minuten)', 'number', 'min="10" step="5"')}${sel('versie', 'Versie', [['A', 'A'], ['B', 'B']])}
        ${sel('taxonomie', 'Taxonomie in de toets', [['geen', 'geen'], ['RTTI', 'RTTI'], ['OBIT', 'OBIT']])}
        ${sel('map_id', 'Map', [['', '(geen map)'], ...mappen.map(m => [m.id, m.naam])])}
        ${sel('status', 'Status', Object.entries(STATUS).filter(([k]) => alleenLezen || ['concept', 'ter_beoordeling', 'klaar'].includes(k)))}</div></details>
      <div class="tellers" id="tellers"></div><div id="conflicten"></div>
      <div id="opgaven"></div>
      <div class="knoppen" style="margin-top:20px">
        ${!alleenLezen && items.length ? `<button class="knop" id="afgenomen">Markeer als afgenomen</button>` : ''}
        ${t.type === 'toets' && ['afgenomen', 'vrijgegeven'].includes(t.status) && items.some(i => !i.archief) ? `<button class="knop" id="vrijgeven">Vrijgeven naar proefbank</button>` : ''}
        <button class="knop" id="dupliceer">Dupliceren als nieuwe opzet</button>
        ${!alleenLezen ? `<button class="knop" id="archiveer">Archiveren</button><button class="knop gevaar" id="verwijder">Verwijderen</button>` : ''}
      </div>`;

    $$('[data-veld]', el).forEach(inp => inp.onchange = () => {
      let w = inp.value; const k = inp.dataset.veld;
      if (k === 'duur') w = w ? parseInt(w, 10) : null;
      if (k === 'map_id' || k === 'datum') w = w || null;
      const velden = { [k]: w }; if (k === 'leerjaar') velden.niveau = w.split(' ')[0];
      bewaarVelden(velden);
      if (k === 'titel') $('.kop h1').textContent = w;
    });

    const teken = () => {
      const tl = telling(items);
      const doelDuur = t.duur ? ` van ${t.duur}` : '';
      $('#tellers').innerHTML = `<div><b>${tl.opgaven}</b>opgaven</div><div><b>${tl.vragen}</b>vragen</div><div><b>${tl.punten}</b>punten</div><div><b>±${tl.minuten}</b>minuten${doelDuur}</div>`;
      const c = conflicten(items);
      $('#conflicten').innerHTML = c.map(x => `<div class="melding">${esc(x)}</div>`).join('') + (items.some(i => (i.opgave.flags || []).includes('figuur_ontbreekt')) ? '<div class="melding fout">Een of meer opgaven hebben nog een ontbrekende figuur; die worden in Word met "[ Figuur ontbreekt ]" weergegeven.</div>' : '');
      if (!items.length) { $('#opgaven').innerHTML = `<div class="leeg">Nog geen opgaven. Klik op "＋ Opgaven toevoegen" om opgaven uit de ${bank === 'toets' ? 'toetsbank' : 'proefbank'} te kiezen.</div>`; return; }
      let nr = 1;
      $('#opgaven').innerHTML = items.map((it, i) => {
        const d = it.opgave.data;
        const vr = d.vragen.map(v => { const aan = !it.weggelaten.includes(v.nr); const s = aan ? nr++ : null;
          return `<label title="${esc(v.tekst)}"><input type="checkbox" data-v="${i}|${v.nr}" ${aan ? 'checked' : ''} ${alleenLezen ? 'disabled' : ''}> ${aan ? 'vraag ' + s : '<s>vraag</s>'} · ${v.punten}p (${esc(v.rtti)})</label>`; }).join('');
        const pt = d.vragen.filter(v => !it.weggelaten.includes(v.nr)).reduce((s, v) => s + v.punten, 0);
        return `<div class="opg-regel"><div class="boven"><span class="lbl">${esc(it.opgave.id)}</span><span class="titel">Opgave ${i + 1} · ${esc(it.opgave.titel)}</span><span>${pt}p</span>
          ${it.archief ? '<span class="lbl">archief</span>' : ''}
          ${!alleenLezen ? `<button class="knop klein" data-op="${i}" title="Omhoog">↑</button><button class="knop klein" data-neer="${i}" title="Omlaag">↓</button><button class="knop klein" data-bekijk="${i}">Bekijken</button><button class="knop klein gevaar" data-weg="${i}">Verwijderen</button>` : `<button class="knop klein" data-bekijk="${i}">Bekijken</button>`}</div>
          <div class="vragen">${vr}</div></div>`;
      }).join('');
      $$('[data-v]').forEach(cb => cb.onchange = () => {
        const [i, n] = cb.dataset.v.split('|').map(Number); const it = items[i];
        if (!cb.checked) { if (it.opgave.data.vragen.length - it.weggelaten.length <= 2) { cb.checked = true; venster('<h2>Minimaal twee vragen</h2><p>Een opgave houdt altijd minimaal twee vragen en de bijbehorende context.</p><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>'); return; } it.weggelaten.push(n); }
        else it.weggelaten = it.weggelaten.filter(x => x !== n);
        teken(); bewaarOpgaven();
      });
      $$('[data-op]').forEach(b => b.onclick = () => { const i = +b.dataset.op; if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; teken(); bewaarOpgaven(); } });
      $$('[data-neer]').forEach(b => b.onclick = () => { const i = +b.dataset.neer; if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; teken(); bewaarOpgaven(); } });
      $$('[data-weg]').forEach(b => b.onclick = () => { items.splice(+b.dataset.weg, 1); teken(); bewaarOpgaven(); });
      $$('[data-bekijk]').forEach(b => b.onclick = () => { const it = items[+b.dataset.bekijk]; const r = R.opgave(it.opgave, { bank: it.bank, weggelaten: it.weggelaten, meta: true }); venster(`<div class="examen">${r.html}<div class="antwoordmodel"><b>Antwoordmodel</b>${r.antwoord}</div></div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`, { breed: true }); });
    };
    teken();

    if ($('#toevoegen')) $('#toevoegen').onclick = () => { location.hash = `#/bank/${bank}?kies=${t.id}`; };
    $('#voorbeeld').onclick = () => {
      const teller = { tabel: 0, figuur: 0 }; let nr = 1, bijl = '';
      const html = items.map((it, i) => { const r = R.opgave(it.opgave, { bank: it.bank, nrStart: nr, opgaveNr: i + 1, tax: t.taxonomie, weggelaten: it.weggelaten, teller, bijlageApart: true, antwoord: false }); nr = r.nrEind; bijl += r.bijlage; return r.html; }).join('');
      venster(`<div class="knoppen" style="justify-content:space-between"><h2 style="margin:0">${esc(t.titel)}</h2><button class="knop" data-sluit>Sluiten</button></div><div class="examen">${html || '<p>Nog geen opgaven.</p>'}${bijl ? `<h3 style="margin-top:30px">Uitwerkbijlage</h3>${bijl}` : ''}</div>`, { breed: true });
    };
    $('#export').onclick = () => exporteer(t, items);
    if ($('#afgenomen')) $('#afgenomen').onclick = async () => {
      const datum = t.datum || new Date().toISOString().slice(0, 10);
      if (!await bevestig('Markeer als afgenomen', `De ${bank === 'toets' ? 'toets' : 'proeftoets'} wordt vastgelegd als afgenomen op ${datumTekst(datum)}. Daarna kan hij niet meer worden gewijzigd (wel gedownload).${bank === 'toets' ? ' U kunt de opgaven daarna vrijgeven voor de proefbank.' : ''}`, 'Markeren als afgenomen')) return;
      try { await db.markeerAfgenomen(t.id, datum, S.wie); schermToets(t.id); } catch (e) { fout(e); }
    };
    if ($('#vrijgeven')) $('#vrijgeven').onclick = () => vrijgeven(t, items.filter(i => !i.archief));
    $('#dupliceer').onclick = async () => {
      try {
        const n = await db.nieuweToets({ type: t.type, titel: t.titel + ' (kopie)', soort: t.soort, vak: t.vak, niveau: t.niveau, leerjaar: t.leerjaar, schooljaar: t.schooljaar, periode: t.periode, duur: t.duur, versie: t.versie, taxonomie: t.taxonomie, map_id: t.map_id, aangemaakt_door: S.wie, bijgewerkt_door: S.wie });
        await db.zetToetsOpgaven(n.id, bank, items.filter(i => !i.archief).map(i => ({ id: i.opgave.id, weggelaten: i.weggelaten })));
        location.hash = '#/toets/' + n.id;
      } catch (e) { fout(e); }
    };
    if ($('#archiveer')) $('#archiveer').onclick = async () => { await db.bewaarToets(t.id, { status: 'gearchiveerd', bijgewerkt_door: S.wie }); location.hash = '#/toetsen/' + bank; };
    if ($('#verwijder')) $('#verwijder').onclick = async () => {
      if (!await bevestig('Toets verwijderen', 'De toets wordt definitief verwijderd. De opgaven blijven in de vraagbank staan.', 'Verwijderen', true)) return;
      try { await db.verwijderToets(t.id); await db.log(S.wie, 'toets verwijderd', t.id, { titel: t.titel }); location.hash = '#/toetsen/' + bank; } catch (e) { fout(e); }
    };
  }

  async function vrijgeven(t, items) {
    const v = venster(`<h2>Vrijgeven naar de proefbank</h2>
      <p>De gekozen opgaven worden <b>verplaatst</b> van de toetsbank naar de proefbank. Ze kunnen daarna <b>nooit meer</b> in een echte toets worden gebruikt. Deze toets blijft als archief bewaard.</p>
      ${items.map(i => `<label style="display:block;margin:4px 0"><input type="checkbox" value="${esc(i.opgave.id)}" checked> ${esc(i.opgave.id)} · ${esc(i.opgave.titel)}</label>`).join('')}
      <div class="knoppen" style="margin-top:14px;justify-content:flex-end"><button class="knop" data-sluit>Annuleren</button><button class="knop hoofdknop" id="ok">Vrijgeven</button></div>`);
    $('#ok', v.el).onclick = async () => {
      const ids = $$('input:checked', v.el).map(c => c.value); if (!ids.length) return;
      try {
        // figuren meenemen naar de opslag van de proefbank
        for (const it of items.filter(i => ids.includes(i.opgave.id))) {
          const d = it.opgave.data;
          const paden = [...(d.bronnen || []).map(b => b.afbeelding), ...d.vragen.flatMap(q => (q.antwoordmodel?.figuren || []).map(f => f.afbeelding))].filter(Boolean);
          for (const p of paden) await db.kopieerFiguur(TM_CONFIG.buckets.toets, R.figuurPad(p), TM_CONFIG.buckets.proef);
        }
        const n = await db.vrijgeven(t.id, ids, S.wie);
        S.bank.toets = S.bank.proef = null; ids.forEach(id => S.volledig.delete('toets|' + id));
        v.sluit(); venster(`<h2>Vrijgegeven</h2><div class="melding goed">${n} opgave(n) staan nu in de proefbank.</div><div class="knoppen"><button class="knop" data-sluit>Sluiten</button></div>`);
        schermToets(t.id);
      } catch (e) { fout(e); }
    };
  }

  async function exporteer(t, items) {
    const tl = telling(items);
    if (!items.length) { fout('De toets bevat nog geen opgaven.'); return; }
    const bijlage = items.some(it => (it.opgave.data.bronnen || []).some(b => b.uitwerkbijlage));
    const stof = [...new Set(items.flatMap(it => it.opgave.data.vragen.filter(v => !it.weggelaten.includes(v.nr)).flatMap(v => v.leerdoelen.map(ldHoofdstuk)).filter(Boolean)))];
    const perLesbrief = {}; stof.forEach(h => { const [lb, hf] = h.split(' '); (perLesbrief[lb] = perLesbrief[lb] || new Set()).add(hf); });
    const toetsstof = Object.entries(perLesbrief).map(([lb, h]) => `${lesbriefTitel(lb)} ${[...h].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })).join(', ')}`).join('; ');
    const v = venster(`<h2>Download Word</h2><p>De bestanden worden gemaakt in de examenopmaak. Figuren worden opgehaald uit de database; dit kan even duren.</p>
      <div class="knoppen"><button class="knop hoofdknop" data-x="toets">Toets</button>${bijlage ? '<button class="knop" data-x="bijlage">Uitwerkbijlage</button>' : ''}<button class="knop" data-x="am">Antwoordmodel</button><button class="knop" data-x="matrijs">Toetsmatrijs</button><button class="knop" data-x="alles">Alles</button></div>
      <p id="status" class="sub"></p><div class="knoppen" style="justify-content:flex-end"><button class="knop" data-sluit>Sluiten</button></div>`);
    const naam = s => `${t.type === 'proef' ? 'PROEFTOETS' : 'TOETS'} ${t.titel} versie ${t.versie || 'A'}${s ? ' - ' + s : ''}.docx`.replace(/[\\/:*?"<>|]/g, '-');
    $$('[data-x]', v.el).forEach(b => b.onclick = async () => {
      const w = b.dataset.x; $('#status', v.el).textContent = 'Bezig met maken…';
      try {
        const docs = await X.maakToets(t, items, { ...tl, bijlage, toetsstof });
        if (w === 'toets' || w === 'alles') await X.download(docs.toetsDoc, naam(''));
        if ((w === 'bijlage' || w === 'alles') && docs.bijlageDoc) await X.download(docs.bijlageDoc, naam('uitwerkbijlage'));
        if (w === 'am' || w === 'alles') await X.download(docs.amDoc, naam('antwoordmodel'));
        if (w === 'matrijs' || w === 'alles') {
          let nr = 1; const regels = [];
          items.forEach(it => it.opgave.data.vragen.forEach(q => { if (!it.weggelaten.includes(q.nr)) regels.push({ nr: nr++, punten: q.punten, leerdoelen: q.leerdoelen, hoofdstukken: [...new Set(q.leerdoelen.map(ldHoofdstuk).filter(Boolean))], rtti: q.rtti, obit: q.obit }); }));
          await X.download(X.maakMatrijs(t, regels, tl.punten), naam('toetsmatrijs'));
        }
        $('#status', v.el).textContent = 'Klaar. Controleer uw map Downloads.';
        db.log(S.wie, 'export', t.id, { soort: w });
      } catch (e) { fout(e); }
    });
  }

  // ---------- vraagbank ----------
  async function schermBank(bank, kiesToets) {
    let toets = null, gekozen = [];
    if (kiesToets) {
      toets = await db.toets(kiesToets);
      if (toets.type !== bank) { location.hash = `#/bank/${toets.type}?kies=${toets.id}`; return; }
      const regels = await db.toetsOpgaven(toets.id);
      gekozen = regels.map(r => ({ id: r.opgave_toets_id || r.opgave_proef_id, weggelaten: r.weggelaten_vragen || [] })).filter(r => r.id);
    }
    const el = kader(bank, `Vraagbank ${bank === 'toets' ? 'toets' : 'proef'}`, toets ? `<a class="knop hoofdknop" href="#/toets/${toets.id}">Klaar – terug naar de toets</a>` : '');
    el.innerHTML = '<p>Vraagbank laden…</p>';
    const lijst = await bankLijst(bank);
    const f = S.filters[bank];
    const lesbr = S.lesbrieven.filter(l => lijst.some(o => o.lesbrieven.includes(l.code)));
    el.innerHTML = `${toets ? `<div class="melding">U kiest opgaven voor <b>${esc(toets.titel)}</b> (${toets.type === 'toets' ? 'toets' : 'proeftoets'}). Gekozen: <b id="nGekozen">${gekozen.length}</b> opgaven.</div>` : ''}
      <div class="filters">
        <input type="search" id="f_zoek" placeholder="Zoek op titel of code…" value="${esc(f.zoek || '')}">
        <select id="f_vak"><option value="">Alle vakken</option><option ${f.vak === 'economie' ? 'selected' : ''}>economie</option><option ${f.vak === 'bedrijfseconomie' ? 'selected' : ''}>bedrijfseconomie</option></select>
        <select id="f_leerjaar"><option value="">Alle leerjaren</option>${['havo 4', 'havo 5', 'vwo 4', 'vwo 5', 'vwo 6'].map(x => `<option ${f.leerjaar === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <select id="f_lesbrief"><option value="">Alle lesbrieven</option>${lesbr.map(l => `<option value="${l.code}" ${f.lesbrief === l.code ? 'selected' : ''}>${esc(l.titel)}</option>`).join('')}</select>
        <select id="f_hoofdstuk"></select>
        <select id="f_leerdoel" style="max-width:320px"></select>
        <select id="f_label"><option value="">Alle labels</option>${Object.entries(FLAGTEKST).map(([k, v]) => `<option value="${k}" ${f.label === k ? 'selected' : ''}>${v}</option>`).join('')}<option value="-figuur_ontbreekt" ${f.label === '-figuur_ontbreekt' ? 'selected' : ''}>zonder ontbrekende figuur</option></select>
        <button class="knop klein" id="f_tekst" title="Zoek de zoekterm ook in de context en de vraagteksten">Zoek in tekst</button>
        <button class="knop klein" id="f_wis">Filters wissen</button>
      </div>
      <div class="twee"><div><div class="sub" id="aantal"></div><div id="resultaten"></div></div><div class="paneel plak" id="detail"><div class="leeg">Klik op een opgave om hem in examenopmaak te bekijken.</div></div></div>`;

    const vulHoofdstukken = () => {
      const hf = S.hoofdstukken.filter(h => !f.lesbrief || h.lesbrief_code === f.lesbrief);
      $('#f_hoofdstuk').innerHTML = `<option value="">Alle hoofdstukken</option>${f.lesbrief ? hf.map(h => { const k = `${h.lesbrief_code} H${h.nummer}`; return `<option value="${k}" ${f.hoofdstuk === k ? 'selected' : ''}>H${esc(h.nummer)}${h.titel ? ' ' + esc(h.titel) : ''}</option>`; }).join('') : ''}`;
      $('#f_hoofdstuk').disabled = !f.lesbrief;
      const lds = [...S.leerdoelen.values()].filter(l => f.lesbrief && l.lesbrief_code === f.lesbrief && (!f.hoofdstuk || ldHoofdstuk(l.code) === f.hoofdstuk));
      $('#f_leerdoel').innerHTML = `<option value="">Alle leerdoelen</option>${lds.map(l => `<option value="${l.code}" ${f.leerdoel === l.code ? 'selected' : ''}>${esc(l.code)} ${esc(l.omschrijving.slice(0, 60))}</option>`).join('')}`;
      $('#f_leerdoel').disabled = !f.lesbrief;
    };
    let tekstTreffers = null;
    const gefilterd = () => {
      const z = (f.zoek || '').toLowerCase();
      return lijst.filter(o => (!f.vak || o.vak === f.vak) && (!f.leerjaar || o.niveau.includes(f.leerjaar)) &&
        (!f.lesbrief || o.lesbrieven.includes(f.lesbrief)) && (!f.hoofdstuk || o.hoofdstukken.includes(f.hoofdstuk)) &&
        (!f.leerdoel || o.leerdoelen.includes(f.leerdoel)) &&
        (!f.label || (f.label[0] === '-' ? !o.flags.includes(f.label.slice(1)) : o.flags.includes(f.label))) &&
        (tekstTreffers ? tekstTreffers.has(o.id) : (!z || o.titel.toLowerCase().includes(z) || o.id.toLowerCase().includes(z))));
    };
    let aantalTonen = S.toonAantal, actief = null;
    const tekenResultaten = () => {
      const r = gefilterd();
      $('#aantal').textContent = `${r.length} opgaven${tekstTreffers ? ' (gezocht in de tekst)' : ''}`;
      const gk = new Set(gekozen.map(g => g.id));
      $('#resultaten').innerHTML = r.length ? r.slice(0, aantalTonen).map(o => `<div class="kaart klik ${actief === o.id ? 'gekozen' : ''}" data-o="${esc(o.id)}" style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(o.titel)}</h3><span>${o.totaal_punten}p</span></div>
        <div class="sub">${esc(o.id)} · ${o.aantal_vragen} vragen · ${esc(o.niveau.join(', '))} · ${esc(o.hoofdstukken.join(', '))}</div>
        <div class="labels">${gk.has(o.id) ? '<span class="lbl" style="border-color:var(--accent);color:var(--accent)">✓ in de toets</span>' : ''}${o.flags.filter(x => x !== 'nieuw').map(x => `<span class="lbl ${WFLAGS.has(x) ? 'w' : ''}">${esc(FLAGTEKST[x] || x)}</span>`).join('')}</div></div>`).join('')
        + (r.length > aantalTonen ? `<button class="knop" id="meer">Meer tonen (${r.length - aantalTonen})</button>` : '') : '<div class="leeg">Geen opgaven gevonden met deze filters.</div>';
      $$('[data-o]').forEach(k => k.onclick = () => toonDetail(k.dataset.o));
      if ($('#meer')) $('#meer').onclick = () => { aantalTonen += 60; tekenResultaten(); };
    };
    const toonDetail = async id => {
      actief = id; $$('[data-o]').forEach(k => k.classList.toggle('gekozen', k.dataset.o === id));
      $('#detail').innerHTML = '<p>Laden…</p>';
      const [o] = await volledige(bank, [id]);
      const r = R.opgave(o, { bank, meta: true });
      const dk = dekking(o);
      const inToets = gekozen.some(g => g.id === id);
      const lijktOp = (o.data.vergelijkbaar || []).filter(v => v.score >= S.inst.drempel_lijkt && gekozen.some(g => g.id === v.id));
      $('#detail').innerHTML = `<div class="knoppen" style="justify-content:space-between;align-items:center">
          <span class="lbl">${esc(o.id)}</span>
          <span>${toets ? (inToets ? `<button class="knop" id="uit">Uit de toets halen</button>` : `<button class="knop hoofdknop" id="in" ${lijktOp.length ? 'disabled' : ''}>＋ Aan toets toevoegen</button>`) : ''}</span></div>
        ${lijktOp.length ? `<div class="melding">Deze opgave lijkt sterk op ${lijktOp.map(v => esc(v.id)).join(', ')}, die al in de toets staat. Twee zulke opgaven komen niet samen in één toets.</div>` : ''}
        <p class="sub">${esc(o.herkomst || '')}</p>
        <div class="dekking"><b>Leerdoelen</b>${Object.entries(dk).map(([c, p]) => `<div><span>${esc(c)} ${esc((S.leerdoelen.get(c) || {}).omschrijving || '')}</span><b>${p}p</b></div>`).join('')}</div>
        ${(o.data.vergelijkbaar || []).length ? `<p class="sub">Vergelijkbaar: ${o.data.vergelijkbaar.slice(0, 5).map(v => `${esc(v.id)} (${v.score.toFixed(2).replace('.', ',')})`).join(', ')}</p>` : ''}
        <div class="examen">${r.html}</div>
        <details style="margin-top:14px"><summary><b>Antwoordmodel</b></summary><div class="examen">${r.antwoord}</div></details>`;
      if ($('#in')) $('#in').onclick = async () => { gekozen.push({ id, weggelaten: [] }); await bewaar(); toonDetail(id); };
      if ($('#uit')) $('#uit').onclick = async () => { gekozen = gekozen.filter(g => g.id !== id); await bewaar(); toonDetail(id); };
    };
    const bewaar = async () => {
      try { await db.zetToetsOpgaven(toets.id, bank, gekozen); await db.bewaarToets(toets.id, { bijgewerkt_door: S.wie }); $('#nGekozen').textContent = gekozen.length; tekenResultaten(); }
      catch (e) { fout(e); }
    };
    const zet = (k, w) => { f[k] = w; if (k === 'lesbrief') { f.hoofdstuk = ''; f.leerdoel = ''; } if (k === 'hoofdstuk') f.leerdoel = ''; aantalTonen = S.toonAantal; vulHoofdstukken(); tekenResultaten(); };
    $('#f_zoek').oninput = e => { tekstTreffers = null; zet('zoek', e.target.value); };
    ['vak', 'leerjaar', 'lesbrief', 'hoofdstuk', 'leerdoel', 'label'].forEach(k => $('#f_' + k).onchange = e => zet(k, e.target.value));
    $('#f_wis').onclick = () => { S.filters[bank] = {}; tekstTreffers = null; schermBank(bank, kiesToets); };
    $('#f_tekst').onclick = async () => {
      const z = (f.zoek || '').trim(); if (z.length < 3) { fout('Typ eerst minstens drie tekens in het zoekveld.'); return; }
      try { tekstTreffers = new Set(await db.zoekTekst(bank, z)); tekenResultaten(); } catch (e) { fout(e); }
    };
    vulHoofdstukken(); tekenResultaten();
  }

  // ---------- leerdoelen ----------
  async function schermLeerdoelen() {
    const el = kader(null, 'Leerdoelen en lesbrieven');
    el.innerHTML = '<p>Laden…</p>';
    const [lt, lp] = await Promise.all([bankLijst('toets'), bankLijst('proef')]);
    const tel = (lijst, c) => lijst.filter(o => o.leerdoelen.includes(c)).length;
    const groepen = {};
    S.lesbrieven.forEach(l => { const k = `${l.vak} · ${(l.niveaus || []).join('/') || 'overig'}`; (groepen[k] = groepen[k] || []).push(l); });
    el.innerHTML = `<p class="sub">Per lesbrief en hoofdstuk de leerdoelen, met het aantal opgaven in de toetsbank (T) en de proefbank (P). Een opgave hoort bij een hoofdstuk via de leerdoelen van haar vragen.</p>` +
      Object.entries(groepen).map(([g, lbs]) => `<h2 style="font-size:18px;margin-top:24px">${esc(g)}</h2>` + lbs.map(l => {
        const hfs = S.hoofdstukken.filter(h => h.lesbrief_code === l.code);
        return `<details class="paneel" style="margin-bottom:8px"><summary><b>${esc(l.titel)}</b> <span class="sub">(${esc(l.code)} · ${hfs.length} hoofdstukken)</span></summary>` +
          hfs.map(h => { const lds = [...S.leerdoelen.values()].filter(x => x.lesbrief_code === l.code && String(x.hoofdstuk) === String(h.nummer));
            return `<h4 style="margin:14px 0 6px">Hoofdstuk ${esc(h.nummer)}${h.titel ? ' · ' + esc(h.titel) : ''}</h4><table class="lijst"><tr><th>Code</th><th>Leerdoel</th><th>T</th><th>P</th></tr>${lds.map(x => `<tr><td>${esc(x.code)}</td><td>${esc(x.omschrijving)}${x.begrippen ? `<div class="sub">${esc(x.begrippen.join(', '))}</div>` : ''}</td><td>${tel(lt, x.code)}</td><td>${tel(lp, x.code)}</td></tr>`).join('')}</table>`; }).join('') + '</details>';
      }).join('')).join('');
    if (!S.lesbrieven.length) el.innerHTML = '<div class="leeg">Nog geen lesbrieven. Lees eerst de importbestanden in via Beheer.</div>';
  }

  // ---------- archief ----------
  async function schermArchief() {
    const el = kader(null, 'Archief');
    const t = (await db.toetsen()).filter(x => ['afgenomen', 'vrijgegeven', 'gearchiveerd'].includes(x.status));
    el.innerHTML = t.length ? `<table class="lijst"><tr><th>Type</th><th>Titel</th><th>Schooljaar</th><th>Afgenomen</th><th>Status</th></tr>${t.map(x => `<tr class="klik" data-id="${x.id}"><td><span class="label-bank ${x.type}">${x.type === 'toets' ? 'TOETS' : 'PROEF'}</span></td><td>${esc(x.titel)}</td><td>${esc(x.schooljaar || '')}</td><td>${datumTekst(x.afgenomen_op)}</td><td>${STATUS[x.status]}</td></tr>`).join('')}</table>` : '<div class="leeg">Het archief is leeg.</div>';
    $$('[data-id]', el).forEach(r => r.onclick = () => { location.hash = '#/toets/' + r.dataset.id; });
  }

  // ---------- beheer ----------
  async function schermBeheer() {
    const el = kader(null, 'Beheer');
    el.innerHTML = `<div class="paneel" style="margin-bottom:18px"><h2 style="margin-top:0;font-size:18px">Importbestanden inlezen</h2>
      <p>Kies de map <b>Claude outputs</b> (met de <code>*_import.json</code>-bestanden en de map <code>figuren</code>), of kies losse bestanden: JSON-bestanden en eventueel <code>figuren.zip</code>.
      Een tweede import van hetzelfde bestand werkt bestaande opgaven bij en maakt geen dubbele aan.</p>
      <div class="knoppen"><label class="knop hoofdknop">Map kiezen…<input type="file" id="map" webkitdirectory multiple hidden></label>
      <label class="knop">Bestanden kiezen…<input type="file" id="bestanden" accept=".json,.zip" multiple hidden></label></div>
      <div id="rapport" style="margin-top:14px"></div></div>
      <div class="paneel" style="margin-bottom:18px"><h2 style="margin-top:0;font-size:18px">Instellingen</h2>
      <div class="raster"><label class="veld">Drempel "vrijwel gelijk"<input type="number" step="0.01" min="0" max="1" id="i_dubbel" value="${S.inst.drempel_dubbel}"></label>
      <label class="veld">Drempel "lijkt sterk"<input type="number" step="0.01" min="0" max="1" id="i_lijkt" value="${S.inst.drempel_lijkt}"></label>
      <label class="veld">Minuten per punt<input type="number" step="0.1" min="0.5" id="i_min" value="${S.inst.minuten_per_punt}"></label></div>
      <div class="knoppen" style="margin-top:12px"><button class="knop" id="i_bewaar">Instellingen opslaan</button></div></div>
      <div class="paneel"><h2 style="margin-top:0;font-size:18px">Logboek</h2><div id="log">Laden…</div></div>`;
    const kies = async lijst => {
      const rap = $('#rapport'); rap.innerHTML = '<p>Bestanden lezen…</p>';
      try {
        const gelezen = await I.leesBestanden([...lijst], m => rap.innerHTML = `<p>${esc(m)}</p>`);
        const plan = I.analyseer(gelezen);
        rap.innerHTML = `<table class="lijst" style="max-width:600px"><tr><td>Importbestanden</td><td>${gelezen.json.length}</td></tr><tr><td>Lesbrieven</td><td>${plan.lesbrieven.length}</td></tr><tr><td>Hoofdstukken</td><td>${plan.hoofdstukken.length}</td></tr><tr><td>Leerdoelen</td><td>${plan.leerdoelen.length}</td></tr>
          <tr><td>Opgaven toetsbank</td><td>${plan.opgaven.toets.size}</td></tr><tr><td>Opgaven proefbank</td><td>${plan.opgaven.proef.size}</td></tr><tr><td>Figuren</td><td>${plan.nodigFig.length}</td></tr></table>
          ${plan.waarschuwingen.map(w => `<div class="melding">${esc(w)}</div>`).join('')}
          ${plan.fouten.length ? `<div class="melding fout"><b>${plan.fouten.length} fouten; er wordt niets opgeslagen.</b><ul>${plan.fouten.slice(0, 50).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : `<div class="knoppen"><button class="knop hoofdknop" id="start">Importeren</button></div>`}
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
