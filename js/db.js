// Datalaag: alle communicatie met Supabase loopt via dit bestand.
(function () {
  const C = window.TM_CONFIG;
  const LIJST_KOLOMMEN = 'id,titel,herkomst,vak,lesbrief_code,niveau,flags,leerdoelen,totaal_punten,aantal_vragen,bijgewerkt_door,bijgewerkt_op,vergelijkbaar:data->vergelijkbaar';

  function maakSupabaseDb() {
    const sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { db: { schema: C.schema } });
    const tbl = bank => bank === 'proef' ? 'opgaven_proef' : 'opgaven_toets';
    const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

    async function alles(query, stap = 1000) {
      const uit = [];
      for (let van = 0; ; van += stap) {
        const deel = ok(await query().range(van, van + stap - 1));
        uit.push(...deel);
        if (deel.length < stap) return uit;
      }
    }

    return {
      echt: true,
      async instellingen() {
        const r = ok(await sb.from('instellingen').select('*'));
        return Object.fromEntries(r.map(x => [x.sleutel, x.waarde]));
      },
      async zetInstelling(sleutel, waarde) { ok(await sb.from('instellingen').upsert({ sleutel, waarde })); },
      lesbrieven: async () => ok(await sb.from('lesbrieven').select('*').order('volgorde').order('titel')),
      hoofdstukken: async () => alles(() => sb.from('hoofdstukken').select('*').order('lesbrief_code').order('volgorde')),
      leerdoelen: async () => alles(() => sb.from('leerdoelen').select('code,soort,omschrijving,lesbrief_code,hoofdstuk,begrippen').order('code')),
      opgavenLijst: async bank => alles(() => sb.from(tbl(bank)).select(LIJST_KOLOMMEN).order('id')),
      async opgaven(bank, ids) {
        if (!ids.length) return [];
        const uit = [];
        for (let i = 0; i < ids.length; i += 100)
          uit.push(...ok(await sb.from(tbl(bank)).select('*').in('id', ids.slice(i, i + 100))));
        return uit;
      },
      async zoekTekst(bank, tekst) {
        return ok(await sb.from(tbl(bank)).select('id').ilike('zoektekst', `%${tekst.toLowerCase()}%`).limit(1000)).map(r => r.id);
      },
      async upsert(tabel, rijen, onConflict) {
        for (let i = 0; i < rijen.length; i += 200)
          ok(await sb.from(tabel).upsert(rijen.slice(i, i + 200), onConflict ? { onConflict } : undefined));
      },
      upsertOpgaven(bank, rijen) { return this.upsert(tbl(bank), rijen); },
      async bewaarVersie(bank, opgave, wie) {
        ok(await sb.from('opgave_versies').insert({ bank, opgave_id: opgave.id, data: opgave, door: wie }));
      },
      toetsen: async () => ok(await sb.from('toetsen').select('*, toets_opgaven(count)').order('bijgewerkt_op', { ascending: false })),
      toets: async id => ok(await sb.from('toetsen').select('*').eq('id', id).single()),
      async toetsOpgavenVan(ids) { return ids.length ? ok(await sb.from('toets_opgaven').select('toets_id,opgave_toets_id,opgave_proef_id').in('toets_id', ids)) : []; },
      toetsOpgaven: async id => ok(await sb.from('toets_opgaven').select('*').eq('toets_id', id).order('volgorde')),
      async nieuweToets(t) { return ok(await sb.from('toetsen').insert(t).select().single()); },
      async bewaarToets(id, velden) { ok(await sb.from('toetsen').update({ ...velden, bijgewerkt_op: new Date().toISOString() }).eq('id', id)); },
      async verwijderToets(id) { ok(await sb.from('toetsen').delete().eq('id', id)); },
      async zetToetsOpgaven(toetsId, type, regels) {
        ok(await sb.from('toets_opgaven').delete().eq('toets_id', toetsId));
        if (!regels.length) return;
        ok(await sb.from('toets_opgaven').insert(regels.map((r, i) => ({
          toets_id: toetsId, volgorde: i,
          [type === 'toets' ? 'opgave_toets_id' : 'opgave_proef_id']: r.id,
          weggelaten_vragen: r.weggelaten || []
        }))));
      },
      async markeerAfgenomen(id, datum, wie) { ok(await sb.rpc('markeer_afgenomen', { p_toets: id, p_datum: datum, p_wie: wie })); },
      async vrijgeven(id, opgaven, wie) { return ok(await sb.rpc('vrijgeven', { p_toets: id, p_opgaven: opgaven, p_wie: wie })); },
      async vergelijk(tekst, bank, min) { return ok(await sb.rpc('vergelijk', { p_tekst: tekst, p_bank: bank, p_min: min })); },
      sjablonen: async () => ok(await sb.from('matrijs_sjablonen').select('*').order('naam')),
      async nieuwSjabloon(r) { return ok(await sb.from('matrijs_sjablonen').insert(r).select().single()); },
      async hernoemSjabloon(id, naam) { ok(await sb.from('matrijs_sjablonen').update({ naam }).eq('id', id)); },
      async verwijderSjabloon(id) { ok(await sb.from('matrijs_sjablonen').delete().eq('id', id)); },
      mappen: async () => ok(await sb.from('mappen').select('*').order('naam')),
      async nieuweMap(naam, parent_id) { return ok(await sb.from('mappen').insert({ naam, parent_id }).select().single()); },
      async hernoemMap(id, naam) { ok(await sb.from('mappen').update({ naam }).eq('id', id)); },
      async verwijderMap(id) { ok(await sb.from('mappen').delete().eq('id', id)); },
      async log(wie, actie, object, details) { await sb.from('logboek').insert({ wie, actie, object, details }); },
      logboek: async () => ok(await sb.from('logboek').select('*').order('op', { ascending: false }).limit(200)),
      // figuren die al in de opslag staan: pad → grootte in bytes
      async figurenLijst(bank) {
        const bucket = sb.storage.from(C.buckets[bank]), uit = new Map();
        const lees = async map => {
          const sub = [];
          for (let offset = 0; ; offset += 1000) {
            const deel = ok(await bucket.list(map, { limit: 1000, offset }));
            deel.forEach(x => { const pad = map ? `${map}/${x.name}` : x.name; if (x.id) uit.set(pad, x.metadata ? x.metadata.size : null); else sub.push(pad); });
            if (deel.length < 1000) break;
          }
          await Promise.all(sub.map(lees));
        };
        await lees('');
        return uit;
      },
      async uploadFiguur(bucket, pad, bestand) {
        ok(await sb.storage.from(bucket).upload(pad, bestand, { upsert: true, contentType: 'image/png', cacheControl: '86400' }));
      },
      async kopieerFiguur(vanBucket, pad, naarBucket) {
        const { error } = await sb.storage.from(vanBucket).copy(pad, pad, { destinationBucket: naarBucket });
        if (error && !/exist/i.test(error.message)) throw new Error(error.message);
      },
      figuurUrl: (bucket, pad) => sb.storage.from(bucket).getPublicUrl(pad).data.publicUrl
    };
  }

  window.TM_DB = window.TM_DB_MOCK ? window.TM_DB_MOCK() : maakSupabaseDb();
})();
