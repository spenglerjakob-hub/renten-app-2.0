import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Logo, Wortmarke } from '../components/Logo';
import { FRUEHERER_NAME, MARKE } from './marke';
import { NUTZUNGSBEDINGUNGEN_FASSUNG } from './nutzungsbedingungen';

/**
 * DER NAME DES PROGRAMMS (marke.ts). Was aus der einen Stelle kommt, traegt
 * TypeScript; dieser Test haelt, was daneben steht: die Titel der
 * HTML-Einstiege, die Terminbuchung (eine Seite ohne Build), das Favicon —
 * und dass der fruehere Name nirgends stehen bleibt, wo ihn jemand liest.
 */
const WEB = new URL('../../', import.meta.url);
const lies = (pfad: string) => readFileSync(new URL(pfad, WEB), 'utf8');

function dateien(ordner: string): string[] {
  const liste: string[] = [];
  for (const name of readdirSync(new URL(ordner, WEB))) {
    const pfad = `${ordner}${name}`;
    if (statSync(new URL(pfad, WEB)).isDirectory()) liste.push(...dateien(`${pfad}/`));
    else if (/\.(ts|tsx|html|css|js|json|txt|svg)$/.test(name)) liste.push(pfad);
  }
  return liste;
}
const einstiege = readdirSync(WEB).filter((n) => n.endsWith('.html'));

describe('Name des Programms', () => {
  it('jeder HTML-Einstieg traegt ihn im Titel', () => {
    // 17 auf einem Stand ohne die Geschaeftsfuehrerversorgung, 18 mit ihr.
    expect(einstiege.length).toBeGreaterThanOrEqual(17);
    for (const n of einstiege) {
      const titel = /<title>([^<]*)<\/title>/.exec(lies(n))?.[1];
      if (n === 'index.html') expect(titel, n).toBe(MARKE);
      else expect(titel, n).toMatch(new RegExp(`^.+ \\| ${MARKE}$`));
    }
  });

  it('der fruehere Name steht nur noch in dem einen Satz, der die Umbenennung erklaert', () => {
    // Die Domain der Postfaecher und der frueheren Adresse ist kein Name (lib/adressen.ts).
    const mitName = (text: string) => /js[- ]rentenplaner(?!\\?\.de)/i.test(text);
    const fundstellen = [...dateien('src/'), ...dateien('public/'), ...einstiege, 'vite.config.ts'].filter((p) => mitName(lies(p)));
    expect(fundstellen.sort()).toEqual([
      'src/lib/marke.test.tsx', 'src/lib/marke.ts',
      // Prueft, dass die Nutzungsbedingungen den frueheren Namen genau einmal nennen.
      'src/recht/ansichten.test.tsx',
    ]);
    expect(FRUEHERER_NAME).toBe('JS-Rentenplaner');
    // Der Satz steht, wo Bestandsnutzer ihn brauchen: vor der Anmeldung und bei der erneuten Zustimmung.
    for (const p of ['src/features/Anmeldung.tsx', 'src/features/Zustimmung.tsx', 'src/recht/Seite.tsx']) {
      expect(lies(p), p).toContain('{FRUEHERER_NAME}');
    }
  });

  it('die Schluessel im Speicher des Browsers heissen wie bisher — sonst verschwaende jeder gespeicherte Fall', () => {
    expect(lies('src/store/szenario.ts')).toContain("'rentenplaner.szenario.v1'");
    expect(lies('src/store/auth.ts')).toContain("'rentenplaner.auth.aktiv'");
    expect(lies('src/vertragspruefung/Seite.tsx')).toContain("'rentenplaner.vertragspruefung.v1'");
    expect(lies('src/check/Seite.tsx')).toContain("'rentenplaner.check.v1'");
  });

  it('die Terminbuchung traegt ihn im Kopf, im Verweis fuer Kunden und in der Kalenderdatei', () => {
    const seite = lies('public/termin/index.html');
    expect(seite.match(new RegExp(`kopf\\('${MARKE}', 'Terminbuchung'`, 'g'))).toHaveLength(3);
    expect(seite).toContain(`['Terminbuchung über ${MARKE}', APP_URL + '/datenschutz#terminbuchung']`);
    expect(seite).toContain(`'PRODID:-//${MARKE}//Terminbuchung//DE'`);
  });

  it('mit dem neuen Namen gilt eine neue Fassung der Nutzungsbedingungen — und der Text nennt ihr Datum', () => {
    expect(NUTZUNGSBEDINGUNGEN_FASSUNG >= '2026-12-23').toBe(true);
    const [jahr, monat, tag] = NUTZUNGSBEDINGUNGEN_FASSUNG.split('-').map(Number);
    const monate = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    expect(lies('src/recht/Seite.tsx')).toContain(`Fassung vom ${tag}. ${monate[monat! - 1]} ${jahr}`);
  });
});

describe('Marke: drei Schichten, die das Z bilden', () => {
  const bild = renderToStaticMarkup(<Logo />);
  const wort = renderToStaticMarkup(<Wortmarke />);

  it('Bildmarke und Wortmarke nennen den Namen fuer Vorlesegeraete', () => {
    for (const svg of [bild, wort]) expect(svg).toContain(`role="img" aria-label="${MARKE}"`);
  });

  it('die Bildmarke ist quadratisch und besteht aus genau drei Schichten', () => {
    expect(bild).toContain('viewBox="-2 -2 96 96"');
    expect(bild.match(/<(rect|path|circle)\b/g)).toEqual(['<rect', '<path', '<rect']);
  });

  it('die Wortmarke beginnt mit denselben drei Schichten — sie SIND das Z —, dann u, v und o', () => {
    expect(wort).toContain('viewBox="-2 -2 402 96"');
    expect(wort.match(/<(rect|path|circle)\b/g)).toEqual(['<rect', '<path', '<rect', '<path', '<path', '<circle']);
    const schichten = (svg: string) => svg.match(/<(?:rect|path)\b[^>]*>/g)!.slice(0, 3);
    expect(schichten(wort)).toEqual(schichten(bild));
  });

  it('auf dunklem Grund wird die Tinte weiss, das Cyan bleibt', () => {
    const dunkel = renderToStaticMarkup(<Wortmarke dunkel />);
    expect(dunkel).not.toContain('#0C0A09');
    expect(dunkel).toContain('#FFFFFF');
    expect(dunkel).toContain('#3BA6F1');
  });

  it('das Favicon traegt dieselbe Marke, und jeder Einstieg laedt seine neue Fassung', () => {
    const favicon = lies('public/favicon.svg');
    expect(favicon.match(/<(rect|path|circle)\b/g)).toEqual(['<rect', '<rect', '<path', '<rect']);
    expect(favicon).toContain('#3BA6F1');
    // .htaccess haelt .svg ein Jahr im Zwischenspeicher — ohne neue Versionsnummer bliebe das alte Bild.
    for (const n of einstiege) expect(lies(n), n).toContain('href="/favicon.svg?v=3"');
  });
});
