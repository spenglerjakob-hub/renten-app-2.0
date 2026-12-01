-- Start der Abo-Pflicht fuer NEUE Konten — alle bestehenden bleiben frei.
--
-- AB DEM EINSPIELEN: Wer sich neu registriert, nutzt `testtage` (30) Tage
-- lang alles (`mein_zugang`: quelle 'test'), danach ohne Paket nichts mehr
-- (Sperrseite; eigene Daten lesen, als Datei holen und loeschen geht weiter).
-- Bis dahin hatte jedes Konto unbefristet vollen Zugang (quelle 'vorab').
--
-- BESTANDSSCHUTZ: Jedes Konto, das es beim Einspielen gibt, bekommt den
-- Freizugang 'bestand' — dauerhaft alles, wie schon die Konten vom Oktober
-- 2026 (…_abo.sql). Wer schon einen Freizugang hat (Betreiber, Bestand,
-- Partner), behaelt ihn unveraendert.
-- AUSNAHME: Zugaenge einer Agentur. Ihr Umfang (Vorsorgemodelle und
-- Mitarbeiterberatung) haengt an der Agentur, ist unbefristet und vom Start
-- unabhaengig — ein Freizugang wuerde ihn auf alles ERWEITERN, nicht
-- erhalten. Sie bleiben also, wie sie sind.
--
-- NOCH NICHT: Buchen fuer alle (`zahlung_nur_betreiber` bleibt true) und die
-- neue Fassung der Nutzungsbedingungen — beides folgt nach der rechtlichen
-- Klaerung. Wessen Testphase vorher endet, sieht auf der Sperrseite "Die
-- Buchung wird gerade eingerichtet"; spaetestens dann muss die Buchung offen
-- sein (README, "Livegang", Schritt 8) oder das Konto einen Freizugang haben.
--
-- ZURUECK (alle wieder unbefristet frei):
--   update privat.einstellungen set abo_pflicht_ab = null where id;
-- Die Freizugaenge duerfen dabei bleiben.

-- Erst der Schutz, dann der Start — in dieser Reihenfolge, damit kein
-- bestehendes Konto auch nur fuer einen Augenblick in die Testphase faellt.
insert into privat.freizugaenge (nutzer, grund)
select u.id, 'bestand'
  from auth.users u
 where not exists (select 1 from privat.bav_agentur_mitglieder am where am.nutzer = u.id)
on conflict (nutzer) do nothing;

-- Nur, wenn noch kein Start gesetzt ist — ein bewusst gesetztes Datum bleibt.
update privat.einstellungen set abo_pflicht_ab = now() where id and abo_pflicht_ab is null;
