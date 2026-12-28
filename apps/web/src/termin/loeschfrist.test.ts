import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * DIE LOESCHFRIST DER TERMINBUCHUNG steht an drei Stellen, die nichts
 * voneinander wissen: in der Datenbank (der taegliche Job loescht), auf der
 * Buchungsseite (Kunde und Berater lesen sie) und in der
 * Datenschutzerklaerung. Sagt eine etwas anderes, verspricht der Text eine
 * Frist, die nicht gilt. Dieser Test haelt die drei zusammen.
 */
const lies = (pfad: string) => readFileSync(new URL(pfad, import.meta.url), 'utf8');
const seite = lies('../../public/termin/index.html');
const recht = lies('../recht/Seite.tsx');
const MIGRATIONEN = new URL('../../../../supabase/migrations/', import.meta.url);
const datei = readdirSync(MIGRATIONEN).filter((n) => n.endsWith('_terminbuchung_loeschfrist.sql'));
const migration = datei.length === 1 ? readFileSync(new URL(datei[0]!, MIGRATIONEN), 'utf8') : '';
const tage = Number(/const LOESCHFRIST_TAGE = (\d+);/.exec(seite)?.[1]);

describe('Löschfrist der Terminbuchung', () => {
  it('die Buchungsseite nennt sie dem Kunden und dem Berater', () => {
    expect(tage).toBeGreaterThan(0);
    expect(seite).toContain('Sie werden spätestens ${LOESCHFRIST_TAGE} Tage nach dem Termin gelöscht.');
    expect(seite).toContain('Termine werden ${LOESCHFRIST_TAGE} Tage nach dem Termin automatisch gelöscht.');
  });

  it('die Datenbank setzt genau diese Frist durch — für Buchungen und für abgelaufene Sperrzeiten', () => {
    expect(datei).toHaveLength(1);
    expect([...migration.matchAll(/interval '(\d+) days'/g)].map((m) => Number(m[1]))).toEqual([tage, tage]);
    expect(migration).toMatch(/delete from public\.termin_buchungen b\s+where b\.ende < now\(\) - interval/);
    expect(migration).toMatch(/delete from public\.termin_sperren s\s+where s\.bis < now\(\) - interval/);
    expect(migration).toContain("select cron.schedule('termin-aufraeumen',");
  });

  it('die Datenschutzerklärung nennt dieselbe Zahl', () => {
    expect(recht).toContain(`<strong>spätestens ${tage} Tage nach dem Termin</strong>`);
    expect(recht).toContain(`Terminbuchung: Anfragen und Termine höchstens ${tage} Tage nach dem Termin, abgelaufene Sperrzeiten ${tage} Tage`);
    expect(recht).toContain(`längstens ${tage} Tage nach ihrem Ablauf`);
  });

  it('der Verweis der Buchungsseite führt zum Abschnitt der Datenschutzerklärung', () => {
    expect(seite).toContain("APP_URL + '/datenschutz#terminbuchung'");
    expect(recht).toContain('<P id="terminbuchung">');
  });
});
