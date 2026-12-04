import { useState } from 'react';
import { Mail, Copy, Check } from 'lucide-react';
import { Dialog } from '../components/Dialog';
import type { AvdKind } from '@renten/engine';
import { NamenFelder, TextFeld } from '../components/Feld';
import { Hinweis, KNOPF, KNOPF_ZWEIT } from '../components/stil';
import { vollerName, type NamensTeile } from '../lib/namen';
import { mailEmpfaenger } from '../lib/email';
import type { BeraterKontakt } from '../lib/berater-link';

/** Die Eckdaten der Rechnung, die mit in die Anfrage gehen. */
export interface Eckdaten {
  beitragMonat: number;
  geburtsdatum: string;
  kinder: readonly AvdKind[];
  verheiratet: boolean;
  /** Zulagen, die es jedes Jahr gibt */
  zulagenJahr: number;
  /** Einmaliger Berufseinsteigerbonus, 0 wenn keiner */
  bonus: number;
  /** Steuerersparnis je Jahr ueber die Zulagen hinaus */
  steuerersparnisJahr: number;
  endkapital: number;
  rentenbeginnJahr: number;
}

/*
  NUR EINFACHE ZEICHEN IN DIE E-MAIL. Ein mailto-Link traegt Betreff und Text
  prozentkodiert in UTF-8 (RFC 6068). Nicht jede Mail-App liest das richtig:
  Yahoo Mail auf Android machte aus „über“ „%3%Cber“, aus „150 €“
  „150%2%0%2�%C“ und brach den Betreff am Gedankenstrich ab. Fehlerfrei
  kommen dort nur Zeichen an, deren Kodierung mit einer Ziffer beginnt — und
  das sind genau die ASCII-Zeichen.

  Der feste Text ist deshalb ohne Umlaute formuliert, Betraege stehen als
  „EUR“. Was der Besucher selbst eintraegt (Name, Erreichbarkeit), wird
  umgeschrieben: ä → ae, ß → ss. Das Fenster zeigt denselben Text, also genau
  das, was ankommt.
*/
const ERSATZ: Readonly<Record<string, string>> = {
  'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'Ä': 'Ae', 'Ö': 'Oe', 'Ü': 'Ue', 'ß': 'ss', 'ẞ': 'SS',
  '€': 'EUR',
  '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ',
  '–': '-', '—': '-', '‑': '-',
  '„': '"', '“': '"', '”': '"', '«': '"', '»': '"', '‚': "'", '‘': "'", '’': "'", '‹': "'", '›': "'",
  '…': '...', '·': '-',
  'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i',
};

/** Text fuer die E-Mail: Umlaute, Euro, Striche und Anfuehrungszeichen in ihrer ASCII-Form, Akzente ohne Akzent. */
export function mailText(s: string): string {
  return s.replace(/[^\x00-\x7F]/gu, (z) => {
    const ersatz = ERSATZ[z];
    if (ersatz !== undefined) return ersatz;
    // é → e, ç → c; was sich so nicht zerlegen laesst (etwa chinesische
    // Schrift), bleibt stehen — die meisten Mail-Apps kommen damit zurecht.
    const ohneAkzent = z.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return /^[\x00-\x7F]+$/.test(ohneAkzent) ? ohneAkzent : z;
  });
}

/** Ein Betrag in der E-Mail: „1.800 EUR“ — mit Tausenderpunkt, ohne Eurozeichen. */
const eur = (n: number) => `${Math.round(n).toLocaleString('de-DE')} EUR`;

/** Der Betreff — der Name dahinter wie im Text, ohne Gedankenstrich. */
export function betreffText(name: string): string {
  return mailText(`Beratung zum Altersvorsorgedepot${name ? ` - ${name}` : ''}`);
}

