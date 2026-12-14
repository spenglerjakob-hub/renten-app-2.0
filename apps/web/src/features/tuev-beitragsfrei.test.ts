import { describe, expect, it } from 'vitest';
import { projiziere } from '@renten/engine';
import { szenarioSchema } from '@renten/schema';
import { musterSzenario } from '../test/musterfall';
import type { SzenarioParsed } from '../store/szenario';
import { angebotPositionen, beitragsfreiArt, loesungWie, neuerVertragRechenbar, tuevPositionen } from './tuev-berechnung';

/**
 * DER FALL AUS DER BERATUNG: eine Basisrente, 2017 mit 123 € begonnen, im
 * Dezember 2026 bei 183 €. Der Versicherer nennt 420 € Rente bei
 * Weiterzahlung des HEUTIGEN Beitrags und 150 € beitragsfrei.
 *
 * Drei Dinge prueft diese Datei: Die Beitraege der Vergangenheit sind die
 * gezahlten, die der Zukunft steigen nicht von selbst; das bisher Gezahlte
 * und das Kuenftige werden getrennt bewertet; und ein neuer Vertrag laesst
 * sich gegen die Weiterzahlung stellen.
 */
const HEUTE = new Date('2026-12-14T12:00:00');

type Pruefung = Partial<SzenarioParsed['tuev'][number]>;

const fall = (pruefung: Pruefung = {}, vertrag: Record<string, unknown> = {}): SzenarioParsed => {
  const s = musterSzenario();
  return szenarioSchema.parse({
    ...s,
    vertraege: [{ id: 'alt', inhaber: 'A', schicht: 1, typ: 'basis', name: 'Basisrente 2017', brutto: 420, ...vertrag }],
    tuev: [{
      id: 't1', vertragId: 'alt', beitragMonat: 183, dynamik: 0, beginnJahr: 2017, beginnDatum: '01.01.2017',
      lebenserwartung: 87, ...pruefung,
    }],
  });
};

const position = (s: SzenarioParsed) => {
  const e = projiziere(s);
  const zeile = e.zeilen.find((z) => z.jahr === e.ruhestandsjahr) ?? null;
  return tuevPositionen(s, zeile, e.kapitalauszahlungen, HEUTE)[0]!;
};

const NEU = { loesung: 'basis' as const, name: 'Neuer Tarif', beitragMonat: 183, agZuschussMonat: 0, dynamik: 0, renteMonat: 330 };

describe('Dynamischer Vertrag im Vertrags-TÜV', () => {
  it('ohne Anfangsbeitrag: der Beitrag gilt seit Beginn — wie bisher, nur am Stichtag geteilt', () => {
    const p = position(fall());
    const t = p.ergebnis.teilung!;
    expect(t.dynamikBisher).toBeNull();
    // Januar 2017 bis Dezember 2026: 120 Monate zu 183 €
    expect(t.bisher.monate).toBe(120);
    expect(t.bisher.beitragSumme).toBeCloseTo(120 * 183, 6);
    expect(t.beitragSchnittMonat).toBeCloseTo(183, 6);
    expect(p.beitragsfrei).toBeUndefined();
    expect(p.wechsel).toBeUndefined();
  });

  it('mit Anfangsbeitrag 123 €: bisher im Schnitt rund 152 € — und die Zukunft bleibt bei 183 €', () => {
    const p = position(fall({ anfangsbeitragMonat: 123 }));
    const t = p.ergebnis.teilung!;
    expect(t.dynamikBisher!).toBeCloseTo(Math.pow(183 / 123, 1 / 9) - 1, 12);
    expect(t.beitragSchnittMonat).toBeGreaterThan(150);
    expect(t.beitragSchnittMonat).toBeLessThan(154);
    expect(t.bisher.beitragSumme).toBeLessThan(120 * 183);
    // Rentenbeginn des Musterfalls: 2052 — 25 Jahre zu 12 × 183 €
    expect(t.kuenftig.beitragSumme).toBeCloseTo(t.kuenftig.monate * 183, 6);
    expect(p.ergebnis.beitragMonat).toBeCloseTo(183, 6);
  });

  it('das hebt die Rendite gegenüber „Dynamik bis zur Rente“: dieselbe Rente, weniger Beitrag', () => {
    const d = Math.pow(183 / 123, 1 / 9) - 1;
    const alt = position(fall({ beitragMonat: 123, dynamik: d }));
    const neu = position(fall({ anfangsbeitragMonat: 123 }));
    expect(neu.ergebnis.nettoRenteMonat).toBeCloseTo(alt.ergebnis.nettoRenteMonat, 6);
    expect(neu.ergebnis.summeEinzahlung).toBeLessThan(alt.ergebnis.summeEinzahlung * 0.75);
    expect(neu.ergebnis.rendite).toBeGreaterThan(alt.ergebnis.rendite + 0.01);
  });
});

