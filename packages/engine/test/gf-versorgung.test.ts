import { describe, it, expect } from 'vitest';
import {
  gfVersorgung, unternehmenssteuer, koerperschaftsteuersatz, type GfEingaben,
} from '../src/analyse/gf-versorgung.js';
import { bruttoZuNetto } from '../src/erwerb/netto.js';
import { parameterFuer } from '../src/params/registry.js';

const p = parameterFuer(2027, { indexRate: 0 });
const steuer = { verheiratet: false, bundesland: 'Baden-Württemberg', kirchensteuerpflichtig: false };

const eingaben = (over: Partial<GfEingaben> = {}): GfEingaben => ({
  jahresbrutto: 120_000,
  beitragMonat: 708,
  finanzierung: 'firma',
  ukasseMonat: 0,
  privatVersichert: true,
  pkvPraemieMonat: 750,
  kinder: { hatKinder: true, kinderUnter25: 0 },
  unternehmensSteuersatz: unternehmenssteuer(400, 2027, p).gesamt,
  alter: 45,
  rentenalter: 67,
  rendite: 0.04,
  beherrschend: true,
  ...over,
});

describe('Steuersätze der GmbH', () => {
  it('Körperschaftsteuer: 15 % bis 2027, dann je Jahr ein Punkt weniger bis 10 % ab 2032', () => {
    expect([2026, 2027, 2028, 2029, 2030, 2031, 2032, 2040].map(koerperschaftsteuersatz))
      .toEqual([0.15, 0.15, 0.14, 0.13, 0.12, 0.11, 0.10, 0.10]);
  });

  it('bei 400 % Hebesatz: 15 % + 0,825 % Soli + 14 % Gewerbesteuer = 29,825 %', () => {
    const u = unternehmenssteuer(400, 2027, p);
    expect(u.koerperschaftsteuer).toBe(0.15);
    expect(u.soli).toBeCloseTo(0.00825, 10);
    expect(u.gewerbesteuer).toBeCloseTo(0.14, 10);
    expect(u.gesamt).toBeCloseTo(0.29825, 10);
  });

  it('der Hebesatz der Gemeinde bewegt nur die Gewerbesteuer', () => {
    expect(unternehmenssteuer(200, 2027, p).gewerbesteuer).toBeCloseTo(0.07, 10);
    expect(unternehmenssteuer(490, 2027, p).gesamt).toBeCloseTo(0.15825 + 0.1715, 10);
    expect(unternehmenssteuer(400, 2032, p).gesamt).toBeCloseTo(0.1055 + 0.14, 10);
  });
});

describe('Direktversicherung, von der GmbH bezahlt', () => {
  const r = gfVersorgung(eingaben(), steuer, p);

  it('2027 sind 708 € im Monat steuerfrei — 8 % der Beitragsbemessungsgrenze', () => {
    expect(r.jahr).toBe(2027);
    expect(r.rahmenSteuerfreiMonat).toBeCloseTo(708, 10);
    expect(r.direkt).toEqual({ beitragMonat: 708, steuerfreiMonat: 708, steuerpflichtigMonat: 0 });
  });

  it('die GmbH setzt 8.496 € im Jahr als Betriebsausgabe ab und spart darauf 29,825 %', () => {
    expect(r.firma.aufwandMonat).toBe(708);
    expect(r.firma.betriebsausgabeJahr).toBe(8496);
    expect(r.firma.steuerersparnisMonat).toBeCloseTo(708 * 0.29825, 8);
    expect(r.firma.nettoMonat).toBeCloseTo(496.84, 2);
  });

  it('der Geschäftsführer verzichtet auf nichts', () => {
    expect(r.gf.nettoAufwandMonat).toBe(0);
    expect(r.gf.nettoMitMonat).toBeCloseTo(r.gf.nettoOhneMonat, 8);
    expect(r.gf.ersparnisMonat).toBe(0);
  });

  it('er zahlt keine Renten- und Arbeitslosenversicherung, die PKV ganz allein', () => {
    const n = bruttoZuNetto(120_000, { ...steuer, kinder: { hatKinder: true, kinderUnter25: 0 }, beamter: true, privatVersichert: true, pkvPraemieMonat: 750 }, p);
    expect(n.sv).toBe(750 * 12);
    expect(r.gf.nettoOhneMonat).toBeCloseTo(n.jahresnetto / 12, 8);
  });

  it('über dem Rahmen ist der Beitrag Arbeitslohn: Der Geschäftsführer zahlt die Steuer darauf', () => {
    const x = gfVersorgung(eingaben({ beitragMonat: 1000 }), steuer, p);
    expect(x.direkt.steuerpflichtigMonat).toBeCloseTo(292, 10);
    expect(x.gf.nettoAufwandMonat).toBeCloseTo(292 * x.gf.grenzsteuersatz, 0);
    expect(x.firma.aufwandMonat).toBe(1000);
    expect(x.hinweise.join(' ')).toContain('bis 708 € im Monat');
  });
});

