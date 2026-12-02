import { describe, expect, it } from 'vitest';
import { betragText, mitTausenderpunkten, zahlAusText } from './tausender';

/** Tippt Zeichen fuer Zeichen ans Ende — wie jemand, der einen Betrag eingibt. */
function tippe(zeichen: string): string {
  let text = '';
  for (const z of zeichen) text = mitTausenderpunkten(text + z, text.length + 1).text;
  return text;
}

describe('Tausenderpunkte beim Tippen', () => {
  it('nach drei und nach sechs Stellen steht ein Punkt', () => {
    expect(tippe('999')).toBe('999');
    expect(tippe('1000')).toBe('1.000');
    expect(tippe('85000')).toBe('85.000');
    expect(tippe('100000')).toBe('100.000');
    expect(tippe('1000000')).toBe('1.000.000');
  });

  it('Cent bleiben möglich: das Komma, höchstens zwei Stellen, so wie getippt', () => {
    expect(tippe('1234,5')).toBe('1.234,5');
    expect(tippe('1234,50')).toBe('1.234,50');
    expect(tippe('1234,567')).toBe('1.234,56');
    expect(tippe('12,')).toBe('12,');
    expect(tippe(',5')).toBe('0,5');
    expect(tippe('1,2,3')).toBe('1,23');
  });

  it('eingefügter Text mit Punkten, Leerzeichen oder Eurozeichen wird neu gesetzt', () => {
    expect(mitTausenderpunkten('1.2.3.4', 7).text).toBe('1.234');
    expect(mitTausenderpunkten('85 000 €', 8).text).toBe('85.000');
    expect(mitTausenderpunkten('100.000,00 €', 12).text).toBe('100.000,00');
  });

  it('führende Nullen fallen weg, eine einzelne Null bleibt, leer bleibt leer', () => {
    expect(tippe('007')).toBe('7');
    expect(tippe('0')).toBe('0');
    expect(tippe('0,05')).toBe('0,05');
    expect(mitTausenderpunkten('', 0)).toEqual({ text: '', cursor: 0 });
    expect(mitTausenderpunkten('abc', 3).text).toBe('');
  });

  it('der Cursor bleibt hinter demselben Zeichen — auch wenn davor ein Punkt entsteht oder verschwindet', () => {
    // „85000“, Cursor am Ende
    expect(mitTausenderpunkten('85000', 5)).toEqual({ text: '85.000', cursor: 6 });
    // In „85.000“ nach der 8 eine 1 getippt: „815.000“, Cursor hinter der 1
    expect(mitTausenderpunkten('815.000', 2)).toEqual({ text: '815.000', cursor: 2 });
    // In „1.000“ vorn eine 2 getippt: „21.000“, Cursor hinter der 2
    expect(mitTausenderpunkten('21.000', 1)).toEqual({ text: '21.000', cursor: 1 });
    // Aus „1.000“ die letzte Null gelöscht: „100“, Cursor am Ende
    expect(mitTausenderpunkten('1.00', 4)).toEqual({ text: '100', cursor: 3 });
    // In „1.234,5“ hinter dem Komma weitergetippt
    expect(mitTausenderpunkten('1.234,56', 8)).toEqual({ text: '1.234,56', cursor: 8 });
    // „,5“ wird „0,5“: Der Cursor steht weiter hinter der 5
    expect(mitTausenderpunkten(',5', 2)).toEqual({ text: '0,5', cursor: 3 });
  });

  it('ein Minus bleibt nur, wo das Feld es erlaubt', () => {
    expect(mitTausenderpunkten('-1500', 5).text).toBe('1.500');
    expect(mitTausenderpunkten('-1500', 5, true)).toEqual({ text: '-1.500', cursor: 6 });
  });
});

describe('Betrag im Feld und zurück', () => {
  it('zeigt Tausenderpunkte und nur vorhandene Nachkommastellen', () => {
    expect(betragText(1000)).toBe('1.000');
    expect(betragText(100000)).toBe('100.000');
    expect(betragText(1234.5)).toBe('1.234,5');
    expect(betragText(1234.567)).toBe('1.234,57');
    expect(betragText(0)).toBe('0');
  });

  it('liest den getippten Text als Zahl — Punkt ist Tausenderpunkt, Komma trennt', () => {
    expect(zahlAusText('1.000')).toBe(1000);
    expect(zahlAusText('1.234,56')).toBe(1234.56);
    expect(zahlAusText('12,')).toBe(12);
    expect(zahlAusText('2,5')).toBe(2.5);
    for (const n of [0, 7, 999, 1000, 85000, 1234.5, 1000000]) expect(zahlAusText(betragText(n))).toBe(n);
  });
});
