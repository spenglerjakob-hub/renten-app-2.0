import { describe, expect, it } from 'vitest';
import { szenarioSchema } from '@renten/schema';
import { standardSzenario } from '../store/standard';
import { fallOhneNamen } from './fall-ohne-namen';

/**
 * Der Anhang einer Rueckmeldung: der Fall OHNE NAMEN. Geprueft wird am
 * fertigen Text — so, wie er in die Datenbank geht.
 */
function fallMitNamen() {
  const s = standardSzenario();
  return szenarioSchema.parse({
    ...s,
    personen: [
      { ...s.personen[0], name: 'Erika Beispielfrau', vorname: 'Erika', nachname: 'Beispielfrau' },
      { ...s.personen[0], id: 'B', name: 'Hugo Probemann', vorname: 'Hugo', nachname: 'Probemann' },
    ],
    vertraege: [
      {
        id: 'v1', typ: 'prvRente', schicht: 3, inhaber: 'A', name: 'Musterleben Tarif R1', brutto: 250,
        versichertePerson: { vorname: 'Lieselotte', geburtsdatum: '01.05.2019', rentenbeginn: '', steuersatzImAlter: 0.25 },
      },
      { id: 'v2', typ: 'prvRente', schicht: 3, inhaber: 'B', name: 'Depot', brutto: 100 },
    ],
  });
}

describe('fallOhneNamen', () => {
  it('nimmt jeden Namen heraus — auch den Vornamen des Kindes einer Kinderpolice', () => {
    const text = JSON.stringify(fallOhneNamen(fallMitNamen()));
    for (const name of ['Erika', 'Beispielfrau', 'Hugo', 'Probemann', 'Lieselotte']) {
      expect(text, name).not.toContain(name);
    }
  });

  it('laesst alles stehen, woran die Rechnung haengt', () => {
    const mit = fallMitNamen();
    const ohne = fallOhneNamen(mit);
    expect(ohne.personen.map((p) => p.geburtsdatum)).toEqual(mit.personen.map((p) => p.geburtsdatum));
    expect(ohne.haushalt).toEqual(mit.haushalt);
    expect(ohne.annahmen).toEqual(mit.annahmen);
    expect(ohne.einkommenHeute).toEqual(mit.einkommenHeute);
    expect(ohne.planer).toEqual(mit.planer);
    expect(ohne.vertraege.map((v) => v.brutto)).toEqual([250, 100]);
    // Die Bezeichnung des Vertrags nennt ein Produkt, keine Person.
    expect(ohne.vertraege.map((v) => v.name)).toEqual(['Musterleben Tarif R1', 'Depot']);
    expect(ohne.vertraege[0]!.versichertePerson).toEqual({ ...mit.vertraege[0]!.versichertePerson, vorname: '' });
    expect(ohne.vertraege[1]!.versichertePerson).toBeUndefined();
  });

  it('bleibt eine gueltige Datei — der Betreiber oeffnet sie im Rechner', () => {
    const ohne = fallOhneNamen(fallMitNamen());
    const wieder = szenarioSchema.safeParse(JSON.parse(JSON.stringify(ohne)));
    expect(wieder.success).toBe(true);
    if (wieder.success) expect(wieder.data).toEqual(ohne);
  });

  it('veraendert den Fall im Rechner nicht', () => {
    const mit = fallMitNamen();
    const vorher = JSON.stringify(mit);
    fallOhneNamen(mit);
    expect(JSON.stringify(mit)).toBe(vorher);
  });

  it('kennt jedes Namensfeld des Falls: Ein neues faellt hier auf', () => {
    const pfade = new Set<string>();
    const sammeln = (wert: unknown, pfad: string): void => {
      if (typeof wert === 'string') pfade.add(pfad);
      else if (Array.isArray(wert)) wert.forEach((w) => sammeln(w, `${pfad}[]`));
      else if (wert && typeof wert === 'object') Object.entries(wert).forEach(([k, w]) => sammeln(w, `${pfad}.${k}`));
    };
    sammeln(fallMitNamen(), '');
    // Drei an der Person und eines am Kind gehen leer hinaus; die Bezeichnung
    // des Vertrags nennt ein Produkt und bleibt.
    expect([...pfade].filter((p) => /\.(name|vorname|nachname)$/.test(p)).sort()).toEqual([
      '.personen[].nachname', '.personen[].name', '.personen[].vorname',
      '.vertraege[].name', '.vertraege[].versichertePerson.vorname',
    ]);
  });
});