describe('Direktversicherung aus dem Gehalt (Entgeltumwandlung)', () => {
  const r = gfVersorgung(eingaben({ finanzierung: 'umwandlung' }), steuer, p);

  it('die GmbH wendet nichts zusätzlich auf', () => {
    expect(r.firma.aufwandMonat).toBe(0);
    expect(r.firma.nettoMonat).toBe(0);
  });

  it('der Geschäftsführer verzichtet netto auf weniger als den Beitrag — um seine Steuer', () => {
    expect(r.gf.nettoAufwandMonat).toBeGreaterThan(300);
    expect(r.gf.nettoAufwandMonat).toBeLessThan(708);
    expect(r.gf.nettoAufwandMonat + r.gf.ersparnisMonat).toBeCloseTo(708, 8);
    // privat versichert und über allen Grenzen: Die Ersparnis ist die Steuer auf 8.496 € weniger Gehalt.
    expect(r.gf.ersparnisMonat).toBeCloseTo(708 * r.gf.grenzsteuersatz, 0);
  });

  it('freiwillig gesetzlich unter der Grenze: Nur 4 % der Bemessungsgrenze sind beitragsfrei', () => {
    const basis = eingaben({ finanzierung: 'umwandlung', privatVersichert: false, jahresbrutto: 70_000 });
    const voll = gfVersorgung(basis, steuer, p);
    const halb = gfVersorgung({ ...basis, beitragMonat: 354 }, steuer, p);
    // Die ersten 354 € sparen Steuer UND Kassenbeitrag, die zweiten nur noch Steuer.
    const ersparnisErste = halb.gf.ersparnisMonat;
    const ersparnisZweite = voll.gf.ersparnisMonat - halb.gf.ersparnisMonat;
    expect(ersparnisZweite).toBeLessThan(ersparnisErste - 30);
    expect(ersparnisZweite).toBeGreaterThan(354 * 0.3);
  });

  it('eine Entgeltumwandlung muss nicht erdient werden', () => {
    const alt = gfVersorgung(eingaben({ finanzierung: 'umwandlung', alter: 62 }), steuer, p);
    expect(alt.erdienbarkeit.noetig).toBe(false);
    expect(alt.hinweise.join(' ')).not.toContain('erdienen');
  });
});

describe('Unterstützungskasse', () => {
  it('die Zuwendung ist kein Arbeitslohn — auch weit über dem Rahmen der Direktversicherung', () => {
    const r = gfVersorgung(eingaben({ ukasseMonat: 2000 }), steuer, p);
    expect(r.vorsorgeMonat).toBe(2708);
    expect(r.gf.nettoAufwandMonat).toBe(0);
    expect(r.firma.aufwandMonat).toBe(2708);
    expect(r.firma.betriebsausgabeJahr).toBe(2708 * 12);
    expect(r.firma.nettoMonat).toBeCloseTo(2708 * (1 - 0.29825), 8);
  });

  it('neben einer Entgeltumwandlung zahlt die GmbH nur die Unterstützungskasse', () => {
    const r = gfVersorgung(eingaben({ finanzierung: 'umwandlung', ukasseMonat: 500 }), steuer, p);
    expect(r.firma.aufwandMonat).toBe(500);
    expect(r.vorsorgeMonat).toBe(1208);
    expect(r.erdienbarkeit.noetig).toBe(true);
  });
});

