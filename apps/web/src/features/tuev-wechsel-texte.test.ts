import { describe, expect, it } from 'vitest';
import { projiziere } from '@renten/engine';
import { szenarioSchema } from '@renten/schema';
import { musterSzenario } from '../test/musterfall';
import type { SzenarioParsed } from '../store/szenario';
import { tuevPositionen } from './tuev-berechnung';
import {
  WECHSEL_VORBEHALT, bisherKuenftigSatz, bisherKuenftigZeilen, bisherText, neuerVertragName, wechselUrteil, wechselZeilen,
} from './tuev-wechsel-texte';

/**
 * Die Zeilen und Sätze zu „bisher, künftig und der neue Vertrag“ — dieselben
 * am Bildschirm und im Gutachten. Geprüft am Fall aus der Beratung:
 * Basisrente seit 2017, 123 € zu Beginn, heute 183 €.
 */
const HEUTE = new Date('2026-12-14T12:00:00');
const glatt = (s: string) => s.replace(/[  ]/g, ' ');

const position = (pruefung: Partial<SzenarioParsed['tuev'][number]> = {}, vertrag: Record<string, unknown> = {}) => {
  const s = szenarioSchema.parse({
    ...musterSzenario(),
    vertraege: [{ id: 'alt', inhaber: 'A', schicht: 1, typ: 'basis', name: 'Basisrente 2017', brutto: 420, ...vertrag }],
    tuev: [{ id: 't1', vertragId: 'alt', beitragMonat: 183, dynamik: 0, beginnJahr: 2017, beginnDatum: '01.01.2017', lebenserwartung: 87, ...pruefung }],
  });
  const e = projiziere(s);
  return tuevPositionen(s, e.zeilen.find((z) => z.jahr === e.ruhestandsjahr) ?? null, e.kapitalauszahlungen, HEUTE)[0]!;
};
const neu = (renteMonat: number, mehr: Record<string, unknown> = {}) => ({
  loesung: 'basis' as const, name: '', beitragMonat: 183, agZuschussMonat: 0, dynamik: 0, renteMonat, ...mehr,
});

describe('Bisher eingezahlt', () => {
  it('ohne Anfangsbeitrag: Summe und Schnitt', () => {
    expect(glatt(bisherText(position())!)).toBe('Bisher eingezahlt (10 Jahre): 21.960 € — im Schnitt 183 € im Monat.');
  });

  it('mit Anfangsbeitrag: dazu die Steigerung im Jahr', () => {
    expect(glatt(bisherText(position({ anfangsbeitragMonat: 123 }))!))
      .toBe('Bisher eingezahlt (10 Jahre): 18.149 € — im Schnitt 151,24 € im Monat, das sind 4,5 % Erhöhung im Jahr.');
  });

  it('ein Vertrag, der erst beginnt, hat noch nichts gezahlt', () => {
    expect(bisherText(position({ beginnJahr: 2027, beginnDatum: '01.01.2027' }))).toBeNull();
  });
});

describe('Bisher und künftig — die Tabelle', () => {
  const p = position({ anfangsbeitragMonat: 123, beitragsfrei: 150 });
  const z = bisherKuenftigZeilen(p);

  it('fünf Zeilen bei einer Rente', () => {
    expect(z.map((x) => x.text)).toEqual(['Eingezahlt (netto)', 'Dafür netto', 'Über die Laufzeit', 'Netto-Hebel', 'Nettorendite']);
    expect(glatt(z[1]!.links)).toMatch(/^\d+ € \/ Mon\.$/);
    expect(glatt(z[4]!.links)).toMatch(/^-?\d+,\d\d %$/);
  });

  it('ohne beitragsfreie Rente gibt es sie nicht', () => {
    expect(bisherKuenftigZeilen(position({ anfangsbeitragMonat: 123 }))).toEqual([]);
    expect(bisherKuenftigSatz(position())).toBe('');
  });

  it('der Satz darunter sagt, was die Spalten bedeuten', () => {
    expect(bisherKuenftigSatz(p)).toContain('gegen die beitragsfreie Rente');
    expect(bisherKuenftigSatz(p)).toContain('An der rechten Spalte misst sich jeder andere Vertrag.');
  });

  it('bringt die Weiterzahlung nichts, steht statt einer Rendite ein Strich', () => {
    const nichts = bisherKuenftigZeilen(position({ beitragsfrei: 420 }));
    expect(nichts.find((x) => x.text === 'Nettorendite')!.rechts).toBe('—');
    expect(glatt(nichts.find((x) => x.text === 'Netto-Hebel')!.rechts)).toBe('0,00 ×');
  });

  it('Kapital: ohne die Zeile „Über die Laufzeit“ — der Einmalbetrag ist die Auszahlung', () => {
    const k = position({ beitragsfrei: 40_000 }, { typ: 'prvRente', schicht: 3, brutto: 0, kapitalAlternative: 100_000, strategie: 'kapital' });
    expect(bisherKuenftigZeilen(k).map((x) => x.text)).toEqual(['Eingezahlt (netto)', 'Dafür netto', 'Netto-Hebel', 'Nettorendite']);
    expect(bisherKuenftigSatz(k)).toContain('gegen das beitragsfreie Kapital');
    expect(k.beitragsfrei!.art).toBe('kapital');
  });
});

