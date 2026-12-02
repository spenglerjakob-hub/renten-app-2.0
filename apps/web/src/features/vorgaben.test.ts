import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * WAECHTER: WAS DAS VERTRAGSFORMULAR ANZEIGT, BEVOR JEMAND TIPPT, IST DAS,
 * WOMIT GERECHNET WIRD.
 *
 * Die Felder eines Vertrags sind optional; das Formular zeigt fuer ein leeres
 * eine Vorgabe (`v.feld ?? wert`), und der Rechenkern nimmt fuer dasselbe
 * leere Feld seine eigene. Stimmen die beiden nicht ueberein, sieht der
 * Berater eine Annahme, die nicht gilt — bis er das Feld anfasst. So stand
 * bei der vermieteten Immobilie 1,5 % Mietsteigerung im Feld, gerechnet wurde
 * mit 0; beim Vertragsbeginn der Kapitalwahl 2010 im Feld, gerechnet mit
 * „Auszahlungsjahr minus 12“.
 *
 * Der Test liest beide Quelltexte: Jede Zahl, die das Formular als Vorgabe
 * zeigt, muss im Rechenkern fuer dasselbe Feld dieselbe sein. Die drei
 * Vorgaben, an denen es schon einmal schiefging, kommen als Konstante aus dem
 * Rechenkern — dort kann nichts auseinanderlaufen.
 */

const lies = (pfad: string) => readFileSync(fileURLToPath(new URL(pfad, import.meta.url)), 'utf8');
const FORMULAR = lies('./Vertraege.tsx');
const RECHENKERN = ['projection/timeline.ts', 'analyse/vertrags-tuev.ts']
  .map((d) => lies(`../../../../packages/engine/src/${d}`)).join('\n');

const VORGABE = /\bv\.(\w+) \?\? (-?\d[\d_.]*)/g;
function vorgaben(quelle: string): Map<string, Set<number>> {
  const m = new Map<string, Set<number>>();
  for (const [, feld, wert] of quelle.matchAll(VORGABE)) {
    m.set(feld!, (m.get(feld!) ?? new Set()).add(Number(wert!.replace(/_/g, ''))));
  }
  return m;
}

describe('Vorgaben im Vertragsformular', () => {
  const formular = vorgaben(FORMULAR);
  const kern = vorgaben(RECHENKERN);

  it('der Test findet die Vorgaben überhaupt', () => {
    expect([...formular.keys()]).toEqual(expect.arrayContaining(['renditeAnsparphase', 'renditeEntnahme', 'ter', 'entnahmedauer', 'teilfreistellung']));
    expect(kern.get('renditeAnsparphase')).toEqual(new Set([0.06]));
  });

  it('jede Zahl, die das Formular zeigt, ist die des Rechenkerns', () => {
    const abweichend: string[] = [];
    for (const [feld, werte] of formular) {
      const imKern = kern.get(feld);
      if (!imKern) continue; // nur im Formular gebraucht (Anzeige), der Rechenkern kennt keine eigene Vorgabe
      for (const w of werte) for (const k of imKern) if (w !== k) abweichend.push(`${feld}: Formular ${w}, Rechenkern ${k}`);
    }
    expect(abweichend).toEqual([]);
  });

  it('Mietsteigerung, Bewirtschaftungskosten und Vertragsbeginn kommen als Konstante aus dem Rechenkern', () => {
    expect(FORMULAR).toContain('v.dynamik ?? MIETSTEIGERUNG_VORGABE');
    expect(FORMULAR).toContain('v.bewirtschaftungskostenProzent ?? BEWIRTSCHAFTUNG_VORGABE_PROZENT');
    expect(FORMULAR).toContain('v.beginnJahr ?? VERTRAGSBEGINN_VORGABE');
    expect(RECHENKERN).toContain('v.dynamik ?? MIETSTEIGERUNG_VORGABE');
    expect(RECHENKERN).toContain('v.bewirtschaftungskostenProzent ?? BEWIRTSCHAFTUNG_VORGABE_PROZENT');
    expect(RECHENKERN).not.toMatch(/v\.beginnJahr \?\? (?!VERTRAGSBEGINN_VORGABE)/);
  });
});
