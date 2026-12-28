import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * TERMINE WERDEN ANGEFRAGT, NICHT GEBUCHT — und persoenliche Termine gibt es
 * im Buero oder beim Kunden zu Hause. Das steht an drei Stellen, die nichts
 * voneinander wissen: in der Datenbank (Migration terminanfrage), auf der
 * Buchungsseite (public/termin/index.html, ohne Build) und in der
 * Benachrichtigung an den Berater (Edge Function). Kennt eine davon eine
 * Terminart oder einen Status nicht, bleibt eine Liste leer oder eine Mail
 * nennt das Falsche. Dieser Test haelt die drei zusammen.
 */
const lies = (pfad: string) => readFileSync(new URL(pfad, import.meta.url), 'utf8');
const seite = lies('../../public/termin/index.html');
const funktion = lies('../../../../supabase/functions/termin-benachrichtigung/index.ts');
const MIGRATIONEN = new URL('../../../../supabase/migrations/', import.meta.url);
const datei = readdirSync(MIGRATIONEN).filter((n) => n.endsWith('_terminanfrage.sql'));
const sql = datei.length === 1 ? readFileSync(new URL(datei[0]!, MIGRATIONEN), 'utf8') : '';
const zitiert = (text: string | undefined) => [...(text ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);

const ARTEN = ['vor_ort', 'zuhause', 'telefon', 'video'];
const BELEGT = ['angefragt', 'bestaetigt', 'gebucht'];

describe('Terminanfrage: Seite, Datenbank und Benachrichtigung passen zusammen', () => {
  it('die Seite fragt an und bestätigt über die neuen Funktionen — direkt gebucht wird nicht mehr', () => {
    expect(datei).toHaveLength(1);
    expect(seite).toContain("await rpc('termin_anfragen', {");
    expect(seite).toContain("await sb.rpc('termin_anfrage_bestaetigen', { p_id: b.id })");
    expect(seite).not.toContain('termin_buchen');
    expect(sql).toContain('create function public.termin_anfragen(');
    expect(sql).toContain('create function public.termin_anfrage_bestaetigen(p_id uuid)');
    expect(sql).toContain('grant execute on function public.termin_anfrage_bestaetigen(uuid)                                            to authenticated;');
  });

  it('die Direktbuchung der bisherigen Seite bleibt unangetastet, bis die Live-Seite umzieht', () => {
    expect(sql).not.toMatch(/function public\.termin_buchen\b/);
    expect(sql).not.toMatch(/drop function/);
  });

  it('dieselben vier Terminarten überall — in der Reihenfolge, in der der Kunde sie sieht', () => {
    expect(zitiert(/const ARTEN_FOLGE = \[([^\]]+)\]/.exec(seite)?.[1])).toEqual(ARTEN);
    expect(zitiert(/check \(art in \(([^)]+)\)\)/.exec(sql)?.[1])).toEqual(ARTEN);
    expect(zitiert(/check \(arten <@ array\[([^\]]+)\]/.exec(sql)?.[1])).toEqual(ARTEN);
    expect(sql).toContain('cardinality(arten) between 1 and 4');
    const inFunktion = /const ARTEN: Record<string, string> = \{([^}]+)\}/.exec(funktion)?.[1] ?? '';
    expect([...inFunktion.matchAll(/^\s*([a-z_]+):/gm)].map((m) => m[1])).toEqual(ARTEN);
    // Jede Art hat auf der Seite beide Sichten: was der Kunde liest und was der Berater liest.
    for (const art of ARTEN) expect(seite).toMatch(new RegExp(`${art}: \\{ name: '[^']+', kurz: '[^']+', berater: '[^']+', pille: '[^']+', bild: '[a-z]+' \\}`));
    expect(seite).toContain("name: 'Persönlich bei uns im Büro'");
    expect(seite).toContain("name: 'Persönlich bei Ihnen zu Hause'");
  });

  it('eine Anfrage belegt ihre Zeit wie ein fester Termin — in der Liste der freien Zeiten und in der Sicherung der Tabelle', () => {
    const listen = [...sql.matchAll(/status in \(([^)]+)\)/g)].map((m) => zitiert(m[1]));
    // Statusregel der Tabelle (mit 'abgesagt'), dann ueberall dieselben drei belegenden Status.
    expect(listen.filter((l) => l.includes('abgesagt'))).toEqual([[...BELEGT, 'abgesagt']]);
    const belegend = listen.filter((l) => !l.includes('abgesagt') && l.length === 3);
    expect(belegend.length).toBeGreaterThanOrEqual(5);
    for (const l of belegend) expect(l).toEqual(BELEGT);
    expect(sql).toMatch(/exclude using gist \(besitzer with =, tstzrange\(beginn, ende, '\[\)'\) with &&\)\s+where \(status in \('angefragt', 'bestaetigt', 'gebucht'\)\)/);
    // Fest ist auf der Seite, was bestaetigt ist — oder vor der Umstellung direkt gebucht wurde.
    expect(seite).toContain("const istFest = (b) => b.status === 'bestaetigt' || b.status === 'gebucht';");
  });

  it('die Anschrift geht nur beim Termin zu Hause mit — und nur dort wird sie gespeichert', () => {
    expect(seite).toContain("p_adresse: st.art === 'zuhause' ? adr : '', p_falle: fFalle.value,");
    expect(seite).toContain("$adr.hidden = st.art !== 'zuhause';");
    expect(sql).toMatch(/if p_art = 'zuhause' then[\s\S]{0,260}hint = 'adresse';[\s\S]{0,40}else\s+v_adresse := '';/);
    expect(sql).toContain("check (art <> 'zuhause' or char_length(btrim(adresse)) >= 5)");
    // Der Link des Kunden zeigt sie nicht: termin_absage_ansehen gibt keine Angaben des Kunden heraus.
    const ansehen = /create or replace function public\.termin_absage_ansehen[\s\S]+?\$\$;/.exec(sql)?.[0] ?? '';
    expect(ansehen).toContain("'bestaetigt',    b.bestaetigt_am is not null");
    expect(ansehen).not.toMatch(/b\.(adresse|name|email|telefon|nachricht)\b/);
  });

  it('die Benachrichtigung unterscheidet Anfrage, Direktbuchung, Absage und zurückgezogene Anfrage', () => {
    expect(funktion).toContain("type Fall = 'anfrage' | 'buchung' | 'absage' | 'rueckzug';");
    expect(funktion).toContain("fall = b.status === 'angefragt' ? 'anfrage' : 'buchung';");
    expect(funktion).toContain("fall = b.bestaetigt_am ? 'absage' : 'rueckzug';");
    expect(funktion).toContain("betreff: 'Neue Terminanfrage',");
    // Auch wer eine Anfrage zurueckzieht, loest die Meldung aus.
    expect(sql).toMatch(/when \(old\.status in \('angefragt', 'bestaetigt', 'gebucht'\) and new\.status = 'abgesagt' and new\.abgesagt_von = 'kunde'\)/);
  });

  it('die Seite verschickt die Bestätigung nicht selbst — sie bereitet sie für den Berater vor', () => {
    expect(seite).toContain('Der Termin ist bestätigt. Jetzt dem Kunden Bescheid geben – von uns erfährt er es nicht.');
    expect(seite).toContain('`mailto:${encodeURIComponent(b.email)');
    expect(seite).toContain("'hiermit bestätige ich unseren Termin:'");
    // Dem Kunden wird nichts versprochen, was die Seite nicht haelt: kein „gebucht“ in dem, was er liest.
    expect(seite).toContain("'Ihre Anfrage ist ', h('span', { class: 'mark' }, 'angekommen')");
    expect(seite).not.toMatch(/Der Termin ist ', h\('span', \{ class: 'mark' \}, 'gebucht'\)/);
  });
});