export function anfrageText(name: string, telefon: string, zeit: string, d: Eckdaten): string {
  const zeilen = [
    'Guten Tag,',
    '',
    'ich habe mich auf Ihrer Seite zum Altersvorsorgedepot informiert und bitte um eine Beratung.',
    '',
    `Name: ${name}`,
    telefon ? `Telefon: ${telefon}` : null,
    zeit ? `Am besten erreichbar: ${zeit}` : null,
    '',
    'Meine Angaben im Rechner:',
    `- Beitrag: ${eur(d.beitragMonat)} im Monat (${eur(d.beitragMonat * 12)} im Jahr)`,
    d.geburtsdatum ? `- Geburtsdatum: ${d.geburtsdatum}` : null,
    `- Familienstand: ${d.verheiratet ? 'verheiratet' : 'alleinstehend'}`,
    d.kinder.length > 0
      ? `- Kinder (Geburtsjahre): ${d.kinder.map((k) => (
          k.ausbildungBisJahr !== undefined
            ? `${k.geburtsjahr} (Ausbildung bis ${k.ausbildungBisJahr})`
            : String(k.geburtsjahr)
        )).join(', ')}`
      : '- Kinder: keine',
    '',
    'Das Ergebnis der Rechnung:',
    `- Zulagen: ${eur(d.zulagenJahr)} pro Jahr`,
    d.bonus > 0 ? `- Berufseinsteigerbonus: ${eur(d.bonus)} einmalig` : null,
    d.steuerersparnisJahr > 0
      ? `- Steuerersparnis: ${eur(d.steuerersparnisJahr)} pro Jahr`
      : null,
    d.endkapital > 0 && d.rentenbeginnJahr > 0
      ? `- Kapital zum Rentenbeginn ${d.rentenbeginnJahr}: ${eur(d.endkapital)}`
      : null,
    '',
    'Die Zahlen stammen aus einer unverbindlichen Modellrechnung.',
    '',
    'Mit freundlichen Gruessen',
    name,
  ];
  return mailText(zeilen.filter((z) => z !== null).join('\n'));
}

/**
 * Beratungsanfrage.
 *
 * Die Seite hat keinen Server und soll auch keinen bekommen: Sie rechnet im
 * Browser, und personenbezogene Daten sollen ihn nicht ohne Zutun verlassen.
 * Der Knopf oeffnet deshalb das Mailprogramm des Nutzers mit fertigem Text —
 * ABGESCHICKT WIRD ERST VON IHM SELBST. Das steht auch so im Fenster; wer
 * glaubt, die Seite verschicke etwas, waere sonst zu Recht veraergert.
 *
 * Das Fenster duzt wie die Seite. Die E-Mail selbst bleibt beim Sie: Darin
 * schreibt der Besucher an den Berater.
 *
 * AN WEN: an den Berater, ueber dessen persoenlichen Link die Seite geoeffnet
 * wurde (`berater`, siehe `lib/berater-link.ts`). Ohne einen solchen Link
 * nennt das Fenster KEINE Adresse — die Seite gehoert keinem Vermittler. Die
 * E-Mail steht dann trotzdem bereit; den Empfaenger traegt der Besucher im
 * Mailprogramm selbst ein.
 */
