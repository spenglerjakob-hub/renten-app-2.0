import { MARKE } from '../lib/marke';

/**
 * WER ZUVO BETREIBT — die Angaben fuer Impressum,
 * Datenschutzerklaerung (Verantwortlicher) und Nutzungsbedingungen
 * (Anbieter). Eine Stelle, damit die drei Seiten dasselbe sagen.
 *
 * LEER HEISST: GIBT ES NICHT. Ein leeres Feld laesst seinen Abschnitt im
 * Impressum weg — dort steht nie ein Platzhalter. Die Seite der Testseite
 * nennt, was noch offen ist (`<Pruefen>` in Seite.tsx).
 */
export interface Vermittlerangaben {
  /** Status nach § 34d GewO, z. B. "Gebundener Versicherungsvertreter nach § 34d Abs. 7 GewO" */
  status: string;
  /** Registrierungsnummer im Vermittlerregister, z. B. "D-XXXX-XXXXX-XX" */
  registernummer: string;
  /** Zustaendige IHK mit Anschrift */
  ihk: string;
}

export const BETREIBER: {
  marke: string; name: string; strasse: string; ort: string; email: string; telefon: string;
  ustIdNr: string; vermittler: Vermittlerangaben | null; aufsicht: string; aufsichtAdresse: string;
} = {
  marke: MARKE,
  name: 'Jakob Spengler',
  strasse: 'Offenburger Str. 18',
  ort: '77743 Neuried',
  email: 'info@js-rentenplaner.de',
  telefon: '0177 8322940',
  /** Umsatzsteuer-Identifikationsnummer nach § 27a UStG — leer: keine vorhanden */
  ustIdNr: '',
  /** Angaben als Versicherungsvermittler — null: noch nicht eingetragen */
  vermittler: null,
  /** Datenschutz-Aufsichtsbehoerde am Sitz (Baden-Wuerttemberg) */
  aufsicht: 'Landesbeauftragten für den Datenschutz und die Informationsfreiheit Baden-Württemberg',
  aufsichtAdresse: 'www.baden-wuerttemberg.datenschutz.de',
};