describe('derselbe Gewinn auf drei Wegen', () => {
  const r = gfVersorgung(eingaben(), steuer, p);

  it('in die Betriebsrente fließt er ganz', () => {
    expect(r.wege.betragMonat).toBe(708);
    expect(r.wege.betriebsrenteMonat).toBe(708);
  });

  it('als Gehalt bleibt, was die Lohnsteuer übrig lässt', () => {
    // Zwischen 42 % mit vollem Soli (44,31 %) und dem Satz auf den ersten Euro: Bei diesem Gehalt
    // laeuft die Milderungszone des Soli gerade aus, die Steuer auf 8.496 € mehr liegt dazwischen.
    expect(r.gf.grenzsteuersatz).toBeCloseTo(0.42 * 1.119, 3);
    expect(r.wege.gehaltNettoMonat).toBeGreaterThanOrEqual(708 * (1 - r.gf.grenzsteuersatz));
    expect(r.wege.gehaltNettoMonat).toBeLessThanOrEqual(708 * (1 - 0.4431));
    const mehr = bruttoZuNetto(120_000 + 8496, { ...steuer, kinder: { hatKinder: true, kinderUnter25: 0 }, beamter: true, privatVersichert: true, pkvPraemieMonat: 750 }, p);
    expect(r.wege.gehaltNettoMonat).toBeCloseTo(mehr.jahresnetto / 12 - r.gf.nettoOhneMonat, 8);
  });

  it('als Ausschüttung zahlt erst die GmbH, dann der Gesellschafter 26,375 %', () => {
    expect(r.wege.ausschuettungVorSteuerMonat).toBeCloseTo(708 * (1 - 0.29825), 8);
    expect(r.wege.ausschuettungNettoMonat).toBeCloseTo(708 * (1 - 0.29825) * (1 - 0.26375), 6);
  });

  it('mit Kirchensteuer kommt von der Ausschüttung weniger an', () => {
    const k = gfVersorgung(eingaben(), { ...steuer, kirchensteuerpflichtig: true }, p);
    expect(k.wege.ausschuettungNettoMonat).toBeLessThan(r.wege.ausschuettungNettoMonat);
  });

  it('bei reiner Entgeltumwandlung vergleicht die Seite den Beitrag selbst', () => {
    expect(gfVersorgung(eingaben({ finanzierung: 'umwandlung' }), steuer, p).wege.betragMonat).toBe(708);
  });
});

describe('Kapital zum Rentenalter', () => {
  it('ohne Wertentwicklung die Summe der Beiträge', () => {
    const r = gfVersorgung(eingaben({ rendite: 0 }), steuer, p);
    expect(r.kapital.jahre).toBe(22);
    expect(r.kapital.eingezahlt).toBe(708 * 12 * 22);
    expect(r.kapital.zumRentenalter).toBeCloseTo(708 * 12 * 22, 6);
  });

  it('mit 4 % im Jahr rund 296.000 € aus 708 € im Monat über 22 Jahre', () => {
    const r = gfVersorgung(eingaben(), steuer, p);
    const m = Math.pow(1.04, 1 / 12) - 1;
    expect(r.kapital.zumRentenalter).toBeCloseTo(708 * ((Math.pow(1 + m, 264) - 1) / m), 4);
    expect(Math.round(r.kapital.zumRentenalter / 1000)).toBe(296);
  });
});

