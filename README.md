# Zuvo

Rechnet die Rente in Deutschland vom Brutto ins Netto — nach den Regeln des
Einkommensteuergesetzes und der Sozialversicherung.

Bis Dezember 2026 hiess das Programm JS-Rentenplaner und lag unter
js-rentenplaner.de. Was der neue Name umfasst und was mit Absicht beim alten
bleibt, steht unter „Name und Marke: Zuvo" weiter unten.

## Aufbau

```
packages/
  engine/    Rechenkern. Reines TypeScript, keine React- oder DOM-Abhaengigkeit.
  schema/    zod-Schemas fuer Szenarien. Von Browser und Datenbank gemeinsam genutzt.
apps/
  web/       React + Vite. Rechnet im Web Worker, spricht direkt mit Supabase.
supabase/
  migrations/  Tabelle und Row-Level-Security-Policies.
```

Es gibt **keinen eigenen Server**. Das Frontend ist ein statisches Bundle,
Anmeldung und Datenbank uebernimmt Supabase.

## Warum die Berechnung im Browser bleibt

Das war die zentrale Architekturfrage. Die Antwort ist nicht offensichtlich:

| Schicht                    | Last je Nutzer                 | Skalierung                     |
|----------------------------|--------------------------------|--------------------------------|
| Statisches Bundle (CDN)    | ein Download, danach Cache     | unabhaengig von der Nutzerzahl |
| Engine (Browser/Worker)    | **0 Server-CPU**               | skaliert mit den Endgeraeten   |
| Supabase (Konten/Szenarien)| ~20 Anfragen je Sitzung, ~2 KB | 10.000 DAU ≈ 2,3 Writes/s      |

Ein serverseitiger Rechenendpunkt wuerde bei Live-Eingabe rund zehn
Berechnungen pro Sekunde und Nutzer ausloesen — bei gleicher Nutzerzahl also
mehrere tausend Anfragen pro Sekunde statt heute null. Die Trennung von
Front- und Backend dient hier der Wartbarkeit und den Konten, nicht der
Rechenlast; die Rechenlast verschwindet dadurch, dass sie gar nicht erst auf
dem Server entsteht.

Die Engine ist trotzdem serverfaehig: Wird spaeter etwa serverseitiges
PDF-Rendering gebraucht, importiert eine Edge Function dasselbe Paket — kein
zweiter Rechenweg, keine Divergenz.

## Datenhaltung

Eine Tabelle, `public.szenarien`. Gespeichert werden ausschliesslich
**Eingaben**, niemals Rechenergebnisse — eine Aktualisierung des Rechtsstands
bewertet dadurch alle gespeicherten Szenarien automatisch neu.

Weil der Browser direkt mit der Datenbank spricht, ist **Row Level Security die
einzige Schutzschicht**. Vier Policies binden jede Zeile an `auth.uid()`; das
`with check` beim Update verhindert, dass jemand seine Zeile in ein fremdes
Konto verschiebt. Die Migration liegt in `supabase/migrations/`.

Anmeldung per Magic Link — es werden keine Passwoerter gespeichert.

Die Absicherung ist nachgewiesen, nicht nur behauptet:
`supabase/tests/rls-nachweis.sql` legt zwei Konten an und prueft in einer
zurueckgerollten Transaktion, dass Konto B die Daten von Konto A weder lesen
noch aendern noch loeschen kann, dass es seine eigene Zeile keinem fremden
Konto unterschieben kann und dass TRUNCATE abgewiesen wird. Neun Pruefungen,
alle bestanden.

Ein Hinweis fuer eigene Tabellen: Supabase vergibt im public-Schema
standardmaessig ALLE Tabellenrechte an `authenticated`, darunter TRUNCATE —
und TRUNCATE unterliegt keiner Row Level Security. Rechte muessen daher aktiv
entzogen werden, ein grant der gewuenschten Rechte genuegt nicht.

Ohne Anmeldung ist die Anwendung voll nutzbar: Die Eingaben bleiben dann im
localStorage und verlassen das Geraet nicht.

## Rechtsstand

Alle steuer- und sozialversicherungsrechtlichen Groessen liegen in
`packages/engine/src/params`. Belegt sind 2024, 2025 und 2026; spaetere Jahre
werden ueber einen einstellbaren Index fortgeschrieben. Jedes Ergebnis weist
aus, welcher Stand verwendet wurde, und der PDF-Druck erlaeutert die
Fortschreibungsannahme ausfuehrlich.

Steht vom naechsten Jahr erst ein Teil fest — im Herbst die Rechengroessen der
Sozialversicherung, noch nicht der Steuertarif —, kommt dieser Teil als
Vorabwerte in `params/jahre.ts` (`VORABWERTE`). Sie gelten ab ihrem Jahr
anstelle der fortgeschriebenen Werte, alles andere bleibt Fortschreibung. Mit
dem vollen Jahrgang werden sie geloescht. Den Ablauf beschreibt der Skill
`.claude/skills/jahreswechsel`.

Der Einkommensteuertarif wird **nicht** ueber die amtlichen Koeffizienten
gepflegt, sondern ueber vier Eckwerte je Jahrgang (Grundfreibetrag und drei
Zonengrenzen). Aus ihnen und den Ankern des Grenzsteuersatzes (14 % / 23,97 %
/ 42 % / 45 %) folgen alle Koeffizienten eindeutig. Die Herleitung
reproduziert die amtlichen Konstanten fuer 2024 auf 0,004 EUR genau und macht
den Tarif per Konstruktion stetig.

Jaehrliche Aktualisierung: vier Zahlen je Jahrgang plus Beitragssaetze und
Bemessungsgrenzen eintragen. Die Tests pruefen Stetigkeit, Monotonie und den
Verlauf des Grenzsteuersatzes automatisch.

Was zum Jahreswechsel sonst noch anfaellt — auch ausserhalb von `params`, etwa
Kassenliste, Vorgaben in Formularen, Texte mit Betraegen und Umlagen —, listet

```bash
node .claude/skills/jahreswechsel/scripts/rechengroessen.mjs --probelauf
```

Der Bericht nennt jede Fundstelle, meldet veraltete Werte und laesst die Tests
mit einer Uhr im Januar des neuen Jahres laufen. Der gleichnamige Claude-Skill
(`.claude/skills/jahreswechsel`) fuehrt von dort durch die Aktualisierung.

## Entwicklung

```bash
pnpm install
pnpm -r build      # engine und schema nach dist, danach die Web-App
pnpm -r test
pnpm dev           # Web-App auf http://localhost:5173
```

Fuer Anmeldung und gespeicherte Szenarien in `apps/web/.env.local`:

