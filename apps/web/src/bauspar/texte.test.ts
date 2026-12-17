import { describe, expect, it } from 'vitest';
import { parameterFuer } from '@renten/engine';
import { VORGABE, annahmenAus } from './eingaben';
import {
  KIPPPUNKT_BIS, breakEvenText, ergebnisTexte, euroMitVorzeichen, jahreDativ, jahreText, prozentText, siegerVon,
} from './texte';
import { breakEven, kipppunkt, vergleiche, type Annahmen } from './vergleich';

const p = parameterFuer(2027, { indexRate: 0 }).avd;
/** Geschützte Leerzeichen lesbar machen — im Vergleich zählt der Wortlaut. */
const klar = (s: string) => s.replace(/\u00a0/g, ' ');

function texteFuer(a: Annahmen) {
  const t = ergebnisTexte(vergleiche(a, p), breakEven(a, p), kipppunkt(a, p, KIPPPUNKT_BIS), a.jahre);
  return Object.fromEntries(Object.entries(t).map(([k, w]) => [k, klar(w)]));
}

describe('Zahlen in Worten', () => {
  it('Prozent mit Komma, die Stellen nach Wahl', () => {
    expect(klar(prozentText(0.055))).toBe('5,5 %');
    expect(klar(prozentText(0.055, 2))).toBe('5,50 %');
    expect(klar(prozentText(0.4, 0))).toBe('40 %');
  });

  it('eine negative Rendite trägt ein echtes Minus, eine gerundete Null keins', () => {
    expect(klar(prozentText(-0.02))).toBe('\u22122,0 %');
    expect(klar(prozentText(-0.0001))).toBe('0,0 %');
  });

  it('Zahl und Zeichen bleiben beisammen — mit geschütztem Leerzeichen', () => {
    expect(prozentText(0.055)).toContain('\u00a0%');
    expect(jahreText(10)).toBe('10\u00a0Jahre');
  });

  it('Beträge mit Vorzeichen: was dazukommt und was abgeht', () => {
    expect(klar(euroMitVorzeichen(575.73))).toBe('+576 €');
    expect(klar(euroMitVorzeichen(-613.91))).toBe('\u2212614 €');
    expect(klar(euroMitVorzeichen(-0))).toBe('+0 €');
    expect(klar(euroMitVorzeichen(-0.4))).toBe('+0 €');
  });

  it('ein Jahr, mehrere Jahre — auch im Dativ', () => {
    expect(klar(jahreText(1))).toBe('1 Jahr');
    expect(klar(jahreText(10))).toBe('10 Jahre');
    expect(klar(jahreDativ(1))).toBe('1 Jahr');
    expect(klar(jahreDativ(10))).toBe('10 Jahren');
  });

  it('über 50 % nennt die Seite keine Break-even-Rendite mehr', () => {
    expect(klar(breakEvenText(0.5))).toBe('50,0 %');
    expect(klar(breakEvenText(0.51))).toBe('über 50 %');
    expect(klar(breakEvenText(0.0224, 2))).toBe('2,24 %');
  });
});

describe('das Ergebnis in Worten', () => {
  const vorgabe = annahmenAus(VORGABE);

  it('mit den Vorgaben: Depot vorn, 2,2 % Break-even, Kipppunkt ab 4 Jahren', () => {
    expect(texteFuer(vorgabe)).toEqual({
      sieger: 'depot',
      siegerText: 'Depot vorn',
      breakEven: '2,2 %',
      jahre: '10 Jahren',
      vorsprungEtikett: 'Vorsprung bei 5,5 % Depotrendite nach Kosten',
      vorsprung: '4.035 €',
      vorsprungZusatz: 'für das Depot',
      vorsprungKurz: '+4.035 €',
      kipppunkt: 'ab 4 Jahren',
      kipppunktZusatz: 'liegt das Depot bei 5,5 % nach Kosten vorn',
    });
  });

  it('bei kurzer Laufzeit liegt der Bausparvertrag vorn — der Vorsprung steht ohne Minus', () => {
    const t = texteFuer({ ...vorgabe, jahre: 2 });
    expect(t.sieger).toBe('bauspar');
    expect(t.siegerText).toBe('Bausparvertrag vorn');
    expect(t.vorsprungZusatz).toBe('für den Bausparvertrag');
    expect(t.vorsprung).toMatch(/^\d[\d.]* €$/);
    expect(t.vorsprungKurz).toBe(`+${t.vorsprung}`);
    expect(t.jahre).toBe('2 Jahren');
  });

  it('ohne Rendite gibt es keinen Kipppunkt — bis 40 Jahre', () => {
    const t = texteFuer({ ...vorgabe, rendite: 0 });
    expect(t.kipppunkt).toBe('keiner');
    expect(t.kipppunktZusatz).toBe('Bausparvertrag bis 40 Jahre vorn');
  });

  it('ohne Darlehensvorteil liegt das Depot bei jeder Laufzeit vorn', () => {
    const t = texteFuer({ ...vorgabe, marktzins: 0.02, guthabenzins: 0 });
    expect(t.kipppunkt).toBe('sofort');
    expect(t.kipppunktZusatz).toBe('Depot bei jeder Laufzeit vorn');
  });

  it('unter 50 Cent Unterschied gilt als Gleichstand', () => {
    const v = vergleiche(vorgabe, p, breakEven(vorgabe, p));
    expect(siegerVon(v)).toBe('gleich');
    const t = ergebnisTexte(v, breakEven(vorgabe, p), 4, 10);
    expect(t.siegerText).toBe('Gleichstand');
    expect(t.vorsprungZusatz).toBe('beide gleichauf');
    expect(t.vorsprungKurz).toBe('');
  });
});
