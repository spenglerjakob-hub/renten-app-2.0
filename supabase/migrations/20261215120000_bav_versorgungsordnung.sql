-- ============================================================================
-- bAV-Mitarbeiterberatung: die Versorgungsordnung einer Firma
-- ============================================================================
-- Der Berater laedt die Versorgungsordnung der Firma als PDF hoch. Sie liegt
-- den Unterlagen bei: am Bildschirm zum Oeffnen und Drucken, und auf der Seite,
-- auf der der Mitarbeiter per Link unterschreibt. Im Beratungsprotokoll
-- bestaetigt er, sie erhalten zu haben.
--
-- WAS GESPEICHERT WIRD
--   * die Datei im privaten Bucket `bav-versorgungsordnungen` unter
--     <Firma>/<24 hex>.pdf — der Ordner ist die Firma, nicht der Nutzer: Wer
--     die Firma sieht, liest ihre Fassungen, auch nach einer Uebergabe;
--   * an der Firma, welche Fassung gilt (`bav_firmen.versorgungsordnung`):
--     Pfad, Dateiname, Groesse, SHA-256 und Zeitpunkt;
--   * an den festgeschriebenen Unterlagen, welche Fassung BEILAG
--     (`bav_unterlagen.versorgungsordnung`) — die Datenbank kopiert sie beim
--     Festschreiben von der Firma. Ersetzt der Berater die Datei spaeter,
--     bleibt fuer schon Unterschriebenes die alte.
--
-- KEIN UEBERSCHREIBEN, KEIN LOESCHEN IM BROWSER. Eine neue Fassung bekommt
-- einen neuen Namen. Dateien, auf die weder eine Firma noch festgeschriebene
-- Unterlagen zeigen, entfernt nachts die Edge Function `versorgungsordnung`
-- (Firma geloescht, Datei ersetzt, Konto geloescht).
--
-- VERTRAEGLICH MIT DER LIVE-SEITE: Sie teilt die Datenbank und kennt die neuen
-- Spalten nicht. Sie schreibt `name`, `angebot` und `logo` einer Firma — die
-- Versorgungsordnung bleibt dabei stehen. `bav_link_oeffnen` liefert einen
-- Schluessel mehr; die Seite der Unterschrift liest nur, was sie kennt.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Die Fassung an der Firma
-- ---------------------------------------------------------------------------
alter table public.bav_firmen add column if not exists versorgungsordnung jsonb;

comment on column public.bav_firmen.versorgungsordnung is
  'Die geltende Versorgungsordnung: {pfad, name, groesse, pruefsumme, hochgeladen_am} — Datei im privaten Bucket bav-versorgungsordnungen, oder null.';

-- Der Pfad muss in den Ordner DIESER Firma zeigen; Name und Pruefsumme haben ihre Form.
alter table public.bav_firmen drop constraint if exists versorgungsordnung_form;
alter table public.bav_firmen add constraint versorgungsordnung_form check (
  versorgungsordnung is null
  or (
    jsonb_typeof(versorgungsordnung) = 'object'
    and coalesce(versorgungsordnung ->> 'pfad', '') ~ ('^' || id::text || '/[0-9a-f]{24}\.pdf$')
    and char_length(btrim(coalesce(versorgungsordnung ->> 'name', ''))) between 1 and 200
    and coalesce(versorgungsordnung ->> 'pruefsumme', '') ~ '^[0-9a-f]{64}$'
    and pg_column_size(versorgungsordnung) < 2048
  )
);

create index if not exists bav_firmen_versorgungsordnung_idx
  on public.bav_firmen ((versorgungsordnung ->> 'pfad')) where versorgungsordnung is not null;

-- ---------------------------------------------------------------------------
-- Die Fassung, die den Unterlagen beilag
-- ---------------------------------------------------------------------------
alter table public.bav_unterlagen add column if not exists versorgungsordnung jsonb;

comment on column public.bav_unterlagen.versorgungsordnung is
  'Die Versorgungsordnung der Firma beim Festschreiben (Kopie von bav_firmen.versorgungsordnung), oder null.';

create index if not exists bav_unterlagen_versorgungsordnung_idx
  on public.bav_unterlagen ((versorgungsordnung ->> 'pfad')) where versorgungsordnung is not null;