describe('Basisrente neben der Betriebsrente', () => {
  it('mit Betriebsrente wird der Höchstbetrag um 18,6 % des Gehalts bis zur Bemessungsgrenze gekürzt', () => {
    const r = gfVersorgung(eingaben(), steuer, p);
    expect(r.basisrente.hoechstbetrag).toBe(32_308);
    expect(r.basisrente.kuerzung).toBeCloseTo(0.186 * 106_200, 6);
    // Die Seite nennt die Rechnung: Satz mal Grundlage
    expect(r.basisrente.kuerzungSatz).toBe(0.186);
    expect(r.basisrente.kuerzungGrundlage).toBe(106_200);
    expect(r.basisrente.kuerzungSatz * r.basisrente.kuerzungGrundlage).toBeCloseTo(r.basisrente.kuerzung, 9);
    expect(r.basisrente.rahmenJahr).toBeCloseTo(32_308 - 19_753.2, 6);
    expect(r.basisrente.rahmenOhneBavJahr).toBe(32_308);
    expect(r.hinweise.join(' ')).toContain('Höchstbetrag für die Basisrente');
    expect(r.hinweise.join(' ')).toContain('nicht um die Betriebsrente selbst');
  });

  it('unter der Bemessungsgrenze zählt das eigene Gehalt', () => {
    const r = gfVersorgung(eingaben({ jahresbrutto: 80_000 }), steuer, p);
    expect(r.basisrente.kuerzung).toBeCloseTo(0.186 * 80_000, 6);
    expect(r.basisrente.kuerzungGrundlage).toBe(80_000);
  });

  it('ohne jede Betriebsrente bleibt der volle Rahmen', () => {
    const r = gfVersorgung(eingaben({ beitragMonat: 0 }), steuer, p);
    expect(r.basisrente.kuerzung).toBe(0);
    expect(r.basisrente.rahmenJahr).toBe(32_308);
  });

  it('gekürzt wird auch bei Entgeltumwandlung und bei der Unterstützungskasse', () => {
    expect(gfVersorgung(eingaben({ finanzierung: 'umwandlung' }), steuer, p).basisrente.kuerzung).toBeGreaterThan(0);
    expect(gfVersorgung(eingaben({ beitragMonat: 0, ukasseMonat: 100 }), steuer, p).basisrente.kuerzung).toBeGreaterThan(0);
  });

  it('Verheiratete haben den doppelten Höchstbetrag', () => {
    const r = gfVersorgung(eingaben(), { ...steuer, verheiratet: true }, p);
    expect(r.basisrente.hoechstbetrag).toBe(64_616);
  });

  it('die Steuerersparnis bei voller Ausschöpfung liegt nahe am Grenzsteuersatz', () => {
    const r = gfVersorgung(eingaben(), steuer, p);
    const quote = r.basisrente.steuerersparnisJahr / r.basisrente.rahmenJahr;
    expect(quote).toBeGreaterThan(0.42);
    expect(quote).toBeLessThanOrEqual(r.gf.grenzsteuersatz + 0.001);
  });
});

describe('Erdienbarkeit einer Zusage der GmbH', () => {
  it('beherrschend: zehn Jahre bis zum Rentenalter und jünger als 60', () => {
    expect(gfVersorgung(eingaben({ alter: 57 }), steuer, p).erdienbarkeit).toEqual({ noetig: true, jahreBisRente: 10, stand: 'erfuellt' });
    expect(gfVersorgung(eingaben({ alter: 58 }), steuer, p).erdienbarkeit.stand).toBe('kritisch');
    expect(gfVersorgung(eingaben({ alter: 60, rentenalter: 70 }), steuer, p).erdienbarkeit.stand).toBe('kritisch');
    expect(gfVersorgung(eingaben({ alter: 59, rentenalter: 70 }), steuer, p).erdienbarkeit.stand).toBe('erfuellt');
  });

  it('der Hinweis nennt Jahre und Alter und die Folge', () => {
    const h = gfVersorgung(eingaben({ alter: 61 }), steuer, p).hinweise.join(' ');
    expect(h).toContain('Hier sind es 6 Jahre im Alter von 61');
    expect(h).toContain('verdeckte Gewinnausschüttung');
    expect(h).toContain('Entgeltumwandlung ist davon nicht betroffen');
  });

  it('nicht beherrschend: zwischen drei und zehn Jahren hängt es an der Betriebszugehörigkeit', () => {
    expect(gfVersorgung(eingaben({ beherrschend: false, alter: 61 }), steuer, p).erdienbarkeit.stand).toBe('pruefen');
    expect(gfVersorgung(eingaben({ beherrschend: false, alter: 62, rentenalter: 72 }), steuer, p).erdienbarkeit.stand).toBe('erfuellt');
    expect(gfVersorgung(eingaben({ beherrschend: false, alter: 65 }), steuer, p).erdienbarkeit.stand).toBe('kritisch');
    expect(gfVersorgung(eingaben({ beherrschend: false, alter: 61 }), steuer, p).hinweise.join(' ')).toContain('mindestens zwölf Jahre angehört');
  });
});
