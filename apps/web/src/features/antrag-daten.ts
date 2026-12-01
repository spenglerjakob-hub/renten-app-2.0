import {
  BEZUGSRECHTE, bezugsrechtText, braucheBank, ibanFehler, ibanFormatiert,
  type AntragAngaben, type AntragLoesung,
} from '@renten/schema';
import { LOESUNG_KURZ, type MitAngenommenen } from './tuev-berechnung';

/**
 * Die Angaben für den Antrag — was sich ohne Browser rechnen lässt: das
 * Abbild der angenommenen Lösungen, der Text der E-Mail an den Berater und
 * der Antragsbogen als HTML.
 *
 * NICHTS DAVON WIRD GESPEICHERT. Bis Dezember 2026 lag ein Antrag samt
 * Ausweiskopie im Konto, und der Kunde ergänzte über einen Link. Jetzt
 * sammelt der Berater die Angaben im Gespräch und gibt sie als Text an sein
 * eigenes E-Mail-Programm oder druckt den Bogen — über unseren Server läuft
 * dabei nichts.
 */

/** Das Abbild der angenommenen Lösungen für Antragsbogen und E-Mail. */
export function antragLoesungenAus(
  loesungen: MitAngenommenen['loesungen'], nameVon: (id: 'A' | 'B') => string,
): AntragLoesung[] {
  return loesungen.map(({ angebot: a, vertrag }) => ({
    id: a.id,
    art: a.loesung,
    anbieter: a.name.slice(0, 120),
    inhaber: vertrag.inhaber,
    person: nameVon(vertrag.inhaber).slice(0, 120),
    beitragMonat: a.beitragMonat,
    agZuschussMonat: a.loesung === 'bav' ? a.agZuschussMonat : 0,
    renteMonat: a.renteMonat,
    kapital: a.kapital,
  }));
}

/** Ein Bezugsrecht je Lösung — vorbelegt der erste Punkt, Fremdes fällt weg. */
export function angabenFuer(angaben: AntragAngaben, loesungen: readonly AntragLoesung[]): AntragAngaben {
  const bezugsrecht: Record<string, number> = {};
  for (const l of loesungen) bezugsrecht[l.id] = angaben.bezugsrecht[l.id] ?? 1;
  return { bezugsrecht, ...(angaben.bank ? { bank: angaben.bank } : {}) };
}

const datum = (iso: string | Date) => new Date(iso).toLocaleDateString('de-DE');

