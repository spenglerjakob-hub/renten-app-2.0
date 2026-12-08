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
