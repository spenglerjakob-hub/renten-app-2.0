-- Nachweis der Terminbuchung (Migrationen terminbuchung und terminbuchung_loeschfrist).
--
-- Laeuft in EINEM Block, der am Ende absichtlich mit einem Fehler abbricht:
-- Die Datenbank rollt dadurch alles zurueck — Testkonten, Buchungsseite,
-- Buchungen, Sperrzeiten und die Aufrufe in der pg_net-Warteschlange (es geht
-- also keine E-Mail hinaus). Die Fehlermeldung enthaelt das Ergebnis.
-- Ausfuehren im SQL-Editor des Projekts.
--
-- Erwartung: jede Zeile beginnt mit OK.

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-0000000000d1';  -- Berater mit Buchungsseite
  b constant uuid := 'bbbbbbbb-0000-4000-8000-0000000000d2';  -- ein anderer Berater
  kennung constant text := 'zz-nachweis-termin';
  ergebnis text := '';
  tag date := (now() at time zone 'Europe/Berlin')::date + 3;
  slot1 timestamptz; slot2 timestamptz; slot3 timestamptz;
  zeiten jsonb := '{}'::jsonb;
  j jsonb; n int; m int; hinweis text; code uuid; buchung uuid; wahr boolean;
  vorher bigint; nachher bigint; eintrag text;
  i int;