describe('Bisher und künftig getrennt bewertet', () => {
  const p = position(fall({ anfangsbeitragMonat: 123, beitragsfrei: 150 }));
  const b = p.beitragsfrei!;

  it('die beitragsfreie Rente kommt netto aus derselben Projektion wie die volle', () => {
    expect(b.brutto).toBe(150);
    expect(b.nettoRenteMonat).toBeGreaterThan(0);
    expect(b.nettoRenteMonat).toBeLessThan(p.ergebnis.nettoRenteMonat);
    // etwa im Verhältnis der Bruttorenten — die Abzüge sind fast dieselben
    expect(b.nettoRenteMonat / p.ergebnis.nettoRenteMonat).toBeGreaterThan(150 / 420 - 0.03);
    expect(b.nettoRenteMonat / p.ergebnis.nettoRenteMonat).toBeLessThan(150 / 420 + 0.05);
  });

  it('beide Teile ergeben das Ganze', () => {
    expect(b.bisher.summeEinzahlung + b.kuenftig.summeEinzahlung).toBeCloseTo(p.ergebnis.summeEinzahlung, 4);
    expect(b.bisher.summeAuszahlung + b.kuenftig.summeAuszahlung).toBeCloseTo(p.ergebnis.summeAuszahlung, 4);
  });

  it('die Weiterzahlung kostet im Monat, was die Momentaufnahme zeigt', () => {
    expect(b.aufwandMonat).toBeCloseTo(p.ergebnis.echterAufwandMonat, 4);
    expect(b.aufwandMonat).toBeLessThan(183);
  });

  it('mehr als die volle Rente bleibt beitragsfrei nicht: dann bringt die Zukunft nichts', () => {
    const zuviel = position(fall({ anfangsbeitragMonat: 123, beitragsfrei: 999 })).beitragsfrei!;
    expect(zuviel.brutto).toBe(420);
    expect(zuviel.kuenftig.summeAuszahlung).toBeCloseTo(0, 6);
  });

  it('Kapitalauszahlung: das beitragsfreie Kapital teilt den Einmalbetrag', () => {
    const k = position(fall(
      { anfangsbeitragMonat: 123, beitragsfrei: 40_000 },
      { typ: 'prvRente', schicht: 3, brutto: 0, kapitalAlternative: 100_000, strategie: 'kapital' },
    ));
    expect(k.istKapital).toBe(true);
    expect(k.beitragsfrei!.brutto).toBe(40_000);
    expect(k.beitragsfrei!.nettoKapital).toBeGreaterThan(0);
    expect(k.beitragsfrei!.nettoKapital).toBeLessThan(k.ergebnis.nettoKapital);
    expect(k.beitragsfrei!.bisher.summeAuszahlung + k.beitragsfrei!.kuenftig.summeAuszahlung).toBeCloseTo(k.ergebnis.nettoKapital, 4);
  });

  it('wo es geht: Verträge mit einer Leistung laut Versicherer — nicht Depot, nicht Kinderpolice', () => {
    const v = (typ: string, mehr: Record<string, unknown> = {}) =>
      fall({}, { typ, brutto: 300, ...mehr }).vertraege[0]!;
    expect(beitragsfreiArt(v('basis'))).toBe('rente');
    expect(beitragsfreiArt(v('bav', { schicht: 2 }))).toBe('rente');
    expect(beitragsfreiArt(v('prvRente', { schicht: 3, brutto: 0, kapitalAlternative: 50_000 }))).toBe('kapital');
    expect(beitragsfreiArt(v('prvRente', { schicht: 3, brutto: 0 }))).toBeNull();
    expect(beitragsfreiArt(v('etf', { schicht: 3, brutto: 0, kapitalHeute: 10_000 }))).toBeNull();
    expect(beitragsfreiArt(v('prvRente', { schicht: 3, versichertePerson: { vorname: 'Lena', geburtsdatum: '01.01.2020' } }))).toBeNull();
  });
});

