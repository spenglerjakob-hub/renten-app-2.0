import { describe, expect, it } from 'vitest';
import { parameterFuer } from '@renten/engine';
import { VORGABE, annahmenAus } from './eingaben';
import {
  KALKULATIONSZINS, RENTENBEGINN, STEUER_RATEN,
  breakEven, endwert, kipppunkt, laufzeiten, steuerFaktor, vergleiche, zinsvorteil, zulage,
} from './vergleich';

const p = parameterFuer(2027, { indexRate: 0 }).avd;
const vorgabe = annahmenAus(VORGABE);

describe('die Zulage — für beide Verträge gleich', () => {
  it('50 Cent je Euro auf die ersten 360 €, 25 Cent je Euro bis 1.800 €', () => {
    expect(zulage(360, 0, 35, 2, p)).toBe(180);
    expect(zulage(1800, 0, 35, 2, p)).toBe(540);
    expect(zulage(1200, 0, 35, 2, p)).toBe(180 + 210);
  });

  it('über 1.800 € Eigenbeitrag steigt sie nicht weiter', () => {
    expect(zulage(6840, 0, 35, 2, p)).toBe(540);
  });

  it('unter 120 € im Jahr entfällt sie ganz — nicht anteilig', () => {
    expect(zulage(119, 2, 35, 2, p)).toBe(0);
    expect(zulage(120, 0, 35, 2, p)).toBe(60);
  });

  it('je Kind ein Euro für jeden eigenen Euro, höchstens 300 €', () => {
    expect(zulage(1800, 2, 35, 2, p)).toBe(540 + 600);
    expect(zulage(200, 2, 35, 2, p)).toBe(100 + 400);
  });

  it('der Einstiegsbonus von 200 € kommt einmal: im ersten Sparjahr, unter 25', () => {
    expect(zulage(1800, 0, 24, 1, p)).toBe(740);
    expect(zulage(1800, 0, 24, 2, p)).toBe(540);
    expect(zulage(1800, 0, 25, 1, p)).toBe(540);
  });
});

describe('der Sparplan', () => {
  it('ohne Zins ist der Endwert die Summe aus Eigenbeiträgen und Zulagen', () => {
    const s = endwert(vorgabe, 10, 0, p);
    expect(s.eigen).toBe(18_000);
    expect(s.zulagen).toBe(5_400);
    expect(s.wert).toBeCloseTo(23_400, 6);
  });

  it('mit Zins wächst er darüber hinaus — monatliche Einzahlung, Zulage zum Jahresende', () => {
    // 150 € im Monat nachschüssig bei 6 % im Jahr über ein Jahr, dazu 540 € Zulage am Jahresende
    const monat = Math.pow(1.06, 1 / 12) - 1;
    const erwartet = 150 * ((Math.pow(1 + monat, 12) - 1) / monat) + 540;
    expect(endwert(vorgabe, 1, 0.06, p).wert).toBeCloseTo(erwartet, 6);
  });
});

describe('der Zinsvorteil des Bauspardarlehens', () => {
  it('zählt null, wenn der Marktzins nicht über dem Sollzins liegt', () => {
    expect(zinsvorteil(30_000, 0.025, 0.025, 10).vorteil).toBeCloseTo(0, 6);
    expect(zinsvorteil(30_000, 0.025, 0.02, 10).vorteil).toBe(0);
  });

  it('wächst mit dem Abstand zum Marktzins und mit der Laufzeit', () => {
    const nah = zinsvorteil(30_000, 0.025, 0.03, 10).vorteil;
    const weit = zinsvorteil(30_000, 0.025, 0.05, 10).vorteil;
    const lang = zinsvorteil(30_000, 0.025, 0.05, 20).vorteil;
    expect(nah).toBeGreaterThan(0);
    expect(weit).toBeGreaterThan(nah);
    expect(lang).toBeGreaterThan(weit);
  });

  it('ohne Sollzins ist die Rate die Tilgung allein', () => {
    expect(zinsvorteil(12_000, 0, 0.04, 10).rate).toBeCloseTo(100, 9);
  });
});

describe('die Steuer aufs Wohnförderkonto', () => {
  it('die Seite nennt 67, fünf Jahresraten und 2 % — so rechnet der Kern', () => {
    expect(RENTENBEGINN).toBe(67);
    expect(STEUER_RATEN).toBe(5);
    expect(KALKULATIONSZINS).toBe(0.02);
  });

  it('fünf Jahresraten ab dem Jahr nach Rentenbeginn, mit 2 % abgezinst', () => {
    // 35 Jahre alt, Entnahme in 10 Jahren: bis 67 sind es dann noch 22 Jahre
    let barwert = 0;
    for (let k = 1; k <= 5; k++) barwert += Math.pow(1.02, -(22 + k));
    expect(steuerFaktor(0.2, 35, 10)).toBeCloseTo((0.2 * barwert) / 5, 12);
  });

  it('je weiter der Ruhestand entfernt ist, desto kleiner ihr Barwert', () => {
    expect(steuerFaktor(0.2, 25, 10)).toBeLessThan(steuerFaktor(0.2, 45, 10));
  });

  it('wer bei der Entnahme schon 67 ist, zahlt ab dem Folgejahr', () => {
    expect(steuerFaktor(0.2, 60, 10)).toBeCloseTo(steuerFaktor(0.2, 60, 7), 12);
  });

  it('ohne Steuersatz keine Steuer', () => {
    expect(steuerFaktor(0, 35, 10)).toBe(0);
  });
});