-- Beim Festschreiben setzt die Datenbank die Fassung der Firma ein — was der
-- Aufrufer mitgibt, zaehlt nicht. Ohne security definer: Wer festschreibt,
-- sieht die Beratung und ihre Firma ohnehin.
create or replace function public.bav_unterlagen_vo_festhalten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.versorgungsordnung := (
    select f.versorgungsordnung
      from public.bav_beratungen b
      join public.bav_firmen f on f.id = b.firma
     where b.id = new.beratung
  );
  return new;
end;
$$;

drop trigger if exists bav_unterlagen_vo_festhalten on public.bav_unterlagen;
create trigger bav_unterlagen_vo_festhalten
  before insert on public.bav_unterlagen
  for each row execute function public.bav_unterlagen_vo_festhalten();

-- ---------------------------------------------------------------------------
-- Der Bucket: privat, nur PDF, hoechstens 10 MB
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bav-versorgungsordnungen', 'bav-versorgungsordnungen', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Darf diese Datei hochgeladen werden?
--
-- SECURITY INVOKER, wie bei den Firmenlogos. Geprueft wird:
--   * der Pfad: <Firma>/<24 hex>.pdf — ein Zufallsname im Ordner der Firma;
--   * das Recht: Die Firma darf der Nutzer aendern (er hat sie angelegt, oder
--     sie gehoert zu einer Agentur, in der er arbeitet oder die er verwaltet);
--   * die Anzahl: hoechstens 12 Dateien je Firma — die geltende Fassung und
--     die, die schon unterschriebenen Unterlagen beilagen.
-- Ohne Anmeldung ist auth.uid() null — keine Firma passt. CASE statt AND: Die
-- ID wird erst umgewandelt, wenn das Muster passt.
-- ---------------------------------------------------------------------------
create or replace function public.bav_vo_pfad_erlaubt(p_name text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when coalesce(p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{24}\.pdf$', false)
    then exists (select 1 from public.bav_firmen f
                  where f.id = split_part(p_name, '/', 1)::uuid
                    and (f.besitzer = (select auth.uid())
                         or (f.agentur is not null
                             and ((select public.bav_ist_verwalter())
                                  or f.agentur = (select public.bav_meine_agentur())))))
         and (select count(*)
                from storage.objects o
               where o.bucket_id = 'bav-versorgungsordnungen'
                 and o.name like split_part(p_name, '/', 1) || '/%') < 12
    else false
  end;
$$;

revoke all on function public.bav_vo_pfad_erlaubt(text) from public, anon;
grant execute on function public.bav_vo_pfad_erlaubt(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Policies auf storage.objects — nur fuer diesen Bucket. Kein UPDATE, kein
-- DELETE: Aufgeraeumt wird mit dem Admin-Schluessel (Edge Function).
-- ---------------------------------------------------------------------------
drop policy if exists "versorgungsordnung hochladen" on storage.objects;
create policy "versorgungsordnung hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'bav-versorgungsordnungen' and public.bav_vo_pfad_erlaubt(name));

-- Lesen darf, wer die Firma sieht (Besitzer, Buero, Agentur — die Regeln von
-- bav_firmen entscheiden): die geltende Fassung und die frueheren.
drop policy if exists "versorgungsordnung der firma lesen" on storage.objects;
create policy "versorgungsordnung der firma lesen" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bav-versorgungsordnungen'
    and case
      when split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then exists (select 1 from public.bav_firmen f where f.id = split_part(objects.name, '/', 1)::uuid)
      else false
    end
  );

-- ---------------------------------------------------------------------------
-- Die Seite der Unterschrift per Link: sagt jetzt auch, ob eine
-- Versorgungsordnung beiliegt (nur der Dateiname). Sonst wie in 20261102120000.
-- ---------------------------------------------------------------------------
create or replace function public.bav_link_oeffnen(p_token text, p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v        jsonb;
  v_berat  uuid;
begin
  v := privat.bav_link_pruefen(p_token, p_code);
  if v ->> 'status' <> 'ok' then
    return v;
  end if;
  v_berat := (v ->> 'beratung')::uuid;

  update public.bav_unterschrift_links l set geoeffnet_am = coalesce(l.geoeffnet_am, now()) where l.beratung = v_berat;

  select jsonb_build_object(
           'status', 'ok',
           'mitarbeiter', btrim(b.mitarbeiter),
           'firma', btrim(f.name),
           'entscheidung', b.status,
           'axa', position('data-unterschrift="berater"' in coalesce(u.vereinbarung, u.verzicht, '')) > 0,
           'gueltig_bis', l.gueltig_bis,
           'festgeschrieben_am', u.erstellt_am,
           'pruefsummen', u.pruefsummen,
           'unterlagen', jsonb_strip_nulls(jsonb_build_object(
             'protokoll', u.protokoll, 'vereinbarung', u.vereinbarung, 'verzicht', u.verzicht)),
           'versorgungsordnung', case when u.versorgungsordnung is not null
             then jsonb_build_object('name', u.versorgungsordnung ->> 'name') end,
           'berater', jsonb_build_object(
             'name', coalesce(btrim(p.berater), ''), 'telefon', coalesce(btrim(p.telefon), ''),
             'email', coalesce(btrim(p.email), '')),
           'unterschriften', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'person', s.person, 'name', s.name, 'zug', s.zug, 'dokumente', to_jsonb(s.dokumente),
                      'unterschrieben_am', s.unterschrieben_am, 'kanal', s.kanal) order by s.person)
               from public.bav_unterschriften s where s.beratung = v_berat), '[]'::jsonb))
    into v
    from public.bav_unterschrift_links l
    join public.bav_unterlagen u on u.beratung = l.beratung
    join public.bav_beratungen b on b.id = l.beratung
    join public.bav_firmen f on f.id = b.firma
    left join public.berater_profil p on p.besitzer = coalesce(l.erstellt_von, u.besitzer)
   where l.beratung = v_berat;
  return v;