describe('Beitragsfrei stellen und neu abschließen', () => {
  const s = fall({ anfangsbeitragMonat: 123, beitragsfrei: 150, neuerVertrag: NEU });
  const p = position(s);
  const w = p.wechsel!;

  it('der neue Vertrag wird wie ein Angebot gerechnet — ab dem nächsten Monat, mit derselben Lebenserwartung', () => {
    expect(w.neu.beitragMonat).toBeCloseTo(183, 6);
    expect(w.neu.bruttoRenteMonat).toBeCloseTo(330, 0);
    expect(w.neu.jahreAuszahlung).toBe(p.ergebnis.jahreAuszahlung);
    // Januar 2027 bis zum Rentenbeginn — dieselben Monate, die der alte Vertrag noch liefe
    expect(w.neu.monateEinzahlung).toBe(p.ergebnis.teilung!.kuenftig.monate);
  });

  it('im Ruhestand: die volle Rente gegen die beitragsfreie plus die neue', () => {
    expect(w.nettoRenteMonat!.weiterzahlen).toBe(p.ergebnis.nettoRenteMonat);
    expect(w.nettoRenteMonat!.neu).toBeCloseTo(p.beitragsfrei!.nettoRenteMonat + w.neu.nettoRenteMonat, 6);
  });

  it('330 € neu gegen 270 € Mehr-Rente alt bei gleichem Beitrag: der neue Vertrag ist besser', () => {
    expect(w.neu.rendite).toBeGreaterThan(p.beitragsfrei!.kuenftig.rendite);
    expect(w.besser).toBe('neu');
    expect(w.nettoRenteMonat!.neu).toBeGreaterThan(w.nettoRenteMonat!.weiterzahlen);
  });

  it('bringt der neue Vertrag weniger als die Mehr-Rente des alten, heißt es: weiterzahlen', () => {
    const schlechter = position(fall({ anfangsbeitragMonat: 123, beitragsfrei: 150, neuerVertrag: { ...NEU, renteMonat: 200 } })).wechsel!;
    expect(schlechter.besser).toBe('weiterzahlen');
    expect(schlechter.nettoRenteMonat!.neu).toBeLessThan(schlechter.nettoRenteMonat!.weiterzahlen);
  });

  it('der neue Vertrag steht neben dem RUHENDEN alten — nicht neben dem vollen', () => {
    // Als gewöhnliches Angebot käme er zu 420 € alter Rente dazu; hier zu 150 €.
    const alsAngebot = angebotPositionen(szenarioSchema.parse({
      ...s, loesungen: { ...s.loesungen, lebenserwartung: 87, angebote: [{ id: 'a', inhaber: 'A', ...NEU }] },
    }), HEUTE)[0]!.rente!;
    expect(w.neu.summeEinzahlung).toBeCloseTo(alsAngebot.summeEinzahlung, 4);
    expect(w.neu.nettoRenteMonat).toBeGreaterThanOrEqual(alsAngebot.nettoRenteMonat - 0.01);
  });

  it('ohne beitragsfreie Rente gibt es keinen Vergleich — es fehlte, was vom alten Vertrag bleibt', () => {
    expect(position(fall({ anfangsbeitragMonat: 123, neuerVertrag: NEU })).wechsel).toBeUndefined();
  });

  it('ohne Beitrag oder ohne Rente ist der neue Vertrag nicht zu rechnen', () => {
    expect(neuerVertragRechenbar(undefined)).toBe(false);
    expect(neuerVertragRechenbar({ ...NEU, renteMonat: 0 })).toBe(false);
    expect(neuerVertragRechenbar({ ...NEU, beitragMonat: 0 })).toBe(false);
    expect(neuerVertragRechenbar({ ...NEU, loesung: 'bav', agZuschussMonat: 50, beitragMonat: 0 })).toBe(true);
    expect(position(fall({ beitragsfrei: 150, neuerVertrag: { ...NEU, renteMonat: 0 } })).wechsel).toBeUndefined();
  });

  it('vorbelegt wird die Lösung, die dem alten Vertrag entspricht', () => {
    expect(loesungWie('basis')).toBe('basis');
    expect(loesungWie('bav')).toBe('bav');
    expect(loesungWie('bavUkasse')).toBe('bav');
    expect(loesungWie('riester')).toBe('avd');
    expect(loesungWie('prvRente')).toBe('privat');
  });

  it('gespeicherte Fälle ohne die neuen Felder laden und rechnen unverändert', () => {
    const alt = fall({ dynamik: 0.03 });
    expect(alt.tuev[0]!.anfangsbeitragMonat).toBeUndefined();
    expect(alt.tuev[0]!.beitragsfrei).toBeUndefined();
    expect(alt.tuev[0]!.neuerVertrag).toBeUndefined();
    const { teilung, ...ohne } = position(alt).ergebnis;
    const e = projiziere(alt);
    const zeile = e.zeilen.find((z) => z.jahr === e.ruhestandsjahr) ?? null;
    // Ein anderer Stichtag ändert nur die Teilung, keine der bisherigen Zahlen.
    const { teilung: spaeter, ...ohne2 } = tuevPositionen(alt, zeile, e.kapitalauszahlungen, new Date('2030-06-01T12:00:00'))[0]!.ergebnis;
    expect(ohne2).toEqual(ohne);
    expect(spaeter!.bisher.monate).toBeGreaterThan(teilung!.bisher.monate);
  });
});
