-- Rueckmeldungen mit Anhang: die Angaben des Falls und ein Bild.
--
-- WOZU. Eine Frage zu einer Rechnung laesst sich nur beantworten, wenn man
-- den Fall sieht. Wer „Feedback geben“ nutzt, kann deshalb per Haken die
-- Angaben des Falls mitsenden, an dem er gerade arbeitet — OHNE NAMEN, die
-- Anwendung nimmt sie vor dem Senden heraus — und ein Bild anhaengen (ein
-- Bildschirmfoto), verkleinert auf einige hundert Kilobyte.
--
-- WO ES LIEGT. Beides in der Zeile der Rueckmeldung, kein eigener Speicher:
-- Der Anhang geht mit der Rueckmeldung und mit dem Konto (ON DELETE CASCADE),
-- und es bleibt nichts Verwaistes zurueck. Lesen kann ihn nur der Betreiber,
-- ueber `rueckmeldung_anhang`; die Liste der Rueckmeldungen traegt ihn nicht
-- mit, nur ob es einen gibt.
--
-- WIE LANGE. Der Anhang enthaelt Angaben ueber Kunden des Beraters. Er wird
-- 90 Tage nach der Rueckmeldung von selbst entfernt (naechtlicher Job); die
-- Rueckmeldung selbst bleibt. Der Betreiber kann ihn frueher loeschen.
--
-- ABWAERTSKOMPATIBEL: Test- und Live-Seite teilen diese Datenbank.
--   * `rueckmeldung_senden` bekommt zwei Parameter MIT Vorgabe. Die alte
--     Fassung weicht (zwei gleichnamige Funktionen koennte die Schnittstelle
--     bei einem Aufruf ohne die neuen Parameter nicht unterscheiden); der
--     Aufruf der Live-Seite mit vier Parametern trifft die neue.
--   * `rueckmeldungen()` liefert zwei Spalten mehr — wer sie nicht kennt,
--     liest sie nicht.
--   * `rueckmeldung_beanspruchen` nennt zusaetzlich, ob es Anhaenge gibt.

alter table privat.rueckmeldungen
  add column if not exists daten jsonb,
  add column if not exists bild  text;

