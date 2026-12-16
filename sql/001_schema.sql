-- Toetsenmaker – databaseschema (fase 1)
-- Alles staat in een eigen schema 'toetsenmaker'; bestaande tabellen in 'public' worden niet aangeraakt.
-- Na het uitvoeren: in Supabase → Project Settings → Data API → "Exposed schemas" het schema 'toetsenmaker' toevoegen.

create extension if not exists pg_trgm with schema extensions;
create schema if not exists toetsenmaker;
grant usage on schema toetsenmaker to anon, authenticated;

create table toetsenmaker.lesbrieven (
  code text primary key,                 -- bijv. HEU, LEV, BE4
  titel text not null,
  vak text not null default 'economie',
  niveaus text[] not null default '{}',  -- bijv. {havo} of {vwo}
  leerjaren text[] not null default '{}',
  druk text,
  volgorde int not null default 0,
  actief boolean not null default true
);

create table toetsenmaker.hoofdstukken (
  id bigserial primary key,
  lesbrief_code text not null references toetsenmaker.lesbrieven(code) on delete cascade,
  nummer text not null,                  -- '1', '2', of paragraaf '4.3'
  titel text,
  volgorde int not null default 0,
  unique (lesbrief_code, nummer)
);

create table toetsenmaker.leerdoelen (
  code text primary key,
  soort text not null check (soort in ('kennen','kunnen','syllabus')),
  omschrijving text not null,
  bron text,
  lesbrief_code text references toetsenmaker.lesbrieven(code) on delete set null,
  hoofdstuk text,                        -- koppeling hoofdstuk ↔ leerdoel
  begrippen text[],
  versie text
);

-- ===== Twee volledig gescheiden vraagbanken =====
create table toetsenmaker.opgaven_toets (
  id text primary key,                   -- bijv. HEU-03.26-ORIG / -T
  titel text not null,
  herkomst text,
  vak text not null default 'economie',
  lesbrief_code text references toetsenmaker.lesbrieven(code) on delete set null,
  niveau text[] not null default '{}',   -- leerjaren, bijv. {havo 5}
  flags text[] not null default '{}',
  leerdoelen text[] not null default '{}',
  totaal_punten int not null check (totaal_punten >= 1),
  aantal_vragen int not null check (aantal_vragen >= 1),
  data jsonb not null,                   -- context, bronnen, vragen, antwoordmodel, vergelijkbaar
  zoektekst text not null default '',
  bijgewerkt_door text,
  bijgewerkt_op timestamptz not null default now()
);
create table toetsenmaker.opgaven_proef (like toetsenmaker.opgaven_toets including all);
alter table toetsenmaker.opgaven_proef
  add foreign key (lesbrief_code) references toetsenmaker.lesbrieven(code) on delete set null;

create index on toetsenmaker.opgaven_toets using gin (leerdoelen);
create index on toetsenmaker.opgaven_proef using gin (leerdoelen);
create index on toetsenmaker.opgaven_toets using gin (zoektekst extensions.gin_trgm_ops);
create index on toetsenmaker.opgaven_proef using gin (zoektekst extensions.gin_trgm_ops);

-- Punten zijn gehele getallen en de stappen tellen op tot de maximumscore
create or replace function toetsenmaker.check_opgave() returns trigger language plpgsql
set search_path = toetsenmaker, pg_temp as $$
declare v jsonb; som int;
begin
  for v in select * from jsonb_array_elements(new.data->'vragen') loop
    if jsonb_typeof(v->'punten') <> 'number' or (v->>'punten')::numeric <> floor((v->>'punten')::numeric) or (v->>'punten')::int < 1 then
      raise exception 'Opgave %, vraag %: punten moeten een geheel getal ≥ 1 zijn', new.id, v->>'nr';
    end if;
    select coalesce(sum((s->>'p')::int),0) into som from jsonb_array_elements(coalesce(v->'antwoordmodel'->'stappen','[]')) s;
    if som <> (v->>'punten')::int then
      raise exception 'Opgave %, vraag %: beoordelingsstappen (%) tellen niet op tot de maximumscore (%)', new.id, v->>'nr', som, v->>'punten';
    end if;
    if jsonb_array_length(coalesce(v->'leerdoelen','[]')) = 0 then
      raise exception 'Opgave %, vraag %: minstens één leerdoel is verplicht', new.id, v->>'nr';
    end if;
  end loop;
  return new;
end $$;

