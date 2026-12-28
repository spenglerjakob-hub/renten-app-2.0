-- Terminbuchung: Termine werden ANGEFRAGT statt gebucht, und persoenliche
-- Termine gibt es im Buero des Beraters oder beim Kunden zu Hause.
--
-- DER NEUE ABLAUF. Der Kunde fragt eine freie Zeit an (termin_anfragen):
-- Status 'angefragt'. Der Berater bestaetigt (termin_anfrage_bestaetigen):
-- Status 'bestaetigt' — oder lehnt ab (termin_buchung_absagen). Dem Kunden
-- gibt er selbst Bescheid; das System schreibt Kunden weiterhin nicht an.
-- Ueber seinen Link (absage_code) sieht der Kunde den Stand und kann die
-- Anfrage zurueckziehen oder den Termin absagen.
--
-- Eine Anfrage BELEGT ihre Zeit wie ein fester Termin: Niemand sonst kann sie
-- anfragen, bis sie abgelehnt oder zurueckgezogen ist. Sonst kaemen fuer
-- dieselbe Zeit mehrere Anfragen, von denen der Berater alle bis auf eine
-- ablehnen muesste.
--
-- bestaetigt_am haelt fest, ob ein Termin je fest war. Ist es leer und der
-- Status 'abgesagt', wurde eine ANFRAGE abgelehnt oder zurueckgezogen.
--
-- ZU HAUSE. Die Art 'zuhause' braucht die Anschrift des Kunden (adresse); bei
-- jeder anderen Art bleibt das Feld leer. 'vor_ort' heisst jetzt: im Buero.
--
-- ABWAERTSKOMPATIBEL. Test- und Live-Seite teilen die Datenbank, und die
-- Live-Seite bucht bis zu ihrer Freigabe weiter direkt. termin_buchen bleibt
-- deshalb, wie es ist, und legt weiter Zeilen mit Status 'gebucht' an — fest
-- ist ein Termin mit Status 'bestaetigt' ODER 'gebucht'. Die bisherige Seite
-- kennt 'angefragt', 'bestaetigt' und 'zuhause' nicht: Solche Zeilen stehen in
-- ihren Listen nicht, und die Art 'zuhause' bietet sie nicht an.
-- NACH DER FREIGABE: termin_buchen entfernen. 'gebucht' laeuft mit der
-- Loeschfrist (90 Tage nach dem Termin) von selbst aus.

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

alter table public.termin_seiten
  add column zuhause_hinweis text not null default '' check (char_length(zuhause_hinweis) <= 300);
comment on column public.termin_seiten.zuhause_hinweis is
  'Hinweis zur Art „zuhause“, etwa der Umkreis, in dem der Berater Kunden besucht.';

alter table public.termin_seiten drop constraint termin_seiten_arten_check;
alter table public.termin_seiten add constraint termin_seiten_arten_check
  check (arten <@ array['vor_ort', 'zuhause', 'telefon', 'video'] and cardinality(arten) between 1 and 4);

alter table public.termin_buchungen
  add column adresse       text not null default '' check (char_length(adresse) <= 300),
  add column bestaetigt_am timestamptz;
comment on column public.termin_buchungen.adresse is
  'Anschrift des Kunden — nur bei der Art „zuhause“, sonst leer.';
comment on column public.termin_buchungen.bestaetigt_am is
  'Wann der Termin fest wurde: bei einer Anfrage mit der Bestaetigung des Beraters, bei einer Direktbuchung sofort. Leer: nie bestaetigt.';
comment on table public.termin_buchungen is
  'Terminbuchung: angefragte und feste Termine. Angelegt nur ueber termin_anfragen (bis zur Freigabe auch termin_buchen); der Berater liest, bestaetigt, sagt ab und loescht.';

alter table public.termin_buchungen drop constraint termin_buchungen_art_check;
alter table public.termin_buchungen add constraint termin_buchungen_art_check
  check (art in ('vor_ort', 'zuhause', 'telefon', 'video'));

alter table public.termin_buchungen drop constraint termin_buchungen_status_check;
alter table public.termin_buchungen add constraint termin_buchungen_status_check
  check (status in ('angefragt', 'bestaetigt', 'gebucht', 'abgesagt'));

-- Zu Hause geht nur mit Anschrift — gilt fuer jeden Weg in die Tabelle, auch
-- fuer termin_buchen, das die Anschrift nicht kennt.
alter table public.termin_buchungen add constraint termin_buchungen_zuhause_adresse
  check (art <> 'zuhause' or char_length(btrim(adresse)) >= 5);

