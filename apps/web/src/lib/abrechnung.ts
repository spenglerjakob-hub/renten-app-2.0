/**
 * WIRD SCHON ABGERECHNET? — die eine Weiche fuer den Start des Abos auf der
 * Live-Seite.
 *
 * Solange hier `false` steht, zeigt die Live-Seite die Nutzungsbedingungen
 * OHNE den Abschnitt „Abo, Preise und Zahlung“ — alles andere (Daten Ihrer
 * Kunden, die Vereinbarung zur Auftragsverarbeitung, Unterschriften) gilt
 * dort schon. Die Testseite zeigt den Abschnitt immer, damit er sich lesen
 * und pruefen laesst.
 *
 * ZUM START DER ABRECHNUNG: hier `true` setzen UND die Fassung der
 * Nutzungsbedingungen hochsetzen (Datum unter der Ueberschrift und
 * NUTZUNGSBEDINGUNGEN_FASSUNG) — dann stimmt jedes Konto dem Abschnitt
 * einmal zu. README „Livegang“.
 *
 * Bis Dezember 2026 hielt stattdessen der Live-Zweig eine aeltere Fassung
 * der ganzen Nutzungsbedingungen zurueck; damit fehlte dort auch die
 * Vereinbarung zur Auftragsverarbeitung, die mit der Abrechnung nichts zu
 * tun hat.
 */
export const ABRECHNUNG_GESTARTET = false;
