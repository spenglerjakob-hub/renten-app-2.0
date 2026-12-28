-- Nachweis der Terminanfrage (Migration terminanfrage): anfragen statt buchen,
-- bestaetigen durch den Berater, Termin beim Kunden zu Hause — und dass die
-- Direktbuchung der bisherigen Seite (termin_buchen) daneben weiter geht.
--
-- Laeuft in EINEM Block, der am Ende absichtlich mit einem Fehler abbricht:
-- Die Datenbank rollt dadurch alles zurueck — Testkonten, Buchungsseite,
-- Anfragen und die Aufrufe in der pg_net-Warteschlange (es geht also keine
-- E-Mail hinaus). Die Fehlermeldung enthaelt das Ergebnis.
-- Ausfuehren im SQL-Editor des Projekts.
--
-- Erwartung: jede Zeile beginnt mit OK.

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-4000-8000-0000000000e1';  -- Berater mit Buchungsseite
  b constant uuid := 'bbbbbbbb-0000-4000-8000-0000000000e2';  -- ein anderer Berater
  kennung constant text := 'zz-nachweis-anfrage';
  ergebnis text := '';
  tag date := (now() at time zone 'Europe/Berlin')::date + 3;
  s1 timestamptz; s2 timestamptz; s3 timestamptz; s4 timestamptz; s5 timestamptz; s6 timestamptz;
  zeiten jsonb := '{}'::jsonb;
  j jsonb; n int; hinweis text; zustand text; wahr boolean;
  code1 uuid; code2 uuid; code3 uuid; code4 uuid; id1 uuid; id3 uuid;
  vorher bigint; nachher bigint; eintrag text;
  i int;
  utc constant text := 'YYYY-MM-DD"T"HH24:MI:SS"Z"';
