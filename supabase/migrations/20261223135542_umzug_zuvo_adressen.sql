-- Umzug auf zuvo-vorsorge.de: Die Unterschrift per Link nimmt die neuen
-- Adressen ZUSAETZLICH an.
--
-- WARUM. Ein Link zur Unterschrift merkt sich, von welcher Seite er erstellt
-- wurde (`adresse`): Dorthin fuehrt der Verweis in der Benachrichtigung an den
-- Berater. Erlaubt waren bisher nur js-rentenplaner.de und die Testseite dort —
-- ein Link, der auf der neuen Adresse erstellt wird, haette seine Adresse
-- verloren (die Funktion schreibt dann NULL).
--
-- ABWAERTSKOMPATIBEL: Die alten Adressen bleiben erlaubt. Test und Live teilen
-- die Datenbank, und die Live-Seite laeuft bis zum Umschalten unter der alten
-- Adresse weiter; Links von dort bleiben gueltig. Erst wenn unter der alten
-- Adresse nichts mehr erstellt wird, koennen sie aus der Liste.

alter table public.bav_unterschrift_links
  drop constraint bav_unterschrift_links_adresse_check;
alter table public.bav_unterschrift_links
  add constraint bav_unterschrift_links_adresse_check
  check (adresse is null or adresse in (
    'https://zuvo-vorsorge.de', 'https://test.zuvo-vorsorge.de',
    'https://js-rentenplaner.de', 'https://test.js-rentenplaner.de'));

-- Unveraendert bis auf die Liste der Adressen.
create or replace function public.bav_link_erstellen(
  p_beratung     uuid,
  p_adresse      text default null,
  p_protokoll    text default null,
  p_vereinbarung text default null,
  p_verzicht     text default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_name   text;
  v_token  text;
  v_code   text;
  v_bis    timestamptz;
  v_am     timestamptz;
begin
  select btrim(b.mitarbeiter) into v_name from public.bav_beratungen b where b.id = p_beratung;
  if not found then
    raise exception 'Diese Beratung gibt es nicht.' using errcode = '42501';
  end if;
  if v_name = '' then
    return jsonb_build_object('status', 'ohne_name');
  end if;
  if not exists (select 1 from public.bav_unterlagen u where u.beratung = p_beratung) then
    insert into public.bav_unterlagen (beratung, protokoll, vereinbarung, verzicht)
    values (p_beratung, p_protokoll, p_vereinbarung, p_verzicht);
  end if;
  if exists (select 1 from public.bav_unterschriften s where s.beratung = p_beratung and s.person = 'mitarbeiter') then
    return jsonb_build_object('status', 'unterschrieben');
  end if;

  -- Ein neuer Link ersetzt den alten.
  delete from public.bav_unterschrift_links l where l.beratung = p_beratung;

  -- gen_random_uuid nutzt den starken Zufall der Datenbank. Die ersten acht
  -- Hex-Ziffern einer UUID sind reiner Zufall (32 Bit); der Rest der Division
  -- verzerrt die Codes um weniger als ein Promille.
  v_token := replace(gen_random_uuid()::text, '-', '');
  v_code := lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint) % 1000000)::text, 6, '0');

  insert into public.bav_unterschrift_links (beratung, token_hash, code, adresse)
  values (p_beratung, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_code,
          case when p_adresse in ('https://zuvo-vorsorge.de', 'https://test.zuvo-vorsorge.de',
                                 'https://js-rentenplaner.de', 'https://test.js-rentenplaner.de') then p_adresse end)
  returning erstellt_am, gueltig_bis into v_am, v_bis;

  return jsonb_build_object('status', 'ok', 'token', v_token, 'code', v_code, 'erstellt_am', v_am, 'gueltig_bis', v_bis);
end;
$$;
