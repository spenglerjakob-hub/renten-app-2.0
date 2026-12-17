import { describe, expect, it } from 'vitest';
import { parameterFuer } from '@renten/engine';
import { VORGABE, annahmenAus } from './eingaben';
import { rechenwege, type Rechenweg } from './rechenweg';
import { steuerRaten, vergleiche, zinsvorteil, type Annahmen } from './vergleich';

const p = parameterFuer(2027, { indexRate: 0 }).avd;
const vorgabe = annahmenAus(VORGABE);
/** Geschützte Leerzeichen und das echte Minus lesbar machen — im Vergleich zählt der Wortlaut. */
const klar = (s: string) => s.replace(/\u00a0/g, ' ').replace(/\u2212/g, '-');

function wege(a: Annahmen): Record<Rechenweg['id'], { wert: string; schritte: string[] }> {
  return Object.fromEntries(rechenwege(a, vergleiche(a, p), p).map((w) => [w.id, { wert: klar(w.wert), schritte: w.schritte.map(klar) }])) as never;
}

describe('die Zwischenwerte, auf denen die Erklärtexte stehen', () => {
  const B = vergleiche(vorgabe, p).bauspar;

  it('Abschlussgebühr: Satz mal Bausparsumme, dazu die entgangenen Zinsen', () => {
    expect(B.abschlussgebuehr).toBeCloseTo(0.01 * B.bausparsumme, 9);
    expect(B.abschlussgebuehr).toBeCloseTo(584.05, 2);
    expect(B.abschlussgebuehr + B.zinsverlust).toBeCloseTo(B.gebuehr, 9);
    expect(B.gebuehr).toBeCloseTo(B.abschlussgebuehr * Math.pow(1.005, 10), 6);
  });

  it('Zinsvorteil: das Darlehen minus dem, was es am Markt für dieselbe Rate gäbe', () => {
    expect(B.darlehen - B.darlehenAmMarkt).toBeCloseTo(B.zinsvorteil, 9);
    expect(B.darlehenAmMarkt).toBeCloseTo(32_628.48, 2);
    // Probe: Ein Marktdarlehen in dieser Höhe hat genau die Rate des Bauspardarlehens.
    expect(zinsvorteil(B.darlehenAmMarkt, 0.04, 0.04, 10).rate).toBeCloseTo(B.rate, 6);
    expect(B.rateAmMarkt).toBeCloseTo(354.79, 2);
  });

  it('Steuer: Kapital mal Satz, in fünf gleichen Raten, 23 bis 27 Jahre nach der Verwendung', () => {
    const r = steuerRaten(B.kapital, 0.2, 35, 10);
    expect(r.nominal).toBeCloseTo(B.kapital * 0.2, 9);
    expect(r.rate * 5).toBeCloseTo(r.nominal, 9);
    expect([r.ersteNachJahren, r.letzteNachJahren]).toEqual([23, 27]);
    expect(r.barwert).toBeCloseTo(B.steuer, 9);
  });
});