begin
  s1 := (tag + time '09:00') at time zone 'Europe/Berlin';
  s2 := (tag + time '09:30') at time zone 'Europe/Berlin';
  s3 := (tag + time '10:00') at time zone 'Europe/Berlin';
  s4 := (tag + time '10:30') at time zone 'Europe/Berlin';
  s5 := (tag + time '11:00') at time zone 'Europe/Berlin';
  s6 := (tag + time '11:30') at time zone 'Europe/Berlin';
  for i in 1..7 loop
    zeiten := zeiten || jsonb_build_object(i::text, '[["09:00","12:00"]]'::jsonb);
  end loop;

  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-anfrage@test.invalid', 'x', now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-anfrage@test.invalid', 'x', now(), now());

  -- ------------------------------------------------------------------------
  -- Der Berater bietet Termine im Buero, beim Kunden zu Hause und am Telefon an
  -- ------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.termin_seiten (kennung, aktiv, name, firma, arten, ort, zuhause_hinweis, dauer, puffer, vorlauf_stunden, zeiten)
    values (kennung, true, 'Max Mustermann', 'Agentur Mustermann', '{vor_ort,zuhause,telefon}', 'Hauptstrasse 1', 'Im Umkreis von 30 km', 30, 0, 0, zeiten);
  begin
    update public.termin_seiten set arten = '{vor_ort,besuch}' where besitzer = a;
    ergebnis := ergebnis || E'\nFEHLER 1 unbekannte Terminart angenommen';
  exception when check_violation then
    update public.termin_seiten set arten = '{vor_ort,zuhause,telefon,video}' where besitzer = a;
    update public.termin_seiten set arten = '{vor_ort,zuhause,telefon}' where besitzer = a;
    ergebnis := ergebnis || E'\nOK 1 die Seite nimmt die vier Terminarten an, eine unbekannte nicht';
  end;

  -- ------------------------------------------------------------------------
  -- Der Kunde (ohne Anmeldung) fragt an
  -- ------------------------------------------------------------------------
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);

  j := public.termin_seite(kennung);
  ergebnis := ergebnis || E'\n' || case when j -> 'arten' = '["vor_ort","zuhause","telefon"]'::jsonb and j ->> 'zuhause_hinweis' = 'Im Umkreis von 30 km'
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 2 der Kunde sieht die Art „zu Hause“ mit ihrem Hinweis';

  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  j := public.termin_anfragen(kennung, s1, 'zuhause', '  Erika Beispiel ', 'Erika@Example.de', '', 'Bitte klingeln.', '  Musterweg 3, 12345 Musterstadt ');
  code1 := (j ->> 'absage')::uuid;
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select t.id into id1 from public.termin_buchungen t where t.absage_code = code1;
  select q.url || ' ' || convert_from(q.body, 'utf8') into eintrag from net.http_request_queue q order by q.id desc limit 1;
  select count(*) into n from public.termin_buchungen t
   where t.id = id1 and t.besitzer = a and t.beginn = s1 and t.ende = s2 and t.status = 'angefragt' and t.bestaetigt_am is null
     and t.name = 'Erika Beispiel' and t.email = 'erika@example.de' and t.adresse = 'Musterweg 3, 12345 Musterstadt';
  ergebnis := ergebnis || E'\n' || case when n = 1 and j ->> 'status' = 'angefragt' and (j ->> 'ende')::timestamptz = s2
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 3 Anfrage angelegt: Status angefragt, nicht bestaetigt, Anschrift gespeichert';
  ergebnis := ergebnis || E'\n' || case when nachher = vorher + 1
      and eintrag like '%/functions/v1/termin-benachrichtigung%' and eintrag like '%' || id1::text || '%'
      and eintrag not like '%Erika%' and eintrag not like '%Musterweg%'
    then 'OK' else 'FEHLER' end || ' 4 die Anfrage ruft die Benachrichtigung auf — nur mit ihrer Kennung';
  perform set_config('role', 'anon', true);

  hinweis := '';
  begin perform public.termin_anfragen(kennung, s2, 'zuhause', 'Hans Muster', 'hans@example.de', '', '', '  '); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'adresse' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 5 zu Hause ohne Anschrift abgelehnt';

  j := public.termin_anfragen(kennung, s2, 'telefon', 'Hans Muster', '', '0172 1111111', '', 'Irgendwo 1, 99999 Nirgends');
  code2 := (j ->> 'absage')::uuid;
  perform set_config('role', 'postgres', true);
  select t.adresse into zustand from public.termin_buchungen t where t.absage_code = code2;
  ergebnis := ergebnis || E'\n' || case when zustand = '' then 'OK' else 'FEHLER (' || zustand || ')' end || ' 6 bei jeder anderen Art wird keine Anschrift gespeichert';
  perform set_config('role', 'anon', true);

  -- Eine Anfrage belegt ihre Zeit — fuer weitere Anfragen und fuer die Direktbuchung der bisherigen Seite
  j := public.termin_freie_zeiten(kennung, tag, tag);
  hinweis := '';
  begin perform public.termin_anfragen(kennung, s1, 'telefon', 'Zweite Anfrage', '', '0172 2222222'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  zustand := hinweis;
  hinweis := '';
  begin perform public.termin_buchen(kennung, s1, 'telefon', 'Direkt Gebucht', '', '0172 3333333'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when jsonb_array_length(j) = 4
      and not (j @> to_jsonb(to_char(s1 at time zone 'UTC', utc))) and not (j @> to_jsonb(to_char(s2 at time zone 'UTC', utc)))
      and zustand = 'belegt' and hinweis = 'belegt'
    then 'OK' else 'FEHLER (' || j::text || ' ' || zustand || '/' || hinweis || ')' end || ' 7 angefragte Zeiten sind nicht mehr frei — weder fuer eine Anfrage noch fuer eine Direktbuchung';

  -- Was der Kunde ueber seinen Link sieht
  j := public.termin_absage_ansehen(code1);
  ergebnis := ergebnis || E'\n' || case when j ->> 'status' = 'angefragt' and j ->> 'bestaetigt' = 'false' and j ->> 'art' = 'zuhause'
      and j::text not like '%Erika%' and j::text not like '%example.de%' and j::text not like '%Musterweg%' and j::text not like '%klingeln%'
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 8 der Link zeigt: angefragt, nicht bestaetigt — ohne Angaben des Kunden, auch ohne die Anschrift';

  begin
    perform public.termin_anfrage_bestaetigen(id1);
    ergebnis := ergebnis || E'\nFEHLER 9 Kunde ruft das Bestaetigen auf';
  exception when insufficient_privilege then
    ergebnis := ergebnis || E'\nOK 9 das Bestaetigen ist fuer den Kunden gesperrt';
  end;

  -- Das versteckte Feld: so tun, als ob — aber nichts anlegen
  j := public.termin_anfragen(kennung, s3, 'telefon', 'Programm', '', '0172 9999999', '', '', 'ausgefuellt');
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.termin_buchungen t where t.name = 'Programm';
  ergebnis := ergebnis || E'\n' || case when n = 0 and (j -> 'absage') is not null and j ->> 'status' = 'angefragt' then 'OK' else 'FEHLER' end
    || ' 10 ausgefuelltes verstecktes Feld: Antwort wie angefragt, aber keine Anfrage';

  -- ------------------------------------------------------------------------
  -- Der Berater bestaetigt oder lehnt ab
  -- ------------------------------------------------------------------------
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.termin_buchungen;
  ergebnis := ergebnis || E'\n' || case when n = 0 and not public.termin_anfrage_bestaetigen(id1)
    then 'OK' else 'FEHLER' end || ' 11 ein anderer Berater sieht die Anfrage nicht und bestaetigt sie nicht';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.termin_buchungen t where t.id = id1 and t.adresse = 'Musterweg 3, 12345 Musterstadt' and t.status = 'angefragt';
  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'authenticated', true);
  wahr := public.termin_anfrage_bestaetigen(id1);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select t.status || case when t.bestaetigt_am is not null then '+' else '-' end into zustand from public.termin_buchungen t where t.id = id1;
  perform set_config('role', 'authenticated', true);
  ergebnis := ergebnis || E'\n' || case when n = 1 and wahr and zustand = 'bestaetigt+' and nachher = vorher and not public.termin_anfrage_bestaetigen(id1)
    then 'OK' else 'FEHLER (' || n || '/' || zustand || ')' end || ' 12 der Berater sieht die Anschrift und bestaetigt — einmal, ohne Mail an sich selbst';

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := public.termin_absage_ansehen(code1);
  ergebnis := ergebnis || E'\n' || case when j ->> 'status' = 'bestaetigt' and j ->> 'bestaetigt' = 'true'
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 13 der Link zeigt jetzt: bestaetigt';

  -- Der Kunde sagt den bestaetigten Termin ab
  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  wahr := public.termin_absagen(code1);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  select t.status || '/' || t.abgesagt_von || case when t.bestaetigt_am is not null then '+' else '-' end into zustand from public.termin_buchungen t where t.id = id1;
  perform set_config('role', 'anon', true);
  j := public.termin_freie_zeiten(kennung, tag, tag);
  ergebnis := ergebnis || E'\n' || case when wahr and zustand = 'abgesagt/kunde+' and nachher = vorher + 1
      and j @> to_jsonb(to_char(s1 at time zone 'UTC', utc)) and not public.termin_absagen(code1)
    then 'OK' else 'FEHLER (' || zustand || ')' end || ' 14 der Kunde sagt den bestaetigten Termin ab: gemeldet, die Zeit ist wieder frei';

  -- Der Kunde zieht eine offene Anfrage zurueck
  perform set_config('role', 'postgres', true);
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  wahr := public.termin_absagen(code2);
  j := public.termin_absage_ansehen(code2);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  ergebnis := ergebnis || E'\n' || case when wahr and nachher = vorher + 1
      and j ->> 'status' = 'abgesagt' and j ->> 'abgesagt_von' = 'kunde' and j ->> 'bestaetigt' = 'false'
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 15 der Kunde zieht eine Anfrage zurueck: gemeldet, als nie bestaetigt erkennbar';

  -- Der Berater lehnt eine Anfrage ab
  j := public.termin_anfragen(kennung, s3, 'vor_ort', 'Vera Vorort', 'vera@example.de');
  code3 := (j ->> 'absage')::uuid;
  perform set_config('role', 'postgres', true);
  select t.id into id3 from public.termin_buchungen t where t.absage_code = code3;
  select count(*) into vorher from net.http_request_queue;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  wahr := public.termin_buchung_absagen(id3);
  perform set_config('role', 'postgres', true);
  select count(*) into nachher from net.http_request_queue;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := public.termin_absage_ansehen(code3);
  ergebnis := ergebnis || E'\n' || case when wahr and nachher = vorher
      and j ->> 'status' = 'abgesagt' and j ->> 'abgesagt_von' = 'berater' and j ->> 'bestaetigt' = 'false'
      and public.termin_freie_zeiten(kennung, tag, tag) @> to_jsonb(to_char(s3 at time zone 'UTC', utc))
    then 'OK' else 'FEHLER (' || j::text || ')' end || ' 16 der Berater lehnt ab: der Link zeigt es, die Zeit ist wieder frei';

  -- Hoechstens zwei offene Termine je Kontakt — Anfragen zaehlen mit
  perform public.termin_anfragen(kennung, s3, 'telefon', 'Otto Oft', '', '0171 5555555');
  perform public.termin_anfragen(kennung, s4, 'telefon', 'Otto Oft', '', '0171 5555555');
  hinweis := '';
  begin perform public.termin_anfragen(kennung, s5, 'telefon', 'Otto Oft', '', '0171 5555555'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'doppelt' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 17 dritte offene Anfrage mit denselben Kontaktdaten abgelehnt';

  -- ------------------------------------------------------------------------
  -- Die bisherige Seite bucht bis zur Freigabe weiter direkt
  -- ------------------------------------------------------------------------
  j := public.termin_buchen(kennung, s5, 'telefon', 'Dora Direkt', '', '0171 6666666');
  code4 := (j ->> 'absage')::uuid;
  perform set_config('role', 'postgres', true);
  select t.status || case when t.bestaetigt_am is not null then '+' else '-' end into zustand from public.termin_buchungen t where t.absage_code = code4;
  perform set_config('role', 'anon', true);
  j := public.termin_absage_ansehen(code4);
  ergebnis := ergebnis || E'\n' || case when zustand = 'gebucht+' and j ->> 'status' = 'gebucht' and j ->> 'bestaetigt' = 'true'
      and public.termin_absagen(code4)
    then 'OK' else 'FEHLER (' || zustand || ' ' || j::text || ')' end || ' 18 die Direktbuchung geht weiter: sofort fest, vom Kunden absagbar';

  zustand := '';
  begin
    perform public.termin_buchen(kennung, s6, 'zuhause', 'Dora Direkt', 'dora@example.de');
    zustand := 'angelegt';
  exception when check_violation then zustand := 'abgelehnt';
  end;
  ergebnis := ergebnis || E'\n' || case when zustand = 'abgelehnt' then 'OK' else 'FEHLER (' || zustand || ')' end
    || ' 19 zu Hause laesst sich nicht direkt buchen — ohne Anschrift nimmt die Tabelle es nicht';

  -- Entwurf: nichts anfragbar
  perform set_config('role', 'postgres', true);
  update public.termin_seiten set aktiv = false where besitzer = a;
  perform set_config('role', 'anon', true);
  hinweis := '';
  begin perform public.termin_anfragen(kennung, s6, 'telefon', 'Hans Muster', '', '0172 1111111'); exception when others then get stacked diagnostics hinweis = pg_exception_hint; end;
  ergebnis := ergebnis || E'\n' || case when hinweis = 'seite' then 'OK' else 'FEHLER (' || hinweis || ')' end || ' 20 auf einer Seite im Entwurf laesst sich nichts anfragen';

  -- ------------------------------------------------------------------------
  -- Sicherungen in der Datenbank selbst
  -- ------------------------------------------------------------------------
  perform set_config('role', 'postgres', true);
  update public.termin_seiten set aktiv = true where besitzer = a;
  zustand := '';
  begin
    insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon, status)
      values (a, s3 + interval '10 minutes', s3 + interval '40 minutes', 'telefon', 'Ueberschneidung', '0172 4444444', 'angefragt');
    zustand := 'angelegt';
  exception when exclusion_violation then zustand := 'verhindert';
  end;
  insert into public.termin_buchungen (besitzer, beginn, ende, art, name, telefon, status, abgesagt_am, abgesagt_von)
    values (a, s3 + interval '10 minutes', s3 + interval '40 minutes', 'telefon', 'Abgesagt daneben', '0172 4444444', 'abgesagt', now(), 'berater');
  ergebnis := ergebnis || E'\n' || case when zustand = 'verhindert' then 'OK' else 'FEHLER (' || zustand || ')' end
    || ' 21 die Datenbank selbst verhindert, dass sich Anfragen ueberschneiden — abgesagte zaehlen nicht';

  ergebnis := ergebnis || E'\n' || case when
        has_function_privilege('anon', 'public.termin_anfragen(text, timestamptz, text, text, text, text, text, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.termin_anfrage_bestaetigen(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.termin_anfrage_bestaetigen(uuid)', 'execute')
    and not has_function_privilege('anon', 'privat.termin_buchung_vorbereiten()', 'execute')
    and (select bool_and(p.proconfig @> array['search_path=""']) from pg_proc p
          where p.proname in ('termin_anfragen', 'termin_anfrage_bestaetigen', 'termin_buchung_vorbereiten', 'termin_absagen', 'termin_buchung_absagen', 'termin_absage_ansehen', 'termin_seite', 'termin_slots'))
    then 'OK' else 'FEHLER' end || ' 22 Rechte: anfragen darf jeder, bestaetigen nur ein angemeldeter Berater; search_path ueberall fest';

  raise exception E'NACHWEIS (zurueckgerollt):%', ergebnis;
end $$;