```
VITE_SUPABASE_URL=https://<projekt>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Vorlage: `apps/web/.env.example`. Beide Werte sind oeffentlich — sie stecken in
jedem ausgelieferten Bundle. Das ist bei Supabase so vorgesehen; die
Absicherung leistet allein Row Level Security. Der aeltere
`VITE_SUPABASE_ANON_KEY` wird als Rueckfallebene weiterhin gelesen.

Fehlen die Werte, startet die Anwendung trotzdem — der Konto-Bereich blendet
sich dann aus.

### Supabase-Werkzeuge fuer Claude Code

`.mcp.json` konfiguriert den Supabase-MCP-Server projektweit. Beim ersten
`claude` im Projektverzeichnis muss der Server einmal bestaetigt und ueber
`/mcp` authentifiziert werden — das laeuft ueber einen Browser-Login und
funktioniert nur in einem echten Terminal, nicht in einer Web-Sitzung.

Die begleitenden Agent-Skills sind nicht eingecheckt, sondern aus
`skills-lock.json` reproduzierbar. Eingecheckt ist nur der projekteigene Skill
`.claude/skills/jahreswechsel`.

```bash
npx skills add supabase/agent-skills
```

## Mitarbeiterberatung auf Englisch

Eine Beratung laeuft auf Deutsch oder Englisch — gewaehlt je Beratung, im Kopf
neben "Springen zu" (`daten.sprache`, Vorgabe Deutsch).

- **Uebersetzt ist, was der Mitarbeiter am Bildschirm liest:** die sieben
  Schritte mit ihren Zeilen, die Unterschrift und die Seite `/unterschrift`
  (der Link traegt dann `?lang=en`).
- **Deutsch bleibt,** was der Berater bedient (Kopf, "Gespräch starten",
  Mitarbeiterliste), der Wortlaut der AXA (Belehrung, Fragen zur Gesundheit) —
  und **die Unterlagen**: Protokoll, Vereinbarung, Verzicht, AXA-Antrag. Sie
  sind die verbindliche Fassung; die Beratung sagt das vor dem Unterschreiben.
- **Zahlen und Daten** stehen in beiden Sprachen in deutscher Schreibweise
  (1.234,56 €, 01.07.2027), wie auf der Gehaltsabrechnung und in den Unterlagen.

Im Code steht der englische Text neben dem deutschen:
`w('Zur Person', 'About you')` (`apps/web/src/lib/sprache.tsx`). Saetze, die
sich aus Teilen zusammensetzen, haben eine eigene englische Funktion
(`mitarbeiter/texte-en.ts`). Fuer eine weitere Sprache bekommt `Wort` ein
drittes Argument — dann zeigt der Compiler jede Stelle, an der sie fehlt.
`mitarbeiter/englisch.test.ts` prueft, dass im englischen Satz kein deutsches
Wort stehen bleibt; der Umlaut-Waechter (`lib/umlaute.test.ts`) laesst die
englischen Stellen aus.

## Bekannte Luecken

- **Besoldungstabellen.** Fuer Beamte liegen noch keine amtlichen Tabellen
  vor; die Werte stammen aus einer linearen Naeherung und sind in der
  Oberflaeche als solche gekennzeichnet. Die Struktur ist vorbereitet:
  `packages/engine/src/pension/besoldung-daten.ts`, Eintragen ist ein reiner
  Daten-Commit.
- **Hinterbliebenenversorgung** ist nicht abgebildet.
- **Hosting des Frontends** ist noch nicht festgelegt. Als statisches Bundle
  passt jedes CDN; Build Command `pnpm -r build`, Output `apps/web/dist`.
- **Datenschutz:** Das Supabase-Projekt liegt in der EU (eu-west-3).
  Geburtsdatum, Einkommen und Anwartschaften sind personenbezogene
  Finanzdaten — fuer den Produktivbetrieb sind Auftragsverarbeitungsvertrag,
  Loeschkonzept und Datenschutzerklaerung erforderlich.
- **E-Mail-Versand** der Anmeldelinks laeuft ueber Supabase; dessen
  eingebauter Versand hat enge Limits, produktiv ist ein eigener SMTP-Anbieter
  zu hinterlegen.

## Deployment

**GitHub baut, Hostinger liefert nur aus.**

Das Shared Hosting von Hostinger fuehrt keinen Node-Build aus. Deshalb baut
`.github/workflows/deploy-hostinger.yml` das Bundle bei jedem Push und laedt
`apps/web/dist` per FTP nach `public_html`. Vorher laufen Typpruefung und
Tests — kaputter Code geht nicht online.

Einmalig in den Repository-Einstellungen unter *Settings → Secrets and
variables → Actions* hinterlegen:

| Secret | Woher |
|---|---|
| `HOSTINGER_FTP_SERVER` | hPanel → Dateien → FTP-Konten |
| `HOSTINGER_FTP_USERNAME` | ebenda |
| `HOSTINGER_FTP_PASSWORD` | ebenda |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | ebenda |

Die beiden Supabase-Werte muessen als Secret vorliegen, weil Vite sie **beim
Bauen** in das Bundle einsetzt — auf dem Server werden sie nicht gelesen.

Wohin ausgeliefert wird, steht fest im Lauf (`ADRESSE`, `ORDNER`) — nicht mehr
in den Variablen `HOSTINGER_ZIELVERZEICHNIS` / `HOSTINGER_TESTVERZEICHNIS`.
Nach dem Hochladen ruft der Lauf die Adresse auf und prueft, dass sie genau
diesen Stand zeigt (der Name des Bundles aus dem Build steht in der
ausgelieferten Startseite).

### Adresse der Seite: Umzug auf zuvo-vorsorge.de (Dezember 2026)

Die Seite ist von `js-rentenplaner.de` auf `zuvo-vorsorge.de` umgezogen. Der
Name ist kurz darauf mitgezogen (naechster Abschnitt); die Postfaecher
(`info@js-rentenplaner.de`) bleiben. Die Adresse steht in
`apps/web/src/lib/adressen.ts`; `adressen.test.ts` haelt die Stellen zusammen,
an die TypeScript nicht hinreicht: canonical in den HTML-Einstiegen, der
Deploy-Lauf, die Edge Functions (`_shared/konto.ts`,
`unterschrift-benachrichtigung`) und die Datenbank (Migration
`20261223135542_umzug_zuvo_adressen`).

**Ablauf in zwei Schritten**, weil Test und Live getrennt ausgeliefert werden:

1. *Testseite* (Arbeitszweig): liegt unter `test.zuvo-vorsorge.de`;
   `test.js-rentenplaner.de` leitet dorthin weiter.
2. *Live-Seite* (Branch `live`): zieht erst mit der Freigabe um. Bis dahin laeuft
   sie unveraendert unter `js-rentenplaner.de`, und `zuvo-vorsorge.de` leitet
   vorlaeufig DORTHIN (eine `.htaccess` in der Dokumentwurzel, von Hand ueber
   Hostinger angelegt). Die erste Auslieferung von `live` mit diesem Stand
   ersetzt sie durch die `.htaccess` der Anwendung und dreht die Richtung um.

Der Lauf legt in den Ordner der frueheren Adresse nur noch eine Weiterleitung
(302, Pfad und Abfrage wandern mit; `/.well-known/` bleibt ausgenommen, damit
Hostinger das Zertifikat der alten Adresse erneuern kann) und prueft sie. Der
fruehere Stand der Seite wird dort dabei entfernt. Das geschieht erst, NACHDEM
die neue Adresse den Stand nachweislich ausliefert.

**Was mit dem Umschalten der Live-Seite von Hand dazugehoert:**

- Supabase → Authentication → URL Configuration: Site URL
  `https://zuvo-vorsorge.de` (die Links in den Mails der Anmeldung folgen ihr),
  Redirect URLs fuer beide Domains — siehe `supabase/auth-vorlagen/README.md`.
- Supabase → Edge Functions → Secrets: `APP_URL` = `https://zuvo-vorsorge.de`.
  Ohne das Secret verweisen die Benachrichtigungen weiter auf die alte Adresse
  (Vorgabe im Code); das funktioniert ueber die Weiterleitung, zeigt aber die
  alte Adresse.
- `supabase/functions/abo-preise/index.ts` (`SEITE`: Verweise im Stripe-
  Kundenportal) umstellen und ausliefern.
- Die Nutzungsbedingungen nennen die Adresse im Geltungsbereich; das aendert
  sich nur mit einer neuen Fassung, der jedes Konto neu zustimmt.

**Was der Umzug nicht mitnimmt:** Der Browser trennt gespeicherte Daten nach
Adresse. Anmeldung, der zuletzt bearbeitete Fall und gemerkte Einstellungen
liegen unter der alten Adresse; unter der neuen meldet man sich einmal neu an.
Was im Konto gespeichert ist (Faelle, Firmen, Beratungen), ist sofort wieder
da. Links zur Unterschrift, Berater-Links und Buchungslinks, die schon
verschickt sind, fuehren ueber die Weiterleitung ans Ziel.

**Spaeter:** die Weiterleitung auf 301 stellen (Suchmaschinen uebernehmen dann
die neue Adresse), und wenn `js-rentenplaner.de` aufgegeben wird, die drei
Schritte zur frueheren Adresse aus dem Lauf nehmen — „Weiterleitung pruefen"
schluege sonst bei jeder Auslieferung fehl.

