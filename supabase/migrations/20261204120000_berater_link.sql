-- Der persoenliche Link eines Beraters zur Seite „Altersvorsorgedepot“.
--
-- BISHER ging die Beratungsanfrage dieser oeffentlichen Seite an EINE fest
-- eingetragene Adresse — gleich, welcher Berater den Link an seinen Kunden
-- gegeben hatte. Jetzt traegt der Link den Code des Beraters
-- (/altersvorsorgedepot?b=<Code>), und die Seite fragt damit ab, an wen die
-- Anfrage geht. Ohne Code nennt sie keine Adresse.
--
-- WAS DER CODE HERAUSGIBT: Name und E-Mail-Adresse, so wie der Berater sie
-- fuer sein Gutachten eingetragen hat (berater_profil) — fehlt dort die
-- Adresse, die des Kontos. Mehr nicht, und nur zu genau diesem Code. Der
-- Berater gibt den Link selbst weiter und sieht beim Kopieren, welche Adresse
-- dahintersteht.
--
-- SECURITY DEFINER, bewusst: Der Besucher der Seite hat kein Konto, und
-- `privat` ist fuer niemanden lesbar. `berater_kontakt` beantwortet nur die
-- eine Frage zu einem gueltigen Code (zufaellige UUID, nicht erratbar);
-- `mein_berater_link` verlangt ein Konto und kennt nur das eigene.
--
-- ABWAERTSKOMPATIBEL: Test- und Live-Seite teilen diese Datenbank. Neu sind
-- eine Tabelle und zwei Funktionen; nichts Bestehendes aendert sich. Eine
-- Seite, die sie noch nicht kennt, ruft sie nicht auf.

create table if not exists privat.berater_links (
  nutzer      uuid primary key references auth.users (id) on delete cascade,
  code        uuid not null unique default gen_random_uuid(),
  erstellt_am timestamptz not null default now()
);

-- Verteidigung in der Tiefe: RLS an, keine Policies — gelesen und geschrieben
-- wird nur ueber die beiden Funktionen.
alter table privat.berater_links enable row level security;
revoke all on privat.berater_links from public, anon, authenticated;

comment on table privat.berater_links is
  'Je Berater ein Code fuer seinen persoenlichen Link zur Seite Altersvorsorgedepot.';

-- ---------------------------------------------------------------------------
-- Der eigene Link: Der Code entsteht beim ersten Aufruf und bleibt — ein
-- gedruckter QR-Code gilt weiter, auch wenn sich Name oder Adresse aendern.
-- Dazu, wohin Anfragen ueber ihn gehen, damit die Anwendung es sagen kann.
-- ---------------------------------------------------------------------------
create or replace function public.mein_berater_link()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nutzer uuid := auth.uid();
  v_code   uuid;
begin
  if v_nutzer is null then
    return null;
  end if;
  insert into privat.berater_links (nutzer) values (v_nutzer) on conflict (nutzer) do nothing;
  select l.code into v_code from privat.berater_links l where l.nutzer = v_nutzer;
  return (
    select jsonb_build_object(
             'code',  v_code,
             'name',  coalesce(btrim(p.berater), ''),
             'email', coalesce(nullif(btrim(p.email), ''), u.email::text, ''))
      from auth.users u
      left join public.berater_profil p on p.besitzer = u.id
     where u.id = v_nutzer
  );
end;
$$;

revoke all on function public.mein_berater_link() from public, anon;
grant execute on function public.mein_berater_link() to authenticated;

-- ---------------------------------------------------------------------------
-- Wer hinter einem Link steht — fuer die oeffentliche Seite. null: Den Code
-- gibt es nicht (oder das Konto dazu ist geloescht).
-- ---------------------------------------------------------------------------
create or replace function public.berater_kontakt(p_code uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'name',  coalesce(btrim(p.berater), ''),
           'email', coalesce(nullif(btrim(p.email), ''), u.email::text, ''))
    from privat.berater_links l
    join auth.users u on u.id = l.nutzer
    left join public.berater_profil p on p.besitzer = l.nutzer
   where l.code = p_code;
$$;

revoke all on function public.berater_kontakt(uuid) from public;
grant execute on function public.berater_kontakt(uuid) to anon, authenticated;
