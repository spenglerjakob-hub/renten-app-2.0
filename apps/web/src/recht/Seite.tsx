import { useEffect, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { SeitenKopf } from '../components/SeitenKopf';
import { RechtsLinks } from '../components/RechtsLinks';
import { Hinweis } from '../components/stil';
import { ABRECHNUNG_GESTARTET } from '../lib/abrechnung';
import { FRUEHERE_ADRESSEN, LIVE_DOMAIN } from '../lib/adressen';
import { FRUEHERER_NAME } from '../lib/marke';
import { BETREIBER } from './betreiber';

/**
 * Impressum, Datenschutzerklaerung und Nutzungsbedingungen.
 *
 * Die Texte bilden ab, was die Anwendung TATSAECHLICH tut — welche Daten
 * wohin gehen, wer sie sieht, wie lange sie bleiben. ANWALTLICH GEPRUEFT
 * SIND SIE NICHT. Wer Zuvo betreibt, steht in `betreiber.ts`.
 *
 * ZWEI ANSICHTEN, EIN TEXT:
 *  - LIVE: der Text, wie ihn Nutzer lesen — ohne Pruefhinweise und, solange
 *    nicht abgerechnet wird (`lib/abrechnung.ts`), ohne den Abschnitt „Abo,
 *    Preise und Zahlung“ der Nutzungsbedingungen. Auf einer veroeffentlichten
 *    Seite steht nie ein Platzhalter und nie „Entwurf“.
 *  - TESTSEITE: derselbe Text mit dem Abo-Abschnitt und mit Pruefhinweisen
 *    in [eckigen Klammern] (`<Pruefen>`) — die Liste dessen, was ein Anwalt
 *    oder der Betreiber noch ansehen soll. `?ansicht=live` zeigt dort die
 *    Live-Ansicht.
 *
 * Zahlen des Abos (Testtage, Ende des Einsteigerpreises) stehen hier als
 * Text, nicht als Import aus preise.ts. Dass Text und preise.ts
 * zusammenpassen, prueft `preise-im-text.test.ts`.
 *
 * Aendert sich die Verarbeitung (neuer Dienst, neue Daten), muss die
 * Datenschutzerklaerung mitgezogen werden. Aendern sich die
 * Nutzungsbedingungen, auch NUTZUNGSBEDINGUNGEN_FASSUNG in
 * lib/nutzungsbedingungen.ts hochsetzen, damit jedes Konto neu zustimmt.
 */
/** Die fruehere Adresse, wie man sie liest — ohne https:// (lib/adressen.ts). */
const FRUEHERE_DOMAIN = FRUEHERE_ADRESSEN[0]!.replace('https://', '');

/** Stand der Datenschutzerklaerung — mit jeder inhaltlichen Aenderung hochsetzen. */
const STAND = '28. Dezember 2026';

const WIE_LIVE = import.meta.env.VITE_UMGEBUNG === 'live'
  || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ansicht') === 'live');
/** Steht der Abschnitt „Abo, Preise und Zahlung“ in den Nutzungsbedingungen? */
const MIT_ABO = !WIE_LIVE || ABRECHNUNG_GESTARTET;
/** Pruefhinweise und der Vermerk darueber: nur in der Ansicht der Testseite. */
const MIT_HINWEISEN = !WIE_LIVE;

/** Ein Pruefhinweis fuer die Durchsicht — auf der Live-Seite steht er nicht. */
function Pruefen({ children }: { children: ReactNode }) {
  return MIT_HINWEISEN ? <span className="text-ui-schiefer"> [{children}]</span> : null;
}

export type RechtsSeite = 'impressum' | 'datenschutz' | 'nutzungsbedingungen';

/*
 * GESTALT: ein Blatt Papier auf dem Stein der Seite — Titel in Inter Tight
 * wie in der Mitarbeiterberatung, Abschnitte mit Luft, Lesetext in
 * Lesebreite, Listen mit Gedankenstrich wie die Hinweise der Beratung.
 *
 * Gestaltet wird nur hier, in Rahmen und Helfern (H1, H2, P, Liste) — nicht
 * in den Texten selbst.
 */
export function Seite({ seite }: { seite: RechtsSeite }) {
  /*
    SPRUNGZIELE (etwa /datenschutz#terminbuchung von der Buchungsseite): Der
    Text entsteht erst hier im Browser — beim Laden gibt es das Ziel noch
    nicht, und der Browser bleibt oben stehen. Deshalb einmal nachholen,
    sobald der Text steht.
  */
  useEffect(() => {
    let ziel = window.location.hash.slice(1);
    try { ziel = decodeURIComponent(ziel); } catch { /* kaputt kodiert: so nehmen, wie es dasteht */ }
    if (ziel) document.getElementById(ziel)?.scrollIntoView();
  }, []);

  return (
    <div className="min-h-screen bg-ui-flaeche text-ui-tinte">
      <SeitenKopf breite="max-w-3xl" verlinkt />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        {MIT_HINWEISEN && (
          <Hinweis symbol={AlertTriangle}>
            <p>
              <strong className="font-medium">Ansicht der Testseite.</strong> Prüfhinweise in [eckigen Klammern] stehen
              nur hier, nicht auf der Live-Seite — ebenso der Abschnitt zum Abo in den Nutzungsbedingungen, solange
              nicht abgerechnet wird. Die Texte sind nicht anwaltlich geprüft.{' '}
              <a href="?ansicht=live" className="font-medium text-ui-tinte underline underline-offset-2">So steht die Seite live →</a>
            </p>
          </Hinweis>
        )}
        {/* Technische Namen (<code>) duerfen umbrechen: „rentenplaner.vertragspruefung.v1“ ist am Telefon breiter als die Zeile. */}
        <article className="ui-karte px-5 py-8 sm:px-12 sm:py-12 [&_code]:[overflow-wrap:anywhere] [&_strong]:font-medium [&_strong]:text-ui-tinte">
          {seite === 'impressum' ? <Impressum /> : seite === 'datenschutz' ? <Datenschutz /> : <Nutzungsbedingungen />}
        </article>
        <RechtsLinks klasse="justify-center pb-4" />
      </main>
    </div>
  );
}

/*
 * Am Telefon kleiner als `Titel gross`: „Datenschutzerklärung“ ist ein
 * einziges langes Wort und lief in 34 px ueber den Rand des Blatts. Die
 * Silbentrennung faengt ab, was noch laenger waere.
 */
function H1({ children }: { children: ReactNode }) {
  return (
    <h1 className="ui-titel text-balance break-words text-[28px] font-normal leading-[1.15] text-ui-tinte hyphens-auto sm:text-[44px]">
      {children}
    </h1>
  );
}
function H2({ children }: { children: ReactNode }) {
  return <h2 className="ui-titel mt-10 text-[22px] font-normal leading-snug text-ui-tinte sm:text-2xl">{children}</h2>;
}
function P({ children, id }: { children: ReactNode; /** Sprungziel, etwa /datenschutz#terminbuchung */ id?: string }) {
  return <p id={id} className={`mt-3 text-[15px] leading-[1.7] text-ui-tinte/80${id ? ' scroll-mt-24' : ''}`}>{children}</p>;
}
function Liste({ children }: { children: ReactNode }) {
  return (
    <ul className="mt-3 space-y-2 text-[15px] leading-[1.7] text-ui-tinte/80 [&>li]:relative [&>li]:pl-7 [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:text-ui-asche [&>li]:before:content-['—']">
      {children}
    </ul>
  );
}

function Impressum() {
  return (
    <>
      <H1>Impressum</H1>

      <H2>Angaben gemäß § 5 DDG</H2>
      <P>
        {BETREIBER.marke}<br />
        {BETREIBER.name}<br />
        {BETREIBER.strasse}<br />
        {BETREIBER.ort}
      </P>

      <H2>Kontakt</H2>
      <P>
        E-Mail: {BETREIBER.email}<br />
        Telefon: {BETREIBER.telefon}
      </P>

      {BETREIBER.ustIdNr && (
        <>
          <H2>Umsatzsteuer</H2>
          <P>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: {BETREIBER.ustIdNr}</P>
        </>
      )}

      {BETREIBER.vermittler && (
        <>
          <H2>Angaben als Versicherungsvermittler</H2>
          <P>
            {BETREIBER.vermittler.status}<br />
            Registrierungsnummer im Vermittlerregister: {BETREIBER.vermittler.registernummer}<br />
            Registerstelle: Deutsche Industrie- und Handelskammer (DIHK), www.vermittlerregister.info<br />
            Zuständige Aufsichtsbehörde: {BETREIBER.vermittler.ihk}
          </P>
        </>
      )}

      <H2>Verantwortlich für den Inhalt</H2>
      <P>{BETREIBER.name}, Anschrift wie oben (§ 18 Abs. 2 MStV).</P>

      <H2>Verbraucherstreitbeilegung</H2>
      <P>
        Zuvo ist ein Angebot für Unternehmer. Wir sind nicht bereit und nicht verpflichtet, an
        Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.
        <Pruefen>Formulierung prüfen lassen; für die Tätigkeit als Versicherungsvermittler gelten eigene
        Schlichtungsstellen — mit den Vermittlerangaben ergänzen.</Pruefen>
      </P>

      {MIT_HINWEISEN && (!BETREIBER.ustIdNr || !BETREIBER.vermittler) && (
        <P>
          <Pruefen>
            Noch offen in betreiber.ts:
            {!BETREIBER.ustIdNr && ' die Umsatzsteuer-Identifikationsnummer, falls es eine gibt;'}
            {!BETREIBER.vermittler && ' die Angaben als Versicherungsvermittler (Status nach § 34d GewO, Registrierungsnummer, zuständige IHK), falls zutreffend.'}
            {' '}Ohne sie stehen die Abschnitte nicht im Impressum.
          </Pruefen>
        </P>
      )}

      <H2>Hinweis zu den Berechnungen</H2>
      <P>
        Alle Ergebnisse sind Modellrechnungen auf Grundlage der eingegebenen Daten und des jeweils
        hinterlegten Rechtsstands. Sie ersetzen keine Steuer-, Rechts- oder Anlageberatung.
      </P>
    </>
  );
}

function Datenschutz() {
  return (
    <>
      <H1>Datenschutzerklärung</H1>
      <p className="mt-1 text-xs text-ui-schiefer">Stand: {STAND}</p>

      <H2>1. Verantwortlicher</H2>
      <P>
        {BETREIBER.marke}, {BETREIBER.name}, {BETREIBER.strasse}, {BETREIBER.ort}, E-Mail: {BETREIBER.email},
        Telefon: {BETREIBER.telefon}. Die vollständigen Angaben
        stehen im <a href="/impressum" className="text-ui-tinte underline underline-offset-2">Impressum</a>.
      </P>

      <H2>2. Überblick</H2>
      <P>
        Zuvo rechnet Altersvorsorge durch — Renten, Steuern, Sozialabgaben und Verträge. Die
        Berechnung läuft vollständig in Ihrem Browser. Auf unseren Server gelangen Daten nur, wenn Sie ein
        Konto nutzen, ein Szenario oder eine Mitarbeiterberatung in Ihrem Konto speichern, einen Vorsorge-Check
        an Ihren Berater senden, über die Buchungsseite eines Beraters einen Termin anfragen, uns eine Rückmeldung
        schicken oder ein Abo buchen.
        Wir setzen keine Analyse-, Tracking- oder Werbedienste ein und laden keine Inhalte von Drittanbietern
        (etwa Schriftarten) nach.
      </P>

      <H2>3. Aufruf der Website und Server-Logdateien</H2>
      <P>
        Die Website liegt bei der Hostinger International Ltd. (Zypern). Beim Aufruf
        verarbeitet der Server technisch notwendige Daten: IP-Adresse, Zeitpunkt, aufgerufene Adresse,
        übertragene Datenmenge, Browser und Betriebssystem. Rechtsgrundlage ist unser berechtigtes Interesse
        an einem sicheren und stabilen Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Hostinger bewahrt die Logdateien
        nur für begrenzte Zeit auf und löscht sie danach.<Pruefen>Frist laut Hostinger eintragen.</Pruefen>
      </P>

      <H2>4. Speicher in Ihrem Browser</H2>
      <P>
        Wir setzen keine Cookies zu Analyse- oder Werbezwecken. Im lokalen Speicher Ihres Browsers legen wir
        ab, was für die von Ihnen genutzte Funktion unbedingt erforderlich ist (§ 25 Abs. 2 Nr. 2 TDDDG):
      </P>
      <Liste>
        <li>Ihre Eingaben im Rechner und in der Vertragsprüfung, damit sie beim nächsten Aufruf noch da sind
          (<code>rentenplaner.szenario.v1</code>, <code>rentenplaner.vertragspruefung.v1</code>),</li>
        <li>Zwischenstände des Vorsorge-Checks (<code>rentenplaner.check.v1…</code>),</li>
        <li>bei Anmeldung die Sitzung (<code>sb-…-auth-token</code>) und der Zeitpunkt Ihrer letzten Nutzung
          (<code>rentenplaner.auth.aktiv</code>) — nach zwei Tagen ohne Nutzung werden Sie abgemeldet,</li>
        <li>der zuletzt abgefragte Zugang Ihres Kontos (<code>rentenplaner.zugang.v1</code>) und weggeklickte
          Hinweise (<code>rentenplaner.band.…</code>),</li>
        <li>ein persönlicher Einladungs- oder Early-Adopter-Link, bis er nach Ihrer Anmeldung eingelöst ist
          (<code>rentenplaner.einladung</code>, <code>rentenplaner.fruehstart</code>; höchstens 14 Tage),</li>
        <li>ein Fall aus der Schnellrechnung („Fall speichern“) oder aus der Vertragsprüfung („Im Rechner
          weiterrechnen“), bis Sie ihn im Rechner übernehmen oder verwerfen
          (<code>rentenplaner.musterfall.v1</code>; höchstens 14 Tage),</li>
        <li>Logo, Firmenname und Farbe, die Sie in der Schnellrechnung für das Gutachten eingetragen haben, bis
          sie nach der Anmeldung in Ihr Konto übernommen sind oder Sie sie entfernen
          (<code>rentenplaner.auftritt.v1</code>; höchstens 14 Tage).</li>
      </Liste>
      <P>
        Diese Daten verlassen Ihr Gerät nicht — bis auf den persönlichen Link, der zum Einlösen an unseren
        Server geht, und Logo, Firmenname und Farbe aus der Schnellrechnung, die nach Ihrer Anmeldung in Ihr
        Konto übernommen werden (Abschnitt 5). Sie können sie jederzeit über die Einstellungen Ihres Browsers
        löschen.
      </P>

      <H2>5. Konto und Anmeldung</H2>
      <P>
        Für ein Konto verarbeiten wir Ihre E-Mail-Adresse, Ihr Passwort (nur als Prüfwert, nie im Klartext),
        Zeitpunkte der Registrierung und Anmeldung sowie die dabei verwendete IP-Adresse. Bestätigungs- und
        Passwort-E-Mails versenden wir über unser Postfach info@js-rentenplaner.de. Mit dem Konto speichern wir,
        welcher Fassung der Nutzungsbedingungen Sie wann zugestimmt haben. Rechtsgrundlage ist der
        Nutzungsvertrag (Art. 6 Abs. 1 lit. b DSGVO). Die Daten bleiben gespeichert, bis Sie Ihr Konto löschen —
        das können Sie jederzeit selbst unter „Konto“ im Rechner.
      </P>
      <P>
        <strong>Ihr Auftritt im Gutachten.</strong> Richten Sie ihn ein, speichern wir in Ihrem Konto das Logo und
        die Angaben, die Sie dafür eintragen: Firmenname, Ihren Namen, Telefon, E-Mail-Adresse, Website, eine
        Zusatzzeile und eine Farbe. Sie erscheinen auf den Gutachten, die Sie drucken. Das Logo liegt in einem
        nicht öffentlichen Speicher bei Supabase in der EU; abrufen können Logo und Angaben nur Sie mit Ihrem
        Konto. Sie können den Auftritt jederzeit ändern oder entfernen; mit dem Konto wird er gelöscht.
        Rechtsgrundlage ist der Nutzungsvertrag (Art. 6 Abs. 1 lit. b DSGVO).
      </P>

      <H2>6. Gespeicherte Szenarien</H2>
      <P>
        Speichern Sie ein Szenario in Ihrem Konto, liegen dessen Eingaben auf unserem Server: etwa Namen,
        Geburtsdaten, Einkommen, Rentenansprüche, Kinder, Krankenversicherung und Verträge. Jedes Szenario ist
        ausschließlich für das Konto sichtbar, das es angelegt hat; das erzwingt die Datenbank selbst.
      </P>
      <P>
        Zwei Angaben können <strong>besondere Kategorien personenbezogener Daten</strong> (Art. 9 DSGVO)
        berühren: die Kirchensteuerpflicht (Religionszugehörigkeit) und ein Risikozuschlag der privaten
        Krankenversicherung (Gesundheit). Sie werden nur zur Berechnung genutzt.
      </P>
      <P>
        Geben Berater Daten ihrer Kunden ein, ist der <strong>Berater</strong> für diese Daten verantwortlich
        und benötigt dafür eine Rechtsgrundlage, für die genannten besonderen Kategorien in der Regel die
        ausdrückliche Einwilligung des Kunden (Art. 9 Abs. 2 lit. a DSGVO). Wir verarbeiten sie dann in seinem
        Auftrag (Art. 28 DSGVO).
      </P>

      <H2>7. bAV-Mitarbeiterberatung</H2>
      <P>
        In der bAV-Mitarbeiterberatung legen Berater Firmen und Beratungen in ihrem Konto an. Zu einer Firma
        speichern wir Name, Anschrift, Begrüßung und Hinweise, das Modell der Betriebsrente, Versicherer und Tarif,
        ein Logo sowie die Annahmen für die Übersicht des Arbeitgebers (Steuersatz, Umlagen, Zahl der Mitarbeiter). Zu
        einer Beratung speichern wir die Eingaben aus dem Gespräch: Name, E-Mail-Adresse und Telefonnummer, soweit
        angegeben, Geburtsdatum, Gehalt, Steuerklasse (in älteren Beratungen Familienstand und Einkommen des Partners),
        Kinder, Krankenversicherung, Ansprüche auf gesetzliche und betriebliche Rente, das gewählte Rentenziel, die
        Sprache, in der die Beratung gezeigt wird (Deutsch oder Englisch), die
        Werte des Versicherers sowie Entscheidung, Empfehlung, Ort und Datum. E-Mail-Adresse und Telefonnummer dienen
        dem Berater für Rückfragen und den Versand der Unterlagen aus seinem eigenen Mailprogramm; wir schicken dem
        Mitarbeiter nichts. Gerechnet wird
        im Browser; gespeichert werden die Eingaben. Firmen und Beratungen sind nur für das Konto sichtbar, das sie
        angelegt hat, und — gibt der Berater eine Firma für sein Büro frei — für die Mitglieder dieses Büros;
        gehört eine Firma zu einer Agentur, für deren Zugänge und die bAV-Verwaltung (beides siehe
        unten); das erzwingt die Datenbank selbst. Logos liegen in einem nicht öffentlichen Speicher bei Supabase in
        der EU. Lädt der Berater die Versorgungsordnung einer Firma als PDF hoch, liegt auch sie dort, mit Dateiname,
        Größe, Prüfsumme und Zeitpunkt; lesen kann sie, wer die Firma sieht. Ihren Text liest der Browser des
        Beraters aus, um Modell und Zuschuss vorzuschlagen — an einen anderen Dienst geht die Datei dafür nicht.
      </P>
      <P>
        Unterschreiben Mitarbeiter und Berater am Bildschirm oder per Link, speichern wir die Unterlagen so, wie sie
        unterschrieben wurden (Beratungsprotokoll und Vereinbarung oder Verzichtserklärung, mit den Zahlen darin), dazu
        je Unterschrift den Linienzug, den Namen und den Zeitpunkt — und, welche Fassung der Versorgungsordnung den
        Unterlagen beilag. Vom Linienzug speichern wir nur die Form — keine
        Schreibdynamik wie Druck oder Tempo. Danach lässt sich die Beratung nicht mehr ändern, bis der Berater die
        Unterschriften aufhebt.
      </P>
      <P>
        <strong>Unterschrift per Link.</strong> Der Mitarbeiter kann auch auf dem eigenen Gerät unterschreiben. Dafür
        erstellt der Berater einen Link und einen sechsstelligen Code; schon damit werden die Unterlagen festgeschrieben.
        Den Link schickt der Berater selbst, den Code nennt er getrennt davon — wir schicken dem Mitarbeiter nichts. Mit
        Link und Code sieht der Mitarbeiter die festgeschriebenen Unterlagen, die beiliegende Versorgungsordnung der
        Firma (über einen Verweis, der eine Stunde gilt), den Namen der Firma sowie Name, Telefon und E-Mail des
        Beraters aus „Ihr Auftritt“, sonst nichts. Vom Link speichern wir nur eine Prüfsumme, dazu den
        Code, wer den Link wann erstellt hat, wann er mit dem Code geöffnet wurde und wie oft der Code falsch war. Ein
        Link gilt 14 Tage und ist nach fünf falschen Codes gesperrt; gelöscht wird er mit Ablauf, nach der
        Unterschrift sofort. Unterschreibt der Mitarbeiter per Link, speichern wir als Nachweis zusätzlich die
        IP-Adresse und die Kennung des Browsers (User-Agent) beim Unterschreiben, die Zeitpunkte von Erstellen,
        Öffnen und Unterschreiben sowie die Prüfsummen der unterschriebenen Unterlagen. Der Nachweis gehört zur
        Unterschrift und wird mit ihr gelöscht.
      </P>
      <P>
        Ist die Firma bei der AXA versichert, tritt der AXA-Antrag auf Entgeltumwandlung an die Stelle der
        Vereinbarung; bei einem Verzicht kommt das AXA-Gesprächsprotokoll zur Verzichtserklärung. Dafür speichern wir
        zur Firma die Kollektiv- und die Organisationsnummer, zur Beratung die derzeitige Tätigkeit des Mitarbeiters,
        Name und Organisationsnummer des Beraters, wie die Beratung erfolgte und welche Besonderheiten erläutert
        wurden. Ist der Zusatz
        Beitragsbefreiung bei Berufsunfähigkeit gewählt, speichern wir auch die Antworten des Mitarbeiters auf die
        drei Fragen der AXA zu seiner Gesundheit (Arbeitsunfähigkeit, Einschränkung der Erwerbs- oder
        Berufsfähigkeit, Höhe der versicherten BU-/EU-Rente). Das sind Gesundheitsdaten nach Art. 9 DSGVO. Sie stehen
        auch im unterschriebenen Antrag; wird der Zusatz abgewählt, löschen wir sie, sonst mit der Beratung.
      </P>
      <P>
        <strong>Gemeinsam im Büro.</strong> Gehört ein Berater zu einem Büro (Abschnitt 12), kann er eine Firma für
        sein Büro freigeben. Dann sehen alle Mitglieder des Büros das Angebot der Firma (ändern kann es nur, wer die
        Firma angelegt hat) und sehen und bearbeiten alle ihre Beratungen, einschließlich Gehalt, Steuer- und
        Gesundheitsangaben und der unterschriebenen Unterlagen. Voneinander sehen sie Namen und Agentur aus „Ihr
        Auftritt“, ist dort nichts eingetragen, die E-Mail-Adresse. Endet die Freigabe, gehen die Beratungen der
        Kollegen an den Berater, der die Firma angelegt hat. Verlässt ein Mitglied das Büro, wird es entfernt oder
        löscht es sein Konto, bleiben seine Beratungen samt unterschriebener Unterlagen bei den Firmen; Firmen, die es
        für das Büro freigegeben hat, übernimmt mit allen Beratungen, wer das Büro verwaltet.
      </P>
      <P>
        <strong>Agenturen und bAV-Verwaltung.</strong> Betreuen wir für eine Agentur die betriebliche
        Altersversorgung ihrer Firmenkunden, legt unsere bAV-Verwaltung die Agentur an. Dazu speichern wir ihren
        Namen, Ansprechpartner, Anschrift, Telefonnummer, E-Mail-Adresse, Organisationsnummer und die Vorgaben für
        neue Firmen (Versicherer, Tarif, Bundesland), ihren Auftritt (Logo, Akzentfarbe, Internetadresse,
        Zusatzzeile), außerdem die Einladungslinks (wer sie wann erstellt und eingelöst hat, ob mit Adminrechten) und
        welche Konten seit wann und in welcher Rolle zur Agentur gehören. Ein Konto gehört zu einer Agentur, sobald
        es einen Einladungslink einlöst; es nutzt die Arbeitgeber-Vorsorgemodelle und die Mitarbeiterberatung ohne
        Abo. Vor der ersten Beratung trägt jeder Zugang Vorname, Nachname, Telefonnummer und E-Mail-Adresse ein; sie
        werden in „Ihr Auftritt“ des Kontos gespeichert und stehen als Berater auf den Unterlagen. Alle Zugänge
        einer Agentur und die Konten der bAV-Verwaltung sehen und bearbeiten die Firmen der Agentur mit Angebot,
        Logo und allen Beratungen, einschließlich Gehalt, Steuer- und Gesundheitsangaben und der unterschriebenen
        Unterlagen. Die bAV-Verwaltung vergibt Adminrechte: Admins einer Agentur ändern deren Angaben und Auftritt
        und sehen, wer zur Agentur gehört. Die bAV-Verwaltung und die Admins sehen dabei Namen und E-Mail-Adressen
        der Zugänge. Name, Logo, Farbe und Kontakt der Agentur stehen im Briefkopf der Unterlagen ihrer
        Firmenkunden; das Logo sehen alle Zugänge der Agentur und die bAV-Verwaltung. Wird ein Zugang entfernt oder
        löscht er sein Konto, bleiben seine Firmen und Beratungen in der Agentur; sie gehen an die bAV-Verwaltung
        über. Verschiebt die bAV-Verwaltung eine Firma in eine andere Agentur, sehen die Zugänge der bisherigen sie
        nicht mehr.
      </P>
      {MIT_HINWEISEN && (
        <P>
          <Pruefen>Für die bAV-Verwaltung der Firmenkunden einer Agentur braucht es eine Vereinbarung mit der Agentur — je
          nach Ausgestaltung einen Auftragsverarbeitungsvertrag (Art. 28 DSGVO) oder eine Vereinbarung über
          gemeinsame Verantwortlichkeit (Art. 26 DSGVO) — und einen Hinweis an die betroffenen Mitarbeiter. Vor dem
          ersten Einsatz mit echten Daten rechtlich prüfen lassen.</Pruefen>
        </P>
      )}
      <P>
        Für die Daten der Mitarbeiter ist der <strong>Berater</strong> verantwortlich, wir verarbeiten sie in seinem
        Auftrag (Art. 28 DSGVO) — wie bei den Szenarien (Abschnitt 6), auch für die Kirchensteuerpflicht und die
        Antworten zur Gesundheit im AXA-Antrag als Angaben besonderer Kategorie. Arbeitgeber und Mitarbeiter haben kein
        Konto bei Zuvo; sie erhalten nur, was der Berater ihnen zeigt, druckt oder als Datei gibt — der
        Mitarbeiter auch die Unterlagen, die der Berater ihm per Link zum Unterschreiben freigibt. Die Übersicht für den Arbeitgeber enthält Namen,
        Entscheidung, Beträge und Beginn, aber keine Gehälter und keine weiteren persönlichen Angaben.
      </P>
      <P>
        Gelöscht wird eine Beratung, sobald der Berater sie löscht, mit ihren unterschriebenen Unterlagen,
        Unterschriften, Nachweisen und Links; diese auch dann, wenn er die Unterschriften aufhebt. Löschen kann eine Beratung, wer sie
        angelegt hat, und der Berater, der die Firma angelegt hat. Mit einer Firma werden ihre Beratungen, auch die
        der Kollegen, und ihr Logo gelöscht, mit dem Konto alles, was ihm gehört — Beratungen in Firmen von Kollegen
        bleiben dort, freigegebene Firmen eines Büro-Mitglieds übernimmt, wer das Büro verwaltet. Eine
        Versorgungsordnung löschen wir in der Nacht, nachdem nichts mehr auf sie verweist: Die Firma ist gelöscht,
        oder der Berater hat die Datei ersetzt oder entfernt und keine unterschriebenen Unterlagen tragen diese
        Fassung mehr.
      </P>

      <H2>8. Vorsorge-Check</H2>
      <P>
        Über den Vorsorge-Check erfassen Sie Ihre Angaben Schritt für Schritt. Ohne persönlichen Link Ihres
        Beraters bleiben sie in Ihrem Browser. Mit Link senden Sie sie — nach Ihrer ausdrücklichen Einwilligung
        (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO) — an den Berater, der den Link erstellt hat. Nur er
        kann sie abrufen; verantwortlich für die weitere Verarbeitung ist er.
      </P>
      <P>
        Ein Link gilt 30 Tage und lässt sich einmal nutzen. Eingereichte Angaben werden gelöscht, sobald der
        Berater sie löscht, <strong>spätestens nach 90 Tagen</strong>. Ihre Einwilligung können Sie jederzeit
        mit Wirkung für die Zukunft bei Ihrem Berater widerrufen.
      </P>
      <P>
        <strong>Hochgeladene Unterlagen.</strong> Mit Link können Sie statt abzutippen Fotos, Scans oder PDFs
        Ihrer Unterlagen hochladen (etwa Gehaltsabrechnung, Renteninformation, Standmitteilungen) — nach Ihrer
        ausdrücklichen Einwilligung vor der ersten Datei, auch für Angaben besonderer Kategorien, die darauf
        stehen können (Art. 9 Abs. 2 lit. a DSGVO). Fotos werden schon in Ihrem Browser verkleinert und ohne
        eingebettete Metadaten wie den Aufnahmeort gespeichert. Die Dateien liegen in einem nicht öffentlichen
        Speicher bei Supabase in der EU. Sie selbst können sie nicht mehr abrufen, aber bis zum Absenden
        wieder entfernen; Ihr Berater kann sie erst nach dem Absenden ansehen. Gelöscht werden sie mit den
        Angaben, sobald der Berater sie löscht, <strong>spätestens 90 Tage nach dem Absenden</strong> — senden
        Sie nicht ab, mit Ablauf des Links.
      </P>

      <H2>9. Angaben für den Antrag</H2>
      <P>
        Nimmt ein Kunde im Rechner Lösungen an, kann der Berater die Angaben erfassen, die der Versicherer für den
        Antrag braucht: den Namen des Kunden, die angenommenen Lösungen (Art, Anbieter, Beiträge, Rente oder
        Kapital laut Angebot), je Lösung das Bezugsrecht im Todesfall und die Bankverbindung (Kontoinhaber und
        IBAN). <strong>Diese Angaben speichern wir nicht.</strong> Sie stehen nur im Arbeitsspeicher des
        Browserfensters — nicht in unserem System, nicht im gespeicherten Plan und nicht im Speicher des
        Browsers — und sind weg, sobald die Seite neu geladen oder geschlossen wird. Eine Kopie des
        Personalausweises wird nicht mehr erfasst.
      </P>
      <P>
        <strong>Weitergabe an den Berater.</strong> Der Berater kann die Angaben als Antragsbogen drucken, als
        Text kopieren oder an sein eigenes E-Mail-Programm übergeben. Die E-Mail verschickt dann sein Programm
        über seinen eigenen E-Mail-Anbieter; wir versenden sie nicht und erhalten weder ihren Inhalt noch die
        Adresse. Für diese E-Mail und sein Postfach ist der Berater verantwortlich. E-Mails sind meist nicht
        durchgehend verschlüsselt — die Bankverbindung lässt sich deshalb aus dem Text herausnehmen.
      </P>
      <P>
        <strong>Früher gespeicherte Anträge.</strong> Bis Dezember 2026 konnten Berater diese Angaben samt einer
        Ausweiskopie in ihrem Konto speichern und fehlende Angaben über einen Link beim Kunden abfragen. Was davon
        noch gespeichert ist, löschen wir <strong>spätestens 90 Tage nach dem Anlegen</strong> und mit dem Konto
        des Beraters; bis dahin verarbeiten wir es in seinem Auftrag (Art. 28 DSGVO). Neue Angaben nehmen wir
        nicht mehr entgegen.
      </P>

      <H2>10. E-Mail-Benachrichtigung an Berater</H2>
      <P>
        Geht ein Vorsorge-Check ein, erhält der Berater eine E-Mail an seine Konto-Adresse. Sie enthält nur den
        Namen, den der Berater selbst beim Erstellen des Links eingetragen hat, keine Angaben des Kunden. Ebenso,
        wenn ein Mitarbeiter per Link unterschrieben hat: Die E-Mail an den Berater, der den Link erstellt hat,
        nennt Mitarbeiter und Firma, wie der Berater sie eingetragen hat, und den Zeitpunkt — keine Inhalte der
        Unterlagen. Und wenn über die Buchungsseite eines Beraters ein Termin angefragt oder vom Kunden abgesagt
        wird: Die E-Mail nennt Tag, Uhrzeit und Art des Termins — keine Angaben des Kunden. Versandt wird über
        unser Postfach bei Hostinger.
      </P>

      <H2>11. Rückmeldungen und Anfragen als Early Adopter</H2>
      <P>
        Über „Feedback geben“ können Sie uns eine Rückmeldung schicken: eine Bewertung mit Sternen, einen Text
        oder beides. Gespeichert werden Bewertung, Text, die Seite, auf der Sie gerade waren, der Zeitpunkt und
        Ihr Konto. Wir erhalten die Rückmeldung zusätzlich per E-Mail; haben Sie Rückfragen erlaubt, steht Ihre
        E-Mail-Adresse als Antwortadresse darin. Wir nutzen Rückmeldungen nur, um Zuvo zu
        verbessern. Rechtsgrundlage ist unser berechtigtes Interesse an der Weiterentwicklung (Art. 6 Abs. 1
        lit. f DSGVO); für Early Adopter gehören Rückmeldungen zur Vereinbarung über die kostenlosen Monate
        (Art. 6 Abs. 1 lit. b DSGVO). Gelöscht werden sie mit Ihrem Konto. Bitte schreiben Sie keine Namen
        Ihrer Kunden in den Text.
      </P>
      <P>
        <strong>Anhänge, nur wenn Sie es wählen:</strong> Setzen Sie den Haken „Die Angaben dieses Falls
        mitsenden“, speichern wir zur Rückmeldung die Eingaben des Falls, an dem Sie gerade arbeiten —
        Geburtsdaten, Einkommen, Verträge und die übrigen Angaben. Die Namen der Personen nimmt die Anwendung
        vorher heraus. Wir nutzen die Angaben nur, um Ihre Frage am konkreten Fall zu beantworten. Außerdem
        können Sie ein Bild anhängen, etwa ein Bildschirmfoto; achten Sie bitte darauf, dass darauf kein Name
        eines Kunden zu sehen ist. Beide Anhänge liegen bei Supabase in der EU, gehen nicht in die E-Mail an uns
        und werden nach 90 Tagen automatisch gelöscht; auf Ihren Wunsch löschen wir sie sofort.
      </P>
      <P>
        Bis November 2026 konnten Sie auf der Preisseite eine Teilnahme als <strong>Early Adopter</strong>{' '}
        anfragen; das Formular gibt es nicht mehr. Aus den Anfragen, die bis dahin eingingen, verarbeiten
        wir Ihren Namen, Ihre E-Mail-Adresse und — wenn Sie sie angegeben haben — Ihr Büro und die Zahl der Berater, um
        Ihre Anfrage zu prüfen und zu beantworten (Art. 6 Abs. 1 lit. b DSGVO, vorvertragliche Maßnahme). Die
        Anfrage liegt bei Supabase in der EU; wir haben sie zusätzlich per E-Mail erhalten, versandt über unser Postfach
        bei Hostinger. Eine automatische Antwort an die eingetragene Adresse schicken wir nicht. Nach 180 Tagen
        wird die Anfrage gelöscht, unabhängig von ihrem Ausgang.
      </P>

      <H2>12. Abo, Büro und Zahlung</H2>
      <P>
        <strong>Büro und Team.</strong> Buchen Sie ein Abo, legen wir für Ihr Konto ein Büro an. Dazu speichern wir
        den Namen des Büros, wer ihm angehört und seit wann, wer es verwaltet, die Einladungslinks (wer sie wann
        erstellt und wer sie wann eingelöst hat) sowie den Stand des Abos: Paket, Zahlweise, Zahl der Plätze,
        Status, Laufzeit und gegebenenfalls das Kündigungsdatum. Die Mitglieder eines Büros sehen die
        E-Mail-Adressen der anderen Mitglieder, in der Mitarbeiterberatung auch Name und Agentur aus „Ihr
        Auftritt“; sonst sieht niemand diese Angaben. Logo, Firmenname und Akzentfarbe aus „Ihr Auftritt“ der Person,
        die das Büro verwaltet, erscheinen in den Gutachten und Unterlagen aller Mitglieder. Rechtsgrundlage ist der
        Nutzungsvertrag (Art. 6 Abs. 1 lit. b DSGVO). Die Angaben werden mit dem Konto der Person gelöscht, die das
        Büro verwaltet.
      </P>
      <P>
        <strong>Zahlung über Stripe.</strong> Bezahlt wird über den Zahlungsdienstleister Stripe Payments Europe,
        Ltd., 1 Grand Canal Street Lower, Grand Canal Dock, Dublin, D02 H210, Irland. Bei der Buchung und im
        Kundenportal sind Sie auf Seiten von Stripe. Dort geben Sie Ihre Zahlungsdaten (etwa Kartennummer oder
        IBAN), Ihren Namen bzw. Ihre Firma, die Rechnungsanschrift und gegebenenfalls Ihre
        Umsatzsteuer-Identifikationsnummer ein. Ihre Zahlungsdaten erhalten wir nicht. Wir übermitteln Stripe
        Ihre E-Mail-Adresse und eine interne Kennung Ihres Büros. Von Stripe erhalten wir eine Kundennummer
        und den Stand des Abos (siehe oben). Rechnungen erstellt und verschickt Stripe in unserem Auftrag.
        Stripe erhebt auf seinen Seiten zur Betrugsvorbeugung zusätzlich technische Daten Ihres Geräts und
        verantwortet diese Verarbeitung selbst. Rechtsgrundlage ist der Vertrag über das Abo (Art. 6 Abs. 1
        lit. b DSGVO), für die Aufbewahrung von Rechnungen unsere gesetzliche Pflicht (Art. 6 Abs. 1 lit. c
        DSGVO). Stripe kann Daten an die Stripe, Inc. in den USA übermitteln. Grundlage dafür ist das
        EU-US Data Privacy Framework, ergänzend gelten EU-Standardvertragsklauseln. Mehr dazu in der
        Datenschutzerklärung von Stripe:{' '}
        <a href="https://stripe.com/de/privacy" className="text-ui-tinte underline underline-offset-2" target="_blank" rel="noopener">stripe.com/de/privacy</a>.
        <Pruefen>Rolle von Stripe — Auftragsverarbeiter bzw. eigener Verantwortlicher — und Angaben zur Übermittlung
        anhand des aktuellen Stripe-DPA prüfen.</Pruefen>
      </P>
      <P>
        Löschen Sie Ihr Konto, bleiben Kundendatensatz und Rechnungen bei Stripe sowie unsere
        Buchhaltungsunterlagen erhalten, solange wir sie aufbewahren müssen. Bei Rechnungen sind das in der Regel
        acht Jahre (§ 147 AO, § 257 HGB).<Pruefen>Fristen prüfen lassen.</Pruefen>
      </P>

      <H2>13. Terminbuchung und weitere Seiten</H2>
      <P id="terminbuchung">
        <strong>Terminbuchung.</strong> Berater können eine eigene Buchungsseite einrichten und ihren Link
        weitergeben. Fragen Sie darüber einen Termin an, speichern wir Ihren Namen, Ihre Telefonnummer oder
        E-Mail-Adresse (eines genügt), Ihre Nachricht, wenn Sie eine schreiben, die gewählte Art des Termins,
        bei einem Termin bei Ihnen zu Hause Ihre Anschrift, Tag und Uhrzeit sowie den Zeitpunkt der Anfrage.
        Abrufen kann diese Angaben nur der Berater, dem die
        Buchungsseite gehört. Er ist für sie verantwortlich; wir verarbeiten sie in seinem Auftrag (Art. 28
        DSGVO). Rechtsgrundlage ist die Vereinbarung des Termins auf Ihre Anfrage (Art. 6 Abs. 1 lit. b
        DSGVO).<Pruefen>Rechtsgrundlage prüfen lassen.</Pruefen> Von uns erhalten Sie keine E-Mail: Fest ist
        der Termin erst, wenn der Berater ihn bestätigt — Bescheid gibt er Ihnen selbst. Ob und wann er bestätigt
        hat, speichern wir. Über den Link, der nach der Anfrage auf der Seite steht, sehen Sie den Stand; die
        Kalenderdatei zum bestätigten Termin entsteht in Ihrem Browser.
      </P>
      <P>
        Über diesen Link lässt sich die Anfrage zurückziehen und der Termin absagen — von jedem, der den Link
        kennt. Er zeigt Tag, Uhrzeit, Art und Stand des Termins und die Angaben des Beraters, nicht Ihre — auch
        nicht Ihre Anschrift. Ziehen Sie zurück oder sagen Sie ab, speichern wir den Zeitpunkt. Gelöscht wird
        eine Anfrage, sobald der Berater sie löscht,{' '}
        <strong>spätestens 90 Tage nach dem Termin</strong>, und mit dem Konto des Beraters.
      </P>
      <P>
        Als Berater gilt für Sie: Zu Ihrer Buchungsseite speichern wir die Kennung im Link, Name und Firma,
        Überschrift und Begrüßung, Telefonnummer und E-Mail-Adresse für Rückfragen, die Terminarten mit der
        Adresse des Büros und den Hinweisen zum Besuch beim Kunden und zum Videogespräch, Termindauer, Pause,
        Vorlauf, Zeitraum und Bürozeiten, die Links
        zu Ihrem Impressum und Ihrer Datenschutzerklärung sowie Ihre Sperrzeiten mit Notiz. Wer den Link kennt,
        sieht die Angaben der Seite, die freien Zeiten und die Farbe aus „Ihr Auftritt“ — nicht Ihre
        Sperrzeiten, deren Notizen oder die Anfragen und Termine anderer. Solange die Seite nicht online geschaltet ist,
        sehen nur Sie sie. Rechtsgrundlage ist der Nutzungsvertrag (Art. 6 Abs. 1 lit. b DSGVO). Die
        Buchungsseite bleibt gespeichert, bis Sie Ihr Konto löschen; Sperrzeiten, bis Sie sie entfernen,
        längstens 90 Tage nach ihrem Ablauf.
      </P>
      <P>
        Die Seite zum Altersvorsorgedepot und die Arbeitgeber-Seiten (Zuschuss-, Festbetrag- und individuelles
        Modell, betriebliche Krankenversicherung) rechnen ausschließlich in Ihrem Browser. Gespeichert wird dort nur, was Sie
        selbst in Ihr Konto legen: eine Firma, die Sie auf einer Arbeitgeber-Seite anlegen oder deren Logo Sie dort
        ergänzen, und ein Modell, das Sie mit „Für die Mitarbeiter-Beratung übernehmen“ übernehmen (Abschnitt 7).
        Für welche Firma Sie gerade rechnen, merkt sich nur der geöffnete Tab Ihres Browsers, bis Sie ihn schließen.
        „Beratung anfragen“ öffnet Ihr eigenes E-Mail-Programm; was Sie dort absenden, entscheiden Sie selbst.
      </P>
      <P>
        <strong>Persönlicher Link zur Seite „Altersvorsorgedepot“.</strong> Berater können die Seite über einen
        persönlichen Link weitergeben. Öffnen Sie sie über einen solchen Link, fragt die Seite mit dem Code aus dem
        Link bei unserem Server ab, wer dahintersteht, und nennt Ihnen dessen Namen und E-Mail-Adresse als Empfänger
        der Beratungsanfrage. Übertragen wird dabei nur der Code — keine Ihrer Eingaben. Ohne persönlichen Link nennt
        die Seite keinen Empfänger. Als Berater gilt für Sie: Zu Ihrem Konto speichern wir für den Link einen
        zufälligen Code. Wer den Link kennt, kann darüber Ihren Namen und Ihre E-Mail-Adresse aus „Ihr Auftritt im
        Gutachten“ abrufen — fehlt dort die Adresse, die Ihres Kontos. Der Code wird mit dem Konto gelöscht.
      </P>

      <H2>14. Empfänger und Auftragsverarbeiter</H2>
      <Liste>
        <li>
          <strong>Supabase Inc.</strong> (San Francisco, USA) — Datenbank, Anmeldung und Serverfunktionen.
          Die Daten liegen in einem Rechenzentrum in der EU (Paris). Wegen des Sitzes in den USA ist ein
          Zugriff aus einem Drittland nicht ausgeschlossen; abgesichert durch Auftragsverarbeitungsvertrag und
          EU-Standardvertragsklauseln (Art. 46 Abs. 2 lit. c DSGVO).<Pruefen>Aktuellen Stand im DPA von Supabase
          prüfen.</Pruefen>
        </li>
        <li>
          <strong>Hostinger International Ltd.</strong> (61 Lordou Vironos Street, 6023 Larnaca, Zypern) — Webhosting und
          E-Mail-Versand, auf Grundlage eines Auftragsverarbeitungsvertrags.
        </li>
        <li>
          <strong>Stripe Payments Europe, Ltd.</strong> (Dublin, Irland) — Zahlungsabwicklung, Rechnungen und
          Kundenportal für das Abo, siehe Abschnitt 12.
        </li>
      </Liste>

      <H2>15. Speicherdauer im Überblick</H2>
      <Liste>
        <li>
          Konto, gespeicherte Szenarien, Firmen und Beratungen der Mitarbeiterberatung samt unterschriebener
          Unterlagen, Ihr Auftritt im Gutachten und Rückmeldungen: bis zur Löschung des Kontos, sofern Sie sie nicht
          vorher löschen.
        </li>
        <li>Anhänge einer Rückmeldung (Angaben eines Falls ohne Namen, Bild): 90 Tage.</li>
        <li>
          Beratungen in einer Firma, die ein Kollege für Ihr Büro freigegeben hat: bis er sie oder die Firma löscht,
          auch über Ihr Ausscheiden aus dem Büro hinaus.
        </li>
        <li>Büro, Mitglieder, Einladungen und Stand des Abos: bis zur Löschung des Kontos, das das Büro verwaltet.</li>
        <li>
          Agenturen, ihre Zugänge und Einladungen: bis die bAV-Verwaltung die Agentur löscht; Firmen und Beratungen
          einer Agentur, bis sie gelöscht werden — auch über das Ausscheiden eines Zugangs hinaus.
        </li>
        <li>Rechnungen und Buchhaltungsunterlagen: solange gesetzlich vorgeschrieben, in der Regel acht Jahre.</li>
        <li>Anfragen als Early Adopter: 180 Tage nach Eingang.</li>
        <li>
          Vorsorge-Check: offene Links 30 Tage, eingereichte Angaben und hochgeladene Unterlagen höchstens
          90 Tage; Unterlagen eines nicht abgesendeten Checks bis zum Ablauf des Links.
        </li>
        <li>
          Terminbuchung: Anfragen und Termine höchstens 90 Tage nach dem Termin, abgelaufene Sperrzeiten 90 Tage; die
          Buchungsseite bis zur Löschung des Kontos.
        </li>
        <li>
          Unterschrift per Link: offene Links höchstens 14 Tage, nach der Unterschrift keinen Tag länger; der
          Nachweis einer Unterschrift so lange wie die Unterschrift selbst.
        </li>
        <li>
          Angaben für den Antrag: werden nicht gespeichert. Bis Dezember 2026 gespeicherte Anträge samt
          Ausweiskopien: höchstens 90 Tage nach dem Anlegen.
        </li>
        <li>Server-Logdateien: für die begrenzte Zeit, die Hostinger sie aufbewahrt.<Pruefen>Frist eintragen.</Pruefen></li>
        <li>Browser-Speicher: bis Sie ihn löschen.</li>
      </Liste>

      <H2>16. Ihre Rechte</H2>
      <P>
        Sie haben das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung
        der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21 DSGVO). Eine
        Einwilligung können Sie jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3). Ihre Szenarien
        können Sie im Rechner jederzeit als Datei speichern. Wenden Sie sich an info@js-rentenplaner.de.
      </P>
      <P>
        Sie können sich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), etwa beim
        {' '}{BETREIBER.aufsicht} ({BETREIBER.aufsichtAdresse}), der für uns zuständig ist.
      </P>

      <H2>17. Datensicherheit</H2>
      <P>
        Alle Verbindungen sind verschlüsselt (TLS). Gespeicherte Daten sind je Konto durch Zugriffsregeln der
        Datenbank getrennt; Kunden, die einen Vorsorge-Check senden oder einen Termin anfragen, können nichts
        lesen — auch ihre eigenen Angaben nicht mehr, sobald sie abgeschickt sind. Der Link zu einem
        Termin zeigt nur den Termin selbst. Ein Link zur Unterschrift öffnet nur mit dem getrennt
        genannten Code und nur die Unterlagen dieser einen Beratung; nach fünf falschen Codes ist er gesperrt.
        Hochgeladene Unterlagen liegen in einem nicht
        öffentlichen Speicher; abrufen kann sie nur der Berater, dem der Link gehört, und nur über kurz
        gültige, signierte Verweise. Ebenso liegen das Logo für Ihr Gutachten und die Firmenlogos der
        Mitarbeiterberatung in nicht öffentlichen Speichern, die nur Ihr Konto lesen kann — ein Firmenlogo auch die
        Kollegen, für deren Büro die Firma freigegeben ist, und bei einer Firma einer Agentur deren Zugänge und die
        bAV-Verwaltung. Für die Versorgungsordnung einer Firma gilt dasselbe; der Mitarbeiter erreicht sie nur mit
        Link und Code seiner Unterlagen. Zahlungsdaten gibt
        es bei uns nicht; Meldungen von Stripe über Ihr Abo nehmen wir nur mit gültiger Signatur an.
      </P>
    </>
  );
}