export function BeratungDialog({
  offen, onSchliessen, berater, eckdaten, name: teile, onName,
}: {
  offen: boolean;
  onSchliessen: () => void;
  /** Der Berater hinter dem Link — null: allgemeiner Link, kein Empfaenger */
  berater: BeraterKontakt | null;
  eckdaten: Eckdaten;
  /** Derselbe Name wie auf der Seite — wer ihn dort schon eingetragen hat, tippt ihn hier nicht noch einmal. */
  name: NamensTeile;
  onName: (n: NamensTeile) => void;
}) {
  const [telefon, setTelefon] = useState('');
  const [zeit, setZeit] = useState('');
  const [kopiert, setKopiert] = useState(false);

  const name = vollerName(teile);
  const bereit = teile.vorname.trim().length > 0 && teile.nachname.trim().length > 0;

  const betreff = betreffText(name);
  const text = anfrageText(name, telefon.trim(), zeit.trim(), eckdaten);
  const mailto =
    `mailto:${berater ? mailEmpfaenger(berater.email) : ''}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;

  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(`${berater ? `${berater.email}\n\n` : ''}${betreff}\n\n${text}`);
      setKopiert(true);
      setTimeout(() => setKopiert(false), 2500);
    } catch {
      setKopiert(false);
    }
  };

  return (
    <Dialog
      offen={offen}
      titel="Beratung zum Altersvorsorgedepot"
      beschreibung={berater
        ? 'Trag deinen Namen ein — wir bereiten daraus eine E-Mail mit deinen Eckdaten vor.'
        : 'Trag deinen Namen ein — wir bereiten daraus eine E-Mail an deinen Berater vor.'}
      onSchliessen={onSchliessen}
    >
      <div className="space-y-4">
        {berater && (
          <p className="text-sm leading-relaxed text-ui-tinte">
            Deine Anfrage geht an <strong className="font-medium">{berater.name || berater.email}</strong>.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <NamenFelder vorname={teile.vorname} nachname={teile.nachname} onChange={onName}
            platzhalter={['Max', 'Mustermann']} eigener />
          <TextFeld label="Telefon (freiwillig)" wert={telefon} onChange={setTelefon}
            platzhalter="0170 1234567" />
          <TextFeld label="Wann erreichbar? (freiwillig)" wert={zeit} onChange={setZeit}
            platzhalter="werktags ab 17 Uhr" />
        </div>

        <div className="ui-innen px-3 py-2">
          <p className="text-xs font-medium text-ui-tinte">Das steht in der Mail:</p>
          {/* Scrollbar — also auch mit der Tastatur erreichbar, sonst bleibt der untere Teil des Texts dort verborgen. */}
          <pre tabIndex={0} role="group" aria-label="Text der E-Mail"
            className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ui-schiefer">
            {text}
          </pre>
        </div>

        <Hinweis>
          Beim Klick öffnet sich <span className="font-medium">dein Mailprogramm</span> mit diesem Text.
          {!berater && (
            <> Die <span className="font-medium">Adresse deines Beraters</span> trägst du dort selbst ein — sie
            steht zum Beispiel in seinem Anschreiben.</>
          )}{' '}
          Abgeschickt wird die Nachricht erst, wenn du dort auf Senden drückst. Diese Seite
          verschickt und speichert nichts.
        </Hinweis>

        <div className="flex flex-wrap gap-2 border-t border-ui-linie pt-4">
          <a
            href={bereit ? mailto : undefined}
            aria-disabled={!bereit}
            onClick={(e) => { if (!bereit) e.preventDefault(); }}
            className={`${KNOPF} flex-1 ${bereit ? '' : 'cursor-not-allowed opacity-40'}`}
          >
            <Mail className="h-4 w-4" aria-hidden /> Mail öffnen
          </a>
          <button
            type="button"
            onClick={kopieren}
            className={KNOPF_ZWEIT}
          >
            {kopiert
              ? <><Check className="h-3.5 w-3.5" aria-hidden /> Kopiert</>
              : <><Copy className="h-3.5 w-3.5" aria-hidden /> Text kopieren</>}
          </button>
        </div>

        {/*
          Gross, mit der Adresse auf eigener Zeile: Ohne Mailprogramm passiert
          beim Klick auf „Mail öffnen“ nichts Sichtbares — dann muss sofort ins
          Auge fallen, wohin die Nachricht geht. Ein Tipp auf die Adresse
          markiert sie ganz, zum Kopieren; ohne Punkt dahinter, damit keiner
          mitkopiert wird.
        */}
        <div className="ui-innen px-4 py-3">
          {berater ? (
            <>
              <p className="text-base leading-relaxed text-ui-tinte">
                Kein Mailprogramm eingerichtet? Kopier den Text und schreib an:
              </p>
              <p className="mt-1 select-all break-all text-xl font-medium text-ui-tinte">{berater.email}</p>
            </>
          ) : (
            <p className="text-base leading-relaxed text-ui-tinte">
              Kein Mailprogramm eingerichtet? Kopier den Text und schick ihn an deinen Berater.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
