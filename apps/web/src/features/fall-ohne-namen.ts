import type { SzenarioParsed } from '@renten/schema';

/**
 * DER FALL OHNE NAMEN — fuer den Anhang einer Rueckmeldung.
 *
 * Wer eine Frage zu einer Rechnung stellt, kann die Angaben des Falls
 * mitsenden. Um die Rechnung nachzuvollziehen, braucht niemand zu wissen,
 * WER der Kunde ist: Die Namen der Personen und der Vorname des Kindes einer
 * Kinderpolice gehen deshalb leer hinaus. Alles, woran die Rechnung haengt,
 * bleibt — Geburtsdaten, Einkommen, Vertraege, Annahmen.
 *
 * Die Bezeichnungen von Vertraegen und Angeboten („Anbieter / Tarif“) bleiben
 * ebenfalls: Sie benennen ein Produkt, keine Person, und ohne sie laesst sich
 * nicht sagen, um welchen Vertrag es in der Frage geht.
 *
 * Leer statt entfernt: Der Fall bleibt eine gueltige Datei und laesst sich im
 * Rechner wieder oeffnen.
 */
export function fallOhneNamen(s: SzenarioParsed): SzenarioParsed {
  return {
    ...s,
    personen: s.personen.map((p) => ({ ...p, name: '', vorname: '', nachname: '' })),
    vertraege: s.vertraege.map((v) => (
      v.versichertePerson ? { ...v, versichertePerson: { ...v.versichertePerson, vorname: '' } } : v
    )),
  };
}