/**
 * Nutzungsbedingungen. Sie sollen vor allem das Programm schuetzen: Die
 * Rechenlogik laeuft im Browser und ist damit technisch zugaenglich — wer sie
 * kopiert oder nachbaut, verstoesst gegen das Urheberrecht (§§ 69a ff. UrhG)
 * und gegen diese Bedingungen. Was das Gesetz unabdingbar erlaubt
 * (§§ 69d, 69e UrhG), kann ein Vertrag nicht verbieten (§ 69g Abs. 2 UrhG);
 * die Formulierung nimmt es deshalb ausdruecklich aus.
 */
/*
 * DIE ABSCHNITTE DER NUTZUNGSBEDINGUNGEN, in ihrer Reihenfolge. Die Nummern
 * werden gezaehlt, nicht hingeschrieben: Steht der Abschnitt zum Abo nicht
 * da (Live-Seite vor dem Start der Abrechnung), ruecken die folgenden auf —
 * und jeder Verweis („Abschnitt …“) nennt die Nummer, die der Leser sieht.
 */
const NB_ABSCHNITTE = [
  ['geltung', 'Geltungsbereich'],
  ['leistungen', 'Leistungen'],
  ['konto', 'Konto'],
  ['abo', 'Abo, Preise und Zahlung'],
  ['kundendaten', 'Daten Ihrer Kunden'],
  ['rechte', 'Rechte an Zuvo'],
  ['verboten', 'Nicht erlaubt'],
  ['verfuegbarkeit', 'Verfügbarkeit und Änderungen'],
  ['haftung', 'Haftung'],
  ['kuendigung', 'Sperrung und Kündigung'],
  ['aenderungen', 'Änderungen dieser Bedingungen'],
  ['schluss', 'Schlussbestimmungen'],
] as const;
type NbAbschnitt = typeof NB_ABSCHNITTE[number][0];
const nbNr = (a: NbAbschnitt) => NB_ABSCHNITTE.filter(([k]) => k !== 'abo' || MIT_ABO).findIndex(([k]) => k === a) + 1;
function NbTitel({ a }: { a: NbAbschnitt }) {
  return <H2>{nbNr(a)}. {NB_ABSCHNITTE.find(([k]) => k === a)![1]}</H2>;
}

