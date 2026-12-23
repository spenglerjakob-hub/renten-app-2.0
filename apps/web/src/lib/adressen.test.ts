import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EIGENE_ADRESSEN, FRUEHERE_ADRESSEN, LIVE_ADRESSE, LIVE_DOMAIN, TEST_ADRESSE } from './adressen';

/**
 * DIE ADRESSE DER SEITE steht an Stellen, die nichts voneinander wissen: in
 * der Anwendung (`adressen.ts`), in den HTML-Einstiegen (canonical), im
 * Deploy-Lauf (wohin ausgeliefert wird), in den Edge Functions (wohin Stripe
 * zurueckleitet, wohin der Verweis in der Mail fuehrt) und in der Datenbank
 * (welche Adresse ein Link zur Unterschrift tragen darf). Zieht eine davon
 * nicht mit, geht etwas still verloren — der Verweis in der Mail, die
 * Rueckkehr von der Kasse. Dieser Test haelt sie zusammen.
 */
const WEB = new URL('../../', import.meta.url);
const REPO = new URL('../../../../', import.meta.url);
const lies = (basis: URL, pfad: string) => readFileSync(new URL(pfad, basis), 'utf8');

const FRUEHERE_DOMAIN = 'js-rentenplaner.de';
/** Text ohne die Postfaecher — die bleiben unter der frueheren Domain. */
const ohnePost = (text: string) => text.replace(/[\w.+-]+@js-rentenplaner\.de/g, '');

/** Alle Textdateien unter einem Ordner von apps/web, relativ zu apps/web. */
function dateien(ordner: string): string[] {
  const liste: string[] = [];
  for (const name of readdirSync(new URL(ordner, WEB))) {
    const pfad = `${ordner}${name}`;
    if (statSync(new URL(pfad, WEB)).isDirectory()) liste.push(...dateien(`${pfad}/`));
    else if (/\.(ts|tsx|html|css|js|json|txt)$/.test(name) || name === '.htaccess') liste.push(pfad);
  }
  return liste;
}

describe('Adresse der Seite', () => {
  it('Live- und Testseite: https, ohne www, ohne Schraegstrich am Ende', () => {
    expect(LIVE_ADRESSE).toBe(`https://${LIVE_DOMAIN}`);
    expect(TEST_ADRESSE).toBe(`https://test.${LIVE_DOMAIN}`);
    expect(LIVE_DOMAIN).toMatch(/^[a-z0-9-]+\.[a-z]+$/);
    expect(EIGENE_ADRESSEN).toEqual([LIVE_ADRESSE, TEST_ADRESSE, ...FRUEHERE_ADRESSEN]);
    expect(FRUEHERE_ADRESSEN).toEqual([`https://${FRUEHERE_DOMAIN}`, `https://test.${FRUEHERE_DOMAIN}`]);
  });

  it('jeder HTML-Einstieg mit canonical zeigt auf die Live-Seite', () => {
    const einstiege = readdirSync(WEB).filter((n) => n.endsWith('.html'));
    const mitCanonical = einstiege
      .map((n) => ({ n, href: /<link rel="canonical" href="([^"]+)"/.exec(lies(WEB, n))?.[1] }))
      .filter((e) => e.href !== undefined);
    expect(mitCanonical.length).toBeGreaterThanOrEqual(9);
    for (const e of mitCanonical) {
      expect(e.href, e.n).toBe(`${LIVE_ADRESSE}/${e.n.replace(/\.html$/, '')}`);
    }
    for (const n of einstiege) expect(ohnePost(lies(WEB, n)), n).not.toContain(FRUEHERE_DOMAIN);
  });

  it('die fruehere Adresse steht in der Anwendung nur noch dort, wo sie hingehoert', () => {
    const fundstellen: Record<string, number> = {};
    for (const pfad of [...dateien('src/'), ...dateien('public/'), 'vite.config.ts']) {
      const n = ohnePost(lies(WEB, pfad)).split(FRUEHERE_DOMAIN).length - 1;
      if (n > 0) fundstellen[pfad] = n;
    }
    expect(Object.keys(fundstellen).sort()).toEqual([
      // Die Kennung in der Kalenderdatei der Terminbuchung — ein Name, keine Adresse, die jemand aufruft.
      'public/termin/index.html',
      // Dieser Test und die eine Stelle: der Hinweis auf den Umzug und die Liste der frueheren Adressen.
      'src/lib/adressen.test.ts',
      'src/lib/adressen.ts',
      // Beweist, dass Links von der frueheren Adresse weiter angenommen werden.
      'src/lib/unterschrift-link.test.ts',
      // Prueft, dass die Nutzungsbedingungen die fruehere Adresse genau einmal nennen.
      'src/recht/ansichten.test.tsx',
    ]);
    expect(fundstellen['public/termin/index.html']).toBe(1);
    // Die Nutzungsbedingungen nennen die fruehere Adresse einmal im Geltungsbereich — aus FRUEHERE_ADRESSEN.
    expect(lies(WEB, 'src/recht/Seite.tsx')).toContain('lag unter {FRUEHERE_DOMAIN}');
  });
});

describe('Adresse der Seite: Auslieferung', () => {
  const lauf = lies(REPO, '.github/workflows/deploy-hostinger.yml');
  const [live, test] = [LIVE_ADRESSE, TEST_ADRESSE];
  const [liveFrueher, testFrueher] = FRUEHERE_ADRESSEN;

  it('der Deploy-Lauf kennt dieselben Adressen und liefert in den Ordner der neuen Domain', () => {
    expect(lauf).toContain(`ADRESSE: \${{ github.ref_name == 'live' && '${live}' || '${test}' }}`);
    expect(lauf).toContain(
      `ORDNER: \${{ github.ref_name == 'live' && 'domains/${LIVE_DOMAIN}/public_html/' || 'domains/${LIVE_DOMAIN}/public_html/test/' }}`,
    );
    expect(lauf).toContain(`ADRESSE_FRUEHER: \${{ github.ref_name == 'live' && '${liveFrueher}' || '${testFrueher}' }}`);
    expect(lauf).toContain(
      `ORDNER_FRUEHER: \${{ github.ref_name == 'live' && 'domains/${FRUEHERE_DOMAIN}/public_html/' || 'domains/${FRUEHERE_DOMAIN}/public_html/test/' }}`,
    );
    // Kein Ordner mehr aus einer Variablen des Repositorys: Stuende dort der fruehere, liefe die
    // Auslieferung unbemerkt an die alte Adresse.
    expect(lauf).not.toContain('vars.HOSTINGER');
    expect(lauf.match(/server-dir: .*/g)).toEqual(['server-dir: ${{ env.ORDNER }}', 'server-dir: ${{ env.ORDNER_FRUEHER }}']);
  });

  it('die fruehere Adresse leitet erst weiter, wenn die neue genau diesen Stand zeigt', () => {
    const schritte = [...lauf.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1]);
    const reihenfolge = ['Per FTP zu Hostinger', 'Ausgelieferten Stand pruefen', 'Fruehere Adresse leitet weiter', 'Weiterleitung pruefen'];
    expect(schritte.filter((s) => reihenfolge.includes(s!))).toEqual(reihenfolge);
    // Keiner dieser Schritte laeuft weiter, wenn der davor fehlschlaegt.
    expect(lauf).not.toContain('continue-on-error');
    expect(lauf).not.toContain('if: always()');
    // Pfad und Abfrage wandern mit; die Pruefdateien fuer das Zertifikat der frueheren Adresse nicht.
    expect(lauf).toContain('RewriteRule ^(.*)\\$ $ADRESSE/\\$1 [R=302,L]');
    expect(lauf.indexOf('RewriteRule ^\\\\.well-known/ - [L]')).toBeGreaterThan(0);
    expect(lauf.indexOf('RewriteRule ^\\\\.well-known/ - [L]')).toBeLessThan(lauf.indexOf('RewriteRule ^(.*)\\$ $ADRESSE/'));
  });

  it('die Testseite schickt Aufrufe ueber den Ordner der Live-Seite auf ihre eigene Adresse', () => {
    expect(lauf).toContain(`RewriteRule ^ '"$ADRESSE"'/ [R=302,L]`);
  });
});

