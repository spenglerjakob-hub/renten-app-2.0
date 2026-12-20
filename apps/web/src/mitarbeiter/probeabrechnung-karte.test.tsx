import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beratungDatenSchema, firmenAngebotSchema, type BeratungDaten } from '@renten/schema';
import { euroGenau } from '../components/Feld';
import { SpracheKontext } from '../lib/sprache';
import { beitragsRechnung, probeabrechnung } from './rechnung';
import { ProbeabrechnungKarte } from './schritte';

/**
 * DIE ERSPARNIS IN DER PROBEABRECHNUNG: Unter „Steuern“ und „Sozialabgaben“
 * steht in der Spalte „mit bAV“, um wie viel der Abzug kleiner wird — der
 * Betrag der Rechnung, derselbe wie im Protokoll. In keiner anderen Zeile.
 */
const firma = firmenAngebotSchema.parse({ bundesland: 'Bayern', modell: { art: 'zuschuss', quote: 0.5, deckelMonat: 100 } });
const fall = (jahresbrutto: number, umwandlungMonat: number): BeratungDaten =>
  beratungDatenSchema.parse({ angaben: { name: 'Anna Beispiel', geburtsdatum: '15.03.1985', jahresbrutto }, umwandlungMonat });

/** Geschuetzte Leerzeichen (auch als &nbsp;) werden gewoehnliche — zum Vergleichen. */
const glatt = (s: string) => s.replace(/&nbsp;|[\u00a0\u202f]/g, ' ');

const zeilen = (d: BeratungDaten, sprache: 'de' | 'en' = 'de') => {
  const r = beitragsRechnung(firma, d);
  const html = renderToStaticMarkup(
    createElement(SpracheKontext.Provider, { value: sprache }, createElement(ProbeabrechnungKarte, { a: probeabrechnung(firma, d, r) })),
  );
  const text = (s: string) => glatt(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return { r, html, zeilen: [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => text(m[1]!)) };
};
const betrag = (wert: number) => glatt(euroGenau(wert));

describe('Probeabrechnung: die Ersparnis steht da', () => {
  it('bei Steuern und Sozialabgaben, mit dem Betrag der Rechnung', () => {
    const { r, zeilen: z } = zeilen(fall(54_000, 200));
    expect(r.steuerersparnisMonat).toBeGreaterThan(1);
    expect(r.svErsparnisMonat).toBeGreaterThan(1);
    const steuern = z.find((x) => x.startsWith('Steuern¹'))!;
    const sozial = z.find((x) => x.startsWith('Sozialabgaben '))!;
    expect(steuern.endsWith(`${betrag(r.steuerersparnisMonat)} gespart`)).toBe(true);
    expect(sozial.endsWith(`${betrag(r.svErsparnisMonat)} gespart`)).toBe(true);
    // sonst nirgends: Brutto, Umwandlung, Arbeitgeber, Netto
    expect(z.filter((x) => x.includes('gespart'))).toHaveLength(2);
  });

  it('auf Englisch „saved“, die Zahl in deutscher Schreibweise', () => {
    const { r, zeilen: z } = zeilen(fall(54_000, 200), 'en');
    expect(z.find((x) => x.startsWith('Taxes¹'))!.endsWith(`${betrag(r.steuerersparnisMonat)} saved`)).toBe(true);
    expect(z.filter((x) => x.includes('saved'))).toHaveLength(2);
    expect(z.some((x) => x.includes('gespart'))).toBe(false);
  });

  it('ohne Ersparnis keine Zeile: über der Beitragsbemessungsgrenze spart die Umwandlung keine Sozialabgaben', () => {
    const { r, zeilen: z } = zeilen(fall(240_000, 200));
    expect(r.svErsparnisMonat).toBeLessThan(0.005);
    expect(z.find((x) => x.startsWith('Sozialabgaben '))).not.toContain('gespart');
    expect(z.find((x) => x.startsWith('Steuern¹'))).toContain('gespart');
  });

  it('im Blau der Hervorhebung, ohne die Spalte zu verbreitern', () => {
    const { html } = zeilen(fall(54_000, 200));
    const spanne = /<span class="([^"]*)">[^<]*gespart<\/span>/.exec(html)?.[1] ?? '';
    expect(spanne).toContain('text-[color:var(--ui-hervor-schrift)]');
    // Die Spur ist 0 breit — die Zeile zaehlt nicht zur Spaltenbreite (Handy).
    expect(html).toContain('grid grid-cols-[0px] justify-end');
  });
});

/**
 * DIE LEISTE UNTER DEM GESAMTBEITRAG: Sie zeigt, woraus er besteht —
 * Eigenbeteiligung, gesparte Steuern, gesparte Sozialabgaben und der Beitrag
 * des Arbeitgebers. Die Betraege sind die der Rechnung, dieselben wie
 * „gespart“ in der Tabelle darueber.
 */
const leiste = (d: BeratungDaten, f = firma, sprache: 'de' | 'en' = 'de') => {
  const r = beitragsRechnung(f, d);
  const html = renderToStaticMarkup(
    createElement(SpracheKontext.Provider, { value: sprache }, createElement(ProbeabrechnungKarte, { a: probeabrechnung(f, d, r) })),
  );
  const block = /<div data-beitragsteile="true">(.*?)<\/dl>/.exec(html)?.[1] ?? '';
  const text = (s: string) => glatt(s.replace(/<[^>]+>/g, '')).trim();
  return {
    r,
    block,
    breiten: [...block.matchAll(/style="width:([\d.]+)%"/g)].map((m) => Number(m[1])),
    farben: [...block.matchAll(/<div class="([^"]*)" style="width:/g)].map((m) => m[1]!),
    posten: [...block.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map((m) => [text(m[1]!), text(m[2]!)] as const),
  };
};