describe('Weiterzahlen oder neu abschließen', () => {
  const besser = position({ anfangsbeitragMonat: 123, beitragsfrei: 150, neuerVertrag: neu(330) });
  const schlechter = position({ anfangsbeitragMonat: 123, beitragsfrei: 150, neuerVertrag: neu(200) });

  it('sechs Zeilen; die bessere Rendite steht hervor', () => {
    const z = wechselZeilen(besser);
    expect(z.map((x) => x.text)).toEqual([
      'Netto-Aufwand', 'Noch einzuzahlen (netto)', 'Dafür netto', 'Netto-Gewinn', 'Nettorendite', 'Rente im Ruhestand (netto)',
    ]);
    expect(z.find((x) => x.text === 'Nettorendite')!.stark).toBe('rechts');
    expect(z.find((x) => x.text === 'Rente im Ruhestand (netto)')!.stark).toBe('rechts');
    expect(wechselZeilen(schlechter).find((x) => x.text === 'Nettorendite')!.stark).toBe('links');
  });

  it('das Ergebnis in einem Satz — mit der Rente im Ruhestand', () => {
    expect(glatt(wechselUrteil(besser))).toMatch(
      /^Das künftige Geld bringt im neuen Vertrag mehr: \d,\d\d % im Jahr gegen \d,\d\d % bei Weiterzahlung\. Im Ruhestand kämen mit dem neuen Vertrag netto \d+ € im Monat mehr an — bei etwa gleichem Aufwand\.$/,
    );
    expect(glatt(wechselUrteil(schlechter))).toMatch(
      /^Weiterzahlen bringt mehr: \d,\d\d % im Jahr auf das künftige Geld gegen -?\d,\d\d % im neuen Vertrag\. Im Ruhestand kämen mit dem neuen Vertrag netto \d+ € im Monat weniger an — bei etwa gleichem Aufwand\.$/,
    );
  });

  it('weicht der Aufwand ab, nennt der Satz, um wie viel', () => {
    const teurer = position({ anfangsbeitragMonat: 123, beitragsfrei: 150, neuerVertrag: neu(500, { beitragMonat: 250 }) });
    expect(glatt(wechselUrteil(teurer))).toMatch(/ — bei \d+ € mehr Aufwand im Monat\.$/);
  });

  it('der Name des neuen Vertrags: Anbieter und Tarif, sonst die Art', () => {
    expect(neuerVertragName(besser)).toBe('Basisrente');
    expect(neuerVertragName(position({ beitragsfrei: 150, neuerVertrag: neu(330, { name: ' Neuer Tarif ' }) }))).toBe('Neuer Tarif');
    expect(neuerVertragName(position())).toBe('');
  });

  it('ohne Vergleich keine Zeilen und kein Satz', () => {
    expect(wechselZeilen(position({ beitragsfrei: 150 }))).toEqual([]);
    expect(wechselUrteil(position({ beitragsfrei: 150 }))).toBe('');
  });

  it('der Vorbehalt nennt, was die Rechnung nicht sieht — ohne einen Versicherer zu nennen', () => {
    expect(WECHSEL_VORBEHALT).toContain('Geprüft ist nur die Rechnung.');
    expect(WECHSEL_VORBEHALT).toMatch(/Garantiezins.*Rentenfaktor.*Berufsunfähigkeit.*Abschlusskosten/);
  });
});