### Name und Marke: Zuvo (Dezember 2026)

Das Programm heisst **Zuvo**; vorher JS-Rentenplaner. Der Name steht in
`apps/web/src/lib/marke.ts`, ohne Artikel („mit Zuvo", „Rechte an Zuvo").
`marke.test.tsx` haelt fest, was nicht aus dieser Datei kommt (Titel der
HTML-Einstiege, Terminbuchung, Favicon), und dass der fruehere Name nur noch in
dem einen Satz steht, der Bestandsnutzern die Umbenennung erklaert (vor der
Anmeldung, bei der erneuten Zustimmung, im Geltungsbereich der
Nutzungsbedingungen).

**Die Marke** (`components/Logo.tsx`): drei Schichten, die zusammen das Z
bilden — oben Tinte, in der Mitte die schraege Schicht im Cyan der Knoepfe,
unten dasselbe Cyan zurueckgenommen. `Wortmarke` ist das ganze Wort (die
Bildmarke ist das Z, u/v/o sind gezeichnet), `Logo` die Bildmarke allein. In
den Kopfzeilen steht die Wortmarke statt Bild plus gesetztem Namen. Das
Favicon traegt die dunkle Fassung; nach einer Aenderung die Versionsnummer in
den HTML-Einstiegen hochzaehlen (`/favicon.svg?v=…`), sonst haelt der
Zwischenspeicher das alte Bild.

**Mit Absicht nicht umbenannt:**

- „Rentenplaner" als Name des BEREICHS (der Rechner mit der Beratungsstrecke).
- Die Schluessel im Speicher des Browsers (`rentenplaner.szenario.v1` …) — ein
  neuer Name liesse gespeicherte Faelle verschwinden. Die Datenschutzerklaerung
  nennt sie so.
- Unterschriebene Unterlagen der Mitarbeiterberatung: Sie liegen als HTML in
  der Datenbank und zeigen Namen und Logo vom Tag der Unterschrift.
- Die Paketnamen im Code (`@renten/…`).

**Neue Fassung der Nutzungsbedingungen (28. Dezember 2026):** neuer Name, neue
Adresse, und Leistungen wie Anlage zur Auftragsverarbeitung nennen die
Terminbuchung als Anfrage, die der Berater bestaetigt. Jedes
Konto stimmt einmal neu zu — auf der Testseite ab sofort, auf der Live-Seite
mit der Freigabe. Wer auf der Testseite zugestimmt hat, wird auf der Live-Seite
nicht noch einmal gefragt (`hatZugestimmt` nimmt jede Fassung ab der eigenen).

**Noch beim alten Namen, bis die Live-Seite umzieht** — Test und Live teilen
Datenbank, Edge Functions und Mailvorlagen, eine Aenderung dort gaelte sofort
auch live:

- Edge Functions: Absendername (`MAIL_ABSENDER`, Vorgabe im Code) und die
  Grusszeile der Benachrichtigungen; `abo-preise` (Ueberschrift des
  Stripe-Kundenportals).
- `supabase/auth-vorlagen/` (Bestaetigung, Passwort, Adressaenderung) samt
  Betreff und Absendername im Supabase-Dashboard.
- Stripe: Produktnamen, Firmenname auf Rechnungen und Kontoauszug.
- `marketing/werbevideo/`.

### Von Hand hochladen

Geht ebenso: `pnpm -r build`, dann den **Inhalt** von `apps/web/dist` nach
`public_html` — nicht den Ordner selbst.

### .htaccess

`apps/web/public/.htaccess` wird von Vite unveraendert nach `dist` kopiert und
ist bei jedem Deployment dabei. Sie leitet unbekannte Adressen auf
`index.html` (ohne das gibt es beim Neuladen einer Unterseite einen 404),
setzt die Zwischenspeicherung passend zu Vites gehashten Dateinamen und
ergaenzt einige Sicherheitskopfzeilen.

## Anbieterneutral

Ausserhalb der bAV-Mitarbeiterberatung (die ihre Antraege bewusst fuer einen
Versicherer fuehrt) nennt die Anwendung keinen Versicherer: Vertraege tragen
ihre Art, Angebote die Zahlen, die der Berater eintraegt, und Vorgaben, die vom
Tarif abhaengen, sagen das am Feld (PKV: Beitrag im Ruhestand).
`apps/web/src/lib/anbieterneutral.test.ts` prueft die Texte der Anwendung
darauf. **Ausnahme, bewusst:** Die bKV-Seite zeigt als Beispiel die Beitraege
des AXA-Budgettarifs FlexMed easy Premium (`BEISPIELE` in `bkv/Seite.tsx`,
Stand 12/2026) — bei einer Beitragsanpassung dort nachziehen.

**Seite „Altersvorsorgedepot": Anfragen gehen an den Berater des Links.** Die
Seite ist oeffentlich und nimmt Beratungsanfragen entgegen (per `mailto`, im
Mailprogramm des Besuchers). An wen, bestimmt der Link:
`/altersvorsorgedepot?b=<Code>` traegt den Code des Beraters; die Seite fragt
damit Name und E-Mail-Adresse ab (`berater_kontakt`, Migration
`20261204120000_berater_link.sql`; aus „Ihr Auftritt im Gutachten", sonst die
Adresse des Kontos) — uebertragen wird nur der Code. Ohne Code nennt sie keine
Adresse; die E-Mail steht trotzdem bereit, den Empfaenger traegt der Besucher
selbst ein. Den eigenen Link gibt es in der Seitenleiste des Rechners unter
„Fuer Kunden" (oeffnen oder kopieren); der Code bleibt, auch wenn sich Name
oder Adresse aendern — gedruckte QR-Codes gelten weiter. Bis Dezember 2026
ging jede Anfrage an eine fest eingetragene Adresse.

## Vertrags-TUEV: laufende Vertraege

Drei Angaben am Eintrag der Pruefliste (`tuevPositionSchema`), alle freiwillig
und nur bei einem Vertrag, in den schon eingezahlt wurde:

- **Beitrag zu Beginn** (`anfangsbeitragMonat`) — fuer Vertraege mit Dynamik.
  Der Beitrag im Feld ist dann der HEUTIGE; von Beginn bis heute steigt er
  gleichmaessig, und die Beitragsdynamik gilt nur noch fuer die Zukunft. Ohne
  die Angabe gilt der Beitrag ab Beginn und die Dynamik von dort bis zur Rente
  — so rechnen gespeicherte Faelle weiter. Der Grund: Die Rente des
  Versicherers gilt meist fuer den heutigen Beitrag; mit einer Dynamik bis zur
  Rente stand ihr ein Beitrag gegenueber, der in ihr gar nicht steckt.
- **Beitragsfreie Rente** (`beitragsfrei`, bei reinen Kapitalvertraegen das
  beitragsfreie Kapital) — aus der Standmitteilung. Damit teilt der TUEV die
  Zahlungsreihe am heutigen Tag: das bisher Gezahlte gegen die beitragsfreie
  Leistung, das Kuenftige gegen das, was der Vertrag dadurch MEHR leistet.
- **Neuer Vertrag** (`neuerVertrag`) — „beitragsfrei stellen und neu
  abschliessen": gerechnet wie ein Angebot, aber neben dem RUHENDEN alten
  Vertrag und mit derselben Lebenserwartung, und gegen die Weiterzahlung
  gestellt. Welcher Weg besser ist, entscheidet die Nettorendite des
  kuenftigen Geldes.

Gerechnet wird im Rechenkern (`vertragsTuev` mit `stand` und
`anfangsbeitragMonat`, `tuevTeilKennzahlen`) und in `tuevPositionen`; die
Zeilen und Saetze stehen einmal in `features/tuev-wechsel-texte.ts`, fuer
Bildschirm (`TuevWechsel.tsx`) und Gutachten (`druck/TuevBogen.tsx`). Der
Vorbehalt unter dem Vergleich (Garantiezins, Rentenfaktor, Abschlusskosten)
gehoert dazu: Die Rechnung allein entscheidet keinen Wechsel.

