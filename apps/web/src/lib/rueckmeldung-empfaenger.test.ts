import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BETREIBER_POSTFACH, empfaengerVon, ersatzHinweis, ersatzVon } from '../../../../supabase/functions/rueckmeldung-benachrichtigung/empfaenger';
import { BETREIBER } from '../recht/betreiber';

/**
 * AN WEN DIE MAIL ZU EINER RUECKMELDUNG GEHT: an das Postfach des Betreibers
 * (die Adresse im Impressum) — nicht an die Adresse, mit der sich der
 * Betreiber anmeldet.
 */
const KONTEN = ['anmeldung@beispiel.invalid'];

describe('Empfänger der Benachrichtigung zu einer Rückmeldung', () => {
  it('ohne Secret: das Postfach aus dem Impressum, nicht die Anmeldeadresse des Betreiberkontos', () => {
    expect(BETREIBER_POSTFACH).toBe(BETREIBER.email);
    expect(empfaengerVon(undefined, KONTEN)).toEqual([BETREIBER.email]);
    expect(empfaengerVon('', KONTEN)).toEqual([BETREIBER.email]);
    expect(empfaengerVon('   ', KONTEN)).toEqual([BETREIBER.email]);
  });

  it('das Secret RUECKMELDUNG_AN nennt eine andere Adresse — auch mehrere, ohne Doppelte', () => {
    expect(empfaengerVon('team@beispiel.invalid', KONTEN)).toEqual(['team@beispiel.invalid']);
    expect(empfaengerVon(' a@beispiel.invalid , b@beispiel.invalid,a@beispiel.invalid ', KONTEN))
      .toEqual(['a@beispiel.invalid', 'b@beispiel.invalid']);
  });

  it('steht im Secret nichts Gültiges, bleiben die Betreiber-Konten — nie ohne Empfänger', () => {
    expect(empfaengerVon('keine-adresse', KONTEN)).toEqual(KONTEN);
    expect(empfaengerVon('keine-adresse', [null, 7, 'ohne-at', 'x@beispiel.invalid'])).toEqual(['x@beispiel.invalid']);
    expect(empfaengerVon('keine-adresse', undefined)).toEqual([]);
  });

  it('die Funktion verschickt an genau diese Adressen', () => {
    const quelle = readFileSync(new URL('../../../../supabase/functions/rueckmeldung-benachrichtigung/index.ts', import.meta.url), 'utf8');
    expect(quelle).toContain("import { empfaengerVon, ersatzHinweis, ersatzVon } from './empfaenger.ts';");
    expect(quelle).toContain("const empfaenger = empfaengerVon(Deno.env.get('RUECKMELDUNG_AN'), r.betreiber);");
    expect(quelle).toContain('info = await sende(empfaenger);');
    expect(quelle).toContain('info = await sende(ersatz, ersatzHinweis(empfaenger));');
  });

  it('lehnt der Mailserver das Postfach ab, geht die Mail an die Konten — mit dem Grund', () => {
    expect(ersatzVon([BETREIBER.email], KONTEN)).toEqual(KONTEN);
    // Wer schon Empfänger war, bekommt keine zweite Mail; ohne Konto gibt es keinen Ersatz.
    expect(ersatzVon(['Anmeldung@beispiel.invalid'], KONTEN)).toEqual([]);
    expect(ersatzVon([BETREIBER.email], [])).toEqual([]);
    expect(ersatzHinweis([BETREIBER.email])).toContain(`Die Zustellung an ${BETREIBER.email} ist fehlgeschlagen`);
  });
});