describe('Adresse der Seite: Edge Functions und Datenbank', () => {
  const zitiert = (text: string) => [...text.matchAll(/'(https?:\/\/[^']+)'/g)].map((m) => m[1]!);

  it('Stripe leitet auf jede eigene Seite zurueck — die Live-Seite zuerst, sie ist der Rueckfall', () => {
    const konto = lies(REPO, 'supabase/functions/_shared/konto.ts');
    const liste = zitiert(/const EIGENE_SEITEN = \[([^\]]+)\]/.exec(konto)?.[1] ?? '');
    expect(liste[0]).toBe(LIVE_ADRESSE);
    for (const a of EIGENE_ADRESSEN) expect(liste).toContain(a);
    expect(liste).toContain(LIVE_ADRESSE.replace('https://', 'https://www.'));
    expect(konto).toContain('EIGENE_SEITEN.includes(herkunft) ? herkunft : EIGENE_SEITEN[0]!');
  });

  it('die Benachrichtigung zur Unterschrift fuehrt auf die Seite, von der der Link kam', () => {
    const funktion = lies(REPO, 'supabase/functions/unterschrift-benachrichtigung/index.ts');
    const liste = zitiert(/const SEITEN = \[([^\]]+)\]/.exec(funktion)?.[1] ?? '');
    expect([...liste].sort()).toEqual([...EIGENE_ADRESSEN].sort());
  });

  it('die Datenbank nimmt genau diese Adressen an — in der Tabelle und in bav_link_erstellen', () => {
    const ordner = new URL('supabase/migrations/', REPO);
    // Die juengste Migration, die die Liste setzt, gilt.
    const name = readdirSync(ordner).filter((n) => lies(ordner, n).includes('bav_unterschrift_links_adresse_check')).sort().at(-1);
    expect(name).toBeDefined();
    const sql = lies(ordner, name!);
    const tabelle = zitiert(/check \(adresse is null or adresse in \(([^)]+)\)\)/.exec(sql)?.[1] ?? '');
    const funktion = zitiert(/case when p_adresse in \(([^)]+)\) then p_adresse end/.exec(sql)?.[1] ?? '');
    expect([...tabelle].sort()).toEqual([...EIGENE_ADRESSEN].sort());
    expect([...funktion].sort()).toEqual([...EIGENE_ADRESSEN].sort());
  });
});