const geld = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: 2 })} €`;

const loesungName = (l: AntragLoesung) => (l.anbieter ? `${l.anbieter} (${LOESUNG_KURZ[l.art]})` : LOESUNG_KURZ[l.art]);
const beitragText = (l: AntragLoesung) => (l.art === 'bav'
  ? (l.beitragMonat > 0 ? `${geld(l.beitragMonat)} + Arbeitgeber ${geld(l.agZuschussMonat)}` : `Arbeitgeber ${geld(l.agZuschussMonat)}`)
  : geld(l.beitragMonat));
const leistungText = (l: AntragLoesung) => (l.renteMonat > 0 ? `${geld(l.renteMonat)} Rente im Monat` : `${geld(l.kapital)} Kapital`);

export interface AntragTextDaten {
  kunde: string;
  loesungen: readonly AntragLoesung[];
  angaben: AntragAngaben;
  /** Die Bankverbindung mit in den Text? E-Mails sind selten Ende-zu-Ende verschlüsselt — der Berater entscheidet. */
  mitBank: boolean;
  berater?: string;
  stand: Date;
}

/**
 * Die Angaben als schlichter Text — der Inhalt der E-Mail an den Berater und
 * das, was „Text kopieren“ in die Zwischenablage legt.
 *
 * Das Bezugsrecht steht mit Nummer und Kurzform da: Der Wortlaut ist bis zu
 * 200 Zeichen lang, und ein `mailto:` verträgt nicht beliebig viel. Die
 * Nummer ist dieselbe wie im Antrag des Versicherers; der Wortlaut steht im
 * Antragsbogen.
 */
export function antragText(d: AntragTextDaten): string {
  const zeilen: string[] = ['Angaben für den Antrag'];
  if (d.kunde.trim()) zeilen.push(`Kunde: ${d.kunde.trim()}`);
  zeilen.push(`Stand: ${datum(d.stand)}`);
  if (d.berater) zeilen.push(`Berater: ${d.berater}`);
  zeilen.push('', 'Gewählte Lösungen');
  d.loesungen.forEach((l, i) => {
    const wert = d.angaben.bezugsrecht[l.id];
    const kurz = BEZUGSRECHTE.find((b) => b.wert === wert)?.kurz;
    zeilen.push(
      `${i + 1}. ${loesungName(l)}${l.person ? ` – für ${l.person}` : ''}`,
      `   Beitrag im Monat: ${beitragText(l)}`,
      `   Laut Angebot: ${leistungText(l)}`,
      `   Bezugsrecht im Todesfall: ${kurz ? `${wert} – ${kurz}` : 'noch offen'}`,
    );
  });
  if (braucheBank(d.loesungen)) {
    const bank = d.angaben.bank;
    zeilen.push('', 'Bankverbindung');
    if (!d.mitBank) {
      zeilen.push('Nicht in dieser E-Mail — sie folgt getrennt.');
    } else if (bank && (bank.inhaber.trim() || bank.iban.trim())) {
      const fehler = ibanFehler(bank.iban);
      zeilen.push(
        `Kontoinhaber: ${bank.inhaber.trim() || 'noch offen'}`,
        `IBAN: ${bank.iban.trim() ? ibanFormatiert(bank.iban) + (fehler ? ` (bitte prüfen: ${fehler})` : '') : 'noch offen'}`,
      );
    } else {
      zeilen.push('noch offen');
    }
  }
  zeilen.push('', 'Erstellt mit dem JS-Rentenplaner.');
  return zeilen.join('\n');
}

/** Eine E-Mail-Adresse, die sich gefahrlos in ein `mailto:` setzen lässt — sonst bleibt der Empfänger leer. */
const ADRESSE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export const mailAdresseGueltig = (adresse: string) => ADRESSE.test(adresse.trim());

/**
 * Die E-Mail an den Berater als `mailto:` — sie öffnet sich im E-Mail-Programm
 * des Geräts und geht von dort hinaus. Über unseren Server läuft nichts.
 * Zeilenumbrüche als CRLF, wie RFC 6068 es verlangt.
 */
export function antragMail(an: string, d: AntragTextDaten): string {
  const empfaenger = mailAdresseGueltig(an) ? an.trim() : '';
  const betreff = `Angaben für den Antrag${d.kunde.trim() ? ` – ${d.kunde.trim()}` : ''}`;
  const text = antragText(d).replace(/\n/g, '\r\n');
  return `mailto:${empfaenger}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;
}

/**
 * Ab dieser Länge kürzen manche E-Mail-Programme (vor allem unter Windows)
 * einen `mailto:`-Verweis. Die Oberfläche weist dann auf „Text kopieren“ hin.
 */
export const MAILTO_SICHER_BIS = 1900;

/** Text sicher ins HTML: Jede Angabe kommt als Text, nie als Markup. */
export const htmlText = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export interface AntragsbogenDaten {
  kunde: string;
  loesungen: readonly AntragLoesung[];
  angaben: AntragAngaben;
  /** Der Auftritt des Beraters, falls hinterlegt */
  berater?: string;
  stand: Date;
}

/**
 * Der Antragsbogen: eine Seite mit den Lösungen, den Bezugsrechten im
 * Wortlaut und der Bankverbindung — zum Drucken oder als PDF. Eigenes
 * Dokument mit eigenen Stilen: Es öffnet sich in einem neuen Fenster, ohne
 * die Oberfläche des Rechners.
 */
