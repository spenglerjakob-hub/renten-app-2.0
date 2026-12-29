import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProzentFeld, prozent, prozentGenau } from './Feld';

/**
 * LAUFENDE KOSTEN (TER) AUF ZWEI NACHKOMMASTELLEN. Das Prozentfeld zeigt
 * sonst eine Stelle — und weil ein neuer Wert sofort wieder im Feld steht,
 * sprang „0,07“ beim Tippen auf „0,1“. Fuer die TER eines Wertpapierdepots
 * ist 0,07 % aber ein ueblicher Wert.
 */
const wertImFeld = (html: string) => /<input[^>]* value="([^"]*)"/.exec(html)?.[1];
const feld = (wert: number, stellen?: number) =>
  wertImFeld(renderToStaticMarkup(<ProzentFeld label="Laufende Kosten (TER)" wert={wert} onChange={() => {}} max={5} stellen={stellen} />));

describe('Prozentfeld: Nachkommastellen', () => {
  it('mit zwei Stellen bleibt 0,07 % stehen — auch so, wie die Eingabe gespeichert wird', () => {
    expect(feld(0.0007, 2)).toBe('0,07');
    // Gespeichert wird Eingabe / 100; das ist nicht immer genau die Dezimalzahl.
    for (const eingabe of [0.07, 0.12, 0.29, 0.2, 1.25, 0.05]) {
      expect(feld(eingabe / 100, 2)).toBe(String(eingabe).replace('.', ','));
    }
  });

  it('eine runde Angabe bekommt keine Null angehängt', () => {
    expect(feld(0.002, 2)).toBe('0,2');
    expect(feld(0.01, 2)).toBe('1');
  });

  it('ohne die Angabe rundet das Feld weiter auf eine Stelle — für Rendite und Inflation', () => {
    expect(feld(0.0007)).toBe('0,1');
    expect(feld(0.06)).toBe('6');
  });

  it('beide Felder „Laufende Kosten (TER)“ der Verträge nehmen zwei Stellen', () => {
    const quelle = readFileSync(new URL('../features/Vertraege.tsx', import.meta.url), 'utf8');
    // Bis zum Ende des Elements — im Element steht ein Pfeil (=>), deshalb nicht einfach „bis zum naechsten >“.
    const felder = [...quelle.matchAll(/<ProzentFeld label="Laufende Kosten \(TER\)"[\s\S]*?\/>/g)].map((m) => m[0]);
    expect(felder).toHaveLength(2);
    for (const f of felder) expect(f).toContain('stellen={2}');
  });
});

describe('prozentGenau: der Ausdruck nennt die Kosten so genau wie die Eingabe', () => {
  it('mindestens eine, höchstens zwei Stellen', () => {
    expect(prozentGenau(0.0007)).toBe('0,07 %');
    expect(prozentGenau(0.002)).toBe('0,2 %');
    expect(prozentGenau(0.0125)).toBe('1,25 %');
    expect(prozentGenau(0.01)).toBe('1,0 %');
    expect(prozentGenau(Number.NaN)).toBe('0,0 %');
  });

  it('prozent dagegen rundete 0,07 % auf 0,1 % — so stand es bisher in der Vertragsliste', () => {
    expect(prozent(0.0007)).toBe('0,1 %');
    expect(readFileSync(new URL('../druck/Vertragsliste.tsx', import.meta.url), 'utf8')).toContain('`${prozentGenau(v.ter)} Kosten`');
  });
});