describe('Probeabrechnung: die Leiste zeigt, woraus der Gesamtbeitrag besteht', () => {
  it('vier Teile mit den Beträgen der Rechnung', () => {
    const { r, posten } = leiste(fall(54_000, 200));
    expect(posten).toEqual([
      ['Eigenbeteiligung', betrag(r.nettoAufwandMonat)],
      ['Gesparte Steuern', betrag(r.steuerersparnisMonat)],
      ['Gesparte Sozialabgaben', betrag(r.svErsparnisMonat)],
      ['Beitrag des Arbeitgebers', betrag(r.arbeitgeberMonat)],
    ]);
  });

  it('die Ersparnis in der Leiste ist die der Tabelle', () => {
    const d = fall(54_000, 200);
    const { posten } = leiste(d);
    const { zeilen: z } = zeilen(d);
    expect(z.find((x) => x.startsWith('Steuern¹'))!.endsWith(`${posten[1]![1]} gespart`)).toBe(true);
    expect(z.find((x) => x.startsWith('Sozialabgaben '))!.endsWith(`${posten[2]![1]} gespart`)).toBe(true);
  });

  it('die Teile ergeben zusammen den Gesamtbeitrag — bei jeder Regel der Firma', () => {
    const firmen = [
      firma,
      firmenAngebotSchema.parse({ modell: { art: 'zuschuss', quote: 0.5, deckelMonat: 0 } }),
      firmenAngebotSchema.parse({ modell: { art: 'festbetrag', festbetragMonat: 50, mindestUmwandlungMonat: 50 } }),
      firmenAngebotSchema.parse({ modell: { art: 'matching', weg: 'dv', matchingMonat: 100 } }),
      firmenAngebotSchema.parse({ modell: { art: 'matching', weg: 'ukasse', matchingMonat: 100 } }),
    ];
    for (const f of firmen) {
      for (const [brutto, u] of [[30_000, 50], [48_000, 268], [54_000, 200], [90_000, 400], [120_000, 708], [240_000, 300]] as const) {
        const d = fall(brutto, u);
        const r = beitragsRechnung(f, d);
        const a = probeabrechnung(f, d, r);
        const summe = a.eigenbeteiligungMonat + (a.steuern.ohne - a.steuern.mit) + (a.sv.ohne - a.sv.mit) + a.arbeitgeberMonat;
        expect(summe, `${f.modell.art} ${brutto} ${u}`).toBeCloseTo(a.gesamtMonat, 6);
      }
    }
  });

  it('die Abschnitte füllen die Leiste, jeder so breit wie sein Anteil', () => {
    const { r, breiten, farben } = leiste(fall(54_000, 200));
    expect(breiten).toHaveLength(4);
    expect(breiten.reduce((x, y) => x + y, 0)).toBeCloseTo(100, 6);
    expect(breiten[0]).toBeCloseTo((r.nettoAufwandMonat / r.gesamtMonat) * 100, 6);
    expect(breiten[3]).toBeCloseTo((r.arbeitgeberMonat / r.gesamtMonat) * 100, 6);
    // Tinte fuer den eigenen Teil, Blau fuer das Gesparte (wie in der Tabelle), Grau fuer den Arbeitgeber
    expect(farben).toEqual(['bg-ui-tinte', 'bg-ui-neu', 'bg-ui-neu/50', 'bg-ui-daten-3']);
  });

  it('ein Teil ohne Betrag fällt weg: über der Beitragsbemessungsgrenze keine gesparten Sozialabgaben', () => {
    const { r, posten, breiten } = leiste(fall(240_000, 200));
    expect(r.svErsparnisMonat).toBeLessThan(0.005);
    expect(posten.map((x) => x[0])).not.toContain('Gesparte Sozialabgaben');
    expect(posten.map((x) => x[0])).toContain('Gesparte Steuern');
    expect(breiten).toHaveLength(posten.length);
    expect(breiten.reduce((x, y) => x + y, 0)).toBeCloseTo(100, 6);
  });

  it('ohne Zuschuss des Arbeitgebers steht keiner da', () => {
    const uk = firmenAngebotSchema.parse({ modell: { art: 'matching', weg: 'ukasse', matchingMonat: 0 } });
    const { r, posten } = leiste(fall(54_000, 200), uk);
    expect(r.arbeitgeberMonat).toBeLessThan(0.005);
    expect(posten.map((x) => x[0])).toEqual(['Eigenbeteiligung', 'Gesparte Steuern', 'Gesparte Sozialabgaben']);
  });

  it('zahlt allein der Arbeitgeber, besteht die Leiste nur aus seinem Beitrag', () => {
    const uk = firmenAngebotSchema.parse({ modell: { art: 'matching', weg: 'ukasse', matchingMonat: 100 } });
    const { posten, breiten } = leiste(fall(54_000, 0), uk);
    expect(posten).toEqual([['Beitrag des Arbeitgebers', betrag(100)]]);
    expect(breiten).toEqual([100]);
  });

  it('ohne Beitrag bleibt die Leiste leer — keine Legende', () => {
    const { block, r } = leiste(fall(54_000, 0));
    expect(r.gesamtMonat).toBeLessThan(0.005);
    expect(block).toBe('');
  });

  it('auf Englisch', () => {
    const { posten } = leiste(fall(54_000, 200), firma, 'en');
    expect(posten.map((x) => x[0])).toEqual(['Your share', 'Tax saved', 'Social security saved', 'Employer contribution']);
  });
});