## Mitarbeiterberatung: das Beratungsprotokoll

Seit Dezember 2026 ist das Beratungsprotokoll **die Erklaerung des Mitarbeiters
auf einer Seite**, nach einem Protokoll aus der Praxis: im Kopf der Titel und
das Logo der Firma, Name und Vorname, die Bestaetigung der Beratung und der
ausgehaendigten Versorgungsordnung — dann das Angebot und der eigene Betrag in
der Ich-Form, Ort, Datum, Unterschrift; unten das Logo des Beraters. Die
ausfuehrliche Rechnung (Angaben, Versorgungsluecke, Probeabrechnung, Leistung
im Alter, Hinweise) steht nur noch in den Gespraechsunterlagen.

**Oben stehen die Vorteile in Kacheln**, in der Hervorhebung des Stils (Sky
Wash; die Akzentfarbe des Beraters faerbt wie ueberall nur Linie, Titel und
Punkte): mit Entscheidung die Rechnung des Mitarbeiters — „Ich wandle um" plus
„Mein Arbeitgeber gibt dazu" gleich „Fuer meine Betriebsrente", unter der
Umwandlung ihr Nettoaufwand aus der Beratung („rund", auf ganze Euro); ohne
Entscheidung das Angebot (`angebotVorteile`: je Stufe oder Anteil eine Kachel,
daneben Steuer und Sozialabgaben). Die Farbflaechen drucken auch ohne
„Hintergrundgrafiken" (`print-color-adjust: exact`).

- **Je Stand ein Blatt** (`Protokoll` in `mitarbeiter/druck.tsx`): bei
  *Teilnahme* die Annahme mit dem Betrag aus der Beratung, bei *Verzicht* die
  Verzichtserklaerung, *ohne Entscheidung* das Formular wie auf Papier — Linien
  fuer Betrag und Tag, Annahme und Verzicht als zwei Kaesten nebeneinander
  („nur eine unterschreiben"), ohne Feld fuer die elektronische Unterschrift.
- **Die Saetze** stehen in `mitarbeiter/protokoll-texte.ts`, je Modell der
  Firma: Zuschuss (Anteil, Deckel), Festbetrag (Mindestumwandlung),
  individuelles Modell (Anteil und Staffel — die Staffel ist der Fall des
  Musters) und Matching. Wer weniger umwandelt, als die Regel fuer ihren
  Zuschuss verlangt, liest die Schwelle als Bedingung statt als Zusage.
- **Unterschriften:** `mitUnterschriften` setzt eine Unterschrift in JEDES Feld
  der Person. Das Protokoll traegt deshalb je Person genau ein Feld
  (`data-unterschrift`) — nie Annahme und Verzicht zugleich. Der Berater
  unterschreibt weiter mit (seine Unterschrift deckt das Protokoll,
  `unterschrift-daten.ts` und der Trigger der Datenbank); davor steht seine
  Empfehlung, wenn er eine eingetragen hat.
- **Schon unterschriebene Protokolle** bleiben, wie sie waren: Sie liegen als
  HTML in der Datenbank, ihre Klassen haelt `fassung-klassen.txt` (nur
  ergaenzen, nie kuerzen).
- Das Protokoll ist wie Vereinbarung und Verzichtserklaerung als **Muster**
  gekennzeichnet. Der Satz zur Versorgungsordnung setzt voraus, dass sie dem
  Mitarbeiter wirklich ausgehaendigt wird.

## Mitarbeiterberatung: die Versorgungsordnung der Firma

Beim Angebot einer Firma laesst sich ihre **Versorgungsordnung als PDF**
hinterlegen (Karte „Versorgungsordnung", `mitarbeiter/VersorgungsordnungKarte.tsx`,
hoechstens 10 MB). Drei Dinge haengen daran:

- **Sie liegt den Unterlagen bei.** Im Schritt „Unterlagen" oeffnet ein Knopf
  die PDF in einem neuen Fenster (dort druckt sie der Browser); auf der Seite
  der Unterschrift per Link steht sie vor dem Beratungsprotokoll — in dem der
  Mitarbeiter bestaetigt, sie erhalten zu haben. Fehlt sie, sagt der Schritt
  „Unterlagen" das dazu.
- **Festgehalten wird, welche Fassung beilag.** Beim Festschreiben kopiert die
  Datenbank die Angabe der Firma an die Unterlagen
  (`bav_unterlagen.versorgungsordnung`, Trigger). Ersetzt der Berater die
  Datei spaeter, bleibt fuer schon Unterschriebenes die alte; der Knopf heisst
  dann „(beigelegt)" und oeffnet diese.
- **Ein Vorschlag fuers Angebot, ohne KI.** Der Browser liest den Text der PDF
  (`lib/pdf-text.ts`, pdf.js, erst beim Auslesen geladen), und
  `mitarbeiter/versorgungsordnung-lesen.ts` erkennt daraus mit Mustern Modell
  und Zuschuss (Anteil mit Deckel, Festbetrag, Staffel), Durchfuehrungsweg und
  Versicherer. Der Berater sieht die Fundstellen und uebernimmt den Vorschlag
  in die Felder — gespeichert wird wie jede Eingabe. Die Datei geht dafuer an
  keinen anderen Dienst. Grenzen: gescannte Seiten (kein Text), frei
  formulierte Regeln, Tabellen ohne Worte; das Matching ueber die
  Unterstuetzungskasse wird nur als Hinweis genannt.

**Speicher und Rechte** (Migration `20261215120000_bav_versorgungsordnung.sql`,
`lib/bav-versorgungsordnung.ts`): privater Bucket `bav-versorgungsordnungen`,
Pfad `<Firma>/<24 hex>.pdf`. Hochladen darf, wer die Firma aendern darf; lesen,
wer sie sieht. Im Browser wird nichts ueberschrieben oder geloescht: Eine neue
Fassung bekommt einen neuen Namen, und Dateien, auf die weder eine Firma noch
festgeschriebene Unterlagen zeigen, entfernt nachts die Edge Function
`versorgungsordnung` (Cron 03:53; so auch nach dem Loeschen einer Firma oder
eines Kontos). Dieselbe Funktion gibt dem Mitarbeiter ohne Konto eine Adresse,
die eine Stunde gilt — geprueft mit Token und Code wie beim Oeffnen der
Unterlagen. Die Live-Seite kennt die neuen Spalten nicht und laesst sie stehen.

## Bausparvertrag oder Altersvorsorgedepot

`/bausparen-oder-depot` (`apps/web/src/bauspar/`) vergleicht die beiden ab 2027
gleich gefoerderten Wege ins Eigenheim: den Altersvorsorge-Bausparvertrag
(Eigenheimrente) und das Altersvorsorgedepot. Die Seite zeigt, welche
Depotrendite nach Kosten noetig ist, damit das Depot den Bausparvertrag samt
Darlehensvorteil einholt (Break-even), und ab welcher Laufzeit der Vergleich
kippt. Hinter der Anmeldung, Paket Rentenplanung; in der Uebersicht unter
„Fuer Kunden". Gespeichert wird nichts — die Seite hat keinen Fall, nur
Annahmen an Reglern.

- `vergleich.ts` ist der Rechenkern, ohne Oberflaeche: Sparplan mit Zulage,
  Bausparsumme aus der Ansparquote, Abschlussgebuehr, Barwert des Zinsvorteils
  gegenueber einem Marktdarlehen, Steuer aufs Wohnfoerderkonto als Barwert
  (fuenf Jahresraten ab dem Jahr nach Rentenbeginn mit 67, 2 % Abzinsung). Die
  Saetze der Zulage kommen aus dem Rechtsstand (`AvdParameter`) — dieselben wie
  auf der Seite zum Altersvorsorgedepot.
- `eingaben.ts` haelt Spanne, Schritt und Vorgabe der 14 Regler, `texte.ts` das
  Ergebnis in Worten. Alle drei sind mit Tests belegt.
- `rechenweg.ts` erklaert die Posten der Aufstellung Schritt fuer Schritt, mit
  den Zahlen des Falls: Zulagen, Zinsen und Ertraege, Abschlussgebuehr samt
  Zinsverlust, Bausparsumme und Darlehen, Steuer als Barwert, Zinsvorteil. Auf
  der Seite stehen sie zugeklappt unter der Aufstellung. Wo ein Schritt zwei
  gerundete Betraege und ihre Differenz nennt, ist der dritte aus den
  gerundeten gebildet — die Rechnung im Text geht immer auf.
- `KipppunktKarte.tsx` zeichnet die Break-even-Rendite je Laufzeit als SVG. Ein
  Klick setzt Laufzeit und Rendite, mit Fokus gehen die Pfeiltasten; die Werte
  gibt es als Tabelle.

Was das Modell weglaesst, steht auf der Seite unter „So rechnet das Modell":
Kontogebuehren, Beitraege nach der Entnahme, der Fall ohne Immobilienkauf und
eine spaetere Zuteilung. Der Sonderausgabenabzug ist in beiden Wegen gleich
und bleibt aussen vor; Kinder zaehlen mit Kinderzulage ueber die ganze
Laufzeit. Vorlage war ein eigenstaendiger Rechner des Betreibers — Rechnung
und Texte sind von dort uebernommen, die Gestaltung folgt dem Stil der App.

## Geschaeftsfuehrerversorgung

`/geschaeftsfuehrer-versorgung` (`apps/web/src/gf/`, Rechenkern
`packages/engine/src/analyse/gf-versorgung.ts`) rechnet die Betriebsrente des
Gesellschafter-Geschaeftsfuehrers einer GmbH. Arbeitgeberseite: hinter der
Anmeldung, Paket Arbeitgeber-Vorsorgemodelle, Ansprache per Sie, mit
Firmenkunde und Ausdruck wie die anderen Arbeitgeberseiten.

**Fuer wen:** den Geschaeftsfuehrer OHNE Sozialversicherungspflicht (in der
Regel ab der Haelfte der Anteile oder mit Sperrminoritaet). Er ist steuerlich
Arbeitnehmer, zahlt aber keine Renten- und Arbeitslosenversicherung und
bekommt keinen Arbeitgeberanteil zur Krankenversicherung — im Rechenkern
dieselbe Lage wie `beamter` in `erwerb/netto.ts`. Versicherungspflichtige
Geschaeftsfuehrer gehoeren in die Mitarbeiterberatung; die Seite sagt das.

**Was gerechnet wird** (Rechtsstand mindestens 2027):

- Direktversicherung: steuerfrei bis 8 % der Beitragsbemessungsgrenze der
  Rentenversicherung — 2027 sind das 708 EUR im Monat (§ 3 Nr. 63 EStG). Was
  darueber liegt, ist Arbeitslohn. Bezahlt von der GmbH zusaetzlich zum Gehalt
  oder vom Geschaeftsfuehrer aus dem Gehalt (Entgeltumwandlung).
- Unterstuetzungskasse: Zuwendung der GmbH ohne Obergrenze, kein Arbeitslohn.
  Auf der Seite steht sie in einer eigenen Karte neben der Direktversicherung
  (`teile` im Ergebnis: Beitrag, Aufwand und Nettokosten der GmbH, Kapital je
  Weg); ohne Betrag laedt die Karte ein, einen dazuzurechnen.
- GmbH: Beitrag = Betriebsausgabe; Steuerersparnis aus Koerperschaftsteuer,
  Soli und Gewerbesteuer (`unternehmenssteuer(hebesatz, jahr)`). Der
  Koerperschaftsteuersatz folgt § 23 KStG: 15 % bis 2027, dann je Jahr ein
  Punkt weniger bis 10 % ab 2032 (`koerperschaftsteuersatz`).
- Dasselbe Geld auf drei Wegen: in die Betriebsrente, als Gehalt (nach
  Lohnsteuer), als Ausschuettung (nach Unternehmens- und Abgeltungsteuer).
- Krankenversicherung, privat statt gesetzlich: Zahlt die GmbH die Haelfte der
  Kranken- und Pflegeversicherung (Schalter; beim nicht versicherungspflichtigen
  Geschaeftsfuehrer eine Vereinbarung im Anstellungsvertrag und Arbeitslohn),
  traegt sie zur privaten Versicherung die halbe Praemie, hoechstens den
  gesetzlichen Anteil (`arbeitgeberanteilGesetzlich`). Die Differenz zum
  gesetzlichen Anteil ist ihre Ersparnis; nach Steuern geht sie von den Kosten
  der Betriebsrente ab. Die Ersparnis entsteht durch die private Versicherung,
  nicht durch die Betriebsrente — die Seite sagt das.
- Kapital zum Rentenalter bei einer angenommenen Wertentwicklung — VOR Steuern
  und Beitraegen im Alter.
- Basisrente daneben: Mit einer Betriebsrente wird der Hoechstbetrag um den
  fiktiven Gesamtbeitrag zur Rentenversicherung gekuerzt (§ 10 Abs. 3 S. 3
  Nr. 1 Buchst. b EStG) — gleich, wer die Betriebsrente bezahlt.
- Erdienbarkeit einer Zusage der GmbH: zehn Jahre bis zum Rentenalter, beim
  beherrschenden Gesellschafter erteilt vor dem 60. Geburtstag. Eine
  Entgeltumwandlung muss nicht erdient werden.

**Was fehlt:** die Besteuerung und Verbeitragung der spaeteren Leistung, die
Rueckstellung einer Pensionszusage (§ 6a EStG, braucht ein Gutachten) und der
sozialversicherungspflichtige Geschaeftsfuehrer. Als Text auf der Seite
stehen die weiteren Wege (Pensionszusage, Pensionskasse und Pensionsfonds,
Einmalzahlung beim Ausscheiden nach § 3 Nr. 63 Satz 3 EStG, freiwillige
Rentenbeitraege, Altersvorsorgedepot, Zeitwertkonto, Vermoegen in der GmbH),
die Absicherung (Berufsunfaehigkeit, Hinterbliebene, Krankheit, Schluesselkraft)
und die Pruefpunkte des Finanzamts (Probezeit, Angemessenheit, Insolvenzschutz).
Die Aussagen sind nicht von einem Steuerberater geprueft.

## Terminbuchung

`/termin/` (`apps/web/public/termin/`): Jeder Berater mit Konto richtet sich
eine eigene Buchungsseite ein (Buerozeiten, Termindauer, Pause, Vorlauf,
Terminarten, Zeitraum, Sperrzeiten) und bekommt einen Link samt QR-Code.
Kunden fragen dort ohne Anmeldung einen Termin an; fest ist er erst, wenn der
Berater ihn bestaetigt (naechster Absatz).

- `/termin/` — Bereich der Berater (Anmeldung mit dem Zuvo-Konto;
  wer im selben Browser schon angemeldet ist, ist es auch hier)
- `/termin/?b=<kennung>` — Buchungsseite fuer Kunden
- `/termin/?absage=<code>` — der Link des Kunden zu seinem Termin: Stand
  ansehen, Anfrage zurueckziehen, Termin absagen. Der Name der Abfrage ist
  geblieben, damit Links aus frueheren Kalendereintraegen gelten.

**Anfragen statt buchen** (Migration `terminanfrage`, Dezember 2026). Der Kunde
waehlt Art, Tag und Uhrzeit und schickt eine ANFRAGE (`termin_anfragen`, Status
`angefragt`). Der Berater bestaetigt (`termin_anfrage_bestaetigen`, Status
`bestaetigt`) oder lehnt ab (`termin_buchung_absagen`). Dem Kunden gibt er
selbst Bescheid: Die Seite bereitet die Bestaetigung vor — als E-Mail fuer sein
Mailprogramm (`mailto:`), als Text zum Kopieren, als Anruf — und verschickt
nichts. Der Kunde sieht den Stand ueber seinen Link; die Kalenderdatei gibt es
dort erst, wenn der Termin fest ist.

- Eine Anfrage BELEGT ihre Zeit wie ein fester Termin, bis sie abgelehnt oder
  zurueckgezogen ist — sonst kaemen fuer dieselbe Zeit mehrere Anfragen.
- `bestaetigt_am` haelt fest, ob ein Termin je fest war. Leer und `abgesagt`
  heisst: Die Anfrage wurde abgelehnt oder zurueckgezogen.
- Am Reiter "Termine" steht die Zahl der offenen Anfragen; die Ansicht oeffnet
  mit ihnen.

**Terminarten:** im Buero (`vor_ort`, mit der Adresse des Bueros), beim Kunden
zu Hause (`zuhause`), telefonisch, per Video. Fuer den Termin zu Hause gibt der
Kunde seine Anschrift an; sie wird nur bei dieser Art gespeichert, und der Link
des Kunden zeigt sie nicht. Jede Art hat auf der Seite zwei Namen: was der
Kunde liest ("bei uns im Buero", "bei Ihnen zu Hause") und was der Berater
liest ("im Buero", "beim Kunden zu Hause"). `src/termin/anfrage.test.ts` haelt
Arten und Status zwischen Seite, Datenbank und Benachrichtigung zusammen.

**Solange die Live-Seite den frueheren Stand zeigt,** bucht sie weiter direkt:
`termin_buchen` ist unveraendert und legt Zeilen mit Status `gebucht` an (fest
ist ein Termin mit `bestaetigt` oder `gebucht`). Die fruehere Seite kennt
`angefragt`, `bestaetigt` und `zuhause` nicht — Anfragen von der Testseite
stehen in ihren Listen nicht. NACH DER FREIGABE: `termin_buchen` entfernen;
`gebucht` laeuft mit der Loeschfrist von selbst aus.

**Ohne Build.** Die Seite ist eine einzelne `index.html` mit eigenem Stil und
Skript; Vite kopiert den Ordner unveraendert nach `dist/termin/`, Apache
liefert ihn als Verzeichnis aus (keine Umschreibungsregel). Sie ist deshalb
nicht hinter der Zugangsschranke und haengt an keinem Paket. Was sonst der
Build sicherstellt, prueft `src/termin/dateien.test.ts`; das Deployment prueft,
dass Seite, Bibliothek und `noindex` im Bundle stehen. Auf der Testseite setzt
die Seite das Band "Testversion" selbst (Adresse beginnt mit `test.`).

**Die Bibliothek** (`lib.<summe>.js`, nur im Bereich der Berater geladen) ist
`@supabase/supabase-js` 2.121.0 und `qrcode-generator` 2.0.4 in einer Datei.
Nachbauen, Byte fuer Byte gleich, mit esbuild 0.28.2:

```
// eingang.js
import { createClient } from '@supabase/supabase-js';
import qrcode from 'qrcode-generator';
window.TerminLib = { createClient, qrcode };

esbuild eingang.js --bundle --minify --format=iife --platform=browser --outfile=lib.js
```

Der Server haelt `.js`-Dateien ein Jahr im Cache (`.htaccess`). Der Dateiname
traegt deshalb die ersten acht Zeichen der SHA-256-Summe; wer die Datei
aendert, benennt sie um und traegt den Namen in `index.html` ein
(`BIBLIOTHEK`). Der Test schlaegt sonst fehl.

**Datenbank** (Migration `terminbuchung`): Tabellen `termin_seiten`,
`termin_sperren`, `termin_buchungen`. Kunden lesen keine Tabelle — alles laeuft
ueber `termin_seite`, `termin_freie_zeiten`, `termin_anfragen`,
`termin_absage_ansehen` und `termin_absagen`. Ueberschneidungen verhindert ein
Ausschluss-Constraint. Gegen Missbrauch: 40 Anfragen je Stunde und Seite, zwei
offene Termine je Kontakt, ein verstecktes Feld gegen Programme.
`supabase/tests/terminanfrage-nachweis.sql` belegt den neuen Ablauf in 22
Schritten, `terminbuchung-nachweis.sql` die Direktbuchung der frueheren Seite
in 39 (jeder laeuft in einem Block, der am Ende alles zurueckrollt).

**Loeschfrist** (Migration `terminbuchung_loeschfrist`): Der Job
`termin-aufraeumen` loescht taeglich um 03:43 Uhr (UTC) Buchungen, deren Termin
vor mehr als 90 Tagen zu Ende war, und Sperrzeiten, die vor mehr als 90 Tagen
abgelaufen sind. Die Buchungsseite nennt die Frist dem Kunden (unter dem
Formular) und dem Berater (unter seinen Terminen, mit dem Hinweis auf die
Excel-Tabelle); die Datenschutzerklaerung nennt sie in Abschnitt 13 und 15.
Die 90 steht damit an drei Stellen — `src/termin/loeschfrist.test.ts` haelt sie
zusammen.

**Wo sie verlinkt ist:** in der Seitenleiste des Rechners bei den Seiten fuer
Kunden und auf der Startseite unter "Konto und Buero" (`TERMINBUCHUNG` in
`components/Seitenleiste.tsx`). Bewusst nicht in der Liste `KUNDEN`: Die sagt
auch, was ein Paket enthaelt.

**Benachrichtigung** (Edge Function `termin-benachrichtigung`, aufgerufen vom
Trigger ueber pg_net): Der Berater bekommt eine E-Mail bei einer neuen Anfrage
und wenn der Kunde zurueckzieht oder absagt — mit Tag, Uhrzeit und Terminart,
ohne Angaben des Kunden. Bestaetigt oder lehnt er selbst ab, geht keine Mail
hinaus. Kunden bekommen keine E-Mail vom System. Der Link in der Mail ist
`<APP_URL>/termin/` (Secret `TERMIN_URL` ueberschreibt ihn) — solange die
Live-Seite den frueheren Stand zeigt, fuehrt er dorthin, und Anfragen von der
Testseite stehen dort nicht in der Liste.

**Rechtstexte:** Die Datenschutzerklaerung beschreibt die Terminbuchung in
Abschnitt 13 (Sprungziel `/datenschutz#terminbuchung`, dorthin fuehrt der
Verweis in der Fusszeile der Buchungsseite) und nennt sie in den Abschnitten 2,
10, 15 und 17. Die Nummern der Abschnitte sind dabei gleich geblieben, weil die
Nutzungsbedingungen auf 7, 15 und 17 verweisen. Die Nutzungsbedingungen nennen
die Terminbuchung seit der Fassung vom Dezember 2026 (Leistungen und Anlage zur
Auftragsverarbeitung, samt der Anschrift beim Termin zu Hause).

**Bewusst nicht gebaut:** kein Abgleich mit Outlook oder Google (vorhandene
Termine als Sperrzeit eintragen); keine E-Mail vom System an den Kunden — die
Bestaetigung schickt der Berater selbst, die Seite bereitet sie vor.

## Entfernte Seiten

**Matching-Modell (`/arbeitgeber`) und Betriebs-Check (`/betriebs-check`)** gibt
es seit Dezember 2026 nicht mehr — zu wenig genutzt. Die alten Adressen leiten
zum Zuschussmodell um (`.htaccess`, vor der Regel fuer vorhandene Dateien; der
Deploy-Lauf prueft das). Was geblieben ist:

- Die Mitarbeiterberatung kennt das Matching weiter als Modell einer Firma
  („Angebot der Firma"); der Rechenkern dafuer (`analyse/matching-modell.ts`,
  `analyse/bav-mitarbeiter.ts`) ist unveraendert.
- `apps/web/src/arbeitgeber/` haelt nur noch, was die Arbeitgeber-Seiten
  teilen (`bausteine.tsx`, der Firmenkunde).
- Der Betriebs-Check legte die Belegschaft eines Betriebs im `localStorage` ab.
  `lib/altdaten.ts` loescht diesen Rest beim naechsten Besuch einer Seite
  hinter der Anmeldung.

Der Rechenkern des Betriebs-Checks (`analyse/betriebs-check.ts`, mit dem
Einlesen von Lohnlisten) und beide Seiten stehen in der Historie des Repos, im
Stand vor diesem Commit.

## Feedback mit Anhang

„Feedback geben" (`features/Rueckmeldung.tsx`) schickt Bewertung und Text an
den Betreiber. Zwei Anhaenge sind moeglich, beide freiwillig:

- **Die Angaben des Falls**, per Haken — OHNE NAMEN (`features/fall-ohne-namen.ts`).
  Den Haken gibt es nur auf Seiten mit einem Fall (Rechner, Vertragspruefung);
  sie melden sich in `lib/falldaten.ts` an, gelesen wird erst beim Senden.
- **Ein Bild**, ausgewaehlt oder mit Strg+V eingefuegt, im Browser verkleinert
  (`lib/rueckmeldung-bild.ts`).

Beides liegt in der Zeile der Rueckmeldung (`privat.rueckmeldungen.daten` und
`.bild`, Migration `20261204150000`), nicht in einem Speicher-Bucket: Es geht
mit der Rueckmeldung und dem Konto. Sehen kann es nur der Betreiber, in der
Liste unter „Abo & Team" (Falldaten als Datei fuer „Laden" im Rechner,
Bild ansehen, Anhang loeschen); die Mail sagt nur, DASS etwas anhaengt. Nach
90 Tagen entfernt die Datenbank die Anhaenge (Cron
`rueckmeldung-anhaenge-aufraeumen`).

**Die Mail zur Rueckmeldung geht an das Postfach des Betreibers** — die Adresse
aus dem Impressum (`recht/betreiber.ts`; ein Test haelt beide gleich), nicht an
die Adresse, mit der sich der Betreiber anmeldet
(`supabase/functions/rueckmeldung-benachrichtigung/empfaenger.ts`). Eine
andere Adresse: Secret `RUECKMELDUNG_AN` (mehrere mit Komma). Lehnt der
Mailserver das Postfach ab, geht die Mail mit einem Hinweis an die
Betreiber-Konten — wie bis Dezember 2026 jede. Die Funktion besteht aus zwei
Dateien (`index.ts`, `empfaenger.ts`); beide gehoeren zum Ausrollen.

## Startseite (Entwurf, nur Testseite)

`/start` (`apps/web/src/start/`) zeigt alle Seiten der Seitenleiste auf einen
Blick, in zwei Spalten wie die Pakete: Rentenplanung fuer Privatkunden,
Vorsorgemodelle fuer Arbeitgeber. Deckt das Paket einen Bereich nicht, steht er
verriegelt da (`bereiche.tsx`) — das ist Anzeige; gesperrt wird weiter auf den
Seiten selbst (Zugangsschranke) und in der Datenbank. Die Seite steht jedem
offen, der irgendein Paket hat (`<Zugangsschranke bereich="start">`).

**Noch ein Entwurf:** Der Live-Bau leitet `/start` zum Rechner weiter
(`VITE_UMGEBUNG === 'live'` in `start/main.tsx`), der Rechner bleibt unter `/`,
und die Seiten fuehren noch nicht zur Startseite zurueck. Der Schalter "Ansicht
fuer ein Paket" unten auf der Seite (auch `/start?paket=ag`) gehoert nur zum
Entwurf. Zur Freigabe: die Weiche und den Schalter entfernen, den Rechner auf
eine eigene Adresse legen und `/` zur Startseite machen — samt aller Verweise
auf `/` (Anmeldung, Mails, Musterfall, Preisseite, Seitenkoepfe).

## Abo und Zahlung (Stripe)

Gebucht und verwaltet wird bei Stripe; die App spricht nur ueber vier Edge
Functions mit Stripe (`supabase/functions/abo-*`, ohne SDK, API-Version fest):

| Funktion | Aufgabe |
|---|---|
| `abo-kasse` | Checkout-Sitzung fuer Paket, Zahlweise und Plaetze; Early Adopter bekommen den Gutschein |
| `abo-portal` | Kundenportal: Plaetze, Paketwechsel, Zahlungsdaten, Rechnungen, Kuendigung |
| `abo-webhook` | schreibt jede Aenderung ins Buero (`privat.abos`), Signatur geprueft |
| `abo-preise` | "Preise in Stripe abgleichen" (nur Betreiber, unter "Abo & Team") |

Preise stehen nur in `packages/schema/src/preise.ts`. Nach einer Aenderung dort
in "Abo & Team" die Preise abgleichen; laufende Abos behalten ihren Preis.

**Alle Preise sind brutto** — Endpreise einschliesslich 19 % Umsatzsteuer, in
ganzen Euro (seit Dezember 2026; davor netto zuzueglich USt.). Der Grund: Die
meisten Kaeufer vermitteln Versicherungen, das ist umsatzsteuerfrei (§ 4 Nr. 11
UStG), und sie ziehen keine Vorsteuer ab — ein Nettopreis wuechse fuer sie an
der Kasse um 19 %. Der Hinweis „inkl. 19 % USt." steht an jedem Preis; vor der
Kasse und in den Fragen der Preisseite steht der Nettobetrag fuer alle, die
Vorsteuer abziehen (`ustAnteil`, `nettoVon`).

In Stripe sind die Preise dafuer „inklusive Steuer" angelegt: Die Oberflaeche
schickt beim Abgleich `steuer: "inklusive"` mit, `abo-preise` legt Preise mit
`tax_behavior: inclusive` und einen zweiten festen Steuersatz an, der die 19 %
aus dem Betrag herausrechnet (Marke `ust_inklusive`; der alte, exklusive Satz
`ust` bleibt). Die Kasse fragt den Preis, welcher Satz zu ihm gehoert — fehlt
der passende, wird nicht gebucht. Ohne die Angabe `steuer` gleicht `abo-preise`
wie frueher netto ab; so bekommt eine Oberflaeche von vor der Umstellung, was
sie erwartet. **Nach dem Umstellen einmal „Preise in Stripe abgleichen"**, und
zwar von der Seite, die die Bruttopreise zeigt. Ein Abo aus der Netto-Zeit
behielte seinen exklusiven Steuersatz und duerfte im Kundenportal nicht auf
einen Bruttopreis wechseln — beim Umstellen gab es keines.

**Einsteigerpreis bis 31.12.2027** (`EINSTEIGER_BIS`, je Paket `einsteiger`):
Bis dahin rechnen Preisseite, Buchung und der Abgleich mit Stripe mit dem
Einsteigerpreis; der regulaere steht durchgestrichen daneben. Ab dem 1.1.2028
nennt die Seite von selbst den regulaeren Preis. **Stripe zieht nicht von
selbst nach** — Anfang Januar 2028:

1. in "Abo & Team" die Preise abgleichen (neue Buchungen kosten dann regulaer),
2. die laufenden Abos auf den neuen Preis umstellen: monatliche zum naechsten
   Zeitraum, jaehrliche zur naechsten Verlaengerung (so steht es in den
   Nutzungsbedingungen, Abschnitt 4 "Einsteigerpreis"). Dafuer gibt es noch
   kein Werkzeug; bis dahin im Stripe-Dashboard je Abo.

Die Testphase dauert 30 Tage: `TESTTAGE` in preise.ts und
`privat.einstellungen.testtage` muessen zusammenpassen.

**Der Weg zum neuen Konto fuehrt ueber die Preisseite:** "Noch kein Konto?" in
der Anmeldemaske und "Fall speichern" in der Schnellrechnung verweisen auf
`/preise`, deren Knoepfe auf `/?registrieren`. Direkt registriert sich nur, wer
eingeladen ist (Buero, Agentur, Early Adopter). Das ist Wegfuehrung, keine
Sperre: Was ein Konto darf, entscheidet `mein_zugang()`. Die Preisseite bleibt
vorerst `noindex` (preise.html, .htaccess, Pruefung im Deploy-Lauf).

**Stand seit dem 1.12.2026: Die Abo-Pflicht laeuft — fuer neue Konten.**
`privat.einstellungen.abo_pflicht_ab` ist gesetzt (Migration
`20261201150000_abo_start_bestandsschutz.sql`):

- Wer sich ab da registriert, hat 30 Tage alles (`quelle: 'test'`) und sieht
  danach die Sperrseite. Die erste Testphase kann am 31.12.2026 enden.
- Jedes Konto von vorher hat den Freizugang `bestand` — dauerhaft alles.
  Ausnahme sind Zugaenge einer Agentur: Ihr Umfang haengt an der Agentur und
  ist ohnehin unbefristet.
- **Buchen kann noch niemand ausser dem Betreiber** (`zahlung_nur_betreiber`),
  und der Abschnitt „Abo, Preise und Zahlung" der Nutzungsbedingungen steht
  live noch nicht (`lib/abrechnung.ts`) — beides wartet auf die rechtliche
  Klaerung. Die uebrigen Nutzungsbedingungen stehen seit dem 8.12.2026 in der
  Fassung vom 7. Dezember 2026 live. Wessen Testphase vorher endet, steht vor "Die
  Buchung wird gerade eingerichtet": bis dahin Schritt 8 unten, ein
  Freizugang fuer das Konto (`insert into privat.freizugaenge`) oder zurueck
  mit `update privat.einstellungen set abo_pflicht_ab = null where id;`
  (dann sind wieder alle unbefristet frei).

Early Adopter ist nur noch ein stilles Werkzeug des Betreibers (persoenliche
Links unter "Abo & Team"); auf der Preisseite steht das Angebot nicht mehr.

Secrets unter Supabase → Edge Functions → Secrets:

| Secret | Woher |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe → Entwickler → API-Schluessel (`sk_test_…` bzw. `sk_live_…`) |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Entwickler → Webhooks → Endpunkt `…/functions/v1/abo-webhook` → Signing Secret |
| `STRIPE_STEUER` | optional: `automatisch` rechnet mit Stripe Tax statt festen 19 % USt. |

Webhook-Ereignisse: `checkout.session.completed`, `customer.subscription.created`,
`.updated`, `.deleted`, `.paused`, `.resumed`.

Die Buchung schalten zwei Felder in `privat.einstellungen` frei:
`zahlung_bereit` und `zahlung_nur_betreiber` (Standard: an). Solange Letzteres
gilt, kann nur das Betreiberkonto buchen — Test- und Live-Seite teilen sich
den Schluessel. Nachweis: `supabase/tests/stripe-nachweis.sql`.

### Livegang (Testmodus → echte Zahlungen)

In dieser Reihenfolge — jeder Schritt laesst sich einzeln pruefen:

1. **Stripe-Konto aktivieren** (Dashboard, Live-Modus): Firmendaten, Bankkonto,
   oeffentliche Angaben (Name, Support-E-Mail, Links auf `/nutzungsbedingungen`
   und `/datenschutz`), Zahlarten Karte und SEPA-Lastschrift, unter Billing →
   Kunden-E-Mails "Rechnungen per E-Mail senden" und unter Billing →
   Zahlungsausfaelle, was nach dem letzten Einzugsversuch passiert (Abo kuendigen).
2. **Rechtstexte** anwaltlich pruefen (die Pruefhinweise stehen auf der
   Testseite in eckigen Klammern) und den Abschnitt zum Abo freigeben — siehe
   „Rechtstexte" unten.
3. **Live-Webhook** in Stripe (Live-Modus) anlegen: Adresse
   `https://ardzirxpurlkaishhuqv.supabase.co/functions/v1/abo-webhook`,
   API-Version `2025-03-31.basil`, die sechs Ereignisse oben.
4. **Secrets tauschen** (Supabase → Edge Functions → Secrets):
   `STRIPE_SECRET_KEY` auf `sk_live_…`, `STRIPE_WEBHOOK_SECRET` auf das Signing
   Secret des Live-Webhooks. Ab jetzt bucht auch die Testseite echt.
5. **Preise abgleichen** in "Abo & Team" — der Bericht muss "Live-Modus" melden.
6. **Probekauf** mit dem Betreiberkonto (1 Platz, monatlich), danach im
   Kundenportal kuendigen und die Zahlung in Stripe erstatten.
7. **Freigeben:** in `apps/web/src/lib/abrechnung.ts` `ABRECHNUNG_GESTARTET`
   auf `true` setzen und die Fassung der Nutzungsbedingungen hochsetzen
   (Datum unter der Ueberschrift und `NUTZUNGSBEDINGUNGEN_FASSUNG`), dann
   `live` vorziehen. Ab da steht der Abschnitt „Abo, Preise und Zahlung" auch
   live, und jedes Konto stimmt der neuen Fassung einmal zu.
8. **Buchung fuer alle oeffnen:**
   `update privat.einstellungen set zahlung_nur_betreiber = false where id;`
   Ab wann ein Paket Pflicht ist, steuert getrennt davon `abo_pflicht_ab`
   (gesetzt seit dem 1.12.2026, siehe oben).

Zurueck in den Testmodus: Schritte 4 und 8 umkehren.

## Rechtstexte

Impressum, Datenschutzerklaerung und Nutzungsbedingungen stehen in
`apps/web/src/recht/Seite.tsx`; wer Zuvo betreibt, in
`recht/betreiber.ts` (eine Stelle fuer alle drei Seiten). Anwaltlich geprueft
sind die Texte nicht.

**Zwei Ansichten, ein Text.** Die Live-Seite zeigt den Text, wie Nutzer ihn
lesen: ohne Platzhalter, ohne Pruefhinweise, ohne „Entwurf". Die Testseite
zeigt denselben Text mit den Pruefhinweisen in eckigen Klammern (`<Pruefen>`)
— die Liste dessen, was ein Anwalt oder der Betreiber noch ansehen soll.
`/nutzungsbedingungen?ansicht=live` (ebenso `/impressum`, `/datenschutz`)
zeigt auf der Testseite die Live-Ansicht. Ein leeres Feld in `betreiber.ts`
(USt-IdNr., Angaben als Versicherungsvermittler) laesst seinen Abschnitt im
Impressum weg. `recht/ansichten.test.tsx` rendert beide Ansichten und prueft,
dass live nie eine eckige Klammer steht.

**Abo getrennt vom Rest.** Der Abschnitt „Abo, Preise und Zahlung" der
Nutzungsbedingungen steht live erst, wenn abgerechnet wird
(`lib/abrechnung.ts`). Alles andere gilt dort schon — vor allem „Daten Ihrer
Kunden" und die Anlage „Vereinbarung zur Auftragsverarbeitung" (Art. 28 DSGVO):
Die braucht es, sobald Berater Kundendaten speichern, nicht erst mit der
Rechnung. Die Abschnitte sind gezaehlt, nicht nummeriert hingeschrieben — fehlt
der zum Abo, ruecken die folgenden auf, und die Verweise stimmen mit.

**Nur fuer Unternehmer.** Bei der Registrierung, bei jeder erneuten Zustimmung
und vor der Buchung bestaetigt das Konto, beruflich zu handeln (§ 14 BGB);
gespeichert wird das mit der Zustimmung zu den Bedingungen
(`lib/nutzungsbedingungen.ts`, `unternehmer` und `unternehmer_am` in den
Metadaten des Kontos).

Bis zum 8.12.2026 hielt der Zweig `live` stattdessen die ganze Funktion
`Nutzungsbedingungen()` in der Fassung vom 1. Oktober 2026 zurueck (Commit
`8b7e9b8`). Seit dem Livegang dieses Tages sind die Zweige auch in
`recht/Seite.tsx` und `lib/nutzungsbedingungen.ts` gleich — `live` ist wieder
schlicht der freigegebene Stand des Arbeitszweigs.

## Rechtlicher Hinweis

Modellrechnung ohne Gewaehr. Keine Steuer-, Renten- oder Anlageberatung.
Massgeblich sind allein die Bescheide der Finanzverwaltung und der
Versorgungstraeger.