-- Hetzelfde id mag nooit in beide banken staan; naar de proefbank alleen via vrijgeven
create or replace function toetsenmaker.check_uniek_over_banken() returns trigger language plpgsql
set search_path = toetsenmaker, pg_temp as $$
begin
  if tg_table_name = 'opgaven_toets' and exists (select 1 from toetsenmaker.opgaven_proef where id = new.id) then
    raise exception 'Opgave % staat in de proefbank en kan nooit in de toetsbank komen', new.id;
  end if;
  if tg_table_name = 'opgaven_proef' and exists (select 1 from toetsenmaker.opgaven_toets where id = new.id)
     and coalesce(current_setting('toetsenmaker.vrijgeven', true), '') <> 'ja' then
    raise exception 'Opgave % staat in de toetsbank; naar de proefbank kan alleen via vrijgeven na afname', new.id;
  end if;
  return new;
end $$;

create trigger check_opgave before insert or update on toetsenmaker.opgaven_toets for each row execute function toetsenmaker.check_opgave();
create trigger check_opgave before insert or update on toetsenmaker.opgaven_proef for each row execute function toetsenmaker.check_opgave();
create trigger uniek before insert or update of id on toetsenmaker.opgaven_toets for each row execute function toetsenmaker.check_uniek_over_banken();
create trigger uniek before insert or update of id on toetsenmaker.opgaven_proef for each row execute function toetsenmaker.check_uniek_over_banken();

create table toetsenmaker.opgave_versies (
  id bigserial primary key,
  bank text not null check (bank in ('toets','proef')),
  opgave_id text not null,
  data jsonb not null,
  door text,
  op timestamptz not null default now()
);

-- ===== Toetsen =====
create table toetsenmaker.mappen (
  id uuid primary key default gen_random_uuid(),
  naam text not null,
  parent_id uuid references toetsenmaker.mappen(id) on delete cascade,
  aangemaakt_op timestamptz not null default now()
);

create table toetsenmaker.toetsen (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('toets','proef')),
  titel text not null,
  soort text,                            -- bijv. Schoolexamen 4, Proefwerk 2
  vak text not null default 'economie',
  niveau text,
  leerjaar text,
  schooljaar text,
  periode text,
  datum date,
  duur int,
  weging text,
  voorblad jsonb not null default '{"papier":"lijntjespapier","hulpmiddelen":["woordenboek Nederlands","niet-grafische rekenmachine"],"extra":""}',  -- papier en hulpmiddelen                           -- wegingsfactor op het voorblad (optioneel)
  versie text not null default 'A',
  taxonomie text not null default 'geen' check (taxonomie in ('geen','OBIT','RTTI')),
  status text not null default 'concept'
    check (status in ('concept','ter_beoordeling','klaar','afgenomen','vrijgegeven','gearchiveerd')),
  map_id uuid references toetsenmaker.mappen(id) on delete set null,
  toetsstof jsonb not null default '[]',  -- [{lesbrief, hoofdstukken:[...]}]
  afgenomen_op date,
  aangemaakt_door text,
  aangemaakt_op timestamptz not null default now(),
  bijgewerkt_door text,
  bijgewerkt_op timestamptz not null default now()
);

create table toetsenmaker.toets_opgaven (
  id bigserial primary key,
  toets_id uuid not null references toetsenmaker.toetsen(id) on delete cascade,
  volgorde int not null default 0,
  opgave_toets_id text references toetsenmaker.opgaven_toets(id) on update cascade on delete restrict,
  opgave_proef_id text references toetsenmaker.opgaven_proef(id) on update cascade on delete restrict,
  weggelaten_vragen int[] not null default '{}',
  snapshot jsonb,                        -- vastgelegd bij afname (archief)
  check (num_nonnulls(opgave_toets_id, opgave_proef_id) = 1
         or (num_nonnulls(opgave_toets_id, opgave_proef_id) = 0 and snapshot is not null))
);

-- Een toets bevat alleen toetsopgaven, een proeftoets alleen proefopgaven
create or replace function toetsenmaker.check_toets_bank() returns trigger language plpgsql
set search_path = toetsenmaker, pg_temp as $$
declare t text;
begin
  select type into t from toetsenmaker.toetsen where id = new.toets_id;
  if t = 'toets' and new.opgave_proef_id is not null then
    raise exception 'Een opgave uit de proefbank kan nooit in een toets worden opgenomen';
  end if;
  if t = 'proef' and new.opgave_toets_id is not null then
    raise exception 'Een proeftoets kan alleen opgaven uit de proefbank bevatten';
  end if;
  return new;