begin
  slot1 := (tag + time '09:00') at time zone 'Europe/Berlin';
  slot2 := (tag + time '09:30') at time zone 'Europe/Berlin';
  slot3 := (tag + time '10:00') at time zone 'Europe/Berlin';
  for i in 1..7 loop
    zeiten := zeiten || jsonb_build_object(i::text, '[["09:00","12:00"]]'::jsonb);
  end loop;

  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-termin@test.invalid', 'x', now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-termin@test.invalid', 'x', now(), now());

  -- ------------------------------------------------------------------------
  -- Der Berater richtet seine Seite ein
  -- ------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.termin_seiten (kennung, aktiv, name, firma, arten, ort, dauer, puffer, vorlauf_stunden, zeiten)
    values (kennung, true, 'Max Mustermann', 'Agentur Mustermann', '{vor_ort,telefon}', 'Hauptstrasse 1', 30, 0, 0, zeiten);
  select count(*) into n from public.termin_seiten;
  ergebnis := ergebnis || E'\n' || case when n = 1 then 'OK' else 'FEHLER' end || ' 1 Berater legt seine Seite an und sieht genau sie';

  begin
    update public.termin_seiten set zeiten = '{"1": [["09:00","12:00"],["11:00","13:00"]]}'::jsonb where besitzer = a;
    ergebnis := ergebnis || E'\nFEHLER 2 ueberschneidende Buerozeiten angenommen';
  exception when others then
    get stacked diagnostics hinweis = pg_exception_hint;
    ergebnis := ergebnis || E'\n' || case when hinweis = 'zeiten' then 'OK' else 'FEHLER (' || sqlerrm || ')' end || ' 2 ueberschneidende Buerozeiten abgelehnt';
  end;

  begin
    update public.termin_seiten set datenschutz_url = 'javascript:alert(1)' where besitzer = a;
    ergebnis := ergebnis || E'\nFEHLER 3 Link ohne https angenommen';
  exception when check_violation then
    ergebnis := ergebnis || E'\nOK 3 Links nur mit https';
  end;

  -- Ein anderer Berater sieht die Seite nicht und kann nichts in fremdem Namen anlegen
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.termin_seiten;
  begin
    insert into public.termin_sperren (besitzer, von, bis) values (a, now(), now() + interval '1 day');
    ergebnis := ergebnis || E'\nFEHLER 4 fremde Sperrzeit angelegt';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\n' || case when n = 0 then 'OK' else 'FEHLER' end || ' 4 ein anderer Berater sieht die Seite nicht und sperrt keine fremden Zeiten';
  end;

  -- ------------------------------------------------------------------------
  -- Der Kunde (ohne Anmeldung)
  -- ------------------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  begin
    select count(*) into n from public.termin_seiten;
    ergebnis := ergebnis || E'\nFEHLER 5 Kunde liest die Tabelle der Seiten';
  exception when insufficient_privilege then
    begin
      select count(*) into n from public.termin_buchungen;
      ergebnis := ergebnis || E'\nFEHLER 5 Kunde liest die Tabelle der Buchungen';
    exception when insufficient_privilege then
      ergebnis := ergebnis || E'\nOK 5 Kunde liest keine Tabelle';
    end;
  end;

  j := public.termin_seite(kennung);
  ergebnis := ergebnis || E'\n' || case when j ->> 'name' = 'Max Mustermann' and j ->> 'dauer' = '30' and (j -> 'besitzer') is null
    then 'OK' else 'FEHLER' end || ' 6 Kunde sieht die Seite, ohne die Kennung des Kontos';

  j := public.termin_freie_zeiten(kennung, tag, tag);
  ergebnis := ergebnis || E'\n' || case when jsonb_array_length(j) = 6
      and j ->> 0 = to_char(slot1 at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 7 sechs freie Zeiten zwischen 9 und 12 Uhr, die erste um 9 Uhr deutscher Zeit';

  select count(*) into vorher from net.http_request_queue;
  j := public.termin_buchen(kennung, slot1, 'telefon', '  Erika Beispiel ', '', '0171 2345678', 'Bitte Unterlagen mitbringen.');
  code := (j ->> 'absage')::uuid;
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select t.id into buchung from public.termin_buchungen t where t.absage_code = code;
  select q.url || ' ' || convert_from(q.body, 'utf8') into eintrag from net.http_request_queue q order by q.id desc limit 1;
  select count(*) into n from public.termin_buchungen t
   where t.besitzer = a and t.beginn = slot1 and t.ende = slot2 and t.name = 'Erika Beispiel' and t.status = 'gebucht';
  ergebnis := ergebnis || E'\n' || case when n = 1 and (j ->> 'ende')::timestamptz = slot2
    then 'OK' else 'FEHLER' end || ' 8 Buchung angelegt: 30 Minuten, Name ohne Leerzeichen am Rand';
  ergebnis := ergebnis || E'\n' || case when nachher = vorher + 1
      and eintrag like '%/functions/v1/termin-benachrichtigung%' and eintrag like '%' || buchung::text || '%'
      and eintrag not like '%Erika%' and eintrag not like '%2345678%'
    then 'OK' else 'FEHLER' end || ' 9 die Buchung ruft die Benachrichtigung auf — nur mit der Kennung der Buchung';
  perform set_config('role', 'anon', true);

  begin
    perform public.termin_buchen(kennung, slot1, 'telefon', 'Hans Muster', '', '0172 1111111');
    ergebnis := ergebnis || E'\nFEHLER 10 dieselbe Zeit zweimal gebucht';
  exception when others then
    get stacked diagnostics hinweis = pg_exception_hint;
    ergebnis := ergebnis || E'\n' || case when hinweis = 'belegt' then 'OK' else 'FEHLER (' || sqlerrm || ')' end || ' 10 dieselbe Zeit ist nicht zweimal buchbar';
  end;

  j := public.termin_freie_zeiten(kennung, tag, tag);
  ergebnis := ergebnis || E'\n' || case when jsonb_array_length(j) = 5
      and not (j @> to_jsonb(to_char(slot1 at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
    then 'OK' else 'FEHLER' end || ' 11 die gebuchte Zeit steht nicht mehr in der Liste';

  -- Ablehnungen mit ihrem Grund
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot2, 'vor_ort', 'Hans Muster'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'kontakt' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 12 ohne Telefon und E-Mail abgelehnt';
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot2, 'telefon', 'Hans Muster', 'hans@example.de'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'telefon' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 13 Telefontermin ohne Telefonnummer abgelehnt';
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot2, 'vor_ort', 'Hans Muster', 'hans-ohne-at'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'email' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 14 falsche E-Mail-Adresse abgelehnt';
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot2, 'video', 'Hans Muster', 'hans@example.de'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'art' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 15 nicht angebotene Terminart abgelehnt';
  hinweis := '';
  begin perform public.termin_buchen('zz-gibt-es-nicht', slot2, 'telefon', 'Hans Muster', '', '0172 1111111'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'seite' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 16 unbekannte Kennung abgelehnt';
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot1 + interval '7 minutes', 'telefon', 'Hans Muster', '', '0172 1111111'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'belegt' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 17 eine Zeit ausserhalb des Rasters abgelehnt';

  -- Das versteckte Feld: so tun, als ob — aber nichts anlegen
  j := public.termin_buchen(kennung, slot2, 'telefon', 'Programm', '', '0172 9999999', '', 'ausgefuellt');
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.termin_buchungen t where t.name = 'Programm';
  ergebnis := ergebnis || E'\n' || case when n = 0 and (j -> 'absage') is not null then 'OK' else 'FEHLER' end || ' 18 ausgefuelltes verstecktes Feld: Antwort wie gebucht, aber keine Buchung';
  perform set_config('role', 'anon', true);

  -- Hoechstens zwei offene Termine je Kontakt
  perform public.termin_buchen(kennung, slot2, 'telefon', 'Erika Beispiel', '', '0171 2345678');
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot3, 'telefon', 'Erika Beispiel', '', '0171 2345678'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'doppelt' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 19 dritter offener Termin mit denselben Kontaktdaten abgelehnt';

  -- Der Kunde schreibt nie selbst in die Tabelle
  begin
    insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon) values (a, slot3, slot3 + interval '30 minutes', 'telefon', 'Direkt', '0172 1111111');
    ergebnis := ergebnis || E'\nFEHLER 20 Kunde schreibt direkt in die Tabelle';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\nOK 20 Kunde schreibt nicht direkt in die Tabelle';
  end;
  begin
    perform privat.termin_slots(a, tag, tag);
    ergebnis := ergebnis || E'\nFEHLER 21 privat-Schema erreichbar';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\nOK 21 privat-Schema fuer den Kunden gesperrt';
  end;
  begin
    perform public.termin_buchung_absagen(buchung);
    ergebnis := ergebnis || E'\nFEHLER 22 Kunde ruft die Absage des Beraters auf';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\nOK 22 die Absage des Beraters ist fuer den Kunden gesperrt';
  end;

  -- ------------------------------------------------------------------------
  -- Absage durch den Kunden
  -- ------------------------------------------------------------------------
  j := public.termin_absage_ansehen(code);
  ergebnis := ergebnis || E'\n' || case when j ->> 'status' = 'gebucht' and j ->> 'kennung' = kennung
      and j::text not like '%Erika%' and j::text not like '%2345678%' and j::text not like '%Unterlagen%'
    then 'OK' else 'FEHLER' end || ' 23 der Absage-Link zeigt den Termin, aber keine Angaben des Kunden';
  ergebnis := ergebnis || E'\n' || case when public.termin_absage_ansehen(gen_random_uuid()) is null and not public.termin_absagen(gen_random_uuid())
    then 'OK' else 'FEHLER' end || ' 24 ein falscher Code zeigt und sagt nichts ab';

  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  wahr := public.termin_absagen(code);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select count(*) into n from public.termin_buchungen t where t.id = buchung and t.status = 'abgesagt' and t.abgesagt_von = 'kunde' and t.abgesagt_am is not null;
  ergebnis := ergebnis || E'\n' || case when wahr and n = 1 and nachher = vorher + 1 then 'OK' else 'FEHLER' end || ' 25 Kunde sagt ab: Status gesetzt, Benachrichtigung aufgerufen';
  perform set_config('role', 'anon', true);
  j := public.termin_freie_zeiten(kennung, tag, tag);
  ergebnis := ergebnis || E'\n' || case when not public.termin_absagen(code)
      and j @> to_jsonb(to_char(slot1 at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    then 'OK' else 'FEHLER' end || ' 26 die Zeit ist wieder frei, ein zweites Absagen aendert nichts';

  -- ------------------------------------------------------------------------
  -- Der Berater: Termine, Absage, Sperrzeiten, Einstellungen
  -- ------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.termin_buchungen;
  perform set_config('role', 'postgres', true);
  select t.id into buchung from public.termin_buchungen t where t.besitzer = a and t.status = 'gebucht' and t.beginn = slot2;
  perform set_config('role', 'authenticated', true);
  ergebnis := ergebnis || E'\n' || case when n = 0 and not public.termin_buchung_absagen(buchung)
    then 'OK' else 'FEHLER' end || ' 27 ein anderer Berater sieht die Termine nicht und sagt keinen ab';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.termin_buchungen;
  begin
    update public.termin_buchungen set name = 'Geaendert' where id = buchung;
    ergebnis := ergebnis || E'\nFEHLER 28 Berater aendert eine Buchung direkt';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\n' || case when n = 2 then 'OK' else 'FEHLER (' || n || ')' end || ' 28 der Berater sieht seine Termine, aendert sie aber nicht direkt';
  end;

  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'authenticated', true);
  wahr := public.termin_buchung_absagen(buchung);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select count(*) into n from public.termin_buchungen t where t.id = buchung and t.status = 'abgesagt' and t.abgesagt_von = 'berater';
  ergebnis := ergebnis || E'\n' || case when wahr and n = 1 and nachher = vorher then 'OK' else 'FEHLER' end || ' 29 Berater sagt ab — ohne Mail an sich selbst';
  perform set_config('role', 'authenticated', true);

  -- Sperrzeit: der ganze naechste Tag
  insert into public.termin_sperren (von, bis, notiz)
    values (((tag + 1)::timestamp) at time zone 'Europe/Berlin', ((tag + 2)::timestamp) at time zone 'Europe/Berlin', 'Urlaub');
  n := jsonb_array_length(public.termin_freie_zeiten(kennung, tag + 1, tag + 1));
  m := jsonb_array_length(public.termin_freie_zeiten(kennung, tag + 2, tag + 2));
  ergebnis := ergebnis || E'\n' || case when n = 0 and m = 6 then 'OK' else 'FEHLER (' || n || '/' || m || ')' end || ' 30 am gesperrten Tag ist nichts frei, am Tag danach alles';

  update public.termin_seiten set puffer = 30 where besitzer = a;
  n := jsonb_array_length(public.termin_freie_zeiten(kennung, tag + 2, tag + 2));
  update public.termin_seiten set puffer = 0, vorlauf_stunden = 720 where besitzer = a;
  m := jsonb_array_length(public.termin_freie_zeiten(kennung, tag, tag + 6));
  ergebnis := ergebnis || E'\n' || case when n = 3 and m = 0 then 'OK' else 'FEHLER (' || n || '/' || m || ')' end || ' 31 Pause halbiert die Zeiten, 30 Tage Vorlauf lassen diese Woche nichts frei';

  update public.termin_seiten set vorlauf_stunden = 0, von = tag + 2, bis = tag + 2 where besitzer = a;
  n := jsonb_array_length(public.termin_freie_zeiten(kennung, tag, tag + 6));
  ergebnis := ergebnis || E'\n' || case when n = 6 then 'OK' else 'FEHLER (' || n || ')' end || ' 32 Buchungszeitraum: nur der eine Tag ist buchbar';

  -- Entwurf: Kunden sehen nichts, der Berater seine Vorschau
  update public.termin_seiten set von = null, bis = null, aktiv = false where besitzer = a;
  j := public.termin_seite(kennung);
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  hinweis := '';
  begin perform public.termin_buchen(kennung, slot3, 'telefon', 'Hans Muster', '', '0172 1111111'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when j ->> 'aktiv' = 'false' and public.termin_seite(kennung) is null
      and jsonb_array_length(public.termin_freie_zeiten(kennung, tag, tag)) = 0 and hinweis = 'seite'
    then 'OK' else 'FEHLER' end || ' 33 Entwurf: der Berater sieht die Vorschau, Kunden sehen und buchen nichts';

  -- ------------------------------------------------------------------------
  -- Sicherungen in der Datenbank selbst
  -- ------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.termin_seiten set aktiv = true where besitzer = a;
  insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon) values (a, slot3, slot3 + interval '30 minutes', 'telefon', 'Erster', '0172 1111111');
  begin
    insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon) values (a, slot3 + interval '10 minutes', slot3 + interval '40 minutes', 'telefon', 'Zweiter', '0172 2222222');
    ergebnis := ergebnis || E'\nFEHLER 34 ueberschneidende Buchung angelegt';
  exception when exclusion_violation then
    ergebnis := ergebnis || E'\nOK 34 die Datenbank selbst verhindert ueberschneidende Buchungen';
  end;

  -- Grenze gegen Massenbuchungen: 40 in der Stunde je Seite
  insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon, status, abgesagt_am, abgesagt_von)
    select a, slot3 + make_interval(days => 10, mins => g * 30), slot3 + make_interval(days => 10, mins => g * 30 + 30),
           'telefon', 'Lauf ' || g, '0000 ' || lpad(g::text, 5, '0'), 'abgesagt', now(), 'berater'
      from generate_series(1, 40) g;
  perform set_config('role', 'anon', true);
  hinweis := '';
  begin perform public.termin_buchen(kennung, (tag + 2 + time '09:00') at time zone 'Europe/Berlin', 'telefon', 'Hans Muster', '', '0172 1111111'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'limit' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 35 nach 40 Buchungen in einer Stunde ist Schluss';

  -- ------------------------------------------------------------------------
  -- Loeschfrist (Migration terminbuchung_loeschfrist): 90 Tage nach dem Termin
  -- ------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon, status, abgesagt_am, abgesagt_von) values
    (a, now() - interval '91 days 1 hour', now() - interval '91 days', 'telefon', 'Frist alt', '0173 0000001', 'gebucht', null, null),
    (a, now() - interval '95 days 1 hour', now() - interval '95 days', 'telefon', 'Frist alt abgesagt', '0173 0000002', 'abgesagt', now() - interval '96 days', 'kunde'),
    (a, now() - interval '89 days 1 hour', now() - interval '89 days', 'telefon', 'Frist jung', '0173 0000003', 'gebucht', null, null);
  insert into public.termin_sperren (besitzer, von, bis, notiz) values
    (a, now() - interval '100 days', now() - interval '91 days', 'Frist alt'),
    (a, now() - interval '100 days', now() - interval '89 days', 'Frist jung');
  select count(*) into vorher from public.termin_buchungen t where t.besitzer = a and t.ende > now();
  n := privat.termin_aufraeumen();
  select count(*) into nachher from public.termin_buchungen t where t.besitzer = a and t.ende > now();
  select count(*) into m from public.termin_buchungen t where t.besitzer = a and t.name like 'Frist%';
  select string_agg(x.notiz, ',' order by x.notiz) into eintrag from public.termin_sperren x where x.besitzer = a;
  -- n zaehlt alles Geloeschte, auch echte alte Buchungen anderer Konten: mindestens die drei von hier.
  ergebnis := ergebnis || E'\n' || case when n >= 3 and m = 1 and nachher = vorher and vorher > 0
      and exists (select 1 from public.termin_buchungen t where t.besitzer = a and t.name = 'Frist jung')
    then 'OK' else 'FEHLER (' || n || '/' || m || '/' || vorher || '/' || nachher || ')' end
    || ' 36 Loeschfrist: Buchungen sind 90 Tage nach dem Termin weg, juengere und kommende bleiben';
  ergebnis := ergebnis || E'\n' || case when eintrag = 'Frist jung,Urlaub' then 'OK' else 'FEHLER (' || coalesce(eintrag, '') || ')' end
    || ' 37 Loeschfrist: abgelaufene Sperrzeiten ebenso, laufende und kommende bleiben';
  perform set_config('role', 'authenticated', true);
  begin
    perform privat.termin_aufraeumen();
    ergebnis := ergebnis || E'\nFEHLER 38 ein Berater ruft das Aufraeumen auf';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\nOK 38 das Aufraeumen ruft nur der taegliche Job auf';
  end;

  -- Mit dem Konto verschwindet alles
  perform set_config('role', 'postgres', true);
  delete from auth.users where id = a;
  select (select count(*) from public.termin_seiten where besitzer = a)
       + (select count(*) from public.termin_buchungen where besitzer = a)
       + (select count(*) from public.termin_sperren where besitzer = a) into n;
  ergebnis := ergebnis || E'\n' || case when n = 0 then 'OK' else 'FEHLER (' || n || ')' end || ' 39 mit dem Konto verschwinden Seite, Buchungen und Sperrzeiten';

  raise exception E'NACHWEIS (zurueckgerollt):%', ergebnis;
end $$;