-- Die Sicherung gegen Ueberschneidungen gilt jetzt auch fuer Anfragen.
alter table public.termin_buchungen drop constraint termin_buchungen_keine_ueberschneidung;
alter table public.termin_buchungen add constraint termin_buchungen_keine_ueberschneidung
  exclude using gist (besitzer with =, tstzrange(beginn, ende, '[)') with &&)
  where (status in ('angefragt', 'bestaetigt', 'gebucht'));

-- Was bisher gebucht wurde, war sofort fest.
update public.termin_buchungen set bestaetigt_am = erstellt_am where bestaetigt_am is null;

-- Eine Direktbuchung (termin_buchen) ist im Augenblick der Buchung fest.
create function privat.termin_buchung_vorbereiten()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.status in ('gebucht', 'bestaetigt') and new.bestaetigt_am is null then
    new.bestaetigt_am := now();
  end if;
  return new;
end;
$$;

create trigger termin_buchung_vorbereiten
  before insert on public.termin_buchungen
  for each row execute function privat.termin_buchung_vorbereiten();

-- ---------------------------------------------------------------------------
-- Freie Termine: Auch eine Anfrage belegt ihre Zeit.
-- ---------------------------------------------------------------------------

create or replace function privat.termin_slots(p_besitzer uuid, p_von date, p_bis date)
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
              and b.status in ('angefragt', 'bestaetigt', 'gebucht')
              and b.beginn < r.ende + make_interval(mins => r.puffer)
              and b.ende + make_interval(mins => r.puffer) > r.beginn)
     and not exists (
           select 1 from public.termin_sperren x
            where x.besitzer = p_besitzer
              and x.von < r.ende
              and x.bis > r.beginn)
   order by r.beginn;
$$;

-- Was der Kunde von der Buchungsseite sieht — dazu der Hinweis zum Besuch zu Hause.
create or replace function public.termin_seite(p_kennung text)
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
           'zuhause_hinweis', s.zuhause_hinweis,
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

-- ---------------------------------------------------------------------------
-- Anfragen, bestaetigen, absagen
-- ---------------------------------------------------------------------------