end $$;
create trigger toets_bank before insert or update on toetsenmaker.toets_opgaven for each row execute function toetsenmaker.check_toets_bank();

create or replace function toetsenmaker.check_type_vast() returns trigger language plpgsql
set search_path = toetsenmaker, pg_temp as $$
begin
  if new.type <> old.type then raise exception 'Het type (toets of proeftoets) kan niet worden gewijzigd'; end if;
  return new;
end $$;
create trigger type_vast before update on toetsenmaker.toetsen for each row execute function toetsenmaker.check_type_vast();

create table toetsenmaker.logboek (
  id bigserial primary key,
  op timestamptz not null default now(),
  wie text,
  actie text not null,
  object text,
  details jsonb
);

create table toetsenmaker.instellingen (
  sleutel text primary key,
  waarde jsonb not null
);
insert into toetsenmaker.instellingen values
  ('drempel_dubbel', '0.80'), ('drempel_lijkt', '0.55'), ('minuten_per_punt', '2');

-- ===== Functies =====
-- Markeer als afgenomen: legt per opgave een snapshot vast voor het archief
create or replace function toetsenmaker.markeer_afgenomen(p_toets uuid, p_datum date, p_wie text) returns void
language plpgsql set search_path = toetsenmaker, pg_temp as $$
begin
  update toetsenmaker.toets_opgaven o set snapshot = coalesce(
    (select x.data || jsonb_build_object('id', x.id, 'titel', x.titel, 'bank', 'toets') from toetsenmaker.opgaven_toets x where x.id = o.opgave_toets_id),
    (select x.data || jsonb_build_object('id', x.id, 'titel', x.titel, 'bank', 'proef') from toetsenmaker.opgaven_proef x where x.id = o.opgave_proef_id))
  where o.toets_id = p_toets;
  update toetsenmaker.toetsen set status = 'afgenomen', afgenomen_op = p_datum, bijgewerkt_door = p_wie, bijgewerkt_op = now()
  where id = p_toets;
  insert into toetsenmaker.logboek(wie, actie, object, details) values (p_wie, 'afgenomen', p_toets::text, jsonb_build_object('datum', p_datum));
end $$;

-- Vrijgeven: verplaatst opgaven van de toetsbank naar de proefbank (alleen na afname, eenrichtingsverkeer)
create or replace function toetsenmaker.vrijgeven(p_toets uuid, p_opgaven text[], p_wie text) returns int
language plpgsql security definer set search_path = toetsenmaker, pg_temp as $$
declare st text; tp text; n int := 0; oid text;
begin
  select status, type into st, tp from toetsenmaker.toetsen where id = p_toets;
  if tp is distinct from 'toets' then raise exception 'Alleen opgaven uit een echte toets kunnen worden vrijgegeven'; end if;
  if st not in ('afgenomen','vrijgegeven') then raise exception 'Vrijgeven kan alleen na afname'; end if;
  perform set_config('toetsenmaker.vrijgeven', 'ja', true);
  foreach oid in array p_opgaven loop
    if not exists (select 1 from toetsenmaker.toets_opgaven where toets_id = p_toets and opgave_toets_id = oid) then continue; end if;
    -- archiefregels van afgenomen toetsen houden hun snapshot; uit concepttoetsen wordt de opgave verwijderd
    update toetsenmaker.toets_opgaven set opgave_toets_id = null where opgave_toets_id = oid and snapshot is not null;
    delete from toetsenmaker.toets_opgaven where opgave_toets_id = oid;
    insert into toetsenmaker.opgaven_proef (id, titel, herkomst, vak, lesbrief_code, niveau, flags, leerdoelen, totaal_punten, aantal_vragen, data, zoektekst, bijgewerkt_door, bijgewerkt_op)
      select id, titel, coalesce(herkomst, '') || ' · vrijgegeven uit toets', vak, lesbrief_code, niveau, flags, leerdoelen, totaal_punten, aantal_vragen,
             data || jsonb_build_object('figuren_bucket', 'tm-toets'), zoektekst, p_wie, now()
      from toetsenmaker.opgaven_toets where id = oid;
    delete from toetsenmaker.opgaven_toets where id = oid;
    n := n + 1;
  end loop;
  perform set_config('toetsenmaker.vrijgeven', '', true);
  update toetsenmaker.toetsen set status = 'vrijgegeven', bijgewerkt_door = p_wie, bijgewerkt_op = now() where id = p_toets;
  insert into toetsenmaker.logboek(wie, actie, object, details) values (p_wie, 'vrijgegeven', p_toets::text, jsonb_build_object('opgaven', p_opgaven));
  return n;
