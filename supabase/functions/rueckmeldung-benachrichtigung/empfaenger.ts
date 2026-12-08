/**
 * AN WEN DIE BENACHRICHTIGUNG GEHT — ohne Deno und ohne Abhaengigkeiten, damit
 * die Tests der Anwendung es pruefen koennen
 * (apps/web/src/lib/rueckmeldung-empfaenger.test.ts).
 *
 * Empfaenger ist das POSTFACH DES BETREIBERS: dieselbe Adresse wie im Impressum
 * (apps/web/src/recht/betreiber.ts). Bis Dezember 2026 ging die Mail an die
 * Anmeldeadressen der Betreiber-Konten (privat.freizugaenge, grund
 * 'betreiber'). Womit sich jemand anmeldet, ist aber nicht das Postfach, in dem
 * Rueckmeldungen bearbeitet werden.
 *
 * Eine andere Adresse traegt das Secret RUECKMELDUNG_AN ein (mehrere mit Komma
 * getrennt).
 *
 * DIE KONTEN BLEIBEN DIE RUECKFALLEBENE — eine Rueckmeldung soll nie unbemerkt
 * bleiben: wenn im Secret nichts Gueltiges steht (`empfaengerVon`) und wenn der
 * Mailserver das Postfach ablehnt (`ersatzVon`; die Mail sagt dann, warum sie
 * dort ankommt).
 */
export const BETREIBER_POSTFACH = 'info@js-rentenplaner.de';

const ADRESSE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** Die Anmeldeadressen der Betreiber-Konten, soweit sie Adressen sind. */
const kontenVon = (konten: unknown): string[] =>
  (Array.isArray(konten) ? konten : []).filter((a): a is string => typeof a === 'string' && ADRESSE.test(a));

export function empfaengerVon(secret: string | null | undefined, konten: unknown): string[] {
  const gewuenscht = (secret?.trim() || BETREIBER_POSTFACH).split(',').map((a) => a.trim()).filter((a) => ADRESSE.test(a));
  if (gewuenscht.length > 0) return [...new Set(gewuenscht)];
  return kontenVon(konten);
}

/** Wohin die Mail geht, wenn der Mailserver `empfaenger` ablehnt: an die Konten, die nicht schon dabei waren. */
export function ersatzVon(empfaenger: readonly string[], konten: unknown): string[] {
  const schon = new Set(empfaenger.map((a) => a.toLowerCase()));
  return kontenVon(konten).filter((a) => !schon.has(a.toLowerCase()));
}

/** Der Satz, der in der Ersatz-Mail erklaert, warum sie beim Konto ankommt. */
export const ersatzHinweis = (empfaenger: readonly string[]) =>
  `Hinweis: Die Zustellung an ${empfaenger.join(', ')} ist fehlgeschlagen — diese Mail geht deshalb an die Adresse des Betreiberkontos. Bitte das Postfach prüfen.`;