describe('der Rechenweg in Worten — mit den Vorgaben der Seite', () => {
  const w = wege(vorgabe);

  it('sechs Posten in der Reihenfolge der Aufstellung', () => {
    expect(rechenwege(vorgabe, vergleiche(vorgabe, p), p).map((x) => x.titel)).toEqual([
      'Zulagen', 'Zinsen und Erträge', 'Abschlussgebühr samt Zinsverlust', 'Bausparsumme und Darlehen',
      'Steuer im Ruhestand, Barwert', 'Zinsvorteil Bauspardarlehen',
    ]);
  });

  it('Abschlussgebühr samt Zinsverlust: 584 € Gebühr und 30 € entgangene Zinsen sind 614 €', () => {
    expect(w.gebuehr.wert).toBe('-614 €');
    expect(w.gebuehr.schritte[0]).toBe('Die Abschlussgebühr beträgt 1,0 % der Bausparsumme: 58.405 € × 1,0 % = 584 €.');
    expect(w.gebuehr.schritte[2]).toBe('10 Jahre mit 0,50 % verzinst wären aus 584 € geworden: 584 € × 1,0511 = 614 €.');
    expect(w.gebuehr.schritte[3]).toBe('Davon sind 584 € die Gebühr selbst und 30 € entgangene Zinsen.');
  });

  it('Zinsvorteil: dieselbe Rate brächte am Markt weniger Darlehen', () => {
    expect(w.zinsvorteil.wert).toBe('+2.414 €');
    expect(w.zinsvorteil.schritte[0]).toBe('Das Bauspardarlehen: 35.043 € zu 2,50 % Sollzins über 10 Jahre — das sind 330,35 € im Monat.');
    expect(w.zinsvorteil.schritte[1]).toBe('Für dieselbe Monatsrate gäbe es am Markt bei 4,00 % nur 32.629 € Darlehen.');
    expect(w.zinsvorteil.schritte[2]).toBe('Der Unterschied ist der Zinsvorteil: 35.043 € - 32.629 € = 2.414 €.');
    expect(w.zinsvorteil.schritte[3]).toContain('kostete 354,79 € im Monat, also 24,44 € mehr — über 10 Jahre zusammen 2.933 €');
  });

  it('Bausparsumme: Guthaben geteilt durch die Ansparquote, der Rest ist Darlehen', () => {
    expect(w.bausparsumme.schritte[1]).toContain('23.362 € ÷ 40 % = 58.405 €');
    expect(w.bausparsumme.schritte[2]).toContain('58.405 € - 23.362 € = 35.043 €');
  });

  it('Steuer: 4.672 € in fünf Raten mit 68 bis 72, heute 2.849 € wert', () => {
    expect(w.steuer.wert).toBe('-2.849 € · -3.745 €');
    expect(w.steuer.schritte[0]).toContain('23.362 € × 20 % = 4.672 €');
    expect(w.steuer.schritte[1]).toContain('5 Jahresraten von je 934 €');
    expect(w.steuer.schritte[1]).toContain('mit 68 bis 72, vom Tag der Verwendung aus in 23 bis 27 Jahren');
    expect(w.steuer.schritte[2]).toContain('Mit 2 % pro Jahr abgezinst sind die 5 Raten am Tag der Verwendung 2.849 € wert.');
  });

  it('Zulagen: 180 € + 360 € sind 540 € im Jahr', () => {
    expect(w.zulagen.wert).toBe('5.400 €');
    expect(w.zulagen.schritte.slice(0, 3)).toEqual([
      '50 Cent je Euro auf die ersten 360 € Eigenbeitrag: 180 €.',
      '25 Cent je Euro auf die weiteren 1.440 €: 360 €.',
      'Zusammen 540 € im Jahr, in 10 Jahren 5.400 €.',
    ]);
  });

  it('Gedankenstriche sind keine Minuszeichen: Ein Minus steht nur zwischen zwei Beträgen', () => {
    for (const x of rechenwege(vorgabe, vergleiche(vorgabe, p), p)) {
      for (const s of x.schritte) {
        for (const m of s.matchAll(/.{2}\u2212.{2}/g)) expect(m[0], s).toMatch(/€ \u2212 \d/);
      }
    }
  });
});

