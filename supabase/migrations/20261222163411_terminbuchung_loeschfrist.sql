-- Terminbuchung: feste Loeschfrist.
--
-- WARUM. Buchungen blieben bisher liegen, bis der Berater sie loescht — also
-- womoeglich fuer immer. Darin stehen Name, Telefon oder E-Mail und eine
-- Nachricht des Kunden. Die Buchungsseite und die Datenschutzerklaerung nennen
-- deshalb eine Hoechstdauer: 90 Tage nach dem Termin. Diese Migration setzt
-- sie durch.
--
-- WAS GELOESCHT WIRD, taeglich um 03:43 Uhr (UTC):
--   1. Buchungen, deren Termin vor mehr als 90 Tagen zu Ende war — gebuchte
--      wie abgesagte.
--   2. Sperrzeiten, die vor mehr als 90 Tagen abgelaufen sind. Sie wirken
--      laengst nicht mehr, ihre Notiz kann aber einen Namen enthalten, und
--      sie zaehlten sonst weiter gegen die Grenze von 300 je Konto.

-- Im nicht veroeffentlichten Schema `privat`: nicht als /rest/v1/rpc/… aufrufbar.
create or replace function privat.termin_aufraeumen()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  geloescht integer := 0;
  n integer;
begin
  delete from public.termin_buchungen b
   where b.ende < now() - interval '90 days';
  get diagnostics n = row_count;
  geloescht := geloescht + n;

  delete from public.termin_sperren s
   where s.bis < now() - interval '90 days';
  get diagnostics n = row_count;
  geloescht := geloescht + n;

  return geloescht;
end;
$$;

revoke all on function privat.termin_aufraeumen() from public, anon, authenticated;

-- Benannter Job: ein erneutes Einspielen ersetzt ihn, statt einen zweiten
-- anzulegen.
select cron.schedule('termin-aufraeumen', '43 3 * * *', $$select privat.termin_aufraeumen()$$);