end $$;

-- Dubbelingscontrole (pg_trgm) voor nieuwe of bewerkte opgaven
create or replace function toetsenmaker.vergelijk(p_tekst text, p_bank text, p_min real default 0.55)
returns table(id text, titel text, score real) language sql stable
set search_path = toetsenmaker, extensions, pg_temp as $$
  select x.id, x.titel, similarity(x.zoektekst, lower(p_tekst))
  from (select o.id, o.titel, o.zoektekst from toetsenmaker.opgaven_toets o where p_bank = 'toets'
        union all
        select o.id, o.titel, o.zoektekst from toetsenmaker.opgaven_proef o where p_bank = 'proef') x
  where similarity(x.zoektekst, lower(p_tekst)) >= p_min
  order by 3 desc limit 10
$$;

-- ===== Toegang =====
-- Afspraak sectie: geen inlog; iedereen met de link (gedeeld in de beveiligde leeromgeving).
-- Er is bewust geen recht om opgaven te verwijderen via de app (alleen archiveren);
-- verwijderen van toetsen en mappen mag wel.
do $$ declare t text; begin
  foreach t in array array['lesbrieven','hoofdstukken','leerdoelen','opgaven_toets','opgaven_proef','opgave_versies',
                           'mappen','toetsen','toets_opgaven','logboek','instellingen'] loop
    execute format('alter table toetsenmaker.%I enable row level security', t);
    execute format('grant select, insert, update on toetsenmaker.%I to anon, authenticated', t);
    execute format('create policy lezen on toetsenmaker.%I for select to anon, authenticated using (true)', t);
    execute format('create policy toevoegen on toetsenmaker.%I for insert to anon, authenticated with check (true)', t);
    execute format('create policy bijwerken on toetsenmaker.%I for update to anon, authenticated using (true) with check (true)', t);
  end loop;
end $$;
grant delete on toetsenmaker.toetsen, toetsenmaker.toets_opgaven, toetsenmaker.mappen to anon, authenticated;
create policy verwijderen on toetsenmaker.toetsen for delete to anon, authenticated using (status in ('concept','ter_beoordeling','klaar'));
create policy verwijderen on toetsenmaker.toets_opgaven for delete to anon, authenticated
  using (exists (select 1 from toetsenmaker.toetsen t where t.id = toets_id and t.status in ('concept','ter_beoordeling','klaar')));
create policy verwijderen on toetsenmaker.mappen for delete to anon, authenticated using (true);
grant usage, select on all sequences in schema toetsenmaker to anon, authenticated;
grant execute on all functions in schema toetsenmaker to anon, authenticated;

-- ===== Opslag voor figuren, gescheiden per bank =====
insert into storage.buckets (id, name, public) values ('tm-toets', 'tm-toets', true), ('tm-proef', 'tm-proef', true)
on conflict (id) do nothing;
create policy "toetsenmaker figuren lezen" on storage.objects for select to anon, authenticated
  using (bucket_id in ('tm-toets','tm-proef'));
create policy "toetsenmaker figuren uploaden" on storage.objects for insert to anon, authenticated
  with check (bucket_id in ('tm-toets','tm-proef'));
create policy "toetsenmaker figuren bijwerken" on storage.objects for update to anon, authenticated
  using (bucket_id in ('tm-toets','tm-proef'));

-- 16-12-2026: optionele toetsmatrijs per toets en sectiesjablonen
alter table toetsenmaker.toetsen add column if not exists matrijs jsonb;
create table if not exists toetsenmaker.matrijs_sjablonen (
  id uuid primary key default gen_random_uuid(),
  naam text not null,
  vak text,
  leerjaar text,
  matrijs jsonb not null,
  aangemaakt_door text,
  aangemaakt_op timestamptz not null default now()
);
alter table toetsenmaker.matrijs_sjablonen enable row level security;
grant select, insert, update, delete on toetsenmaker.matrijs_sjablonen to anon, authenticated;
create policy lezen on toetsenmaker.matrijs_sjablonen for select to anon, authenticated using (true);
create policy toevoegen on toetsenmaker.matrijs_sjablonen for insert to anon, authenticated with check (true);
create policy bijwerken on toetsenmaker.matrijs_sjablonen for update to anon, authenticated using (true) with check (true);
create policy verwijderen on toetsenmaker.matrijs_sjablonen for delete to anon, authenticated using (true);