describe('der Rechenweg in besonderen Fällen', () => {
  it('ohne Abschlussgebühr geht nichts ab', () => {
    expect(wege({ ...vorgabe, abschlussgebuehr: 0 }).gebuehr.schritte).toEqual(['Ohne Abschlussgebühr geht nichts ab.']);
  });

  it('ohne Guthabenzins entgehen auf die Gebühr keine Zinsen', () => {
    const g = wege({ ...vorgabe, guthabenzins: 0 }).gebuehr;
    expect(g.schritte.join(' ')).toContain('Ohne Guthabenzins entgehen darauf keine Zinsen.');
    expect(g.schritte.join(' ')).not.toContain('entgangene Zinsen');
  });

  it('liegt der Marktzins nicht über dem Sollzins, gibt es keinen Zinsvorteil — und der Text sagt es', () => {
    const z = wege({ ...vorgabe, marktzins: 0.02 }).zinsvorteil;
    expect(z.wert).toBe('+0 €');
    expect(z.schritte[1]).toContain('Am Markt kostet ein Darlehen 2,00 % — nicht mehr als das Bauspardarlehen.');
    expect(z.schritte[1]).toContain('setzt ihn auf null, nicht ins Minus');
  });

  it('ohne Steuersatz keine Steuer', () => {
    expect(wege({ ...vorgabe, steuersatz: 0 }).steuer.schritte).toEqual(['Ohne Steuersatz im Ruhestand fällt keine Steuer an.']);
  });

  it('Kinder, Einstiegsbonus und mehr als 1.800 € Beitrag stehen in den Zulagen', () => {
    const z = wege({ ...vorgabe, kinder: 2, alter: 24, eigenbeitrag: 3000 }).zulagen;
    expect(z.wert).toBe('11.600 €');
    expect(z.schritte).toContain('Über 1.800 € Eigenbeitrag steigt die Zulage nicht weiter.');
    expect(z.schritte).toContain('Kinderzulage: 2 × 300 € = 600 € — je Kind ein Euro für jeden eigenen Euro, höchstens 300 €.');
    expect(z.schritte).toContain('Zusammen 1.140 € im Jahr, in 10 Jahren 11.400 €.');
    expect(z.schritte.join(' ')).toContain('einmalig der Einstiegsbonus von 200 €');
  });

  it('unter dem Mindestbeitrag gibt es keine Zulage', () => {
    // Der Regler beginnt bei 120 €; der Kern rechnet auch darunter richtig.
    const z = wege({ ...vorgabe, eigenbeitrag: 100 }).zulagen;
    expect(z.wert).toBe('0 €');
    expect(z.schritte[0]).toContain('Unter 120 € Eigenbeitrag im Jahr gibt es keine Zulage');
  });

  it('ein Kurseinbruch steht bei den Erträgen des Depots — ohne Pluszeichen vor dem Rest', () => {
    const e = wege({ ...vorgabe, kurseinbruch: 0.2 }).ertraege;
    const satz = e.schritte[3]!;
    expect(satz).toMatch(/^Ohne Kurseinbruch brächten sie [\d.]+ €\. Der Einbruch von 20 % kurz vor der Entnahme nimmt [\d.]+ € vom ganzen Depot weg — es bleiben [\d.]+ €\.$/);
  });

  it('frisst der Kurseinbruch mehr als die Erträge, steht der Rest mit Minus da', () => {
    const e = wege({ ...vorgabe, kurseinbruch: 0.5 }).ertraege;
    expect(e.schritte[3]).toMatch(/es bleiben -[\d.]+ €\.$/);
  });

  it('die gerundeten Beträge gehen in jeder Rechnung auf', () => {
    const zahl = (t: string) => Number(t.replace(/\./g, ''));
    for (const a of [vorgabe, { ...vorgabe, jahre: 7, eigenbeitrag: 2460 }, { ...vorgabe, ansparquote: 0.3, abschlussgebuehr: 0.016, guthabenzins: 0.0125 },
      { ...vorgabe, jahre: 23, marktzins: 0.0565, darlehenszins: 0.0195, darlehenJahre: 17 }]) {
      const w = wege(a);
      const g = w.gebuehr.schritte[3]!.match(/Davon sind ([\d.]+) € die Gebühr selbst und ([\d.]+) € entgangene Zinsen/)!;
      expect(zahl(g[1]!) + zahl(g[2]!), w.gebuehr.schritte[3]).toBe(zahl(w.gebuehr.wert.replace(/[^\d.]/g, '')));
      const d = w.bausparsumme.schritte[2]!.match(/([\d.]+) € - ([\d.]+) € = ([\d.]+) €/)!;
      expect(zahl(d[1]!) - zahl(d[2]!), w.bausparsumme.schritte[2]).toBe(zahl(d[3]!));
      const z = w.zinsvorteil.schritte[2]!.match(/([\d.]+) € - ([\d.]+) € = ([\d.]+) €/)!;
      expect(zahl(z[1]!) - zahl(z[2]!), w.zinsvorteil.schritte[2]).toBe(zahl(z[3]!));
    }
  });
});
