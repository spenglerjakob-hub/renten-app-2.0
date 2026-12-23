-- Terminbuchung: Jeder Berater richtet seine eigene Buchungsseite ein
-- (Kennung im Link, Buerozeiten, Termindauer, Terminarten, Sperrzeiten).
-- Kunden buchen ohne Anmeldung ueber die Funktionen termin_*; sie lesen nie
-- eine Tabelle. Alle Zeiten gelten in deutscher Zeit (Europe/Berlin).

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

create table public.termin_seiten (
  besitzer        uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  kennung         text not null unique check (kennung ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  aktiv           boolean not null default false,
  titel           text not null default '' check (char_length(titel) <= 120),
  begruessung     text not null default '' check (char_length(begruessung) <= 1000),
  name            text not null default '' check (char_length(name) <= 120),
  firma           text not null default '' check (char_length(firma) <= 120),
  telefon         text not null default '' check (char_length(telefon) <= 40),
  email           text not null default '' check (char_length(email) <= 254),
  ort             text not null default '' check (char_length(ort) <= 300),
  video_hinweis   text not null default '' check (char_length(video_hinweis) <= 300),
  arten           text[] not null default '{telefon}'
                    check (arten <@ array['vor_ort', 'telefon', 'video'] and cardinality(arten) between 1 and 3),
  dauer           integer not null default 30 check (dauer between 10 and 240),
  puffer          integer not null default 0 check (puffer between 0 and 120),
  vorlauf_stunden integer not null default 24 check (vorlauf_stunden between 0 and 720),
  von             date,
  bis             date,
  zeiten          jsonb not null default '{}'::jsonb check (jsonb_typeof(zeiten) = 'object'),
  datenschutz_url text not null default ''
                    check (datenschutz_url = '' or (datenschutz_url ~ '^https://[^[:space:]]+$' and char_length(datenschutz_url) <= 300)),
  impressum_url   text not null default ''
                    check (impressum_url = '' or (impressum_url ~ '^https://[^[:space:]]+$' and char_length(impressum_url) <= 300)),
  erstellt_am     timestamptz not null default now(),
  geaendert_am    timestamptz not null default now(),
  constraint termin_seiten_zeitraum check (von is null or bis is null or bis >= von)
);
comment on table public.termin_seiten is
  'Terminbuchung: die Buchungsseite des Beraters (Kennung im Link, Buerozeiten, Dauer, Terminarten). Eine Zeile je Nutzer.';
comment on column public.termin_seiten.zeiten is
  'Buerozeiten je Wochentag (1 = Montag … 7 = Sonntag): {"1": [["09:00","12:00"],["14:00","17:00"]]}. Geprueft von privat.termin_seite_pruefen.';
comment on column public.termin_seiten.puffer is 'Pause in Minuten zwischen zwei Terminen.';
comment on column public.termin_seiten.vorlauf_stunden is 'So viele Stunden im Voraus muss mindestens gebucht werden.';

create table public.termin_sperren (
  id          uuid primary key default gen_random_uuid(),
  besitzer    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  von         timestamptz not null,
  bis         timestamptz not null,
  notiz       text not null default '' check (char_length(notiz) <= 120),
  erstellt_am timestamptz not null default now(),
  constraint termin_sperren_dauer check (bis > von)
);
comment on table public.termin_sperren is
  'Terminbuchung: Sperrzeiten des Beraters (Urlaub, andere Termine). In dieser Zeit ist nichts buchbar.';
create index termin_sperren_besitzer_von on public.termin_sperren (besitzer, von);

create table public.termin_buchungen (
  id                 uuid primary key default gen_random_uuid(),
  besitzer           uuid not null references auth.users (id) on delete cascade,
  beginn             timestamptz not null,
  ende               timestamptz not null,
  art                text not null check (art in ('vor_ort', 'telefon', 'video')),
  name               text not null check (char_length(btrim(name)) between 2 and 120),
  email              text not null default '' check (char_length(email) <= 254),
  telefon            text not null default '' check (char_length(telefon) <= 40),
  nachricht          text not null default '' check (char_length(nachricht) <= 500),
  status             text not null default 'gebucht' check (status in ('gebucht', 'abgesagt')),
  abgesagt_am        timestamptz,
  abgesagt_von       text check (abgesagt_von in ('kunde', 'berater')),
  absage_code        uuid not null default gen_random_uuid() unique,
  erstellt_am        timestamptz not null default now(),
  benachrichtigt_am  timestamptz,
  absage_gemeldet_am timestamptz,
  constraint termin_buchungen_dauer check (ende > beginn),
  constraint termin_buchungen_kontakt check (email <> '' or telefon <> ''),
  -- Die eigentliche Sicherung gegen Doppelbuchungen: Zwei gebuchte Termine
  -- desselben Beraters duerfen sich nie ueberschneiden.
  constraint termin_buchungen_keine_ueberschneidung
    exclude using gist (besitzer with =, tstzrange(beginn, ende, '[)') with &&) where (status = 'gebucht')
);
comment on table public.termin_buchungen is
  'Terminbuchung: gebuchte Termine. Angelegt nur ueber termin_buchen; der Berater liest, sagt ab und loescht.';
comment on column public.termin_buchungen.absage_code is 'Steht im Absage-Link des Kunden.';
comment on column public.termin_buchungen.benachrichtigt_am is
  'Wann der Berater per E-Mail benachrichtigt wurde; gesetzt von der Edge Function termin-benachrichtigung.';
comment on column public.termin_buchungen.absage_gemeldet_am is
  'Wann die Absage durch den Kunden gemeldet wurde; gesetzt von der Edge Function termin-benachrichtigung.';
create index termin_buchungen_besitzer_beginn on public.termin_buchungen (besitzer, beginn);
create index termin_buchungen_erstellt_am on public.termin_buchungen (erstellt_am);

-- ---------------------------------------------------------------------------
-- Zugriff: Der Berater sieht und aendert nur Eigenes. Kunden (anon) haben auf
-- keine Tabelle Zugriff.
-- ---------------------------------------------------------------------------

alter table public.termin_seiten    enable row level security;
alter table public.termin_sperren   enable row level security;
alter table public.termin_buchungen enable row level security;

revoke all on table public.termin_seiten, public.termin_sperren, public.termin_buchungen from anon, authenticated;
grant select, insert, update, delete on table public.termin_seiten  to authenticated;
grant select, insert, update, delete on table public.termin_sperren to authenticated;
grant select, delete                 on table public.termin_buchungen to authenticated;

create policy "eigene seite lesen"    on public.termin_seiten for select to authenticated using ((select auth.uid()) = besitzer);
create policy "eigene seite anlegen"  on public.termin_seiten for insert to authenticated with check ((select auth.uid()) = besitzer);
create policy "eigene seite aendern"  on public.termin_seiten for update to authenticated using ((select auth.uid()) = besitzer) with check ((select auth.uid()) = besitzer);
create policy "eigene seite loeschen" on public.termin_seiten for delete to authenticated using ((select auth.uid()) = besitzer);

create policy "eigene sperren lesen"    on public.termin_sperren for select to authenticated using ((select auth.uid()) = besitzer);
create policy "eigene sperren anlegen"  on public.termin_sperren for insert to authenticated with check ((select auth.uid()) = besitzer);
create policy "eigene sperren aendern"  on public.termin_sperren for update to authenticated using ((select auth.uid()) = besitzer) with check ((select auth.uid()) = besitzer);
create policy "eigene sperren loeschen" on public.termin_sperren for delete to authenticated using ((select auth.uid()) = besitzer);

create policy "eigene buchungen lesen"    on public.termin_buchungen for select to authenticated using ((select auth.uid()) = besitzer);
create policy "eigene buchungen loeschen" on public.termin_buchungen for delete to authenticated using ((select auth.uid()) = besitzer);

-- ---------------------------------------------------------------------------
-- Pruefungen
-- ---------------------------------------------------------------------------

create function privat.termin_seite_pruefen()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  v_tag     text;
  v_fenster jsonb;
  v_f       jsonb;
  v_ab      time;
  v_bis     time;
  v_letztes time;
begin
  new.kennung := lower(btrim(new.kennung));
  new.geaendert_am := now();
  if tg_op = 'UPDATE' then
    -- Der Besitzer darf sich nie aendern, auch nicht versehentlich.
    new.besitzer := old.besitzer;
    new.erstellt_am := old.erstellt_am;
  end if;

  for v_tag, v_fenster in select e.key, e.value from jsonb_each(new.zeiten) e loop
    if v_tag !~ '^[1-7]$' or jsonb_typeof(v_fenster) <> 'array' or jsonb_array_length(v_fenster) > 4 then
      raise exception 'Ungueltige Buerozeiten' using errcode = '22023', hint = 'zeiten';
    end if;
    v_letztes := null;
    for v_f in select e.value from jsonb_array_elements(v_fenster) with ordinality e(value, nr) order by e.nr loop
      if jsonb_typeof(v_f) <> 'array' or jsonb_array_length(v_f) <> 2
         or coalesce(v_f ->> 0, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or coalesce(v_f ->> 1, '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'Ungueltige Buerozeiten' using errcode = '22023', hint = 'zeiten';
      end if;
      v_ab  := (v_f ->> 0)::time;
      v_bis := (v_f ->> 1)::time;
      if v_bis <= v_ab or (v_letztes is not null and v_ab < v_letztes) then
        raise exception 'Buerozeiten ueberschneiden sich oder enden vor dem Beginn'
          using errcode = '22023', hint = 'zeiten';
      end if;
      v_letztes := v_bis;
    end loop;
  end loop;
  return new;
end;
$$;

create trigger termin_seite_pruefen
  before insert or update on public.termin_seiten
  for each row execute function privat.termin_seite_pruefen();

create function privat.termin_sperren_anzahl_pruefen()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if (select count(*) from public.termin_sperren s where s.besitzer = new.besitzer) >= 300 then
    raise exception 'Es sind hoechstens 300 Sperrzeiten je Konto moeglich.'
      using errcode = 'check_violation', hint = 'anzahl';
  end if;
  return new;
end;
$$;

create trigger termin_sperren_anzahl
  before insert on public.termin_sperren
  for each row execute function privat.termin_sperren_anzahl_pruefen();

-- ---------------------------------------------------------------------------
-- Freie Termine
-- ---------------------------------------------------------------------------

-- Alle noch buchbaren Termine eines Beraters zwischen zwei Tagen (deutsche
-- Zeit): Buerozeiten im Raster Dauer + Pause, abzueglich Vorlauf,
-- Buchungszeitraum, Sperrzeiten und schon gebuchter Termine (samt Pause).
create function privat.termin_slots(p_besitzer uuid, p_von date, p_bis date)
returns table (beginn timestamptz, ende timestamptz)
language sql
stable
set search_path to ''
as $$
  with s as (
    select t.* from public.termin_seiten t where t.besitzer = p_besitzer
  ),
  tage as (
    select g::date as tag
      from s
     cross join lateral generate_series(
            greatest(p_von, coalesce(s.von, p_von), (now() at time zone 'Europe/Berlin')::date)::timestamp,
            least(p_bis, coalesce(s.bis, p_bis))::timestamp,
            interval '1 day') g
  ),
  fenster as (
    select t.tag, (f.value ->> 0)::time as ab, (f.value ->> 1)::time as bis
      from tage t
     cross join s
     cross join lateral jsonb_array_elements(
            coalesce(s.zeiten -> (extract(isodow from t.tag)::int)::text, '[]'::jsonb)) f
  ),
  raster as (
    select (g at time zone 'Europe/Berlin') as beginn,
           ((g + make_interval(mins => s.dauer)) at time zone 'Europe/Berlin') as ende,
           s.puffer,
           s.vorlauf_stunden
      from fenster f
     cross join s
     cross join lateral generate_series(
            f.tag + f.ab,
            f.tag + f.bis - make_interval(mins => s.dauer),
            make_interval(mins => s.dauer + s.puffer)) g
  )
  select r.beginn, r.ende
    from raster r
   where r.beginn >= now() + make_interval(hours => r.vorlauf_stunden)
     and not exists (
           select 1 from public.termin_buchungen b
            where b.besitzer = p_besitzer
              and b.status = 'gebucht'
              and b.beginn < r.ende + make_interval(mins => r.puffer)
              and b.ende + make_interval(mins => r.puffer) > r.beginn)
     and not exists (
           select 1 from public.termin_sperren x
            where x.besitzer = p_besitzer
              and x.von < r.ende
              and x.bis > r.beginn)
   order by r.beginn;
$$;

-- Was der Kunde von der Buchungsseite sieht. Der Besitzer sieht seine Seite
-- auch als Entwurf (Vorschau).
create function public.termin_seite(p_kennung text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
           'kennung',         s.kennung,
           'aktiv',           s.aktiv,
           'titel',           s.titel,
           'begruessung',     s.begruessung,
           'name',            coalesce(nullif(btrim(s.name), ''), nullif(btrim(p.berater), ''), ''),
           'firma',           s.firma,
           'telefon',         s.telefon,
           'email',           s.email,
           'ort',             s.ort,
           'video_hinweis',   s.video_hinweis,
           'arten',           to_jsonb(s.arten),
           'dauer',           s.dauer,
           'von',             s.von,
           'bis',             s.bis,
           'farbe',           p.farbe,
           'datenschutz_url', s.datenschutz_url,
           'impressum_url',   s.impressum_url)
    from public.termin_seiten s
    left join public.berater_profil p on p.besitzer = s.besitzer
   where s.kennung = lower(btrim(coalesce(p_kennung, '')))
     and (s.aktiv or s.besitzer = (select auth.uid()));
$$;

-- Freie Termine als Liste von UTC-Zeitpunkten, hoechstens 93 Tage je Aufruf.
create function public.termin_freie_zeiten(p_kennung text, p_von date, p_bis date)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce(
           jsonb_agg(to_char(t.beginn at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') order by t.beginn),
           '[]'::jsonb)
    from public.termin_seiten s
   cross join lateral privat.termin_slots(s.besitzer, p_von, least(p_bis, p_von + 92)) t
   where s.kennung = lower(btrim(coalesce(p_kennung, '')))
     and (s.aktiv or s.besitzer = (select auth.uid()))
     and p_von is not null
     and p_bis is not null;
$$;

-- ---------------------------------------------------------------------------
-- Buchen und absagen
-- ---------------------------------------------------------------------------

-- Bucht einen freien Termin. hint nennt den Grund einer Ablehnung:
-- seite, art, name, email, telefon, kontakt, nachricht, belegt, doppelt, limit.
create function public.termin_buchen(
  p_kennung   text,
  p_beginn    timestamptz,
  p_art       text,
  p_name      text,
  p_email     text default '',
  p_telefon   text default '',
  p_nachricht text default '',
  p_falle     text default ''
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_s         public.termin_seiten%rowtype;
  v_name      text := btrim(coalesce(p_name, ''));
  v_email     text := lower(btrim(coalesce(p_email, '')));
  v_telefon   text := btrim(coalesce(p_telefon, ''));
  v_nachricht text := btrim(coalesce(p_nachricht, ''));
  v_tag       date;
  v_ende      timestamptz;
  v_code      uuid;
begin
  select * into v_s from public.termin_seiten t
   where t.kennung = lower(btrim(coalesce(p_kennung, ''))) and t.aktiv;
  if not found then
    raise exception 'Diese Buchungsseite ist nicht verfuegbar' using errcode = '22023', hint = 'seite';
  end if;
  if p_beginn is null then
    raise exception 'Termin fehlt' using errcode = '22023', hint = 'belegt';
  end if;
  if p_art is null or not (p_art = any (v_s.arten)) then
    raise exception 'Diese Terminart wird nicht angeboten' using errcode = '22023', hint = 'art';
  end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Name fehlt oder ist zu lang' using errcode = '22023', hint = 'name';
  end if;
  if v_email <> '' and (char_length(v_email) > 254
       or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'Ungueltige E-Mail-Adresse' using errcode = '22023', hint = 'email';
  end if;
  if v_telefon <> '' and v_telefon !~ '^[0-9+()/ .-]{5,40}$' then
    raise exception 'Ungueltige Telefonnummer' using errcode = '22023', hint = 'telefon';
  end if;
  if v_email = '' and v_telefon = '' then
    raise exception 'Telefon oder E-Mail fehlt' using errcode = '22023', hint = 'kontakt';
  end if;
  if p_art = 'telefon' and v_telefon = '' then
    raise exception 'Fuer einen Telefontermin fehlt die Telefonnummer' using errcode = '22023', hint = 'telefon';
  end if;
  if char_length(v_nachricht) > 500 then
    raise exception 'Nachricht zu lang' using errcode = '22023', hint = 'nachricht';
  end if;

  -- Ein ausgefuelltes verstecktes Feld verraet ein Programm: so tun, als ob.
  if coalesce(p_falle, '') <> '' then
    return jsonb_build_object('beginn', p_beginn, 'ende', p_beginn + make_interval(mins => v_s.dauer),
                              'art', p_art, 'absage', gen_random_uuid());
  end if;

  -- Je Berater nacheinander buchen.
  perform pg_advisory_xact_lock(hashtextextended('termin:' || v_s.besitzer::text, 0));

  -- Gegen Massenbuchungen: hoechstens 40 in der Stunde je Seite, 400 insgesamt.
  if (select count(*) from public.termin_buchungen b
       where b.besitzer = v_s.besitzer and b.erstellt_am > now() - interval '1 hour') >= 40
     or (select count(*) from public.termin_buchungen b
          where b.erstellt_am > now() - interval '1 hour') >= 400 then
    raise exception 'Zu viele Buchungen in kurzer Zeit' using errcode = 'P0001', hint = 'limit';
  end if;
  -- Hoechstens zwei offene Termine je Kontakt.
  if (select count(*) from public.termin_buchungen b
       where b.besitzer = v_s.besitzer and b.status = 'gebucht' and b.beginn > now()
         and ((v_email <> '' and b.email = v_email) or (v_telefon <> '' and b.telefon = v_telefon))) >= 2 then
    raise exception 'Mit diesen Kontaktdaten sind schon zwei Termine gebucht' using errcode = 'P0001', hint = 'doppelt';
  end if;

  v_tag := (p_beginn at time zone 'Europe/Berlin')::date;
  select t.ende into v_ende from privat.termin_slots(v_s.besitzer, v_tag, v_tag) t where t.beginn = p_beginn;
  if not found then
    raise exception 'Dieser Termin ist nicht mehr frei' using errcode = 'P0001', hint = 'belegt';
  end if;

  begin
    insert into public.termin_buchungen (besitzer, beginn, ende, art, name, email, telefon, nachricht)
    values (v_s.besitzer, p_beginn, v_ende, p_art, v_name, v_email, v_telefon, v_nachricht)
    returning absage_code into v_code;
  exception when exclusion_violation then
    raise exception 'Dieser Termin ist nicht mehr frei' using errcode = 'P0001', hint = 'belegt';
  end;

  return jsonb_build_object('beginn', p_beginn, 'ende', v_ende, 'art', p_art, 'absage', v_code);
end;
$$;

-- Was der Kunde ueber seinen Absage-Link sieht.
create function public.termin_absage_ansehen(p_code uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
           'beginn',  b.beginn,
           'ende',    b.ende,
           'art',     b.art,
           'status',  b.status,
           'vorbei',  b.beginn <= now(),
           'kennung', s.kennung,
           'titel',   coalesce(s.titel, ''),
           'name',    coalesce(nullif(btrim(s.name), ''), nullif(btrim(p.berater), ''), ''),
           'firma',   coalesce(s.firma, ''),
           'telefon', coalesce(s.telefon, ''),
           'email',   coalesce(s.email, ''),
           'ort',     coalesce(s.ort, ''),
           'farbe',   p.farbe)
    from public.termin_buchungen b
    left join public.termin_seiten s on s.besitzer = b.besitzer
    left join public.berater_profil p on p.besitzer = b.besitzer
   where b.absage_code = p_code;
$$;

-- Der Kunde sagt ueber seinen Link ab. true, wenn abgesagt wurde.
create function public.termin_absagen(p_code uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.termin_buchungen b
     set status = 'abgesagt', abgesagt_am = now(), abgesagt_von = 'kunde'
   where b.absage_code = p_code and b.status = 'gebucht' and b.beginn > now();
  return found;
end;
$$;

-- Der Berater sagt einen eigenen Termin ab. true, wenn abgesagt wurde.
create function public.termin_buchung_absagen(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;
  update public.termin_buchungen b
     set status = 'abgesagt', abgesagt_am = now(), abgesagt_von = 'berater'
   where b.id = p_id and b.besitzer = auth.uid() and b.status = 'gebucht';
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Benachrichtigung des Beraters (Edge Function termin-benachrichtigung)
-- ---------------------------------------------------------------------------

create function privat.termin_buchung_melden()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- Eine Stoerung beim Melden darf nie eine Buchung oder Absage verhindern.
  begin
    perform net.http_post(
      url := 'https://ardzirxpurlkaishhuqv.supabase.co/functions/v1/termin-benachrichtigung',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object('buchung', new.id),
      timeout_milliseconds := 10000
    );
  exception when others then
    null;
  end;
  return new;
end;
$$;

create trigger termin_buchung_melden
  after insert on public.termin_buchungen
  for each row execute function privat.termin_buchung_melden();

create trigger termin_absage_melden
  after update of status on public.termin_buchungen
  for each row
  when (old.status = 'gebucht' and new.status = 'abgesagt' and new.abgesagt_von = 'kunde')
  execute function privat.termin_buchung_melden();

-- ---------------------------------------------------------------------------
-- Rechte an den Funktionen
-- ---------------------------------------------------------------------------

revoke all on function privat.termin_seite_pruefen()            from public;
revoke all on function privat.termin_sperren_anzahl_pruefen()   from public;
revoke all on function privat.termin_slots(uuid, date, date)    from public;
revoke all on function privat.termin_buchung_melden()           from public;

revoke all on function public.termin_seite(text)                                                      from public, anon, authenticated;
revoke all on function public.termin_freie_zeiten(text, date, date)                                   from public, anon, authenticated;
revoke all on function public.termin_buchen(text, timestamptz, text, text, text, text, text, text)    from public, anon, authenticated;
revoke all on function public.termin_absage_ansehen(uuid)                                             from public, anon, authenticated;
revoke all on function public.termin_absagen(uuid)                                                    from public, anon, authenticated;
revoke all on function public.termin_buchung_absagen(uuid)                                            from public, anon, authenticated;

grant execute on function public.termin_seite(text)                                                   to anon, authenticated;
grant execute on function public.termin_freie_zeiten(text, date, date)                                to anon, authenticated;
grant execute on function public.termin_buchen(text, timestamptz, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.termin_absage_ansehen(uuid)                                          to anon, authenticated;
grant execute on function public.termin_absagen(uuid)                                                 to anon, authenticated;
grant execute on function public.termin_buchung_absagen(uuid)                                         to authenticated;