-- Fragt eine freie Zeit an. hint nennt den Grund einer Ablehnung:
-- seite, art, name, email, telefon, kontakt, adresse, nachricht, belegt, doppelt, limit.
create function public.termin_anfragen(
  p_kennung   text,
  p_beginn    timestamptz,
  p_art       text,
  p_name      text,
  p_email     text default '',
  p_telefon   text default '',
  p_nachricht text default '',
  p_adresse   text default '',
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
  v_adresse   text := btrim(coalesce(p_adresse, ''));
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
  -- Die Anschrift nur, wo der Berater sie braucht: beim Besuch zu Hause.
  if p_art = 'zuhause' then
    if char_length(v_adresse) not between 5 and 300 then
      raise exception 'Fuer den Termin zu Hause fehlt die Anschrift' using errcode = '22023', hint = 'adresse';
    end if;
  else
    v_adresse := '';
  end if;
  if char_length(v_nachricht) > 500 then
    raise exception 'Nachricht zu lang' using errcode = '22023', hint = 'nachricht';
  end if;

  -- Ein ausgefuelltes verstecktes Feld verraet ein Programm: so tun, als ob.
  if coalesce(p_falle, '') <> '' then
    return jsonb_build_object('beginn', p_beginn, 'ende', p_beginn + make_interval(mins => v_s.dauer),
                              'art', p_art, 'status', 'angefragt', 'absage', gen_random_uuid());
  end if;

  -- Je Berater nacheinander — derselbe Riegel wie in termin_buchen.
  perform pg_advisory_xact_lock(hashtextextended('termin:' || v_s.besitzer::text, 0));

  -- Gegen Massenanfragen: hoechstens 40 in der Stunde je Seite, 400 insgesamt.
  if (select count(*) from public.termin_buchungen b
       where b.besitzer = v_s.besitzer and b.erstellt_am > now() - interval '1 hour') >= 40
     or (select count(*) from public.termin_buchungen b
          where b.erstellt_am > now() - interval '1 hour') >= 400 then
    raise exception 'Zu viele Anfragen in kurzer Zeit' using errcode = 'P0001', hint = 'limit';
  end if;
  -- Hoechstens zwei offene Termine je Kontakt, angefragt oder fest.
  if (select count(*) from public.termin_buchungen b
       where b.besitzer = v_s.besitzer and b.status in ('angefragt', 'bestaetigt', 'gebucht') and b.beginn > now()
         and ((v_email <> '' and b.email = v_email) or (v_telefon <> '' and b.telefon = v_telefon))) >= 2 then
    raise exception 'Mit diesen Kontaktdaten sind schon zwei Termine offen' using errcode = 'P0001', hint = 'doppelt';
  end if;

  v_tag := (p_beginn at time zone 'Europe/Berlin')::date;
  select t.ende into v_ende from privat.termin_slots(v_s.besitzer, v_tag, v_tag) t where t.beginn = p_beginn;
  if not found then
    raise exception 'Diese Zeit ist nicht mehr frei' using errcode = 'P0001', hint = 'belegt';
  end if;

  begin
    insert into public.termin_buchungen (besitzer, beginn, ende, art, name, email, telefon, nachricht, adresse, status)
    values (v_s.besitzer, p_beginn, v_ende, p_art, v_name, v_email, v_telefon, v_nachricht, v_adresse, 'angefragt')
    returning absage_code into v_code;
  exception when exclusion_violation then
    raise exception 'Diese Zeit ist nicht mehr frei' using errcode = 'P0001', hint = 'belegt';
  end;

  return jsonb_build_object('beginn', p_beginn, 'ende', v_ende, 'art', p_art, 'status', 'angefragt', 'absage', v_code);
end;
$$;

-- Der Berater bestaetigt eine eigene Anfrage. true, wenn bestaetigt wurde.
create function public.termin_anfrage_bestaetigen(p_id uuid)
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
     set status = 'bestaetigt', bestaetigt_am = now()
   where b.id = p_id and b.besitzer = auth.uid() and b.status = 'angefragt';
  return found;
end;
$$;

-- Was der Kunde ueber seinen Link sieht — jetzt auch, ob der Termin bestaetigt
-- ist und wer abgesagt hat. Weiterhin keine Angaben des Kunden.
create or replace function public.termin_absage_ansehen(p_code uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
           'beginn',        b.beginn,
           'ende',          b.ende,
           'art',           b.art,
           'status',        b.status,
           'bestaetigt',    b.bestaetigt_am is not null,
           'abgesagt_von',  b.abgesagt_von,
           'vorbei',        b.beginn <= now(),
           'kennung',       s.kennung,
           'titel',         coalesce(s.titel, ''),
           'name',          coalesce(nullif(btrim(s.name), ''), nullif(btrim(p.berater), ''), ''),
           'firma',         coalesce(s.firma, ''),
           'telefon',       coalesce(s.telefon, ''),
           'email',         coalesce(s.email, ''),
           'ort',           coalesce(s.ort, ''),
           'video_hinweis', coalesce(s.video_hinweis, ''),
           'farbe',         p.farbe)
    from public.termin_buchungen b
    left join public.termin_seiten s on s.besitzer = b.besitzer
    left join public.berater_profil p on p.besitzer = b.besitzer
   where b.absage_code = p_code;
$$;

-- Der Kunde zieht seine Anfrage zurueck oder sagt seinen Termin ab.
create or replace function public.termin_absagen(p_code uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.termin_buchungen b
     set status = 'abgesagt', abgesagt_am = now(), abgesagt_von = 'kunde'
   where b.absage_code = p_code and b.status in ('angefragt', 'bestaetigt', 'gebucht') and b.beginn > now();
  return found;
end;
$$;

-- Der Berater lehnt eine Anfrage ab oder sagt einen eigenen Termin ab.
create or replace function public.termin_buchung_absagen(p_id uuid)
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
   where b.id = p_id and b.besitzer = auth.uid() and b.status in ('angefragt', 'bestaetigt', 'gebucht');
  return found;
end;
$$;

-- Die Absage durch den Kunden meldet sich beim Berater — auch, wenn er eine
-- Anfrage zurueckzieht.
drop trigger termin_absage_melden on public.termin_buchungen;
create trigger termin_absage_melden
  after update of status on public.termin_buchungen
  for each row
  when (old.status in ('angefragt', 'bestaetigt', 'gebucht') and new.status = 'abgesagt' and new.abgesagt_von = 'kunde')
  execute function privat.termin_buchung_melden();

-- ---------------------------------------------------------------------------
-- Rechte an den Funktionen
-- ---------------------------------------------------------------------------

revoke all on function privat.termin_buchung_vorbereiten() from public;

revoke all on function public.termin_anfragen(text, timestamptz, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.termin_anfrage_bestaetigen(uuid)                                            from public, anon, authenticated;

grant execute on function public.termin_anfragen(text, timestamptz, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.termin_anfrage_bestaetigen(uuid)                                            to authenticated;