end;
$$;

revoke all on function public.bav_link_oeffnen(text, text) from public;
grant execute on function public.bav_link_oeffnen(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Der Pfad der beiliegenden Fassung fuer einen gueltigen Link — NUR fuer die
-- Service-Rolle (Edge Function `versorgungsordnung`), die daraus eine
-- befristete Adresse macht. Dieselbe Pruefung wie beim Oeffnen: Ein falscher
-- Code zaehlt als Fehlversuch. Antworten wie dort, bei 'ok' dazu `pfad` und
-- `name` (beide null, wenn nichts beiliegt).
-- ---------------------------------------------------------------------------
create or replace function public.bav_link_versorgungsordnung(p_token text, p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v     jsonb;
  v_vo  jsonb;
begin
  v := privat.bav_link_pruefen(p_token, p_code);
  if v ->> 'status' <> 'ok' then
    return v - 'beratung';
  end if;
  select u.versorgungsordnung into v_vo from public.bav_unterlagen u where u.beratung = (v ->> 'beratung')::uuid;
  return jsonb_build_object('status', 'ok', 'pfad', v_vo ->> 'pfad', 'name', v_vo ->> 'name');
end;
$$;

revoke all on function public.bav_link_versorgungsordnung(text, text) from public, anon, authenticated;
grant execute on function public.bav_link_versorgungsordnung(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Aufraeumen: Dateien, auf die nichts mehr zeigt — weder eine Firma noch
-- festgeschriebene Unterlagen. Erst nach einer Stunde: Zwischen Hochladen und
-- Eintragen an der Firma liegt ein Augenblick. NUR fuer die Service-Rolle.
-- ---------------------------------------------------------------------------
create or replace function public.bav_versorgungsordnungen_verwaist(p_grenze integer default 1000)
returns setof text
language sql
stable
security invoker
set search_path = ''
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'bav-versorgungsordnungen'
     and o.created_at < now() - interval '1 hour'
     and not exists (select 1 from public.bav_firmen f where f.versorgungsordnung ->> 'pfad' = o.name)
     and not exists (select 1 from public.bav_unterlagen u where u.versorgungsordnung ->> 'pfad' = o.name)
   order by o.created_at
   limit greatest(1, least(coalesce(p_grenze, 1000), 1000));
$$;

revoke all on function public.bav_versorgungsordnungen_verwaist(integer) from public, anon, authenticated;
grant execute on function public.bav_versorgungsordnungen_verwaist(integer) to service_role;

-- Nachts, nach den anderen Aufraeum-Jobs. Benannter Job: erneutes Einspielen
-- ersetzt ihn. Ohne Schluessel, wie bei check-dokumente: Die Funktion loescht
-- nur, worauf nichts mehr zeigt — ein Aufruf von aussen raeumt hoechstens
-- frueher auf.
select cron.schedule(
  'bav-versorgungsordnungen-aufraeumen',
  '53 3 * * *',
  $$select net.http_post(
      url := 'https://ardzirxpurlkaishhuqv.supabase.co/functions/v1/versorgungsordnung',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"aktion": "aufraeumen"}'::jsonb,
      timeout_milliseconds := 30000
    )$$
);