describe('der Vergleich mit den Annahmen, mit denen die Seite beginnt', () => {
  const v = vergleiche(vorgabe, p);

  it('beide Wege zahlen dasselbe ein und bekommen dieselbe Zulage', () => {
    expect(v.bauspar.eigen).toBe(18_000);
    expect(v.depot.eigen).toBe(18_000);
    expect(v.bauspar.zulagen).toBe(5_400);
    expect(v.depot.zulagen).toBe(5_400);
  });

  it('der Bausparvertrag: Guthaben, Bausparsumme, Darlehen, Rate', () => {
    expect(v.bauspar.kapital).toBeCloseTo(23_361.82, 2);
    expect(v.bauspar.gebuehr).toBeCloseTo(613.91, 2);
    expect(v.bauspar.bausparsumme).toBeCloseTo(58_404.55, 2);
    expect(v.bauspar.darlehen).toBeCloseTo(35_042.73, 2);
    expect(v.bauspar.rate).toBeCloseTo(330.35, 2);
    expect(v.bauspar.zinsvorteil).toBeCloseTo(2_414.25, 2);
    expect(v.bauspar.gesamt).toBeCloseTo(22_927.01, 2);
  });

  it('das Guthaben ist genau die Ansparquote der Bausparsumme, die Gebühr ihr Satz davon — aufgezinst', () => {
    expect(v.bauspar.kapital / v.bauspar.bausparsumme).toBeCloseTo(0.4, 12);
    expect(v.bauspar.gebuehr).toBeCloseTo(0.01 * v.bauspar.bausparsumme * Math.pow(1.005, 10), 6);
  });

  it('das Depot: 5,5 % nach Kosten', () => {
    expect(v.renditeNetto).toBeCloseTo(0.055, 12);
    expect(v.depot.kapital).toBeCloseTo(30_706.90, 2);
    expect(v.depot.gesamt).toBeCloseTo(26_962.07, 2);
  });

  it('das Depot liegt rund 4.035 € vorn; nötig wären 2,24 % nach Kosten', () => {
    expect(v.vorsprungDepot).toBeCloseTo(4_035.06, 2);
    expect(breakEven(vorgabe, p)).toBeCloseTo(0.022418, 5);
  });

  it('die Posten gehen auf: Eigenbeiträge + Zulagen + Erträge − Gebühr = Kapital', () => {
    expect(v.bauspar.eigen + v.bauspar.zulagen + v.bauspar.ertrag - v.bauspar.gebuehr).toBeCloseTo(v.bauspar.kapital, 6);
    expect(v.bauspar.kapital - v.bauspar.steuer + v.bauspar.zinsvorteil).toBeCloseTo(v.bauspar.gesamt, 6);
    expect(v.depot.eigen + v.depot.zulagen + v.depot.ertrag).toBeCloseTo(v.depot.kapital, 6);
    expect(v.depot.kapital - v.depot.steuer).toBeCloseTo(v.depot.gesamt, 6);
  });
});

describe('Break-even und Kipppunkt', () => {
  it('bei der Break-even-Rendite sind beide Wege gleich viel wert', () => {
    for (const jahre of [1, 5, 10, 20, 30]) {
      const fall = { ...vorgabe, jahre };
      const v = vergleiche(fall, p, breakEven(fall, p));
      expect(Math.abs(v.vorsprungDepot)).toBeLessThan(0.01);
    }
  });

  it('die Break-even-Rendite hängt nicht an der angenommenen Depotrendite', () => {
    expect(breakEven({ ...vorgabe, rendite: 0.02 }, p)).toBeCloseTo(breakEven({ ...vorgabe, rendite: 0.09 }, p), 12);
  });

  it('je kürzer die Laufzeit, desto mehr Rendite braucht das Depot', () => {
    const reihe = laufzeiten(vorgabe, p, 30);
    expect(reihe).toHaveLength(30);
    expect(reihe.map((z) => z.jahre)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (let i = 1; i < reihe.length; i++) expect(reihe[i]!.breakEven).toBeLessThan(reihe[i - 1]!.breakEven);
    expect(reihe[9]!.breakEven).toBeCloseTo(breakEven(vorgabe, p), 12);
    expect(reihe[9]!.vorsprungDepot).toBeCloseTo(vergleiche(vorgabe, p).vorsprungDepot, 9);
  });

  it('mit den Vorgaben liegt das Depot ab 4 Jahren vorn', () => {
    expect(kipppunkt(vorgabe, p, 40)).toBe(4);
    expect(vergleiche({ ...vorgabe, jahre: 3 }, p).vorsprungDepot).toBeLessThan(0);
    expect(vergleiche({ ...vorgabe, jahre: 4 }, p).vorsprungDepot).toBeGreaterThan(0);
  });

  it('ohne Rendite gibt es keinen Kipppunkt', () => {
    expect(kipppunkt({ ...vorgabe, rendite: 0 }, p, 40)).toBeNull();
  });

  it('ohne Darlehensvorteil und ohne Guthabenzins liegt das Depot sofort vorn', () => {
    expect(kipppunkt({ ...vorgabe, marktzins: 0.02, guthabenzins: 0 }, p, 40)).toBe(1);
  });

  it('ein Kurseinbruch vor der Entnahme trifft nur das Depot', () => {
    const ohne = vergleiche(vorgabe, p);
    const mit = vergleiche({ ...vorgabe, kurseinbruch: 0.3 }, p);
    expect(mit.bauspar.gesamt).toBe(ohne.bauspar.gesamt);
    expect(mit.depot.kapital).toBeCloseTo(ohne.depot.kapital * 0.7, 6);
    expect(breakEven({ ...vorgabe, kurseinbruch: 0.3 }, p)).toBeGreaterThan(breakEven(vorgabe, p));
  });
});