function Nutzungsbedingungen() {
  return (
    <>
      <H1>Nutzungsbedingungen</H1>
      <p className="mt-1 text-xs text-ui-schiefer">Fassung vom 28. Dezember 2026</p>

      <NbTitel a="geltung" />
      <P>
        Diese Bedingungen gelten für die Nutzung von Zuvo unter {LIVE_DOMAIN} — des Rechners, der
        Arbeitgeber-Seiten, der Mitarbeiterberatung, des Vorsorge-Checks, der Terminbuchung und aller weiteren
        Inhalte. Bis Dezember 2026 hieß das Angebot {FRUEHERER_NAME} und lag unter {FRUEHERE_DOMAIN}; geändert
        haben sich Name und Adresse, nicht der Anbieter.
        Anbieter ist {BETREIBER.name}, {BETREIBER.strasse}, {BETREIBER.ort} (im Folgenden „Anbieter“), siehe{' '}
        <a href="/impressum" className="text-ui-tinte underline underline-offset-2">Impressum</a>. Mit der Registrierung bzw. der
        Zustimmung im Konto akzeptieren Sie diese Bedingungen.
      </P>
      <P>
        <strong>Nur für Unternehmer.</strong> Zuvo richtet sich ausschließlich an Unternehmer im
        Sinne des § 14 BGB — etwa Versicherungsmakler und -vertreter, Finanzanlagenvermittler und
        Honorarberater — und an Personen, die für ein solches Unternehmen tätig sind. Verbraucher (§ 13 BGB)
        können kein Konto anlegen. Mit der Registrierung bzw. der Zustimmung im Konto bestätigen Sie, Zuvo
        beruflich zu nutzen: als Unternehmer oder für ein Unternehmen, nicht als Verbraucher.
        <Pruefen>Beschränkung auf Unternehmer und ihre Bestätigung prüfen lassen.</Pruefen>
      </P>

      <NbTitel a="leistungen" />
      <P>
        Zuvo erstellt Modellrechnungen zur Altersvorsorge auf Grundlage Ihrer Eingaben und des
        jeweils hinterlegten Rechtsstands. Die Ergebnisse sind keine Steuer-, Rechts- oder Anlageberatung und
        ersetzen diese nicht. Beiträge, Tarife und Leistungen Dritter (etwa Versicherer) sind Beispiele ohne
        Gewähr; maßgeblich sind deren Angebote.
      </P>
      <P>
        <strong>Unterlagen und Unterschriften.</strong> In der Mitarbeiterberatung erstellen Sie Unterlagen zur
        betrieblichen Altersversorgung — Beratungsprotokoll, Vereinbarung zur Entgeltumwandlung oder
        Verzichtserklärung, bei der AXA den Antrag auf Entgeltumwandlung und das Gesprächsprotokoll — und lassen
        sie am Bildschirm oder über einen Link unterschreiben. Für den Inhalt der Unterlagen, für die Beratung
        und dafür, wer unterschreibt, sind Sie verantwortlich; der Anbieter prüft weder die Angaben noch die
        Identität der Unterschreibenden. Links und Codes geben Sie selbst weiter; der Anbieter schreibt Ihre
        Kunden und deren Mitarbeiter nicht an.
      </P>
      <P>
        Die Unterschrift in Zuvo ist eine einfache elektronische Signatur im Sinne der
        eIDAS-Verordnung, keine qualifizierte. Sie ersetzt die gesetzliche Schriftform (§ 126 BGB) nicht. Ob sie
        für Ihren Zweck genügt — etwa gegenüber dem Versicherer oder dem Arbeitgeber —, klären Sie selbst.
        Vorlagen Dritter, etwa der AXA, gibt Zuvo ohne Gewähr dafür wieder, dass sie dem
        aktuellen Stand entsprechen; maßgeblich sind die Vorgaben des jeweiligen Anbieters.<Pruefen>Prüfen lassen.</Pruefen>
      </P>
      <P>
        <strong>Terminbuchung.</strong> Sie können eine eigene Buchungsseite einrichten und ihren Link an Ihre
        Kunden geben. Was auf der Seite steht — Ihre Angaben, Zeiten und Terminarten —, bestimmen Sie. Ihre
        Kunden fragen dort einen Termin an; ob er zustande kommt, entscheiden Sie: Sie bestätigen die Anfrage
        oder lehnen sie ab und geben Ihrem Kunden selbst Bescheid. Für die Vereinbarung und Durchführung der
        Termine sind Sie verantwortlich. Der Anbieter benachrichtigt Sie über Anfragen und Absagen; Ihre Kunden
        schreibt er nicht an und erinnert sie nicht an Termine.
      </P>

      <NbTitel a="konto" />
      <Liste>
        <li>Ein Konto ist persönlich. Zugangsdaten dürfen nicht an Dritte weitergegeben werden; jede Person
          braucht ein eigenes Konto.</li>
        <li>Sie halten Ihr Passwort geheim und informieren den Anbieter, wenn Sie einen Missbrauch vermuten.</li>
        <li>Sie können Ihr Konto jederzeit selbst löschen (im Rechner unter „Konto“).
          {MIT_ABO && <> Läuft für Ihr Büro ein Abo, kündigen Sie es zuerst (Abschnitt {nbNr('abo')}).</>}</li>
      </Liste>

      {/* Der Abschnitt zum Abo: auf der Live-Seite erst mit dem Start der Abrechnung (lib/abrechnung.ts). */}
      {MIT_ABO && (
      <>
      <NbTitel a="abo" />
      <P>
        <strong>Nur für Unternehmer.</strong> Wie Zuvo insgesamt (Abschnitt {nbNr('geltung')})
        richtet sich das kostenpflichtige Angebot ausschließlich an Unternehmer im Sinne des § 14 BGB. Mit der
        Buchung bestätigen Sie erneut, als Unternehmer oder für ein Unternehmen zu handeln.
        <Pruefen>Prüfen lassen, insbesondere Widerrufsrecht und Angaben im Bestellablauf.</Pruefen>
      </P>
      <Liste>
        <li>
          <strong>Testphase.</strong> Neue Konten nutzen alle Funktionen ab dem Start des Abos 30 Tage kostenlos.
          Die Testphase endet von selbst; es entstehen keine Kosten, und Zahlungsdaten sind dafür nicht nötig.
        </li>
        <li>
          <strong>Pakete und Preise.</strong> Es gelten die Pakete und Preise, die bei der Buchung auf der{' '}
          <a href="/preise" className="text-ui-tinte underline underline-offset-2">Preisseite</a> und auf der Bestellseite genannt
          sind. Alle Preise verstehen sich je Nutzer und einschließlich der gesetzlichen Umsatzsteuer; die
          Rechnung weist sie aus. Der Preis je Nutzer richtet sich nach der Zahl der gebuchten Plätze; der Preis
          der erreichten Staffel gilt für alle Plätze des Büros.
        </li>
        <li>
          <strong>Einsteigerpreis.</strong> Für Zeiträume, die bis zum 31. Dezember 2027 beginnen, gilt der
          auf der Preisseite genannte Einsteigerpreis. Für Zeiträume, die danach beginnen, gilt der reguläre
          Preis, der bei der Buchung daneben genannt ist — bei monatlicher Zahlung ab dem nächsten Monat, bei
          jährlicher ab der nächsten Verlängerung. Einer gesonderten Ankündigung bedarf es dafür nicht; Ihr
          Recht, zum Ende des laufenden Zeitraums zu kündigen, bleibt unberührt.<Pruefen>Prüfen lassen.</Pruefen>
        </li>
        <li>
          <strong>Büro und Plätze.</strong> Gebucht wird für ein Büro. Wer bucht, verwaltet das Abo und kann
          Kolleginnen und Kollegen bis zur Zahl der gebuchten Plätze einladen. Ein Platz gilt für eine Person und
          darf nicht von mehreren Personen genutzt werden.
        </li>
        <li>
          <strong>Laufzeit und Verlängerung.</strong> Das Abo läuft je nach Wahl einen Monat oder ein Jahr und
          verlängert sich jeweils um denselben Zeitraum, wenn es nicht gekündigt wird.
        </li>
        <li>
          <strong>Kündigung.</strong> Sie können jederzeit zum Ende des laufenden Zeitraums kündigen, unter
          „Abo &amp; Team“ → „Abo verwalten“. Bis dahin bleibt der volle Zugang erhalten. Bereits bezahlte
          Zeiträume werden nicht anteilig erstattet. Das Recht zur außerordentlichen Kündigung aus wichtigem
          Grund bleibt unberührt.
        </li>
        <li>
          <strong>Änderungen am Abo.</strong> Mehr Plätze oder ein umfangreicheres Paket gelten sofort; den
          Unterschied für den laufenden Zeitraum berechnen wir anteilig. Weniger Plätze, ein kleineres Paket oder
          der Wechsel von jährlicher zu monatlicher Zahlung gelten ab dem nächsten Zeitraum.
        </li>
        <li>
          <strong>Zahlung.</strong> Der Preis ist jeweils zu Beginn des Zeitraums im Voraus fällig. Bezahlt wird
          über unseren Zahlungsdienstleister Stripe mit einer der dort angebotenen Zahlarten. Rechnungen erhalten
          Sie per E-Mail; sie stehen außerdem im Kundenportal bereit.
        </li>
        <li>
          <strong>Zahlungsverzug.</strong> Schlägt eine Zahlung fehl, versucht Stripe den Einzug erneut; so lange
          bleibt der Zugang erhalten. Bleibt die Zahlung aus, endet der Zugang zu den kostenpflichtigen
          Funktionen. Ihre gespeicherten Szenarien bleiben erhalten; Sie können sie weiterhin als Datei sichern
          und Ihr Konto löschen.
        </li>
        <li>
          <strong>Preisänderungen.</strong> Für laufende Abos kann der Anbieter die Preise mit Wirkung zum
          nächsten Zeitraum ändern. Er kündigt dies mindestens sechs Wochen vorher in Textform an. Sie können
          dann bis zum Wirksamwerden zum Ende des laufenden Zeitraums kündigen.<Pruefen>Prüfen lassen.</Pruefen>
        </li>
        <li>
          <strong>Early Adopter.</strong> Wer über einen persönlichen Early-Adopter-Link teilnimmt, nutzt alle
          Funktionen ab dem Start des Abos drei Monate kostenlos und erhält auf das erste Abo seines Büros 20 %
          Rabatt für die ersten zwölf Monate. Der Rabatt wird bei der Buchung automatisch abgezogen.
        </li>
        <li>
          <strong>Bestandskonten.</strong> Konten, die vor der Einführung des Abos bestanden, nutzen Zuvo
          weiterhin kostenlos. Ein Abo brauchen sie nur, um weitere Personen in ihr Büro zu holen.
        </li>
        <li>
          <strong>Agenturen und bAV-Verwaltung.</strong> Betreut der Anbieter für eine Agentur die betriebliche
          Altersversorgung ihrer Firmenkunden, nutzen die Konten, die über einen Einladungslink zu dieser Agentur
          gehören, die Arbeitgeber-Vorsorgemodelle und die Mitarbeiterberatung ohne Abo — ebenso die vom Anbieter
          benannten Konten der bAV-Verwaltung. Für die Rentenplanung brauchen sie ein Abo wie alle anderen.
          Grundlage ist die Vereinbarung zwischen dem Anbieter und der Agentur: Endet sie oder wird ein Zugang
          entfernt, endet auch dessen kostenlose Nutzung. Firmen und Beratungen, die ein Zugang in der Agentur
          angelegt hat, bleiben in der Agentur.<Pruefen>Prüfen lassen.</Pruefen>
        </li>
      </Liste>
      </>
      )}

      <NbTitel a="kundendaten" />
      <P>
        Geben Sie Daten Ihrer Kunden, von deren Angehörigen oder von Mitarbeitern Ihrer Firmenkunden in Zuvo
        ein oder erhalten Sie sie über Ihre Links (Vorsorge-Check, Unterschrift, Terminbuchung), sind Sie für
        diese Daten verantwortlich. Der Anbieter verarbeitet sie in Ihrem Auftrag
        (Art. 28 DSGVO). Dafür gilt die Vereinbarung zur Auftragsverarbeitung in der Anlage; sie ist Bestandteil
        dieser Bedingungen und kommt mit Ihrer Zustimmung zustande.
      </P>
      <P>
        Sie sorgen dafür, dass Sie die Daten verarbeiten dürfen — bei Angaben besonderer Kategorien (etwa
        Kirchensteuerpflicht oder Gesundheit) in der Regel mit der ausdrücklichen Einwilligung der Betroffenen —,
        und informieren die Betroffenen. Geben Sie nur ein, was Sie für die Beratung brauchen.
      </P>

      <NbTitel a="rechte" />
      <P>
        Software, Rechenlogik, Texte, Gestaltung und Grafiken von Zuvo sind urheberrechtlich
        geschützt (insbesondere §§ 2, 69a ff. UrhG). Alle Rechte liegen beim Anbieter, soweit nicht anders
        angegeben.
      </P>
      <P>
        Sie erhalten für die Dauer Ihres Kontos ein einfaches, nicht übertragbares Recht, Zuvo im
        Browser für eigene Zwecke und für die Beratung Ihrer Kunden zu nutzen. Ausdrucke und PDF-Ausgaben der
        Ergebnisse dürfen Sie an Ihre Kunden und deren Arbeitgeber weitergeben.
      </P>

      <NbTitel a="verboten" />
      <P>Ohne vorherige schriftliche Zustimmung des Anbieters ist es nicht erlaubt,</P>
      <Liste>
        <li>den Programmcode oder die Rechenlogik ganz oder teilweise zu kopieren, zu speichern, zu verbreiten
          oder öffentlich zugänglich zu machen,</li>
        <li>den Programmcode zu bearbeiten, zurückzuentwickeln oder zu dekompilieren — ausgenommen, soweit
          §§ 69d, 69e UrhG dies zwingend erlauben,</li>
        <li>Zuvo oder wesentliche Teile davon nachzubauen oder in eigene Anwendungen zu
          übernehmen,</li>
        <li>Inhalte automatisiert abzurufen (etwa durch Skripte oder Crawler) oder den Dienst übermäßig zu
          belasten,</li>
        <li>die Zugangsbeschränkung zu umgehen, Dritten Zugang zu verschaffen oder einen Platz mit mehreren
          Personen zu teilen.</li>
      </Liste>

      <NbTitel a="verfuegbarkeit" />
      <P>
        Der Anbieter bemüht sich um einen störungsfreien Betrieb, schuldet aber keine bestimmte Verfügbarkeit.
        Funktionen und Rechenregeln können angepasst werden, etwa an einen neuen Rechtsstand.
      </P>

      <NbTitel a="haftung" />
      <P>
        Der Anbieter haftet unbeschränkt bei Vorsatz und grober Fahrlässigkeit sowie für Schäden aus der
        Verletzung von Leben, Körper oder Gesundheit. Bei leichter Fahrlässigkeit haftet er nur für die
        Verletzung wesentlicher Pflichten und begrenzt auf den vorhersehbaren, typischen Schaden. Für
        Entscheidungen, die auf Grundlage der Modellrechnungen getroffen werden, übernimmt der Anbieter keine
        Haftung.<Pruefen>Haftungsregelung anwaltlich prüfen lassen, insbesondere für das kostenpflichtige Abo.</Pruefen>
      </P>

      <NbTitel a="kuendigung" />
      <P>
        Sie können die Nutzung jederzeit beenden, indem Sie Ihr Konto löschen
        {MIT_ABO && <>; ein laufendes Abo kündigen Sie vorher wie in Abschnitt {nbNr('abo')} beschrieben</>}. Bei Verstößen gegen diese Bedingungen kann der Anbieter das Konto
        sperren oder löschen und ein Abo aus wichtigem Grund kündigen; weitergehende Ansprüche, insbesondere auf
        Unterlassung und Schadensersatz, bleiben vorbehalten.
      </P>

      <NbTitel a="aenderungen" />
      <P>
        Der Anbieter kann diese Bedingungen mit Wirkung für die Zukunft ändern. Eine neue Fassung wird Ihnen
        beim nächsten Besuch angezeigt; die weitere Nutzung setzt Ihre Zustimmung voraus.
      </P>

      <NbTitel a="schluss" />
      <P>
        Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts. Ist eine
        Bestimmung unwirksam, bleiben die übrigen wirksam.<Pruefen>Gerichtsstand für Kaufleute: Sitz des Anbieters —
        prüfen lassen.</Pruefen>
      </P>

      <H2>Anlage: Vereinbarung zur Auftragsverarbeitung</H2>
      <P>
        Diese Vereinbarung nach Art. 28 Abs. 3 DSGVO gilt zwischen Ihnen als Verantwortlichem und dem Anbieter
        als Auftragsverarbeiter für die Daten nach Abschnitt {nbNr('kundendaten')}. Sie ist Bestandteil der
        Nutzungsbedingungen und kommt mit Ihrer Zustimmung zustande.<Pruefen>Die Anlage bildet ab, was Zuvo
        tatsächlich tut, und folgt den Pflichtinhalten des Art. 28 Abs. 3 DSGVO. Anwaltlich prüfen oder durch
        einen geprüften Mustervertrag ersetzen lassen.</Pruefen>
      </P>
      <Liste>
        <li>
          <strong>1. Gegenstand, Zweck und Dauer.</strong> Der Anbieter speichert die Daten, die Sie in Ihrem
          Konto ablegen oder über Ihre Links erhalten, stellt sie Ihnen bereit und löscht sie — damit Sie
          Modellrechnungen, Gutachten und Mitarbeiterberatungen erstellen und über Ihre Buchungsseite Termine
          vereinbaren können. Gerechnet wird in Ihrem Browser. Senden Sie mit einer Rückmeldung die Angaben eines Falls (ohne Namen) oder ein Bild
          mit, verarbeitet der Anbieter sie, um Ihre Frage zu beantworten. Die Vereinbarung gilt, solange Ihr
          Konto besteht.
        </li>
        <li>
          <strong>2. Art der Daten.</strong> Namen, Kontaktdaten, Geburtsdaten, Einkommen, Steuermerkmale, Kinder,
          Krankenversicherung, Rentenansprüche und Verträge; in der Mitarbeiterberatung außerdem Entscheidung,
          unterschriebene Unterlagen, Unterschriften und deren Nachweise; im Vorsorge-Check hochgeladene
          Unterlagen; in der Terminbuchung Name, Telefonnummer oder E-Mail-Adresse, die Nachricht des Kunden,
          bei einem Termin beim Kunden zu Hause dessen Anschrift sowie Art, Tag und Uhrzeit des Termins.
          Darunter können Angaben besonderer
          Kategorien sein (Art. 9 DSGVO): die Kirchensteuerpflicht, ein Risikozuschlag der privaten
          Krankenversicherung und die Antworten zur Gesundheit im AXA-Antrag.
        </li>
        <li>
          <strong>3. Betroffene Personen.</strong> Ihre Kunden und Interessenten — auch, wer über Ihre
          Buchungsseite einen Termin anfragt —, deren Partner und Kinder sowie die Mitarbeiter und Ansprechpartner
          Ihrer Firmenkunden.
        </li>
        <li>
          <strong>4. Weisungen.</strong> Der Anbieter verarbeitet die Daten nur nach Ihrer Weisung und nicht für
          eigene Zwecke — es sei denn, das Recht der Union oder eines Mitgliedstaats verpflichtet ihn zu einer
          anderen Verarbeitung; dann teilt er Ihnen das vorher mit, soweit das Gesetz es nicht verbietet. Ihre
          Weisungen erteilen Sie, indem Sie die Funktionen nutzen — speichern, freigeben,
          löschen; weitere Weisungen in Textform an info@js-rentenplaner.de. Hält der Anbieter eine Weisung für
          rechtswidrig, weist er Sie darauf hin.
        </li>
        <li>
          <strong>5. Vertraulichkeit.</strong> Wer beim Anbieter Zugang zu den Daten haben kann, ist zur
          Vertraulichkeit verpflichtet. Auf Ihre Daten greift der Anbieter nur zu, soweit es für Betrieb,
          Fehlerbehebung oder eine Anfrage von Ihnen nötig ist.<Pruefen>Zugriffe des Anbieters auf die Datenbank —
          auch durch eingesetzte Werkzeuge und Dienstleister — und ihre Protokollierung beschreiben.</Pruefen>
        </li>
        <li>
          <strong>6. Sicherheit.</strong> Der Anbieter trifft technische und organisatorische Maßnahmen nach
          Art. 32 DSGVO: verschlüsselte Verbindungen, Trennung der Daten je Konto durch Zugriffsregeln der
          Datenbank, nicht öffentliche Speicher für Dateien mit kurz gültigen, signierten Verweisen, Passwörter
          nur als Prüfwert, Speicherung in der EU. Näheres steht in der{' '}
          <a href="/datenschutz" className="text-ui-tinte underline underline-offset-2">Datenschutzerklärung</a>{' '}
          (Abschnitt 17).<Pruefen>Um Sicherungen, Wiederherstellung und organisatorische Maßnahmen ergänzen.</Pruefen>
        </li>
        <li>
          <strong>7. Weitere Auftragsverarbeiter.</strong> Sie stimmen zu, dass der Anbieter die Supabase Inc.
          (Datenbank, Anmeldung und Serverfunktionen; Rechenzentrum in der EU) und die Hostinger International
          Ltd. (Webhosting und E-Mail-Versand) einsetzt. Mit beiden bestehen Verträge, die ihnen dieselben
          Datenschutzpflichten auferlegen (Art. 28 Abs. 4 DSGVO). Die Supabase Inc. hat ihren Sitz in den USA;
          ein Zugriff von dort ist durch EU-Standardvertragsklauseln abgesichert (Art. 46 DSGVO).
          Über einen neuen oder geänderten Auftragsverarbeiter informiert der Anbieter Sie mindestens 30 Tage
          vorher; Sie können widersprechen und, bleibt es dabei, zum Wirksamwerden kündigen.<Pruefen>Frist und Folge
          des Widerspruchs prüfen lassen; die Verträge mit Supabase und Hostinger ablegen.</Pruefen>
        </li>
        <li>
          <strong>8. Unterstützung.</strong> Der Anbieter unterstützt Sie, soweit möglich, bei Anfragen
          Betroffener (Art. 15 bis 22 DSGVO), bei Meldungen nach Art. 33 und 34 DSGVO und bei einer
          Datenschutz-Folgenabschätzung. Wendet sich ein Betroffener an den Anbieter, leitet dieser die Anfrage
          an Sie weiter.
        </li>
        <li>
          <strong>9. Verletzungen des Datenschutzes.</strong> Stellt der Anbieter fest, dass der Schutz Ihrer
          Daten verletzt wurde, informiert er Sie unverzüglich und teilt mit, was er weiß und unternimmt.
        </li>
        <li>
          <strong>10. Löschung und Rückgabe.</strong> Sie können Ihre Daten jederzeit selbst löschen und Ihre
          Szenarien als Datei sichern. Löschen Sie Ihr Konto, löscht der Anbieter alles, was zu diesem Konto
          gehört; die Fristen und die Ausnahmen für Büros und Agenturen stehen in der Datenschutzerklärung
          (Abschnitte 7 und 15). Sicherungskopien des Datenbankdienstes werden nach dessen Fristen
          überschrieben.<Pruefen>Aufbewahrung in Sicherungskopien: Frist laut Supabase eintragen.</Pruefen>
        </li>
        <li>
          <strong>11. Nachweise.</strong> Der Anbieter stellt Ihnen auf Anfrage die Informationen bereit, mit
          denen Sie die Einhaltung dieser Vereinbarung nachweisen können, und ermöglicht Überprüfungen nach
          angemessener Ankündigung.<Pruefen>Umfang, Ankündigungsfrist und Kosten prüfen lassen.</Pruefen>
        </li>
        <li>
          <strong>12. Agenturen.</strong> Betreut die bAV-Verwaltung des Anbieters die Firmenkunden einer
          Agentur, sehen und bearbeiten ihre Konten deren Firmen und Beratungen. Dafür gilt ergänzend die
          Vereinbarung zwischen dem Anbieter und der Agentur.<Pruefen>Auftragsverarbeitung oder gemeinsame
          Verantwortlichkeit (Art. 26 DSGVO) — prüfen lassen.</Pruefen>
        </li>
      </Liste>
    </>
  );
}