alter table privat.rueckmeldungen drop constraint if exists daten_objekt;
alter table privat.rueckmeldungen add constraint daten_objekt check (
  daten is null or (jsonb_typeof(daten) = 'object' and octet_length(daten::text) <= 300000)
);
-- Ein Bild als Data-URL: PNG, JPEG oder WebP, hoechstens rund 500 kB.
alter table privat.rueckmeldungen drop constraint if exists bild_form;
alter table privat.rueckmeldungen add constraint bild_form check (
  bild is null or (char_length(bild) <= 700000 and bild ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$')
);

comment on column privat.rueckmeldungen.daten is
  'Die Angaben des Falls zur Rueckmeldung, ohne Namen — nur auf Wunsch des Absenders. Nach 90 Tagen entfernt.';
comment on column privat.rueckmeldungen.bild is
  'Ein Bild zur Rueckmeldung als Data-URL — nur auf Wunsch des Absenders. Nach 90 Tagen entfernt.';

-- ---------------------------------------------------------------------------
-- Senden: wie bisher, dazu der Anhang. Ein Bild allein genuegt als Inhalt.
-- ---------------------------------------------------------------------------
drop function if exists public.rueckmeldung_senden(integer, text, boolean, text);

create or replace function public.rueckmeldung_senden(
  p_bewertung integer, p_text text, p_kontakt_ok boolean default false, p_seite text default '',
  p_daten jsonb default null, p_bild text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  if p_bewertung is not null and p_bewertung not between 1 and 5 then
    raise exception 'Bewertung von 1 bis 5' using errcode = '22023';
  end if;
  if p_bewertung is null and coalesce(trim(p_text), '') = '' and p_bild is null then
    raise exception 'Leere Rueckmeldung' using errcode = '22023';
  end if;
  -- Eigene Meldungen statt der Pruefregeln der Tabelle: Die Anwendung sagt dem Absender, woran es liegt.
  if p_daten is not null and (jsonb_typeof(p_daten) <> 'object' or octet_length(p_daten::text) > 300000) then
    raise exception 'Anhang zu gross: Daten' using errcode = '22023';
  end if;
  if p_bild is not null and (char_length(p_bild) > 700000
       or p_bild !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$') then
    raise exception 'Anhang zu gross: Bild' using errcode = '22023';
  end if;
  -- Gegen Versehen und Missbrauch: hoechstens zehn am Tag.
  if (select count(*) from privat.rueckmeldungen r
       where r.nutzer = auth.uid() and r.erstellt_am > now() - interval '1 day') >= 10 then
    raise exception 'Zu viele Rueckmeldungen an einem Tag' using errcode = 'P0001';
  end if;
  insert into privat.rueckmeldungen (nutzer, bewertung, text, kontakt_ok, seite, daten, bild)
  values (auth.uid(), p_bewertung, left(coalesce(trim(p_text), ''), 4000), coalesce(p_kontakt_ok, false),
          left(coalesce(p_seite, ''), 200), p_daten, p_bild);
end;
$$;

revoke all on function public.rueckmeldung_senden(integer, text, boolean, text, jsonb, text) from public, anon;
grant execute on function public.rueckmeldung_senden(integer, text, boolean, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Die Liste des Betreibers: ob es einen Anhang gibt — nicht der Anhang selbst.
-- ---------------------------------------------------------------------------
drop function if exists public.rueckmeldungen();

create or replace function public.rueckmeldungen()
returns table (id uuid, erstellt_am timestamptz, email text, bewertung smallint, text text,
               kontakt_ok boolean, seite text, fruehstarter boolean, hat_daten boolean, hat_bild boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.erstellt_am, u.email::text, r.bewertung, r.text, r.kontakt_ok, r.seite,
         exists (select 1 from privat.fruehstarter f where f.nutzer = r.nutzer),
         r.daten is not null, r.bild is not null
    from privat.rueckmeldungen r
    join auth.users u on u.id = r.nutzer
   where privat.ist_betreiber()
   order by r.erstellt_am desc
   limit 100;
$$;

revoke all on function public.rueckmeldungen() from public, anon;
grant execute on function public.rueckmeldungen() to authenticated;

-- Der Anhang einer Rueckmeldung — nur fuer den Betreiber, einzeln abgerufen.
create or replace function public.rueckmeldung_anhang(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('daten', r.daten, 'bild', r.bild)
    from privat.rueckmeldungen r
   where r.id = p_id and privat.ist_betreiber();
$$;

revoke all on function public.rueckmeldung_anhang(uuid) from public, anon;
grant execute on function public.rueckmeldung_anhang(uuid) to authenticated;

-- Den Anhang vorzeitig entfernen (die Frage ist beantwortet) — die Rueckmeldung bleibt.
create or replace function public.rueckmeldung_anhang_loeschen(p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not privat.ist_betreiber() then
    raise exception 'Nur der Betreiber' using errcode = '42501';
  end if;
  update privat.rueckmeldungen set daten = null, bild = null
   where id = p_id and (daten is not null or bild is not null);
  return found;
end;
$$;

revoke all on function public.rueckmeldung_anhang_loeschen(uuid) from public, anon;
grant execute on function public.rueckmeldung_anhang_loeschen(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Die Mail an den Betreiber nennt, ob ein Anhang dabei ist (er selbst steht
-- nur in der Liste unter „Abo & Team“ — nicht in der Mail).
-- ---------------------------------------------------------------------------
create or replace function public.rueckmeldung_beanspruchen(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_r privat.rueckmeldungen%rowtype;
begin
  update privat.rueckmeldungen set benachrichtigt_am = now()
   where id = p_id and benachrichtigt_am is null
  returning * into v_r;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id',           v_r.id,
    'erstellt_am',  v_r.erstellt_am,
    'bewertung',    v_r.bewertung,
    'text',         v_r.text,
    'kontakt_ok',   v_r.kontakt_ok,
    'seite',        v_r.seite,
    'hat_daten',    v_r.daten is not null,
    'hat_bild',     v_r.bild is not null,
    'autor',        (select u.email::text from auth.users u where u.id = v_r.nutzer),
    'fruehstarter', exists (select 1 from privat.fruehstarter f where f.nutzer = v_r.nutzer),
    'betreiber',    coalesce((select jsonb_agg(u.email::text)
                                from privat.freizugaenge f join auth.users u on u.id = f.nutzer
                               where f.grund = 'betreiber'), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.rueckmeldung_beanspruchen(uuid) from public, anon, authenticated;
grant execute on function public.rueckmeldung_beanspruchen(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Nachts aufraeumen: Anhaenge, die aelter als 90 Tage sind. Benannter Job —
-- erneutes Einspielen ersetzt ihn.
-- ---------------------------------------------------------------------------
create or replace function privat.rueckmeldung_anhaenge_aufraeumen()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update privat.rueckmeldungen set daten = null, bild = null
   where erstellt_am < now() - interval '90 days' and (daten is not null or bild is not null);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function privat.rueckmeldung_anhaenge_aufraeumen() from public, anon, authenticated;

select cron.schedule(
  'rueckmeldung-anhaenge-aufraeumen',
  '41 3 * * *',
  $$select privat.rueckmeldung_anhaenge_aufraeumen()$$
);