export function antragsbogenHtml(d: AntragsbogenDaten): string {
  const t = htmlText;
  const name = loesungName;
  const beitrag = beitragText;
  const leistung = leistungText;
  const mitPerson = d.loesungen.some((l) => l.person);

  const zeilen = d.loesungen.map((l) => `<tr><td>${t(name(l))}</td>${mitPerson ? `<td>${t(l.person)}</td>` : ''}`
    + `<td class="wert">${t(beitrag(l))}</td><td class="wert">${t(leistung(l))}</td></tr>`).join('');

  const bezug = d.loesungen.map((l) => {
    const wert = d.angaben.bezugsrecht[l.id];
    return `<div class="block"><strong>${t(name(l))}</strong>`
      + (wert ? `<p>${wert}. ${t(bezugsrechtText(wert))}</p>` : '<p class="leer">noch offen</p>')
      + '</div>';
  }).join('');

  const bank = d.angaben.bank;
  // Stimmt die IBAN nicht, steht der Grund daneben — derselbe Satz wie am Feld.
  const ibanZelle = (iban: string) => {
    if (!iban.trim()) return '<span class="leer">noch offen</span>';
    const fehler = ibanFehler(iban);
    return t(ibanFormatiert(iban)) + (fehler ? ` <span class="leer">(${t(fehler)})</span>` : '');
  };
  const bankHtml = !braucheBank(d.loesungen) ? ''
    : `<h2>Bankverbindung</h2>${bank && (bank.inhaber.trim() || bank.iban.trim())
      ? `<table><tbody><tr><th>Kontoinhaber</th><td>${t(bank.inhaber)}</td></tr>`
        + `<tr><th>IBAN</th><td class="wert">${ibanZelle(bank.iban)}</td></tr></tbody></table>`
      : '<p class="leer">noch offen</p>'}`;

  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<title>Angaben für den Antrag${d.kunde ? ` – ${t(d.kunde)}` : ''}</title>
<style>
@page { size: A4; margin: 16mm 16mm 18mm; }
body { font: 10.5pt/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1c1917; margin: 16mm; }
@media print { body { margin: 0; } }
h1 { font-size: 18pt; font-weight: 500; margin: 0 0 1.5mm; }
.unter { color: #57534e; font-size: 9.5pt; margin: 0 0 5mm; }
h2 { font-size: 11pt; font-weight: 600; margin: 6mm 0 2mm; padding-bottom: 1mm; border-bottom: 0.4pt solid #a8a29e; break-after: avoid; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
th, td { text-align: left; vertical-align: top; padding: 1.5mm 3mm 1.5mm 0; border-bottom: 0.3pt solid #d6d3d1; }
th { font-weight: 600; color: #57534e; font-size: 8.5pt; }
tbody th { width: 30%; }
.wert { font-variant-numeric: tabular-nums; }
.block { break-inside: avoid; margin: 0 0 2.5mm; }
.block p { margin: 0.5mm 0 0; }
.leer { color: #a8a29e; }
.fuss { margin-top: 7mm; font-size: 8pt; color: #78716c; }
</style></head><body>
<h1>Angaben für den Antrag</h1>
<p class="unter">${t([d.kunde, `Stand ${datum(d.stand)}`, d.berater ?? ''].filter(Boolean).join(' · '))}</p>
<h2>Gewählte Lösungen</h2>
<table><thead><tr><th>Lösung</th>${mitPerson ? '<th>Für</th>' : ''}<th>Beitrag im Monat</th><th>Laut Angebot</th></tr></thead>
<tbody>${zeilen}</tbody></table>
<h2>Bezugsrecht im Todesfall</h2>
${bezug || '<p class="leer">keine Lösung</p>'}
${bankHtml}
<p class="fuss">Erstellt mit dem JS-Rentenplaner. Diese Angaben sind dort nicht gespeichert.</p>
</body></html>`;
}

/** Für Bogen und E-Mail: IBAN ohne Leerzeichen, Inhaber ohne Rand, leere Bank weg. */
export function angabenBereinigt(a: AntragAngaben): AntragAngaben {
  const inhaber = a.bank?.inhaber.trim() ?? '';
  const iban = a.bank ? a.bank.iban.replace(/\s+/g, '').toUpperCase() : '';
  return { bezugsrecht: a.bezugsrecht, ...(inhaber || iban ? { bank: { inhaber, iban } } : {}) };
}
